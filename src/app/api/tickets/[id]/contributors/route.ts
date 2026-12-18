import { NextResponse } from "next/server";
import { bumpSyncVersion, db, ensureDbReady, writeAuditLog } from "@/lib/db";
import {
  assertDateNotLocked,
  getActorInfo,
  getSalonState,
  getTicketsWithDetails,
} from "@/lib/salon";
import { nowIso } from "@/lib/time";
import type { RoleInTicket } from "@/lib/types";

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    await ensureDbReady();
    const { id: ticketId } = await context.params;
    const body = await req.json();
    const actorId = String(body.actorId || "cashier");
    const action = String(body.action || "");

    const tickets = await getTicketsWithDetails("WHERE id = ?", [ticketId]);
    const ticket = tickets[0];
    if (!ticket) {
      return NextResponse.json({ error: "Không tìm thấy phiếu" }, { status: 404 });
    }
    await assertDateNotLocked(ticket.workDate);

    if (ticket.status === "PAID" || ticket.status === "CANCELLED") {
      return NextResponse.json(
        { error: "Phiếu đã thanh toán hoặc đã hủy" },
        { status: 400 }
      );
    }

    const actor = await getActorInfo(actorId);
    const state = await getSalonState();
    const now = nowIso();

    if (action === "JOIN_ASSIST") {
      const targetStaffId = String(body.staffId || actor.id);
      const staff = state.staff.find((s) => s.id === targetStaffId);
      if (!staff) {
        return NextResponse.json({ error: "Không tìm thấy nhân sự" }, { status: 404 });
      }

      const already = ticket.contributors.find(
        (c) => c.staffId === staff.id && c.roleInTicket === "Phụ"
      );
      if (already) {
        return NextResponse.json(
          { error: `${staff.shortName} đã tham gia hỗ trợ phiếu này rồi` },
          { status: 400 }
        );
      }

      await db.execute({
        sql: `INSERT INTO ticket_contributors (id, ticket_id, staff_id, staff_name_snapshot, role_in_ticket, pair_share_pct, acknowledged_at, joined_at, status)
              VALUES (?, ?, ?, ?, 'Phụ', NULL, ?, ?, 'ACTIVE')`,
        args: [
          `tc-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          ticketId,
          staff.id,
          staff.name,
          now,
          now,
        ],
      });

      // Rotate Luồng 3: Thợ phụ queue
      if (staff.queueAssistOrder < 9000) {
        const maxRes = await db.execute(
          "SELECT COALESCE(MAX(queue_assist_order), 0) as m FROM staff WHERE queue_assist_order < 9000"
        );
        await db.execute({
          sql: "UPDATE staff SET queue_assist_order = ? WHERE id = ?",
          args: [Number(maxRes.rows[0]?.m ?? 0) + 1, staff.id],
        });
      }

      await writeAuditLog({
        actorId: actor.id,
        actorName: actor.name,
        actorRole: actor.accountRole,
        action: "JOIN_ASSIST",
        targetType: "TICKET",
        targetId: ticketId,
        detail: `${staff.shortName} tham gia hỗ trợ (Phụ) phiếu ID ${ticket.ticketCode} (${ticket.customerName})`,
      });
    } else if (action === "SWITCH_TO_WASH_SPECIALIST") {
      // Exception in Mode Tết or manual push to [Thợ gội]
      const targetWash = body.staffId
        ? state.staff.find((s) => s.id === String(body.staffId))
        : state.queues.washQueue[0] ||
          state.staff.find((s) => s.skillTags.includes("Thợ gội") && s.active);

      if (!targetWash) {
        return NextResponse.json(
          { error: "Không tìm thấy nhân sự có tag [Thợ gội]" },
          { status: 404 }
        );
      }

      // Remove existing 'Gội' contributor if swapping
      await db.execute({
        sql: "DELETE FROM ticket_contributors WHERE ticket_id = ? AND role_in_ticket = 'Gội'",
        args: [ticketId],
      });

      await db.execute({
        sql: `INSERT INTO ticket_contributors (id, ticket_id, staff_id, staff_name_snapshot, role_in_ticket, pair_share_pct, acknowledged_at, joined_at, status)
              VALUES (?, ?, ?, ?, 'Gội', NULL, NULL, ?, 'ACTIVE')`,
        args: [
          `tc-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          ticketId,
          targetWash.id,
          targetWash.name,
          now,
        ],
      });

      if (targetWash.queueWashOrder < 9000) {
        const maxWash = await db.execute(
          "SELECT COALESCE(MAX(queue_wash_order), 0) as m FROM staff WHERE queue_wash_order < 9000"
        );
        await db.execute({
          sql: "UPDATE staff SET queue_wash_order = ? WHERE id = ?",
          args: [Number(maxWash.rows[0]?.m ?? 0) + 1, targetWash.id],
        });
      }

      await writeAuditLog({
        actorId: actor.id,
        actorName: actor.name,
        actorRole: actor.accountRole,
        action: "ASSIGN_WASH_SPECIALIST",
        targetType: "TICKET",
        targetId: ticketId,
        detail: `Đẩy/đổi phần Gội của phiếu ID ${ticket.ticketCode} sang ${targetWash.shortName} [Thợ gội]`,
      });
    } else if (action === "ACKNOWLEDGE_WASH") {
      const targetStaffId = String(body.staffId || actor.id);
      await db.execute({
        sql: "UPDATE ticket_contributors SET acknowledged_at = ? WHERE ticket_id = ? AND staff_id = ? AND role_in_ticket = 'Gội'",
        args: [now, ticketId, targetStaffId],
      });
    } else if (action === "SWAP_CONTRIBUTOR") {
      if (actor.accountRole === "STAFF") {
        return NextResponse.json(
          { error: "Chỉ Thu ngân hoặc Chủ tiệm mới được đổi người nhận tua" },
          { status: 403 }
        );
      }
      const newStaffId = String(body.staffId || "");
      const roleInTicket = (String(body.roleInTicket || "Chính") as RoleInTicket);
      const newStaff = state.staff.find((s) => s.id === newStaffId);
      if (!newStaff) {
        return NextResponse.json({ error: "Nhân sự không tồn tại" }, { status: 404 });
      }

      const finalRole: RoleInTicket =
        (roleInTicket === "Chính" || roleInTicket === "Dự bị") && newStaff.isBackup
          ? "Dự bị"
          : roleInTicket === "Dự bị" && !newStaff.isBackup
            ? "Chính"
            : roleInTicket;

      if (finalRole === "Chính" || finalRole === "Dự bị") {
        await db.execute({
          sql: "DELETE FROM ticket_contributors WHERE ticket_id = ? AND role_in_ticket IN ('Chính', 'Dự bị')",
          args: [ticketId],
        });
      } else {
        await db.execute({
          sql: "DELETE FROM ticket_contributors WHERE ticket_id = ? AND role_in_ticket = ?",
          args: [ticketId, finalRole],
        });
      }

      await db.execute({
        sql: `INSERT INTO ticket_contributors (id, ticket_id, staff_id, staff_name_snapshot, role_in_ticket, pair_share_pct, acknowledged_at, joined_at, status)
              VALUES (?, ?, ?, ?, ?, NULL, ?, ?, 'ACTIVE')`,
        args: [
          `tc-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          ticketId,
          newStaff.id,
          newStaff.name,
          finalRole,
          now,
          now,
        ],
      });

      await writeAuditLog({
        actorId: actor.id,
        actorName: actor.name,
        actorRole: actor.accountRole,
        action: "SWAP_TOUR_STAFF",
        targetType: "TICKET",
        targetId: ticketId,
        detail: `Đổi vai trò [${finalRole}] trên phiếu ID ${ticket.ticketCode} sang ${newStaff.name}`,
      });
    } else if (action === "REMOVE") {
      if (actor.accountRole === "STAFF") {
        return NextResponse.json(
          { error: "Chỉ Thu ngân hoặc Chủ tiệm được xóa người tham gia" },
          { status: 403 }
        );
      }
      const contributorId = String(body.contributorId || "");
      const target = ticket.contributors.find((c) => c.id === contributorId);
      if (target) {
        await db.execute({
          sql: "DELETE FROM ticket_contributors WHERE id = ? AND ticket_id = ?",
          args: [contributorId, ticketId],
        });
        await writeAuditLog({
          actorId: actor.id,
          actorName: actor.name,
          actorRole: actor.accountRole,
          action: "REMOVE_CONTRIBUTOR",
          targetType: "TICKET",
          targetId: ticketId,
          detail: `Gỡ ${target.staffNameSnapshot} (${target.roleInTicket}) khỏi phiếu ID ${ticket.ticketCode}`,
        });
      }
    } else {
      return NextResponse.json({ error: "Hành động không hợp lệ" }, { status: 400 });
    }

    await bumpSyncVersion();
    const updated = await getSalonState();
    return NextResponse.json({ state: updated });
  } catch (err) {
    console.error("POST /api/tickets/[id]/contributors error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Lỗi cập nhật nhân sự phiếu" },
      { status: 500 }
    );
  }
}
