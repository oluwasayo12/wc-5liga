import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { adminFetch } from "@/lib/admin-api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Card } from "@/components/ui/card";
import { toast } from "sonner";
import { Save, Search, FileText, Upload } from "lucide-react";
import {
  computePlayerPoints,
  EMPTY_STATS,
  PlayerStats,
  Position,
  RUBRIC_REFERENCE,
} from "@/lib/scoring-rubric";
import CsvImportDialog from "./CsvImportDialog";

interface PlayerRow {
  id: string;
  name: string;
  club: string;
  league: string;
  position: Position;
}

const STAT_FIELDS: { key: string; label: string; appliesTo?: Position[] }[] = [
  { key: "minutes_played", label: "Min" },
  { key: "goals", label: "G" },
  { key: "assists", label: "A" },
  { key: "saves", label: "Saves", appliesTo: ["GK"] },
  { key: "penalty_saves", label: "Pen Save", appliesTo: ["GK"] },
  { key: "penalty_misses", label: "Pen Miss" },
  { key: "goals_conceded", label: "GC", appliesTo: ["GK", "DEF"] },
  { key: "yellow_cards", label: "YC" },
  { key: "red_cards", label: "RC" },
  { key: "own_goals", label: "OG" },
];

// Extra WC-only numeric fields
const WC_STAT_FIELDS: { key: string; label: string; appliesTo?: Position[] }[] = [
  { key: "shootout_saves", label: "Shootout Sv", appliesTo: ["GK"] },
];


const PlayerStatsRow = ({
  player,
  stats,
  isWc,
  isKnockout,
  onChange,
}: {
  player: PlayerRow;
  stats: PlayerStats;
  isWc?: boolean;
  isKnockout?: boolean;
  onChange: (next: PlayerStats) => void;
}) => {
  const result = useMemo(() => computePlayerPoints(stats, player.position), [stats, player.position]);
  const update = <K extends keyof PlayerStats>(key: K, value: PlayerStats[K]) =>
    onChange({ ...stats, [key]: value });

  return (
    <div className="border-b last:border-b-0 hover:bg-muted/30 text-sm">
      <div className="grid grid-cols-[minmax(180px,1.4fr)_repeat(10,minmax(60px,1fr))_auto_auto] items-center gap-2 px-3 py-2">
        <div className="min-w-0">
          <p className="font-medium truncate">{player.name}</p>
          <p className="text-xs text-muted-foreground truncate">{player.position} · {player.club}</p>
        </div>
        {STAT_FIELDS.map((f) => {
          const disabled = f.appliesTo && !f.appliesTo.includes(player.position);
          return (
            <Input
              key={f.key}
              type="number"
              min={0}
              disabled={disabled}
              value={((stats as any)[f.key] as number) ?? 0}
              onChange={(e) => update(f.key as keyof PlayerStats, Math.max(0, parseInt(e.target.value || "0", 10)) as any)}
              className="h-8 text-center text-sm px-1"
            />
          );
        })}
        <div className="flex items-center justify-center" title="Clean sheet">
          <Checkbox checked={stats.clean_sheet} onCheckedChange={(v) => update("clean_sheet", Boolean(v))} disabled={player.position === "FWD"} />
        </div>
        <Badge variant={result.total >= 0 ? "default" : "destructive"} className="font-mono justify-center min-w-[3rem]">{result.total}</Badge>
      </div>
      {isWc && (
        <div className="flex flex-wrap items-center gap-4 px-3 pb-2 text-xs text-muted-foreground">
          <label className="flex items-center gap-1.5">
            <Checkbox checked={!!stats.man_of_match} onCheckedChange={(v) => update("man_of_match", Boolean(v) as any)} />
            MoM (+5)
          </label>
          {isKnockout && (
            <label className="flex items-center gap-1.5">
              <Checkbox checked={!!stats.advancement_bonus} onCheckedChange={(v) => update("advancement_bonus", Boolean(v) as any)} />
              Nation advanced (+3)
            </label>
          )}
          {isKnockout && player.position === "GK" && (
            <label className="flex items-center gap-1.5">
              Shootout saves (+8 ea):
              <Input
                type="number" min={0}
                value={stats.shootout_saves ?? 0}
                onChange={(e) => update("shootout_saves", Math.max(0, parseInt(e.target.value || "0", 10)) as any)}
                className="h-7 w-16 text-center text-xs"
              />
            </label>
          )}
        </div>
      )}
    </div>
  );
};


