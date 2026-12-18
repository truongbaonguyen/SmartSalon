import type { RoleInTicket, Ticket } from "./types";

export function computeTicketTotals(
  ticket: Pick<Ticket, "items" | "discountAmount" | "extraSurcharge">
) {
  const serviceSubtotal = ticket.items.reduce(
    (sum, item) => sum + item.unitPriceSnapshot * item.quantity,
    0
  );
  const tetSurchargeSubtotal = ticket.items.reduce(
    (sum, item) => sum + item.tetSurchargeSnapshot * item.quantity,
    0
  );
  const itemsSubtotal = serviceSubtotal + tetSurchargeSubtotal;
  const grossTotal = itemsSubtotal + (ticket.extraSurcharge || 0);
  const finalTotal = Math.max(0, grossTotal - (ticket.discountAmount || 0));

  return {
    serviceSubtotal,
    tetSurchargeSubtotal,
    itemsSubtotal,
    grossTotal,
    finalTotal,
  };
}

export interface StaffTicketCommission {
  staffId: string;
  staffName: string;
  roleInTicket: RoleInTicket;
  commission: number;
  personalRevenue: number;
}

export function computeTicketCommissions(ticket: Ticket): StaffTicketCommission[] {
  if (ticket.status === "CANCELLED") return [];

  const totals = computeTicketTotals(ticket);
  const discountFactor =
    totals.itemsSubtotal > 0
      ? Math.max(0, totals.itemsSubtotal - ticket.discountAmount) / totals.itemsSubtotal
      : 1;

  const mains = ticket.contributors.filter(
    (c) => c.roleInTicket === "Chính" || c.roleInTicket === "Dự bị"
  );
  const washes = ticket.contributors.filter((c) => c.roleInTicket === "Gội");
  const assists = ticket.contributors.filter((c) => c.roleInTicket === "Phụ");

  const commByContribId = new Map<string, number>();
  for (const c of ticket.contributors) {
    commByContribId.set(c.id, 0);
  }

  const addComm = (contribId: string, amount: number) => {
    commByContribId.set(contribId, (commByContribId.get(contribId) ?? 0) + amount);
  };

  const isPairMode =
    ticket.modeAtCreation === "TET" &&
    Boolean(ticket.tetPairId) &&
    mains.some((m) => m.pairSharePct !== null);

  for (const item of ticket.items) {
    const itemNet =
      (item.unitPriceSnapshot + item.tetSurchargeSnapshot) *
      item.quantity *
      discountFactor;

    const isWashItem =
      item.requiredSkillSnapshot === "Thợ gội" || item.categorySnapshot === "Gội";

    if (isPairMode) {
      const pairMains = mains.filter((c) => c.pairSharePct !== null);
      const pairAssists = assists.filter((c) => c.pairSharePct !== null);
      const nonPairAssists = assists.filter((c) => c.pairSharePct === null);

      if (isWashItem && washes.length > 0) {
        const washTotal = itemNet * (item.commWashPctSnapshot / 100);
        for (const w of washes) addComm(w.id, washTotal / washes.length);
      } else {
        const poolPct =
          item.commMainPctSnapshot +
          item.commAssistPctSnapshot +
          (isWashItem ? item.commWashPctSnapshot : 0);
        const poolAmount = itemNet * (poolPct / 100);
        const pairMembers = [...pairMains, ...pairAssists];
        const totalShare = pairMembers.reduce((s, c) => s + (c.pairSharePct ?? 0), 0);
        if (totalShare > 0) {
          for (const pm of pairMembers) {
            addComm(pm.id, poolAmount * ((pm.pairSharePct ?? 0) / totalShare));
          }
        } else if (mains.length > 0) {
          for (const m of mains) addComm(m.id, poolAmount / mains.length);
        }
      }

      if (nonPairAssists.length > 0) {
        const extraAssistTotal = itemNet * (item.commAssistPctSnapshot / 100);
        for (const a of nonPairAssists) {
          addComm(a.id, extraAssistTotal / nonPairAssists.length);
        }
      }
    } else {
      if (mains.length > 0 && item.commMainPctSnapshot > 0) {
        const mainTotal = itemNet * (item.commMainPctSnapshot / 100);
        for (const m of mains) addComm(m.id, mainTotal / mains.length);
      }

      if (washes.length > 0 && item.commWashPctSnapshot > 0) {
        const washTotal = itemNet * (item.commWashPctSnapshot / 100);
        for (const w of washes) addComm(w.id, washTotal / washes.length);
      } else if (isWashItem && washes.length === 0 && mains.length > 0) {
        if (item.commMainPctSnapshot === 0 && item.commWashPctSnapshot > 0) {
          const fallbackWash = itemNet * (item.commWashPctSnapshot / 100);
          for (const m of mains) addComm(m.id, fallbackWash / mains.length);
        }
      }

      if (assists.length > 0 && item.commAssistPctSnapshot > 0) {
        const assistTotal = itemNet * (item.commAssistPctSnapshot / 100);
        for (const a of assists) addComm(a.id, assistTotal / assists.length);
      }
    }
  }

  return ticket.contributors.map((c) => {
    const isMain = c.roleInTicket === "Chính" || c.roleInTicket === "Dự bị";
    return {
      staffId: c.staffId,
      staffName: c.staffNameSnapshot,
      roleInTicket: c.roleInTicket,
      commission: Math.round(commByContribId.get(c.id) ?? 0),
      personalRevenue:
        isMain && mains.length > 0
          ? Math.round(totals.finalTotal / mains.length)
          : 0,
    };
  });
}
