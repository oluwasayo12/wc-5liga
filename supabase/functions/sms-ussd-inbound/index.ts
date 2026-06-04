// Inbound SMS shortcode (40404) and USSD entry point for 5Liga.
// Handles existing 5LIGA keyword plus new WC2026 keyword and USSD menu with WC branch.
// Additive — EPL/La Liga flows unchanged.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.4";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function admin() {
  return createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
}

const WC_WINDOW_START = new Date("2026-06-11T00:00:00Z");
const WC_WINDOW_END = new Date("2026-07-19T23:59:59Z");
const inWcWindow = () => {
  const n = new Date();
  return n >= WC_WINDOW_START && n <= WC_WINDOW_END;
};

async function getOpenWcMatchDay(sb: ReturnType<typeof admin>) {
  if (!inWcWindow()) return null;
  const { data: gw } = await sb
    .from("gameweeks")
    .select("id, gw_number, match_day_date, nation_limit, deadline")
    .eq("is_wc", true).eq("status", "open")
    .gt("deadline", new Date().toISOString())
    .order("deadline", { ascending: true }).limit(1).maybeSingle();
  if (!gw) return null;
  const { data: cfg } = await sb
    .from("wc_match_day_config")
    .select("fixture_summary, prize_pool")
    .eq("gameweek_id", gw.id).maybeSingle();
  return { ...gw, fixture_summary: cfg?.fixture_summary || "", prize_pool: cfg?.prize_pool ?? 500000 };
}

async function topWcStandings(sb: ReturnType<typeof admin>, limit = 5) {
  const { data } = await sb
    .from("wc_tournament_standings")
    .select("user_id, total_points")
    .order("total_points", { ascending: false }).limit(limit);
  return data || [];
}

// --- WC error codes ---
const E6 = (n: number, nat: string) => `5Liga: Max ${n} players from ${nat} allowed this round.`;
const E7 = (player: string) => `5Liga: ${player} plays for an eliminated nation and cannot be selected.`;
const E8 = () => `5Liga: World Cup module not active. EPL and La Liga are available.`;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  let body: any;
  try { body = await req.json(); } catch { return json({ error: "Invalid JSON" }, 400); }

  const channel = String(body.channel || "sms").toLowerCase(); // "sms" | "ussd"
  const text = String(body.text || "").trim();
  const phone = String(body.phone || "").trim();
  const sessionId = String(body.session_id || "");
  const sb = admin();

  try {
    // ---------- USSD ----------
    if (channel === "ussd") {
      const parts = text.split("*").filter(Boolean);
      const wc = await getOpenWcMatchDay(sb);

      // Main menu
      if (parts.length === 0) {
        let menu = "CON Welcome to 5Liga\n1. EPL\n2. La Liga";
        if (wc) menu += `\n3. World Cup 2026 (MD${wc.gw_number} — ${wc.match_day_date})`;
        return json({ message: menu });
      }

      // WC branch
      if (parts[0] === "3") {
        if (!wc) return json({ message: `END ${E8()}` });
        if (parts.length === 1) {
          return json({
            message:
              "CON World Cup 2026\n1. Enter team\n2. Today's fixtures\n3. Tournament standings (top 5)\n0. Back",
          });
        }
        if (parts[1] === "1") {
          return json({
            message:
              `CON WC2026 MD${wc.gw_number}. Reply with team as:\nGK Surname,Nation / DEF ... / MID ... / FWD ... / MID ...`,
          });
        }
        if (parts[1] === "2") {
          return json({ message: `END Today's matches:\n${wc.fixture_summary || "TBA"}` });
        }
        if (parts[1] === "3") {
          const top = await topWcStandings(sb, 5);
          const lines = top.length
            ? top.map((s, i) => `${i + 1}. ${s.user_id.slice(0, 6)}… ${s.total_points} pts`).join("\n")
            : "No standings yet";
          return json({ message: `END WC Tournament — Top 5:\n${lines}` });
        }
      }
      return json({ message: "END Thanks for using 5Liga" });
    }

    // ---------- SMS shortcode 40404 ----------
    const upper = text.toUpperCase();
    const keyword = upper.split(/\s+/)[0];

    if (keyword === "WC2026") {
      const wc = await getOpenWcMatchDay(sb);
      if (!wc) return json({ reply: E8() });
      return json({
        reply:
          `Welcome to 5Liga World Cup 2026! N100 charged. ` +
          `Today: Match Day ${wc.gw_number} — ${wc.fixture_summary || "fixtures TBA"}. ` +
          `Reply 1 to pick team. Max ${wc.nation_limit} per nation.`,
        meta: { flow: "wc2026", step: 1, session_id: sessionId, gameweek_id: wc.id, nation_limit: wc.nation_limit },
      });
    }

    if (keyword === "5LIGA") {
      const wc = await getOpenWcMatchDay(sb);
      let reply = "5Liga: Reply with league. 1=EPL, 2=La Liga";
      if (wc) reply += `, 3=World Cup 2026 (MD${wc.gw_number})`;
      return json({ reply, meta: { flow: "5liga", step: 0, session_id: sessionId, wc_available: !!wc } });
    }

    // Free-text continuation hints — caller (gateway) passes back flow state
    const flow = String(body.flow || "");
    const step = Number(body.step || 0);
    const gameweekId = String(body.gameweek_id || "");
    const nationLimit = Number(body.nation_limit || 2);

    if (flow === "wc2026") {
      if (step === 1) {
        return json({
          reply: "Pick your GOALKEEPER. Format: Surname,Nation. E.g: Alisson,Brazil",
          meta: { flow, step: 2, session_id: sessionId, gameweek_id: gameweekId, nation_limit: nationLimit },
        });
      }
      if (step >= 2 && step <= 5) {
        return json({
          reply: `Now pick outfield player ${step - 1} of 4. Max ${nationLimit} per nation. Format: Surname,Nation`,
          meta: { flow, step: step + 1, session_id: sessionId, gameweek_id: gameweekId, nation_limit: nationLimit },
        });
      }
      if (step === 6) {
        // Gateway should have validated picks and called us with confirmed=true
        if (body.confirmed) {
          // Ticket numbering handled by submit-entry flow; this is a stub confirmation.
          const ticket = `WC26-MD${body.match_day_number || "?"}-${String(body.sequence || 0).padStart(5, "0")}`;
          return json({ reply: `5Liga: Confirmed! Ticket ${ticket}. Daily prize N500,000. Check 5liga.com`, meta: { flow, step: "done" } });
        }
        if (body.error === "nation_limit") return json({ reply: E6(nationLimit, body.nation || "this nation") });
        if (body.error === "eliminated") return json({ reply: E7(body.player || "Player") });
      }
    }

    return json({ reply: "5Liga: Send 5LIGA or WC2026 to 40404 to play." });
  } catch (e) {
    console.error("[sms-ussd-inbound]", e);
    return json({ error: e instanceof Error ? e.message : "Internal error" }, 500);
  }
});
