import { useEffect, useMemo, useRef, useState } from "react";
import { Navigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { useTerminalSession } from "@/hooks/use-terminal";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Loader2, Lock, LogOut, Wallet, AlertTriangle, Minus, Plus, Printer, ArrowLeft, MessageSquare } from "lucide-react";
import { Player } from "@/lib/team-types";
import { NumericKeypad } from "@/components/terminal/NumericKeypad";
import { TerminalPlayerPicker } from "@/components/terminal/TerminalPlayerPicker";
import { ReceiptPrint } from "@/components/terminal/ReceiptPrint";
import { formatNGN, formatPhoneDisplay, isValidNigerianPhone, timeUntil, maskPhone } from "@/lib/terminal-format";
import { toast } from "@/hooks/use-toast";
import "@/styles/terminal-print.css";

import { isInWcWindow, WC_LEAGUE } from "@/lib/team-types";
import { useQuery } from "@tanstack/react-query";

type League = "EPL" | "La Liga" | typeof WC_LEAGUE;

type CustomerSession = {
  id: string;
  league: League;
  gameweek_id: string;
  gw_number: number;
  deadline: string;
  credits_purchased: number;
  credits_used: number;
  is_wc?: boolean;
  match_day_date?: string | null;
  round_type?: string | null;
  nation_limit?: number;
  fixture_summary?: string | null;
  prize_pool?: number;
};

type LastTicket = {
  ticketNumber: string;
  players: Player[];
  smsBody: string;
  wcNations?: Record<string, { name?: string | null; flag?: string | null }>;
};

type Step =
  | "control"            // agent control panel
  | "phone"              // customer enters phone
  | "league_confirm"     // confirm league + show GW
  | "pick"               // select 5 players
  | "review"             // confirm before submit
  | "submitted"          // last ticket OK, ask continue
  | "session_complete";  // session ended

const Header = ({
  business,
  agentCode,
  deviceId,
  wallet,
  onLock,
}: {
  business: string;
  agentCode: string;
  deviceId: string;
  wallet: number;
  onLock: () => void;
}) => {
  const [now, setNow] = useState(new Date());
  useEffect(() => {
    const i = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(i);
  }, []);
  return (
    <header className="bg-accent text-accent-foreground print:hidden">
      <div className="px-4 sm:px-6 py-3 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <div className="h-10 w-10 rounded-lg bg-primary text-primary-foreground flex items-center justify-center font-bold text-lg">
            5L
          </div>
          <div className="min-w-0">
            <p className="font-semibold leading-tight truncate">{business}</p>
            <p className="text-xs opacity-80 truncate">
              {agentCode} · {deviceId}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-4 sm:gap-6">
          <div className="hidden sm:block text-right">
            <p className="text-xs opacity-70 leading-tight">Time</p>
            <p className="font-mono">{now.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}</p>
          </div>
          <div className="text-right">
            <p className="text-xs opacity-70 leading-tight">Wallet</p>
            <p className="font-bold text-lg">{formatNGN(wallet)}</p>
          </div>
          <Button size="lg" variant="secondary" onClick={onLock}>
            <Lock className="h-5 w-5" /> Lock
          </Button>
        </div>
      </div>
    </header>
  );
};

