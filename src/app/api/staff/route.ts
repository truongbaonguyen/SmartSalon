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
        { error: "Chỉ Thu ngân hoặc Chủ tiệm được quản lý nhân sự" },
        { status: 403 }
      );
    }

    const staffId = String(body.id || "");
    const baseSalary = Math.max(0, Number(body.baseSalary ?? 0));
    const pin = body.pin ? String(body.pin) : undefined;
    const skillTags = Array.isArray(body.skillTags)
      ? body.skillTags.map(String)
      : undefined;

    if (!staffId) {
      return NextResponse.json({ error: "Thiếu mã nhân sự" }, { status: 400 });
    }

    const res = await db.execute({
      sql: "SELECT * FROM staff WHERE id = ?",
      args: [staffId],
    });
    if (res.rows.length === 0) {
      return NextResponse.json({ error: "Không tìm thấy nhân sự" }, { status: 404 });
    }
    const current = res.rows[0];

    const newPin = pin || String(current.pin);
    const newTags = skillTags ? JSON.stringify(skillTags) : String(current.skill_tags);

    await db.execute({
      sql: "UPDATE staff SET base_salary = ?, pin = ?, skill_tags = ? WHERE id = ?",
      args: [baseSalary, newPin, newTags, staffId],
    });

    await writeAuditLog({
      actorId: actor.id,
      actorName: actor.name,
      actorRole: actor.accountRole,
      action: "UPDATE_STAFF",
      targetType: "STAFF",
      targetId: staffId,
      detail: `Cập nhật thông tin ${current.name}: Lương cứng ${baseSalary.toLocaleString("vi-VN")}đ`,
    });

    await bumpSyncVersion();
    const updated = await getSalonState();
    return NextResponse.json({ state: updated });
  } catch (err) {
    console.error("POST /api/staff error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Lỗi cập nhật nhân sự" },
      { status: 500 }
    );
  }
}
