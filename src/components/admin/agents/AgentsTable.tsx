import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { adminFetch } from "@/lib/admin-api";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Search } from "lucide-react";
import { type AgentRow, formatNGN, statusBadgeClass } from "@/lib/admin-agents-types";

interface Props {
  onSelect: (agentId: string) => void;
}

const AgentsTable = ({ onSelect }: Props) => {
  const [filter, setFilter] = useState<"all" | "pending" | "active" | "suspended">("all");
  const [search, setSearch] = useState("");

  const { data: agents = [], isLoading } = useQuery({
    queryKey: ["admin-agents-list"],
    queryFn: async () => (await adminFetch("list-agents")) as AgentRow[],
  });

  const counts = useMemo(() => ({
    all: agents.length,
    pending: agents.filter((a) => a.status === "pending").length,
    active: agents.filter((a) => a.status === "active").length,
    suspended: agents.filter((a) => a.status === "suspended").length,
  }), [agents]);

  const filtered = agents.filter((a) => {
    if (filter !== "all" && a.status !== filter) return false;
    if (!search) return true;
    const q = search.toLowerCase();
    return (
      a.business_name.toLowerCase().includes(q) ||
      a.contact_name.toLowerCase().includes(q) ||
      a.phone.includes(q) ||
      (a.email || "").toLowerCase().includes(q) ||
      (a.agent_code || "").toLowerCase().includes(q) ||
      (a.state || "").toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-3">
      <Tabs value={filter} onValueChange={(v) => setFilter(v as typeof filter)}>
        <TabsList className="w-full overflow-x-auto justify-start">
          <TabsTrigger value="all">All ({counts.all})</TabsTrigger>
          <TabsTrigger value="pending">Pending ({counts.pending})</TabsTrigger>
          <TabsTrigger value="active">Active ({counts.active})</TabsTrigger>
          <TabsTrigger value="suspended">Suspended ({counts.suspended})</TabsTrigger>
        </TabsList>
      </Tabs>

      <div className="relative">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
        <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search agents…" className="pl-9" />
      </div>

      {isLoading ? (
        <p className="text-sm text-muted-foreground py-6">Loading agents…</p>
      ) : filtered.length === 0 ? (
        <Card><CardContent className="py-10 text-center text-muted-foreground">No agents in this view</CardContent></Card>
      ) : (
        <Card>
          <CardContent className="p-0 overflow-x-auto">
            <table className="w-full text-sm min-w-[900px]">
              <thead>
                <tr className="border-b text-left text-xs text-muted-foreground uppercase">
                  <th className="px-3 py-2 font-medium">Code</th>
                  <th className="px-3 py-2 font-medium">Business</th>
                  <th className="px-3 py-2 font-medium">Contact</th>
                  <th className="px-3 py-2 font-medium">State</th>
                  <th className="px-3 py-2 font-medium text-center">Status</th>
                  <th className="px-3 py-2 font-medium text-right">Devices</th>
                  <th className="px-3 py-2 font-medium text-right">Wallet</th>
                  <th className="px-3 py-2 font-medium text-right">Entries</th>
                  <th className="px-3 py-2 font-medium">Joined</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {filtered.map((a) => (
                  <tr key={a.id} className="hover:bg-muted/40 cursor-pointer" onClick={() => onSelect(a.id)}>
                    <td className="px-3 py-2.5 font-mono text-xs">{a.agent_code || "—"}</td>
                    <td className="px-3 py-2.5">{a.business_name}</td>
                    <td className="px-3 py-2.5">
                      <div className="text-sm">{a.contact_name}</div>
                      <div className="text-[11px] text-muted-foreground">{a.phone}</div>
                    </td>
                    <td className="px-3 py-2.5 text-xs">{a.state || "—"}</td>
                    <td className="px-3 py-2.5 text-center">
                      <Badge variant="outline" className={`capitalize text-[10px] ${statusBadgeClass(a.status)}`}>{a.status}</Badge>
                    </td>
                    <td className="px-3 py-2.5 text-right">{a.active_devices ?? 0}</td>
                    <td className="px-3 py-2.5 text-right font-medium">{formatNGN(a.wallet_balance)}</td>
                    <td className="px-3 py-2.5 text-right">{a.total_entries ?? 0}</td>
                    <td className="px-3 py-2.5 text-xs text-muted-foreground">{new Date(a.created_at).toLocaleDateString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </CardContent>
        </Card>
      )}
    </div>
  );
};

export default AgentsTable;
