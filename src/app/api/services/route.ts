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
        { error: "Chỉ Thu ngân hoặc Chủ tiệm được quản lý danh mục dịch vụ" },
        { status: 403 }
      );
    }

    const action = String(body.action || "UPSERT"); // UPSERT | DELETE

    if (action === "DELETE") {
      const id = String(body.id || "");
      const existing = await db.execute({
        sql: "SELECT name FROM services WHERE id = ?",
        args: [id],
      });
      await db.execute({
        sql: "UPDATE services SET active = 0 WHERE id = ?",
        args: [id],
      });
      await writeAuditLog({
        actorId: actor.id,
        actorName: actor.name,
        actorRole: actor.accountRole,
        action: "DELETE_SERVICE",
        targetType: "SERVICE",
        targetId: id,
        detail: `Ẩn/xóa dịch vụ "${existing.rows[0]?.name ?? id}" khỏi danh mục (hóa đơn cũ vẫn giữ nguyên snapshot)`,
      });
    } else {
      const id = body.id
        ? String(body.id)
        : `srv-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const name = String(body.name || "").trim();
      const category = String(body.category || "Khác");
      const price = Math.max(0, Number(body.price ?? 0));
      const durationMin = Math.max(5, Number(body.durationMin ?? 30));
      const tetSurcharge = Math.max(0, Number(body.tetSurcharge ?? 0));
      const requiredSkill = body.requiredSkill ? String(body.requiredSkill) : null;
      const commMainPct = Math.max(0, Number(body.commMainPct ?? 0));
      const commWashPct = Math.max(0, Number(body.commWashPct ?? 0));
      const commAssistPct = Math.max(0, Number(body.commAssistPct ?? 0));

      if (!name) {
        return NextResponse.json({ error: "Tên dịch vụ không được trống" }, { status: 400 });
      }

      const existing = await db.execute({
        sql: "SELECT price FROM services WHERE id = ?",
        args: [id],
      });

      await db.execute({
        sql: `INSERT INTO services (id, name, category, price, duration_min, tet_surcharge, required_skill, comm_main_pct, comm_wash_pct, comm_assist_pct, active)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
              ON CONFLICT(id) DO UPDATE SET
                name = excluded.name,
                category = excluded.category,
                price = excluded.price,
                duration_min = excluded.duration_min,
                tet_surcharge = excluded.tet_surcharge,
                required_skill = excluded.required_skill,
                comm_main_pct = excluded.comm_main_pct,
                comm_wash_pct = excluded.comm_wash_pct,
                comm_assist_pct = excluded.comm_assist_pct,
                active = 1`,
        args: [
          id,
          name,
          category,
          price,
          durationMin,
          tetSurcharge,
          requiredSkill,
          commMainPct,
          commWashPct,
          commAssistPct,
        ],
      });

      await writeAuditLog({
        actorId: actor.id,
        actorName: actor.name,
        actorRole: actor.accountRole,
        action: existing.rows.length > 0 ? "UPDATE_SERVICE" : "CREATE_SERVICE",
        targetType: "SERVICE",
        targetId: id,
        detail: `${existing.rows.length > 0 ? "Cập nhật" : "Thêm"} dịch vụ "${name}": ${price.toLocaleString("vi-VN")}đ (Phụ thu Tết: ${tetSurcharge.toLocaleString("vi-VN")}đ, HH Chính/Gội/Phụ: ${commMainPct}%/${commWashPct}%/${commAssistPct}%)`,
      });
    }

    await bumpSyncVersion();
    const updated = await getSalonState();
    return NextResponse.json({ state: updated });
  } catch (err) {
    console.error("POST /api/services error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Lỗi cập nhật dịch vụ" },
      { status: 500 }
    );
  }
}
