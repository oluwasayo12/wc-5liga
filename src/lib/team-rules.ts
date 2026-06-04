import { Player, Position, MAX_GK, MAX_OUTFIELD } from "@/lib/team-types";

export interface TeamRuleOpts {
  isWc?: boolean;
  nationLimit?: number; // applied only when isWc
}

export function canAddPlayer(
  player: Player,
  team: Player[],
  opts: TeamRuleOpts = {}
): { allowed: boolean; reason?: string } {
  const pos = player.position as Position;
  const { isWc = false, nationLimit = 1 } = opts;

  if (team.find((p) => p.id === player.id)) {
    return { allowed: false, reason: "Already in team" };
  }

  if (isWc) {
    // Eliminated nation
    if (player.is_eliminated) {
      return { allowed: false, reason: "Eliminated" };
    }
    const nation = player.nationality;
    if (nation) {
      const fromNation = team.filter((p) => p.nationality === nation).length;
      if (fromNation >= nationLimit) {
        return { allowed: false, reason: `Max ${nationLimit} from ${nation} already selected` };
      }
    }
  } else {
    // Club rule (EPL / La Liga)
    if (team.find((p) => p.club === player.club)) {
      return { allowed: false, reason: "Max 1 player per club" };
    }
  }

  if (pos === "GK" && team.filter((p) => p.position === "GK").length >= MAX_GK) {
    return { allowed: false, reason: "GK slot filled" };
  }

  if (pos !== "GK" && team.filter((p) => p.position !== "GK").length >= MAX_OUTFIELD) {
    return { allowed: false, reason: "All outfield slots full" };
  }

  return { allowed: true };
}

export function getTeamValidation(team: Player[], opts: TeamRuleOpts = {}): string[] {
  const errors: string[] = [];
  const { isWc = false, nationLimit = 1 } = opts;

  if (isWc) {
    const nationCounts = new Map<string, number>();
    for (const p of team) {
      if (!p.nationality) continue;
      nationCounts.set(p.nationality, (nationCounts.get(p.nationality) ?? 0) + 1);
    }
    const overLimit = [...nationCounts.entries()].filter(([, n]) => n > nationLimit);
    if (overLimit.length > 0) {
      errors.push(`Max ${nationLimit} per nation. Over: ${overLimit.map(([n]) => n).join(", ")}`);
    }
    if (team.some((p) => p.is_eliminated)) {
      errors.push("Team contains eliminated player(s)");
    }
  } else {
    const clubs = team.map((p) => p.club);
    const duplicateClubs = clubs.filter((c, i) => clubs.indexOf(c) !== i);
    if (duplicateClubs.length > 0) {
      errors.push(`Duplicate club detected: ${[...new Set(duplicateClubs)].join(", ")}`);
    }
  }

  const gkCount = team.filter((p) => p.position === "GK").length;
  if (team.length === 5 && gkCount !== 1) {
    errors.push("Exactly 1 GK required");
  }
  return errors;
}

export function isTeamComplete(team: Player[], opts: TeamRuleOpts = {}): boolean {
  return team.length === 5 && getTeamValidation(team, opts).length === 0;
}
