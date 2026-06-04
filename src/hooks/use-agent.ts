import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";

export type AgentRecord = {
  id: string;
  business_name: string;
  contact_name: string;
  phone: string;
  email: string | null;
  state: string | null;
  lga: string | null;
  address: string | null;
  status: "pending" | "active" | "suspended";
  agent_code: string | null;
  wallet_balance: number;
  user_id: string | null;
};

export function useAgent() {
  const { user, isReady } = useAuth();

  return useQuery({
    queryKey: ["my-agent", user?.id],
    enabled: isReady && !!user?.id,
    queryFn: async (): Promise<AgentRecord | null> => {
      if (!user) return null;

      // 1. Already linked?
      const { data: linked } = await supabase
        .from("agents")
        .select("*")
        .eq("user_id", user.id)
        .maybeSingle();
      if (linked) return linked as AgentRecord;

      // 2. Try to claim by phone (only succeeds if active + unlinked)
      const phone = user.phone ? `+${user.phone.replace(/^\+/, "")}` : null;
      if (!phone) return null;

      const { data: claimResult, error: claimErr } = await supabase.rpc("claim_agent_account", { _phone: phone });
      if (claimErr || !claimResult || claimResult.length === 0) return null;

      const { data: fresh } = await supabase
        .from("agents")
        .select("*")
        .eq("id", claimResult[0].agent_id)
        .maybeSingle();
      return (fresh as AgentRecord) ?? null;
    },
    staleTime: 30_000,
  });
}
