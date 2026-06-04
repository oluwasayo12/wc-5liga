// Shared types for the Agent Network admin section
export type AgentRow = {
  id: string;
  agent_code: string | null;
  business_name: string;
  contact_name: string;
  email: string | null;
  phone: string;
  state: string | null;
  lga: string | null;
  address: string | null;
  status: "pending" | "active" | "suspended";
  wallet_balance: number;
  created_at: string;
  active_devices?: number;
  total_entries?: number;
};

export type AgentDevice = {
  id: string;
  agent_id: string;
  device_id: string;
  device_name: string | null;
  status: "active" | "suspended" | "inactive";
  licence_start: string | null;
  licence_end: string | null;
  licence_fee: number;
  last_seen_at: string | null;
  created_at: string;
  fingerprint_hash?: string | null;
  pin_hash?: string | null;
};

export type AgentTransaction = {
  id: string;
  agent_id: string;
  amount: number;
  balance_after: number;
  type: string;
  description: string | null;
  reference: string | null;
  created_at: string;
};

export type AgentEntry = {
  id: string;
  ticket_number: string | null;
  customer_phone: string | null;
  total_points: number | null;
  rank: number | null;
  created_at: string;
  league?: string;
  gw_number?: number;
  gw_status?: string;
  device_id?: string | null;
};

export type DeviceWithAgent = AgentDevice & {
  business_name?: string;
  contact_name?: string;
  phone?: string;
  state?: string | null;
  agent_code?: string | null;
  effective_status: "active" | "suspended" | "expired";
};

export type AgentPricing = {
  id: string;
  device_licence_annual: number;
  entry_cost: number;
  min_wallet_topup: number;
  updated_at: string;
};

export type AgentPerformanceRow = {
  agent_id: string;
  agent_code: string | null;
  business_name: string;
  state: string | null;
  status: string;
  entries: number;
  revenue: number;
  active_devices: number;
  avg_per_device: number;
  top_score: number;
};

export const formatNGN = (n: number | null | undefined): string =>
  `₦${Number(n || 0).toLocaleString("en-NG", { maximumFractionDigits: 0 })}`;

export const statusBadgeClass = (s: string): string => {
  if (s === "active") return "bg-emerald-500/10 text-emerald-700 border-emerald-200 dark:text-emerald-400";
  if (s === "pending") return "bg-amber-500/10 text-amber-700 border-amber-200 dark:text-amber-400";
  if (s === "suspended") return "bg-destructive/10 text-destructive border-destructive/30";
  if (s === "expired") return "bg-orange-500/10 text-orange-700 border-orange-200 dark:text-orange-400";
  return "bg-muted text-muted-foreground";
};

export const csvEscape = (v: unknown): string => {
  const s = v == null ? "" : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export const downloadCsv = (filename: string, rows: string[][]) => {
  const csv = rows.map((r) => r.map(csvEscape).join(",")).join("\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = filename; document.body.appendChild(a); a.click();
  document.body.removeChild(a); URL.revokeObjectURL(url);
};