const AdminStats = () => {
  const queryClient = useQueryClient();
  const [selectedGw, setSelectedGw] = useState<string>("");
  const [search, setSearch] = useState("");
  const [positionFilter, setPositionFilter] = useState<Position | "ALL">("ALL");
  const [statsByPlayer, setStatsByPlayer] = useState<Record<string, PlayerStats>>({});
  const [dirty, setDirty] = useState<Set<string>>(new Set());
  const [saving, setSaving] = useState(false);
  const [importOpen, setImportOpen] = useState(false);

  const { data: gameweeks = [] } = useQuery({
    queryKey: ["admin-gameweeks"],
    queryFn: () => adminFetch("list-gameweeks"),
  });

  // Default-select first non-scored gameweek
  useEffect(() => {
    if (!selectedGw && gameweeks.length > 0) {
      const candidate = gameweeks.find((g: any) => g.status !== "scored") || gameweeks[0];
      if (candidate) setSelectedGw(candidate.id);
    }
  }, [gameweeks, selectedGw]);

  const { data: gwData, isLoading: loadingPlayers } = useQuery({
    queryKey: ["gw-players", selectedGw],
    queryFn: () => adminFetch(`list-gw-players&gameweek_id=${selectedGw}`),
    enabled: !!selectedGw,
  });

  // Hydrate local state when gw data loads
  useEffect(() => {
    if (!gwData) return;
    const map: Record<string, PlayerStats> = {};
    const players: PlayerRow[] = gwData.players || [];
    for (const p of players) map[p.id] = { ...EMPTY_STATS };
    for (const s of gwData.stats || []) {
      map[s.player_id] = {
        minutes_played: s.minutes_played ?? 0,
        goals: s.goals ?? 0,
        assists: s.assists ?? 0,
        clean_sheet: !!s.clean_sheet,
        saves: s.saves ?? 0,
        penalty_saves: s.penalty_saves ?? 0,
        penalty_misses: s.penalty_misses ?? 0,
        goals_conceded: s.goals_conceded ?? 0,
        yellow_cards: s.yellow_cards ?? 0,
        red_cards: s.red_cards ?? 0,
        own_goals: s.own_goals ?? 0,
        man_of_match: !!s.man_of_match,
        advancement_bonus: !!s.advancement_bonus,
        shootout_saves: s.shootout_saves ?? 0,
      };

    }
    setStatsByPlayer(map);
    setDirty(new Set());
  }, [gwData]);

  const players: PlayerRow[] = gwData?.players || [];
  const filtered = useMemo(() => {
    return players.filter((p) => {
      if (positionFilter !== "ALL" && p.position !== positionFilter) return false;
      if (search && !`${p.name} ${p.club}`.toLowerCase().includes(search.toLowerCase())) return false;
      return true;
    });
  }, [players, positionFilter, search]);

  const handleStatChange = (playerId: string, next: PlayerStats) => {
    setStatsByPlayer((prev) => ({ ...prev, [playerId]: next }));
    setDirty((prev) => new Set(prev).add(playerId));
  };

  const handleSaveAll = async () => {
    if (dirty.size === 0) {
      toast.info("No changes to save");
      return;
    }
    setSaving(true);
    try {
      const rows = [...dirty].map((pid) => ({ player_id: pid, ...statsByPlayer[pid] }));
      await adminFetch("bulk-save-player-stats", { gameweek_id: selectedGw, rows });
      toast.success(`Saved stats for ${rows.length} player${rows.length > 1 ? "s" : ""}`);
      setDirty(new Set());
      queryClient.invalidateQueries({ queryKey: ["gw-players", selectedGw] });
    } catch (e: any) {
      toast.error(e.message);
    } finally {
      setSaving(false);
    }
  };

  const handleCsvApply = (rows: { player_id: string; stats: PlayerStats }[]) => {
    setStatsByPlayer((prev) => {
      const next = { ...prev };
      for (const r of rows) next[r.player_id] = r.stats;
      return next;
    });
    setDirty((prev) => {
      const next = new Set(prev);
      for (const r of rows) next.add(r.player_id);
      return next;
    });
    toast.success(`Imported ${rows.length} row${rows.length === 1 ? "" : "s"} — review then save`);
  };

  const selectedGwInfo = gameweeks.find((g: any) => g.id === selectedGw);
  const totalUsedPlayers = players.length;
  const playersWithStats = players.filter((p) => {
    const s = statsByPlayer[p.id];
    return s && (s.minutes_played > 0 || s.goals > 0 || s.assists > 0 || s.clean_sheet);
  }).length;

  return (
    <div>
      <div className="flex items-start justify-between mb-6 gap-4 flex-wrap">
        <div>
          <h1 className="text-xl font-bold">Player Match Stats</h1>
          <p className="text-sm text-muted-foreground mt-1">
            Enter per-player match stats. Points are calculated automatically using the 5Liga rubric.
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={() => setImportOpen(true)} disabled={!selectedGw || players.length === 0}>
            <Upload className="h-4 w-4 mr-1" />
            Import CSV
          </Button>
          <Button onClick={handleSaveAll} disabled={saving || dirty.size === 0}>
            <Save className="h-4 w-4 mr-1" />
            {saving ? "Saving…" : `Save changes${dirty.size ? ` (${dirty.size})` : ""}`}
          </Button>
        </div>
      </div>

      <CsvImportDialog
        open={importOpen}
        onOpenChange={setImportOpen}
        players={players}
        onApply={handleCsvApply}
      />

      <Tabs defaultValue="enter">
        <TabsList>
          <TabsTrigger value="enter">Enter Stats</TabsTrigger>
          <TabsTrigger value="rubric">
            <FileText className="h-3.5 w-3.5 mr-1" /> Rubric
          </TabsTrigger>
        </TabsList>

        <TabsContent value="enter" className="mt-4">
          <div className="flex gap-2 flex-wrap mb-3">
            <Select value={selectedGw} onValueChange={setSelectedGw}>
              <SelectTrigger className="w-[260px]">
                <SelectValue placeholder="Select gameweek" />
              </SelectTrigger>
              <SelectContent>
                {gameweeks.map((gw: any) => (
                  <SelectItem key={gw.id} value={gw.id}>
                    GW{gw.gw_number} — {gw.league} ({gw.status})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={positionFilter} onValueChange={(v) => setPositionFilter(v as any)}>
              <SelectTrigger className="w-[140px]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">All positions</SelectItem>
                <SelectItem value="GK">GK</SelectItem>
                <SelectItem value="DEF">DEF</SelectItem>
                <SelectItem value="MID">MID</SelectItem>
                <SelectItem value="FWD">FWD</SelectItem>
              </SelectContent>
            </Select>
            <div className="relative flex-1 min-w-[200px]">
              <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
              <Input
                placeholder="Search player or club…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="pl-8 h-9"
              />
            </div>
          </div>

          {selectedGwInfo && (
            <div className="flex gap-3 mb-3 text-xs text-muted-foreground">
              <span>{totalUsedPlayers} players used in entries</span>
              <span>·</span>
              <span>{playersWithStats} have stats entered</span>
              {selectedGwInfo.status === "scored" && (
                <Badge variant="secondary" className="ml-2">Already scored — edits won't recompute</Badge>
              )}
            </div>
          )}

          <Card className="overflow-hidden">
            {/* Header row */}
            <div className="grid grid-cols-[minmax(180px,1.4fr)_repeat(10,minmax(60px,1fr))_auto_auto] items-center gap-2 px-3 py-2 border-b bg-muted/40 text-xs font-semibold text-muted-foreground uppercase tracking-wider">
              <div>Player</div>
              {STAT_FIELDS.map((f) => (
                <div key={f.key} className="text-center" title={f.label}>{f.label}</div>
              ))}
              <div className="text-center" title="Clean sheet">CS</div>
              <div className="text-center min-w-[3rem]">Pts</div>
            </div>

            {loadingPlayers ? (
              <div className="p-6 text-center text-sm text-muted-foreground">Loading players…</div>
            ) : filtered.length === 0 ? (
              <div className="p-6 text-center text-sm text-muted-foreground">
                {totalUsedPlayers === 0
                  ? "No entries yet for this gameweek."
                  : "No players match your filters."}
              </div>
            ) : (
              <div className="max-h-[60vh] overflow-y-auto">
                {filtered.map((p) => (
                  <PlayerStatsRow
                    key={p.id}
                    player={p}
                    stats={statsByPlayer[p.id] || EMPTY_STATS}
                    isWc={!!selectedGwInfo?.is_wc}
                    isKnockout={!!selectedGwInfo?.is_wc && selectedGwInfo?.round_type && selectedGwInfo.round_type !== "group_stage"}
                    onChange={(next) => handleStatChange(p.id, next)}
                  />

                ))}
              </div>
            )}
          </Card>
        </TabsContent>

        <TabsContent value="rubric" className="mt-4">
          <Card className="overflow-hidden max-w-2xl">
            <div className="grid grid-cols-[1fr_auto] bg-primary text-primary-foreground px-4 py-2 text-sm font-semibold">
              <div>Action</div>
              <div>Points</div>
            </div>
            {RUBRIC_REFERENCE.map((row, i) => (
              <div
                key={i}
                className={`grid grid-cols-[1fr_auto] px-4 py-2 text-sm border-b last:border-b-0 ${
                  i % 2 === 0 ? "bg-background" : "bg-muted/30"
                }`}
              >
                <div>{row.action}</div>
                <div className="font-mono font-semibold w-12 text-right">{row.points}</div>
              </div>
            ))}
          </Card>
          <p className="text-xs text-muted-foreground mt-3 max-w-2xl">
            Clean sheet only counts for players who played at least 60 minutes. Saves are credited in
            blocks of 3 (1 point per block). Goals conceded penalize GK/DEF in blocks of 2 (-1 per block).
          </p>
        </TabsContent>
      </Tabs>
    </div>
  );
};

export default AdminStats;
