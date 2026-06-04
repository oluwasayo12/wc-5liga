import { useState, useEffect } from "react";
import { useNavigate, useLocation, Link } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { usePermissions, canView } from "@/hooks/use-permissions";
import { toast } from "sonner";
import {
  LayoutDashboard, CalendarDays, Users2, Trophy, FileText, UserCog, Gift, Bell, Shield, LogOut, Wallet, TrendingUp, Users, Search, Download, ClipboardList, Building2, Activity, Star, Flag, BarChart3,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { Input } from "@/components/ui/input";

const NAV_ITEMS = [
  { label: "Overview", path: "/admin", icon: LayoutDashboard, section: "overview" },
  { label: "Gameweeks", path: "/admin/gameweeks", icon: CalendarDays, section: "gameweeks" },
  { label: "Players/Squads", path: "/admin/players", icon: Users2, section: "players" },
  { label: "Scoring", path: "/admin/scoring", icon: Trophy, section: "scoring" },
  { label: "Match Stats", path: "/admin/stats", icon: ClipboardList, section: "scoring" },
  { label: "Entries", path: "/admin/entries", icon: FileText, section: "entries" },
  { label: "Users", path: "/admin/users", icon: UserCog, section: "users" },
  { label: "Agents", path: "/admin/agents", icon: Building2, section: "users" },
  { label: "Prizes", path: "/admin/prizes", icon: Gift, section: "prizes" },
  { label: "Notifications", path: "/admin/notifications", icon: Bell, section: "notifications" },
  { label: "Pipeline", path: "/admin/pipeline", icon: Activity, section: "scoring" },
  { label: "World Cup ★", path: "/admin/wc", icon: Star, section: "gameweeks" },
  { label: "WC Match Days", path: "/admin/wc/matchdays", icon: CalendarDays, section: "gameweeks" },
  { label: "WC Nations", path: "/admin/wc/nations", icon: Flag, section: "gameweeks" },
  { label: "WC Analytics", path: "/admin/wc/analytics", icon: BarChart3, section: "gameweeks" },
  { label: "Roles", path: "/admin/roles", icon: Shield, section: "roles" },
];

interface AdminLayoutProps {
  children: React.ReactNode;
}

export function useAdminGuard() {
  const navigate = useNavigate();
  const { user, isReady, role } = useAuth();

  const isLoading = !isReady;
  const isAdmin = role === "super_admin" || role === "admin" || role === "moderator";

  useEffect(() => {
    if (isReady && !isAdmin) {
      navigate("/", { replace: true });
    }
  }, [isAdmin, isReady, navigate]);

  return { isAdmin, isLoading, role };
}

const WalletDetailsSheet = () => {
  const [walletSearch, setWalletSearch] = useState("");
  const [balanceFilter, setBalanceFilter] = useState<"all" | "funded" | "zero">("all");
  const { data: users = [], isLoading } = useQuery({
    queryKey: ["admin-wallet-details"],
    queryFn: async () => {
      const params = new URLSearchParams({ action: "list-users" });
      const res = await supabase.functions.invoke(`admin?${params}`, {});
      return res.data || [];
    },
  });

  const stats = (() => {
    if (!users.length) return { total: 0, avg: 0, funded: 0, zero: 0, highest: 0, lowest: 0 };
    const balances = users.map((u: any) => Number(u.wallet_balance) || 0);
    const total = balances.reduce((s: number, b: number) => s + b, 0);
    const funded = balances.filter((b: number) => b > 0).length;
    const sorted = [...balances].sort((a, b) => b - a);
    return { total, avg: Math.round(total / users.length), funded, zero: users.length - funded, highest: sorted[0] || 0, lowest: sorted[sorted.length - 1] || 0 };
  })();

  const sortedUsers = [...users]
    .filter((u: any) => {
      const bal = Number(u.wallet_balance) || 0;
      if (balanceFilter === "funded" && bal <= 0) return false;
      if (balanceFilter === "zero" && bal > 0) return false;
      if (!walletSearch) return true;
      const q = walletSearch.toLowerCase();
      return (u.display_name || "").toLowerCase().includes(q) || (u.email || "").toLowerCase().includes(q) || (u.phone || "").includes(q);
    })
    .sort((a: any, b: any) => (Number(b.wallet_balance) || 0) - (Number(a.wallet_balance) || 0));

  return (
    <Sheet>
      <SheetTrigger asChild>
        <Button variant="ghost" size="sm" className="w-full justify-start text-muted-foreground hover:text-foreground">
          <Wallet className="mr-2 h-4 w-4" />
          Wallet Details
        </Button>
      </SheetTrigger>
      <SheetContent side="left" className="w-80 sm:w-96 overflow-y-auto">
        <SheetHeader>
          <SheetTitle className="flex items-center gap-2"><Wallet className="h-5 w-5" /> Wallet Breakdown</SheetTitle>
        </SheetHeader>
        <div className="mt-4 space-y-3">
          <div className="grid grid-cols-2 gap-2">
            <Card>
              <CardHeader className="pb-1 pt-3 px-3"><CardTitle className="text-xs text-muted-foreground">Total</CardTitle></CardHeader>
              <CardContent className="px-3 pb-3"><p className="text-lg font-bold">₦{stats.total.toLocaleString()}</p></CardContent>
            </Card>
            <Card>
              <CardHeader className="pb-1 pt-3 px-3"><CardTitle className="text-xs text-muted-foreground">Average</CardTitle></CardHeader>
              <CardContent className="px-3 pb-3"><p className="text-lg font-bold">₦{stats.avg.toLocaleString()}</p></CardContent>
            </Card>
            <Card>
              <CardHeader className="pb-1 pt-3 px-3"><CardTitle className="text-xs text-muted-foreground">Funded</CardTitle></CardHeader>
              <CardContent className="px-3 pb-3"><p className="text-lg font-bold">{stats.funded}</p></CardContent>
            </Card>
            <Card>
              <CardHeader className="pb-1 pt-3 px-3"><CardTitle className="text-xs text-muted-foreground">Zero/Negative</CardTitle></CardHeader>
              <CardContent className="px-3 pb-3"><p className="text-lg font-bold">{stats.zero}</p></CardContent>
            </Card>
          </div>
          <div className="flex justify-between text-xs text-muted-foreground px-1">
            <span>Highest: ₦{stats.highest.toLocaleString()}</span>
            <span>Lowest: ₦{stats.lowest.toLocaleString()}</span>
          </div>
          <Separator />
          <div className="relative">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
            <Input placeholder="Search users…" value={walletSearch} onChange={(e) => setWalletSearch(e.target.value)} className="pl-8 h-8 text-sm" />
          </div>
          <div className="flex gap-1">
            {(["all", "funded", "zero"] as const).map((f) => (
              <Button
                key={f}
                size="sm"
                variant={balanceFilter === f ? "default" : "outline"}
                className="h-7 text-xs flex-1"
                onClick={() => setBalanceFilter(f)}
              >
                {f === "all" ? "All" : f === "funded" ? "Funded" : "Zero/Neg"}
              </Button>
            ))}
          </div>
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold">Users ({sortedUsers.length})</h3>
            <Button
              size="sm"
              variant="outline"
              className="h-7 text-xs gap-1"
              onClick={() => {
                const rows = [["Name", "Email", "Phone", "Wallet Balance"]];
                sortedUsers.forEach((u: any) => {
                  rows.push([
                    u.display_name || "",
                    u.email || "",
                    u.phone || "",
                    String(u.wallet_balance ?? 0),
                  ]);
                });
                const csv = rows.map((r) => r.map((c) => `"${(c || "").replace(/"/g, '""')}"`).join(",")).join("\n");
                const blob = new Blob([csv], { type: "text/csv" });
                const url = URL.createObjectURL(blob);
                const a = document.createElement("a");
                a.href = url;
                a.download = `wallet-breakdown-${new Date().toISOString().slice(0, 10)}.csv`;
                a.click();
                URL.revokeObjectURL(url);
              }}
            >
              <Download className="h-3 w-3" />
              CSV
            </Button>
          </div>
          {isLoading ? (
            <p className="text-sm text-muted-foreground">Loading…</p>
          ) : (
            <div className="space-y-1">
              {sortedUsers.map((u: any) => (
                <div key={u.id} className="flex justify-between items-center px-2 py-1.5 rounded hover:bg-muted/50 text-sm">
                  <span className="truncate mr-2">{u.display_name || u.email || "—"}</span>
                  <span className={`font-medium whitespace-nowrap ${Number(u.wallet_balance) < 0 ? "text-destructive" : ""}`}>
                    ₦{(u.wallet_balance ?? 0).toLocaleString()}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
};

const AdminLayout = ({ children }: AdminLayoutProps) => {
  const location = useLocation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { isAdmin, isLoading, role } = useAdminGuard();
  const { data: permissions = [] } = usePermissions(role);

  const handleLogout = async () => {
    await supabase.auth.signOut();
    queryClient.clear();
    toast.success("Logged out");
    navigate("/");
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary" />
      </div>
    );
  }

  if (!isAdmin) return null;

  const visibleNav = role === "super_admin"
    ? NAV_ITEMS
    : NAV_ITEMS.filter((item) => canView(permissions, item.section));

  return (
    <div className="flex flex-col md:flex-row min-h-[calc(100vh-4rem)]">
      <aside className="w-56 border-r bg-card hidden md:flex md:flex-col shrink-0">
        <div className="p-4 flex-1">
          <h2 className="font-bold text-sm text-muted-foreground uppercase tracking-wider mb-4">Admin</h2>
          <nav className="space-y-1">
            {visibleNav.map((item) => {
              const active = location.pathname === item.path;
              return (
                <Link
                  key={item.path}
                  to={item.path}
                  className={`flex items-center gap-2.5 px-3 py-2 rounded-md text-sm font-medium transition-colors ${
                    active ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground hover:bg-muted"
                  }`}
                >
                  <item.icon className="h-4 w-4" />
                  {item.label}
                </Link>
              );
            })}
          </nav>
        </div>
        <div className="p-4 border-t space-y-1">
          <WalletDetailsSheet />
          <Button variant="ghost" size="sm" className="w-full justify-start text-muted-foreground hover:text-destructive" onClick={handleLogout}>
            <LogOut className="mr-2 h-4 w-4" />
            Logout
          </Button>
        </div>
      </aside>

      <div className="md:hidden border-b bg-card overflow-x-auto sticky top-16 z-10">
        <div className="flex p-2 gap-1">
          {visibleNav.map((item) => {
            const active = location.pathname === item.path;
            return (
              <Link
                key={item.path}
                to={item.path}
                className={`flex items-center gap-1.5 px-3 py-2 rounded-md text-xs font-medium whitespace-nowrap min-h-[40px] ${
                  active ? "bg-primary text-primary-foreground" : "text-muted-foreground bg-muted/50"
                }`}
              >
                <item.icon className="h-3.5 w-3.5" />
                {item.label}
              </Link>
            );
          })}
        </div>
      </div>

      <main className="flex-1 min-w-0 p-4 md:p-6 pb-24 md:pb-6 overflow-x-hidden">
        {children}
      </main>
    </div>
  );
};

export default AdminLayout;