/* ---------------- Agent control panel ---------------- */
const ControlPanel = ({
  wallet,
  onStart,
  starting,
}: {
  wallet: number;
  onStart: (creds: number, league: League) => Promise<void>;
  starting: boolean;
}) => {
  const [credits, setCredits] = useState(1);
  const [league, setLeague] = useState<League>("EPL");
  const cost = credits * 100;
  const canStart = wallet >= cost;

  const { data: wcOpen } = useQuery({
    queryKey: ["terminal-wc-open"],
    queryFn: async () => {
      if (!isInWcWindow()) return null;
      const { data } = await supabase
        .from("gameweeks")
        .select("id, gw_number, match_day_date")
        .eq("is_wc", true)
        .eq("status", "open")
        .gt("deadline", new Date().toISOString())
        .order("deadline", { ascending: true })
        .limit(1)
        .maybeSingle();
      return data;
    },
    staleTime: 60_000,
  });

  const wcAvailable = !!wcOpen;
  const leagues: { id: League; label: string; gold?: boolean }[] = [
    { id: "EPL", label: "EPL" },
    { id: "La Liga", label: "La Liga" },
    ...(wcAvailable ? [{ id: WC_LEAGUE as League, label: "World Cup 2026 ★", gold: true }] : []),
  ];

  return (
    <div className="max-w-3xl mx-auto p-6 sm:p-10 space-y-6">
      <div className="text-center space-y-1">
        <h2 className="text-2xl font-bold">Agent Control Panel</h2>
        <p className="text-muted-foreground">Set up the next customer's session, then hand the screen over.</p>
      </div>

      <div className="bg-card border-2 rounded-xl p-6 space-y-6">
        <div>
          <p className="text-sm font-medium text-muted-foreground mb-3">Credits for this customer</p>
          <div className="flex items-center justify-center gap-6">
            <Button
              size="icon"
              variant="outline"
              className="h-16 w-16 rounded-full"
              onClick={() => setCredits((c) => Math.max(1, c - 1))}
              disabled={credits <= 1}
              aria-label="Decrease credits"
            >
              <Minus className="!h-7 !w-7" />
            </Button>
            <div className="text-center">
              <p className="text-6xl font-bold tabular-nums">{credits}</p>
              <p className="text-sm text-muted-foreground">{formatNGN(cost)}</p>
            </div>
            <Button
              size="icon"
              variant="outline"
              className="h-16 w-16 rounded-full"
              onClick={() => setCredits((c) => Math.min(10, c + 1))}
              disabled={credits >= 10}
              aria-label="Increase credits"
            >
              <Plus className="!h-7 !w-7" />
            </Button>
          </div>
        </div>

        <div>
          <p className="text-sm font-medium text-muted-foreground mb-3">League</p>
          <div className={`grid gap-3 ${leagues.length === 3 ? "grid-cols-3" : "grid-cols-2"}`}>
            {leagues.map((l) => {
              const active = league === l.id;
              return (
                <Button
                  key={l.id}
                  size="lg"
                  variant={active ? "default" : "outline"}
                  className={`h-16 text-lg font-semibold ${l.gold ? (active ? "bg-amber-500 hover:bg-amber-500/90 text-black border-amber-500" : "border-amber-500 text-amber-600 hover:bg-amber-50") : ""}`}
                  onClick={() => setLeague(l.id)}
                >
                  {l.label}
                </Button>
              );
            })}
          </div>
          {wcAvailable && league === WC_LEAGUE && wcOpen && (
            <p className="mt-2 text-center text-sm text-amber-600 font-medium">
              Today: Match Day {wcOpen.gw_number} — {wcOpen.match_day_date}
            </p>
          )}
        </div>

        {!canStart && (
          <Alert variant="destructive">
            <AlertDescription>
              Wallet balance ({formatNGN(wallet)}) is below required {formatNGN(cost)}. Top up via the Agent Dashboard.
            </AlertDescription>
          </Alert>
        )}

        <Button
          size="lg"
          className="w-full h-16 text-lg"
          disabled={!canStart || starting}
          onClick={() => onStart(credits, league)}
        >
          {starting ? <Loader2 className="h-5 w-5 animate-spin" /> : "Start Customer Session →"}
        </Button>
      </div>
    </div>
  );
};

/* ---------------- Phone keypad step ---------------- */
const PhoneStep = ({
  initial,
  creditsRemaining,
  onContinue,
  onBack,
}: {
  initial: string;
  creditsRemaining: number;
  onContinue: (phone: string) => void;
  onBack: () => void;
}) => {
  const [phone, setPhone] = useState(initial);
  const valid = isValidNigerianPhone(phone);
  return (
    <div className="max-w-2xl mx-auto p-6 space-y-6">
      <div className="flex items-start justify-between">
        <Button variant="ghost" size="lg" onClick={onBack}>
          <ArrowLeft className="h-5 w-5" /> Back
        </Button>
        <div className="bg-primary text-primary-foreground rounded-full px-4 py-1.5 text-sm font-bold">
          Credits: {creditsRemaining}
        </div>
      </div>

      <div className="text-center space-y-2">
        <h2 className="text-3xl font-bold">Enter your phone number</h2>
        <p className="text-muted-foreground">We'll send your ticket details by SMS.</p>
      </div>

      <div className="bg-card border-2 rounded-xl p-6 text-center">
        <p className="text-xs text-muted-foreground mb-2">+234</p>
        <p className="text-4xl font-mono font-bold min-h-[3rem] tracking-wider">
          {phone ? formatPhoneDisplay(phone) : <span className="text-muted-foreground/40">0000 000 0000</span>}
        </p>
      </div>

      <NumericKeypad
        onDigit={(d) => setPhone((p) => (p.length < 11 ? p + d : p))}
        onBackspace={() => setPhone((p) => p.slice(0, -1))}
        onClear={() => setPhone("")}
      />

      <Button size="lg" className="w-full h-16 text-lg" disabled={!valid} onClick={() => onContinue(phone)}>
        Continue →
      </Button>
    </div>
  );
};

