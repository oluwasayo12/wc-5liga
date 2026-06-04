import { useEffect, useRef } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { Trophy } from "lucide-react";
import { prizeForRank, formatNGN, maskPhone } from "@/lib/prizes";

const STORAGE_KEY = "5liga.agent.notified_winners";

const getNotified = (): Set<string> => {
  try { return new Set(JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]")); } catch { return new Set(); }
};
const setNotified = (ids: Set<string>) => {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(Array.from(ids).slice(-500)));
};

interface WinRow {
  id: string;
  ticket_number: string | null;
  customer_phone: string | null;
  total_points: number | null;
  rank: number | null;
  gameweeks: { league: string; gw_number: number; status: string } | null;
}

/** Polls for newly-scored winning entries and surfaces a toast once each. */
export const AgentPrizeNotifier = ({ agentId }: { agentId: string }) => {
  const seenRef = useRef<Set<string>>(getNotified());
  const firstRunRef = useRef(true);

  const { data } = useQuery({
    queryKey: ["agent-prize-winners", agentId],
    enabled: !!agentId,
    refetchInterval: 60_000,
    queryFn: async () => {
      const { data: rows } = await supabase
        .from("entries")
        .select("id, ticket_number, customer_phone, total_points, rank, gameweeks!inner(league, gw_number, status)")
        .eq("agent_id", agentId)
        .eq("gameweeks.status", "scored")
        .not("rank", "is", null)
        .lte("rank", 30)
        .order("rank", { ascending: true })
        .limit(50);
      return (rows || []) as unknown as WinRow[];
    },
  });

  useEffect(() => {
    if (!data) return;
    if (firstRunRef.current) {
      // On the first load, treat all currently-known winners as already-seen so we don't spam old wins.
      for (const r of data) seenRef.current.add(r.id);
      setNotified(seenRef.current);
      firstRunRef.current = false;
      return;
    }
    for (const r of data) {
      if (seenRef.current.has(r.id)) continue;
      seenRef.current.add(r.id);
      const prize = prizeForRank(r.rank);
      toast.success("A customer from your shop won!", {
        icon: <Trophy className="h-4 w-4 text-primary" />,
        description: `Ticket ${r.ticket_number} — ${formatNGN(prize)} prize. Customer: ${maskPhone(r.customer_phone)}`,
        duration: 8000,
      });
    }
    setNotified(seenRef.current);
  }, [data]);

  return null;
};

export default AgentPrizeNotifier;
