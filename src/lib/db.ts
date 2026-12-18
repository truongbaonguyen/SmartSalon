import { createClient as createWebClient, type Client } from "@libsql/client/web";
import { getVnNow, getVnTodayDate, nowIso } from "./time";

declare global {
  var __smartSalonDb: Client | undefined;
  var __smartSalonInitialized: Promise<void> | undefined;
}

function getClient(): Client {
  if (!globalThis.__smartSalonDb) {
    const url = process.env.TURSO_DATABASE_URL || "file:./data/smartsalon.db";
    if (url.startsWith("file:")) {
      // Load Node-native SQLite client only in local Node.js runtime so Cloudflare Worker bundles stay pure Web
      const nodeRequire = eval("require") as NodeRequire;
      const fs = nodeRequire("fs") as typeof import("fs");
      const path = nodeRequire("path") as typeof import("path");
      const { createClient: createNodeClient } = nodeRequire("@libsql/client") as typeof import("@libsql/client");

      const filePath = url.replace(/^file:/, "");
      const dir = path.dirname(path.resolve(process.cwd(), filePath));
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      globalThis.__smartSalonDb = createNodeClient({
        url,
        authToken: process.env.TURSO_AUTH_TOKEN,
      });
    } else {
      globalThis.__smartSalonDb = createWebClient({
        url,
        authToken: process.env.TURSO_AUTH_TOKEN,
      });
    }
  }
  return globalThis.__smartSalonDb;
}

export const db: Pick<Client, "execute"> = {
  execute: ((...args: unknown[]) =>
    (getClient().execute as (...a: unknown[]) => ReturnType<Client["execute"]>)(
      ...args
    )) as Client["execute"],
};

export async function ensureDbReady(): Promise<void> {
  if (!globalThis.__smartSalonInitialized) {
    globalThis.__smartSalonInitialized = initSchemaAndSeed().catch((err) => {
      globalThis.__smartSalonInitialized = undefined;
      throw err;
    });
  }
  return globalThis.__smartSalonInitialized;
}

