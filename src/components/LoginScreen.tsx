"use client";

import React, { useState } from "react";
import { KeyRound, Scissors, ShieldCheck, Smartphone, Sparkles, UserCheck } from "lucide-react";
import type { StaffMember } from "@/lib/types";

interface LoginScreenProps {
  staff: StaffMember[];
  salonName: string;
  onLogin: (user: StaffMember) => void;
}

export default function LoginScreen({ staff, salonName, onLogin }: LoginScreenProps) {
  const [selected, setSelected] = useState<StaffMember | null>(null);
  const [pin, setPin] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const admins = staff.filter((s) => s.accountRole === "CASHIER" || s.accountRole === "OWNER");
  const workers = staff.filter((s) => s.accountRole === "STAFF");

  async function handlePinSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!selected) return;
    setError("");
    setLoading(true);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ staffId: selected.id, pin }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Mã PIN không đúng");
      } else {
        onLogin(selected);
      }
    } catch {
      setError("Không thể kết nối máy chủ");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-stone-900 via-stone-800 to-rose-950 flex items-center justify-center p-4">
      <div className="w-full max-w-4xl bg-white rounded-3xl shadow-2xl overflow-hidden grid md:grid-cols-5">
        {/* Left brand panel */}
        <div className="md:col-span-2 bg-stone-900 text-white p-7 flex flex-col justify-between">
          <div>
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-rose-500/20 text-rose-300 text-xs font-semibold mb-4">
              <Sparkles className="w-3.5 h-3.5" />
              Quản lý nội bộ Salon
            </div>
            <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2.5">
              <Scissors className="w-6 h-6 text-rose-400" />
              {salonName}
            </h1>
            <p className="text-stone-400 text-sm mt-3 leading-relaxed">
              Điều phối 3 luồng xoay tua độc lập, chế độ Mode Tết ghép cặp, đồng bộ tức thì giữa Quầy Thu ngân &amp; Điện thoại của Thợ.
            </p>
          </div>

          <div className="mt-8 space-y-2.5 text-xs text-stone-400 border-t border-stone-800 pt-5">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-amber-400 shrink-0" />
              <span>2 tài khoản Quản trị: Thu ngân &amp; Chủ tiệm (Dự bị)</span>
            </div>
            <div className="flex items-center gap-2">
              <Smartphone className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>Nhân sự dùng giao diện Mobile theo Nhãn kỹ năng</span>
            </div>
            <div className="flex items-center gap-2">
              <UserCheck className="w-4 h-4 text-sky-400 shrink-0" />
              <span>PIN mặc định hiển thị sẵn để test nhanh nội bộ</span>
            </div>
          </div>
        </div>

        {/* Right account picker */}
        <div className="md:col-span-3 p-6 sm:p-8">
          {!selected ? (
            <div className="space-y-6">
              <div>
                <h2 className="text-lg font-bold text-stone-900">Chọn tài khoản đăng nhập</h2>
                <p className="text-xs text-stone-500 mt-0.5">
                  Chọn đúng vai trò của bạn để mở màn hình Quầy hoặc Điện thoại Thợ
                </p>
              </div>

              <div>
                <div className="text-xs font-semibold uppercase tracking-wider text-amber-700 mb-2.5 flex items-center gap-1.5">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  Cấp Quản trị (Quầy &amp; Báo cáo)
                </div>
                <div className="grid sm:grid-cols-2 gap-2.5">
                  {admins.map((u) => (
                    <button
                      key={u.id}
                      onClick={() => {
                        setSelected(u);
                        setPin(u.pin);
                        setError("");
                      }}
                      className="text-left p-3.5 rounded-2xl border border-amber-200 bg-amber-50/60 hover:bg-amber-100/70 hover:border-amber-400 transition group"
                    >
                      <div className="font-semibold text-stone-900 text-sm flex items-center justify-between">
                        <span>{u.name}</span>
                        <span className="text-[11px] font-mono text-amber-700 bg-amber-100 px-2 py-0.5 rounded-md">
                          PIN {u.pin}
                        </span>
                      </div>
                      <div className="flex flex-wrap gap-1 mt-1.5">
                        {u.skillTags.map((tag) => (
                          <span
                            key={tag}
                            className={`text-[11px] px-2 py-0.5 rounded-full font-medium ${
                              tag === "Dự bị"
                                ? "bg-rose-100 text-rose-700"
                                : "bg-stone-800 text-white"
                            }`}
                          >
                            {tag}
                          </span>
                        ))}
                      </div>
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="text-xs font-semibold uppercase tracking-wider text-stone-500 mb-2.5 flex items-center gap-1.5">
                  <Smartphone className="w-3.5 h-3.5" />
                  Cấp Nhân sự (Giao diện Điện thoại)
                </div>
                <div className="grid sm:grid-cols-2 gap-2.5">
                  {workers.map((u) => (
                    <button
                      key={u.id}
                      onClick={() => {
                        setSelected(u);
                        setPin(u.pin);
                        setError("");
                      }}
                      className="text-left p-3 rounded-2xl border border-stone-200 bg-stone-50/80 hover:bg-rose-50 hover:border-rose-300 transition"
                    >
                      <div className="font-semibold text-stone-900 text-sm flex items-center justify-between">
                        <span className="truncate">{u.name}</span>
                        <span className="text-[11px] font-mono text-stone-500 bg-stone-200/70 px-1.5 py-0.5 rounded">
                          {u.pin}
                        </span>
                      </div>
                      <div className="flex flex-wrap gap-1 mt-1.5">
                        {u.skillTags.map((tag) => (
                          <span
                            key={tag}
                            className={`text-[11px] px-2 py-0.5 rounded-full font-medium ${
                              tag === "Thợ chính"
                                ? "bg-indigo-100 text-indigo-700"
                                : tag === "Thợ gội"
                                  ? "bg-teal-100 text-teal-700"
                                  : "bg-stone-200 text-stone-700"
                            }`}
                          >
                            {tag}
                          </span>
                        ))}
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            <form onSubmit={handlePinSubmit} className="space-y-5 py-4">
              <button
                type="button"
                onClick={() => setSelected(null)}
                className="text-xs font-medium text-stone-500 hover:text-stone-900"
              >
                ← Chọn tài khoản khác
              </button>

              <div>
                <h2 className="text-xl font-bold text-stone-900">{selected.name}</h2>
                <div className="flex flex-wrap gap-1.5 mt-2">
                  {selected.skillTags.map((t) => (
                    <span
                      key={t}
                      className="text-xs px-2.5 py-0.5 rounded-full bg-stone-100 text-stone-700 font-medium"
                    >
                      {t}
                    </span>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-stone-600 mb-1.5">
                  Nhập mã PIN (đã điền sẵn mã mặc định {selected.pin})
                </label>
                <div className="relative">
                  <KeyRound className="w-4 h-4 text-stone-400 absolute left-3.5 top-3" />
                  <input
                    type="password"
                    value={pin}
                    onChange={(e) => setPin(e.target.value)}
                    className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-stone-300 focus:outline-none focus:ring-2 focus:ring-rose-500 text-base tracking-widest font-mono"
                    placeholder="••••"
                    autoFocus
                  />
                </div>
                {error && <p className="text-xs text-red-600 mt-1.5 font-medium">{error}</p>}
              </div>

              <div className="flex gap-2.5">
                <button
                  type="submit"
                  disabled={loading}
                  className="flex-1 py-3 rounded-xl bg-stone-900 hover:bg-stone-800 text-white font-semibold text-sm transition disabled:opacity-50"
                >
                  {loading ? "Đang vào hệ thống..." : "Đăng nhập ngay"}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
