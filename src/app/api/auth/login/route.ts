import { NextResponse } from "next/server";
import { db, ensureDbReady } from "@/lib/db";

export async function POST(req: Request) {
  try {
    await ensureDbReady();
    const body = await req.json();
    const staffId = String(body.staffId || "");
    const pin = String(body.pin || "");

    const res = await db.execute({
      sql: "SELECT id, name, short_name, account_role, pin, skill_tags, is_backup FROM staff WHERE id = ? AND active = 1",
      args: [staffId],
    });

    if (res.rows.length === 0) {
      return NextResponse.json({ error: "Không tìm thấy tài khoản" }, { status: 404 });
    }

    const row = res.rows[0];
    if (pin && String(row.pin) !== pin) {
      return NextResponse.json({ error: "Mã PIN không đúng" }, { status: 401 });
    }

    return NextResponse.json({
      user: {
        id: String(row.id),
        name: String(row.name),
        shortName: String(row.short_name),
        accountRole: String(row.account_role),
        skillTags: JSON.parse(String(row.skill_tags ?? "[]")),
        isBackup: Number(row.is_backup) === 1,
      },
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Lỗi đăng nhập" },
      { status: 500 }
    );
  }
}
