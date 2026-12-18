export type AccountRole = "CASHIER" | "OWNER" | "STAFF";

export type AttendanceStatus =
  | "WORKING"
  | "LATE"
  | "HALF_SHIFT"
  | "ABSENT"
  | "CHECKED_OUT";

export type OperationMode = "NORMAL" | "TET";

export type TicketStatus =
  | "IN_PROGRESS"
  | "WAITING_PAYMENT"
  | "PAID"
  | "CANCELLED";

export type RoleInTicket = "Chính" | "Phụ" | "Gội" | "Dự bị";

export type PaymentMethod = "CASH" | "TRANSFER" | "MIXED" | "MERGED";

export interface StaffMember {
  id: string;
  name: string;
  shortName: string;
  accountRole: AccountRole;
  pin: string;
  skillTags: string[];
  isBackup: boolean;
  baseSalary: number;
  active: boolean;
  queueMainOrder: number;
  queueWashOrder: number;
  queueAssistOrder: number;
}

export interface AttendanceRecord {
  id: string;
  workDate: string;
  staffId: string;
  status: AttendanceStatus;
  checkInAt: string | null;
  checkOutAt: string | null;
  note: string | null;
}

export interface TetPair {
  id: string;
  name: string;
  mainStaffId: string;
  assistStaffId: string;
  mainSharePct: number;
  assistSharePct: number;
  isBackup: boolean;
  queueOrder: number;
  active: boolean;
  mainOnline?: boolean;
  assistOnline?: boolean;
}

export interface ServiceItem {
  id: string;
  name: string;
  category: string;
  price: number;
  durationMin: number;
  tetSurcharge: number;
  requiredSkill: string | null;
  commMainPct: number;
  commWashPct: number;
  commAssistPct: number;
  active: boolean;
}

export interface TicketItem {
  id: string;
  ticketId: string;
  serviceId: string;
  serviceNameSnapshot: string;
  categorySnapshot: string;
  requiredSkillSnapshot: string | null;
  unitPriceSnapshot: number;
  tetSurchargeSnapshot: number;
  quantity: number;
  commMainPctSnapshot: number;
  commWashPctSnapshot: number;
  commAssistPctSnapshot: number;
  status: "PENDING" | "DONE";
  addedBy: string;
  addedAt: string;
}

export interface TicketContributor {
  id: string;
  ticketId: string;
  staffId: string;
  staffNameSnapshot: string;
  roleInTicket: RoleInTicket;
  pairSharePct: number | null;
  acknowledgedAt: string | null;
  joinedAt: string;
  status: "ACTIVE" | "DONE";
}

export interface Ticket {
  id: string;
  ticketCode: string;
  workDate: string;
  customerName: string;
  chairName: string;
  entryType: "SERVICE" | "WASH_ONLY";
  modeAtCreation: OperationMode;
  tetPairId: string | null;
  status: TicketStatus;
  discountAmount: number;
  discountNote: string | null;
  extraSurcharge: number;
  paymentMethod: PaymentMethod | null;
  cashAmount: number;
  transferAmount: number;
  paymentGroupId: string | null;
  cancelReason: string | null;
  notes: string | null;
  createdBy: string;
  createdAt: string;
  completedAt: string | null;
  paidAt: string | null;
  items: TicketItem[];
  contributors: TicketContributor[];
}

export interface PayrollAdjustment {
  id: string;
  workDate: string;
  staffId: string;
  type: "BONUS" | "TOUR_BONUS" | "ADVANCE" | "PENALTY";
  amount: number;
  note: string;
  createdBy: string;
  createdAt: string;
}

export interface PayrollLock {
  id: string;
  periodKey: string;
  startDate: string;
  endDate: string;
  summaryJson: string;
  lockedBy: string;
  lockedAt: string;
}

export interface AuditLog {
  id: string;
  actorId: string;
  actorName: string;
  actorRole: string;
  action: string;
  targetType: string;
  targetId: string;
  detail: string;
  createdAt: string;
}

export interface BankInfo {
  bankName: string;
  accountNo: string;
  accountName: string;
}

export interface SalonState {
  today: string;
  syncVersion: number;
  operationMode: OperationMode;
  tetSurchargeEnabled: boolean;
  salonName: string;
  bankInfo: BankInfo;
  staff: StaffMember[];
  attendanceToday: AttendanceRecord[];
  tetPairs: Array<TetPair & { mainOnline: boolean; assistOnline: boolean }>;
  services: ServiceItem[];
  ticketsToday: Ticket[];
  queues: {
    mainQueue: StaffMember[];
    backupStaff: StaffMember[];
    washQueue: StaffMember[];
    assistQueue: StaffMember[];
    tetPairQueue: Array<TetPair & { mainOnline: boolean; assistOnline: boolean }>;
    tetBackupPairs: Array<TetPair & { mainOnline: boolean; assistOnline: boolean }>;
  };
}
