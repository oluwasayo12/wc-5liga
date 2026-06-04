// Nigerian phone validation: 11 digits, starts with 0, second digit 7/8/9, third 0/1.
export function isValidNigerianPhone(p: string): boolean {
  return /^0[789][01]\d{8}$/.test(p);
}

export function formatPhoneDisplay(p: string): string {
  const digits = p.replace(/\D/g, "").slice(0, 11);
  if (digits.length <= 4) return digits;
  if (digits.length <= 7) return `${digits.slice(0, 4)} ${digits.slice(4)}`;
  return `${digits.slice(0, 4)} ${digits.slice(4, 7)} ${digits.slice(7)}`;
}

export function maskPhone(p?: string | null): string {
  if (!p) return "";
  return p.replace(/(\d{4})\d+(\d{4})/, "$1***$2");
}

export function formatNGN(n: number): string {
  return new Intl.NumberFormat("en-NG", {
    style: "currency",
    currency: "NGN",
    maximumFractionDigits: 0,
  }).format(n);
}

export function formatDeadline(d: string | Date): string {
  const date = typeof d === "string" ? new Date(d) : d;
  return date.toLocaleString("en-GB", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}

export function timeUntil(target: string | Date): string {
  const t = typeof target === "string" ? new Date(target) : target;
  const ms = t.getTime() - Date.now();
  if (ms <= 0) return "Closed";
  const totalMin = Math.floor(ms / 60_000);
  const days = Math.floor(totalMin / (60 * 24));
  const hrs = Math.floor((totalMin % (60 * 24)) / 60);
  const min = totalMin % 60;
  if (days > 0) return `${days}d ${hrs}h ${min}m`;
  return `${hrs}h ${min}m`;
}
