import { NextResponse } from "next/server";
import { bumpSyncVersion, db, ensureDbReady, writeAuditLog } from "@/lib/db";
import { getActorInfo, getSalonState } from "@/lib/salon";
import { getVnTodayDate, nowIso } from "@/lib/time";
import type { AttendanceStatus } from "@/lib/types";

export async function POST(req: Request) {
  try {
    await ensureDbReady();
    const body = await req.json();
    const actorId = String(body.actorId || "cashier");
    const actor = await getActorInfo(actorId);

    if (actor.accountRole === "STAFF") {
      return NextResponse.json(
        { error: "Chỉ Thu ngân hoặc Chủ tiệm được chấm công" },
        { status: 403 }
      );
    }

    const today = String(body.workDate || getVnTodayDate());
    const now = nowIso();

    if (body.action === "CHECK_IN_ALL") {
      const staffRes = await db.execute("SELECT id FROM staff WHERE active = 1");
      for (const row of staffRes.rows) {
        const sid = String(row.id);
        await db.execute({
          sql: `INSERT INTO attendance (id, work_date, staff_id, status, check_in_at, note)
                VALUES (?, ?, ?, 'WORKING', ?, 'Check-in đầu ca đồng loạt')
                ON CONFLICT(work_date, staff_id) DO UPDATE SET
                  status = CASE WHEN attendance.status = 'ABSENT' THEN 'ABSENT' ELSE 'WORKING' END,
                  check_in_at = COALESCE(attendance.check_in_at, excluded.check_in_at)`,
          args: [`att-${today}-${sid}`, today, sid, now],
        });
      }
      await writeAuditLog({
        actorId: actor.id,
        actorName: actor.name,
        actorRole: actor.accountRole,
        action: "ATTENDANCE_BULK_CHECKIN",
        targetType: "ATTENDANCE",
        targetId: today,
        detail: `Check-in đầu ca cả tiệm ngày ${today}`,
      });
    } else {
      const staffId = String(body.staffId || "");
      const status = String(body.status || "WORKING") as AttendanceStatus;
      const note = body.note ? String(body.note) : null;

      const staffRes = await db.execute({
        sql: "SELECT name FROM staff WHERE id = ?",
        args: [staffId],
      });
      if (staffRes.rows.length === 0) {
        return NextResponse.json({ error: "Không tìm thấy nhân sự" }, { status: 404 });
      }

      const existing = await db.execute({
        sql: "SELECT check_in_at FROM attendance WHERE work_date = ? AND staff_id = ?",
        args: [today, staffId],
      });

      const checkInAt =
        status === "ABSENT"
          ? null
          : existing.rows[0]?.check_in_at
            ? String(existing.rows[0].check_in_at)
            : now;
      const checkOutAt = status === "CHECKED_OUT" ? now : null;

      await db.execute({
        sql: `INSERT INTO attendance (id, work_date, staff_id, status, check_in_at, check_out_at, note)
              VALUES (?, ?, ?, ?, ?, ?, ?)
              ON CONFLICT(work_date, staff_id) DO UPDATE SET
                status = excluded.status,
                check_in_at = COALESCE(excluded.check_in_at, attendance.check_in_at),
                check_out_at = excluded.check_out_at,
                note = excluded.note`,
        args: [`att-${today}-${staffId}`, today, staffId, status, checkInAt, checkOutAt, note],
      });

      await writeAuditLog({
        actorId: actor.id,
        actorName: actor.name,
        actorRole: actor.accountRole,
        action: "ATTENDANCE_UPDATE",
        targetType: "ATTENDANCE",
        targetId: `${today}:${staffId}`,
        detail: `Chấm công ${staffRes.rows[0].name} (${today}): ${status}${note ? ` - ${note}` : ""}`,
      });
    }

    await bumpSyncVersion();
    const updated = await getSalonState();
    return NextResponse.json({ state: updated });
  } catch (err) {
    console.error("POST /api/attendance error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Lỗi chấm công" },
      { status: 500 }
    );
  }
}
