import { Player } from "@/lib/team-types";
import { formatDeadline, formatPhoneDisplay } from "@/lib/terminal-format";

interface WcContext {
  matchDayNumber: number;
  matchDayDate?: string | null;
  fixtureSummary?: string | null;
  nationLimit: number;
  prizePool: number;
  nationByPlayerId?: Record<string, { name?: string | null; flag?: string | null }>;
}

interface ReceiptProps {
  agentName: string;
  deviceId: string;
  ticketNumber: string;
  customerPhone: string;
  league: string;
  gwNumber: number;
  deadline: string;
  players: Player[];
  wc?: WcContext;
}

const POSITION_ORDER: Record<string, number> = { GK: 0, DEF: 1, MID: 2, FWD: 3 };

const surnameOf = (name: string) => name.trim().split(/\s+/).slice(-1)[0] || name;

export const ReceiptPrint = ({
  agentName,
  deviceId,
  ticketNumber,
  customerPhone,
  league,
  gwNumber,
  deadline,
  players,
  wc,
}: ReceiptProps) => {
  const sorted = [...players].sort(
    (a, b) =>
      (POSITION_ORDER[a.position] ?? 9) - (POSITION_ORDER[b.position] ?? 9) ||
      a.name.localeCompare(b.name),
  );

  if (wc) {
    return (
      <div id="terminal-receipt" aria-hidden>
        <div className="r-center r-bold r-title">5LIGA</div>
        <div className="r-center r-bold">WORLD CUP 2026</div>
        <div className="r-center r-bold">
          MATCH DAY {wc.matchDayNumber} — {wc.matchDayDate || ""}
        </div>
        <div className="r-rule" />
        <div><strong>TICKET:</strong> {ticketNumber}</div>
        {wc.fixtureSummary && (
          <div><strong>TODAY'S MATCHES:</strong> {wc.fixtureSummary}</div>
        )}
        <div><strong>CUSTOMER:</strong> {formatPhoneDisplay(customerPhone)}</div>
        <div>
          <strong>DATE:</strong>{" "}
          {new Date().toLocaleString("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: false })}
        </div>
        <div><strong>AGENT:</strong> {agentName}</div>
        <div><strong>DEVICE:</strong> {deviceId}</div>
        <div className="r-rule" />
        <div className="r-bold">TEAM:</div>
        {sorted.map((p) => {
          const nat = wc.nationByPlayerId?.[p.id];
          const flag = nat?.flag || "";
          const nation = nat?.name || (p as any).nationality || "";
          return (
            <div key={p.id} className="r-row">
              <span className="r-bold">{p.position}</span>
              <span>{surnameOf(p.name)}</span>
              <span>({nation}{flag ? ` ${flag}` : ""})</span>
            </div>
          );
        })}
        <div className="r-rule" />
        <div><strong>NATION LIMIT:</strong> MAX {wc.nationLimit} PER NATION</div>
        <div><strong>DAILY PRIZE POOL:</strong> N{wc.prizePool.toLocaleString()}</div>
        <div><strong>DEADLINE:</strong> {formatDeadline(deadline)}</div>
        <div className="r-rule" />
        <div className="r-center r-small">Check: 5liga.com</div>
        <div className="r-rule" />
        <div className="r-center r-bold" style={{ letterSpacing: 4, fontSize: "13pt" }}>
          *{ticketNumber}*
        </div>
      </div>
    );
  }

  return (
    <div id="terminal-receipt" aria-hidden>
      <div className="r-center r-bold r-title">5LIGA</div>
      <div className="r-center r-bold">{league} GAMEWEEK {gwNumber}</div>
      <div className="r-rule" />
      <div><strong>TICKET:</strong> {ticketNumber}</div>
      <div><strong>CUSTOMER:</strong> {formatPhoneDisplay(customerPhone)}</div>
      <div>
        <strong>DATE:</strong>{" "}
        {new Date().toLocaleString("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: false })}
      </div>
      <div><strong>AGENT:</strong> {agentName}</div>
      <div><strong>DEVICE:</strong> {deviceId}</div>
      <div className="r-rule" />
      <div className="r-bold">TEAM SELECTION:</div>
      {sorted.map((p) => (
        <div key={p.id} className="r-row">
          <span className="r-bold">{p.position}</span>
          <span>{p.name}</span>
          <span>{p.club}</span>
        </div>
      ))}
      <div className="r-rule" />
      <div><strong>ENTRY FEE:</strong> N100</div>
      <div><strong>LEAGUE:</strong> {league} GW{gwNumber}</div>
      <div><strong>DEADLINE:</strong> {formatDeadline(deadline)}</div>
      <div className="r-rule" />
      <div className="r-center r-small">Check results: 5liga.com</div>
      <div className="r-center r-small">SMS 5LIGA to 40404</div>
      <div className="r-rule" />
      <div className="r-center r-bold" style={{ letterSpacing: 4, fontSize: "13pt" }}>
        *{ticketNumber}*
      </div>
    </div>
  );
};
