import { NextResponse } from "next/server";
import { bumpSyncVersion, db, ensureDbReady, writeAuditLog } from "@/lib/db";
import {
  assertDateNotLocked,
  computeTicketCommissions,
  getActorInfo,
  getTicketsWithDetails,
} from "@/lib/salon";
import { getVnMonthPrefix, getVnTodayDate, nowIso } from "@/lib/time";

async function buildPayrollSummary(startDate: string, endDate: string) {
  const [staffRes, paidTickets, adjRes, locksRes] = await Promise.all([
    db.execute("SELECT * FROM staff WHERE active = 1 ORDER BY account_role, id"),
    getTicketsWithDetails(
      "WHERE status = 'PAID' AND work_date >= ? AND work_date <= ?",
      [startDate, endDate]
    ),
    db.execute({
      sql: "SELECT * FROM payroll_adjustments WHERE work_date >= ? AND work_date <= ? ORDER BY created_at DESC",
      args: [startDate, endDate],
    }),
    db.execute("SELECT * FROM payroll_locks ORDER BY locked_at DESC"),
  ]);

  const rowsMap = new Map<
    string,
    {
      staffId: string;
      name: string;
      shortName: string;
      accountRole: string;
      skillTags: string[];
      baseSalary: number;
      mainTours: number;
      assistTours: number;
      washTours: number;
      personalRevenue: number;
      mainCommission: number;
      assistCommission: number;
      washCommission: number;
      supportCommission: number;
      bonusTotal: number;
      tourBonusTotal: number;
      advanceTotal: number;
      penaltyTotal: number;
      netPay: number;
    }
  >();

  for (const r of staffRes.rows) {
    const id = String(r.id);
    rowsMap.set(id, {
      staffId: id,
      name: String(r.name),
      shortName: String(r.short_name),
      accountRole: String(r.account_role),
      skillTags: JSON.parse(String(r.skill_tags ?? "[]")),
      baseSalary: Number(r.base_salary ?? 0),
      mainTours: 0,
      assistTours: 0,
      washTours: 0,
      personalRevenue: 0,
      mainCommission: 0,
      assistCommission: 0,
      washCommission: 0,
      supportCommission: 0,
      bonusTotal: 0,
      tourBonusTotal: 0,
      advanceTotal: 0,
      penaltyTotal: 0,
      netPay: Number(r.base_salary ?? 0),
    });
  }

  for (const ticket of paidTickets) {
    const comms = computeTicketCommissions(ticket);
    for (const c of comms) {
      const row = rowsMap.get(c.staffId);
      if (!row) continue;
      if (c.roleInTicket === "Chính" || c.roleInTicket === "Dự bị") {
        row.mainTours += 1;
        row.personalRevenue += c.personalRevenue;
        row.mainCommission += c.commission;
      } else if (c.roleInTicket === "Gội") {
        row.washTours += 1;
        row.washCommission += c.commission;
      } else if (c.roleInTicket === "Phụ") {
        row.assistTours += 1;
        row.assistCommission += c.commission;
      }
    }
  }

  const adjustments = adjRes.rows.map((r) => ({
    id: String(r.id),
    workDate: String(r.work_date),
    staffId: String(r.staff_id),
    type: String(r.type) as "BONUS" | "TOUR_BONUS" | "ADVANCE" | "PENALTY",
    amount: Number(r.amount),
    note: String(r.note),
    createdBy: String(r.created_by),
    createdAt: String(r.created_at),
  }));

  for (const adj of adjustments) {
    const row = rowsMap.get(adj.staffId);
    if (!row) continue;
    if (adj.type === "BONUS") row.bonusTotal += adj.amount;
    else if (adj.type === "TOUR_BONUS") row.tourBonusTotal += adj.amount;
    else if (adj.type === "ADVANCE") row.advanceTotal += adj.amount;
    else if (adj.type === "PENALTY") row.penaltyTotal += adj.amount;
  }

  const rows = Array.from(rowsMap.values()).map((r) => {
    const supportCommission = r.assistCommission + r.washCommission;
    const netPay =
      r.baseSalary +
      r.mainCommission +
      supportCommission +
      r.bonusTotal +
      r.tourBonusTotal -
      r.advanceTotal -
      r.penaltyTotal;
    return { ...r, supportCommission, netPay };
  });

  const locks = locksRes.rows.map((l) => ({
    id: String(l.id),
    periodKey: String(l.period_key),
    startDate: String(l.start_date),
    endDate: String(l.end_date),
    summaryJson: String(l.summary_json),
    lockedBy: String(l.locked_by),
    lockedAt: String(l.locked_at),
  }));

  const overlappingLock = locks.find(
    (l) => l.startDate <= endDate && l.endDate >= startDate
  );

  return {
    startDate,
    endDate,
    ticketCount: paidTickets.length,
    rows,
    adjustments,
    locks,
    isLocked: Boolean(overlappingLock),
    activeLock: overlappingLock ?? null,
  };
}

