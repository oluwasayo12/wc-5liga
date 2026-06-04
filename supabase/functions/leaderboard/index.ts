import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.4";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
    );

    const url = new URL(req.url);
    const gameweekId = url.searchParams.get("gameweek_id");
    const league = url.searchParams.get("league") || "EPL";
    const season = url.searchParams.get("season");
    const type = url.searchParams.get("type") || "gameweek"; // "gameweek" | "season"
    const page = parseInt(url.searchParams.get("page") || "1");
    const perPage = 50;
    const offset = (page - 1) * perPage;

    // Get caller user id if authenticated (optional)
    let callerId: string | null = null;
    const authHeader = req.headers.get("Authorization");
    if (authHeader) {
      const userClient = createClient(
        Deno.env.get("SUPABASE_URL")!,
        Deno.env.get("SUPABASE_ANON_KEY")!,
        { global: { headers: { Authorization: authHeader } } }
      );
      const { data: { user } } = await userClient.auth.getUser();
      callerId = user?.id ?? null;
    }

    if (type === "season") {
      // Season leaderboard: aggregate across all scored GWs
      const seasonFilter = season || "2025/26";

      const { data, error } = await supabase.rpc("get_season_leaderboard", {
        p_league: league,
        p_season: seasonFilter,
        p_limit: perPage,
        p_offset: offset,
      }).maybeSingle();

      // Fallback: manual query if RPC doesn't exist
      if (error) {
        const { data: gwIds } = await supabase
          .from("gameweeks")
          .select("id")
          .eq("league", league)
          .eq("season", seasonFilter)
          .eq("status", "scored");

        const gameweekIds = (gwIds || []).map((g: { id: string }) => g.id);

        if (gameweekIds.length === 0) {
          return new Response(JSON.stringify({ rows: [], total: 0, caller_best: null }), {
            headers: { ...corsHeaders, "Content-Type": "application/json" },
          });
        }

        const { data: entries } = await supabase
          .from("entries")
          .select("user_id, total_points, gameweek_id")
          .in("gameweek_id", gameweekIds);

        // Aggregate per user
        const userMap = new Map<string, { total: number; gws: Set<string> }>();
        for (const e of entries || []) {
          const existing = userMap.get(e.user_id) || { total: 0, gws: new Set() };
          existing.total += e.total_points ?? 0;
          existing.gws.add(e.gameweek_id);
          userMap.set(e.user_id, existing);
        }

        const sorted = Array.from(userMap.entries())
          .map(([userId, { total, gws }]) => ({ user_id: userId, total_points: total, gws_played: gws.size }))
          .sort((a, b) => b.total_points - a.total_points);

        const total = sorted.length;
        const paged = sorted.slice(offset, offset + perPage);

        // Fetch display names
        const userIds = paged.map((r) => r.user_id);
        const { data: profiles } = await supabase
          .from("profiles")
          .select("id, display_name")
          .in("id", userIds);

        const profileMap = new Map((profiles || []).map((p: { id: string; display_name: string | null }) => [p.id, p.display_name]));

        const rows = paged.map((r, i) => ({
          rank: offset + i + 1,
          user_id: r.user_id,
          display_name: profileMap.get(r.user_id) || "Player",
          total_points: r.total_points,
          gws_played: r.gws_played,
          eligible: r.gws_played >= 10,
        }));

        const callerBest = callerId ? sorted.findIndex((r) => r.user_id === callerId) : -1;

        return new Response(JSON.stringify({
          rows,
          total,
          caller_best: callerBest >= 0 ? { rank: callerBest + 1, total_points: sorted[callerBest].total_points } : null,
        }), {
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
    }

    // Gameweek leaderboard
    if (!gameweekId) {
      return new Response(JSON.stringify({ error: "gameweek_id required" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Get total count
    const { count: total } = await supabase
      .from("entries")
      .select("id", { count: "exact", head: true })
      .eq("gameweek_id", gameweekId);

    // Get paged entries ordered by points desc
    const { data: entries, error: entriesErr } = await supabase
      .from("entries")
      .select("id, ticket_number, user_id, total_points, rank, created_at")
      .eq("gameweek_id", gameweekId)
      .order("total_points", { ascending: false })
      .order("created_at", { ascending: true })
      .range(offset, offset + perPage - 1);

    if (entriesErr) {
      console.error("leaderboard entries query failed:", entriesErr.message);
      return new Response(JSON.stringify({ error: "Internal server error" }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Fetch display names
    const userIds = [...new Set((entries || []).map((e: { user_id: string }) => e.user_id))];
    const { data: profiles } = await supabase
      .from("profiles")
      .select("id, display_name")
      .in("id", userIds);

    const profileMap = new Map((profiles || []).map((p: { id: string; display_name: string | null }) => [p.id, p.display_name]));

    const rows = (entries || []).map((e: { id: string; ticket_number: string | null; user_id: string; total_points: number | null; rank: number | null; created_at: string }, i: number) => ({
      rank: e.rank ?? offset + i + 1,
      ticket_number: e.ticket_number,
      user_id: e.user_id,
      display_name: profileMap.get(e.user_id) || "Player",
      total_points: e.total_points ?? 0,
      submitted_at: e.created_at,
    }));

    // Find caller's best entry
    let callerBest = null;
    if (callerId) {
      const { data: callerEntries } = await supabase
        .from("entries")
        .select("total_points, rank")
        .eq("user_id", callerId)
        .eq("gameweek_id", gameweekId)
        .order("total_points", { ascending: false })
        .limit(1);

      if (callerEntries && callerEntries.length > 0) {
        callerBest = {
          rank: callerEntries[0].rank,
          total_points: callerEntries[0].total_points,
        };
      }
    }

    return new Response(JSON.stringify({ rows, total: total ?? 0, caller_best: callerBest }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (err) {
    console.error("Leaderboard error:", err);
    return new Response(JSON.stringify({ error: "Internal server error" }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
