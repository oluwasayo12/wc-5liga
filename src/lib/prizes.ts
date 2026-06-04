// Shared prize structure for 5Liga gameweeks
// Top 30 ranks win prizes per gameweek
export const PRIZE_BY_RANK: Record<number, number> = (() => {
  const map: Record<number, number> = { 1: 100000, 2: 75000, 3: 50000 };
  for (let i = 4; i <= 10; i++) map[i] = 10000;
  for (let i = 11; i <= 20; i++) map[i] = 5000;
  for (let i = 21; i <= 30; i++) map[i] = 1000;
  return map;
})();

export const prizeForRank = (rank: number | null | undefined): number =>
  rank == null ? 0 : PRIZE_BY_RANK[rank] ?? 0;

export const formatNGN = (n: number): string =>
  `₦${Number(n || 0).toLocaleString("en-NG", { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`;

export const maskPhone = (p?: string | null): string => {
  if (!p) return "—";
  const d = p.replace(/\D/g, "");
  if (d.length < 7) return p;
  return `${d.slice(0, 4)}***${d.slice(-4)}`;
};
