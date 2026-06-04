import { Player, Gameweek, MAX_TEAM_SIZE } from "@/lib/team-types";
import { getTeamValidation, isTeamComplete } from "@/lib/team-rules";
import PositionBadge from "./PositionBadge";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { X, Clock, AlertTriangle, Lock, Wallet, Plus } from "lucide-react";
import { useEffect, useState, useMemo } from "react";

interface TeamPanelProps {
  team: Player[];
  gameweek: Gameweek | null;
  onRemove: (playerId: string) => void;
  onSubmit: () => void;
  entryCount: number;
  deadlinePassed?: boolean;
  walletBalance?: number;
  onTopUp?: () => void;
  isWc?: boolean;
  nationLimit?: number;
  flagMap?: Record<string, string | null>;
}

function useCountdown(deadline: string | undefined) {
  const [timeLeft, setTimeLeft] = useState("");

  useEffect(() => {
    if (!deadline) return;
    const tick = () => {
      const diff = new Date(deadline).getTime() - Date.now();
      if (diff <= 0) { setTimeLeft("Deadline passed"); return; }
      const d = Math.floor(diff / 86400000);
      const h = Math.floor((diff % 86400000) / 3600000);
      const m = Math.floor((diff % 3600000) / 60000);
      const s = Math.floor((diff % 60000) / 1000);
      setTimeLeft(`${d}d ${h}h ${m}m ${s}s`);
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [deadline]);

  return timeLeft;
}

const TeamPanel = ({ team, gameweek, onRemove, onSubmit, entryCount, deadlinePassed, walletBalance, onTopUp, isWc, nationLimit, flagMap }: TeamPanelProps) => {
  const countdown = useCountdown(gameweek?.deadline);
  const errors = getTeamValidation(team, { isWc, nationLimit });
  const complete = isTeamComplete(team, { isWc, nationLimit });

  const gk = team.find((p) => p.position === "GK");
  const outfield = team.filter((p) => p.position !== "GK");

  const slots: (Player | null)[] = [
    gk || null,
    ...Array.from({ length: 4 }, (_, i) => outfield[i] || null),
  ];

  const submitDisabled = !complete || deadlinePassed || entryCount >= 10;

  const nationBreakdown = useMemo(() => {
    if (!isWc) return [];
    const counts = new Map<string, number>();
    for (const p of team) {
      if (!p.nationality) continue;
      counts.set(p.nationality, (counts.get(p.nationality) ?? 0) + 1);
    }
    return [...counts.entries()].sort((a, b) => b[1] - a[1]);
  }, [team, isWc]);

  return (
    <div className="flex flex-col h-full">
      {/* Header */}
      <div className="mb-4">
        {gameweek ? (
          <>
            <h2 className="text-lg font-bold">
              {isWc ? "Match Day" : "GW"}{gameweek.gw_number} — {isWc ? "World Cup 2026" : gameweek.league}
            </h2>
            <div className="flex items-center gap-1.5 text-sm text-muted-foreground mt-1">
              <Clock className="h-3.5 w-3.5" />
              <span>{countdown}</span>
            </div>
          </>
        ) : (
          <h2 className="text-lg font-bold">My Team</h2>
        )}
      </div>

      {/* Deadline passed */}
      {deadlinePassed && gameweek && (
        <div className="bg-muted border rounded-md p-3 mb-4 text-sm flex items-start gap-2">
          <Lock className="h-4 w-4 mt-0.5 shrink-0 text-muted-foreground" />
          <span>{isWc ? "Match Day" : "GW"}{gameweek.gw_number} is closed.</span>
        </div>
      )}

      {/* Entry cap reached */}
      {entryCount >= 10 && (
        <div className="bg-destructive/10 border border-destructive/30 text-destructive rounded-md p-3 mb-4 text-sm flex items-start gap-2">
          <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0" />
          <span>You've reached your 10-entry limit for this {isWc ? "match day" : "gameweek"}.</span>
        </div>
      )}

      {/* Validation errors */}
      {errors.length > 0 && (
        <div className="bg-destructive/10 border border-destructive/30 text-destructive rounded-md p-3 mb-4 text-sm flex items-start gap-2">
          <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0" />
          <div>{errors.map((e, i) => <p key={i}>{e}</p>)}</div>
        </div>
      )}

      {/* Slots */}
      <div className="space-y-2 flex-1">
        {slots.map((player, i) => {
          const label = i === 0 ? "GK" : `Outfield ${i}`;
          return player ? (
            <div key={player.id} className="flex items-center justify-between p-3 rounded-md border bg-background">
              <div className="flex items-center gap-3 min-w-0">
                <PositionBadge position={player.position} />
                <div className="min-w-0">
                  <p className="font-medium text-sm truncate flex items-center gap-1.5">
                    {isWc && player.nationality && flagMap?.[player.nationality] && (
                      <span aria-hidden>{flagMap[player.nationality]}</span>
                    )}
                    {player.name}
                  </p>
                  <p className="text-xs text-muted-foreground">{isWc ? (player.nationality ?? player.club) : player.club}</p>
                </div>
              </div>
              <button onClick={() => onRemove(player.id)} className="p-1 rounded hover:bg-muted text-muted-foreground hover:text-destructive transition-colors">
                <X className="h-4 w-4" />
              </button>
            </div>
          ) : (
            <div key={`empty-${i}`} className="flex items-center justify-center p-3 rounded-md border-2 border-dashed border-border text-sm text-muted-foreground">
              {label}
            </div>
          );
        })}
      </div>

      {/* Nation breakdown (WC only) */}
      {isWc && nationBreakdown.length > 0 && (
        <div className="mt-3 p-2 rounded-md bg-muted/50 flex flex-wrap gap-1.5 text-xs">
          {nationBreakdown.map(([nation, count]) => (
            <span key={nation} className="px-2 py-1 rounded bg-background border font-medium">
              {flagMap?.[nation] ?? ""} {nation} ×{count}
            </span>
          ))}
        </div>
      )}

      {/* Footer */}
      <div className="mt-6 space-y-3">
        {walletBalance !== undefined && (
          <div className={`flex items-center justify-between px-3 py-2 rounded-md border text-sm ${
            walletBalance < 100 ? "bg-destructive/10 border-destructive/30 text-destructive" : "bg-muted/50"
          }`}>
            <span className="flex items-center gap-1.5">
              <Wallet className="h-3.5 w-3.5" />
              Balance
            </span>
            <span className="font-bold">₦{Number(walletBalance).toLocaleString()}</span>
          </div>
        )}
        {walletBalance !== undefined && walletBalance < 100 && onTopUp && (
          <Button variant="outline" size="sm" className="w-full border-primary text-primary hover:bg-primary/10" onClick={onTopUp}>
            <Plus className="h-3.5 w-3.5 mr-1.5" />
            Top up to submit entry
          </Button>
        )}
        <Badge variant="secondary" className="w-full justify-center py-1.5 text-sm">
          ₦100 per entry
        </Badge>

        <Button className="w-full" size="lg" disabled={submitDisabled} onClick={onSubmit}>
          Submit Team ({team.length}/{MAX_TEAM_SIZE})
        </Button>

        <p className="text-center text-xs text-muted-foreground">
          {entryCount >= 10 ? "Entry limit reached" : `Add another entry (${entryCount}/10 used)`}
        </p>
      </div>
    </div>
  );
};

export default TeamPanel;
