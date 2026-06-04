import { useState, useMemo, useRef, useCallback, useEffect } from "react";
import { Player, WC_LEAGUE } from "@/lib/team-types";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import PlayerCard from "./PlayerCard";
import { Search, Star } from "lucide-react";

const POSITIONS = ["All", "GK", "DEF", "MID", "FWD"] as const;
const VISIBLE_CHUNK = 30;

interface PlayerBrowserProps {
  players: Player[];
  league: string;
  onLeagueChange: (league: string) => void;
  team: Player[];
  onAdd: (player: Player) => void;
  onRemove: (playerId: string) => void;
  isLoading?: boolean;
  // World Cup extras
  showWcOption?: boolean;
  wcUnavailableLabel?: string;
  isWc?: boolean;
  nationLimit?: number;
  activeNations?: string[]; // restrict nation filter dropdown
  flagMap?: Record<string, string | null>;
}

const PlayerBrowser = ({
  players, league, onLeagueChange, team, onAdd, onRemove, isLoading,
  showWcOption, wcUnavailableLabel, isWc, nationLimit, activeNations, flagMap,
}: PlayerBrowserProps) => {
  const [search, setSearch] = useState("");
  const [posFilter, setPosFilter] = useState<string>("All");
  const [clubFilter, setClubFilter] = useState<string>("All");
  const [nationFilter, setNationFilter] = useState<string>("All");
  const [visibleCount, setVisibleCount] = useState(VISIBLE_CHUNK);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => { setClubFilter("All"); setNationFilter("All"); }, [league]);

  const clubs = useMemo(() => {
    const set = new Set(players.filter((p) => p.league === league).map((p) => p.club));
    return ["All", ...Array.from(set).sort()];
  }, [players, league]);

  const nations = useMemo(() => {
    if (!isWc) return ["All"];
    if (activeNations && activeNations.length > 0) return ["All", ...activeNations];
    const set = new Set(
      players.filter((p) => p.league === league && p.nationality).map((p) => p.nationality as string)
    );
    return ["All", ...Array.from(set).sort()];
  }, [players, league, isWc, activeNations]);

  const filtered = useMemo(() => {
    setVisibleCount(VISIBLE_CHUNK);
    return players
      .filter((p) => p.league === league)
      .filter((p) => posFilter === "All" || p.position === posFilter)
      .filter((p) => (isWc
        ? nationFilter === "All" || p.nationality === nationFilter
        : clubFilter === "All" || p.club === clubFilter))
      .filter((p) => !isWc || !activeNations || activeNations.length === 0 || (p.nationality && activeNations.includes(p.nationality)))
      .filter((p) => p.name.toLowerCase().includes(search.toLowerCase()));
  }, [players, league, posFilter, clubFilter, nationFilter, search, isWc, activeNations]);

  const visiblePlayers = useMemo(() => filtered.slice(0, visibleCount), [filtered, visibleCount]);

  const handleScroll = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    if (el.scrollTop + el.clientHeight >= el.scrollHeight - 100) {
      setVisibleCount((prev) => Math.min(prev + VISIBLE_CHUNK, filtered.length));
    }
  }, [filtered.length]);

  const baseOptions = ["EPL", "La Liga"];
  const wcButtonClasses = (active: boolean) =>
    `flex-1 text-sm font-medium py-2.5 min-h-[44px] rounded-md transition-colors flex items-center justify-center gap-1.5 ${
      active
        ? "bg-[#E6A800] text-white shadow-sm"
        : "text-[#E6A800] hover:bg-[#E6A800]/10"
    }`;

  return (
    <div className="flex flex-col h-full">
      {/* League toggle (hidden on mobile — Play page renders its own at top) */}
      <div className="hidden md:flex gap-1 p-1 rounded-md bg-muted mb-4">
        {baseOptions.map((l) => (
          <button
            key={l}
            onClick={() => onLeagueChange(l)}
            className={`flex-1 text-sm font-medium py-2.5 min-h-[44px] rounded-md transition-colors ${
              league === l ? "bg-primary text-primary-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"
            }`}
          >
            {l}
          </button>
        ))}
        {showWcOption ? (
          <button
            onClick={() => onLeagueChange(WC_LEAGUE)}
            className={wcButtonClasses(league === WC_LEAGUE)}
          >
            <Star className="h-4 w-4 fill-current" />
            World Cup 2026
          </button>
        ) : (
          <div className="flex-1 text-xs text-muted-foreground py-2.5 px-2 text-center italic min-h-[44px] flex items-center justify-center">
            {wcUnavailableLabel ?? "World Cup module opens 11 June 2026"}
          </div>
        )}
      </div>

      {/* Filters */}
      <div className="space-y-3 mb-4">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input placeholder="Search players…" value={search} onChange={(e) => setSearch(e.target.value)} className="pl-9 h-11" />
        </div>

        <div className="flex gap-2">
          <div className="flex gap-1 p-1 rounded-md bg-muted flex-1">
            {POSITIONS.map((pos) => (
              <button
                key={pos}
                onClick={() => setPosFilter(pos)}
                className={`flex-1 text-xs font-medium py-2 min-h-[44px] rounded transition-colors ${
                  posFilter === pos ? "bg-background shadow-sm text-foreground" : "text-muted-foreground"
                }`}
              >
                {pos}
              </button>
            ))}
          </div>

          {isWc ? (
            <Select value={nationFilter} onValueChange={setNationFilter}>
              <SelectTrigger className="w-[160px] text-xs h-11">
                <SelectValue placeholder="Nation" />
              </SelectTrigger>
              <SelectContent>
                {nations.map((n) => (
                  <SelectItem key={n} value={n}>
                    {n !== "All" && flagMap?.[n] ? `${flagMap[n]} ${n}` : n}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          ) : (
            <Select value={clubFilter} onValueChange={setClubFilter}>
              <SelectTrigger className="w-[140px] text-xs h-11">
                <SelectValue placeholder="Club" />
              </SelectTrigger>
              <SelectContent>
                {clubs.map((c) => (
                  <SelectItem key={c} value={c}>{c}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </div>
      </div>

      {/* Player list - virtualized with lazy loading */}
      <div
        ref={scrollRef}
        onScroll={handleScroll}
        className="flex-1 overflow-y-auto space-y-2 pr-1"
        style={{ maxHeight: "calc(100vh - 340px)" }}
      >
        {isLoading ? (
          Array.from({ length: 8 }).map((_, i) => (
            <Skeleton key={i} className="h-14 rounded-md" />
          ))
        ) : filtered.length === 0 ? (
          <p className="text-center text-sm text-muted-foreground py-8">No players found</p>
        ) : (
          <>
            {visiblePlayers.map((player) => (
              <PlayerCard
                key={player.id}
                player={player}
                team={team}
                onAdd={onAdd}
                onRemove={onRemove}
                isWc={isWc}
                nationLimit={nationLimit}
                flagMap={flagMap}
              />
            ))}
            {visibleCount < filtered.length && (
              <div className="text-center py-2 text-xs text-muted-foreground">
                Showing {visibleCount} of {filtered.length} — scroll for more
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
};

export default PlayerBrowser;