export async function GET(req: Request) {
  try {
    await ensureDbReady();
    const { searchParams } = new URL(req.url);
    const monthPrefix = getVnMonthPrefix();
    const startDate = searchParams.get("startDate") || `${monthPrefix}-01`;
    const endDate = searchParams.get("endDate") || getVnTodayDate();

    const data = await buildPayrollSummary(startDate, endDate);
    return NextResponse.json(data);
  } catch (err) {
    console.error("GET /api/payroll error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Lỗi tính bảng lương" },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  try {
    await ensureDbReady();
    const body = await req.json();
    const actorId = String(body.actorId || "cashier");
    const actor = await getActorInfo(actorId);

    if (actor.accountRole === "STAFF") {
      return NextResponse.json(
        { error: "Chỉ Thu ngân hoặc Chủ tiệm được thao tác bảng lương" },
        { status: 403 }
      );
    }

    const action = String(body.action || "");
    const now = nowIso();

    if (action === "ADD_ADJUSTMENT") {
      const workDate = String(body.workDate || getVnTodayDate());
      await assertDateNotLocked(workDate);

      const staffId = String(body.staffId || "");
      const type = String(body.type || "BONUS");
      const amount = Math.max(0, Number(body.amount ?? 0));
      const note = String(body.note || "").trim() || type;

      if (!staffId || amount <= 0) {
        return NextResponse.json({ error: "Số tiền và nhân sự phải hợp lệ" }, { status: 400 });
      }

      const adjId = `adj-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      await db.execute({
        sql: `INSERT INTO payroll_adjustments (id, work_date, staff_id, type, amount, note, created_by, created_at)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        args: [adjId, workDate, staffId, type, amount, note, actor.id, now],
      });

      await writeAuditLog({
        actorId: actor.id,
        actorName: actor.name,
        actorRole: actor.accountRole,
        action: "PAYROLL_ADJUSTMENT",
        targetType: "PAYROLL",
        targetId: adjId,
        detail: `Ghi nhận ${type} ${amount.toLocaleString("vi-VN")}đ cho ${staffId} ngày ${workDate}: ${note}`,
      });
    } else if (action === "DELETE_ADJUSTMENT") {
      const id = String(body.id || "");
      const existing = await db.execute({
        sql: "SELECT work_date, note, amount FROM payroll_adjustments WHERE id = ?",
        args: [id],
      });
      if (existing.rows.length > 0) {
        await assertDateNotLocked(String(existing.rows[0].work_date));
        await db.execute({ sql: "DELETE FROM payroll_adjustments WHERE id = ?", args: [id] });
        await writeAuditLog({
          actorId: actor.id,
          actorName: actor.name,
          actorRole: actor.accountRole,
          action: "DELETE_PAYROLL_ADJUSTMENT",
          targetType: "PAYROLL",
          targetId: id,
          detail: `Xóa khoản điều chỉnh lương (${existing.rows[0].note})`,
        });
      }
    } else if (action === "LOCK_PERIOD") {
      const startDate = String(body.startDate || "");
      const endDate = String(body.endDate || "");
      const periodKey = `${startDate}_to_${endDate}`;
      await assertDateNotLocked(startDate);
      await assertDateNotLocked(endDate);

      const summary = await buildPayrollSummary(startDate, endDate);
      const lockId = `lock-${Date.now()}`;
      await db.execute({
        sql: `INSERT INTO payroll_locks (id, period_key, start_date, end_date, summary_json, locked_by, locked_at)
              VALUES (?, ?, ?, ?, ?, ?, ?)`,
        args: [
          lockId,
          periodKey,
          startDate,
          endDate,
          JSON.stringify(summary.rows),
          actor.name,
          now,
        ],
      });

      await writeAuditLog({
        actorId: actor.id,
        actorName: actor.name,
        actorRole: actor.accountRole,
        action: "LOCK_PAYROLL_PERIOD",
        targetType: "PAYROLL_LOCK",
        targetId: lockId,
        detail: `Khóa sổ kỳ lương từ ${startDate} đến ${endDate} (chống sửa lùi)`,
      });
    }

    await bumpSyncVersion();
    const startDate = String(body.startDate || `${getVnMonthPrefix()}-01`);
    const endDate = String(body.endDate || getVnTodayDate());
    const data = await buildPayrollSummary(startDate, endDate);
    return NextResponse.json(data);
  } catch (err) {
    console.error("POST /api/payroll error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Lỗi xử lý bảng lương" },
      { status: 500 }
    );
  }
}
