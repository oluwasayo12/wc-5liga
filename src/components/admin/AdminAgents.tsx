import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { adminFetch } from "@/lib/admin-api";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Building2, Users, Smartphone, Wallet as WalletIcon, TrendingUp, AlertTriangle, Activity, MapPin } from "lucide-react";
import AgentsTable from "@/components/admin/agents/AgentsTable";
import DevicesManager from "@/components/admin/agents/DevicesManager";
import WalletOversight from "@/components/admin/agents/WalletOversight";
import PricingForm from "@/components/admin/agents/PricingForm";
import PerformanceReport from "@/components/admin/agents/PerformanceReport";
import LiveTerminals from "@/components/admin/agents/LiveTerminals";
import StatePerformance from "@/components/admin/agents/StatePerformance";
import AgentProfileSheet from "@/components/admin/agents/AgentProfileSheet";
import ExpiringLicencesAlert from "@/components/admin/agents/ExpiringLicencesAlert";
import { formatNGN } from "@/lib/admin-agents-types";

interface Summary {
  totalAgents: number;
  activeAgents: number;
  pendingAgents: number;
  suspendedAgents: number;
  activeLicences: number;
  networkRevenue: number;
  walletFloat: number;
  lowBalance: number;
  zeroBalance: number;
}

const MetricCard = ({ icon: Icon, label, value, sub, tone }: { icon: typeof Users; label: string; value: string; sub?: string; tone?: "default" | "warn" | "danger" }) => (
  <Card className={tone === "warn" ? "border-amber-200 bg-amber-50/40 dark:bg-amber-950/10" : tone === "danger" ? "border-destructive/30 bg-destructive/5" : ""}>
    <CardHeader className="pb-1 pt-3">
      <CardTitle className="text-xs uppercase text-muted-foreground flex items-center gap-1.5">
        <Icon className="h-3.5 w-3.5" /> {label}
      </CardTitle>
    </CardHeader>
    <CardContent className="pb-3">
      <p className="text-2xl font-bold">{value}</p>
      {sub && <p className="text-[11px] text-muted-foreground mt-0.5">{sub}</p>}
    </CardContent>
  </Card>
);

const AdminAgents = () => {
  const [selectedAgent, setSelectedAgent] = useState<string | null>(null);
  const [tab, setTab] = useState("agents");

  const { data: summary } = useQuery({
    queryKey: ["admin-agents-summary"],
    queryFn: async () => (await adminFetch("agents-summary")) as Summary,
  });

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold flex items-center gap-2"><Building2 className="h-6 w-6" /> Agent Network</h1>
        <p className="text-muted-foreground text-sm">Manage agents, devices, wallets, pricing and performance</p>
      </div>

      {/* Summary cards */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3">
        <MetricCard icon={Users} label="Total agents" value={String(summary?.totalAgents ?? "—")} sub={`${summary?.pendingAgents ?? 0} pending`} />
        <MetricCard icon={Users} label="Active agents" value={String(summary?.activeAgents ?? "—")} sub={`${summary?.suspendedAgents ?? 0} suspended`} />
        <MetricCard icon={Smartphone} label="Active devices" value={String(summary?.activeLicences ?? "—")} />
        <MetricCard icon={TrendingUp} label="Network revenue" value={formatNGN(summary?.networkRevenue ?? 0)} sub="Licence fees collected" />
        <MetricCard icon={WalletIcon} label="Wallet float" value={formatNGN(summary?.walletFloat ?? 0)} sub={`${summary?.lowBalance ?? 0} low · ${summary?.zeroBalance ?? 0} zero`} tone={(summary?.zeroBalance ?? 0) > 0 ? "danger" : (summary?.lowBalance ?? 0) > 0 ? "warn" : "default"} />
      </div>

      {/* Expiring-soon alert */}
      <ExpiringLicencesAlert
        onSelectAgent={setSelectedAgent}
        onReviewAll={() => setTab("devices")}
      />

      {/* Tabs hub */}
      <Tabs value={tab} onValueChange={setTab}>
        <TabsList className="w-full overflow-x-auto justify-start">
          <TabsTrigger value="agents">Agents</TabsTrigger>
          <TabsTrigger value="devices">Devices</TabsTrigger>
          <TabsTrigger value="live"><Activity className="h-3 w-3 mr-1" /> Live</TabsTrigger>
          <TabsTrigger value="wallets">Wallets {(summary?.zeroBalance ?? 0) > 0 && <AlertTriangle className="h-3 w-3 ml-1 text-destructive" />}</TabsTrigger>
          <TabsTrigger value="pricing">Pricing</TabsTrigger>
          <TabsTrigger value="performance">Performance</TabsTrigger>
          <TabsTrigger value="regions"><MapPin className="h-3 w-3 mr-1" /> Regions</TabsTrigger>
        </TabsList>

        <TabsContent value="agents" className="pt-4">
          <AgentsTable onSelect={setSelectedAgent} />
        </TabsContent>
        <TabsContent value="devices" className="pt-4">
          <DevicesManager onSelectAgent={setSelectedAgent} />
        </TabsContent>
        <TabsContent value="live" className="pt-4">
          <LiveTerminals onSelectAgent={setSelectedAgent} />
        </TabsContent>
        <TabsContent value="wallets" className="pt-4">
          <WalletOversight onSelectAgent={setSelectedAgent} />
        </TabsContent>
        <TabsContent value="pricing" className="pt-4">
          <PricingForm />
        </TabsContent>
        <TabsContent value="performance" className="pt-4">
          <PerformanceReport onSelectAgent={setSelectedAgent} />
        </TabsContent>
        <TabsContent value="regions" className="pt-4">
          <StatePerformance />
        </TabsContent>
      </Tabs>

      <AgentProfileSheet agentId={selectedAgent} onClose={() => setSelectedAgent(null)} />
    </div>
  );
};

export default AdminAgents;
