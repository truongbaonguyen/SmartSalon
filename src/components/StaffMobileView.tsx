"use client";

import React, { useEffect, useState } from "react";
import {
  BellRing,
  Check,
  CheckCircle2,
  Droplets,
  HandHelping,
  LogOut,
  Plus,
  Scissors,
  Sparkles,
  Trash2,
  Wallet,
} from "lucide-react";
import { computeTicketCommissions, computeTicketTotals } from "@/lib/math";
import { formatCurrency, formatTimeShort, getVnMonthPrefix, getVnTodayDate } from "@/lib/time";
import type { SalonState, StaffMember, Ticket } from "@/lib/types";

interface StaffMobileViewProps {
  state: SalonState;
  currentUser: StaffMember;
  onStateUpdated: (next: SalonState) => void;
  onLogout: () => void;
  onSwitchBackToAdmin?: () => void;
}

export default function StaffMobileView({
  state,
  currentUser,
  onStateUpdated,
  onLogout,
  onSwitchBackToAdmin,
}: StaffMobileViewProps) {
  const [tab, setTab] = useState<"WORK" | "MY_STATS">("WORK");
  const [activeCategory, setActiveCategory] = useState<string>("Tất cả");
  const [expandedTicketId, setExpandedTicketId] = useState<string | null>(null);
  const [toast, setToast] = useState<{ msg: string; err?: boolean } | null>(null);
  const [monthStats, setMonthStats] = useState<{
    mainTours: number;
    assistTours: number;
    washTours: number;
    personalRevenue: number;
    mainCommission: number;
    supportCommission: number;
    netPay: number;
  } | null>(null);

  const notify = (msg: string, err = false) => {
    setToast({ msg, err });
    setTimeout(() => setToast(null), 3500);
  };

  const isMain = currentUser.skillTags.includes("Thợ chính");
  const isWash = currentUser.skillTags.includes("Thợ gội");
  const isAssist = currentUser.skillTags.includes("Thợ phụ");

  const attToday = state.attendanceToday.find((a) => a.staffId === currentUser.id);

  // Queue positions
  const mainRank = state.queues.mainQueue.findIndex((s) => s.id === currentUser.id) + 1;
  const washRank = state.queues.washQueue.findIndex((s) => s.id === currentUser.id) + 1;
  const assistRank = state.queues.assistQueue.findIndex((s) => s.id === currentUser.id) + 1;

  const activeTickets = state.ticketsToday.filter((t) => t.status === "IN_PROGRESS");

  // My assigned active tickets
  const myActiveTickets = activeTickets.filter((t) =>
    t.contributors.some((c) => c.staffId === currentUser.id)
  );

  // Urgent unacknowledged wash alerts
  const unackWashTickets = activeTickets.filter((t) =>
    t.contributors.some(
      (c) =>
        c.staffId === currentUser.id &&
        c.roleInTicket === "Gội" &&
        !c.acknowledgedAt
    )
  );

  // Tickets on floor where assistant can join
  const joinableFloorTickets = activeTickets.filter(
    (t) => !t.contributors.some((c) => c.staffId === currentUser.id && c.roleInTicket === "Phụ")
  );

  useEffect(() => {
    if (tab !== "MY_STATS") return;
    const start = `${getVnMonthPrefix()}-01`;
    const end = getVnTodayDate();
    fetch(`/api/payroll?startDate=${start}&endDate=${end}`)
      .then((r) => r.json())
      .then((d) => {
        const mine = d.rows?.find((r: { staffId: string }) => r.staffId === currentUser.id);
        if (mine) setMonthStats(mine);
      })
      .catch(() => {});
  }, [tab, currentUser.id, state.syncVersion]);

  async function addServiceToTicket(ticketId: string, serviceId: string) {
    const res = await fetch(`/api/tickets/${ticketId}/items`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        actorId: currentUser.id,
        action: "ADD",
        serviceId,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      notify(data.error || "Không thêm được dịch vụ", true);
      return;
    }
    onStateUpdated(data.state);
    if (data.autoDispatchedWashStaff) {
      notify(`Đã đồng bộ quầy & tự động đẩy Gội cho ${data.autoDispatchedWashStaff}`);
    } else {
      notify("Đã cập nhật dịch vụ lên quầy Thu ngân");
    }
  }

  async function removeService(ticketId: string, itemId: string) {
    const res = await fetch(`/api/tickets/${ticketId}/items`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        actorId: currentUser.id,
        action: "REMOVE",
        itemId,
      }),
    });
    const data = await res.json();
    if (res.ok) onStateUpdated(data.state);
  }

  async function joinAssist(ticketId: string) {
    const res = await fetch(`/api/tickets/${ticketId}/contributors`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        actorId: currentUser.id,
        action: "JOIN_ASSIST",
        staffId: currentUser.id,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      notify(data.error || "Không tham gia được", true);
      return;
    }
    onStateUpdated(data.state);
    notify("Đã nhận hỗ trợ & xoay tua Thợ phụ!");
  }

  async function ackWash(ticketId: string) {
    const res = await fetch(`/api/tickets/${ticketId}/contributors`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        actorId: currentUser.id,
        action: "ACKNOWLEDGE_WASH",
        staffId: currentUser.id,
      }),
    });
    const data = await res.json();
    if (res.ok) {
      onStateUpdated(data.state);
      notify("Đã xác nhận đón khách đi gội!");
    }
  }

  async function switchToWashSpecialist(ticketId: string) {
    const res = await fetch(`/api/tickets/${ticketId}/contributors`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        actorId: currentUser.id,
        action: "SWITCH_TO_WASH_SPECIALIST",
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      notify(data.error || "Không đẩy được Thợ gội", true);
      return;
    }
    onStateUpdated(data.state);
    notify("Đã đẩy việc gội sang [Thợ gội]!");
  }

  async function completeTicket(ticketId: string) {
    const res = await fetch(`/api/tickets/${ticketId}/status`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        actorId: currentUser.id,
        action: "COMPLETE",
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      notify(data.error || "Không thể hoàn thành", true);
      return;
    }
    onStateUpdated(data.state);
    notify("Đã chuyển phiếu sang Chờ thanh toán tại quầy!");
  }

  // Personal stats today
  let todayMainRev = 0;
  let todayMainComm = 0;
  let todaySupportComm = 0;
  let todayTours = 0;
  for (const t of state.ticketsToday.filter((x) => x.status !== "CANCELLED")) {
    const comms = computeTicketCommissions(t);
    for (const c of comms) {
      if (c.staffId === currentUser.id) {
        todayTours += 1;
        todayMainRev += c.personalRevenue;
        if (c.roleInTicket === "Chính" || c.roleInTicket === "Dự bị") {
          todayMainComm += c.commission;
        } else {
          todaySupportComm += c.commission;
        }
      }
    }
  }

  const categories = ["Tất cả", "Cắt", "Gội", "Uốn", "Nhuộm", "Phục hồi", "Khác"];

  return (
    <div className="min-h-screen bg-stone-100 pb-20">
      {toast && (
        <div
          className={`fixed top-3 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-2xl shadow-lg text-xs font-semibold text-white max-w-sm text-center ${
            toast.err ? "bg-red-600" : "bg-stone-900"
          }`}
        >
          {toast.msg}
        </div>
      )}

      {/* Mobile Header */}
      <header className="bg-stone-900 text-white px-4 py-3.5 sticky top-0 z-30 shadow-md">
        <div className="max-w-lg mx-auto flex items-center justify-between gap-2">
          <div>
            <div className="font-bold text-sm flex items-center gap-1.5">
              <Scissors className="w-4 h-4 text-rose-400" />
              {currentUser.name}
            </div>
            <div className="flex flex-wrap gap-1 mt-1">
              {currentUser.skillTags.map((tag) => (
                <span
                  key={tag}
                  className={`text-[10px] px-2 py-0.5 rounded-full font-semibold ${
                    tag === "Thợ gội"
                      ? "bg-teal-500/20 text-teal-300"
                      : tag === "Dự bị"
                        ? "bg-rose-500/20 text-rose-300"
                        : "bg-white/15 text-stone-200"
                  }`}
                >
                  {tag}
                </span>
              ))}
              <span
                className={`text-[10px] px-2 py-0.5 rounded-full font-semibold ${
                  attToday && ["WORKING", "LATE", "HALF_SHIFT"].includes(attToday.status)
                    ? "bg-emerald-500/20 text-emerald-300"
                    : "bg-red-500/20 text-red-300"
                }`}
              >
                {attToday ? attToday.status : "Chưa check-in"}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            {onSwitchBackToAdmin && (
              <button
                onClick={onSwitchBackToAdmin}
                className="px-2.5 py-1.5 rounded-xl bg-amber-500 text-stone-950 text-[11px] font-bold"
              >
                Về Quản trị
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
      </header>

      <main className="max-w-lg mx-auto p-3.5 space-y-4">
        {/* Queue Status Banner */}
        <div className="bg-white rounded-2xl border border-stone-200 p-3.5 space-y-2 shadow-sm">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-stone-600">
              Chế độ: {state.operationMode === "TET" ? "🧨 Mode Tết (Theo cặp)" : "Mode thường (3 luồng)"}
            </span>
            <span className="text-[11px] text-emerald-700 font-medium">● Đồng bộ trực tiếp</span>
          </div>

          <div className="flex flex-wrap gap-2 text-xs">
            {isMain && !currentUser.isBackup && mainRank > 0 && (
              <span
                className={`px-3 py-1.5 rounded-xl font-bold ${
                  mainRank === 1
                    ? "bg-indigo-600 text-white"
                    : "bg-indigo-50 text-indigo-800"
                }`}
              >
                Tua Thợ chính: #{mainRank} {mainRank === 1 ? "(Đứng đầu tua!)" : ""}
              </span>
            )}
            {currentUser.isBackup && (
              <span className="px-3 py-1.5 rounded-xl font-bold bg-rose-100 text-rose-800">
                Vị trí: Dự bị - Không ưu tiên (Bọc lót khi đông)
              </span>
            )}
            {isWash && washRank > 0 && (
              <span className="px-3 py-1.5 rounded-xl font-bold bg-teal-600 text-white">
                Tua Gội đầu: #{washRank}
              </span>
            )}
            {isAssist && assistRank > 0 && (
              <span
                className={`px-3 py-1.5 rounded-xl font-bold ${
                  assistRank === 1
                    ? "bg-amber-500 text-stone-950"
                    : "bg-amber-50 text-amber-800"
                }`}
              >
                Tua Thợ phụ: #{assistRank} {assistRank === 1 ? "(Tới lượt phụ!)" : ""}
              </span>
            )}
          </div>
        </div>

        {/* Urgent Wash Alerts for [Thợ gội] */}
        {unackWashTickets.map((t) => (
          <div
            key={`wash-alert-${t.id}`}
            className="bg-teal-600 text-white rounded-2xl p-4 shadow-lg animate-pulse-once space-y-2.5"
          >
            <div className="flex items-center gap-2 font-bold text-sm">
              <BellRing className="w-5 h-5" />
              VIỆC GỘI ĐẦU MỚI ĐƯỢC ĐẨY CHO BẠN!
            </div>
            <div className="text-xs text-teal-50">
              Khách <strong>{t.customerName}</strong> ({t.chairName} · ID {t.ticketCode}) vừa được tick dịch vụ Gội đầu.
            </div>
            <button
              onClick={() => ackWash(t.id)}
              className="w-full py-2.5 rounded-xl bg-white text-teal-900 font-bold text-xs flex items-center justify-center gap-1.5"
            >
              <Droplets className="w-4 h-4" />
              Xác nhận đón khách đi gội ngay
            </button>
          </div>
        ))}

        {tab === "WORK" ? (
          <div className="space-y-4">
            {/* My Active Tickets */}
            <section className="space-y-2.5">
              <h2 className="text-xs font-bold uppercase tracking-wider text-stone-500 px-1">
                Phiếu bạn đang phụ trách ({myActiveTickets.length})
              </h2>

              {myActiveTickets.length === 0 ? (
                <div className="bg-white rounded-2xl border border-stone-200 p-6 text-center text-xs text-stone-400">
                  Hiện chưa có khách nào đang làm được giao cho bạn.
                </div>
              ) : (
                myActiveTickets.map((ticket: Ticket) => {
                  const tot = computeTicketTotals(ticket);
                  const isExpanded =
                    expandedTicketId === ticket.id || myActiveTickets.length === 1;
                  const myRole = ticket.contributors.find(
                    (c) => c.staffId === currentUser.id
                  )?.roleInTicket;
                  const canConsult = myRole === "Chính" || myRole === "Dự bị";

                  return (
                    <div
                      key={ticket.id}
                      className="bg-white rounded-2xl border-2 border-indigo-200 p-4 shadow-sm space-y-3"
                    >
                      <div
                        onClick={() =>
                          setExpandedTicketId(isExpanded ? null : ticket.id)
                        }
                        className="flex items-start justify-between gap-2 cursor-pointer"
                      >
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="px-2 py-0.5 rounded-md bg-stone-900 text-white text-[11px] font-mono font-bold">
                              ID {ticket.ticketCode}
                            </span>
                            <span className="font-bold text-stone-900 text-sm">
                              {ticket.customerName}
                            </span>
                            <span className="text-xs text-stone-500">· {ticket.chairName}</span>
                          </div>
                          <div className="flex flex-wrap gap-1 mt-1.5">
                            {ticket.contributors.map((c) => (
                              <span
                                key={c.id}
                                className="text-[11px] px-2 py-0.5 rounded-full bg-stone-100 text-stone-700 font-medium"
                              >
                                {c.staffNameSnapshot.split(" (")[0]} [{c.roleInTicket}]
                              </span>
                            ))}
                          </div>
                        </div>
                        <div className="text-right">
                          <div className="font-bold text-rose-600 text-sm">
                            {formatCurrency(tot.finalTotal)}
                          </div>
                          <div className="text-[10px] text-stone-400">
                            {formatTimeShort(ticket.createdAt)}
                          </div>
                        </div>
                      </div>

                      {/* Selected Services List */}
                      <div className="space-y-1.5 border-t border-stone-100 pt-2.5">
                        {ticket.items.length === 0 ? (
                          <div className="text-xs text-amber-700 bg-amber-50 rounded-xl p-2.5 font-medium">
                            Chưa chọn dịch vụ — Hãy tick các dịch vụ khách chốt bên dưới!
                          </div>
                        ) : (
                          ticket.items.map((it) => (
                            <div
                              key={it.id}
                              className="flex items-center justify-between text-xs bg-stone-50 px-2.5 py-2 rounded-xl"
                            >
                              <div>
                                <span className="font-semibold text-stone-800">
                                  {it.serviceNameSnapshot}
                                </span>
                                {it.tetSurchargeSnapshot > 0 && (
                                  <span className="text-[10px] text-amber-700 ml-1">
                                    (+{formatCurrency(it.tetSurchargeSnapshot)})
                                  </span>
                                )}
                              </div>
                              <div className="flex items-center gap-2">
                                <span className="font-semibold">
                                  {formatCurrency(it.unitPriceSnapshot + it.tetSurchargeSnapshot)}
                                </span>
                                {canConsult && (
                                  <button
                                    onClick={() => removeService(ticket.id, it.id)}
                                    className="text-stone-400 hover:text-red-600"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </div>
                            </div>
                          ))
                        )}
                      </div>

                      {/* Consultation Service Picker for Main / Backup */}
                      {isExpanded && canConsult && (
                        <div className="space-y-2 border-t border-stone-100 pt-2.5">
                          <div className="text-[11px] font-bold text-stone-600 uppercase">
                            Tick chọn dịch vụ khách chốt (Đồng bộ ngay về quầy):
                          </div>
                          <div className="flex gap-1.5 overflow-x-auto pb-1">
                            {categories.map((cat) => (
                              <button
                                key={cat}
                                onClick={() => setActiveCategory(cat)}
                                className={`px-2.5 py-1 rounded-full text-[11px] font-semibold shrink-0 ${
                                  activeCategory === cat
                                    ? "bg-stone-900 text-white"
                                    : "bg-stone-100 text-stone-600"
                                }`}
                              >
                                {cat}
                              </button>
                            ))}
                          </div>
                          <div className="grid grid-cols-2 gap-1.5">
                            {state.services
                              .filter(
                                (s) =>
                                  activeCategory === "Tất cả" ||
                                  s.category === activeCategory
                              )
                              .map((srv) => (
                                <button
                                  key={srv.id}
                                  onClick={() => addServiceToTicket(ticket.id, srv.id)}
                                  className="text-left p-2 rounded-xl border border-stone-200 hover:border-rose-400 hover:bg-rose-50/60 transition text-xs"
                                >
                                  <div className="font-semibold text-stone-900 line-clamp-1 flex items-center justify-between gap-1">
                                    <span>{srv.name}</span>
                                    <Plus className="w-3.5 h-3.5 text-rose-600 shrink-0" />
                                  </div>
                                  <div className="text-[11px] text-stone-500 mt-0.5 flex items-center justify-between">
                                    <span>{formatCurrency(srv.price)}</span>
                                    {srv.requiredSkill === "Thợ gội" && (
                                      <span className="text-[10px] text-teal-700 font-semibold">
                                        [Thợ gội]
                                      </span>
                                    )}
                                  </div>
                                </button>
                              ))}
                          </div>
                        </div>
                      )}

                      {/* Action Buttons */}
                      <div className="flex flex-wrap gap-2 pt-1">
                        {state.operationMode === "TET" &&
                          canConsult &&
                          !ticket.contributors.some((c) => c.roleInTicket === "Gội") && (
                            <button
                              onClick={() => switchToWashSpecialist(ticket.id)}
                              className="px-3 py-2 rounded-xl bg-teal-50 border border-teal-200 text-teal-800 text-xs font-semibold flex items-center gap-1"
                            >
                              <Droplets className="w-3.5 h-3.5" />
                              Đổi sang Thợ gội [Thợ gội]
                            </button>
                          )}

                        <button
                          onClick={() => completeTicket(ticket.id)}
                          className="flex-1 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center justify-center gap-1.5"
                        >
                          <CheckCircle2 className="w-4 h-4" />
                          Hoàn thành (Gửi thu ngân)
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </section>

            {/* Floor Tickets for Assistants (Luồng 3: Tham gia hỗ trợ) */}
            {isAssist && (
              <section className="space-y-2.5">
                <h2 className="text-xs font-bold uppercase tracking-wider text-stone-500 px-1 flex items-center justify-between">
                  <span>Khách đang làm tại tiệm ({joinableFloorTickets.length})</span>
                  {assistRank === 1 && (
                    <span className="text-amber-700 normal-case">★ Tới lượt bạn phụ!</span>
                  )}
                </h2>

                {joinableFloorTickets.length === 0 ? (
                  <div className="bg-white rounded-2xl border border-stone-200 p-5 text-center text-xs text-stone-400">
                    Không có phiếu nào khác cần tham gia hỗ trợ.
                  </div>
                ) : (
                  joinableFloorTickets.map((t) => (
                    <div
                      key={`floor-${t.id}`}
                      className="bg-white rounded-2xl border border-stone-200 p-3.5 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="font-bold text-xs text-stone-900">
                          ID {t.ticketCode} · {t.customerName} ({t.chairName})
                        </div>
                        <div className="text-[11px] text-stone-500 truncate mt-0.5">
                          {t.items.length > 0
                            ? t.items.map((i) => i.serviceNameSnapshot).join(", ")
                            : "Đang tư vấn dịch vụ..."}
                        </div>
                        <div className="text-[11px] text-stone-600 mt-0.5">
                          {t.contributors
                            .map((c) => `${c.staffNameSnapshot.split(" (")[0]} [${c.roleInTicket}]`)
                            .join(" · ")}
                        </div>
                      </div>
                      <button
                        onClick={() => joinAssist(t.id)}
                        className="px-3 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-stone-950 font-bold text-xs shrink-0 flex items-center gap-1"
                      >
                        <HandHelping className="w-3.5 h-3.5" />
                        Tham gia hỗ trợ
                      </button>
                    </div>
                  ))
                )}
              </section>
            )}
          </div>
        ) : (
          /* MY STATS TAB */
          <div className="space-y-3.5">
            <div className="bg-white rounded-2xl border border-stone-200 p-4 space-y-3">
              <h3 className="font-bold text-sm text-stone-900 flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-rose-500" />
                Thu nhập &amp; Tua của bạn hôm nay ({state.today})
              </h3>
              <div className="grid grid-cols-2 gap-2.5 text-xs">
                <div className="p-3 rounded-xl bg-stone-50">
                  <div className="text-stone-500">Số lượt tham gia</div>
                  <div className="text-lg font-bold text-stone-900 mt-0.5">{todayTours} lượt</div>
                </div>
                <div className="p-3 rounded-xl bg-indigo-50">
                  <div className="text-indigo-700">Doanh thu cá nhân</div>
                  <div className="text-lg font-bold text-indigo-900 mt-0.5">
                    {formatCurrency(todayMainRev)}
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-emerald-50">
                  <div className="text-emerald-700">Hoa hồng Chính</div>
                  <div className="text-base font-bold text-emerald-900 mt-0.5">
                    {formatCurrency(todayMainComm)}
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-teal-50">
                  <div className="text-teal-700">Công hỗ trợ (Phụ+Gội)</div>
                  <div className="text-base font-bold text-teal-900 mt-0.5">
                    {formatCurrency(todaySupportComm)}
                  </div>
                </div>
              </div>
            </div>

            {monthStats && (
              <div className="bg-white rounded-2xl border border-stone-200 p-4 space-y-3 text-xs">
                <h3 className="font-bold text-sm text-stone-900 flex items-center gap-2">
                  <Wallet className="w-4 h-4 text-emerald-600" />
                  Tạm tính tháng này
                </h3>
                <div className="space-y-1.5">
                  <div className="flex justify-between">
                    <span className="text-stone-500">Lượt Chính / Phụ / Gội:</span>
                    <span className="font-semibold">
                      {monthStats.mainTours} / {monthStats.assistTours} / {monthStats.washTours}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-stone-500">Doanh thu cá nhân (tư vấn/chính):</span>
                    <span className="font-semibold">{formatCurrency(monthStats.personalRevenue)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-stone-500">Hoa hồng Chính:</span>
                    <span className="font-semibold text-emerald-700">
                      {formatCurrency(monthStats.mainCommission)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-stone-500">Công hỗ trợ (Phụ + Gội):</span>
                    <span className="font-semibold text-teal-700">
                      {formatCurrency(monthStats.supportCommission)}
                    </span>
                  </div>
                  <div className="flex justify-between pt-2 border-t border-stone-100 text-sm font-bold">
                    <span>Thực lĩnh dự kiến (gồm lương cứng):</span>
                    <span className="text-rose-600">{formatCurrency(monthStats.netPay)}</span>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </main>

      {/* Bottom Tab Navigation */}
      <nav className="fixed bottom-0 inset-x-0 bg-white border-t border-stone-200 px-4 py-2 z-30">
        <div className="max-w-lg mx-auto grid grid-cols-2 gap-2">
          <button
            onClick={() => setTab("WORK")}
            className={`py-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 ${
              tab === "WORK" ? "bg-stone-900 text-white" : "text-stone-600"
            }`}
          >
            <Check className="w-4 h-4" />
            Công việc &amp; Tua
          </button>
          <button
            onClick={() => setTab("MY_STATS")}
            className={`py-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 ${
              tab === "MY_STATS" ? "bg-stone-900 text-white" : "text-stone-600"
            }`}
          >
            <Wallet className="w-4 h-4" />
            Thu nhập cá nhân
          </button>
        </div>
      </nav>
    </div>
  );
}