/* ---------------- League confirm ---------------- */
const LeagueConfirmStep = ({
  customer,
  onContinue,
  onChangeLeague,
}: {
  customer: CustomerSession;
  onContinue: () => void;
  onChangeLeague: () => void;
}) => {
  const [tick, setTick] = useState(0);
  useEffect(() => {
    const i = setInterval(() => setTick((t) => t + 1), 30_000);
    return () => clearInterval(i);
  }, []);
  // tick is read so React keeps the countdown live
  void tick;

  return (
    <div className="max-w-2xl mx-auto p-6 space-y-6 text-center">
      <h2 className="text-3xl font-bold">You are playing</h2>
      <div className="bg-card border-2 rounded-xl p-10 space-y-3">
        <p className="text-5xl font-bold text-primary">{customer.league}</p>
        <p className="text-2xl">Gameweek {customer.gw_number}</p>
        <div className="pt-4">
          <p className="text-sm text-muted-foreground">Deadline</p>
          <p className="text-2xl font-mono font-bold">{timeUntil(customer.deadline)}</p>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Button size="lg" variant="outline" className="h-16 text-lg" onClick={onChangeLeague}>
          Change League
        </Button>
        <Button size="lg" className="h-16 text-lg" onClick={onContinue}>
          Continue →
        </Button>
      </div>
    </div>
  );
};

