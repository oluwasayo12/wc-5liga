import { useMemo, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Upload, FileText, Download, AlertCircle, CheckCircle2 } from "lucide-react";
import { PlayerStats, EMPTY_STATS, Position } from "@/lib/scoring-rubric";

export interface PlayerLookup {
  id: string;
  name: string;
  club: string;
  position: Position;
}

interface ParsedRow {
  raw: Record<string, string>;
  matchedPlayer?: PlayerLookup;
  stats: PlayerStats;
  error?: string;
}

interface CsvImportDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  players: PlayerLookup[];
  onApply: (rows: { player_id: string; stats: PlayerStats }[]) => void;
}

// Mapping from header aliases (lowercase) to the PlayerStats field key
const HEADER_ALIASES: Record<string, keyof PlayerStats | "player" | "club"> = {
  player: "player",
  name: "player",
  "player name": "player",
  club: "club",
  team: "club",
  min: "minutes_played",
  mins: "minutes_played",
  minutes: "minutes_played",
  minutes_played: "minutes_played",
  g: "goals",
  goal: "goals",
  goals: "goals",
  a: "assists",
  assist: "assists",
  assists: "assists",
  cs: "clean_sheet",
  clean_sheet: "clean_sheet",
  "clean sheet": "clean_sheet",
  saves: "saves",
  sv: "saves",
  pen_save: "penalty_saves",
  "pen save": "penalty_saves",
  penalty_saves: "penalty_saves",
  pen_miss: "penalty_misses",
  "pen miss": "penalty_misses",
  penalty_misses: "penalty_misses",
  gc: "goals_conceded",
  goals_conceded: "goals_conceded",
  "goals conceded": "goals_conceded",
  yc: "yellow_cards",
  yellow: "yellow_cards",
  yellow_cards: "yellow_cards",
  rc: "red_cards",
  red: "red_cards",
  red_cards: "red_cards",
  og: "own_goals",
  own_goals: "own_goals",
  "own goals": "own_goals",
};

const TEMPLATE_CSV = `player,club,min,g,a,cs,saves,pen_save,pen_miss,gc,yc,rc,og
Player Name,Club Name,90,1,0,1,0,0,0,0,0,0,0`;

const splitCsvLine = (line: string): string[] => {
  // Simple CSV split supporting quoted fields with commas
  const result: string[] = [];
  let cur = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === "," && !inQuotes) {
      result.push(cur);
      cur = "";
    } else {
      cur += ch;
    }
  }
  result.push(cur);
  return result.map((s) => s.trim());
};

const parseBool = (v: string): boolean => {
  const t = v.trim().toLowerCase();
  return ["1", "true", "yes", "y", "t"].includes(t);
};

const parseInt0 = (v: string): number => {
  const n = parseInt((v || "").trim(), 10);
  return isNaN(n) ? 0 : Math.max(0, n);
};

const normalize = (s: string) => s.trim().toLowerCase();

const parseCsv = (text: string, players: PlayerLookup[]): ParsedRow[] => {
  // Allow tab-separated for spreadsheet pastes
  const normalized = text.replace(/\r/g, "");
  const lines = normalized.split("\n").filter((l) => l.trim().length > 0);
  if (lines.length < 2) return [];

  const useTab = lines[0].includes("\t") && !lines[0].includes(",");
  const split = (line: string) => (useTab ? line.split("\t").map((s) => s.trim()) : splitCsvLine(line));

  const headers = split(lines[0]).map(normalize);
  const fieldMap: (keyof PlayerStats | "player" | "club" | null)[] = headers.map(
    (h) => HEADER_ALIASES[h] || null,
  );

  // Build player lookup: by name and "name|club"
  const byName = new Map<string, PlayerLookup[]>();
  for (const p of players) {
    const key = normalize(p.name);
    const arr = byName.get(key) || [];
    arr.push(p);
    byName.set(key, arr);
  }

  const rows: ParsedRow[] = [];
  for (let i = 1; i < lines.length; i++) {
    const cells = split(lines[i]);
    const raw: Record<string, string> = {};
    const stats: PlayerStats = { ...EMPTY_STATS };
    let playerName = "";
    let clubName = "";

    for (let c = 0; c < headers.length; c++) {
      raw[headers[c]] = cells[c] ?? "";
      const field = fieldMap[c];
      if (!field) continue;
      const val = cells[c] ?? "";
      if (field === "player") playerName = val;
      else if (field === "club") clubName = val;
      else if (field === "clean_sheet") stats.clean_sheet = parseBool(val);
      else (stats as any)[field] = parseInt0(val);
    }

    if (!playerName) {
      rows.push({ raw, stats, error: "Missing player name" });
      continue;
    }

    const candidates = byName.get(normalize(playerName)) || [];
    let matched: PlayerLookup | undefined;
    if (candidates.length === 1) {
      matched = candidates[0];
    } else if (candidates.length > 1 && clubName) {
      matched = candidates.find((p) => normalize(p.club) === normalize(clubName));
    }

    rows.push({
      raw,
      stats,
      matchedPlayer: matched,
      error: !matched
        ? candidates.length === 0
          ? `No player matches "${playerName}"`
          : `Multiple players named "${playerName}" — add club column to disambiguate`
        : undefined,
    });
  }

  return rows;
};

