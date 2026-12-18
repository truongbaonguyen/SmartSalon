import { NextResponse } from "next/server";
import { bumpSyncVersion, db, ensureDbReady, writeAuditLog } from "@/lib/db";
import {
  assertDateNotLocked,
  computeTicketTotals,
  getActorInfo,
  getSalonState,
  getTicketsWithDetails,
} from "@/lib/salon";
import { nowIso } from "@/lib/time";

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    await ensureDbReady();
    const { id: ticketId } = await context.params;
    const body = await req.json();
    const actorId = String(body.actorId || "cashier");
    const action = String(body.action || ""); // COMPLETE | REOPEN | PAY | CANCEL | UPDATE_BILLING

    const tickets = await getTicketsWithDetails("WHERE id = ?", [ticketId]);
    const ticket = tickets[0];
    if (!ticket) {
      return NextResponse.json({ error: "Không tìm thấy phiếu" }, { status: 404 });
    }

    await assertDateNotLocked(ticket.workDate);
    const actor = await getActorInfo(actorId);
    const now = nowIso();

    if (action === "COMPLETE") {
      if (ticket.status !== "IN_PROGRESS") {
        return NextResponse.json({ error: "Phiếu không ở trạng thái Đang làm" }, { status: 400 });
      }
      await db.execute({
        sql: "UPDATE tickets SET status = 'WAITING_PAYMENT', completed_at = ? WHERE id = ?",
        args: [now, ticketId],
      });
      await db.execute({
        sql: "UPDATE ticket_items SET status = 'DONE' WHERE ticket_id = ?",
        args: [ticketId],
      });
      await db.execute({
        sql: "UPDATE ticket_contributors SET status = 'DONE' WHERE ticket_id = ?",
        args: [ticketId],
      });
      await writeAuditLog({
        actorId: actor.id,
        actorName: actor.name,
        actorRole: actor.accountRole,
        action: "COMPLETE_TICKET",
        targetType: "TICKET",
        targetId: ticketId,
        detail: `Hoàn thành dịch vụ phiếu ID ${ticket.ticketCode} (${ticket.customerName}) -> Chờ thanh toán`,
      });
    } else if (action === "REOPEN") {
      if (actor.accountRole === "STAFF") {
        return NextResponse.json({ error: "Không có quyền mở lại phiếu" }, { status: 403 });
      }
      if (ticket.status === "PAID") {
        return NextResponse.json({ error: "Phiếu đã thanh toán" }, { status: 400 });
      }
      await db.execute({
        sql: "UPDATE tickets SET status = 'IN_PROGRESS', completed_at = NULL WHERE id = ?",
        args: [ticketId],
      });
    } else if (action === "UPDATE_BILLING") {
      if (actor.accountRole === "STAFF") {
        return NextResponse.json({ error: "Chỉ quản trị được chỉnh hóa đơn" }, { status: 403 });
      }
      if (ticket.status === "PAID" || ticket.status === "CANCELLED") {
        return NextResponse.json({ error: "Không thể sửa bill đã chốt" }, { status: 400 });
      }
      const discountAmount = Math.max(0, Number(body.discountAmount ?? 0));
      const discountNote = body.discountNote ? String(body.discountNote) : null;
      const extraSurcharge = Math.max(0, Number(body.extraSurcharge ?? 0));

      await db.execute({
        sql: "UPDATE tickets SET discount_amount = ?, discount_note = ?, extra_surcharge = ? WHERE id = ?",
        args: [discountAmount, discountNote, extraSurcharge, ticketId],
      });

      await writeAuditLog({
        actorId: actor.id,
        actorName: actor.name,
        actorRole: actor.accountRole,
        action: "EDIT_BILLING",
        targetType: "TICKET",
        targetId: ticketId,
        detail: `Chỉnh hóa đơn phiếu ID ${ticket.ticketCode}: Giảm giá ${discountAmount.toLocaleString("vi-VN")}đ (${discountNote || "không ghi chú"}), Phụ thu ${extraSurcharge.toLocaleString("vi-VN")}đ`,
      });
    } else if (action === "PAY") {
      if (actor.accountRole === "STAFF") {
        return NextResponse.json({ error: "Chỉ Thu ngân hoặc Chủ tiệm được chốt tiền" }, { status: 403 });
      }
      if (ticket.status === "PAID" || ticket.status === "CANCELLED") {
        return NextResponse.json({ error: "Phiếu đã chốt hoặc đã hủy" }, { status: 400 });
      }

      const discountAmount =
        body.discountAmount !== undefined
          ? Math.max(0, Number(body.discountAmount))
          : ticket.discountAmount;
      const discountNote =
        body.discountNote !== undefined
          ? body.discountNote
            ? String(body.discountNote)
            : null
          : ticket.discountNote;
      const extraSurcharge =
        body.extraSurcharge !== undefined
          ? Math.max(0, Number(body.extraSurcharge))
          : ticket.extraSurcharge;

      const totals = computeTicketTotals({
        items: ticket.items,
        discountAmount,
        extraSurcharge,
      });

      const paymentMethod = String(body.paymentMethod || "CASH"); // CASH | TRANSFER | MIXED
      let cashAmount = 0;
      let transferAmount = 0;
      if (paymentMethod === "CASH") {
        cashAmount = totals.finalTotal;
      } else if (paymentMethod === "TRANSFER") {
        transferAmount = totals.finalTotal;
      } else {
        cashAmount = Math.max(0, Number(body.cashAmount ?? 0));
        transferAmount = Math.max(0, totals.finalTotal - cashAmount);
      }

      await db.execute({
        sql: `UPDATE tickets SET
                status = 'PAID',
                discount_amount = ?,
                discount_note = ?,
                extra_surcharge = ?,
                payment_method = ?,
                cash_amount = ?,
                transfer_amount = ?,
                completed_at = COALESCE(completed_at, ?),
                paid_at = ?
              WHERE id = ?`,
        args: [
          discountAmount,
          discountNote,
          extraSurcharge,
          paymentMethod,
          cashAmount,
          transferAmount,
          now,
          now,
          ticketId,
        ],
      });

      await db.execute({
        sql: "UPDATE ticket_items SET status = 'DONE' WHERE ticket_id = ?",
        args: [ticketId],
      });
      await db.execute({
        sql: "UPDATE ticket_contributors SET status = 'DONE' WHERE ticket_id = ?",
        args: [ticketId],
      });

      await writeAuditLog({
        actorId: actor.id,
        actorName: actor.name,
        actorRole: actor.accountRole,
        action: "PAY_TICKET",
        targetType: "TICKET",
        targetId: ticketId,
        detail: `Thanh toán phiếu ID ${ticket.ticketCode} (${ticket.customerName}): ${totals.finalTotal.toLocaleString("vi-VN")}đ [${paymentMethod}] (TM: ${cashAmount.toLocaleString("vi-VN")}đ, CK: ${transferAmount.toLocaleString("vi-VN")}đ)`,
      });
    } else if (action === "CANCEL") {
      if (actor.accountRole === "STAFF") {
        return NextResponse.json({ error: "Chỉ Thu ngân hoặc Chủ tiệm được hủy/hoàn bill" }, { status: 403 });
      }
      const cancelReason = String(body.cancelReason || "").trim();
      if (!cancelReason) {
        return NextResponse.json(
          { error: "Bắt buộc nhập lý do hoàn/hủy bill" },
          { status: 400 }
        );
      }

      const wasPaid = ticket.status === "PAID";
      await db.execute({
        sql: "UPDATE tickets SET status = 'CANCELLED', cancel_reason = ? WHERE id = ?",
        args: [cancelReason, ticketId],
      });

      await writeAuditLog({
        actorId: actor.id,
        actorName: actor.name,
        actorRole: actor.accountRole,
        action: wasPaid ? "REFUND_BILL" : "CANCEL_TICKET",
        targetType: "TICKET",
        targetId: ticketId,
        detail: `${wasPaid ? "Hoàn bill đã thu" : "Hủy phiếu"} ID ${ticket.ticketCode} (${ticket.customerName}) - Lý do: ${cancelReason}`,
      });
    } else {
      return NextResponse.json({ error: "Hành động không hợp lệ" }, { status: 400 });
    }

    await bumpSyncVersion();
    const updated = await getSalonState();
    return NextResponse.json({ state: updated });
  } catch (err) {
    console.error("POST /api/tickets/[id]/status error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Lỗi cập nhật trạng thái phiếu" },
      { status: 500 }
    );
  }
}
