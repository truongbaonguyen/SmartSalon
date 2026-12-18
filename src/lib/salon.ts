import { db, ensureDbReady } from "./db";
import { getVnTodayDate } from "./time";
import type {
  AttendanceRecord,
  AttendanceStatus,
  BankInfo,
  OperationMode,
  RoleInTicket,
  SalonState,
  ServiceItem,
  StaffMember,
  TetPair,
  Ticket,
  TicketContributor,
  TicketItem,
} from "./types";

const ACTIVE_ATTENDANCE_STATUSES = new Set<AttendanceStatus>([
  "WORKING",
  "LATE",
  "HALF_SHIFT",
]);

function mapStaffRow(r: Record<string, unknown>): StaffMember {
  let skillTags: string[] = [];
  try {
    skillTags = JSON.parse(String(r.skill_tags ?? "[]"));
  } catch {
    skillTags = [];
  }
  return {
    id: String(r.id),
    name: String(r.name),
    shortName: String(r.short_name),
    accountRole: String(r.account_role) as StaffMember["accountRole"],
    pin: String(r.pin),
    skillTags,
    isBackup: Number(r.is_backup) === 1,
    baseSalary: Number(r.base_salary ?? 0),
    active: Number(r.active) === 1,
    queueMainOrder: Number(r.queue_main_order ?? 0),
    queueWashOrder: Number(r.queue_wash_order ?? 0),
    queueAssistOrder: Number(r.queue_assist_order ?? 0),
  };
}

function mapServiceRow(r: Record<string, unknown>): ServiceItem {
  return {
    id: String(r.id),
    name: String(r.name),
    category: String(r.category),
    price: Number(r.price),
    durationMin: Number(r.duration_min),
    tetSurcharge: Number(r.tet_surcharge ?? 0),
    requiredSkill: r.required_skill ? String(r.required_skill) : null,
    commMainPct: Number(r.comm_main_pct ?? 0),
    commWashPct: Number(r.comm_wash_pct ?? 0),
    commAssistPct: Number(r.comm_assist_pct ?? 0),
    active: Number(r.active) === 1,
  };
}

function mapPairRow(r: Record<string, unknown>): TetPair {
  return {
    id: String(r.id),
    name: String(r.name),
    mainStaffId: String(r.main_staff_id),
    assistStaffId: String(r.assist_staff_id),
    mainSharePct: Number(r.main_share_pct ?? 70),
    assistSharePct: Number(r.assist_share_pct ?? 30),
    isBackup: Number(r.is_backup) === 1,
    queueOrder: Number(r.queue_order ?? 0),
    active: Number(r.active) === 1,
  };
}