const CsvImportDialog = ({ open, onOpenChange, players, onApply }: CsvImportDialogProps) => {
  const [text, setText] = useState("");
  const [tab, setTab] = useState("paste");

  const parsed = useMemo(() => (text.trim() ? parseCsv(text, players) : []), [text, players]);

  const validRows = parsed.filter((r) => r.matchedPlayer && !r.error);
  const errorRows = parsed.filter((r) => r.error);

  const handleFile = async (file: File) => {
    const content = await file.text();
    setText(content);
    setTab("paste");
  };

  const handleDownloadTemplate = () => {
    const blob = new Blob([TEMPLATE_CSV], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "match-stats-template.csv";
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleApply = () => {
    const payload = validRows.map((r) => ({
      player_id: r.matchedPlayer!.id,
      stats: r.stats,
    }));
    onApply(payload);
    setText("");
    onOpenChange(false);
  };

  const handleClose = (next: boolean) => {
    if (!next) setText("");
    onOpenChange(next);
  };

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent className="max-w-3xl max-h-[90vh] flex flex-col">
        <DialogHeader>
          <DialogTitle>Import Stats from CSV</DialogTitle>
          <DialogDescription>
            Paste rows from a spreadsheet or upload a CSV. Players are matched by name (and club when there are duplicates).
          </DialogDescription>
        </DialogHeader>

        <Tabs value={tab} onValueChange={setTab} className="flex-1 overflow-hidden flex flex-col">
          <TabsList>
            <TabsTrigger value="paste">
              <FileText className="h-3.5 w-3.5 mr-1" /> Paste / Upload
            </TabsTrigger>
            <TabsTrigger value="preview" disabled={parsed.length === 0}>
              Preview {parsed.length > 0 && `(${parsed.length})`}
            </TabsTrigger>
          </TabsList>

          <TabsContent value="paste" className="flex-1 overflow-auto space-y-3 mt-3">
            <div className="flex items-center gap-2 flex-wrap">
              <Button variant="outline" size="sm" asChild>
                <label className="cursor-pointer">
                  <Upload className="h-3.5 w-3.5 mr-1" />
                  Upload CSV
                  <input
                    type="file"
                    accept=".csv,text/csv"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) handleFile(f);
                      e.target.value = "";
                    }}
                  />
                </label>
              </Button>
              <Button variant="outline" size="sm" onClick={handleDownloadTemplate}>
                <Download className="h-3.5 w-3.5 mr-1" />
                Download template
              </Button>
            </div>

            <Textarea
              placeholder={`Paste CSV or tab-separated data here. First row must be headers.\n\nExample:\n${TEMPLATE_CSV}`}
              value={text}
              onChange={(e) => setText(e.target.value)}
              className="min-h-[200px] font-mono text-xs"
            />

            <Alert>
              <AlertCircle className="h-4 w-4" />
              <AlertDescription className="text-xs">
                Recognized headers: <code>player</code>, <code>club</code>, <code>min</code>, <code>g</code>, <code>a</code>,{" "}
                <code>cs</code>, <code>saves</code>, <code>pen_save</code>, <code>pen_miss</code>, <code>gc</code>,{" "}
                <code>yc</code>, <code>rc</code>, <code>og</code>. Clean sheet accepts 1/0, true/false, yes/no.
              </AlertDescription>
            </Alert>

            {parsed.length > 0 && (
              <div className="flex gap-2 text-sm">
                <Badge variant="default" className="gap-1">
                  <CheckCircle2 className="h-3 w-3" />
                  {validRows.length} ready
                </Badge>
                {errorRows.length > 0 && (
                  <Badge variant="destructive" className="gap-1">
                    <AlertCircle className="h-3 w-3" />
                    {errorRows.length} with errors
                  </Badge>
                )}
                <Button variant="link" size="sm" className="h-auto p-0 ml-auto" onClick={() => setTab("preview")}>
                  View preview →
                </Button>
              </div>
            )}
          </TabsContent>

          <TabsContent value="preview" className="flex-1 overflow-auto mt-3">
            {parsed.length === 0 ? (
              <p className="text-sm text-muted-foreground">No data parsed yet.</p>
            ) : (
              <div className="space-y-1 text-xs">
                {parsed.map((r, i) => (
                  <div
                    key={i}
                    className={`flex items-start gap-2 p-2 rounded border ${
                      r.error ? "border-destructive/40 bg-destructive/5" : "border-border bg-muted/30"
                    }`}
                  >
                    <div className="mt-0.5">
                      {r.error ? (
                        <AlertCircle className="h-3.5 w-3.5 text-destructive" />
                      ) : (
                        <CheckCircle2 className="h-3.5 w-3.5 text-primary" />
                      )}
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="font-medium">
                        {r.matchedPlayer
                          ? `${r.matchedPlayer.name} · ${r.matchedPlayer.position} · ${r.matchedPlayer.club}`
                          : r.raw.player || r.raw.name || "(no name)"}
                      </p>
                      {r.error ? (
                        <p className="text-destructive">{r.error}</p>
                      ) : (
                        <p className="text-muted-foreground font-mono">
                          {r.stats.minutes_played}'  G{r.stats.goals}  A{r.stats.assists}
                          {r.stats.clean_sheet ? "  CS" : ""}
                          {r.stats.saves ? `  Sv${r.stats.saves}` : ""}
                          {r.stats.yellow_cards ? `  YC${r.stats.yellow_cards}` : ""}
                          {r.stats.red_cards ? `  RC${r.stats.red_cards}` : ""}
                          {r.stats.goals_conceded ? `  GC${r.stats.goals_conceded}` : ""}
                          {r.stats.own_goals ? `  OG${r.stats.own_goals}` : ""}
                        </p>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </TabsContent>
        </Tabs>

        <DialogFooter>
          <Button variant="outline" onClick={() => handleClose(false)}>
            Cancel
          </Button>
          <Button onClick={handleApply} disabled={validRows.length === 0}>
            Apply {validRows.length} row{validRows.length === 1 ? "" : "s"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

export default CsvImportDialog;
