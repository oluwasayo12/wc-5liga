// Terminal-side ticket sale endpoint.
// Validates the device session token from the terminal, then proxies to the
// SECURITY DEFINER RPCs that do the real work (wallet, ticket numbering, entry insert).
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

function maskPhone(p?: string | null) {
  if (!p) return "";
  return p.replace(/(\d{4})\d+(\d{4})/, "$1***$2");
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  const url = new URL(req.url);
  const action = url.searchParams.get("action") || "";
  const sb = admin();

  try {
    if (action === "open-gameweek" && req.method === "POST") {
      // Returns the currently-open gameweek for a given league.
      const { league } = await req.json();
      if (!league) return json({ error: "league required" }, 400);
      const { data, error } = await sb
        .from("gameweeks")
        .select("id, gw_number, league, deadline, status, season, is_wc, match_day_date, round_type, nation_limit")
        .eq("league", league)
        .eq("status", "open")
        .gt("deadline", new Date().toISOString())
        .order("deadline", { ascending: true })
        .limit(1)
        .maybeSingle();
      if (error) return json({ error: error.message }, 400);
      if (!data) return json({ error: `No open ${league} gameweek` }, 404);
      return json({ gameweek: data });
    }

    if (action === "start-customer-session" && req.method === "POST") {
      const { token, credits, gameweek_id } = await req.json();
      if (!token || !credits || !gameweek_id) return json({ error: "Missing fields" }, 400);
      const { data, error } = await sb.rpc("terminal_start_customer_session", {
        _token: String(token),
        _credits: Number(credits),
        _gameweek_id: String(gameweek_id),
      });
      if (error) return json({ error: error.message }, 400);
      const r = Array.isArray(data) ? data[0] : data;
      return json({ ok: true, ...r });
    }

    if (action === "submit-ticket" && req.method === "POST") {
      const { token, customer_session_id, customer_phone, player_ids } = await req.json();
      if (!token || !customer_session_id || !customer_phone || !Array.isArray(player_ids)) {
        return json({ error: "Missing fields" }, 400);
      }
      const { data, error } = await sb.rpc("terminal_submit_ticket", {
        _token: String(token),
        _customer_session_id: String(customer_session_id),
        _customer_phone: String(customer_phone),
        _player_ids: player_ids.map(String),
      });
      if (error) return json({ error: error.message }, 400);
      const r = Array.isArray(data) ? data[0] : data;

      const isWc = String(r.ticket_number || "").startsWith("WC26-");
      const playersArr = (r.players as Array<{ position: string; name: string; nationality?: string | null }> | null) ?? [];
      const playerSummary = playersArr
        .map((p) => `${p.position}:${p.name.split(" ").pop()}${isWc && p.nationality ? `(${p.nationality})` : ""}`)
        .join(" ");
      const smsBody = isWc
        ? `5Liga WC2026 confirmed! Ticket: ${r.ticket_number}. ${playerSummary}. Daily prize N500,000. Check 5liga.com`
        : `5Liga confirmed! Ticket: ${r.ticket_number}. ${playerSummary}. Points sent after GW. Check 5liga.com`;
      console.log(`[MOCK SMS → ${maskPhone(customer_phone)}] ${smsBody}`);

      return json({ ok: true, ...r, sms_body: smsBody });
    }

    if (action === "end-customer-session" && req.method === "POST") {
      const { token, customer_session_id } = await req.json();
      if (!token || !customer_session_id) return json({ error: "Missing fields" }, 400);
      const { data, error } = await sb.rpc("terminal_end_customer_session", {
        _token: String(token),
        _customer_session_id: String(customer_session_id),
      });
      if (error) return json({ error: error.message }, 400);
      const r = Array.isArray(data) ? data[0] : data;
      return json({ ok: true, ...r });
    }

    return json({ error: "Unknown action" }, 400);
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Internal error";
    console.error("terminal-submit error:", msg);
    return json({ error: "Internal server error" }, 500);
  }
});