export async function getTicketsWithDetails(whereClause: string, args: (string | number)[] = []): Promise<Ticket[]> {
  const ticketRes = await db.execute({
    sql: `SELECT * FROM tickets ${whereClause} ORDER BY created_at DESC`,
    args,
  });

  if (ticketRes.rows.length === 0) return [];

  const ticketIds = ticketRes.rows.map((r) => String(r.id));
  const placeholders = ticketIds.map(() => "?").join(",");

  const [itemsRes, contribRes] = await Promise.all([
    db.execute({
      sql: `SELECT * FROM ticket_items WHERE ticket_id IN (${placeholders}) ORDER BY added_at ASC`,
      args: ticketIds,
    }),
    db.execute({
      sql: `SELECT * FROM ticket_contributors WHERE ticket_id IN (${placeholders}) ORDER BY joined_at ASC`,
      args: ticketIds,
    }),
  ]);

  const itemsByTicket = new Map<string, TicketItem[]>();
  for (const r of itemsRes.rows) {
    const tid = String(r.ticket_id);
    const list = itemsByTicket.get(tid) ?? [];
    list.push({
      id: String(r.id),
      ticketId: tid,
      serviceId: String(r.service_id),
      serviceNameSnapshot: String(r.service_name_snapshot),
      categorySnapshot: String(r.category_snapshot),
      requiredSkillSnapshot: r.required_skill_snapshot ? String(r.required_skill_snapshot) : null,
      unitPriceSnapshot: Number(r.unit_price_snapshot),
      tetSurchargeSnapshot: Number(r.tet_surcharge_snapshot ?? 0),
      quantity: Number(r.quantity ?? 1),
      commMainPctSnapshot: Number(r.comm_main_pct_snapshot),
      commWashPctSnapshot: Number(r.comm_wash_pct_snapshot),
      commAssistPctSnapshot: Number(r.comm_assist_pct_snapshot),
      status: (String(r.status) as "PENDING" | "DONE") || "PENDING",
      addedBy: String(r.added_by),
      addedAt: String(r.added_at),
    });
    itemsByTicket.set(tid, list);
  }

  const contribByTicket = new Map<string, TicketContributor[]>();
  for (const r of contribRes.rows) {
    const tid = String(r.ticket_id);
    const list = contribByTicket.get(tid) ?? [];
    list.push({
      id: String(r.id),
      ticketId: tid,
      staffId: String(r.staff_id),
      staffNameSnapshot: String(r.staff_name_snapshot),
      roleInTicket: String(r.role_in_ticket) as RoleInTicket,
      pairSharePct: r.pair_share_pct !== null && r.pair_share_pct !== undefined ? Number(r.pair_share_pct) : null,
      acknowledgedAt: r.acknowledged_at ? String(r.acknowledged_at) : null,
      joinedAt: String(r.joined_at),
      status: (String(r.status) as "ACTIVE" | "DONE") || "ACTIVE",
    });
    contribByTicket.set(tid, list);
  }

  return ticketRes.rows.map((r) => {
    const id = String(r.id);
    return {
      id,
      ticketCode: String(r.ticket_code),
      workDate: String(r.work_date),
      customerName: String(r.customer_name),
      chairName: String(r.chair_name),
      entryType: String(r.entry_type) as "SERVICE" | "WASH_ONLY",
      modeAtCreation: String(r.mode_at_creation) as OperationMode,
      tetPairId: r.tet_pair_id ? String(r.tet_pair_id) : null,
      status: String(r.status) as Ticket["status"],
      discountAmount: Number(r.discount_amount ?? 0),
      discountNote: r.discount_note ? String(r.discount_note) : null,
      extraSurcharge: Number(r.extra_surcharge ?? 0),
      paymentMethod: r.payment_method ? (String(r.payment_method) as Ticket["paymentMethod"]) : null,
      cashAmount: Number(r.cash_amount ?? 0),
      transferAmount: Number(r.transfer_amount ?? 0),
      paymentGroupId: r.payment_group_id ? String(r.payment_group_id) : null,
      cancelReason: r.cancel_reason ? String(r.cancel_reason) : null,
      notes: r.notes ? String(r.notes) : null,
      createdBy: String(r.created_by),
      createdAt: String(r.created_at),
      completedAt: r.completed_at ? String(r.completed_at) : null,
      paidAt: r.paid_at ? String(r.paid_at) : null,
      items: itemsByTicket.get(id) ?? [],
      contributors: contribByTicket.get(id) ?? [],
    };
  });
}

