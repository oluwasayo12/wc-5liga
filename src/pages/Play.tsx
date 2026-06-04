import { useState, useEffect, useCallback, useMemo } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Player, Gameweek, Nation, WCMatchDayConfig, WC_LEAGUE, isInWcWindow } from "@/lib/team-types";
import PlayerBrowser from "@/components/play/PlayerBrowser";
import TeamPanel from "@/components/play/TeamPanel";
import SubmitModal from "@/components/play/SubmitModal";
import WalletTopUpModal from "@/components/play/WalletTopUpModal";
import WcMatchDayBanner from "@/components/play/WcMatchDayBanner";
import { useAuth } from "@/hooks/use-auth";
import { toast } from "sonner";
import { useIsMobile } from "@/hooks/use-mobile";
import { Clock, CalendarClock, Bell, Star } from "lucide-react";

function NoGameweekBanner({ league, nextGameweek }: { league: string; nextGameweek: Gameweek | null | undefined }) {
  const nextDeadline = nextGameweek?.deadline;
  const formattedDate = nextDeadline
    ? new Date(nextDeadline).toLocaleDateString("en-NG", { weekday: "short", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })
    : null;

  return (
    <div className="flex flex-col items-center justify-center py-16 px-6 text-center">
      <div className="w-16 h-16 rounded-full bg-muted flex items-center justify-center mb-4">
        <CalendarClock className="h-8 w-8 text-muted-foreground" />
      </div>
      <h2 className="text-xl font-bold mb-2">No Open {league} Gameweek</h2>
      <p className="text-muted-foreground max-w-sm mb-4">
        {nextGameweek
          ? <>GW{nextGameweek.gw_number} is scheduled to open before <span className="font-semibold text-foreground">{formattedDate}</span>.</>
          : "There are no upcoming gameweeks scheduled yet. Check back soon!"}
      </p>
      {nextGameweek && (
        <div className="flex items-center gap-2 px-4 py-2 rounded-full bg-primary/10 text-primary text-sm font-medium">
          <Bell className="h-4 w-4" />
          You'll be notified when it opens
        </div>
      )}
    </div>
  );
}

