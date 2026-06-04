import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Player, Position, MAX_TEAM_SIZE } from "@/lib/team-types";
import { canAddPlayer, isTeamComplete } from "@/lib/team-rules";
import { Search, Loader2, Check, X } from "lucide-react";
import { cn } from "@/lib/utils";

const TABS: ("ALL" | Position)[] = ["ALL", "GK", "DEF", "MID", "FWD"];

interface Props {
  league: string;
  team: Player[];
  onChange: (team: Player[]) => void;
  onSubmit: () => void;
  entryNumber: number;
  totalEntries: number;
}

export const TerminalPlayerPicker = ({ league, team, onChange, onSubmit, entryNumber, totalEntries }: Props) => {
  const [players, setPlayers] = useState<Player[]>([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<"ALL" | Position>("ALL");
  const [q, setQ] = useState("");

  useEffect(() => {
    let mounted = true;
    setLoading(true);
    supabase
      .from("players")
      .select("*")
      .eq("league", league)
      .eq("is_active", true)
      .order("name")
      .then(({ data }) => {
        if (mounted) {
          setPlayers((data as Player[]) || []);
          setLoading(false);
        }
      });
    return () => {
      mounted = false;
    };
  }, [league]);

  const filtered = useMemo(() => {
    return players.filter((p) => {
      if (tab !== "ALL" && p.position !== tab) return false;
      if (q && !`${p.name} ${p.club}`.toLowerCase().includes(q.toLowerCase())) return false;
      return true;
    });
  }, [players, tab, q]);

  const inTeam = (id: string) => team.some((p) => p.id === id);

  function add(p: Player) {
    const v = canAddPlayer(p, team);
    if (!v.allowed) return;
    onChange([...team, p]);
  }
  function remove(id: string) {
    onChange(team.filter((p) => p.id !== id));
  }

  const complete = isTeamComplete(team);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[1fr_360px] gap-4 h-full">
      {/* Left: browser */}
      <div className="flex flex-col min-h-0 bg-card border rounded-xl overflow-hidden">
        <div className="p-4 border-b space-y-3">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-5 w-5 text-muted-foreground" />
            <Input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search players or club..."
              className="h-14 text-lg pl-11"
            />
          </div>
          <div className="flex gap-2 overflow-x-auto">
            {TABS.map((t) => (
              <Button
                key={t}
                size="lg"
                variant={tab === t ? "default" : "outline"}
                className="h-12 px-6 text-base font-semibold flex-shrink-0"
                onClick={() => setTab(t)}
              >
                {t}
              </Button>
            ))}
          </div>
        </div>
        <div className="flex-1 overflow-y-auto p-3">
          {loading ? (
            <div className="flex items-center justify-center h-40">
              <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
            </div>
          ) : filtered.length === 0 ? (
            <p className="text-center text-muted-foreground py-10">No players match.</p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {filtered.map((p) => {
                const isIn = inTeam(p.id);
                const v = isIn ? { allowed: true } : canAddPlayer(p, team);
                return (
                  <button
                    key={p.id}
                    onClick={() => (isIn ? remove(p.id) : add(p))}
                    disabled={!isIn && !v.allowed}
                    className={cn(
                      "flex items-center justify-between gap-3 p-3 rounded-lg border-2 text-left transition min-h-[64px]",
                      isIn
                        ? "bg-primary/10 border-primary"
                        : v.allowed
                          ? "bg-background border-border hover:border-primary/50"
                          : "bg-muted/30 border-border opacity-50 cursor-not-allowed",
                    )}
                  >
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold text-base truncate">{p.name}</p>
                      <p className="text-sm text-muted-foreground truncate">{p.club}</p>
                    </div>
                    <span className="text-xs font-bold rounded px-2 py-1 bg-secondary text-secondary-foreground">
                      {p.position}
                    </span>
                    <div
                      className={cn(
                        "h-10 w-10 rounded-full flex items-center justify-center flex-shrink-0",
                        isIn ? "bg-primary text-primary-foreground" : "bg-muted",
                      )}
                    >
                      {isIn ? <Check className="h-5 w-5" /> : <span className="text-xl font-bold">+</span>}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Right: team panel */}
      <div className="flex flex-col bg-card border rounded-xl overflow-hidden">
        <div className="p-4 border-b">
          <p className="text-xs uppercase tracking-wide text-muted-foreground">
            Entry {entryNumber} of {totalEntries}
          </p>
          <h3 className="font-semibold text-lg">My Team</h3>
          <p className="text-sm text-muted-foreground">
            {team.length} / {MAX_TEAM_SIZE} selected · {league}
          </p>
        </div>
        <div className="flex-1 overflow-y-auto p-3 space-y-2">
          {Array.from({ length: MAX_TEAM_SIZE }).map((_, i) => {
            const p = team[i];
            return (
              <div
                key={i}
                className={cn(
                  "rounded-lg border-2 p-3 min-h-[60px] flex items-center justify-between",
                  p ? "bg-primary/5 border-primary/30" : "border-dashed border-muted",
                )}
              >
                {p ? (
                  <>
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="text-xs font-bold rounded px-2 py-1 bg-secondary text-secondary-foreground">
                        {p.position}
                      </span>
                      <div className="min-w-0">
                        <p className="font-medium truncate">{p.name}</p>
                        <p className="text-xs text-muted-foreground truncate">{p.club}</p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => remove(p.id)}
                      className="h-9 w-9 rounded-full flex items-center justify-center hover:bg-destructive/10 text-destructive flex-shrink-0"
                      aria-label="Remove"
                    >
                      <X className="h-5 w-5" />
                    </button>
                  </>
                ) : (
                  <p className="text-sm text-muted-foreground">Empty slot</p>
                )}
              </div>
            );
          })}
        </div>
        <div className="p-4 border-t">
          <Button size="lg" className="w-full h-14 text-lg" disabled={!complete} onClick={onSubmit}>
            Submit This Team →
          </Button>
        </div>
      </div>
    </div>
  );
};
