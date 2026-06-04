import { Link, useLocation, useNavigate, Navigate } from "react-router-dom";
import { useAgent } from "@/hooks/use-agent";
import { useAuth } from "@/hooks/use-auth";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Sheet, SheetContent, SheetTrigger } from "@/components/ui/sheet";
import { LayoutDashboard, Smartphone, Wallet, FileText, Trophy, LogOut, Menu, Building2, Hourglass, Ban } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { useState } from "react";
import AgentPrizeNotifier from "@/components/agent/AgentPrizeNotifier";
import AgentResultsModal from "@/components/agent/AgentResultsModal";

const NAV = [
  { label: "Overview", path: "/agent/dashboard", icon: LayoutDashboard },
  { label: "My Devices", path: "/agent/devices", icon: Smartphone },
  { label: "Wallet", path: "/agent/wallet", icon: Wallet },
  { label: "Entries", path: "/agent/entries", icon: FileText },
  { label: "Leaderboard", path: "/agent/leaderboard", icon: Trophy },
];

const formatNGN = (n: number) => `₦${Number(n || 0).toLocaleString("en-NG", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const SidebarBody = ({ agent, onNav }: { agent: { business_name: string; agent_code: string | null; wallet_balance: number }; onNav?: () => void }) => {
  const location = useLocation();
  const navigate = useNavigate();
  const handleLogout = async () => {
    await supabase.auth.signOut();
    toast.success("Logged out");
    navigate("/agent/login");
  };
  return (
    <div className="flex flex-col h-full">
      <div className="p-4 border-b">
        <div className="flex items-center gap-2 mb-3">
          <Building2 className="h-5 w-5 text-primary shrink-0" />
          <div className="min-w-0 flex-1">
            <p className="font-bold text-sm truncate">{agent.business_name}</p>
            {agent.agent_code && <Badge variant="secondary" className="font-mono text-[10px] mt-0.5">{agent.agent_code}</Badge>}
          </div>
        </div>
        <div className="bg-primary/10 rounded-md p-3">
          <p className="text-xs text-muted-foreground uppercase tracking-wider">Wallet Balance</p>
          <p className="text-xl font-bold text-primary mt-0.5">{formatNGN(agent.wallet_balance)}</p>
        </div>
      </div>
      <nav className="flex-1 p-2 space-y-1">
        {NAV.map((item) => {
          const active = location.pathname === item.path;
          return (
            <Link
              key={item.path}
              to={item.path}
              onClick={onNav}
              className={`flex items-center gap-2.5 px-3 py-2 rounded-md text-sm font-medium min-h-[44px] transition-colors ${
                active ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground hover:bg-muted"
              }`}
            >
              <item.icon className="h-4 w-4" />
              {item.label}
            </Link>
          );
        })}
      </nav>
      <div className="p-2 border-t">
        <Button variant="ghost" size="sm" className="w-full justify-start text-muted-foreground hover:text-destructive min-h-[44px]" onClick={handleLogout}>
          <LogOut className="mr-2 h-4 w-4" />
          Logout
        </Button>
      </div>
    </div>
  );
};

const HoldingScreen = ({ kind }: { kind: "pending" | "suspended" | "not-found" }) => {
  const navigate = useNavigate();
  const handleLogout = async () => { await supabase.auth.signOut(); navigate("/agent/login"); };
  const config = {
    pending: { icon: Hourglass, title: "Your account is under review", body: "Our team is verifying your registration. You'll receive an SMS once your agent account is activated. This usually takes less than 24 hours." },
    suspended: { icon: Ban, title: "Account suspended", body: "Your agent account has been suspended. Please contact 5Liga support for assistance." },
    "not-found": { icon: Ban, title: "No agent account linked", body: "We couldn't find an active agent account for this phone number. If you've just registered, please wait for activation." },
  }[kind];
  const Icon = config.icon;
  return (
    <div className="min-h-[80vh] flex items-center justify-center px-4">
      <div className="w-full max-w-md text-center space-y-4">
        <div className="mx-auto w-16 h-16 rounded-full bg-muted flex items-center justify-center">
          <Icon className="h-9 w-9 text-muted-foreground" />
        </div>
        <h1 className="text-2xl font-bold">{config.title}</h1>
        <p className="text-muted-foreground">{config.body}</p>
        <Button variant="outline" onClick={handleLogout} className="min-h-[44px]">Sign out</Button>
      </div>
    </div>
  );
};

export const AgentLayout = ({ children }: { children: React.ReactNode }) => {
  const { isReady, user } = useAuth();
  const { data: agent, isLoading } = useAgent();
  const [mobileOpen, setMobileOpen] = useState(false);

  if (!isReady || isLoading) {
    return <div className="min-h-[60vh] flex items-center justify-center text-muted-foreground">Loading…</div>;
  }
  if (!user) return <Navigate to="/agent/login" replace />;
  if (!agent) return <HoldingScreen kind="not-found" />;
  if (agent.status === "pending") return <HoldingScreen kind="pending" />;
  if (agent.status === "suspended") return <HoldingScreen kind="suspended" />;

  return (
    <div className="flex flex-col md:flex-row min-h-[calc(100vh-4rem)]">
      <aside className="w-64 border-r bg-card hidden md:flex md:flex-col shrink-0">
        <SidebarBody agent={agent} />
      </aside>

      <div className="md:hidden border-b bg-card sticky top-16 z-10 px-3 py-2 flex items-center justify-between">
        <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
          <SheetTrigger asChild>
            <Button variant="ghost" size="sm" className="min-h-[40px]"><Menu className="h-5 w-5 mr-2" /> Menu</Button>
          </SheetTrigger>
          <SheetContent side="left" className="w-72 p-0">
            <SidebarBody agent={agent} onNav={() => setMobileOpen(false)} />
          </SheetContent>
        </Sheet>
        <div className="text-right">
          <p className="text-xs text-muted-foreground">Wallet</p>
          <p className="text-sm font-bold text-primary">{formatNGN(agent.wallet_balance)}</p>
        </div>
      </div>

      <main className="flex-1 min-w-0 p-4 md:p-6 pb-24 md:pb-6 overflow-x-hidden">
        {children}
      </main>

      <AgentPrizeNotifier agentId={agent.id} />
      <AgentResultsModal agentId={agent.id} businessName={agent.business_name} />
    </div>
  );
};

export default AgentLayout;
