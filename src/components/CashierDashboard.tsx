"use client";

import React, { useEffect, useState } from "react";
import {
  AlertCircle,
  BarChart3,
  CheckCircle2,
  Clock,
  CreditCard,
  Droplets,
  HandHelping,
  Layers,
  LogOut,
  Plus,
  Printer,
  Scissors,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Trash2,
  UserPlus,
  Users,
  Wallet,
  XCircle,
} from "lucide-react";
import { computeTicketCommissions, computeTicketTotals } from "@/lib/math";
import { formatCurrency, formatTimeShort } from "@/lib/time";
import type { SalonState, StaffMember, Ticket } from "@/lib/types";
import {
  AttendanceTab,
  PayrollTab,
  ReportsTab,
  ServicesTab,
  TetPairsTab,
} from "./OperationsTabs";
import ReceiptModal from "./ReceiptModal";

interface CashierDashboardProps {
  state: SalonState;
  currentUser: StaffMember;
  onStateUpdated: (next: SalonState) => void;
  onLogout: () => void;
  onSwitchToStaffMode?: () => void;
}

type MainTab =
  | "POS"
  | "TET_PAIRS"
  | "ATTENDANCE"
  | "SERVICES"
  | "PAYROLL"
  | "REPORTS";

export default function CashierDashboard({
  state,
  currentUser,
  onStateUpdated,
  onLogout,
  onSwitchToStaffMode,
}: CashierDashboardProps) {
  const [activeTab, setActiveTab] = useState<MainTab>("POS");
  const [toast, setToast] = useState<{ msg: string; err?: boolean } | null>(null);

  // Create ticket form
  const [customerName, setCustomerName] = useState("");
  const [chairName, setChairName] = useState("Ghế 1");
  const [manualStaffId, setManualStaffId] = useState("");

  // Ticket list & selection
  const [statusFilter, setStatusFilter] = useState<string>("ALL");
  const [selectedTicketId, setSelectedTicketId] = useState<string | null>(null);
  const [receiptTicket, setReceiptTicket] = useState<Ticket | null>(null);

  // Merge bill mode
  const [mergeMode, setMergeMode] = useState(false);
  const [mergeIds, setMergeIds] = useState<string[]>([]);
  const [mergeDiscount, setMergeDiscount] = useState(0);
  const [mergeMethod, setMergeMethod] = useState<"CASH" | "TRANSFER" | "MIXED">("CASH");
  const [mergeCash, setMergeCash] = useState(0);

  // Checkout & billing draft for selected ticket
  const [discountAmount, setDiscountAmount] = useState(0);
  const [discountNote, setDiscountNote] = useState("");
  const [extraSurcharge, setExtraSurcharge] = useState(0);
  const [paymentMethod, setPaymentMethod] = useState<"CASH" | "TRANSFER" | "MIXED">("CASH");
  const [cashInput, setCashInput] = useState(0);
  const [addServiceId, setAddServiceId] = useState(state.services[0]?.id || "");
  const [editingItemId, setEditingItemId] = useState<string | null>(null);
  const [editPriceValue, setEditPriceValue] = useState(0);

  // Cancel / refund dialog state
  const [showCancelBox, setShowCancelBox] = useState(false);
  const [cancelReason, setCancelReason] = useState("");

  const notify = (msg: string, err = false) => {
    setToast({ msg, err });
    setTimeout(() => setToast(null), 3500);
  };

  const selectedTicket =
    state.ticketsToday.find((t) => t.id === selectedTicketId) ||
    state.ticketsToday[0] ||
    null;

  useEffect(() => {
    if (selectedTicket) {
      setDiscountAmount(selectedTicket.discountAmount);
      setDiscountNote(selectedTicket.discountNote || "");
      setExtraSurcharge(selectedTicket.extraSurcharge);
      setShowCancelBox(false);
      setCancelReason("");
    }
  }, [selectedTicket?.id, selectedTicket?.discountAmount, selectedTicket?.extraSurcharge]);

  useEffect(() => {
    if (!addServiceId && state.services.length > 0) {
      setAddServiceId(state.services[0].id);
    }
  }, [state.services, addServiceId]);

  const activeLoadByStaff = new Map<string, number>();
  for (const t of state.ticketsToday) {
    if (t.status === "IN_PROGRESS") {
      for (const c of t.contributors) {
        activeLoadByStaff.set(c.staffId, (activeLoadByStaff.get(c.staffId) ?? 0) + 1);
      }
    }
  }

  async function toggleOperationMode() {
    const nextMode = state.operationMode === "NORMAL" ? "TET" : "NORMAL";
    const res = await fetch("/api/settings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        actorId: currentUser.id,
        action: "TOGGLE_MODE",
        operationMode: nextMode,
      }),
    });
    const data = await res.json();
    if (res.ok) {
      onStateUpdated(data.state);
      notify(
        nextMode === "TET"
          ? "Đã bật Mode Tết (Xoay tua theo cặp cố định)"
          : "Đã chuyển về Mode thường (3 hàng đợi độc lập)"
      );
    }
  }

  async function toggleTetSurcharge() {
    const nextVal = !state.tetSurchargeEnabled;
    const res = await fetch("/api/settings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        actorId: currentUser.id,
        action: "TOGGLE_TET_SURCHARGE",
        tetSurchargeEnabled: nextVal,
      }),
    });
    const data = await res.json();
    if (res.ok) {
      onStateUpdated(data.state);
      notify(nextVal ? "Đã BẬT phụ thu lễ/Tết cho dịch vụ mới" : "Đã TẮT phụ thu lễ/Tết");
    }
  }

  async function createTicket(opts: {
    entryType: "SERVICE" | "WASH_ONLY";
    useBackupOwner?: boolean;
    targetStaffId?: string;
    targetPairId?: string;
  }) {
    if (!customerName.trim()) {
      notify("Vui lòng nhập tên khách (ví dụ: Chị Lan)", true);
      return;
    }
    const res = await fetch("/api/tickets", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        actorId: currentUser.id,
        customerName: customerName.trim(),
        chairName,
        entryType: opts.entryType,
        useBackupOwner: opts.useBackupOwner,
        targetStaffId: opts.targetStaffId || undefined,
        targetPairId: opts.targetPairId || undefined,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      notify(data.error || "Không tạo được phiếu", true);
      return;
    }
    onStateUpdated(data.state);
    setSelectedTicketId(data.ticketId);
    setCustomerName("");
    setManualStaffId("");
    notify(`Đã tạo phiếu ID ${data.ticketCode} cho ${customerName.trim()}`);
  }

  async function addItem(ticketId: string, serviceId: string) {
    if (!serviceId) return;
    const res = await fetch(`/api/tickets/${ticketId}/items`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ actorId: currentUser.id, action: "ADD", serviceId }),
    });
    const data = await res.json();
    if (!res.ok) {
      notify(data.error || "Không thêm được dịch vụ", true);
      return;
    }
    onStateUpdated(data.state);
    if (data.autoDispatchedWashStaff) {
      notify(`Đã tự động đẩy việc Gội sang ${data.autoDispatchedWashStaff} [Thợ gội]!`);
    }
  }

  async function removeItem(ticketId: string, itemId: string) {
    const res = await fetch(`/api/tickets/${ticketId}/items`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ actorId: currentUser.id, action: "REMOVE", itemId }),
    });
    const data = await res.json();
    if (res.ok) onStateUpdated(data.state);
  }

  async function saveItemPrice(ticketId: string, itemId: string) {
    const res = await fetch(`/api/tickets/${ticketId}/items`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        actorId: currentUser.id,
        action: "UPDATE_PRICE",
        itemId,
        unitPrice: editPriceValue,
      }),
    });
    const data = await res.json();
    if (res.ok) {
      onStateUpdated(data.state);
      setEditingItemId(null);
      notify("Đã cập nhật giá dịch vụ trên phiếu (ghi Audit Log)");
    }
  }

  async function contributorAction(
    ticketId: string,
    payload: Record<string, unknown>,
    successMsg?: string
  ) {
    const res = await fetch(`/api/tickets/${ticketId}/contributors`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ actorId: currentUser.id, ...payload }),
    });
    const data = await res.json();
    if (!res.ok) {
      notify(data.error || "Lỗi cập nhật người tham gia", true);
      return;
    }
    onStateUpdated(data.state);
    if (successMsg) notify(successMsg);
  }

  async function ticketStatusAction(
    ticketId: string,
    payload: Record<string, unknown>,
    successMsg: string
  ) {
    const res = await fetch(`/api/tickets/${ticketId}/status`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ actorId: currentUser.id, ...payload }),
    });
    const data = await res.json();
    if (!res.ok) {
      notify(data.error || "Lỗi thao tác phiếu", true);
      return;
    }
    onStateUpdated(data.state);
    notify(successMsg);
    if (payload.action === "PAY") {
      const updatedTicket = data.state.ticketsToday.find((t: Ticket) => t.id === ticketId);
      if (updatedTicket) setReceiptTicket(updatedTicket);
    }
  }

  async function handleMergePay() {
    const res = await fetch("/api/tickets/merge-pay", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        actorId: currentUser.id,
        ticketIds: mergeIds,
        paymentMethod: mergeMethod,
        discountAmount: mergeDiscount,
        cashAmount: mergeCash,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      notify(data.error || "Lỗi gộp bill", true);
      return;
    }
    onStateUpdated(data.state);
    setMergeMode(false);
    setMergeIds([]);
    setMergeDiscount(0);
    notify(`Đã gộp bill thanh toán thành công (${data.groupId})`);
  }

  const filteredTickets = state.ticketsToday.filter((t) =>
    statusFilter === "ALL" ? true : t.status === statusFilter
  );
  const waitingTickets = state.ticketsToday.filter((t) => t.status === "WAITING_PAYMENT");
  const mergeCombinedTotal = Math.max(
    0,
    waitingTickets
      .filter((t) => mergeIds.includes(t.id))
      .reduce((s, t) => s + computeTicketTotals(t).finalTotal, 0) - mergeDiscount
  );

  const tabs: Array<{ id: MainTab; label: string; icon: React.ReactNode }> = [
    { id: "POS", label: "Điều phối & Thu ngân", icon: <Scissors className="w-4 h-4" /> },
    { id: "TET_PAIRS", label: "Mode Tết (Ghép cặp)", icon: <Sparkles className="w-4 h-4" /> },
    { id: "ATTENDANCE", label: "Chấm công", icon: <Clock className="w-4 h-4" /> },
    { id: "SERVICES", label: "Dịch vụ", icon: <Layers className="w-4 h-4" /> },
    { id: "PAYROLL", label: "Lương & Hoa hồng", icon: <Wallet className="w-4 h-4" /> },
    { id: "REPORTS", label: "Báo cáo & Audit", icon: <BarChart3 className="w-4 h-4" /> },
  ];

  return (
    <div className="min-h-screen bg-[#f6f4f1] text-stone-900">
      {toast && (
        <div
          className={`fixed top-4 right-4 z-50 px-4 py-3 rounded-2xl shadow-xl text-xs font-semibold text-white max-w-sm ${
            toast.err ? "bg-red-600" : "bg-stone-900"
          }`}
        >
          {toast.msg}
        </div>
      )}

      {receiptTicket && (
        <ReceiptModal
          ticket={receiptTicket}
          salonName={state.salonName}
          bankInfo={state.bankInfo}
          onClose={() => setReceiptTicket(null)}
        />
      )}

      {/* Top Control Header */}
      <header className="bg-stone-900 text-white sticky top-0 z-30 shadow-md">
        <div className="max-w-[1440px] mx-auto px-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-rose-500 flex items-center justify-center">
              <Scissors className="w-5 h-5 text-white" />
            </div>
            <div>
              <div className="font-bold text-sm flex items-center gap-2">
                {state.salonName}
                <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300">
                  ● Live v{state.syncVersion}
                </span>
              </div>
              <div className="text-[11px] text-stone-400 flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-amber-400" />
                <span>{currentUser.name}</span>
              </div>
            </div>
          </div>

          {/* Mode Tết / Phụ thu Controls right on header bar */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={toggleOperationMode}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 transition ${
                state.operationMode === "TET"
                  ? "bg-amber-400 text-stone-950 shadow-sm"
                  : "bg-stone-800 hover:bg-stone-700 text-stone-200 border border-stone-700"
              }`}
            >
              <Sparkles className="w-3.5 h-3.5" />
              {state.operationMode === "TET"
                ? "ĐANG BẬT MODE TẾT (Tua Cặp)"
                : "Mode thường (3 Luồng) → Bật Mode Tết"}
            </button>

            <button
              onClick={toggleTetSurcharge}
              className={`px-3 py-2 rounded-xl text-xs font-semibold border transition ${
                state.tetSurchargeEnabled
                  ? "bg-rose-500/20 border-rose-400 text-rose-200"
                  : "bg-stone-800 border-stone-700 text-stone-400 hover:text-stone-200"
              }`}
            >
              Phụ thu lễ/Tết: {state.tetSurchargeEnabled ? "BẬT" : "TẮT"}
            </button>

            {onSwitchToStaffMode && (
              <button
                onClick={onSwitchToStaffMode}
                className="px-3 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold flex items-center gap-1.5"
              >
                <Smartphone className="w-3.5 h-3.5" />
                Chế độ Thợ (Dự bị)
              </button>
            )}

            <button
              onClick={onLogout}
              className="p-2 rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-300"
              title="Đổi tài khoản"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="bg-stone-800/70 border-t border-stone-800">
          <div className="max-w-[1440px] mx-auto px-4 flex gap-1 overflow-x-auto py-1.5">
            {tabs.map((t) => (
              <button
                key={t.id}
                onClick={() => setActiveTab(t.id)}
                className={`px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 shrink-0 transition ${
                  activeTab === t.id
                    ? "bg-white text-stone-900 shadow-sm"
                    : "text-stone-300 hover:bg-stone-700/60"
                }`}
              >
                {t.icon}
                {t.label}
              </button>
            ))}
          </div>
        </div>
      </header>

      <main className="max-w-[1440px] mx-auto p-4">
        {activeTab === "POS" && (
          <div className="grid xl:grid-cols-12 gap-4 items-start">
            {/* LEFT COLUMN: 3 QUEUES OR PAIR QUEUE */}
            <div className="xl:col-span-3 space-y-3">
              {state.operationMode === "NORMAL" ? (
                <>
                  {/* Luồng 1: Tua Thợ chính */}
                  <div className="bg-white rounded-2xl border border-stone-200 p-3.5 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <h3 className="font-bold text-xs uppercase tracking-wider text-indigo-700 flex items-center gap-1.5">
                        <Users className="w-3.5 h-3.5" />
                        Luồng 1 · Tua Thợ chính
                      </h3>
                      <span className="text-[11px] text-stone-400">Xoay vòng</span>
                    </div>
                    <div className="space-y-1.5">
                      {state.queues.mainQueue.length === 0 ? (
                        <div className="text-xs text-red-600 bg-red-50 p-2 rounded-xl">
                          Chưa có Thợ chính check-in
                        </div>
                      ) : (
                        state.queues.mainQueue.map((s, idx) => (
                          <div
                            key={s.id}
                            className={`p-2.5 rounded-xl border flex items-center justify-between text-xs ${
                              idx === 0
                                ? "bg-indigo-50 border-indigo-300 font-bold"
                                : "bg-stone-50 border-stone-200"
                            }`}
                          >
                            <div className="flex items-center gap-2">
                              <span
                                className={`w-5 h-5 rounded-full flex items-center justify-center text-[11px] font-bold ${
                                  idx === 0
                                    ? "bg-indigo-600 text-white"
                                    : "bg-stone-200 text-stone-700"
                                }`}
                              >
                                {idx + 1}
                              </span>
                              <span>{s.shortName}</span>
                            </div>
                            <span className="text-[11px] text-stone-500">
                              Đang ôm {activeLoadByStaff.get(s.id) ?? 0} khách
                            </span>
                          </div>
                        ))
                      )}

                      {/* Fixed Backup Owner at position 3 */}
                      {state.queues.backupStaff.map((b) => (
                        <div
                          key={b.id}
                          className="p-2.5 rounded-xl border border-rose-200 bg-rose-50/70 flex items-center justify-between text-xs"
                        >
                          <div>
                            <div className="font-bold text-rose-900">{b.shortName}</div>
                            <div className="text-[10px] text-rose-700 font-semibold">
                              [Dự bị - Không ưu tiên] (Luôn xếp sau)
                            </div>
                          </div>
                          <span className="text-[11px] text-rose-700">
                            {activeLoadByStaff.get(b.id) ?? 0} khách
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Luồng 2: Tua Dịch vụ Gội */}
                  <div className="bg-white rounded-2xl border border-stone-200 p-3.5 space-y-2">
                    <h3 className="font-bold text-xs uppercase tracking-wider text-teal-700 flex items-center gap-1.5">
                      <Droplets className="w-3.5 h-3.5" />
                      Luồng 2 · Tua Gội đầu [Thợ gội]
                    </h3>
                    {state.queues.washQueue.length === 0 ? (
                      <div className="text-xs text-red-600">Chưa có [Thợ gội] check-in</div>
                    ) : (
                      state.queues.washQueue.map((s, idx) => (
                        <div
                          key={s.id}
                          className="p-2.5 rounded-xl bg-teal-50 border border-teal-200 flex items-center justify-between text-xs"
                        >
                          <span className="font-bold text-teal-950">
                            #{idx + 1} {s.shortName}
                          </span>
                          <span className="text-[11px] text-teal-700">
                            Đang làm {activeLoadByStaff.get(s.id) ?? 0}
                          </span>
                        </div>
                      ))
                    )}
                  </div>

                  {/* Luồng 3: Tua Thợ phụ */}
                  <div className="bg-white rounded-2xl border border-stone-200 p-3.5 space-y-2">
                    <h3 className="font-bold text-xs uppercase tracking-wider text-amber-700 flex items-center gap-1.5">
                      <HandHelping className="w-3.5 h-3.5" />
                      Luồng 3 · Tua Thợ phụ đi kèm
                    </h3>
                    <div className="space-y-1.5">
                      {state.queues.assistQueue.map((s, idx) => (
                        <div
                          key={s.id}
                          className={`p-2 rounded-xl border flex items-center justify-between text-xs ${
                            idx === 0
                              ? "bg-amber-50 border-amber-300 font-bold"
                              : "bg-stone-50 border-stone-200"
                          }`}
                        >
                          <span>
                            #{idx + 1} {s.shortName}
                          </span>
                          <span className="text-[11px] text-stone-500">
                            {activeLoadByStaff.get(s.id) ?? 0} việc
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                </>
              ) : (
                /* Mode Tết: Pair Queue */
                <div className="bg-white rounded-2xl border-2 border-amber-300 p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <h3 className="font-bold text-xs uppercase tracking-wider text-amber-800 flex items-center gap-1.5">
                      <Sparkles className="w-4 h-4" />
                      Tua Cặp Cố Định (Mode Tết)
                    </h3>
                    <button
                      onClick={() => setActiveTab("TET_PAIRS")}
                      className="text-[11px] text-indigo-700 font-semibold hover:underline"
                    >
                      Sửa cặp
                    </button>
                  </div>

                  <div className="space-y-2">
                    {state.queues.tetPairQueue.map((p, idx) => {
                      const main = state.staff.find((s) => s.id === p.mainStaffId);
                      const assist = state.staff.find((s) => s.id === p.assistStaffId);
                      return (
                        <div
                          key={p.id}
                          className={`p-2.5 rounded-xl border text-xs ${
                            idx === 0
                              ? "bg-amber-50 border-amber-400 font-semibold"
                              : "bg-stone-50 border-stone-200"
                          }`}
                        >
                          <div className="flex justify-between items-center">
                            <span className="font-bold text-stone-900">
                              #{idx + 1} {p.name}
                            </span>
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-white border border-stone-200">
                              {p.mainSharePct}/{p.assistSharePct}%
                            </span>
                          </div>
                          <div className="text-[11px] text-stone-600 mt-1">
                            {main?.shortName} + {assist?.shortName}
                            {!p.assistOnline && (
                              <span className="text-red-600 ml-1">(Phụ vắng!)</span>
                            )}
                          </div>
                        </div>
                      );
                    })}

                    {state.queues.tetBackupPairs.map((p) => {
                      const main = state.staff.find((s) => s.id === p.mainStaffId);
                      const assist = state.staff.find((s) => s.id === p.assistStaffId);
                      return (
                        <div
                          key={p.id}
                          className="p-2.5 rounded-xl border border-rose-200 bg-rose-50/70 text-xs"
                        >
                          <div className="font-bold text-rose-900">{p.name}</div>
                          <div className="text-[11px] text-rose-700">
                            {main?.shortName} + {assist?.shortName} · [Dự bị]
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            {/* CENTER COLUMN: QUICK CREATE + TICKETS LIST */}
            <div className="xl:col-span-5 space-y-3.5">
              {/* Quick Create Card */}
              <div className="bg-white rounded-2xl border border-stone-200 p-4 space-y-3 shadow-sm">
                <div className="flex items-center justify-between">
                  <h2 className="font-bold text-sm text-stone-900 flex items-center gap-1.5">
                    <UserPlus className="w-4 h-4 text-rose-600" />
                    Khách bước vào · Tạo nhanh thẻ khách
                  </h2>
                  <span className="text-[11px] text-stone-500">Ngày {state.today}</span>
                </div>

                <div className="grid sm:grid-cols-2 gap-2.5">
                  <input
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    placeholder="Tên khách (VD: Chị Lan)"
                    className="rounded-xl border border-stone-300 px-3 py-2 text-xs font-medium focus:outline-none focus:ring-2 focus:ring-rose-500"
                  />
                  <div className="flex gap-1 overflow-x-auto">
                    {["Ghế 1", "Ghế 2", "Ghế 3", "Bàn gội 1"].map((g) => (
                      <button
                        key={g}
                        type="button"
                        onClick={() => setChairName(g)}
                        className={`px-2.5 py-1.5 rounded-xl text-[11px] font-semibold shrink-0 border ${
                          chairName === g
                            ? "bg-stone-900 text-white border-stone-900"
                            : "bg-stone-50 text-stone-700 border-stone-200"
                        }`}
                      >
                        {g}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex flex-wrap gap-2">
                  <button
                    onClick={() => createTicket({ entryType: "SERVICE" })}
                    className="flex-1 min-w-[160px] py-2.5 px-3 rounded-xl bg-stone-900 hover:bg-stone-800 text-white text-xs font-bold flex items-center justify-center gap-1.5"
                  >
                    <Plus className="w-4 h-4" />
                    {state.operationMode === "TET"
                      ? `Nhận khách (${state.queues.tetPairQueue[0]?.name || "Cặp #1"})`
                      : `Nhận khách (${state.queues.mainQueue[0]?.shortName || "Thợ chính #1"})`}
                  </button>

                  <button
                    onClick={() => createTicket({ entryType: "WASH_ONLY" })}
                    className="py-2.5 px-3 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-bold flex items-center gap-1.5"
                  >
                    <Droplets className="w-4 h-4" />
                    Chỉ gội đầu
                  </button>

                  <button
                    onClick={() =>
                      createTicket({ entryType: "SERVICE", useBackupOwner: true })
                    }
                    className="py-2.5 px-3 rounded-xl bg-rose-100 hover:bg-rose-200 text-rose-800 text-xs font-bold"
                    title="Chỉ định Chủ tiệm vào bọc lót khi 2 thợ chính bận"
                  >
                    Chỉ định Chủ tiệm (Dự bị)
                  </button>
                </div>

                {/* Optional Manual Override Select */}
                <div className="flex items-center gap-2 text-xs pt-1 border-t border-stone-100">
                  <span className="text-stone-500 shrink-0">Hoặc chỉ định đích danh:</span>
                  <select
                    value={manualStaffId}
                    onChange={(e) => setManualStaffId(e.target.value)}
                    className="flex-1 rounded-lg border border-stone-200 px-2 py-1.5 bg-stone-50 text-xs"
                  >
                    <option value="">-- Chọn theo tua tự động --</option>
                    {state.operationMode === "TET"
                      ? state.tetPairs.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name}
                          </option>
                        ))
                      : state.staff
                          .filter((s) => s.skillTags.includes("Thợ chính"))
                          .map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.name}
                            </option>
                          ))}
                  </select>
                  {manualStaffId && (
                    <button
                      onClick={() =>
                        createTicket(
                          state.operationMode === "TET"
                            ? { entryType: "SERVICE", targetPairId: manualStaffId }
                            : { entryType: "SERVICE", targetStaffId: manualStaffId }
                        )
                      }
                      className="px-3 py-1.5 rounded-lg bg-indigo-600 text-white font-semibold"
                    >
                      Giao ngay
                    </button>
                  )}
                </div>
              </div>

              {/* Filter & Merge Bill Bar */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex gap-1 overflow-x-auto">
                  {[
                    { id: "ALL", label: `Tất cả (${state.ticketsToday.length})` },
                    {
                      id: "IN_PROGRESS",
                      label: `Đang làm (${state.ticketsToday.filter((t) => t.status === "IN_PROGRESS").length})`,
                    },
                    {
                      id: "WAITING_PAYMENT",
                      label: `Chờ TT (${waitingTickets.length})`,
                    },
                    {
                      id: "PAID",
                      label: `Đã thu (${state.ticketsToday.filter((t) => t.status === "PAID").length})`,
                    },
                  ].map((f) => (
                    <button
                      key={f.id}
                      onClick={() => setStatusFilter(f.id)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-semibold shrink-0 ${
                        statusFilter === f.id
                          ? "bg-stone-900 text-white"
                          : "bg-white border border-stone-200 text-stone-600"
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>

                {waitingTickets.length >= 2 && (
                  <button
                    onClick={() => {
                      setMergeMode(!mergeMode);
                      setMergeIds([]);
                    }}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold ${
                      mergeMode
                        ? "bg-rose-600 text-white"
                        : "bg-amber-100 text-amber-900 hover:bg-amber-200"
                    }`}
                  >
                    {mergeMode ? "Hủy gộp bill" : "Gộp bill thanh toán"}
                  </button>
                )}
              </div>

              {/* Tickets List */}
              <div className="space-y-2.5">
                {filteredTickets.length === 0 ? (
                  <div className="bg-white rounded-2xl border border-stone-200 p-8 text-center text-xs text-stone-400">
                    Chưa có phiếu khách nào trong mục này. Tạo thẻ khách mới ở khung trên để bắt đầu!
                  </div>
                ) : (
                  filteredTickets.map((t) => {
                    const tot = computeTicketTotals(t);
                    const isSelected = selectedTicket?.id === t.id;
                    const isMergeChecked = mergeIds.includes(t.id);
                    return (
                      <div
                        key={t.id}
                        onClick={() => {
                          if (mergeMode && t.status === "WAITING_PAYMENT") {
                            setMergeIds((prev) =>
                              prev.includes(t.id)
                                ? prev.filter((x) => x !== t.id)
                                : [...prev, t.id]
                            );
                          } else {
                            setSelectedTicketId(t.id);
                          }
                        }}
                        className={`bg-white rounded-2xl border p-3.5 cursor-pointer transition space-y-2 ${
                          isMergeChecked
                            ? "border-2 border-rose-500 bg-rose-50/30"
                            : isSelected
                              ? "border-2 border-stone-900 shadow-sm"
                              : "border-stone-200 hover:border-stone-300"
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-2 flex-wrap">
                            {mergeMode && t.status === "WAITING_PAYMENT" && (
                              <input
                                type="checkbox"
                                checked={isMergeChecked}
                                onChange={() => {}}
                                className="w-4 h-4 accent-rose-600"
                              />
                            )}
                            <span className="px-2 py-0.5 rounded-md bg-stone-900 text-white text-[11px] font-mono font-bold">
                              ID {t.ticketCode}
                            </span>
                            <span className="font-bold text-sm text-stone-900">
                              {t.customerName}
                            </span>
                            <span className="text-xs text-stone-500">· {t.chairName}</span>
                            {t.modeAtCreation === "TET" && (
                              <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 font-semibold">
                                Mode Tết
                              </span>
                            )}
                          </div>

                          <span
                            className={`px-2 py-0.5 rounded-full text-[11px] font-bold shrink-0 ${
                              t.status === "IN_PROGRESS"
                                ? "bg-indigo-100 text-indigo-800"
                                : t.status === "WAITING_PAYMENT"
                                  ? "bg-amber-100 text-amber-800"
                                  : t.status === "PAID"
                                    ? "bg-emerald-100 text-emerald-800"
                                    : "bg-red-100 text-red-700"
                            }`}
                          >
                            {t.status === "IN_PROGRESS"
                              ? "Đang làm"
                              : t.status === "WAITING_PAYMENT"
                                ? "Chờ thanh toán"
                                : t.status === "PAID"
                                  ? "Đã thanh toán"
                                  : "Đã hủy"}
                          </span>
                        </div>

                        <div className="flex flex-wrap gap-1">
                          {t.contributors.map((c) => (
                            <span
                              key={c.id}
                              className={`text-[11px] px-2 py-0.5 rounded-full font-medium ${
                                c.roleInTicket === "Chính"
                                  ? "bg-indigo-50 text-indigo-800"
                                  : c.roleInTicket === "Dự bị"
                                    ? "bg-rose-50 text-rose-800"
                                    : c.roleInTicket === "Gội"
                                      ? "bg-teal-50 text-teal-800"
                                      : "bg-amber-50 text-amber-800"
                              }`}
                            >
                              {c.staffNameSnapshot.split(" (")[0]} · <strong>{c.roleInTicket}</strong>
                            </span>
                          ))}
                        </div>

                        <div className="flex items-center justify-between text-xs pt-1 border-t border-stone-100">
                          <span className="text-stone-500 truncate max-w-[65%]">
                            {t.items.length > 0
                              ? t.items.map((i) => i.serviceNameSnapshot).join(", ")
                              : "Chưa tick dịch vụ"}
                          </span>
                          <span className="font-bold text-stone-900">
                            {formatCurrency(tot.finalTotal)}
                          </span>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>

            {/* RIGHT COLUMN: INSPECTOR & CHECKOUT / MERGE PAY */}
            <div className="xl:col-span-4 bg-white rounded-2xl border border-stone-200 p-4 space-y-4 sticky top-28 shadow-sm">
              {mergeMode ? (
                <div className="space-y-3 text-xs">
                  <h3 className="font-bold text-sm text-rose-700 flex items-center gap-1.5">
                    <CreditCard className="w-4 h-4" />
                    Thanh toán Gộp Bill ({mergeIds.length} phiếu)
                  </h3>
                  <p className="text-stone-500">
                    Click chọn ít nhất 2 phiếu ở cột giữa (trạng thái Chờ thanh toán) để gộp thanh toán chung.
                  </p>
                  <div className="space-y-1.5">
                    {waitingTickets
                      .filter((t) => mergeIds.includes(t.id))
                      .map((t) => (
                        <div key={t.id} className="flex justify-between p-2 rounded-xl bg-stone-50">
                          <span>
                            ID {t.ticketCode} · {t.customerName}
                          </span>
                          <span className="font-bold">
                            {formatCurrency(computeTicketTotals(t).finalTotal)}
                          </span>
                        </div>
                      ))}
                  </div>
                  <div>
                    <label className="font-semibold text-stone-600 block mb-1">
                      Giảm giá thêm khi gộp bill (đ)
                    </label>
                    <input
                      type="number"
                      min={0}
                      step={10000}
                      value={mergeDiscount}
                      onChange={(e) => setMergeDiscount(Number(e.target.value))}
                      className="w-full rounded-xl border border-stone-300 px-3 py-2"
                    />
                  </div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(["CASH", "TRANSFER", "MIXED"] as const).map((m) => (
                      <button
                        key={m}
                        onClick={() => setMergeMethod(m)}
                        className={`py-2 rounded-xl font-semibold border ${
                          mergeMethod === m
                            ? "bg-stone-900 text-white border-stone-900"
                            : "bg-stone-50 text-stone-700 border-stone-200"
                        }`}
                      >
                        {m === "CASH" ? "Tiền mặt" : m === "TRANSFER" ? "Chuyển khoản" : "TM + CK"}
                      </button>
                    ))}
                  </div>
                  {mergeMethod === "MIXED" && (
                    <div>
                      <label className="font-semibold text-stone-600 block mb-1">
                        Số tiền mặt nhận (còn lại CK)
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={mergeCash}
                        onChange={(e) => setMergeCash(Number(e.target.value))}
                        className="w-full rounded-xl border border-stone-300 px-3 py-2"
                      />
                    </div>
                  )}
                  <div className="flex justify-between items-center text-base font-bold pt-2 border-t border-stone-200">
                    <span>Tổng thu gộp:</span>
                    <span className="text-rose-600">{formatCurrency(mergeCombinedTotal)}</span>
                  </div>
                  <button
                    disabled={mergeIds.length < 2}
                    onClick={handleMergePay}
                    className="w-full py-3 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-40 text-white font-bold"
                  >
                    Xác nhận thanh toán gộp {mergeIds.length} bill
                  </button>
                </div>
              ) : !selectedTicket ? (
                <div className="py-12 text-center text-xs text-stone-400">
                  Chọn một phiếu khách bên trái để xem chi tiết, gắn thợ hỗ trợ hoặc thu tiền.
                </div>
              ) : (
                (() => {
                  const tot = computeTicketTotals({
                    items: selectedTicket.items,
                    discountAmount,
                    extraSurcharge,
                  });
                  const comms = computeTicketCommissions({
                    ...selectedTicket,
                    discountAmount,
                    extraSurcharge,
                  });
                  const isEditable =
                    selectedTicket.status === "IN_PROGRESS" ||
                    selectedTicket.status === "WAITING_PAYMENT";

                  return (
                    <div className="space-y-4 text-xs">
                      {/* Header */}
                      <div className="flex items-start justify-between border-b border-stone-200 pb-3">
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="px-2 py-0.5 rounded-md bg-stone-900 text-white font-mono font-bold">
                              ID {selectedTicket.ticketCode}
                            </span>
                            <span className="text-base font-bold text-stone-900">
                              {selectedTicket.customerName}
                            </span>
                          </div>
                          <div className="text-[11px] text-stone-500 mt-1">
                            {selectedTicket.chairName} · Tạo lúc{" "}
                            {formatTimeShort(selectedTicket.createdAt)} ·{" "}
                            {selectedTicket.modeAtCreation === "TET" ? "Mode Tết" : "Mode thường"}
                          </div>
                        </div>

                        <button
                          onClick={() => setReceiptTicket(selectedTicket)}
                          className="px-2.5 py-1.5 rounded-xl border border-stone-300 hover:bg-stone-100 font-semibold flex items-center gap-1"
                        >
                          <Printer className="w-3.5 h-3.5" />
                          In bill
                        </button>
                      </div>

                      {/* Contributors + Commission preview */}
                      <div className="space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="font-bold text-stone-700">
                            Người thực hiện &amp; Chia hoa hồng
                          </span>
                          {isEditable && (
                            <button
                              onClick={() =>
                                contributorAction(
                                  selectedTicket.id,
                                  { action: "SWITCH_TO_WASH_SPECIALIST" },
                                  "Đã đẩy phần Gội sang [Thợ gội]"
                                )
                              }
                              className="px-2 py-1 rounded-lg bg-teal-50 border border-teal-200 text-teal-800 font-semibold text-[11px]"
                            >
                              + Đổi sang Thợ gội [Thợ gội]
                            </button>
                          )}
                        </div>

                        <div className="space-y-1.5">
                          {selectedTicket.contributors.map((c) => {
                            const commRow = comms.find(
                              (x) =>
                                x.staffId === c.staffId && x.roleInTicket === c.roleInTicket
                            );
                            return (
                              <div
                                key={c.id}
                                className="flex items-center justify-between px-2.5 py-1.5 rounded-xl bg-stone-50 border border-stone-100"
                              >
                                <div>
                                  <span className="font-semibold text-stone-900">
                                    {c.staffNameSnapshot}
                                  </span>{" "}
                                  <span className="px-1.5 py-0.5 rounded bg-white border border-stone-200 text-[10px] font-bold">
                                    {c.roleInTicket}
                                  </span>
                                  {c.pairSharePct !== null && (
                                    <span className="text-[10px] text-amber-700 ml-1">
                                      ({c.pairSharePct}%)
                                    </span>
                                  )}
                                </div>
                                <div className="flex items-center gap-2">
                                  <span className="font-semibold text-emerald-700">
                                    HH: {formatCurrency(commRow?.commission ?? 0)}
                                  </span>
                                  {isEditable && (
                                    <button
                                      onClick={() =>
                                        contributorAction(selectedTicket.id, {
                                          action: "REMOVE",
                                          contributorId: c.id,
                                        })
                                      }
                                      className="text-stone-400 hover:text-red-600"
                                      title="Gỡ khỏi phiếu"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  )}
                                </div>
                              </div>
                            );
                          })}
                        </div>

                        {isEditable && (
                          <div className="grid grid-cols-2 gap-1.5 pt-1">
                            <select
                              defaultValue=""
                              onChange={(e) => {
                                if (!e.target.value) return;
                                contributorAction(
                                  selectedTicket.id,
                                  {
                                    action: "SWAP_CONTRIBUTOR",
                                    staffId: e.target.value,
                                    roleInTicket: "Chính",
                                  },
                                  "Đã đổi Thợ chính phụ trách (ghi Audit Log)"
                                );
                                e.target.value = "";
                              }}
                              className="rounded-xl border border-stone-200 px-2 py-1.5 bg-white text-[11px]"
                            >
                              <option value="">Đổi Thợ chính / Chủ tiệm...</option>
                              {state.staff
                                .filter((s) => s.skillTags.includes("Thợ chính"))
                                .map((s) => (
                                  <option key={s.id} value={s.id}>
                                    {s.name}
                                  </option>
                                ))}
                            </select>

                            <select
                              defaultValue=""
                              onChange={(e) => {
                                if (!e.target.value) return;
                                contributorAction(
                                  selectedTicket.id,
                                  {
                                    action: "JOIN_ASSIST",
                                    staffId: e.target.value,
                                  },
                                  "Đã gắn Thợ phụ hỗ trợ & xoay tua"
                                );
                                e.target.value = "";
                              }}
                              className="rounded-xl border border-stone-200 px-2 py-1.5 bg-white text-[11px]"
                            >
                              <option value="">+ Gắn Thợ phụ hỗ trợ...</option>
                              {state.queues.assistQueue.map((s, idx) => (
                                <option key={s.id} value={s.id}>
                                  #{idx + 1} {s.shortName}
                                </option>
                              ))}
                            </select>
                          </div>
                        )}
                      </div>

                      {/* Services list */}
                      <div className="space-y-2 border-t border-stone-200 pt-3">
                        <div className="font-bold text-stone-700">
                          Dịch vụ sử dụng ({selectedTicket.items.length})
                        </div>

                        {isEditable && (
                          <div className="flex gap-1.5">
                            <select
                              value={addServiceId}
                              onChange={(e) => setAddServiceId(e.target.value)}
                              className="flex-1 rounded-xl border border-stone-300 px-2.5 py-2 bg-white"
                            >
                              {state.services.map((s) => (
                                <option key={s.id} value={s.id}>
                                  {s.name} ({formatCurrency(s.price)})
                                </option>
                              ))}
                            </select>
                            <button
                              onClick={() => addItem(selectedTicket.id, addServiceId)}
                              className="px-3 py-2 rounded-xl bg-stone-900 text-white font-semibold"
                            >
                              + Thêm
                            </button>
                          </div>
                        )}

                        <div className="space-y-1.5 max-h-44 overflow-y-auto">
                          {selectedTicket.items.map((it) => (
                            <div
                              key={it.id}
                              className="flex items-center justify-between gap-2 p-2 rounded-xl bg-stone-50"
                            >
                              <div className="min-w-0">
                                <div className="font-semibold text-stone-900 truncate">
                                  {it.serviceNameSnapshot}
                                </div>
                                {it.tetSurchargeSnapshot > 0 && (
                                  <div className="text-[10px] text-amber-700">
                                    Phụ thu Tết: +{formatCurrency(it.tetSurchargeSnapshot)}
                                  </div>
                                )}
                              </div>
                              <div className="flex items-center gap-1.5 shrink-0">
                                {editingItemId === it.id ? (
                                  <>
                                    <input
                                      type="number"
                                      value={editPriceValue}
                                      onChange={(e) =>
                                        setEditPriceValue(Number(e.target.value))
                                      }
                                      className="w-20 rounded border border-stone-300 px-1.5 py-0.5 text-right"
                                    />
                                    <button
                                      onClick={() => saveItemPrice(selectedTicket.id, it.id)}
                                      className="text-emerald-700 font-bold"
                                    >
                                      Lưu
                                    </button>
                                  </>
                                ) : (
                                  <>
                                    <span
                                      onClick={() => {
                                        if (!isEditable) return;
                                        setEditingItemId(it.id);
                                        setEditPriceValue(it.unitPriceSnapshot);
                                      }}
                                      className={`font-bold ${
                                        isEditable ? "cursor-pointer hover:text-indigo-700 underline decoration-dotted" : ""
                                      }`}
                                      title={isEditable ? "Click để sửa giá trên phiếu" : ""}
                                    >
                                      {formatCurrency(
                                        it.unitPriceSnapshot + it.tetSurchargeSnapshot
                                      )}
                                    </span>
                                    {isEditable && (
                                      <button
                                        onClick={() => removeItem(selectedTicket.id, it.id)}
                                        className="text-stone-400 hover:text-red-600"
                                      >
                                        <Trash2 className="w-3.5 h-3.5" />
                                      </button>
                                    )}
                                  </>
                                )}
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>

                      {/* Billing & Payment */}
                      {isEditable && (
                        <div className="space-y-2.5 border-t border-stone-200 pt-3">
                          <div className="grid grid-cols-2 gap-2">
                            <div>
                              <label className="text-[11px] font-semibold text-stone-600 block mb-1">
                                Giảm giá / Voucher (đ)
                              </label>
                              <input
                                type="number"
                                min={0}
                                step={10000}
                                value={discountAmount}
                                onChange={(e) => setDiscountAmount(Number(e.target.value))}
                                className="w-full rounded-xl border border-stone-300 px-2.5 py-1.5"
                              />
                            </div>
                            <div>
                              <label className="text-[11px] font-semibold text-stone-600 block mb-1">
                                Phụ thu thêm (đ)
                              </label>
                              <input
                                type="number"
                                min={0}
                                step={10000}
                                value={extraSurcharge}
                                onChange={(e) => setExtraSurcharge(Number(e.target.value))}
                                className="w-full rounded-xl border border-stone-300 px-2.5 py-1.5"
                              />
                            </div>
                          </div>

                          <input
                            value={discountNote}
                            onChange={(e) => setDiscountNote(e.target.value)}
                            placeholder="Mã voucher / Lý do giảm giá (nếu có)"
                            className="w-full rounded-xl border border-stone-200 px-2.5 py-1.5"
                          />

                          <div className="grid grid-cols-3 gap-1.5">
                            {(["CASH", "TRANSFER", "MIXED"] as const).map((m) => (
                              <button
                                key={m}
                                onClick={() => setPaymentMethod(m)}
                                className={`py-2 rounded-xl font-semibold border ${
                                  paymentMethod === m
                                    ? "bg-stone-900 text-white border-stone-900"
                                    : "bg-stone-50 text-stone-700 border-stone-200"
                                }`}
                              >
                                {m === "CASH"
                                  ? "Tiền mặt"
                                  : m === "TRANSFER"
                                    ? "Chuyển khoản"
                                    : "TM + CK"}
                              </button>
                            ))}
                          </div>

                          {paymentMethod === "TRANSFER" && (
                            <div className="p-2.5 rounded-xl bg-sky-50 border border-sky-200 text-sky-900 text-[11px]">
                              <div className="font-bold">
                                QR Chuyển khoản: {state.bankInfo.bankName}
                              </div>
                              <div>
                                STK: <span className="font-mono font-bold">{state.bankInfo.accountNo}</span> ·{" "}
                                {state.bankInfo.accountName}
                              </div>
                              <div>
                                Nội dung: <span className="font-mono">TT ID {selectedTicket.ticketCode}</span> · Số tiền:{" "}
                                <strong>{formatCurrency(tot.finalTotal)}</strong>
                              </div>
                            </div>
                          )}

                          {paymentMethod === "MIXED" && (
                            <div>
                              <label className="text-[11px] font-semibold text-stone-600 block mb-1">
                                Tiền mặt thu (phần còn lại tính Chuyển khoản)
                              </label>
                              <input
                                type="number"
                                min={0}
                                max={tot.finalTotal}
                                value={cashInput}
                                onChange={(e) => setCashInput(Number(e.target.value))}
                                className="w-full rounded-xl border border-stone-300 px-2.5 py-1.5"
                              />
                            </div>
                          )}

                          <div className="flex items-center justify-between pt-2 border-t border-stone-200">
                            <span className="font-bold text-sm text-stone-700">KHÁCH CẦN TRẢ:</span>
                            <span className="text-xl font-bold text-rose-600">
                              {formatCurrency(tot.finalTotal)}
                            </span>
                          </div>

                          <div className="flex gap-2">
                            {selectedTicket.status === "IN_PROGRESS" && (
                              <button
                                onClick={() =>
                                  ticketStatusAction(
                                    selectedTicket.id,
                                    { action: "COMPLETE" },
                                    "Đã chuyển phiếu sang Chờ thanh toán"
                                  )
                                }
                                className="px-3 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-stone-950 font-bold flex items-center gap-1"
                              >
                                <CheckCircle2 className="w-4 h-4" />
                                Hoàn thành
                              </button>
                            )}

                            <button
                              onClick={() =>
                                ticketStatusAction(
                                  selectedTicket.id,
                                  {
                                    action: "PAY",
                                    discountAmount,
                                    discountNote,
                                    extraSurcharge,
                                    paymentMethod,
                                    cashAmount: cashInput,
                                  },
                                  `Đã thanh toán phiếu ID ${selectedTicket.ticketCode}`
                                )
                              }
                              className="flex-1 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold flex items-center justify-center gap-1.5"
                            >
                              <CreditCard className="w-4 h-4" />
                              Thanh toán &amp; Chốt bill
                            </button>
                          </div>
                        </div>
                      )}

                      {selectedTicket.status === "PAID" && (
                        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 space-y-1">
                          <div className="font-bold text-emerald-900">
                            ✓ Đã thanh toán {formatCurrency(tot.finalTotal)}
                          </div>
                          <div className="text-[11px] text-emerald-800">
                            TM: {formatCurrency(selectedTicket.cashAmount)} · CK:{" "}
                            {formatCurrency(selectedTicket.transferAmount)}
                          </div>
                        </div>
                      )}

                      {selectedTicket.status === "CANCELLED" && (
                        <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-800 flex items-start gap-2">
                          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                          <div>
                            <div className="font-bold">Phiếu đã hủy / hoàn bill</div>
                            <div>Lý do: {selectedTicket.cancelReason}</div>
                          </div>
                        </div>
                      )}

                      {/* Refund / Cancel with mandatory reason */}
                      {selectedTicket.status !== "CANCELLED" && (
                        <div className="pt-1">
                          {!showCancelBox ? (
                            <button
                              onClick={() => setShowCancelBox(true)}
                              className="text-[11px] text-red-600 hover:underline font-semibold flex items-center gap-1"
                            >
                              <XCircle className="w-3.5 h-3.5" />
                              {selectedTicket.status === "PAID"
                                ? "Hoàn bill có lý do"
                                : "Hủy phiếu có lý do"}
                            </button>
                          ) : (
                            <div className="p-2.5 rounded-xl bg-red-50 border border-red-200 space-y-2">
                              <input
                                value={cancelReason}
                                onChange={(e) => setCancelReason(e.target.value)}
                                placeholder="Nhập bắt buộc lý do hoàn/hủy bill..."
                                className="w-full rounded-lg border border-red-300 px-2.5 py-1.5 bg-white"
                              />
                              <div className="flex gap-2">
                                <button
                                  onClick={() =>
                                    ticketStatusAction(
                                      selectedTicket.id,
                                      { action: "CANCEL", cancelReason },
                                      "Đã hủy/hoàn bill và ghi Audit Log"
                                    )
                                  }
                                  className="px-3 py-1.5 rounded-lg bg-red-600 text-white font-semibold"
                                >
                                  Xác nhận hủy
                                </button>
                                <button
                                  onClick={() => setShowCancelBox(false)}
                                  className="px-3 py-1.5 rounded-lg bg-white border border-stone-300 text-stone-700"
                                >
                                  Đóng
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })()
              )}
            </div>
          </div>
        )}

        {activeTab === "TET_PAIRS" && (
          <TetPairsTab
            state={state}
            currentUser={currentUser}
            onStateUpdated={onStateUpdated}
            onNotify={notify}
          />
        )}

        {activeTab === "ATTENDANCE" && (
          <AttendanceTab
            state={state}
            currentUser={currentUser}
            onStateUpdated={onStateUpdated}
            onNotify={notify}
          />
        )}

        {activeTab === "SERVICES" && (
          <ServicesTab
            state={state}
            currentUser={currentUser}
            onStateUpdated={onStateUpdated}
            onNotify={notify}
          />
        )}

        {activeTab === "PAYROLL" && (
          <PayrollTab
            state={state}
            currentUser={currentUser}
            onStateUpdated={onStateUpdated}
            onNotify={notify}
          />
        )}

        {activeTab === "REPORTS" && (
          <ReportsTab
            state={state}
            currentUser={currentUser}
            onStateUpdated={onStateUpdated}
            onNotify={notify}
          />
        )}
      </main>
    </div>
  );
}
