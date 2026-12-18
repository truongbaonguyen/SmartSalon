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

export async function POST(req: Request) {
  try {
    await ensureDbReady();
    const body = await req.json();
    const actorId = String(body.actorId || "cashier");
    const ticketIds: string[] = Array.isArray(body.ticketIds) ? body.ticketIds.map(String) : [];
    const paymentMethod = String(body.paymentMethod || "CASH"); // CASH | TRANSFER | MIXED
    const totalDiscount = Math.max(0, Number(body.discountAmount ?? 0));
    const discountNote = body.discountNote ? String(body.discountNote) : "Gộp bill";

    if (ticketIds.length < 2) {
      return NextResponse.json(
        { error: "Cần chọn ít nhất 2 phiếu để gộp bill thanh toán" },
        { status: 400 }
      );
    }

    const actor = await getActorInfo(actorId);
    if (actor.accountRole === "STAFF") {
      return NextResponse.json({ error: "Chỉ Thu ngân hoặc Chủ tiệm được gộp bill" }, { status: 403 });
    }

    const placeholders = ticketIds.map(() => "?").join(",");
    const tickets = await getTicketsWithDetails(`WHERE id IN (${placeholders})`, ticketIds);
    if (tickets.length !== ticketIds.length) {
      return NextResponse.json({ error: "Một số phiếu không tồn tại" }, { status: 404 });
    }

    for (const t of tickets) {
      await assertDateNotLocked(t.workDate);
      if (t.status === "PAID" || t.status === "CANCELLED") {
        return NextResponse.json(
          { error: `Phiếu ID ${t.ticketCode} đã chốt hoặc đã hủy` },
          { status: 400 }
        );
      }
    }

    const now = nowIso();
    const groupId = `GRP-${Date.now().toString(36).toUpperCase()}`;

    const ticketBaseTotals = tickets.map((t) => ({
      ticket: t,
      baseTotal: computeTicketTotals(t).finalTotal,
    }));
    const combinedBase = ticketBaseTotals.reduce((s, x) => s + x.baseTotal, 0);
    const combinedFinal = Math.max(0, combinedBase - totalDiscount);

    const totalCash =
      paymentMethod === "CASH"
        ? combinedFinal
        : paymentMethod === "TRANSFER"
          ? 0
          : Math.min(combinedFinal, Math.max(0, Number(body.cashAmount ?? 0)));
    const totalTransfer = combinedFinal - totalCash;

    let remainingDiscount = totalDiscount;
    let remainingCash = totalCash;
    let remainingTransfer = totalTransfer;

    for (let i = 0; i < ticketBaseTotals.length; i++) {
      const { ticket, baseTotal } = ticketBaseTotals[i];
      const isLast = i === ticketBaseTotals.length - 1;
      const ratio = combinedBase > 0 ? baseTotal / combinedBase : 1 / tickets.length;

      const ticketExtraDiscount = isLast
        ? remainingDiscount
        : Math.round(totalDiscount * ratio);
      remainingDiscount -= ticketExtraDiscount;

      const ticketNewDiscount = ticket.discountAmount + ticketExtraDiscount;
      const ticketFinal = Math.max(0, baseTotal - ticketExtraDiscount);

      let tCash = 0;
      let tTransfer = 0;
      if (paymentMethod === "CASH") {
        tCash = ticketFinal;
      } else if (paymentMethod === "TRANSFER") {
        tTransfer = ticketFinal;
      } else {
        tCash = isLast ? remainingCash : Math.min(ticketFinal, Math.round(totalCash * ratio));
        remainingCash -= tCash;
        tTransfer = isLast ? remainingTransfer : Math.max(0, ticketFinal - tCash);
        remainingTransfer -= tTransfer;
      }

      await db.execute({
        sql: `UPDATE tickets SET
                status = 'PAID',
                discount_amount = ?,
                discount_note = ?,
                payment_method = ?,
                cash_amount = ?,
                transfer_amount = ?,
                payment_group_id = ?,
                completed_at = COALESCE(completed_at, ?),
                paid_at = ?
              WHERE id = ?`,
        args: [
          ticketNewDiscount,
          discountNote,
          paymentMethod === "MIXED" ? "MIXED" : paymentMethod,
          tCash,
          tTransfer,
          groupId,
          now,
          now,
          ticket.id,
        ],
      });

      await db.execute({
        sql: "UPDATE ticket_items SET status = 'DONE' WHERE ticket_id = ?",
        args: [ticket.id],
      });
      await db.execute({
        sql: "UPDATE ticket_contributors SET status = 'DONE' WHERE ticket_id = ?",
        args: [ticket.id],
      });
    }

    await writeAuditLog({
      actorId: actor.id,
      actorName: actor.name,
      actorRole: actor.accountRole,
      action: "MERGE_PAY_BILLS",
      targetType: "PAYMENT_GROUP",
      targetId: groupId,
      detail: `Gộp bill thanh toán ${tickets.map((t) => `ID ${t.ticketCode} (${t.customerName})`).join(" + ")} = ${combinedFinal.toLocaleString("vi-VN")}đ [${paymentMethod}]`,
    });

    await bumpSyncVersion();
    const updated = await getSalonState();
    return NextResponse.json({ groupId, state: updated });
  } catch (err) {
    console.error("POST /api/tickets/merge-pay error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Lỗi gộp bill thanh toán" },
      { status: 500 }
    );
  }
}