async function initSchemaAndSeed(): Promise<void> {
  const statements = [
    `CREATE TABLE IF NOT EXISTS staff (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      short_name TEXT NOT NULL,
      account_role TEXT NOT NULL,
      pin TEXT NOT NULL,
      skill_tags TEXT NOT NULL,
      is_backup INTEGER NOT NULL DEFAULT 0,
      base_salary INTEGER NOT NULL DEFAULT 0,
      active INTEGER NOT NULL DEFAULT 1,
      queue_main_order INTEGER NOT NULL DEFAULT 0,
      queue_wash_order INTEGER NOT NULL DEFAULT 0,
      queue_assist_order INTEGER NOT NULL DEFAULT 0
    )`,
    `CREATE TABLE IF NOT EXISTS attendance (
      id TEXT PRIMARY KEY,
      work_date TEXT NOT NULL,
      staff_id TEXT NOT NULL,
      status TEXT NOT NULL,
      check_in_at TEXT,
      check_out_at TEXT,
      note TEXT,
      UNIQUE(work_date, staff_id)
    )`,
    `CREATE TABLE IF NOT EXISTS salon_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS tet_pairs (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      main_staff_id TEXT NOT NULL,
      assist_staff_id TEXT NOT NULL,
      main_share_pct INTEGER NOT NULL DEFAULT 70,
      assist_share_pct INTEGER NOT NULL DEFAULT 30,
      is_backup INTEGER NOT NULL DEFAULT 0,
      queue_order INTEGER NOT NULL DEFAULT 0,
      active INTEGER NOT NULL DEFAULT 1
    )`,
    `CREATE TABLE IF NOT EXISTS services (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      category TEXT NOT NULL,
      price INTEGER NOT NULL,
      duration_min INTEGER NOT NULL DEFAULT 30,
      tet_surcharge INTEGER NOT NULL DEFAULT 0,
      required_skill TEXT,
      comm_main_pct REAL NOT NULL DEFAULT 10,
      comm_wash_pct REAL NOT NULL DEFAULT 10,
      comm_assist_pct REAL NOT NULL DEFAULT 5,
      active INTEGER NOT NULL DEFAULT 1
    )`,
    `CREATE TABLE IF NOT EXISTS tickets (
      id TEXT PRIMARY KEY,
      ticket_code TEXT NOT NULL,
      work_date TEXT NOT NULL,
      customer_name TEXT NOT NULL,
      chair_name TEXT NOT NULL,
      entry_type TEXT NOT NULL,
      mode_at_creation TEXT NOT NULL,
      tet_pair_id TEXT,
      status TEXT NOT NULL,
      discount_amount INTEGER NOT NULL DEFAULT 0,
      discount_note TEXT,
      extra_surcharge INTEGER NOT NULL DEFAULT 0,
      payment_method TEXT,
      cash_amount INTEGER NOT NULL DEFAULT 0,
      transfer_amount INTEGER NOT NULL DEFAULT 0,
      payment_group_id TEXT,
      cancel_reason TEXT,
      notes TEXT,
      created_by TEXT NOT NULL,
      created_at TEXT NOT NULL,
      completed_at TEXT,
      paid_at TEXT
    )`,
    `CREATE TABLE IF NOT EXISTS ticket_items (
      id TEXT PRIMARY KEY,
      ticket_id TEXT NOT NULL,
      service_id TEXT NOT NULL,
      service_name_snapshot TEXT NOT NULL,
      category_snapshot TEXT NOT NULL,
      required_skill_snapshot TEXT,
      unit_price_snapshot INTEGER NOT NULL,
      tet_surcharge_snapshot INTEGER NOT NULL DEFAULT 0,
      quantity INTEGER NOT NULL DEFAULT 1,
      comm_main_pct_snapshot REAL NOT NULL,
      comm_wash_pct_snapshot REAL NOT NULL,
      comm_assist_pct_snapshot REAL NOT NULL,
      status TEXT NOT NULL DEFAULT 'PENDING',
      added_by TEXT NOT NULL,
      added_at TEXT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS ticket_contributors (
      id TEXT PRIMARY KEY,
      ticket_id TEXT NOT NULL,
      staff_id TEXT NOT NULL,
      staff_name_snapshot TEXT NOT NULL,
      role_in_ticket TEXT NOT NULL,
      pair_share_pct REAL,
      acknowledged_at TEXT,
      joined_at TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'ACTIVE'
    )`,
    `CREATE TABLE IF NOT EXISTS payroll_adjustments (
      id TEXT PRIMARY KEY,
      work_date TEXT NOT NULL,
      staff_id TEXT NOT NULL,
      type TEXT NOT NULL,
      amount INTEGER NOT NULL,
      note TEXT NOT NULL,
      created_by TEXT NOT NULL,
      created_at TEXT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS payroll_locks (
      id TEXT PRIMARY KEY,
      period_key TEXT NOT NULL,
      start_date TEXT NOT NULL,
      end_date TEXT NOT NULL,
      summary_json TEXT NOT NULL,
      locked_by TEXT NOT NULL,
      locked_at TEXT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS audit_logs (
      id TEXT PRIMARY KEY,
      actor_id TEXT NOT NULL,
      actor_name TEXT NOT NULL,
      actor_role TEXT NOT NULL,
      action TEXT NOT NULL,
      target_type TEXT NOT NULL,
      target_id TEXT NOT NULL,
      detail TEXT NOT NULL,
      created_at TEXT NOT NULL
    )`,
  ];

  for (const sql of statements) {
    await db.execute(sql);
  }

  const existing = await db.execute("SELECT COUNT(*) as cnt FROM staff");
  const count = Number(existing.rows[0]?.cnt ?? 0);
  if (count > 0) return;

  const today = getVnTodayDate();
  const vnNow = getVnNow();
  const yesterday = new Date(vnNow.getTime() - 86400000).toISOString().slice(0, 10);
  const twoDaysAgo = new Date(vnNow.getTime() - 2 * 86400000).toISOString().slice(0, 10);
  const now = nowIso();

  // Seed 7 core accounts matching spec
  const staffSeeds = [
    ["cashier", "Thu ngân Quầy", "Thu ngân", "CASHIER", "1111", JSON.stringify(["Quản trị", "Thu ngân"]), 0, 7500000, 9999, 9999, 9999],
    ["owner", "Chủ tiệm (Hiếu)", "Chủ tiệm", "OWNER", "8888", JSON.stringify(["Thợ chính", "Dự bị"]), 1, 0, 9999, 9999, 9999],
    ["main-1", "Thợ chính 1 (Huy)", "Chính 1 · Huy", "STAFF", "1001", JSON.stringify(["Thợ chính"]), 0, 8000000, 1, 9999, 9999],
    ["main-2", "Thợ chính 2 (Hưng)", "Chính 2 · Hưng", "STAFF", "1002", JSON.stringify(["Thợ chính"]), 0, 8000000, 2, 9999, 9999],
    ["sub-1", "Thợ phụ 1 (Vy)", "Phụ 1 · Vy", "STAFF", "2001", JSON.stringify(["Thợ phụ", "Thợ gội"]), 0, 5500000, 9999, 1, 1],
    ["sub-2", "Thợ phụ 2 (Phụ 2)", "Phụ 2", "STAFF", "2002", JSON.stringify(["Thợ phụ"]), 0, 5000000, 9999, 9999, 2],
    ["sub-3", "Thợ phụ 3 (Phụ 3)", "Phụ 3", "STAFF", "2003", JSON.stringify(["Thợ phụ"]), 0, 5000000, 9999, 9999, 3],
  ];

  for (const s of staffSeeds) {
    await db.execute({
      sql: `INSERT INTO staff (id, name, short_name, account_role, pin, skill_tags, is_backup, base_salary, active, queue_main_order, queue_wash_order, queue_assist_order)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?)`,
      args: s,
    });
  }

  // Seed today's attendance (all staff checked in for immediate readiness)
  for (const s of staffSeeds) {
    const staffId = String(s[0]);
    await db.execute({
      sql: `INSERT INTO attendance (id, work_date, staff_id, status, check_in_at, note)
            VALUES (?, ?, ?, 'WORKING', ?, 'Check-in đầu ca')`,
      args: [`att-${today}-${staffId}`, today, staffId, now],
    });
  }

  // Seed settings
  const settings = [
    ["operation_mode", "NORMAL"],
    ["tet_surcharge_enabled", "false"],
    ["salon_name", "SmartSalon Hair Studio"],
    [
      "bank_info",
      JSON.stringify({
        bankName: "Vietcombank",
        accountNo: "0123456789",
        accountName: "SMARTSALON STUDIO",
      }),
    ],
    ["sync_version", "1"],
  ];
  for (const [k, v] of settings) {
    await db.execute({
      sql: `INSERT INTO salon_settings (key, value) VALUES (?, ?)`,
      args: [k, v],
    });
  }

  // Seed 3 Tết pairs
  const pairs = [
    ["pair-1", "Cặp 1", "main-1", "sub-1", 70, 30, 0, 1],
    ["pair-2", "Cặp 2", "main-2", "sub-2", 70, 30, 0, 2],
    ["pair-3", "Cặp 3 (Dự bị)", "owner", "sub-3", 70, 30, 1, 9999],
  ];
  for (const p of pairs) {
    await db.execute({
      sql: `INSERT INTO tet_pairs (id, name, main_staff_id, assist_staff_id, main_share_pct, assist_share_pct, is_backup, queue_order, active)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)`,
      args: p,
    });
  }

  // Seed Services
  const serviceSeeds = [
    ["srv-cut-female", "Cắt thiết kế Nữ", "Cắt", 200000, 40, 50000, "Thợ chính", 15, 0, 5],
    ["srv-cut-male", "Cắt tạo kiểu Nam", "Cắt", 120000, 30, 30000, "Thợ chính", 15, 0, 5],
    ["srv-wash-relax", "Gội đầu / Gội xả thư giãn", "Gội", 90000, 30, 20000, "Thợ gội", 0, 20, 5],
    ["srv-wash-herb", "Gội thảo dược dưỡng sinh", "Gội", 150000, 45, 30000, "Thợ gội", 0, 20, 5],
    ["srv-perm", "Uốn sóng lơi / Setting", "Uốn", 850000, 120, 150000, "Thợ chính", 12, 0, 6],
    ["srv-dye", "Nhuộm thời trang / Phủ bạc", "Nhuộm", 750000, 90, 120000, "Thợ chính", 12, 0, 6],
    ["srv-bleach", "Tẩy nâng nền tóc", "Nhuộm", 500000, 60, 100000, "Thợ chính", 10, 0, 6],
    ["srv-recover", "Phục hồi Keratin / Collagen", "Phục hồi", 450000, 45, 80000, "Thợ chính", 10, 0, 5],
    ["srv-blow", "Sấy tạo kiểu / Kẹp thẳng", "Khác", 80000, 20, 20000, "Thợ phụ", 5, 0, 10],
  ];
  for (const srv of serviceSeeds) {
    await db.execute({
      sql: `INSERT INTO services (id, name, category, price, duration_min, tet_surcharge, required_skill, comm_main_pct, comm_wash_pct, comm_assist_pct, active)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`,
      args: srv,
    });
  }

  // Seed historical sample paid tickets (yesterday NORMAL, twoDaysAgo TET) so Reports & Comparison charts look rich immediately
  const sampleHistory = [
    {
      id: "t-hist-1",
      code: "001",
      date: yesterday,
      customer: "Chị Hương",
      chair: "Ghế 1",
      mode: "NORMAL",
      pairId: null,
      method: "TRANSFER",
      cash: 0,
      transfer: 1040000,
      items: [
        ["srv-cut-female", "Cắt thiết kế Nữ", "Cắt", "Thợ chính", 200000, 0, 15, 0, 5],
        ["srv-dye", "Nhuộm thời trang / Phủ bạc", "Nhuộm", "Thợ chính", 750000, 0, 12, 0, 6],
        ["srv-wash-relax", "Gội đầu / Gội xả thư giãn", "Gội", "Thợ gội", 90000, 0, 0, 20, 5],
      ],
      contributors: [
        ["main-1", "Thợ chính 1 (Hùng)", "Chính", null],
        ["sub-1", "Thợ phụ 1 (Linh)", "Gội", null],
        ["sub-2", "Thợ phụ 2 (Vy)", "Phụ", null],
      ],
    },
    {
      id: "t-hist-2",
      code: "002",
      date: yesterday,
      customer: "Anh Khoa",
      chair: "Ghế 2",
      mode: "NORMAL",
      pairId: null,
      method: "CASH",
      cash: 210000,
      transfer: 0,
      items: [
        ["srv-cut-male", "Cắt tạo kiểu Nam", "Cắt", "Thợ chính", 120000, 0, 15, 0, 5],
        ["srv-wash-relax", "Gội đầu / Gội xả thư giãn", "Gội", "Thợ gội", 90000, 0, 0, 20, 5],
      ],
      contributors: [
        ["main-2", "Thợ chính 2 (Tuấn)", "Chính", null],
        ["sub-1", "Thợ phụ 1 (Linh)", "Gội", null],
      ],
    },
    {
      id: "t-hist-3",
      code: "001",
      date: twoDaysAgo,
      customer: "Chị Thảo (Test Mode Tết)",
      chair: "Ghế 1",
      mode: "TET",
      pairId: "pair-1",
      method: "CASH",
      cash: 1220000,
      transfer: 0,
      items: [
        ["srv-cut-female", "Cắt thiết kế Nữ", "Cắt", "Thợ chính", 200000, 50000, 15, 0, 5],
        ["srv-perm", "Uốn sóng lơi / Setting", "Uốn", "Thợ chính", 850000, 150000, 12, 0, 6],
      ],
      contributors: [
        ["main-1", "Thợ chính 1 (Hùng)", "Chính", 70],
        ["sub-1", "Thợ phụ 1 (Linh)", "Phụ", 30],
      ],
    },
  ];

  for (const h of sampleHistory) {
    const ts = `${h.date}T10:30:00.000Z`;
    await db.execute({
      sql: `INSERT INTO tickets (id, ticket_code, work_date, customer_name, chair_name, entry_type, mode_at_creation, tet_pair_id, status, discount_amount, extra_surcharge, payment_method, cash_amount, transfer_amount, created_by, created_at, completed_at, paid_at)
            VALUES (?, ?, ?, ?, ?, 'SERVICE', ?, ?, 'PAID', 0, 0, ?, ?, ?, 'cashier', ?, ?, ?)`,
      args: [
        h.id,
        h.code,
        h.date,
        h.customer,
        h.chair,
        h.mode,
        h.pairId,
        h.method,
        h.cash,
        h.transfer,
        ts,
        ts,
        ts,
      ],
    });
    for (let i = 0; i < h.items.length; i++) {
      const it = h.items[i];
      await db.execute({
        sql: `INSERT INTO ticket_items (id, ticket_id, service_id, service_name_snapshot, category_snapshot, required_skill_snapshot, unit_price_snapshot, tet_surcharge_snapshot, quantity, comm_main_pct_snapshot, comm_wash_pct_snapshot, comm_assist_pct_snapshot, status, added_by, added_at)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, 'DONE', 'main-1', ?)`,
        args: [`${h.id}-it-${i}`, h.id, it[0], it[1], it[2], it[3], it[4], it[5], it[6], it[7], it[8], ts],
      });
    }
    for (let j = 0; j < h.contributors.length; j++) {
      const c = h.contributors[j];
      await db.execute({
        sql: `INSERT INTO ticket_contributors (id, ticket_id, staff_id, staff_name_snapshot, role_in_ticket, pair_share_pct, acknowledged_at, joined_at, status)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'DONE')`,
        args: [`${h.id}-c-${j}`, h.id, c[0], c[1], c[2], c[3], ts, ts],
      });
    }
  }

  await db.execute({
    sql: `INSERT INTO audit_logs (id, actor_id, actor_name, actor_role, action, target_type, target_id, detail, created_at)
          VALUES (?, 'cashier', 'Thu ngân Quầy', 'CASHIER', 'SYSTEM_INIT', 'SYSTEM', 'init', 'Khởi tạo dữ liệu SmartSalon mặc định', ?)`,
    args: [`log-init-${Date.now()}`, now],
  });
}

export async function bumpSyncVersion(): Promise<void> {
  await db.execute({
    sql: `INSERT INTO salon_settings (key, value) VALUES ('sync_version', '1')
          ON CONFLICT(key) DO UPDATE SET value = CAST(CAST(value AS INTEGER) + 1 AS TEXT)`,
    args: [],
  });
}

export async function writeAuditLog(params: {
  actorId: string;
  actorName: string;
  actorRole: string;
  action: string;
  targetType: string;
  targetId: string;
  detail: string;
}): Promise<void> {
  await db.execute({
    sql: `INSERT INTO audit_logs (id, actor_id, actor_name, actor_role, action, target_type, target_id, detail, created_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    args: [
      `log-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      params.actorId,
      params.actorName,
      params.actorRole,
      params.action,
      params.targetType,
      params.targetId,
      params.detail,
      nowIso(),
    ],
  });
}
