// Error codes shared across SMS, USSD, terminal, and web flows.
// Existing E1–E5 codes are documented in the legacy ops handbook;
// these additions cover the World Cup 2026 module.

export const E1_INVALID_FORMAT = "E1: Invalid format. Please check your entry and try again.";
export const E2_PLAYER_NOT_FOUND = "E2: Player not found. Please check the spelling.";
export const E3_DUPLICATE_PLAYER = "E3: Duplicate player selected.";
export const E4_INVALID_POSITION = "E4: Invalid position for this player.";
export const E5_TEAM_FULL = "E5: Your team is already full.";

export const WC_ERROR_CODES = {
  E6_NATION_LIMIT: (nationLimit: number, nation: string) =>
    `E6-WC: 5Liga: Max ${nationLimit} players from ${nation} allowed this round.`,
  E7_ELIMINATED_NATION: (playerName: string) =>
    `E7-WC: 5Liga: ${playerName} plays for an eliminated nation and cannot be selected.`,
  E8_WC_INACTIVE: () =>
    `E8-WC: 5Liga: World Cup module not active. EPL and La Liga are available.`,
} as const;
