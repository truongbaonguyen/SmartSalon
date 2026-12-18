import { NextResponse } from "next/server";
import { bumpSyncVersion, db, ensureDbReady, writeAuditLog } from "@/lib/db";
import {
  assertDateNotLocked,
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
    const action = String(body.action || "ADD"); // ADD | REMOVE | UPDATE_PRICE | TOGGLE_DONE | SYNC_SERVICES

    const tickets = await getTicketsWithDetails("WHERE id = ?", [ticketId]);
    const ticket = tickets[0];
    if (!ticket) {
      return NextResponse.json({ error: "Không tìm thấy phiếu" }, { status: 404 });
    }

    await assertDateNotLocked(ticket.workDate);
    if (ticket.status === "PAID" || ticket.status === "CANCELLED") {
      return NextResponse.json(
        { error: "Phiếu đã chốt thanh toán hoặc đã hủy, không thể sửa dịch vụ" },
        { status: 400 }
      );
    }

    const actor = await getActorInfo(actorId);
    const state = await getSalonState();
    const now = nowIso();
    let autoDispatchedWashStaff: string | null = null;

    if (action === "ADD") {
      const serviceId = String(body.serviceId || "");
      const srv = state.services.find((s) => s.id === serviceId);
      if (!srv) {
        return NextResponse.json({ error: "Dịch vụ không tồn tại" }, { status: 404 });
      }

      const tetSurcharge = state.tetSurchargeEnabled ? srv.tetSurcharge : 0;

      await db.execute({
        sql: `INSERT INTO ticket_items (id, ticket_id, service_id, service_name_snapshot, category_snapshot, required_skill_snapshot, unit_price_snapshot, tet_surcharge_snapshot, quantity, comm_main_pct_snapshot, comm_wash_pct_snapshot, comm_assist_pct_snapshot, status, added_by, added_at)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, 'PENDING', ?, ?)`,
        args: [
          `ti-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          ticketId,
          srv.id,
          srv.name,
          srv.category,
          srv.requiredSkill,
          srv.price,
          tetSurcharge,
          srv.commMainPct,
          srv.commWashPct,
          srv.commAssistPct,
          actor.id,
          now,
        ],
      });

      // Luồng 2: If service requires [Thợ gội] in NORMAL mode and no 'Gội' contributor yet -> auto-push to top active [Thợ gội]
      const needsWash =
        srv.requiredSkill === "Thợ gội" || srv.category === "Gội";
      const hasWashContributor = ticket.contributors.some(
        (c) => c.roleInTicket === "Gội"
      );

      if (
        needsWash &&
        !hasWashContributor &&
        ticket.modeAtCreation === "NORMAL" &&
        state.queues.washQueue.length > 0
      ) {
        const topWasher = state.queues.washQueue[0];
        await db.execute({
          sql: `INSERT INTO ticket_contributors (id, ticket_id, staff_id, staff_name_snapshot, role_in_ticket, pair_share_pct, acknowledged_at, joined_at, status)
                VALUES (?, ?, ?, ?, 'Gội', NULL, NULL, ?, 'ACTIVE')`,
          args: [
            `tc-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            ticketId,
            topWasher.id,
            topWasher.name,
            now,
          ],
        });

        const maxWash = await db.execute(
          "SELECT COALESCE(MAX(queue_wash_order), 0) as m FROM staff WHERE queue_wash_order < 9000"
        );
        await db.execute({
          sql: "UPDATE staff SET queue_wash_order = ? WHERE id = ?",
          args: [Number(maxWash.rows[0]?.m ?? 0) + 1, topWasher.id],
        });
        autoDispatchedWashStaff = topWasher.shortName;
      }

      await writeAuditLog({
        actorId: actor.id,
        actorName: actor.name,
        actorRole: actor.accountRole,
        action: "ADD_TICKET_ITEM",
        targetType: "TICKET",
        targetId: ticketId,
        detail: `Thêm dịch vụ "${srv.name}" (${srv.price.toLocaleString("vi-VN")}đ) vào phiếu ID ${ticket.ticketCode}${autoDispatchedWashStaff ? ` -> Tự động đẩy Gội cho ${autoDispatchedWashStaff}` : ""}`,
      });
    } else if (action === "REMOVE") {
      const itemId = String(body.itemId || "");
      const targetItem = ticket.items.find((i) => i.id === itemId);
      if (!targetItem) {
        return NextResponse.json({ error: "Không tìm thấy mục dịch vụ" }, { status: 404 });
      }
      await db.execute({
        sql: "DELETE FROM ticket_items WHERE id = ? AND ticket_id = ?",
        args: [itemId, ticketId],
      });
      await writeAuditLog({
        actorId: actor.id,
        actorName: actor.name,
        actorRole: actor.accountRole,
        action: "REMOVE_TICKET_ITEM",
        targetType: "TICKET",
        targetId: ticketId,
        detail: `Xóa dịch vụ "${targetItem.serviceNameSnapshot}" khỏi phiếu ID ${ticket.ticketCode}`,
      });
    } else if (action === "UPDATE_PRICE") {
      if (actor.accountRole === "STAFF") {
        return NextResponse.json(
          { error: "Chỉ Thu ngân hoặc Chủ tiệm mới được sửa giá trên phiếu" },
          { status: 403 }
        );
      }
      const itemId = String(body.itemId || "");
      const newPrice = Math.max(0, Number(body.unitPrice ?? 0));
      const targetItem = ticket.items.find((i) => i.id === itemId);
      if (!targetItem) {
        return NextResponse.json({ error: "Không tìm thấy mục dịch vụ" }, { status: 404 });
      }
      await db.execute({
        sql: "UPDATE ticket_items SET unit_price_snapshot = ? WHERE id = ?",
        args: [newPrice, itemId],
      });
      await writeAuditLog({
        actorId: actor.id,
        actorName: actor.name,
        actorRole: actor.accountRole,
        action: "EDIT_TICKET_PRICE",
        targetType: "TICKET",
        targetId: ticketId,
        detail: `Sửa giá "${targetItem.serviceNameSnapshot}" trên phiếu ID ${ticket.ticketCode}: ${targetItem.unitPriceSnapshot.toLocaleString("vi-VN")}đ -> ${newPrice.toLocaleString("vi-VN")}đ`,
      });
    } else if (action === "TOGGLE_DONE") {
      const itemId = String(body.itemId || "");
      const targetItem = ticket.items.find((i) => i.id === itemId);
      if (!targetItem) {
        return NextResponse.json({ error: "Không tìm thấy mục dịch vụ" }, { status: 404 });
      }
      const nextStatus = targetItem.status === "DONE" ? "PENDING" : "DONE";
      await db.execute({
        sql: "UPDATE ticket_items SET status = ? WHERE id = ?",
        args: [nextStatus, itemId],
      });
    }

    await bumpSyncVersion();
    const updated = await getSalonState();
    return NextResponse.json({ state: updated, autoDispatchedWashStaff });
  } catch (err) {
    console.error("POST /api/tickets/[id]/items error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Lỗi cập nhật dịch vụ" },
      { status: 500 }
    );
  }
}
