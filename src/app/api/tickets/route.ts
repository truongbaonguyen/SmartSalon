import { NextResponse } from "next/server";
import { bumpSyncVersion, db, ensureDbReady, writeAuditLog } from "@/lib/db";
import { getActorInfo, getSalonState } from "@/lib/salon";
import { getVnTodayDate, nowIso } from "@/lib/time";

export async function POST(req: Request) {
  try {
    await ensureDbReady();
    const body = await req.json();
    const actorId = String(body.actorId || "cashier");
    const customerName = String(body.customerName || "").trim();
    const chairName = String(body.chairName || "Ghế 1").trim();
    const entryType: "SERVICE" | "WASH_ONLY" =
      body.entryType === "WASH_ONLY" ? "WASH_ONLY" : "SERVICE";
    const targetStaffId = body.targetStaffId ? String(body.targetStaffId) : null;
    const targetPairId = body.targetPairId ? String(body.targetPairId) : null;
    const useBackupOwner = Boolean(body.useBackupOwner);
    const notes = body.notes ? String(body.notes) : null;

    if (!customerName) {
      return NextResponse.json(
        { error: "Vui lòng nhập tên khách hàng" },
        { status: 400 }
      );
    }

    const state = await getSalonState();
    const actor = await getActorInfo(actorId);
    const today = getVnTodayDate();
    const now = nowIso();

    // Generate daily sequential ticket code (001, 002, ...)
    const countRes = await db.execute({
      sql: "SELECT COUNT(*) as cnt FROM tickets WHERE work_date = ?",
      args: [today],
    });
    const nextNum = Number(countRes.rows[0]?.cnt ?? 0) + 1;
    const ticketCode = String(nextNum).padStart(3, "0");
    const ticketId = `t-${today}-${ticketCode}-${Math.random().toString(36).slice(2, 6)}`;

    const contributorsToAdd: Array<{
      staffId: string;
      staffName: string;
      role: "Chính" | "Phụ" | "Gội" | "Dự bị";
      pairSharePct: number | null;
      acknowledgedAt: string | null;
    }> = [];

    let assignedPairId: string | null = null;
    let auditDetail = `Tạo phiếu ID ${ticketCode} - ${customerName} (${chairName})`;

    if (state.operationMode === "TET" && entryType === "SERVICE") {
      // Mode Tết: Pair queue rotation
      const allEligiblePairs = [...state.queues.tetPairQueue, ...state.queues.tetBackupPairs];
      let chosenPair = targetPairId
        ? allEligiblePairs.find((p) => p.id === targetPairId)
        : useBackupOwner
          ? state.queues.tetBackupPairs[0]
          : state.queues.tetPairQueue[0] || state.queues.tetBackupPairs[0];

      if (!chosenPair && state.tetPairs.length > 0) {
        return NextResponse.json(
          { error: "Không có cặp thợ nào đang check-in làm việc hôm nay" },
          { status: 400 }
        );
      }

      if (chosenPair) {
        assignedPairId = chosenPair.id;
        const mainStaff = state.staff.find((s) => s.id === chosenPair!.mainStaffId);
        const assistStaff = state.staff.find((s) => s.id === chosenPair!.assistStaffId);

        if (mainStaff) {
          contributorsToAdd.push({
            staffId: mainStaff.id,
            staffName: mainStaff.name,
            role: mainStaff.isBackup ? "Dự bị" : "Chính",
            pairSharePct: chosenPair.mainSharePct,
            acknowledgedAt: now,
          });
        }
        if (assistStaff && chosenPair.assistOnline) {
          contributorsToAdd.push({
            staffId: assistStaff.id,
            staffName: assistStaff.name,
            role: "Phụ",
            pairSharePct: chosenPair.assistSharePct,
            acknowledgedAt: now,
          });
        }

        // Rotate pair if non-backup
        if (!chosenPair.isBackup) {
          const maxRes = await db.execute(
            "SELECT COALESCE(MAX(queue_order), 0) as m FROM tet_pairs WHERE is_backup = 0"
          );
          const nextOrder = Number(maxRes.rows[0]?.m ?? 0) + 1;
          await db.execute({
            sql: "UPDATE tet_pairs SET queue_order = ? WHERE id = ?",
            args: [nextOrder, chosenPair.id],
          });
        }

        auditDetail += ` [Mode Tết: ${chosenPair.name}]`;
      }
    } else if (entryType === "WASH_ONLY") {
      // Wash-only flow: push to [Thợ gội] queue
      const washStaff = targetStaffId
        ? state.staff.find((s) => s.id === targetStaffId)
        : state.queues.washQueue[0] || state.queues.assistQueue[0];

      if (!washStaff) {
        return NextResponse.json(
          { error: "Chưa có nhân sự có kỹ năng [Thợ gội] đang check-in hôm nay" },
          { status: 400 }
        );
      }

      contributorsToAdd.push({
        staffId: washStaff.id,
        staffName: washStaff.name,
        role: "Gội",
        pairSharePct: null,
        acknowledgedAt: null,
      });

      const maxWashRes = await db.execute(
        "SELECT COALESCE(MAX(queue_wash_order), 0) as m FROM staff WHERE queue_wash_order < 9000"
      );
      const nextWashOrder = Number(maxWashRes.rows[0]?.m ?? 0) + 1;
      if (washStaff.queueWashOrder < 9000) {
        await db.execute({
          sql: "UPDATE staff SET queue_wash_order = ? WHERE id = ?",
          args: [nextWashOrder, washStaff.id],
        });
      }
      auditDetail += ` [Chỉ gội -> ${washStaff.shortName}]`;
    } else {
      // Mode Thường: Luồng 1 - Tua Thợ chính (hoặc chỉ định Chủ tiệm Dự bị)
      const mainPool = [...state.queues.mainQueue, ...state.queues.backupStaff];
      const chosenMain = targetStaffId
        ? mainPool.find((s) => s.id === targetStaffId) ||
          state.staff.find((s) => s.id === targetStaffId)
        : useBackupOwner
          ? state.queues.backupStaff[0]
          : state.queues.mainQueue[0] || state.queues.backupStaff[0];

      if (!chosenMain) {
        return NextResponse.json(
          { error: "Chưa có Thợ chính hoặc Chủ tiệm nào đang check-in hôm nay" },
          { status: 400 }
        );
      }

      const role: "Chính" | "Dự bị" = chosenMain.isBackup ? "Dự bị" : "Chính";
      contributorsToAdd.push({
        staffId: chosenMain.id,
        staffName: chosenMain.name,
        role,
        pairSharePct: null,
        acknowledgedAt: now,
      });

      // Rotate main queue only if non-backup
      if (!chosenMain.isBackup) {
        const maxMainRes = await db.execute(
          "SELECT COALESCE(MAX(queue_main_order), 0) as m FROM staff WHERE is_backup = 0 AND queue_main_order < 9000"
        );
        const nextMainOrder = Number(maxMainRes.rows[0]?.m ?? 0) + 1;
        await db.execute({
          sql: "UPDATE staff SET queue_main_order = ? WHERE id = ?",
          args: [nextMainOrder, chosenMain.id],
        });
      }

      auditDetail += ` [Giao ${role}: ${chosenMain.shortName}]`;
    }

    await db.execute({
      sql: `INSERT INTO tickets (id, ticket_code, work_date, customer_name, chair_name, entry_type, mode_at_creation, tet_pair_id, status, discount_amount, extra_surcharge, cash_amount, transfer_amount, notes, created_by, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'IN_PROGRESS', 0, 0, 0, 0, ?, ?, ?)`,
      args: [
        ticketId,
        ticketCode,
        today,
        customerName,
        chairName,
        entryType,
        state.operationMode,
        assignedPairId,
        notes,
        actor.id,
        now,
      ],
    });

    for (const c of contributorsToAdd) {
      await db.execute({
        sql: `INSERT INTO ticket_contributors (id, ticket_id, staff_id, staff_name_snapshot, role_in_ticket, pair_share_pct, acknowledged_at, joined_at, status)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'ACTIVE')`,
        args: [
          `tc-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          ticketId,
          c.staffId,
          c.staffName,
          c.role,
          c.pairSharePct,
          c.acknowledgedAt,
          now,
        ],
      });
    }

    // If WASH_ONLY, automatically add default "Gội đầu / Gội xả thư giãn" item so price & wash role are ready
    if (entryType === "WASH_ONLY") {
      const washService =
        state.services.find((s) => s.requiredSkill === "Thợ gội") ||
        state.services.find((s) => s.category === "Gội");
      if (washService) {
        const surcharge = state.tetSurchargeEnabled ? washService.tetSurcharge : 0;
        await db.execute({
          sql: `INSERT INTO ticket_items (id, ticket_id, service_id, service_name_snapshot, category_snapshot, required_skill_snapshot, unit_price_snapshot, tet_surcharge_snapshot, quantity, comm_main_pct_snapshot, comm_wash_pct_snapshot, comm_assist_pct_snapshot, status, added_by, added_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, 'PENDING', ?, ?)`,
          args: [
            `ti-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            ticketId,
            washService.id,
            washService.name,
            washService.category,
            washService.requiredSkill,
            washService.price,
            surcharge,
            washService.commMainPct,
            washService.commWashPct,
            washService.commAssistPct,
            actor.id,
            now,
          ],
        });
      }
    }

    await writeAuditLog({
      actorId: actor.id,
      actorName: actor.name,
      actorRole: actor.accountRole,
      action: "CREATE_TICKET",
      targetType: "TICKET",
      targetId: ticketId,
      detail: auditDetail,
    });

    await bumpSyncVersion();
    const updated = await getSalonState();
    return NextResponse.json({ ticketId, ticketCode, state: updated });
  } catch (err) {
    console.error("POST /api/tickets error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Lỗi tạo phiếu khách" },
      { status: 500 }
    );
  }
}
