import { NextResponse } from "next/server";
import { db, ensureDbReady } from "@/lib/db";
import { getSalonState } from "@/lib/salon";

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const checkVersionOnly = searchParams.get("checkVersion") === "1";

    await ensureDbReady();
    if (checkVersionOnly) {
      const res = await db.execute({
        sql: "SELECT value FROM salon_settings WHERE key = 'sync_version'",
        args: [],
      });
      return NextResponse.json({
        syncVersion: Number(res.rows[0]?.value ?? "1"),
      });
    }

    const state = await getSalonState();
    return NextResponse.json(state);
  } catch (err) {
    console.error("GET /api/state error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Lỗi tải trạng thái" },
      { status: 500 }
    );
  }
}
