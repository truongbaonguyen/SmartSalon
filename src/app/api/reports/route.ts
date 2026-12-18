import { NextResponse } from "next/server";
import { db, ensureDbReady } from "@/lib/db";
import {
  computeTicketCommissions,
  computeTicketTotals,
  getTicketsWithDetails,
} from "@/lib/salon";
import { getVnMonthPrefix, getVnTodayDate } from "@/lib/time";

export async function GET(req: Request) {
  try {
    await ensureDbReady();
    const { searchParams } = new URL(req.url);
    const startDate = searchParams.get("startDate") || `${getVnMonthPrefix()}-01`;
    const endDate = searchParams.get("endDate") || getVnTodayDate();
    const search = (searchParams.get("search") || "").trim().toLowerCase();

    const [allTickets, allPaidAllTime, pairsRes, logsRes, staffRes] = await Promise.all([
      getTicketsWithDetails(
        "WHERE work_date >= ? AND work_date <= ?",
        [startDate, endDate]
      ),
      getTicketsWithDetails("WHERE status = 'PAID'", []),
      db.execute("SELECT * FROM tet_pairs"),
      db.execute("SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT 150"),
      db.execute("SELECT id, name, short_name, skill_tags, is_backup FROM staff"),
    ]);

    const paidTickets = allTickets.filter((t) => t.status === "PAID");
    const cancelledTickets = allTickets.filter((t) => t.status === "CANCELLED");

    let totalRevenue = 0;
    let totalCash = 0;
    let totalTransfer = 0;
    let upsellTickets = 0;

    const staffStatsMap = new Map<
      string,
      {
        staffId: string;
        name: string;
        mainTours: number;
        assistTours: number;
        washTours: number;
        personalRevenue: number;
        totalCommission: number;
      }
    >();

    for (const r of staffRes.rows) {
      staffStatsMap.set(String(r.id), {
        staffId: String(r.id),
        name: String(r.name),
        mainTours: 0,
        assistTours: 0,
        washTours: 0,
        personalRevenue: 0,
        totalCommission: 0,
      });
    }

    const pairStatsMap = new Map<
      string,
      { pairId: string; pairName: string; tours: number; revenue: number }
    >();
    for (const p of pairsRes.rows) {
      pairStatsMap.set(String(p.id), {
        pairId: String(p.id),
        pairName: String(p.name),
        tours: 0,
        revenue: 0,
      });
    }

    const dailyMap = new Map<
      string,
      { date: string; mode: "NORMAL" | "TET"; revenue: number; tickets: number }
    >();

    for (const t of paidTickets) {
      const totals = computeTicketTotals(t);
      totalRevenue += totals.finalTotal;
      totalCash += t.cashAmount;
      totalTransfer += t.transferAmount;

      const hasUpsell =
        t.items.length >= 2 ||
        t.items.some((i) => ["Uốn", "Nhuộm", "Phục hồi"].includes(i.categorySnapshot));
      if (hasUpsell) upsellTickets += 1;

      const comms = computeTicketCommissions(t);
      for (const c of comms) {
        const s = staffStatsMap.get(c.staffId);
        if (!s) continue;
        if (c.roleInTicket === "Chính" || c.roleInTicket === "Dự bị") {
          s.mainTours += 1;
          s.personalRevenue += c.personalRevenue;
        } else if (c.roleInTicket === "Phụ") {
          s.assistTours += 1;
        } else if (c.roleInTicket === "Gội") {
          s.washTours += 1;
        }
        s.totalCommission += c.commission;
      }

      if (t.tetPairId) {
        const ps = pairStatsMap.get(t.tetPairId);
        if (ps) {
          ps.tours += 1;
          ps.revenue += totals.finalTotal;
        }
      }

      const dayEntry = dailyMap.get(t.workDate) ?? {
        date: t.workDate,
        mode: t.modeAtCreation,
        revenue: 0,
        tickets: 0,
      };
      dayEntry.revenue += totals.finalTotal;
      dayEntry.tickets += 1;
      if (t.modeAtCreation === "TET") dayEntry.mode = "TET";
      dailyMap.set(t.workDate, dayEntry);
    }

    // Mode Normal vs Mode Tet comparison across all paid history (so comparison chart is always insightful)
    const normalDays = new Set<string>();
    const tetDays = new Set<string>();
    let normalRev = 0;
    let normalCount = 0;
    let tetRev = 0;
    let tetCount = 0;

    for (const t of allPaidAllTime) {
      const val = computeTicketTotals(t).finalTotal;
      if (t.modeAtCreation === "TET") {
        tetDays.add(t.workDate);
        tetRev += val;
        tetCount += 1;
      } else {
        normalDays.add(t.workDate);
        normalRev += val;
        normalCount += 1;
      }
    }

    const filteredTickets = search
      ? allTickets.filter((t) => {
          const codeMatch = t.ticketCode.toLowerCase().includes(search);
          const idMatch = t.id.toLowerCase().includes(search);
          const custMatch = t.customerName.toLowerCase().includes(search);
          const staffMatch = t.contributors.some((c) =>
            c.staffNameSnapshot.toLowerCase().includes(search)
          );
          return codeMatch || idMatch || custMatch || staffMatch;
        })
      : allTickets;

    const auditLogs = logsRes.rows.map((r) => ({
      id: String(r.id),
      actorId: String(r.actor_id),
      actorName: String(r.actor_name),
      actorRole: String(r.actor_role),
      action: String(r.action),
      targetType: String(r.target_type),
      targetId: String(r.target_id),
      detail: String(r.detail),
      createdAt: String(r.created_at),
    }));

    return NextResponse.json({
      startDate,
      endDate,
      summary: {
        totalRevenue,
        totalCash,
        totalTransfer,
        paidCount: paidTickets.length,
        cancelledCount: cancelledTickets.length,
        avgTicketValue: paidTickets.length > 0 ? Math.round(totalRevenue / paidTickets.length) : 0,
        upsellRatePct:
          paidTickets.length > 0 ? Math.round((upsellTickets / paidTickets.length) * 100) : 0,
      },
      staffStats: Array.from(staffStatsMap.values()),
      pairStats: Array.from(pairStatsMap.values()),
      dailySeries: Array.from(dailyMap.values()).sort((a, b) => a.date.localeCompare(b.date)),
      modeComparison: {
        normal: {
          days: normalDays.size,
          tickets: normalCount,
          revenue: normalRev,
          avgPerDay: normalDays.size > 0 ? Math.round(normalRev / normalDays.size) : 0,
          avgTicket: normalCount > 0 ? Math.round(normalRev / normalCount) : 0,
        },
        tet: {
          days: tetDays.size,
          tickets: tetCount,
          revenue: tetRev,
          avgPerDay: tetDays.size > 0 ? Math.round(tetRev / tetDays.size) : 0,
          avgTicket: tetCount > 0 ? Math.round(tetRev / tetCount) : 0,
        },
      },
      tickets: filteredTickets,
      auditLogs,
    });
  } catch (err) {
    console.error("GET /api/reports error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Lỗi tải báo cáo" },
      { status: 500 }
    );
  }
}
