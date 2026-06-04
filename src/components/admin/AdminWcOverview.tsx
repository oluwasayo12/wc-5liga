import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Star, Users, Trophy, Calendar, Wallet } from "lucide-react";

const ENTRY_FEE = 100;

const AdminWcOverview = () => {
  const today = new Date().toISOString().slice(0, 10);

  const { data: entries = [] } = useQuery({
    queryKey: ["admin-wc-entries-overview"],
    queryFn: async () => {
      const { data } = await supabase
        .from("entries")
        .select("id, user_id, match_day_date, gameweek_id")
        .not("round_type", "is", null);
      return data || [];
    },
  });

  const { data: todayGw } = useQuery({
    queryKey: ["admin-wc-today-gw", today],
    queryFn: async () => {
      const { data } = await supabase
        .from("gameweeks")
        .select("*")
        .eq("is_wc", true)
        .eq("match_day_date", today)
        .maybeSingle();
      return data;
    },
  });

  const { data: todayConfig } = useQuery({
    queryKey: ["admin-wc-today-config", todayGw?.id],
    queryFn: async () => {
      if (!todayGw?.id) return null;
      const { data } = await supabase
        .from("wc_match_day_config")
        .select("*")
        .eq("gameweek_id", todayGw.id)
        .maybeSingle();
      return data;
    },
    enabled: !!todayGw?.id,
  });

  const totalEntries = entries.length;
  const totalRevenue = totalEntries * ENTRY_FEE;
  const uniqueSubs = new Set(entries.map((e: any) => e.user_id)).size;

  const cards = [
    { label: "Total WC Entries", value: totalEntries.toLocaleString(), icon: Star },
    { label: "Total WC Revenue", value: `₦${totalRevenue.toLocaleString()}`, icon: Wallet },
    { label: "Today's Match Day", value: todayGw ? (todayGw.status || "—") : "No match day", icon: Calendar },
    { label: "Today's Prize Pool", value: todayConfig ? `₦${Number(todayConfig.prize_pool || 0).toLocaleString()}` : "—", icon: Trophy },
    { label: "Unique WC Subscribers", value: uniqueSubs.toLocaleString(), icon: Users },
  ];

  return (
    <div>
      <div className="flex items-center gap-2 mb-6">
        <Star className="h-5 w-5 text-amber-500" />
        <h1 className="text-xl font-bold">World Cup 2026 Overview</h1>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {cards.map((c) => (
          <Card key={c.label}>
            <CardHeader className="pb-2">
              <CardTitle className="text-xs font-medium text-muted-foreground flex items-center gap-2">
                <c.icon className="h-3.5 w-3.5" /> {c.label}
              </CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-2xl font-bold capitalize">{c.value}</p>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
};

export default AdminWcOverview;
