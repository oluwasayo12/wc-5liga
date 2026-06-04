import { Gameweek, WCMatchDayConfig } from "@/lib/team-types";
import { Clock, Trophy, Star } from "lucide-react";
import { useEffect, useState } from "react";

interface Props {
  gameweek: Gameweek;
  config: WCMatchDayConfig | null;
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

const WcMatchDayBanner = ({ gameweek, config }: Props) => {
  const countdown = useCountdownCompact(gameweek.deadline);
  const matchDayNumber = config?.match_day_number ?? gameweek.gw_number;
  const dateStr = gameweek.match_day_date
    ? new Date(gameweek.match_day_date).toLocaleDateString("en-NG", { weekday: "long", month: "long", day: "numeric" })
    : null;
  const nationLimit = gameweek.nation_limit ?? config?.nation_limit ?? 2;
  const isLateRound = nationLimit >= 3;
  const prizePool = config?.prize_pool ?? 500000;

  return (
    <div className="mb-4 rounded-lg border-2 border-[#E6A800]/40 bg-gradient-to-br from-[#E6A800]/10 via-background to-background p-4">
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <Star className="h-4 w-4 fill-[#E6A800] text-[#E6A800]" />
            <h3 className="text-base font-bold">
              Match Day {matchDayNumber}
              {dateStr && <span className="font-normal text-muted-foreground"> — {dateStr}</span>}
            </h3>
          </div>
          {config?.match_day_label && (
            <p className="text-xs text-muted-foreground mt-0.5">{config.match_day_label}</p>
          )}
        </div>
        <div className="flex items-center gap-1.5 text-sm font-medium px-3 py-1.5 rounded-full bg-[#E6A800] text-white">
          <Clock className="h-3.5 w-3.5" />
          {countdown}
        </div>
      </div>

      {config?.fixture_summary && (
        <p className="mt-3 text-sm text-foreground/80">{config.fixture_summary}</p>
      )}

      <div className="mt-3 flex flex-wrap gap-2">
        <span className="inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-1 rounded-full bg-[#E6A800]/15 text-[#0D3B6E] border border-[#E6A800]/30">
          Max {nationLimit} per nation{isLateRound ? " — Semi-finals" : ""}
        </span>
        <span className="inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-1 rounded-full bg-primary/10 text-primary border border-primary/20">
          <Trophy className="h-3 w-3" />
          Daily prize pool: ₦{Number(prizePool).toLocaleString()}
        </span>
      </div>
    </div>
  );
};

export default WcMatchDayBanner;
