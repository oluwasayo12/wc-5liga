import { Player } from "@/lib/team-types";
import { canAddPlayer } from "@/lib/team-rules";
import PositionBadge from "./PositionBadge";
import { Button } from "@/components/ui/button";
import { Plus, X } from "lucide-react";

interface PlayerCardProps {
  player: Player;
  team: Player[];
  onAdd: (player: Player) => void;
  onRemove: (playerId: string) => void;
  isWc?: boolean;
  nationLimit?: number;
  flagMap?: Record<string, string | null>;
}

const PlayerCard = ({ player, team, onAdd, onRemove, isWc, nationLimit, flagMap }: PlayerCardProps) => {
  const inTeam = team.some((p) => p.id === player.id);
  const { allowed, reason } = canAddPlayer(player, team, { isWc, nationLimit });
  const disabled = !inTeam && !allowed;
  const eliminated = !!(isWc && player.is_eliminated);
  const flag = isWc && player.nationality ? flagMap?.[player.nationality] : undefined;

  return (
    <div
      className={`flex items-center justify-between p-3 rounded-md border transition-colors min-h-[56px] ${
        eliminated
          ? "opacity-40 bg-muted/40 grayscale"
          : inTeam
          ? "bg-primary/5 border-primary/30"
          : disabled
          ? "opacity-50 bg-muted/50"
          : "bg-background hover:bg-muted/30"
      }`}
    >
      <div className="flex items-center gap-3 min-w-0">
        <PositionBadge position={player.position} />
        <div className="min-w-0">
          <p className="font-medium text-sm truncate">{player.name}</p>
          <p className="text-xs text-muted-foreground truncate">
            {isWc ? (
              <span className="flex items-center gap-1">
                {flag && <span aria-hidden>{flag}</span>}
                <span className="font-bold uppercase tracking-wide">{player.nationality ?? "—"}</span>
                <span className="opacity-60">· {player.club}</span>
              </span>
            ) : (
              player.club
            )}
          </p>
        </div>
      </div>

      {eliminated ? (
        <span className="shrink-0 text-xs font-semibold text-muted-foreground px-2 py-1 rounded bg-muted">
          Eliminated
        </span>
      ) : inTeam ? (
        <Button size="sm" variant="ghost" className="shrink-0 text-destructive hover:text-destructive min-h-[44px] min-w-[44px]" onClick={() => onRemove(player.id)}>
          <X className="h-4 w-4 mr-1" /> Remove
        </Button>
      ) : (
        <Button size="sm" variant="ghost" className="shrink-0 min-h-[44px] min-w-[44px]" disabled={disabled} onClick={() => onAdd(player)} title={reason}>
          {disabled ? (
            <span className="text-xs text-muted-foreground">{reason}</span>
          ) : (
            <>
              <Plus className="h-4 w-4 mr-1" /> Add
            </>
          )}
        </Button>
      )}
    </div>
  );
};

export default PlayerCard;