/* ---------------- Review ---------------- */
const ReviewStep = ({
  team,
  customer,
  phone,
  entryNumber,
  onConfirm,
  onEdit,
  submitting,
}: {
  team: Player[];
  customer: CustomerSession;
  phone: string;
  entryNumber: number;
  onConfirm: () => void;
  onEdit: () => void;
  submitting: boolean;
}) => {
  const sorted = useMemo(() => {
    const order: Record<string, number> = { GK: 0, DEF: 1, MID: 2, FWD: 3 };
    return [...team].sort((a, b) => (order[a.position] ?? 9) - (order[b.position] ?? 9));
  }, [team]);
  return (
    <div className="max-w-3xl mx-auto p-6 space-y-6">
      <div className="text-center">
        <p className="text-sm text-muted-foreground">
          Entry {entryNumber} of {customer.credits_purchased}
        </p>
        <h2 className="text-2xl font-bold mt-1">Review your team</h2>
        <p className="text-lg mt-1">
          For <span className="font-semibold">{formatPhoneDisplay(phone)}</span>
        </p>
      </div>

      <div className="bg-card border-2 rounded-xl divide-y">
        {sorted.map((p) => (
          <div key={p.id} className="flex items-center gap-4 px-4 py-3">
            <span className="text-sm font-bold rounded px-3 py-1.5 bg-secondary text-secondary-foreground w-14 text-center">
              {p.position}
            </span>
            <div className="flex-1 min-w-0">
              <p className="text-lg font-semibold truncate">{p.name}</p>
              <p className="text-sm text-muted-foreground truncate">{p.club}</p>
            </div>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-[1fr_2fr] gap-3">
        <Button size="lg" variant="outline" className="h-16 text-lg" onClick={onEdit} disabled={submitting}>
          <ArrowLeft className="h-5 w-5" /> Edit Team
        </Button>
        <Button
          size="lg"
          className="h-16 text-lg bg-primary hover:bg-primary/90"
          onClick={onConfirm}
          disabled={submitting}
        >
          {submitting ? <Loader2 className="h-5 w-5 animate-spin" /> : <><Printer className="h-5 w-5" /> Confirm & Print</>}
        </Button>
      </div>
    </div>
  );
};

/* ---------------- Submitted (between entries) ---------------- */
const SubmittedStep = ({
  ticket,
  smsTo,
  remaining,
  onContinue,
  onDone,
  onReprint,
}: {
  ticket: string;
  smsTo: string;
  remaining: number;
  onContinue: () => void;
  onDone: () => void;
  onReprint: () => void;
}) => (
  <div className="max-w-2xl mx-auto p-6 space-y-6 text-center">
    <div className="bg-primary/10 border-2 border-primary rounded-xl p-8 space-y-3">
      <h2 className="text-2xl font-bold text-primary">Entry submitted!</h2>
      <p className="text-3xl font-mono font-bold">{ticket}</p>
      <p className="text-sm text-muted-foreground flex items-center gap-2 justify-center">
        <MessageSquare className="h-4 w-4" /> SMS sent to {maskPhone(smsTo)}
      </p>
      <Button variant="outline" size="lg" onClick={onReprint}>
        <Printer className="h-5 w-5" /> Reprint receipt
      </Button>
    </div>

    {remaining > 0 ? (
      <>
        <p className="text-lg">
          You have <span className="font-bold">{remaining}</span> {remaining === 1 ? "entry" : "entries"} remaining.
          Continue?
        </p>
        <div className="grid grid-cols-2 gap-3">
          <Button size="lg" variant="outline" className="h-16 text-lg" onClick={onDone}>
            No, end session
          </Button>
          <Button size="lg" className="h-16 text-lg" onClick={onContinue}>
            Yes, next entry →
          </Button>
        </div>
      </>
    ) : (
      <Button size="lg" className="h-16 text-lg w-full" onClick={onDone}>
        Finish session
      </Button>
    )}
  </div>
);

/* ============================================================
   Main TerminalPlay
============================================================ */

const TerminalPlay = () => {
  const { session, loading, lock, unlock, endSession, heartbeat } = useTerminalSession();
  const [step, setStep] = useState<Step>("control");
  const [starting, setStarting] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [customer, setCustomer] = useState<CustomerSession | null>(null);
  const [phone, setPhone] = useState("");
  const [team, setTeam] = useState<Player[]>([]);
  const [lastTicket, setLastTicket] = useState<LastTicket | null>(null);
  const [completedCount, setCompletedCount] = useState(0);

  // PIN re-entry for lock screen
  const [unlockPin, setUnlockPin] = useState("");
  const [unlockErr, setUnlockErr] = useState<string | null>(null);
  const [unlocking, setUnlocking] = useState(false);

  const printRef = useRef<HTMLDivElement>(null);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    );
  }
  if (!session) return <Navigate to="/terminal" replace />;

  /* ----- Lock / wallet-zero screens ----- */
  if (session.locked) {
    if (session.wallet_balance <= 0) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-background p-4">
          <div className="max-w-sm bg-card border-2 rounded-xl p-6 shadow-sm text-center space-y-4">
            <div className="inline-flex h-12 w-12 items-center justify-center rounded-full bg-destructive/10 text-destructive mx-auto">
              <Wallet className="h-6 w-6" />
            </div>
            <h2 className="font-semibold text-lg">Wallet balance is zero</h2>
            <p className="text-sm text-muted-foreground">
              Agent must top up to continue. Sign in to the Agent Dashboard from another device to top up.
            </p>
            <Button variant="outline" className="w-full" onClick={() => endSession()}>
              <LogOut className="h-4 w-4" /> End Session
            </Button>
          </div>
        </div>
      );
    }
    return (
      <div className="min-h-screen flex items-center justify-center bg-background p-4">
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setUnlockErr(null);
            setUnlocking(true);
            try {
              await unlock(unlockPin);
              setUnlockPin("");
            } catch (err) {
              setUnlockErr(err instanceof Error ? err.message : "Unlock failed");
            } finally {
              setUnlocking(false);
            }
          }}
          className="w-full max-w-sm bg-card border-2 rounded-xl p-6 shadow-sm space-y-4"
        >
          <div className="text-center">
            <Lock className="h-8 w-8 mx-auto mb-2 text-muted-foreground" />
            <h2 className="font-semibold text-lg">Terminal Locked</h2>
            <p className="text-sm text-muted-foreground">{session.business_name}</p>
          </div>
          {unlockErr && <Alert variant="destructive"><AlertDescription>{unlockErr}</AlertDescription></Alert>}
          <Input
            type="password"
            inputMode="numeric"
            maxLength={4}
            placeholder="Enter PIN"
            value={unlockPin}
            onChange={(e) => setUnlockPin(e.target.value.replace(/\D/g, "").slice(0, 4))}
            className="h-14 text-2xl text-center tracking-widest"
            autoFocus
          />
          <Button type="submit" className="w-full h-12" disabled={unlocking || unlockPin.length !== 4}>
            {unlocking ? <Loader2 className="h-4 w-4 animate-spin" /> : "Unlock"}
          </Button>
        </form>
      </div>
    );
  }

  /* ----- Action helpers ----- */
  const callTerminal = async (action: string, body: Record<string, unknown>) => {
    const { data, error: fnErr } = await supabase.functions.invoke(`terminal-submit?action=${action}`, { body });
    if (fnErr) throw new Error(fnErr.message);
    if (data?.error) throw new Error(data.error);
    return data;
  };

  const startCustomerSession = async (credits: number, league: League) => {
    setError(null);
    setStarting(true);
    try {
      // Find open gameweek for league
      const gwRes = await callTerminal("open-gameweek", { league });
      const gw = gwRes.gameweek;
      // Pre-charge wallet + create customer session
      const startRes = await callTerminal("start-customer-session", {
        token: session.token,
        credits,
        gameweek_id: gw.id,
      });
      // For WC, pull match-day config for fixture summary, nation_limit, prize pool
      let wcConfig: any = null;
      if (gw.is_wc) {
        const { data } = await supabase
          .from("wc_match_day_config")
          .select("*")
          .eq("gameweek_id", gw.id)
          .maybeSingle();
        wcConfig = data;
      }
      setCustomer({
        id: startRes.customer_session_id,
        league: startRes.league,
        gameweek_id: gw.id,
        gw_number: startRes.gw_number,
        deadline: startRes.deadline,
        credits_purchased: credits,
        credits_used: 0,
        is_wc: !!gw.is_wc,
        match_day_date: gw.match_day_date,
        round_type: gw.round_type,
        nation_limit: gw.nation_limit ?? wcConfig?.nation_limit ?? 2,
        fixture_summary: wcConfig?.fixture_summary ?? null,
        prize_pool: Number(wcConfig?.prize_pool ?? 500000),
      });
      setCompletedCount(0);
      setPhone("");
      setTeam([]);
      setLastTicket(null);
      await heartbeat();
      setStep("phone");
      toast({ title: "Customer session started", description: `${credits} credit(s) charged` });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to start session");
    } finally {
      setStarting(false);
    }
  };

  const submitTicket = async () => {
    if (!customer) return;
    setSubmitting(true);
    setError(null);
    try {
      const res = await callTerminal("submit-ticket", {
        token: session.token,
        customer_session_id: customer.id,
        customer_phone: phone,
        player_ids: team.map((p) => p.id),
      });
      const playersFromServer = (res.players as Player[]) ?? team;
      let wcNations: Record<string, { name?: string | null; flag?: string | null }> | undefined;
      if (customer.is_wc) {
        const natNames = Array.from(new Set(playersFromServer.map((p: any) => p.nationality).filter(Boolean)));
        if (natNames.length) {
          const { data: nations } = await supabase.from("nations").select("name, flag_emoji").in("name", natNames);
          const byName = new Map((nations || []).map((n: any) => [n.name, n.flag_emoji]));
          wcNations = Object.fromEntries(
            playersFromServer.map((p: any) => [p.id, { name: p.nationality, flag: byName.get(p.nationality) || null }])
          );
        }
      }
      setLastTicket({
        ticketNumber: res.ticket_number,
        players: playersFromServer,
        smsBody: res.sms_body,
        wcNations,
      });
      setCustomer({ ...customer, credits_used: customer.credits_used + 1 });
      setCompletedCount((c) => c + 1);
      setStep("submitted");
      // Print after the receipt is in the DOM
      requestAnimationFrame(() => {
        setTimeout(() => window.print(), 50);
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Submit failed");
    } finally {
      setSubmitting(false);
    }
  };

  const finishCustomerSession = async () => {
    if (!customer) {
      setStep("control");
      return;
    }
    try {
      const res = await callTerminal("end-customer-session", {
        token: session.token,
        customer_session_id: customer.id,
      });
      if (res.refunded > 0) {
        toast({ title: "Unused credits refunded", description: formatNGN(Number(res.refunded)) });
      }
    } catch (e) {
      console.warn("end-customer-session error:", e);
    }
    setCustomer(null);
    setLastTicket(null);
    setPhone("");
    setTeam([]);
    await heartbeat();
    setStep("session_complete");
  };

  /* ----- Render by step ----- */
  return (
    <div className="min-h-screen bg-background flex flex-col">
      <Header
        business={session.business_name}
        agentCode={session.agent_code}
        deviceId={session.device_id}
        wallet={session.wallet_balance}
        onLock={() => lock()}
      />
      {session.wallet_balance < 5000 && step === "control" && (
        <div className="bg-accent/10 text-accent px-4 sm:px-6 py-2 text-sm flex items-center gap-2 print:hidden">
          <AlertTriangle className="h-4 w-4" />
          Low wallet balance — top up soon to keep processing tickets.
        </div>
      )}
      {error && (
        <div className="px-4 sm:px-6 pt-3 print:hidden">
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        </div>
      )}

      <main className="flex-1 print:hidden">
        {step === "control" && (
          <>
            <ControlPanel wallet={session.wallet_balance} onStart={startCustomerSession} starting={starting} />
            {completedCount > 0 && (
              <div className="max-w-3xl mx-auto px-6 pb-6">
                <p className="text-center text-sm text-muted-foreground">
                  Last session: {completedCount} {completedCount === 1 ? "ticket" : "tickets"} sold.
                </p>
              </div>
            )}
            <div className="max-w-3xl mx-auto px-6 pb-10 text-center">
              <Button variant="ghost" size="sm" onClick={() => endSession()}>
                <LogOut className="h-4 w-4" /> End Session
              </Button>
            </div>
          </>
        )}

        {step === "phone" && customer && (
          <PhoneStep
            initial={phone}
            creditsRemaining={customer.credits_purchased - customer.credits_used}
            onContinue={(p) => {
              setPhone(p);
              setStep("league_confirm");
            }}
            onBack={finishCustomerSession}
          />
        )}

        {step === "league_confirm" && customer && (
          <LeagueConfirmStep
            customer={customer}
            onContinue={() => setStep("pick")}
            onChangeLeague={async () => {
              // Cancel + back to control to pick a different league
              await finishCustomerSession();
              setStep("control");
            }}
          />
        )}

        {step === "pick" && customer && (
          <div className="max-w-6xl mx-auto p-4 h-[calc(100vh-72px)]">
            {customer.is_wc && (
              <div className="mb-3 p-3 rounded-lg border-2 border-amber-400 bg-amber-50 text-sm">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <div className="font-semibold text-amber-800">
                    ★ World Cup 2026 — Match Day {customer.gw_number} {customer.match_day_date ? `(${customer.match_day_date})` : ""}
                  </div>
                  <span className="px-2 py-0.5 rounded-full bg-amber-500 text-white text-xs font-bold">
                    Max {customer.nation_limit} per nation
                  </span>
                </div>
                {customer.fixture_summary && (
                  <p className="mt-1 text-amber-900/80">Today: {customer.fixture_summary}</p>
                )}
              </div>
            )}
            <TerminalPlayerPicker
              league={customer.league}
              team={team}
              onChange={setTeam}
              onSubmit={() => setStep("review")}
              entryNumber={customer.credits_used + 1}
              totalEntries={customer.credits_purchased}
            />
          </div>
        )}

        {step === "review" && customer && (
          <ReviewStep
            team={team}
            customer={customer}
            phone={phone}
            entryNumber={customer.credits_used + 1}
            onConfirm={submitTicket}
            onEdit={() => setStep("pick")}
            submitting={submitting}
          />
        )}

        {step === "submitted" && customer && lastTicket && (
          <SubmittedStep
            ticket={lastTicket.ticketNumber}
            smsTo={phone}
            remaining={customer.credits_purchased - customer.credits_used}
            onReprint={() => window.print()}
            onContinue={() => {
              setTeam([]);
              setStep("phone");
            }}
            onDone={finishCustomerSession}
          />
        )}

        {step === "session_complete" && (
          <div className="max-w-2xl mx-auto p-6 text-center space-y-6">
            <h2 className="text-3xl font-bold">Session complete</h2>
            <p className="text-lg text-muted-foreground">
              {completedCount} {completedCount === 1 ? "entry" : "entries"} submitted.
            </p>
            <Button size="lg" className="h-16 text-lg" onClick={() => setStep("control")}>
              Back to control panel
            </Button>
          </div>
        )}
      </main>

      {/* Hidden — only visible in print preview */}
      {lastTicket && customer && (
        <div ref={printRef} className="hidden print:block">
          <ReceiptPrint
            agentName={session.business_name}
            deviceId={session.device_id}
            ticketNumber={lastTicket.ticketNumber}
            customerPhone={phone || customer.id}
            league={customer.league}
            gwNumber={customer.gw_number}
            deadline={customer.deadline}
            players={lastTicket.players}
            wc={customer.is_wc ? {
              matchDayNumber: customer.gw_number,
              matchDayDate: customer.match_day_date,
              fixtureSummary: customer.fixture_summary,
              nationLimit: customer.nation_limit ?? 2,
              prizePool: customer.prize_pool ?? 500000,
              nationByPlayerId: lastTicket.wcNations,
            } : undefined}
          />
        </div>
      )}
    </div>
  );
};

export default TerminalPlay;