function useCountdownCompact(deadline: string | undefined) {
  const [text, setText] = useState("");
  useEffect(() => {
    if (!deadline) return;
    const tick = () => {
      const diff = new Date(deadline).getTime() - Date.now();
      if (diff <= 0) { setText("Closed"); return; }
      const h = Math.floor(diff / 3600000);
      const m = Math.floor((diff % 3600000) / 60000);
      const s = Math.floor((diff % 60000) / 1000);
      setText(h > 0 ? `${h}h ${m}m ${s}s` : `${m}m ${s}s`);
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [deadline]);
  return text;
}

const Play = () => {
  const initialLeague = (() => {
    if (typeof window === "undefined") return "EPL";
    const p = new URLSearchParams(window.location.search).get("league");
    if (!p) return "EPL";
    if (p === WC_LEAGUE || p.toUpperCase() === "WC2026") return WC_LEAGUE;
    if (p === "La Liga" || p.toLowerCase() === "la liga") return "La Liga";
    return "EPL";
  })();
  const [league, setLeague] = useState(initialLeague);

  const [team, setTeam] = useState<Player[]>([]);
  const [mobileTab, setMobileTab] = useState<"browse" | "team">("browse");
  const [showSubmit, setShowSubmit] = useState(false);
  const [showTopUp, setShowTopUp] = useState(false);
  const isMobile = useIsMobile();
  const queryClient = useQueryClient();

  const { user } = useAuth();
  const isWc = league === WC_LEAGUE;

  const { data: players = [], isLoading: playersLoading } = useQuery({
    queryKey: ["players"],
    queryFn: async () => {
      const { data, error } = await supabase.from("players").select("*").eq("is_active", true);
      if (error) throw error;
      return data as Player[];
    },
  });

  const { data: gameweek } = useQuery({
    queryKey: ["gameweek", league],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("gameweeks")
        .select("*")
        .eq("league", league)
        .eq("status", "open")
        .order("gw_number", { ascending: true })
        .limit(1)
        .maybeSingle();
      if (error) throw error;
      return data as Gameweek | null;
    },
  });

  // Probe for any open WC gameweek so we can decide to show the WC toggle.
  const { data: openWcGameweek } = useQuery({
    queryKey: ["open-wc-gameweek"],
    enabled: isInWcWindow(),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("gameweeks")
        .select("id")
        .eq("is_wc", true)
        .eq("status", "open")
        .limit(1)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });
  const showWcOption = isInWcWindow() && !!openWcGameweek;

  // WC match-day config for the current open WC gameweek
  const { data: wcConfig } = useQuery({
    queryKey: ["wc-match-day-config", gameweek?.id],
    enabled: isWc && !!gameweek?.id,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("wc_match_day_config")
        .select("*")
        .eq("gameweek_id", gameweek!.id)
        .maybeSingle();
      if (error) throw error;
      return data as WCMatchDayConfig | null;
    },
  });

  // Nations (for flag map and active-nation labels)
  const { data: nations = [] } = useQuery({
    queryKey: ["nations"],
    enabled: showWcOption || isWc,
    queryFn: async () => {
      const { data, error } = await supabase.from("nations").select("*");
      if (error) throw error;
      return data as Nation[];
    },
  });

  const flagMap = useMemo(() => {
    const m: Record<string, string | null> = {};
    for (const n of nations) m[n.name] = n.flag_emoji;
    return m;
  }, [nations]);

  const activeNations: string[] | undefined = useMemo(() => {
    const raw = wcConfig?.active_nations;
    if (!raw) return undefined;
    if (Array.isArray(raw)) return raw.filter((v): v is string => typeof v === "string");
    return undefined;
  }, [wcConfig]);

  // Fetch the next upcoming gameweek when no open one exists
  const { data: nextGameweek } = useQuery({
    queryKey: ["next-gameweek", league],
    enabled: !gameweek,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("gameweeks")
        .select("*")
        .eq("league", league)
        .gt("deadline", new Date().toISOString())
        .order("deadline", { ascending: true })
        .limit(1)
        .maybeSingle();
      if (error) throw error;
      return data as Gameweek | null;
    },
  });

  const { data: walletBalance = 0, refetch: refetchBalance } = useQuery({
    queryKey: ["wallet-balance", user?.id],
    enabled: !!user,
    queryFn: async () => {
      const { data } = await supabase.from("profiles").select("wallet_balance").eq("id", user!.id).single();
      return data?.wallet_balance ?? 0;
    },
  });

  const { data: entryCount = 0, refetch: refetchEntries } = useQuery({
    queryKey: ["entry-count", user?.id, gameweek?.id],
    enabled: !!user && !!gameweek,
    queryFn: async () => {
      const { count } = await supabase
        .from("entries")
        .select("id", { count: "exact", head: true })
        .eq("user_id", user!.id)
        .eq("gameweek_id", gameweek!.id);
      return count ?? 0;
    },
  });

  const deadlinePassed = gameweek ? new Date(gameweek.deadline) < new Date() : false;
  const nationLimit = isWc ? (gameweek?.nation_limit ?? wcConfig?.nation_limit ?? 2) : 1;

  useEffect(() => { setTeam([]); }, [league]);

  // Auto-refresh gameweek when deadline passes
  useEffect(() => {
    if (!gameweek?.deadline) return;
    const msUntilDeadline = new Date(gameweek.deadline).getTime() - Date.now();
    if (msUntilDeadline <= 0) return;
    const timer = setTimeout(() => {
      queryClient.invalidateQueries({ queryKey: ["gameweek", league] });
      setTeam([]);
      toast.info(`${isWc ? "Match Day" : "GW"}${gameweek.gw_number} deadline has passed. Selections cleared.`);
    }, msUntilDeadline);
    return () => clearTimeout(timer);
  }, [gameweek?.deadline, gameweek?.gw_number, league, isWc, queryClient]);

  const addPlayer = (player: Player) => {
    if (deadlinePassed || !gameweek) {
      toast.error(`Cannot add players — the ${isWc ? "match day" : "gameweek"} is closed.`);
      return;
    }
    setTeam((prev) => [...prev, player]);
    if (isMobile) setMobileTab("team");
  };

  const removePlayer = (playerId: string) => {
    setTeam((prev) => prev.filter((p) => p.id !== playerId));
  };

  const handleSubmitClick = () => {
    if (!user) { toast.error("Please log in to submit your team"); return; }
    if (!gameweek) { toast.error("No open gameweek available"); return; }
    if (deadlinePassed) { toast.error(`${isWc ? "Match Day" : "GW"}${gameweek.gw_number} deadline has passed.`); return; }
    if (entryCount >= 10) { toast.error(`You've reached your 10-entry limit for this ${isWc ? "match day" : "gameweek"}`); return; }
    setShowSubmit(true);
  };

  const handleSuccess = useCallback(() => {
    setTeam([]);
    refetchEntries();
    refetchBalance();
  }, [refetchEntries, refetchBalance]);

  const countdown = useCountdownCompact(gameweek?.deadline);

  if (isMobile) {
    return (
      <div className="flex flex-col min-h-[calc(100vh-4rem-3.5rem)]">
        {/* League tabs always visible */}
        <div className="flex p-2 gap-1 border-b">
          {["EPL", "La Liga"].map((l) => (
            <button
              key={l}
              onClick={() => setLeague(l)}
              className={`flex-1 py-2.5 text-sm font-medium rounded-md transition-colors ${league === l ? "bg-primary text-primary-foreground" : "text-muted-foreground"}`}
            >
              {l}
            </button>
          ))}
          {showWcOption ? (
            <button
              onClick={() => setLeague(WC_LEAGUE)}
              className={`flex-1 py-2.5 text-sm font-medium rounded-md transition-colors flex items-center justify-center gap-1 ${
                isWc ? "bg-[#E6A800] text-white" : "text-[#E6A800]"
              }`}
            >
              <Star className="h-3.5 w-3.5 fill-current" />
              WC 2026
            </button>
          ) : (
            <div className="flex-1 py-2.5 text-[10px] text-muted-foreground text-center italic px-1 leading-tight flex items-center justify-center">
              WC opens 11 Jun 2026
            </div>
          )}
        </div>

        {!gameweek ? (
          <NoGameweekBanner league={league} nextGameweek={nextGameweek} />
        ) : (
          <>
            {isWc && <div className="p-3"><WcMatchDayBanner gameweek={gameweek} config={wcConfig ?? null} /></div>}
            {!isWc && !deadlinePassed && (
              <div className="sticky top-16 z-10 flex items-center justify-center gap-2 py-2 bg-primary text-primary-foreground text-sm font-medium">
                <Clock className="h-3.5 w-3.5" />
                GW{gameweek.gw_number} closes in {countdown}
              </div>
            )}

            <div className="flex border-b sticky top-[calc(4rem+2rem)] bg-background z-10">
              <button
                onClick={() => setMobileTab("browse")}
                className={`flex-1 py-3 text-sm font-medium border-b-2 transition-colors min-h-[44px] ${
                  mobileTab === "browse" ? "border-primary text-primary" : "border-transparent text-muted-foreground"
                }`}
              >
                Browse Players
              </button>
              <button
                onClick={() => setMobileTab("team")}
                className={`flex-1 py-3 text-sm font-medium border-b-2 transition-colors relative min-h-[44px] ${
                  mobileTab === "team" ? "border-primary text-primary" : "border-transparent text-muted-foreground"
                }`}
              >
                My Team
                {team.length > 0 && (
                  <span className="ml-1.5 inline-flex items-center justify-center w-5 h-5 text-xs rounded-full bg-primary text-primary-foreground">
                    {team.length}
                  </span>
                )}
              </button>
            </div>

            <div className="flex-1 p-4">
              {mobileTab === "browse" ? (
                <PlayerBrowser players={players} league={league} onLeagueChange={setLeague} team={team} onAdd={addPlayer} onRemove={removePlayer} isLoading={playersLoading} showWcOption={showWcOption} isWc={isWc} nationLimit={nationLimit} activeNations={activeNations} flagMap={flagMap} />
              ) : (
                <TeamPanel team={team} gameweek={gameweek ?? null} onRemove={removePlayer} onSubmit={handleSubmitClick} entryCount={entryCount} deadlinePassed={deadlinePassed} walletBalance={walletBalance} onTopUp={() => setShowTopUp(true)} isWc={isWc} nationLimit={nationLimit} flagMap={flagMap} />
              )}
            </div>

            <SubmitModal open={showSubmit} onClose={() => setShowSubmit(false)} team={team} gameweek={gameweek} entryCount={entryCount} walletBalance={walletBalance} onSuccess={handleSuccess} onRefreshBalance={refetchBalance} />
          </>
        )}
        {user && (
          <WalletTopUpModal open={showTopUp} onClose={() => setShowTopUp(false)} currentBalance={walletBalance} onSuccess={() => refetchBalance()} />
        )}
      </div>
    );
  }

  return (
    <div className="container py-6">
      {!gameweek ? (
        <>
          <PlayerBrowser players={[]} league={league} onLeagueChange={setLeague} team={[]} onAdd={() => {}} onRemove={() => {}} isLoading={false} showWcOption={showWcOption} />
          <NoGameweekBanner league={league} nextGameweek={nextGameweek} />
        </>
      ) : (
        <>
          {isWc && <WcMatchDayBanner gameweek={gameweek} config={wcConfig ?? null} />}
          <div className="grid grid-cols-5 gap-6" style={{ minHeight: "calc(100vh - 8rem)" }}>
            <div className="col-span-3">
              <PlayerBrowser players={players} league={league} onLeagueChange={setLeague} team={team} onAdd={addPlayer} onRemove={removePlayer} isLoading={playersLoading} showWcOption={showWcOption} isWc={isWc} nationLimit={nationLimit} activeNations={activeNations} flagMap={flagMap} />
            </div>
            <div className="col-span-2">
              <div className="sticky top-24 p-5 rounded-lg border bg-card">
                <TeamPanel team={team} gameweek={gameweek ?? null} onRemove={removePlayer} onSubmit={handleSubmitClick} entryCount={entryCount} deadlinePassed={deadlinePassed} walletBalance={walletBalance} onTopUp={() => setShowTopUp(true)} isWc={isWc} nationLimit={nationLimit} flagMap={flagMap} />
              </div>
            </div>
          </div>
        </>
      )}

      {gameweek && (
        <SubmitModal open={showSubmit} onClose={() => setShowSubmit(false)} team={team} gameweek={gameweek} entryCount={entryCount} walletBalance={walletBalance} onSuccess={handleSuccess} onRefreshBalance={refetchBalance} />
      )}
      {user && (
        <WalletTopUpModal open={showTopUp} onClose={() => setShowTopUp(false)} currentBalance={walletBalance} onSuccess={() => refetchBalance()} />
      )}
    </div>
  );
};

export default Play;
