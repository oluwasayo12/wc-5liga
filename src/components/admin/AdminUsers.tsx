import { useState, useMemo } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { adminFetch } from "@/lib/admin-api";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { toast } from "sonner";
import { Search, Ban, CheckCircle2, Wallet, Users, TrendingUp, ArrowUpDown, ArrowUp, ArrowDown } from "lucide-react";

type SortKey = "wallet_balance" | "entry_count" | "created_at" | null;
type SortDir = "asc" | "desc";

const AdminUsers = () => {
  const [search, setSearch] = useState("");
  const [selectedUser, setSelectedUser] = useState<any>(null);
  const [sortKey, setSortKey] = useState<SortKey>(null);
  const [sortDir, setSortDir] = useState<SortDir>("desc");
  const queryClient = useQueryClient();

  const { data: users = [], isLoading } = useQuery({
    queryKey: ["admin-users", search],
    queryFn: async () => {
      const params = new URLSearchParams({ action: "list-users" });
      if (search) params.set("search", search);
      const res = await supabase.functions.invoke(`admin?${params}`, {});
      return res.data || [];
    },
  });

  const walletStats = useMemo(() => {
    if (!users.length) return { total: 0, avg: 0, funded: 0, zero: 0 };
    const balances = users.map((u: any) => Number(u.wallet_balance) || 0);
    const total = balances.reduce((s: number, b: number) => s + b, 0);
    const funded = balances.filter((b: number) => b > 0).length;
    return { total, avg: Math.round(total / users.length), funded, zero: users.length - funded };
  }, [users]);

  const { data: userEntries = [] } = useQuery({
    queryKey: ["admin-user-entries", selectedUser?.id],
    queryFn: async () => {
      if (!selectedUser) return [];
      const res = await supabase.functions.invoke(`admin?action=user-entries&user_id=${selectedUser.id}`, {});
      return res.data || [];
    },
    enabled: !!selectedUser,
  });

  const suspendMut = useMutation({
    mutationFn: ({ user_id, is_suspended }: { user_id: string; is_suspended: boolean }) =>
      adminFetch("suspend-user", { user_id, is_suspended }),
    onSuccess: () => {
      toast.success("User status updated");
      queryClient.invalidateQueries({ queryKey: ["admin-users"] });
    },
  });

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortDir((d) => (d === "desc" ? "asc" : "desc"));
    } else {
      setSortKey(key);
      setSortDir("desc");
    }
  };

  const SortIcon = ({ col }: { col: SortKey }) => {
    if (sortKey !== col) return <ArrowUpDown className="h-3 w-3 ml-1 opacity-40" />;
    return sortDir === "desc" ? <ArrowDown className="h-3 w-3 ml-1" /> : <ArrowUp className="h-3 w-3 ml-1" />;
  };

  const sortedUsers = useMemo(() => {
    if (!sortKey) return users;
    return [...users].sort((a: any, b: any) => {
      let aVal: number, bVal: number;
      if (sortKey === "created_at") {
        aVal = new Date(a.created_at).getTime();
        bVal = new Date(b.created_at).getTime();
      } else {
        aVal = Number(a[sortKey]) || 0;
        bVal = Number(b[sortKey]) || 0;
      }
      return sortDir === "desc" ? bVal - aVal : aVal - bVal;
    });
  }, [users, sortKey, sortDir]);

  return (
    <div>
      <h1 className="text-xl font-bold mb-4">Users</h1>

      {/* Wallet breakdown cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-5">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-1 pt-3 px-4">
            <CardTitle className="text-xs font-medium text-muted-foreground">Total Balance</CardTitle>
            <Wallet className="h-3.5 w-3.5 text-muted-foreground" />
          </CardHeader>
          <CardContent className="px-4 pb-3">
            <p className="text-lg font-bold">₦{walletStats.total.toLocaleString()}</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-1 pt-3 px-4">
            <CardTitle className="text-xs font-medium text-muted-foreground">Avg Balance</CardTitle>
            <TrendingUp className="h-3.5 w-3.5 text-muted-foreground" />
          </CardHeader>
          <CardContent className="px-4 pb-3">
            <p className="text-lg font-bold">₦{walletStats.avg.toLocaleString()}</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-1 pt-3 px-4">
            <CardTitle className="text-xs font-medium text-muted-foreground">Funded Wallets</CardTitle>
            <Users className="h-3.5 w-3.5 text-muted-foreground" />
          </CardHeader>
          <CardContent className="px-4 pb-3">
            <p className="text-lg font-bold">{walletStats.funded}</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-1 pt-3 px-4">
            <CardTitle className="text-xs font-medium text-muted-foreground">Zero Balance</CardTitle>
            <Users className="h-3.5 w-3.5 text-muted-foreground" />
          </CardHeader>
          <CardContent className="px-4 pb-3">
            <p className="text-lg font-bold">{walletStats.zero}</p>
          </CardContent>
        </Card>
      </div>

      <div className="flex gap-2 mb-4">
        <div className="relative flex-1 max-w-sm">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input placeholder="Search by name, phone, or email..." value={search} onChange={(e) => setSearch(e.target.value)} className="pl-9" />
        </div>
      </div>

      <div className="border rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b bg-muted/50">
                <th className="text-left px-3 py-2 font-medium">Display Name</th>
                <th className="text-left px-3 py-2 font-medium">Phone</th>
                <th className="text-left px-3 py-2 font-medium">Email</th>
                <th className="text-right px-3 py-2 font-medium cursor-pointer select-none" onClick={() => toggleSort("entry_count")}>
                  <span className="inline-flex items-center">Entries<SortIcon col="entry_count" /></span>
                </th>
                <th className="text-right px-3 py-2 font-medium cursor-pointer select-none" onClick={() => toggleSort("wallet_balance")}>
                  <span className="inline-flex items-center">Wallet<SortIcon col="wallet_balance" /></span>
                </th>
                <th className="text-left px-3 py-2 font-medium cursor-pointer select-none" onClick={() => toggleSort("created_at")}>
                  <span className="inline-flex items-center">Joined<SortIcon col="created_at" /></span>
                </th>
                <th className="text-left px-3 py-2 font-medium">Status</th>
                <th className="px-3 py-2"></th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {isLoading ? (
                <tr><td colSpan={8} className="px-4 py-8 text-center text-muted-foreground">Loading…</td></tr>
              ) : sortedUsers.length === 0 ? (
                <tr><td colSpan={8} className="px-4 py-8 text-center text-muted-foreground">No users found</td></tr>
              ) : sortedUsers.map((u: any) => (
                <tr key={u.id} className="hover:bg-muted/30 cursor-pointer" onClick={() => setSelectedUser(u)}>
                  <td className="px-3 py-2 font-medium">{u.display_name || "—"}</td>
                  <td className="px-3 py-2 text-muted-foreground">{u.phone || "—"}</td>
                  <td className="px-3 py-2 text-muted-foreground">{u.email || "—"}</td>
                  <td className="px-3 py-2 text-right">{u.entry_count}</td>
                  <td className="px-3 py-2 text-right font-medium">₦{(u.wallet_balance ?? 0).toLocaleString()}</td>
                  <td className="px-3 py-2 text-muted-foreground text-xs">{new Date(u.created_at).toLocaleDateString()}</td>
                  <td className="px-3 py-2">
                    {u.is_suspended ? (
                      <Badge variant="destructive">Suspended</Badge>
                    ) : (
                      <Badge variant="secondary">Active</Badge>
                    )}
                  </td>
                  <td className="px-3 py-2" onClick={(e) => e.stopPropagation()}>
                    <Button
                      size="sm"
                      variant={u.is_suspended ? "default" : "destructive"}
                      onClick={() => suspendMut.mutate({ user_id: u.id, is_suspended: !u.is_suspended })}
                      disabled={suspendMut.isPending}
                    >
                      {u.is_suspended ? <><CheckCircle2 className="h-3 w-3 mr-1" />Unsuspend</> : <><Ban className="h-3 w-3 mr-1" />Suspend</>}
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="px-4 py-2 text-xs text-muted-foreground border-t">{users.length} users</div>
      </div>

      {/* User detail dialog */}
      <Dialog open={!!selectedUser} onOpenChange={(o) => !o && setSelectedUser(null)}>
        <DialogContent className="max-w-lg max-h-[80vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{selectedUser?.display_name || "User"}</DialogTitle>
          </DialogHeader>
          <div className="text-sm space-y-2 mb-4">
            <p><span className="text-muted-foreground">Phone:</span> {selectedUser?.phone || "—"}</p>
            <p><span className="text-muted-foreground">Email:</span> {selectedUser?.email || "—"}</p>
            <p><span className="text-muted-foreground">Wallet:</span> ₦{(selectedUser?.wallet_balance ?? 0).toLocaleString()}</p>
            <p><span className="text-muted-foreground">Status:</span> {selectedUser?.is_suspended ? "Suspended" : "Active"}</p>
          </div>
          <h3 className="font-semibold text-sm mb-2">Entry History ({userEntries.length})</h3>
          {userEntries.length === 0 ? (
            <p className="text-sm text-muted-foreground">No entries</p>
          ) : (
            <div className="space-y-2">
              {userEntries.map((e: any) => (
                <div key={e.id} className="border rounded p-2 text-xs">
                  <div className="flex justify-between">
                    <span className="font-mono">{e.ticket_number || "—"}</span>
                    <span className="font-bold">{e.total_points ?? "—"} pts</span>
                  </div>
                  <div className="text-muted-foreground">
                    {e.league} GW{e.gw_number} · Rank: {e.rank ? `#${e.rank}` : "—"} · {new Date(e.created_at).toLocaleDateString()}
                  </div>
                </div>
              ))}
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default AdminUsers;
