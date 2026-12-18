"use client";

import React from "react";
import { Printer, X } from "lucide-react";
import { computeTicketTotals } from "@/lib/math";
import { formatCurrency, formatTimeShort } from "@/lib/time";
import type { BankInfo, Ticket } from "@/lib/types";

interface ReceiptModalProps {
  ticket: Ticket;
  salonName: string;
  bankInfo: BankInfo;
  onClose: () => void;
}

export default function ReceiptModal({
  ticket,
  salonName,
  bankInfo,
  onClose,
}: ReceiptModalProps) {
  const totals = computeTicketTotals(ticket);

  return (
    <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-xl max-w-sm w-full overflow-hidden">
        <div className="flex items-center justify-between px-4 py-3 border-b border-stone-200 bg-stone-50">
          <span className="font-semibold text-sm text-stone-800">
            Biên nhận hóa đơn (Khổ K80)
          </span>
          <button
            onClick={onClose}
            className="p-1 rounded-lg hover:bg-stone-200 text-stone-600"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div id="print-receipt-area" className="p-5 font-mono text-xs text-stone-900 space-y-3">
          <div className="text-center border-b border-dashed border-stone-400 pb-2.5">
            <div className="text-sm font-bold uppercase tracking-wide">{salonName}</div>
            <div className="text-[11px] text-stone-600 mt-0.5">PHIẾU THANH TOÁN DỊCH VỤ</div>
            <div className="text-[11px] text-stone-600">
              Ngày {ticket.workDate} · Giờ {formatTimeShort(ticket.paidAt || ticket.createdAt)}
            </div>
          </div>

          <div className="space-y-1 text-[11px]">
            <div className="flex justify-between">
              <span>Mã phiếu:</span>
              <span className="font-bold">
                ID {ticket.ticketCode} {ticket.paymentGroupId ? `(${ticket.paymentGroupId})` : ""}
              </span>
            </div>
            <div className="flex justify-between">
              <span>Khách hàng:</span>
              <span className="font-bold">
                {ticket.customerName} ({ticket.chairName})
              </span>
            </div>
            <div className="flex justify-between">
              <span>Chế độ:</span>
              <span>{ticket.modeAtCreation === "TET" ? "Mode Tết (Cặp)" : "Mode thường"}</span>
            </div>
            <div className="flex justify-between gap-2">
              <span>Phụ trách:</span>
              <span className="text-right">
                {ticket.contributors
                  .map((c) => `${c.staffNameSnapshot.split(" (")[0]} [${c.roleInTicket}]`)
                  .join(", ")}
              </span>
            </div>
          </div>

          <div className="border-t border-b border-dashed border-stone-400 py-2 space-y-1.5">
            {ticket.items.map((item) => (
              <div key={item.id} className="flex justify-between gap-2">
                <div className="flex-1">
                  <div>
                    {item.serviceNameSnapshot} x{item.quantity}
                  </div>
                  {item.tetSurchargeSnapshot > 0 && (
                    <div className="text-[10px] text-stone-500">
                      (+ Phụ thu lễ/Tết {formatCurrency(item.tetSurchargeSnapshot)})
                    </div>
                  )}
                </div>
                <div className="font-semibold">
                  {formatCurrency(
                    (item.unitPriceSnapshot + item.tetSurchargeSnapshot) * item.quantity
                  )}
                </div>
              </div>
            ))}
          </div>

          <div className="space-y-1 text-[11px]">
            <div className="flex justify-between">
              <span>Tạm tính:</span>
              <span>{formatCurrency(totals.itemsSubtotal)}</span>
            </div>
            {ticket.extraSurcharge > 0 && (
              <div className="flex justify-between">
                <span>Phụ thu thêm:</span>
                <span>+{formatCurrency(ticket.extraSurcharge)}</span>
              </div>
            )}
            {ticket.discountAmount > 0 && (
              <div className="flex justify-between">
                <span>Giảm giá {ticket.discountNote ? `(${ticket.discountNote})` : ""}:</span>
                <span>-{formatCurrency(ticket.discountAmount)}</span>
              </div>
            )}
            <div className="flex justify-between text-sm font-bold pt-1 border-t border-stone-300">
              <span>TỔNG CỘNG:</span>
              <span>{formatCurrency(totals.finalTotal)}</span>
            </div>
            {ticket.status === "PAID" && (
              <div className="flex justify-between text-[11px] text-stone-600 pt-1">
                <span>Thanh toán:</span>
                <span>
                  {ticket.paymentMethod === "CASH"
                    ? "Tiền mặt"
                    : ticket.paymentMethod === "TRANSFER"
                      ? "Chuyển khoản"
                      : `TM ${formatCurrency(ticket.cashAmount)} + CK ${formatCurrency(ticket.transferAmount)}`}
                </span>
              </div>
            )}
          </div>

          <div className="border-t border-dashed border-stone-400 pt-2 text-center text-[10px] text-stone-600 space-y-0.5">
            <div>
              CK: {bankInfo.bankName} · {bankInfo.accountNo}
            </div>
            <div>Chủ TK: {bankInfo.accountName}</div>
            <div className="pt-1 font-semibold text-stone-800">
              Cảm ơn Quý khách &amp; Hẹn gặp lại!
            </div>
          </div>
        </div>

        <div className="p-3 bg-stone-50 border-t border-stone-200 flex gap-2">
          <button
            onClick={() => window.print()}
            className="flex-1 py-2.5 rounded-xl bg-stone-900 text-white text-xs font-semibold flex items-center justify-center gap-1.5 hover:bg-stone-800"
          >
            <Printer className="w-4 h-4" />
            In hóa đơn (Máy in quầy)
          </button>
          <button
            onClick={onClose}
            className="px-4 py-2.5 rounded-xl border border-stone-300 text-xs font-semibold text-stone-700 hover:bg-stone-100"
          >
            Đóng
          </button>
        </div>
      </div>
    </div>
  );
}
