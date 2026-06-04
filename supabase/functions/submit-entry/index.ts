import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.4";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) {
      return new Response(JSON.stringify({ error: "Not authenticated" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
    );

    // Get the user from the JWT
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY") || Deno.env.get("SUPABASE_PUBLISHABLE_KEY")!;
    const userClient = createClient(
      Deno.env.get("SUPABASE_URL")!,
      anonKey,
      { global: { headers: { Authorization: authHeader } } }
    );
    const { data: { user }, error: userError } = await userClient.auth.getUser();
    if (userError || !user) {
      return new Response(JSON.stringify({ error: "Invalid token" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const body = await req.json();
    const { gameweek_id, player_ids, payment_method } = body;

    // ── VALIDATION: Basic request shape ──
    if (!gameweek_id || !Array.isArray(player_ids) || player_ids.length !== 5) {
      return new Response(JSON.stringify({ error: "Invalid request: need gameweek_id and exactly 5 player_ids" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Check for duplicate player IDs
    if (new Set(player_ids).size !== 5) {
      return new Response(JSON.stringify({ error: "Duplicate players not allowed" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // ── VALIDATION: Payment method must be wallet (others not implemented) ──
    if (payment_method !== "wallet") {
      return new Response(JSON.stringify({ error: "Only wallet payment is currently supported" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // ── Fetch gameweek ──
    const { data: gw, error: gwErr } = await supabase
      .from("gameweeks")
      .select("*")
      .eq("id", gameweek_id)
      .single();
    if (gwErr || !gw) {
      return new Response(JSON.stringify({ error: "Gameweek not found" }), {
        status: 404,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    if (gw.status !== "open") {
      return new Response(JSON.stringify({ error: "Gameweek is closed" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    if (new Date(gw.deadline) < new Date()) {
      return new Response(JSON.stringify({ error: "Deadline has passed" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // ── VALIDATION: Fetch and validate players ──
    const { data: playerData, error: playerErr } = await supabase
      .from("players")
      .select("id, name, club, position, league, is_active, nationality, is_eliminated")
      .in("id", player_ids);

    if (playerErr || !playerData || playerData.length !== 5) {
      return new Response(JSON.stringify({ error: "One or more players not found" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // All players must be active
    const inactivePlayers = playerData.filter(p => !p.is_active);
    if (inactivePlayers.length > 0) {
      return new Response(JSON.stringify({ error: `Inactive player(s): ${inactivePlayers.map(p => p.name).join(", ")}` }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // All players must belong to the gameweek's league
    const wrongLeague = playerData.filter(p => p.league !== gw.league);
    if (wrongLeague.length > 0) {
      return new Response(JSON.stringify({ error: `Player(s) not in ${gw.league}: ${wrongLeague.map(p => p.name).join(", ")}` }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Exactly 1 GK required
    const gkCount = playerData.filter(p => p.position === "GK").length;
    if (gkCount !== 1) {
      return new Response(JSON.stringify({ error: "Team must contain exactly 1 goalkeeper" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const isWc = gw.is_wc === true;

    if (isWc) {
      const elim = playerData.filter(p => p.is_eliminated);
      if (elim.length > 0) {
        return new Response(JSON.stringify({ error: `Eliminated player(s): ${elim.map(p => p.name).join(", ")}` }), {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      const nationLimit = Number(gw.nation_limit ?? 2);
      const nationCounts: Record<string, number> = {};
      for (const p of playerData) {
        const n = p.nationality ?? "";
        if (!n) {
          return new Response(JSON.stringify({ error: `Player ${p.name} has no nationality set` }), {
            status: 400,
            headers: { ...corsHeaders, "Content-Type": "application/json" },
          });
        }
        nationCounts[n] = (nationCounts[n] ?? 0) + 1;
      }
      const over = Object.entries(nationCounts).filter(([, c]) => c > nationLimit);
      if (over.length > 0) {
        return new Response(JSON.stringify({ error: `Max ${nationLimit} per nation. Over: ${over.map(([n]) => n).join(", ")}` }), {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
    } else {
      // Max 1 player per club (EPL / La Liga)
      const clubs = playerData.map(p => p.club);
      const uniqueClubs = new Set(clubs);
      if (uniqueClubs.size !== 5) {
        const duplicates = clubs.filter((c, i) => clubs.indexOf(c) !== i);
        return new Response(JSON.stringify({ error: `Max 1 player per club. Duplicate club(s): ${[...new Set(duplicates)].join(", ")}` }), {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
    }

    // ── Check entry cap (10 per user per gameweek/match-day) ──
    const { count: entryCount } = await supabase
      .from("entries")
      .select("id", { count: "exact", head: true })
      .eq("user_id", user.id)
      .eq("gameweek_id", gameweek_id);

    if ((entryCount ?? 0) >= 10) {
      return new Response(JSON.stringify({ error: `You've reached your 10-entry limit for this ${isWc ? "match day" : "gameweek"}` }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // ── ATOMIC wallet deduction using DB function ──
    const { data: deductResult, error: deductErr } = await supabase
      .rpc("deduct_entry_fee", { p_user_id: user.id, p_amount: 100 });

    if (deductErr) {
      console.error("Wallet deduction error:", deductErr.message);
      return new Response(JSON.stringify({ error: "Insufficient wallet balance" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // ── Generate ticket number ──
    const { count: gwEntryCount } = await supabase
      .from("entries")
      .select("id", { count: "exact", head: true })
      .eq("gameweek_id", gameweek_id);

    const seq = String((gwEntryCount ?? 0) + 1).padStart(5, "0");
    let ticketNumber: string;
    if (isWc) {
      let matchDayNumber: number = gw.gw_number;
      const { data: cfg } = await supabase
        .from("wc_match_day_config")
        .select("match_day_number")
        .eq("gameweek_id", gameweek_id)
        .maybeSingle();
      if (cfg?.match_day_number) matchDayNumber = cfg.match_day_number;
      ticketNumber = `WC26-MD${matchDayNumber}-${seq}`;
    } else {
      const leagueCode = gw.league === "EPL" ? "EPL" : "LIG";
      const gwNum = String(gw.gw_number).padStart(2, "0");
      ticketNumber = `${leagueCode}-GW${gwNum}-${seq}`;
    }

    // ── Insert entry (strip is_active/league from stored data) ──
    const storedPlayers = playerData.map(({ id, name, club, position, nationality }) => ({
      id, name, club, position, ...(isWc && nationality ? { nationality } : {}),
    }));

    const entryInsert: Record<string, unknown> = {
      user_id: user.id,
      gameweek_id,
      ticket_number: ticketNumber,
      players: storedPlayers,
      total_points: 0,
    };
    if (isWc) {
      entryInsert.round_type = gw.round_type ?? null;
      entryInsert.match_day_date = gw.match_day_date ?? null;
    }

    const { data: entry, error: insertErr } = await supabase
      .from("entries")
      .insert(entryInsert)
      .select()
      .single();

    if (insertErr) {
      // Refund the wallet if entry creation fails
      console.error("Entry insert failed, refunding:", insertErr.message);
      await supabase.rpc("deduct_entry_fee", { p_user_id: user.id, p_amount: -100 });
      return new Response(JSON.stringify({ error: "Failed to create entry" }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Send entry confirmation email (fire-and-forget, don't block response)
    const userEmail = user.email;
    if (userEmail) {
      const playerNames = playerData.map(p => p.name);
      supabase.functions.invoke("send-transactional-email", {
        body: {
          templateName: "entry-confirmation",
          recipientEmail: userEmail,
          idempotencyKey: `entry-confirm-${entry.id}`,
          templateData: {
            ticketNumber,
            gameweek: `Gameweek ${gw.gw_number}`,
            league: gw.league,
            playerNames,
          },
        },
      }).catch(err => console.error("Email send failed:", err));
    }

    return new Response(
      JSON.stringify({
        success: true,
        entry,
        ticket_number: ticketNumber,
        entry_number: (entryCount ?? 0) + 1,
      }),
      { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (err) {
    console.error("submit-entry error:", err);
    return new Response(JSON.stringify({ error: "Internal server error" }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
