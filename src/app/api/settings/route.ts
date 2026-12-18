import { NextResponse } from "next/server";
import { bumpSyncVersion, db, ensureDbReady, writeAuditLog } from "@/lib/db";
import { getActorInfo, getSalonState } from "@/lib/salon";

export async function POST(req: Request) {
  try {
    await ensureDbReady();
    const body = await req.json();
    const actorId = String(body.actorId || "cashier");
    const actor = await getActorInfo(actorId);

    if (actor.accountRole === "STAFF") {
      return NextResponse.json(
        { error: "Chỉ Thu ngân hoặc Chủ tiệm được thay đổi cấu hình" },
        { status: 403 }
      );
    }

    const action = String(body.action || "");

    if (action === "TOGGLE_MODE") {
      const mode = body.operationMode === "TET" ? "TET" : "NORMAL";
      await db.execute({
        sql: `INSERT INTO salon_settings (key, value) VALUES ('operation_mode', ?)
              ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
        args: [mode],
      });
      await writeAuditLog({
        actorId: actor.id,
        actorName: actor.name,
        actorRole: actor.accountRole,
        action: "SWITCH_OPERATION_MODE",
        targetType: "SETTING",
        targetId: "operation_mode",
        detail: `Chuyển chế độ vận hành sang ${mode === "TET" ? "Mode Tết (Xoay tua theo cặp)" : "Mode thường (3 hàng đợi độc lập)"}`,
      });
    } else if (action === "TOGGLE_TET_SURCHARGE") {
      const enabled = Boolean(body.tetSurchargeEnabled);
      await db.execute({
        sql: `INSERT INTO salon_settings (key, value) VALUES ('tet_surcharge_enabled', ?)
              ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
        args: [enabled ? "true" : "false"],
      });
      await writeAuditLog({
        actorId: actor.id,
        actorName: actor.name,
        actorRole: actor.accountRole,
        action: "TOGGLE_TET_SURCHARGE",
        targetType: "SETTING",
        targetId: "tet_surcharge_enabled",
        detail: `${enabled ? "Bật" : "Tắt"} phụ thu lễ/Tết cho các dịch vụ thêm mới`,
      });
    } else if (action === "UPDATE_PAIR") {
      const pairId = String(body.pairId || "");
      const mainStaffId = String(body.mainStaffId || "");
      const assistStaffId = String(body.assistStaffId || "");
      const mainSharePct = Math.min(100, Math.max(0, Number(body.mainSharePct ?? 70)));
      const assistSharePct = 100 - mainSharePct;

      const mainRes = await db.execute({
        sql: "SELECT short_name, is_backup FROM staff WHERE id = ?",
        args: [mainStaffId],
      });
      const assistRes = await db.execute({
        sql: "SELECT short_name FROM staff WHERE id = ?",
        args: [assistStaffId],
      });
      if (mainRes.rows.length === 0 || assistRes.rows.length === 0) {
        return NextResponse.json({ error: "Nhân sự ghép cặp không hợp lệ" }, { status: 400 });
      }

      const isBackup = Number(mainRes.rows[0].is_backup) === 1 ? 1 : 0;

      await db.execute({
        sql: `UPDATE tet_pairs SET main_staff_id = ?, assist_staff_id = ?, main_share_pct = ?, assist_share_pct = ?, is_backup = ? WHERE id = ?`,
        args: [mainStaffId, assistStaffId, mainSharePct, assistSharePct, isBackup, pairId],
      });

      await writeAuditLog({
        actorId: actor.id,
        actorName: actor.name,
        actorRole: actor.accountRole,
        action: "UPDATE_TET_PAIR",
        targetType: "TET_PAIR",
        targetId: pairId,
        detail: `Ghép cặp ${pairId}: ${mainRes.rows[0].short_name} (${mainSharePct}%) + ${assistRes.rows[0].short_name} (${assistSharePct}%)`,
      });
    } else if (action === "UPDATE_BANK_INFO") {
      const bankInfo = {
        bankName: String(body.bankName || "Vietcombank"),
        accountNo: String(body.accountNo || ""),
        accountName: String(body.accountName || ""),
      };
      await db.execute({
        sql: `INSERT INTO salon_settings (key, value) VALUES ('bank_info', ?)
              ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
        args: [JSON.stringify(bankInfo)],
      });
      if (body.salonName) {
        await db.execute({
          sql: `INSERT INTO salon_settings (key, value) VALUES ('salon_name', ?)
                ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
          args: [String(body.salonName)],
        });
      }
    }

    await bumpSyncVersion();
    const updated = await getSalonState();
    return NextResponse.json({ state: updated });
  } catch (err) {
    console.error("POST /api/settings error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Lỗi cập nhật cấu hình" },
      { status: 500 }
    );
  }
}
