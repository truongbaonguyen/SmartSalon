"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import type { SalonState, StaffMember } from "@/lib/types";
import CashierDashboard from "./CashierDashboard";
import LoginScreen from "./LoginScreen";
import StaffMobileView from "./StaffMobileView";

const SESSION_KEY = "smartsalon_staff_id";

export default function SmartSalonApp() {
  const [state, setState] = useState<SalonState | null>(null);
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);
  const [ownerViewMode, setOwnerViewMode] = useState<"ADMIN" | "STAFF">("ADMIN");
  const [loadError, setLoadError] = useState("");
  const syncVersionRef = useRef<number>(0);
  const bcRef = useRef<BroadcastChannel | null>(null);

  const fetchFullState = useCallback(async () => {
    try {
      const res = await fetch("/api/state", { cache: "no-store" });
      if (!res.ok) throw new Error("Lỗi tải dữ liệu hệ thống");
      const data: SalonState = await res.json();
      syncVersionRef.current = data.syncVersion;
      setState(data);
      setLoadError("");
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : "Không kết nối được server");
    }
  }, []);

  useEffect(() => {
    const savedId =
      typeof window !== "undefined" ? sessionStorage.getItem(SESSION_KEY) : null;
    if (savedId) setCurrentUserId(savedId);
    fetchFullState();
  }, [fetchFullState]);

  // Real-time sync across Cashier counter & Staff phones (2s lightweight version check + BroadcastChannel)
  useEffect(() => {
    if (typeof BroadcastChannel !== "undefined") {
      bcRef.current = new BroadcastChannel("smartsalon_sync");
      bcRef.current.onmessage = () => {
        fetchFullState();
      };
    }

    const timer = setInterval(async () => {
      try {
        const res = await fetch("/api/state?checkVersion=1", { cache: "no-store" });
        if (!res.ok) return;
        const { syncVersion } = await res.json();
        if (typeof syncVersion === "number" && syncVersion !== syncVersionRef.current) {
          await fetchFullState();
        }
      } catch {
        // silent retry next interval
      }
    }, 2000);

    return () => {
      clearInterval(timer);
      bcRef.current?.close();
    };
  }, [fetchFullState]);

  const handleStateUpdated = useCallback((next: SalonState) => {
    syncVersionRef.current = next.syncVersion;
    setState(next);
    bcRef.current?.postMessage({ syncVersion: next.syncVersion });
  }, []);

  const handleLogin = (user: StaffMember) => {
    setCurrentUserId(user.id);
    setOwnerViewMode("ADMIN");
    sessionStorage.setItem(SESSION_KEY, user.id);
  };

  const handleLogout = () => {
    setCurrentUserId(null);
    sessionStorage.removeItem(SESSION_KEY);
  };

  if (loadError && !state) {
    return (
      <div className="min-h-screen flex items-center justify-center p-6 text-center">
        <div className="bg-white rounded-2xl border border-red-200 p-6 max-w-sm space-y-3">
          <div className="font-bold text-red-700">Không khởi động được SmartSalon</div>
          <p className="text-xs text-stone-600">{loadError}</p>
          <button
            onClick={fetchFullState}
            className="px-4 py-2 rounded-xl bg-stone-900 text-white text-xs font-semibold"
          >
            Thử lại
          </button>
        </div>
      </div>
    );
  }

  if (!state) {
    return (
      <div className="min-h-screen bg-stone-900 text-white flex items-center justify-center text-sm font-medium">
        Đang đồng bộ dữ liệu SmartSalon...
      </div>
    );
  }

  const currentUser = currentUserId
    ? state.staff.find((s) => s.id === currentUserId) || null
    : null;

  if (!currentUser) {
    return (
      <LoginScreen
        staff={state.staff}
        salonName={state.salonName}
        onLogin={handleLogin}
      />
    );
  }

  const isStaffView =
    currentUser.accountRole === "STAFF" ||
    (currentUser.accountRole === "OWNER" && ownerViewMode === "STAFF");

  if (isStaffView) {
    return (
      <StaffMobileView
        state={state}
        currentUser={currentUser}
        onStateUpdated={handleStateUpdated}
        onLogout={handleLogout}
        onSwitchBackToAdmin={
          currentUser.accountRole === "OWNER"
            ? () => setOwnerViewMode("ADMIN")
            : undefined
        }
      />
    );
  }

  return (
    <CashierDashboard
      state={state}
      currentUser={currentUser}
      onStateUpdated={handleStateUpdated}
      onLogout={handleLogout}
      onSwitchToStaffMode={
        currentUser.accountRole === "OWNER"
          ? () => setOwnerViewMode("STAFF")
          : undefined
      }
    />
  );
}
