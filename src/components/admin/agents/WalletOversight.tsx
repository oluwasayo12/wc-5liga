import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { adminFetch } from "@/lib/admin-api";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Search, AlertTriangle, Wallet as WalletIcon } from "lucide-react";
import { type AgentRow, formatNGN, statusBadgeClass } from "@/lib/admin-agents-types";

const LOW_THRESHOLD = 5000;

const WalletOversight = ({ onSelectAgent }: { onSelectAgent: (id: string) => void }) => {
  const [search, setSearch] = useState("");

  const { data: agents = [], isLoading } = useQuery({
    queryKey: ["admin-wallet-oversight"],
    queryFn: async () => (await adminFetch("agent-wallet-oversight")) as AgentRow[],
  });

  const stats = useMemo(() => {
    const total = agents.reduce((s, a) => s + (Number(a.wallet_balance) || 0), 0);
    const low = agents.filter((a) => Number(a.wallet_balance) > 0 && Number(a.wallet_balance) < LOW_THRESHOLD).length;
    const zero = agents.filter((a) => Number(a.wallet_balance) <= 0 && a.status === "active").length;
    return { total, low, zero };
  }, [agents]);

  const filtered = agents.filter((a) => {
    if (!search) return true;
    const q = search.toLowerCase();
    return a.business_name.toLowerCase().includes(q) || (a.agent_code || "").toLowerCase().includes(q) || a.phone.includes(q);
  });

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <Card>
          <CardHeader className="pb-1 pt-3"><CardTitle className="text-xs uppercase text-muted-foreground flex items-center gap-1.5"><WalletIcon className="h-3.5 w-3.5" /> Total float</CardTitle></CardHeader>
          <CardContent><p className="text-2xl font-bold">{formatNGN(stats.total)}</p></CardContent>
        </Card>
        <Card className="border-amber-200 bg-amber-50/40 dark:bg-amber-950/10">
          <CardHeader className="pb-1 pt-3"><CardTitle className="text-xs uppercase text-amber-700 dark:text-amber-400 flex items-center gap-1.5"><AlertTriangle className="h-3.5 w-3.5" /> Low balance</CardTitle></CardHeader>
          <CardContent><p className="text-2xl font-bold text-amber-700 dark:text-amber-400">{stats.low}</p><p className="text-[11px] text-muted-foreground">&lt; {formatNGN(LOW_THRESHOLD)}</p></CardContent>
        </Card>
        <Card className="border-destructive/30 bg-destructive/5">
          <CardHeader className="pb-1 pt-3"><CardTitle className="text-xs uppercase text-destructive flex items-center gap-1.5"><AlertTriangle className="h-3.5 w-3.5" /> Zero — terminals locked</CardTitle></CardHeader>
          <CardContent><p className="text-2xl font-bold text-destructive">{stats.zero}</p></CardContent>
        </Card>
      </div>

      <div className="relative">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
        <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search agents…" className="pl-9" />
      </div>

      {isLoading ? (
        <p className="text-sm text-muted-foreground py-6">Loading…</p>
      ) : (
        <Card>
          <CardContent className="p-0 overflow-x-auto">
            <table className="w-full text-sm min-w-[700px]">
              <thead>
                <tr className="border-b text-left text-xs text-muted-foreground uppercase">
                  <th className="px-3 py-2 font-medium">Agent</th>
                  <th className="px-3 py-2 font-medium">Phone</th>
                  <th className="px-3 py-2 font-medium">State</th>
                  <th className="px-3 py-2 font-medium text-center">Status</th>
                  <th className="px-3 py-2 font-medium text-right">Wallet</th>
                  <th className="px-3 py-2 font-medium text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {filtered.map((a) => {
                  const bal = Number(a.wallet_balance) || 0;
                  const isZero = bal <= 0 && a.status === "active";
                  const isLow = bal > 0 && bal < LOW_THRESHOLD;
                  const rowClass = isZero ? "bg-destructive/5" : isLow ? "bg-amber-50/40 dark:bg-amber-950/10" : "";
                  return (
                    <tr key={a.id} className={`hover:bg-muted/40 ${rowClass}`}>
                      <td className="px-3 py-2.5">
                        <div>{a.business_name}</div>
                        <div className="text-[11px] text-muted-foreground font-mono">{a.agent_code || "—"}</div>
                      </td>
                      <td className="px-3 py-2.5 text-xs">{a.phone}</td>
                      <td className="px-3 py-2.5 text-xs">{a.state || "—"}</td>
                      <td className="px-3 py-2.5 text-center"><Badge variant="outline" className={`capitalize text-[10px] ${statusBadgeClass(a.status)}`}>{a.status}</Badge></td>
                      <td className={`px-3 py-2.5 text-right font-semibold ${isZero ? "text-destructive" : isLow ? "text-amber-700 dark:text-amber-400" : ""}`}>
                        {formatNGN(bal)}
                      </td>
                      <td className="px-3 py-2.5 text-right">
                        <Button size="sm" variant="outline" onClick={() => onSelectAgent(a.id)}>Credit wallet</Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </CardContent>
        </Card>
      )}
    </div>
  );
};

export default WalletOversight;