export async function getSalonState(): Promise<SalonState> {
  await ensureDbReady();
  const today = getVnTodayDate();

  const [settingsRes, staffRes, attRes, pairsRes, servicesRes, ticketsToday] =
    await Promise.all([
      db.execute("SELECT key, value FROM salon_settings"),
      db.execute("SELECT * FROM staff ORDER BY account_role, id"),
      db.execute({
        sql: "SELECT * FROM attendance WHERE work_date = ?",
        args: [today],
      }),
      db.execute("SELECT * FROM tet_pairs WHERE active = 1 ORDER BY is_backup ASC, queue_order ASC"),
      db.execute("SELECT * FROM services WHERE active = 1 ORDER BY category, price ASC"),
      getTicketsWithDetails("WHERE work_date = ?", [today]),
    ]);

  const settingsMap = new Map<string, string>();
  for (const r of settingsRes.rows) {
    settingsMap.set(String(r.key), String(r.value));
  }

  let bankInfo: BankInfo = {
    bankName: "Vietcombank",
    accountNo: "0123456789",
    accountName: "SMARTSALON STUDIO",
  };
  try {
    const raw = settingsMap.get("bank_info");
    if (raw) bankInfo = JSON.parse(raw);
  } catch {
    // ignore
  }

  const staff = staffRes.rows.map(mapStaffRow);
  const attendanceToday: AttendanceRecord[] = attRes.rows.map((r) => ({
    id: String(r.id),
    workDate: String(r.work_date),
    staffId: String(r.staff_id),
    status: String(r.status) as AttendanceStatus,
    checkInAt: r.check_in_at ? String(r.check_in_at) : null,
    checkOutAt: r.check_out_at ? String(r.check_out_at) : null,
    note: r.note ? String(r.note) : null,
  }));

  const attMap = new Map<string, AttendanceRecord>();
  for (const a of attendanceToday) {
    attMap.set(a.staffId, a);
  }

  const isOnline = (staffId: string) => {
    const rec = attMap.get(staffId);
    return rec ? ACTIVE_ATTENDANCE_STATUSES.has(rec.status) : false;
  };

  const activeStaff = staff.filter((s) => s.active && isOnline(s.id));

  const mainQueue = activeStaff
    .filter((s) => s.skillTags.includes("Thợ chính") && !s.isBackup)
    .sort((a, b) => a.queueMainOrder - b.queueMainOrder);

  const backupStaff = activeStaff.filter(
    (s) => s.skillTags.includes("Thợ chính") && s.isBackup
  );

  const washQueue = activeStaff
    .filter((s) => s.skillTags.includes("Thợ gội"))
    .sort((a, b) => a.queueWashOrder - b.queueWashOrder);

  const assistQueue = activeStaff
    .filter((s) => s.skillTags.includes("Thợ phụ"))
    .sort((a, b) => a.queueAssistOrder - b.queueAssistOrder);

  const pairs = pairsRes.rows.map(mapPairRow).map((p) => ({
    ...p,
    mainOnline: isOnline(p.mainStaffId),
    assistOnline: isOnline(p.assistStaffId),
  }));

  // In Mode Tết, a pair is eligible in queue if its main stylist is checked-in/working
  const tetPairQueue = pairs
    .filter((p) => !p.isBackup && p.mainOnline)
    .sort((a, b) => a.queueOrder - b.queueOrder);

  const tetBackupPairs = pairs.filter((p) => p.isBackup && p.mainOnline);

  return {
    today,
    syncVersion: Number(settingsMap.get("sync_version") ?? "1"),
    operationMode: (settingsMap.get("operation_mode") as OperationMode) || "NORMAL",
    tetSurchargeEnabled: settingsMap.get("tet_surcharge_enabled") === "true",
    salonName: settingsMap.get("salon_name") || "SmartSalon Hair Studio",
    bankInfo,
    staff,
    attendanceToday,
    tetPairs: pairs,
    services: servicesRes.rows.map(mapServiceRow),
    ticketsToday,
    queues: {
      mainQueue,
      backupStaff,
      washQueue,
      assistQueue,
      tetPairQueue,
      tetBackupPairs,
    },
  };
}

export { computeTicketCommissions, computeTicketTotals } from "./math";
export type { StaffTicketCommission } from "./math";

export async function assertDateNotLocked(workDate: string): Promise<void> {
  const res = await db.execute({
    sql: `SELECT period_key FROM payroll_locks WHERE start_date <= ? AND end_date >= ? LIMIT 1`,
    args: [workDate, workDate],
  });
  if (res.rows.length > 0) {
    throw new Error(
      `Kỳ lương (${res.rows[0].period_key}) chứa ngày ${workDate} đã khóa sổ, không thể chỉnh sửa lùi.`
    );
  }
}

export async function getActorInfo(actorId: string) {
  const res = await db.execute({
    sql: "SELECT id, name, account_role, skill_tags FROM staff WHERE id = ?",
    args: [actorId],
  });
  if (res.rows.length === 0) {
    return { id: actorId, name: "Hệ thống", accountRole: "SYSTEM", skillTags: [] as string[] };
  }
  const r = res.rows[0];
  return {
    id: String(r.id),
    name: String(r.name),
    accountRole: String(r.account_role),
    skillTags: JSON.parse(String(r.skill_tags ?? "[]")) as string[],
  };
}
