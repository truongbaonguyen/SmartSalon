"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  BarChart3,
  Calendar,
  CheckCircle2,
  ClipboardList,
  Clock,
  Lock,
  Plus,
  Search,
  Sparkles,
  Trash2,
  UserCheck,
  UserX,
  Users,
  Wallet,
} from "lucide-react";
import { computeTicketTotals } from "@/lib/math";
import { formatCurrency, formatTimeShort, getVnMonthPrefix, getVnTodayDate } from "@/lib/time";
import type {
  AttendanceStatus,
  AuditLog,
  SalonState,
  ServiceItem,
  StaffMember,
  Ticket,
} from "@/lib/types";

interface CommonProps {
  state: SalonState;
  currentUser: StaffMember;
  onStateUpdated: (next: SalonState) => void;
  onNotify: (msg: string, isError?: boolean) => void;
}

/* ============================================================================
 * 1. MODE TẾT & GHÉP CẶP ĐẦU NGÀY
 * ============================================================================ */
export function TetPairsTab({
  state,
  currentUser,
  onStateUpdated,
  onNotify,
}: CommonProps) {
  const mains = state.staff.filter((s) => s.skillTags.includes("Thợ chính"));
  const assists = state.staff.filter((s) => s.skillTags.includes("Thợ phụ"));

  const [drafts, setDrafts] = useState<
    Record<string, { mainStaffId: string; assistStaffId: string; mainSharePct: number }>
  >({});

  useEffect(() => {
    const next: Record<string, { mainStaffId: string; assistStaffId: string; mainSharePct: number }> = {};
    for (const p of state.tetPairs) {
      next[p.id] = {
        mainStaffId: p.mainStaffId,
        assistStaffId: p.assistStaffId,
        mainSharePct: p.mainSharePct,
      };
    }
    setDrafts(next);
  }, [state.tetPairs]);

  async function savePair(pairId: string) {
    const d = drafts[pairId];
    if (!d) return;
    const res = await fetch("/api/settings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        actorId: currentUser.id,
        action: "UPDATE_PAIR",
        pairId,
        mainStaffId: d.mainStaffId,
        assistStaffId: d.assistStaffId,
        mainSharePct: d.mainSharePct,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      onNotify(data.error || "Không lưu được cặp", true);
      return;
    }
    onStateUpdated(data.state);
    onNotify("Đã lưu cấu hình ghép cặp Mode Tết");
  }

  return (
    <div className="space-y-5">
      <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3 className="font-bold text-amber-950 flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-amber-600" />
            Ghép cặp cố định đầu ngày (Mode Tết)
          </h3>
          <p className="text-xs text-amber-800 mt-1">
            Khi bật Mode Tết, khách mới sẽ xoay vòng theo Cặp 1 → Cặp 2 (Cặp Chủ tiệm luôn ở vị trí Dự bị). Hoa hồng tự động chia theo % cặp đã cấu hình; khách chỉ gội vẫn có nút Đổi sang [Thợ gội].
          </p>
        </div>
        <div className="text-xs font-semibold px-3 py-1.5 rounded-xl bg-white border border-amber-300 text-amber-900 shrink-0">
          Trạng thái hiện tại: {state.operationMode === "TET" ? "ĐANG BẬT MODE TẾT" : "Đang ở Mode thường"}
        </div>
      </div>

      <div className="grid md:grid-cols-3 gap-4">
        {state.tetPairs.map((pair) => {
          const d = drafts[pair.id] || {
            mainStaffId: pair.mainStaffId,
            assistStaffId: pair.assistStaffId,
            mainSharePct: pair.mainSharePct,
          };
          return (
            <div
              key={pair.id}
              className={`rounded-2xl border p-4 bg-white space-y-3 ${
                pair.isBackup ? "border-rose-200 bg-rose-50/30" : "border-stone-200"
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="font-bold text-stone-900">{pair.name}</span>
                {pair.isBackup ? (
                  <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-rose-100 text-rose-700">
                    Dự bị - Không ưu tiên
                  </span>
                ) : (
                  <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700">
                    Thứ tự tua: #{pair.queueOrder}
                  </span>
                )}
              </div>

              <div className="space-y-2.5 text-xs">
                <div>
                  <label className="font-semibold text-stone-600 block mb-1">
                    Thợ chính trong cặp
                  </label>
                  <select
                    value={d.mainStaffId}
                    onChange={(e) =>
                      setDrafts((prev) => ({
                        ...prev,
                        [pair.id]: { ...d, mainStaffId: e.target.value },
                      }))
                    }
                    className="w-full rounded-xl border border-stone-300 px-3 py-2 bg-white"
                  >
                    {mains.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name} {m.isBackup ? "(Dự bị)" : ""}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="font-semibold text-stone-600 block mb-1">
                    Thợ phụ đi kèm cặp
                  </label>
                  <select
                    value={d.assistStaffId}
                    onChange={(e) =>
                      setDrafts((prev) => ({
                        ...prev,
                        [pair.id]: { ...d, assistStaffId: e.target.value },
                      }))
                    }
                    className="w-full rounded-xl border border-stone-300 px-3 py-2 bg-white"
                  >
                    {assists.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="font-semibold text-stone-600 flex justify-between mb-1">
                    <span>Tỷ lệ chia hoa hồng cặp</span>
                    <span className="text-stone-900">
                      Chính {d.mainSharePct}% / Phụ {100 - d.mainSharePct}%
                    </span>
                  </label>
                  <input
                    type="range"
                    min={50}
                    max={90}
                    step={5}
                    value={d.mainSharePct}
                    onChange={(e) =>
                      setDrafts((prev) => ({
                        ...prev,
                        [pair.id]: { ...d, mainSharePct: Number(e.target.value) },
                      }))
                    }
                    className="w-full accent-rose-600"
                  />
                </div>

                <div className="flex items-center justify-between text-[11px] pt-1">
                  <span className={pair.mainOnline ? "text-emerald-700" : "text-red-600"}>
                    Chính: {pair.mainOnline ? "Đang làm" : "Chưa check-in"}
                  </span>
                  <span className={pair.assistOnline ? "text-emerald-700" : "text-amber-600"}>
                    Phụ: {pair.assistOnline ? "Đang làm" : "Vắng/Chưa check-in"}
                  </span>
                </div>
              </div>

              <button
                onClick={() => savePair(pair.id)}
                className="w-full py-2 rounded-xl bg-stone-900 hover:bg-stone-800 text-white text-xs font-semibold transition"
              >
                Lưu {pair.name}
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/* ============================================================================
 * 2. CHẤM CÔNG ĐẦU CA / CUỐI CA
 * ============================================================================ */
const ATT_LABELS: Record<AttendanceStatus, { label: string; badge: string }> = {
  WORKING: { label: "Đang làm", badge: "bg-emerald-100 text-emerald-800" },
  LATE: { label: "Đi trễ", badge: "bg-amber-100 text-amber-800" },
  HALF_SHIFT: { label: "Ca gãy", badge: "bg-sky-100 text-sky-800" },
  ABSENT: { label: "Nghỉ phép / Vắng", badge: "bg-red-100 text-red-700" },
  CHECKED_OUT: { label: "Đã check-out", badge: "bg-stone-200 text-stone-700" },
};

export function AttendanceTab({
  state,
  currentUser,
  onStateUpdated,
  onNotify,
}: CommonProps) {
  const attMap = new Map(state.attendanceToday.map((a) => [a.staffId, a]));

  async function updateAttendance(staffId: string, status: AttendanceStatus, note?: string) {
    const res = await fetch("/api/attendance", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        actorId: currentUser.id,
        staffId,
        status,
        note,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      onNotify(data.error || "Lỗi chấm công", true);
      return;
    }
    onStateUpdated(data.state);
    onNotify("Đã cập nhật chấm công & đồng bộ hàng đợi xoay tua");
  }

  async function checkInAll() {
    const res = await fetch("/api/attendance", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ actorId: currentUser.id, action: "CHECK_IN_ALL" }),
    });
    const data = await res.json();
    if (res.ok) {
      onStateUpdated(data.state);
      onNotify("Đã Check-in đầu ca cho toàn bộ nhân sự");
    }
  }

  return (
    <div className="space-y-4">
      <div className="bg-white rounded-2xl border border-stone-200 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3 className="font-bold text-stone-900 flex items-center gap-2">
            <Clock className="w-4 h-4 text-emerald-600" />
            Chấm công ngày {state.today}
          </h3>
          <p className="text-xs text-stone-500 mt-0.5">
            Người ở trạng thái <strong>Nghỉ phép / Vắng</strong>, <strong>Chưa check-in</strong> hoặc <strong>Đã check-out</strong> sẽ tự động rời khỏi hàng đợi tua (cả Mode thường &amp; Mode Tết) để không kẹt lượt.
          </p>
        </div>
        <button
          onClick={checkInAll}
          className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center gap-1.5 shrink-0"
        >
          <UserCheck className="w-4 h-4" />
          Check-in cả tiệm đầu ca
        </button>
      </div>

      <div className="bg-white rounded-2xl border border-stone-200 overflow-x-auto">
        <table className="w-full text-xs text-left">
          <thead className="bg-stone-50 text-stone-600 border-b border-stone-200">
            <tr>
              <th className="py-3 px-4 font-semibold">Nhân sự</th>
              <th className="py-3 px-3 font-semibold">Nhãn kỹ năng</th>
              <th className="py-3 px-3 font-semibold">Trạng thái hôm nay</th>
              <th className="py-3 px-3 font-semibold">Vào / Ra</th>
              <th className="py-3 px-4 font-semibold text-right">Thao tác Thu ngân</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-stone-100">
            {state.staff.map((s) => {
              const rec = attMap.get(s.id);
              const badgeInfo = rec ? ATT_LABELS[rec.status] : null;
              return (
                <tr key={s.id} className="hover:bg-stone-50/70">
                  <td className="py-3 px-4 font-semibold text-stone-900">{s.name}</td>
                  <td className="py-3 px-3">
                    <div className="flex flex-wrap gap-1">
                      {s.skillTags.map((t) => (
                        <span
                          key={t}
                          className="px-2 py-0.5 rounded-full bg-stone-100 text-stone-700 text-[11px]"
                        >
                          {t}
                        </span>
                      ))}
                    </div>
                  </td>
                  <td className="py-3 px-3">
                    {badgeInfo ? (
                      <span
                        className={`px-2.5 py-1 rounded-full text-[11px] font-semibold ${badgeInfo.badge}`}
                      >
                        {badgeInfo.label}
                      </span>
                    ) : (
                      <span className="px-2.5 py-1 rounded-full text-[11px] font-semibold bg-stone-100 text-stone-500">
                        Chưa check-in
                      </span>
                    )}
                  </td>
                  <td className="py-3 px-3 font-mono text-stone-600">
                    {formatTimeShort(rec?.checkInAt)} → {formatTimeShort(rec?.checkOutAt)}
                  </td>
                  <td className="py-3 px-4">
                    <div className="flex flex-wrap justify-end gap-1.5">
                      <button
                        onClick={() => updateAttendance(s.id, "WORKING")}
                        className="px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 font-semibold"
                      >
                        Check-in
                      </button>
                      <button
                        onClick={() => updateAttendance(s.id, "LATE", "Đi trễ")}
                        className="px-2.5 py-1 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-700 font-semibold"
                      >
                        Đi trễ
                      </button>
                      <button
                        onClick={() => updateAttendance(s.id, "HALF_SHIFT", "Ca gãy")}
                        className="px-2.5 py-1 rounded-lg bg-sky-50 hover:bg-sky-100 text-sky-700 font-semibold"
                      >
                        Ca gãy
                      </button>
                      <button
                        onClick={() => updateAttendance(s.id, "ABSENT", "Nghỉ phép")}
                        className="px-2.5 py-1 rounded-lg bg-red-50 hover:bg-red-100 text-red-700 font-semibold flex items-center gap-1"
                      >
                        <UserX className="w-3 h-3" />
                        Nghỉ
                      </button>
                      <button
                        onClick={() => updateAttendance(s.id, "CHECKED_OUT", "Tan ca")}
                        className="px-2.5 py-1 rounded-lg bg-stone-100 hover:bg-stone-200 text-stone-700 font-semibold"
                      >
                        Check-out
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/* ============================================================================
 * 3. DANH MỤC DỊCH VỤ
 * ============================================================================ */
export function ServicesTab({
  state,
  currentUser,
  onStateUpdated,
  onNotify,
}: CommonProps) {
  const emptyForm = {
    id: "",
    name: "",
    category: "Cắt",
    price: 200000,
    durationMin: 30,
    tetSurcharge: 50000,
    requiredSkill: "Thợ chính",
    commMainPct: 12,
    commWashPct: 0,
    commAssistPct: 5,
  };
  const [form, setForm] = useState(emptyForm);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/services", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        actorId: currentUser.id,
        action: "UPSERT",
        ...form,
        id: form.id || undefined,
        requiredSkill: form.requiredSkill || null,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      onNotify(data.error || "Không thể lưu dịch vụ", true);
      return;
    }
    onStateUpdated(data.state);
    setForm(emptyForm);
    onNotify("Đã lưu dịch vụ (các hóa đơn cũ vẫn giữ nguyên snapshot giá cũ)");
  }

  async function handleDelete(srv: ServiceItem) {
    const res = await fetch("/api/services", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ actorId: currentUser.id, action: "DELETE", id: srv.id }),
    });
    const data = await res.json();
    if (res.ok) {
      onStateUpdated(data.state);
      onNotify(`Đã ẩn dịch vụ "${srv.name}"`);
    }
  }

  return (
    <div className="grid lg:grid-cols-3 gap-5">
      <form
        onSubmit={handleSave}
        className="bg-white rounded-2xl border border-stone-200 p-4 space-y-3 h-fit"
      >
        <div className="flex items-center justify-between">
          <h3 className="font-bold text-stone-900 text-sm">
            {form.id ? "Sửa dịch vụ" : "Thêm dịch vụ mới"}
          </h3>
          {form.id && (
            <button
              type="button"
              onClick={() => setForm(emptyForm)}
              className="text-xs text-rose-600 font-medium"
            >
              Hủy sửa
            </button>
          )}
        </div>

        <div className="space-y-2.5 text-xs">
          <div>
            <label className="font-semibold text-stone-600 block mb-1">Tên dịch vụ</label>
            <input
              required
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              className="w-full rounded-xl border border-stone-300 px-3 py-2"
              placeholder="Ví dụ: Uốn lạnh / Gội dưỡng sinh"
            />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="font-semibold text-stone-600 block mb-1">Nhóm</label>
              <select
                value={form.category}
                onChange={(e) => setForm({ ...form, category: e.target.value })}
                className="w-full rounded-xl border border-stone-300 px-2.5 py-2 bg-white"
              >
                {["Cắt", "Gội", "Uốn", "Nhuộm", "Phục hồi", "Khác"].map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="font-semibold text-stone-600 block mb-1">Tag kỹ năng</label>
              <select
                value={form.requiredSkill}
                onChange={(e) => setForm({ ...form, requiredSkill: e.target.value })}
                className="w-full rounded-xl border border-stone-300 px-2.5 py-2 bg-white"
              >
                <option value="Thợ chính">Thợ chính</option>
                <option value="Thợ gội">Thợ gội (Tự đẩy Gội)</option>
                <option value="Thợ phụ">Thợ phụ</option>
                <option value="">Không bắt buộc</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2">
            <div>
              <label className="font-semibold text-stone-600 block mb-1">Giá (đ)</label>
              <input
                type="number"
                min={0}
                step={10000}
                value={form.price}
                onChange={(e) => setForm({ ...form, price: Number(e.target.value) })}
                className="w-full rounded-xl border border-stone-300 px-2.5 py-2"
              />
            </div>
            <div>
              <label className="font-semibold text-stone-600 block mb-1">Phụ thu Tết</label>
              <input
                type="number"
                min={0}
                step={10000}
                value={form.tetSurcharge}
                onChange={(e) => setForm({ ...form, tetSurcharge: Number(e.target.value) })}
                className="w-full rounded-xl border border-stone-300 px-2.5 py-2"
              />
            </div>
            <div>
              <label className="font-semibold text-stone-600 block mb-1">Phút</label>
              <input
                type="number"
                min={5}
                step={5}
                value={form.durationMin}
                onChange={(e) => setForm({ ...form, durationMin: Number(e.target.value) })}
                className="w-full rounded-xl border border-stone-300 px-2.5 py-2"
              />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2 pt-1">
            <div>
              <label className="font-semibold text-stone-600 block mb-1">% Chính</label>
              <input
                type="number"
                min={0}
                max={100}
                value={form.commMainPct}
                onChange={(e) => setForm({ ...form, commMainPct: Number(e.target.value) })}
                className="w-full rounded-xl border border-stone-300 px-2.5 py-2"
              />
            </div>
            <div>
              <label className="font-semibold text-stone-600 block mb-1">% Gội</label>
              <input
                type="number"
                min={0}
                max={100}
                value={form.commWashPct}
                onChange={(e) => setForm({ ...form, commWashPct: Number(e.target.value) })}
                className="w-full rounded-xl border border-stone-300 px-2.5 py-2"
              />
            </div>
            <div>
              <label className="font-semibold text-stone-600 block mb-1">% Phụ</label>
              <input
                type="number"
                min={0}
                max={100}
                value={form.commAssistPct}
                onChange={(e) => setForm({ ...form, commAssistPct: Number(e.target.value) })}
                className="w-full rounded-xl border border-stone-300 px-2.5 py-2"
              />
            </div>
          </div>
        </div>

        <button
          type="submit"
          className="w-full py-2.5 rounded-xl bg-stone-900 hover:bg-stone-800 text-white text-xs font-semibold flex items-center justify-center gap-1.5"
        >
          <Plus className="w-4 h-4" />
          {form.id ? "Cập nhật dịch vụ" : "Thêm vào danh mục"}
        </button>
      </form>

      <div className="lg:col-span-2 bg-white rounded-2xl border border-stone-200 overflow-x-auto">
        <div className="p-3 bg-stone-50 border-b border-stone-200 text-xs text-stone-600 flex items-center justify-between">
          <span>
            Tổng <strong>{state.services.length}</strong> dịch vụ đang mở bán
          </span>
          <span className="text-[11px] text-emerald-700 font-medium">
            * Snapshot giá &amp; % hoa hồng tự khóa trên từng hóa đơn đã tạo
          </span>
        </div>
        <table className="w-full text-xs text-left">
          <thead className="bg-stone-50 text-stone-600 border-b border-stone-200">
            <tr>
              <th className="py-2.5 px-3 font-semibold">Dịch vụ</th>
              <th className="py-2.5 px-3 font-semibold">Tag ưu tiên</th>
              <th className="py-2.5 px-3 font-semibold">Giá / Phụ thu Tết</th>
              <th className="py-2.5 px-3 font-semibold">HH Chính / Gội / Phụ</th>
              <th className="py-2.5 px-3 font-semibold text-right">Thao tác</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-stone-100">
            {state.services.map((s) => (
              <tr key={s.id} className="hover:bg-stone-50">
                <td className="py-2.5 px-3">
                  <div className="font-semibold text-stone-900">{s.name}</div>
                  <div className="text-[11px] text-stone-500">
                    {s.category} · {s.durationMin} phút
                  </div>
                </td>
                <td className="py-2.5 px-3">
                  {s.requiredSkill ? (
                    <span
                      className={`px-2 py-0.5 rounded-full text-[11px] font-medium ${
                        s.requiredSkill === "Thợ gội"
                          ? "bg-teal-100 text-teal-800"
                          : "bg-stone-100 text-stone-700"
                      }`}
                    >
                      {s.requiredSkill}
                    </span>
                  ) : (
                    "-"
                  )}
                </td>
                <td className="py-2.5 px-3 font-medium">
                  <div>{formatCurrency(s.price)}</div>
                  <div className="text-[11px] text-amber-700">
                    +{formatCurrency(s.tetSurcharge)} Tết
                  </div>
                </td>
                <td className="py-2.5 px-3 font-mono text-stone-700">
                  {s.commMainPct}% / {s.commWashPct}% / {s.commAssistPct}%
                </td>
                <td className="py-2.5 px-3 text-right">
                  <div className="flex justify-end gap-2">
                    <button
                      onClick={() =>
                        setForm({
                          id: s.id,
                          name: s.name,
                          category: s.category,
                          price: s.price,
                          durationMin: s.durationMin,
                          tetSurcharge: s.tetSurcharge,
                          requiredSkill: s.requiredSkill || "",
                          commMainPct: s.commMainPct,
                          commWashPct: s.commWashPct,
                          commAssistPct: s.commAssistPct,
                        })
                      }
                      className="text-sky-700 hover:underline font-semibold"
                    >
                      Sửa
                    </button>
                    <button
                      onClick={() => handleDelete(s)}
                      className="text-red-600 hover:text-red-800"
                      title="Xóa dịch vụ"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/* ============================================================================
 * 4. TÍNH LƯƠNG & HOA HỒNG + KHÓA SỔ KỲ LƯƠNG
 * ============================================================================ */
interface PayrollData {
  startDate: string;
  endDate: string;
  ticketCount: number;
  isLocked: boolean;
  activeLock: { periodKey: string; lockedBy: string; lockedAt: string } | null;
  rows: Array<{
    staffId: string;
    name: string;
    shortName: string;
    baseSalary: number;
    mainTours: number;
    assistTours: number;
    washTours: number;
    personalRevenue: number;
    mainCommission: number;
    supportCommission: number;
    bonusTotal: number;
    tourBonusTotal: number;
    advanceTotal: number;
    penaltyTotal: number;
    netPay: number;
  }>;
  adjustments: Array<{
    id: string;
    workDate: string;
    staffId: string;
    type: "BONUS" | "TOUR_BONUS" | "ADVANCE" | "PENALTY";
    amount: number;
    note: string;
  }>;
  locks: Array<{
    id: string;
    periodKey: string;
    startDate: string;
    endDate: string;
    lockedBy: string;
    lockedAt: string;
  }>;
}

export function PayrollTab({ state, currentUser, onNotify }: CommonProps) {
  const [startDate, setStartDate] = useState(`${getVnMonthPrefix()}-01`);
  const [endDate, setEndDate] = useState(getVnTodayDate());
  const [payroll, setPayroll] = useState<PayrollData | null>(null);
  const [adjForm, setAdjForm] = useState({
    staffId: state.staff.find((s) => s.accountRole === "STAFF")?.id || "main-1",
    type: "BONUS",
    amount: 200000,
    note: "Thưởng lễ / doanh số",
    workDate: getVnTodayDate(),
  });

  const loadPayroll = useCallback(async () => {
    const res = await fetch(`/api/payroll?startDate=${startDate}&endDate=${endDate}`);
    if (res.ok) {
      setPayroll(await res.json());
    }
  }, [startDate, endDate]);

  useEffect(() => {
    loadPayroll();
  }, [loadPayroll, state.syncVersion]);

  async function addAdjustment(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/payroll", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        actorId: currentUser.id,
        action: "ADD_ADJUSTMENT",
        startDate,
        endDate,
        ...adjForm,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      onNotify(data.error || "Không thể ghi nhận điều chỉnh", true);
      return;
    }
    setPayroll(data);
    onNotify("Đã cập nhật khoản thưởng / tạm ứng / phạt");
  }

  async function deleteAdjustment(id: string) {
    const res = await fetch("/api/payroll", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        actorId: currentUser.id,
        action: "DELETE_ADJUSTMENT",
        id,
        startDate,
        endDate,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      onNotify(data.error || "Không xóa được", true);
      return;
    }
    setPayroll(data);
  }

  async function lockPeriod() {
    const res = await fetch("/api/payroll", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        actorId: currentUser.id,
        action: "LOCK_PERIOD",
        startDate,
        endDate,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      onNotify(data.error || "Không khóa được kỳ lương", true);
      return;
    }
    setPayroll(data);
    onNotify(`Đã khóa sổ kỳ lương ${startDate} → ${endDate}. Không thể sửa lùi!`);
  }

  return (
    <div className="space-y-5">
      <div className="bg-white rounded-2xl border border-stone-200 p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <Calendar className="w-4 h-4 text-stone-500" />
          <span className="font-semibold text-stone-700">Kỳ lương:</span>
          <input
            type="date"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            className="rounded-xl border border-stone-300 px-2.5 py-1.5"
          />
          <span>→</span>
          <input
            type="date"
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
            className="rounded-xl border border-stone-300 px-2.5 py-1.5"
          />
        </div>

        <div className="flex items-center gap-2">
          {payroll?.isLocked ? (
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-semibold">
              <Lock className="w-3.5 h-3.5" />
              Kỳ lương đã khóa sổ ({payroll.activeLock?.lockedBy})
            </span>
          ) : (
            <button
              onClick={lockPeriod}
              className="px-3.5 py-2 rounded-xl bg-stone-900 hover:bg-stone-800 text-white text-xs font-semibold flex items-center gap-1.5"
            >
              <Lock className="w-3.5 h-3.5" />
              Khóa sổ kỳ lương này
            </button>
          )}
        </div>
      </div>

      {payroll && (
        <div className="bg-white rounded-2xl border border-stone-200 overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-stone-50 text-stone-600 border-b border-stone-200">
              <tr>
                <th className="py-3 px-4 font-semibold">Nhân sự</th>
                <th className="py-3 px-3 font-semibold text-right">Lương cứng</th>
                <th className="py-3 px-3 font-semibold text-center">Tua (C / P / G)</th>
                <th className="py-3 px-3 font-semibold text-right">Doanh thu cá nhân</th>
                <th className="py-3 px-3 font-semibold text-right">HH Chính</th>
                <th className="py-3 px-3 font-semibold text-right">Công hỗ trợ (Phụ+Gội)</th>
                <th className="py-3 px-3 font-semibold text-right">Thưởng / Tua</th>
                <th className="py-3 px-3 font-semibold text-right">Ứng / Phạt</th>
                <th className="py-3 px-4 font-semibold text-right">Thực lĩnh</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {payroll.rows.map((r) => (
                <tr key={r.staffId} className="hover:bg-stone-50">
                  <td className="py-3 px-4 font-semibold text-stone-900">{r.name}</td>
                  <td className="py-3 px-3 text-right font-mono">{formatCurrency(r.baseSalary)}</td>
                  <td className="py-3 px-3 text-center font-mono">
                    {r.mainTours} / {r.assistTours} / {r.washTours}
                  </td>
                  <td className="py-3 px-3 text-right font-medium text-indigo-700">
                    {formatCurrency(r.personalRevenue)}
                  </td>
                  <td className="py-3 px-3 text-right text-emerald-700 font-semibold">
                    {formatCurrency(r.mainCommission)}
                  </td>
                  <td className="py-3 px-3 text-right text-teal-700 font-semibold">
                    {formatCurrency(r.supportCommission)}
                  </td>
                  <td className="py-3 px-3 text-right text-amber-700">
                    +{formatCurrency(r.bonusTotal + r.tourBonusTotal)}
                  </td>
                  <td className="py-3 px-3 text-right text-red-600">
                    -{formatCurrency(r.advanceTotal + r.penaltyTotal)}
                  </td>
                  <td className="py-3 px-4 text-right font-bold text-stone-900 text-sm">
                    {formatCurrency(r.netPay)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="grid md:grid-cols-2 gap-4">
        <form
          onSubmit={addAdjustment}
          className="bg-white rounded-2xl border border-stone-200 p-4 space-y-3 text-xs"
        >
          <h4 className="font-bold text-stone-900 flex items-center gap-1.5">
            <Wallet className="w-4 h-4 text-rose-600" />
            Ghi nhận Thưởng / Tiền tua Tết / Tạm ứng / Phạt
          </h4>
          <div className="grid grid-cols-2 gap-2.5">
            <select
              value={adjForm.staffId}
              onChange={(e) => setAdjForm({ ...adjForm, staffId: e.target.value })}
              className="rounded-xl border border-stone-300 px-3 py-2 bg-white"
            >
              {state.staff.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
            <select
              value={adjForm.type}
              onChange={(e) => setAdjForm({ ...adjForm, type: e.target.value })}
              className="rounded-xl border border-stone-300 px-3 py-2 bg-white"
            >
              <option value="BONUS">Thưởng lễ Tết / Doanh số</option>
              <option value="TOUR_BONUS">Tiền tua thêm</option>
              <option value="ADVANCE">Tạm ứng lương</option>
              <option value="PENALTY">Phạt / Khấu trừ</option>
            </select>
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <input
              type="number"
              min={1000}
              step={10000}
              value={adjForm.amount}
              onChange={(e) => setAdjForm({ ...adjForm, amount: Number(e.target.value) })}
              className="rounded-xl border border-stone-300 px-3 py-2"
              placeholder="Số tiền"
            />
            <input
              type="date"
              value={adjForm.workDate}
              onChange={(e) => setAdjForm({ ...adjForm, workDate: e.target.value })}
              className="rounded-xl border border-stone-300 px-3 py-2"
            />
          </div>
          <input
            value={adjForm.note}
            onChange={(e) => setAdjForm({ ...adjForm, note: e.target.value })}
            className="w-full rounded-xl border border-stone-300 px-3 py-2"
            placeholder="Lý do / Ghi chú"
          />
          <button
            type="submit"
            className="w-full py-2.5 rounded-xl bg-stone-900 hover:bg-stone-800 text-white font-semibold"
          >
            Lưu khoản điều chỉnh
          </button>
        </form>

        <div className="bg-white rounded-2xl border border-stone-200 p-4 space-y-2.5 text-xs">
          <h4 className="font-bold text-stone-900">Chi tiết phát sinh lương trong kỳ</h4>
          {!payroll || payroll.adjustments.length === 0 ? (
            <p className="text-stone-400 py-4 text-center">Chưa có khoản thưởng / tạm ứng / phạt nào</p>
          ) : (
            <div className="space-y-2 max-h-56 overflow-y-auto">
              {payroll.adjustments.map((a) => {
                const staff = state.staff.find((s) => s.id === a.staffId);
                const isDeduct = a.type === "ADVANCE" || a.type === "PENALTY";
                return (
                  <div
                    key={a.id}
                    className="flex items-center justify-between p-2.5 rounded-xl bg-stone-50 border border-stone-100"
                  >
                    <div>
                      <div className="font-semibold text-stone-900">
                        {staff?.shortName || a.staffId} · {a.note}
                      </div>
                      <div className="text-[11px] text-stone-500">{a.workDate}</div>
                    </div>
                    <div className="flex items-center gap-2">
                      <span
                        className={`font-bold ${isDeduct ? "text-red-600" : "text-emerald-700"}`}
                      >
                        {isDeduct ? "-" : "+"}
                        {formatCurrency(a.amount)}
                      </span>
                      <button
                        onClick={() => deleteAdjustment(a.id)}
                        className="text-stone-400 hover:text-red-600"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/* ============================================================================
 * 5. BÁO CÁO + SO SÁNH MODE THƯỜNG VS MODE TẾT + TRA CỨU + AUDIT LOG
 * ============================================================================ */
interface ReportsData {
  summary: {
    totalRevenue: number;
    totalCash: number;
    totalTransfer: number;
    paidCount: number;
    cancelledCount: number;
    avgTicketValue: number;
    upsellRatePct: number;
  };
  staffStats: Array<{
    staffId: string;
    name: string;
    mainTours: number;
    assistTours: number;
    washTours: number;
    personalRevenue: number;
    totalCommission: number;
  }>;
  pairStats: Array<{ pairId: string; pairName: string; tours: number; revenue: number }>;
  dailySeries: Array<{ date: string; mode: "NORMAL" | "TET"; revenue: number; tickets: number }>;
  modeComparison: {
    normal: { days: number; tickets: number; revenue: number; avgPerDay: number; avgTicket: number };
    tet: { days: number; tickets: number; revenue: number; avgPerDay: number; avgTicket: number };
  };
  tickets: Ticket[];
  auditLogs: AuditLog[];
}

export function ReportsTab({ state }: CommonProps) {
  const [startDate, setStartDate] = useState(`${getVnMonthPrefix()}-01`);
  const [endDate, setEndDate] = useState(getVnTodayDate());
  const [search, setSearch] = useState("");
  const [report, setReport] = useState<ReportsData | null>(null);
  const [selectedTicket, setSelectedTicket] = useState<Ticket | null>(null);

  const loadReports = useCallback(async () => {
    const q = new URLSearchParams({ startDate, endDate, search });
    const res = await fetch(`/api/reports?${q.toString()}`);
    if (res.ok) setReport(await res.json());
  }, [startDate, endDate, search]);

  useEffect(() => {
    loadReports();
  }, [loadReports, state.syncVersion]);

  if (!report) {
    return <div className="p-8 text-center text-xs text-stone-500">Đang tổng hợp báo cáo...</div>;
  }

  const maxDailyRev = Math.max(1, ...report.dailySeries.map((d) => d.revenue));
  const maxModeAvg = Math.max(
    1,
    report.modeComparison.normal.avgPerDay,
    report.modeComparison.tet.avgPerDay
  );

  return (
    <div className="space-y-5">
      {/* Filter Bar */}
      <div className="bg-white rounded-2xl border border-stone-200 p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <BarChart3 className="w-4 h-4 text-rose-600" />
          <input
            type="date"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            className="rounded-xl border border-stone-300 px-2.5 py-1.5"
          />
          <span>→</span>
          <input
            type="date"
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
            className="rounded-xl border border-stone-300 px-2.5 py-1.5"
          />
        </div>

        <div className="relative flex-1 min-w-[220px] max-w-sm">
          <Search className="w-4 h-4 text-stone-400 absolute left-3 top-2.5" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Tra cứu nhanh phiếu (ID 001, tên khách, tên thợ)..."
            className="w-full pl-9 pr-3 py-2 rounded-xl border border-stone-300 text-xs"
          />
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="bg-white rounded-2xl border border-stone-200 p-4">
          <div className="text-xs text-stone-500 font-medium">Tổng doanh thu thực thu</div>
          <div className="text-xl font-bold text-stone-900 mt-1">
            {formatCurrency(report.summary.totalRevenue)}
          </div>
          <div className="text-[11px] text-stone-500 mt-1">
            {report.summary.paidCount} bill thu · {report.summary.cancelledCount} hủy/hoàn
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-stone-200 p-4">
          <div className="text-xs text-stone-500 font-medium">Đối soát Tiền mặt vs Chuyển khoản</div>
          <div className="text-sm font-bold text-emerald-700 mt-1">
            TM: {formatCurrency(report.summary.totalCash)}
          </div>
          <div className="text-sm font-bold text-sky-700">
            CK: {formatCurrency(report.summary.totalTransfer)}
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-stone-200 p-4">
          <div className="text-xs text-stone-500 font-medium">Giá trị đơn trung bình</div>
          <div className="text-xl font-bold text-stone-900 mt-1">
            {formatCurrency(report.summary.avgTicketValue)}
          </div>
          <div className="text-[11px] text-stone-500 mt-1">Tính trên các phiếu đã thanh toán</div>
        </div>

        <div className="bg-white rounded-2xl border border-stone-200 p-4">
          <div className="text-xs text-stone-500 font-medium">Tỷ lệ dịch vụ phát sinh</div>
          <div className="text-xl font-bold text-rose-600 mt-1">
            {report.summary.upsellRatePct}%
          </div>
          <div className="text-[11px] text-stone-500 mt-1">
            Khách làm ≥2 dịch vụ hoặc Uốn/Nhuộm/Phục hồi
          </div>
        </div>
      </div>

      {/* Mode Normal vs Mode Tet Comparison Chart */}
      <div className="grid lg:grid-cols-2 gap-4">
        <div className="bg-white rounded-2xl border border-stone-200 p-4 space-y-4">
          <div className="flex items-center justify-between">
            <h4 className="font-bold text-stone-900 text-sm">
              So sánh Mode thường vs Mode Tết (Toàn lịch sử)
            </h4>
            <span className="text-[11px] text-stone-500">Doanh thu TB / ngày</span>
          </div>

          <div className="space-y-3 text-xs">
            <div>
              <div className="flex justify-between mb-1">
                <span className="font-semibold text-stone-700">
                  Mode thường ({report.modeComparison.normal.tickets} lượt / {report.modeComparison.normal.days} ngày)
                </span>
                <span className="font-bold text-stone-900">
                  {formatCurrency(report.modeComparison.normal.avgPerDay)}/ngày · TB bill{" "}
                  {formatCurrency(report.modeComparison.normal.avgTicket)}
                </span>
              </div>
              <div className="w-full h-4 bg-stone-100 rounded-full overflow-hidden">
                <div
                  className="h-full bg-indigo-500 rounded-full transition-all"
                  style={{
                    width: `${Math.max(4, (report.modeComparison.normal.avgPerDay / maxModeAvg) * 100)}%`,
                  }}
                />
              </div>
            </div>

            <div>
              <div className="flex justify-between mb-1">
                <span className="font-semibold text-amber-800">
                  Mode Tết ({report.modeComparison.tet.tickets} lượt / {report.modeComparison.tet.days} ngày)
                </span>
                <span className="font-bold text-amber-900">
                  {formatCurrency(report.modeComparison.tet.avgPerDay)}/ngày · TB bill{" "}
                  {formatCurrency(report.modeComparison.tet.avgTicket)}
                </span>
              </div>
              <div className="w-full h-4 bg-stone-100 rounded-full overflow-hidden">
                <div
                  className="h-full bg-amber-500 rounded-full transition-all"
                  style={{
                    width: `${Math.max(4, (report.modeComparison.tet.avgPerDay / maxModeAvg) * 100)}%`,
                  }}
                />
              </div>
            </div>
          </div>

          {/* Daily bars */}
          <div className="pt-2 border-t border-stone-100">
            <div className="text-[11px] font-semibold text-stone-500 mb-2">
              Doanh thu theo ngày trong khoảng lọc
            </div>
            {report.dailySeries.length === 0 ? (
              <p className="text-xs text-stone-400">Chưa có dữ liệu</p>
            ) : (
              <div className="flex items-end gap-2 h-28 pt-2">
                {report.dailySeries.map((d) => (
                  <div key={d.date} className="flex-1 flex flex-col items-center gap-1 min-w-0">
                    <div className="text-[10px] font-mono text-stone-600 truncate">
                      {Math.round(d.revenue / 1000)}k
                    </div>
                    <div className="w-full flex items-end justify-center h-16">
                      <div
                        className={`w-full max-w-[36px] rounded-t-lg ${
                          d.mode === "TET" ? "bg-amber-500" : "bg-indigo-500"
                        }`}
                        style={{ height: `${Math.max(12, (d.revenue / maxDailyRev) * 100)}%` }}
                        title={`${d.date} (${d.mode}): ${formatCurrency(d.revenue)}`}
                      />
                    </div>
                    <div className="text-[10px] text-stone-500 truncate">
                      {d.date.slice(5)} {d.mode === "TET" ? "🧨" : ""}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Staff & Pair tours */}
        <div className="bg-white rounded-2xl border border-stone-200 p-4 space-y-4">
          <h4 className="font-bold text-stone-900 text-sm flex items-center gap-1.5">
            <Users className="w-4 h-4 text-indigo-600" />
            Số lượt theo từng Thợ &amp; Cặp (Mode Tết)
          </h4>
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="text-stone-500 border-b border-stone-200">
                <tr>
                  <th className="py-1.5 font-semibold">Thợ</th>
                  <th className="py-1.5 text-center font-semibold">Chính</th>
                  <th className="py-1.5 text-center font-semibold">Phụ</th>
                  <th className="py-1.5 text-center font-semibold">Gội</th>
                  <th className="py-1.5 text-right font-semibold">Hoa hồng</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {report.staffStats
                  .filter((s) => s.staffId !== "cashier")
                  .map((s) => (
                    <tr key={s.staffId}>
                      <td className="py-1.5 font-medium text-stone-900">{s.name}</td>
                      <td className="py-1.5 text-center">{s.mainTours}</td>
                      <td className="py-1.5 text-center">{s.assistTours}</td>
                      <td className="py-1.5 text-center">{s.washTours}</td>
                      <td className="py-1.5 text-right font-semibold text-emerald-700">
                        {formatCurrency(s.totalCommission)}
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>

          <div className="pt-2 border-t border-stone-100">
            <div className="text-[11px] font-semibold text-amber-800 mb-1.5">
              Hiệu suất theo Cặp Mode Tết
            </div>
            <div className="grid grid-cols-3 gap-2">
              {report.pairStats.map((p) => (
                <div key={p.pairId} className="p-2.5 rounded-xl bg-amber-50/70 border border-amber-200 text-xs">
                  <div className="font-semibold text-stone-900">{p.pairName}</div>
                  <div className="text-[11px] text-stone-600">{p.tours} lượt</div>
                  <div className="font-bold text-amber-900 mt-0.5">{formatCurrency(p.revenue)}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Complaint lookup & Audit Log */}
      <div className="grid lg:grid-cols-2 gap-4">
        <div className="bg-white rounded-2xl border border-stone-200 p-4 space-y-3">
          <h4 className="font-bold text-stone-900 text-sm">
            Tra cứu phiếu khách hàng ({report.tickets.length} phiếu)
          </h4>
          <div className="space-y-2 max-h-80 overflow-y-auto">
            {report.tickets.map((t) => {
              const tot = computeTicketTotals(t);
              return (
                <button
                  key={t.id}
                  onClick={() => setSelectedTicket(selectedTicket?.id === t.id ? null : t)}
                  className="w-full text-left p-3 rounded-xl border border-stone-200 hover:border-rose-300 bg-stone-50/60 transition text-xs"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-stone-900">
                      ID {t.ticketCode} · {t.customerName} ({t.chairName})
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                        t.status === "PAID"
                          ? "bg-emerald-100 text-emerald-800"
                          : t.status === "CANCELLED"
                            ? "bg-red-100 text-red-700"
                            : "bg-amber-100 text-amber-800"
                      }`}
                    >
                      {t.status === "PAID"
                        ? "Đã thanh toán"
                        : t.status === "CANCELLED"
                          ? "Đã hủy"
                          : t.status === "WAITING_PAYMENT"
                            ? "Chờ TT"
                            : "Đang làm"}
                    </span>
                  </div>
                  <div className="flex justify-between text-[11px] text-stone-500 mt-1">
                    <span>
                      {t.workDate} · {t.contributors.map((c) => `${c.staffNameSnapshot.split(" (")[0]} [${c.roleInTicket}]`).join(", ")}
                    </span>
                    <span className="font-bold text-stone-900">{formatCurrency(tot.finalTotal)}</span>
                  </div>
                  {selectedTicket?.id === t.id && (
                    <div className="mt-2.5 pt-2 border-t border-stone-200 space-y-1 text-[11px] text-stone-700">
                      {t.items.map((it) => (
                        <div key={it.id} className="flex justify-between">
                          <span>
                            • {it.serviceNameSnapshot} (Snapshot HH: {it.commMainPctSnapshot}%/{it.commWashPctSnapshot}%/{it.commAssistPctSnapshot}%)
                          </span>
                          <span>{formatCurrency(it.unitPriceSnapshot + it.tetSurchargeSnapshot)}</span>
                        </div>
                      ))}
                      {t.cancelReason && (
                        <div className="text-red-600 font-semibold flex items-center gap-1 pt-1">
                          <AlertTriangle className="w-3 h-3" />
                          Lý do hủy/hoàn: {t.cancelReason}
                        </div>
                      )}
                    </div>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-stone-200 p-4 space-y-3">
          <h4 className="font-bold text-stone-900 text-sm flex items-center gap-1.5">
            <ClipboardList className="w-4 h-4 text-stone-600" />
            Nhật ký thao tác (Audit Log — Kiểm soát chéo)
          </h4>
          <div className="space-y-2 max-h-80 overflow-y-auto text-xs">
            {report.auditLogs.map((log) => (
              <div
                key={log.id}
                className="p-2.5 rounded-xl bg-stone-50 border border-stone-100 space-y-0.5"
              >
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-bold text-stone-800">
                    {log.actorName}{" "}
                    <span className="font-normal text-stone-500">({log.actorRole})</span>
                  </span>
                  <span className="font-mono text-stone-400">
                    {log.createdAt.slice(0, 10)} {formatTimeShort(log.createdAt)}
                  </span>
                </div>
                <div className="text-stone-700">{log.detail}</div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

export { CheckCircle2 };
