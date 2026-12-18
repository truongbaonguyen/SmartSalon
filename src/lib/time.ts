const VN_OFFSET_MS = 7 * 60 * 60 * 1000;

export function getVnNow(): Date {
  return new Date(Date.now() + VN_OFFSET_MS);
}

export function getVnTodayDate(): string {
  return getVnNow().toISOString().slice(0, 10);
}

export function getVnMonthPrefix(): string {
  return getVnTodayDate().slice(0, 7);
}

export function nowIso(): string {
  return new Date().toISOString();
}

export function formatCurrency(amount: number): string {
  return new Intl.NumberFormat("vi-VN").format(Math.round(amount)) + "đ";
}

export function formatTimeShort(iso: string | null | undefined): string {
  if (!iso) return "--:--";
  const d = new Date(new Date(iso).getTime() + VN_OFFSET_MS);
  return d.toISOString().slice(11, 16);
}
