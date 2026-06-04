import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.4";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const PRIZE_MAP: Record<number, number> = {
  1: 100000, 2: 75000, 3: 50000,
};
for (let i = 4; i <= 10; i++) PRIZE_MAP[i] = 10000;
for (let i = 11; i <= 20; i++) PRIZE_MAP[i] = 5000;
for (let i = 21; i <= 30; i++) PRIZE_MAP[i] = 1000;

async function getAdminUser(req: Request) {
  const authHeader = req.headers.get("Authorization");
  if (!authHeader) return null;
  const supabase = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_ANON_KEY")!,
    { global: { headers: { Authorization: authHeader } } }
  );
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return null;
  const adminClient = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const { data } = await adminClient
    .from("user_roles")
    .select("role")
    .eq("user_id", user.id)
    .in("role", ["super_admin", "admin", "moderator"])
    .maybeSingle();
  if (!data) return null;
  return { ...user, staffRole: data.role };
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
}

const ELEVATED_ROLES = ["super_admin", "admin"];
function requireElevated(staffUser: any) {
  if (!ELEVATED_ROLES.includes(staffUser.staffRole)) {
    return json({ error: "Forbidden" }, 403);
  }
  return null;
}

async function logAudit(supabase: any, actor: any, action: string, targetType: string, targetId: string | null, details: any = {}) {
  try {
    await supabase.from("audit_logs").insert({
      actor_id: actor.id,
      actor_email: actor.email,
      action,
      target_type: targetType,
      target_id: targetId,
      details,
    });
  } catch (e) { console.error("Audit log error:", e); }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  const staffUser = await getAdminUser(req);
  if (!staffUser) return json({ error: "Unauthorized" }, 403);

  const supabase = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const url = new URL(req.url);
  const action = url.searchParams.get("action");

  try {
    // ---- ROLE MANAGEMENT (super_admin only) ----
    if (action === "list-roles") {
      const { data: roles } = await supabase.from("user_roles").select("user_id, role");
      const userIds = [...new Set((roles || []).map((r: any) => r.user_id))];
      const { data: profiles } = await supabase.from("profiles").select("id, display_name, email").in("id", userIds.length ? userIds : ["none"]);
      const profileMap = new Map((profiles || []).map((p: any) => [p.id, p]));
      const rows = (roles || []).map((r: any) => {
        const p = profileMap.get(r.user_id) || {};
        return { ...r, display_name: (p as any).display_name, email: (p as any).email };
      });
      return json(rows);
    }

    if (action === "create-role" && req.method === "POST") {
      if (staffUser.staffRole !== "super_admin") return json({ error: "Only super admins can create roles" }, 403);
      const { role_name } = await req.json();
      if (!role_name || role_name.length < 2) return json({ error: "Invalid role name" }, 400);
      // Insert default permissions (all false) for each section
      const sections = ["overview", "gameweeks", "players", "scoring", "entries", "users", "prizes", "notifications", "roles"];
      const inserts = sections.map((s) => ({ role_name, section: s, can_view: false, can_create: false, can_edit: false, can_delete: false }));
      const { error } = await supabase.from("role_permissions").insert(inserts);
      if (error) throw error;
      await logAudit(supabase, staffUser, "create_role", "role", role_name, { role_name });
      return json({ success: true });
    }

    if (action === "update-permission" && req.method === "POST") {
      if (staffUser.staffRole !== "super_admin") return json({ error: "Only super admins can update permissions" }, 403);
      const { id, field, value } = await req.json();
      const validFields = ["can_view", "can_create", "can_edit", "can_delete"];
      if (!validFields.includes(field)) return json({ error: "Invalid field" }, 400);
      // Get permission details before updating for audit
      const { data: perm } = await supabase.from("role_permissions").select("role_name, section").eq("id", id).maybeSingle();
      const { error } = await supabase.from("role_permissions").update({ [field]: value }).eq("id", id);
      if (error) throw error;
      await logAudit(supabase, staffUser, "update_permission", "permission", id, { role_name: perm?.role_name, section: perm?.section, field, value });
      return json({ success: true });
    }

    if (action === "assign-role" && req.method === "POST") {
      if (staffUser.staffRole !== "super_admin") return json({ error: "Only super admins can assign roles" }, 403);
      const { user_id: emailOrId, role } = await req.json();
      let userId = emailOrId;
      if (emailOrId.includes("@")) {
        const { data: profile } = await supabase.from("profiles").select("id").eq("email", emailOrId).maybeSingle();
        if (!profile) return json({ error: "User not found with that email" }, 404);
        userId = profile.id;
      }
      const { error } = await supabase.from("user_roles").upsert({ user_id: userId, role }, { onConflict: "user_id,role" });
      if (error) throw error;
      await logAudit(supabase, staffUser, "assign_role", "user_role", userId, { role, email: emailOrId });
      return json({ success: true });
    }

    if (action === "remove-role" && req.method === "POST") {
      if (staffUser.staffRole !== "super_admin") return json({ error: "Only super admins can remove roles" }, 403);
      const { user_id, role } = await req.json();
      const { error } = await supabase.from("user_roles").delete().eq("user_id", user_id).eq("role", role);
      if (error) throw error;
      await logAudit(supabase, staffUser, "remove_role", "user_role", user_id, { role });
      return json({ success: true });
    }

    if (action === "audit-logs") {
      if (staffUser.staffRole !== "super_admin" && staffUser.staffRole !== "admin") return json({ error: "Unauthorized" }, 403);
      const { data } = await supabase.from("audit_logs").select("*").order("created_at", { ascending: false }).limit(200);
      return json(data || []);
    }

    // ---- OVERVIEW ----
    if (action === "overview") {
      const { data: gws } = await supabase.from("gameweeks").select("id, status").in("status", ["open", "closed"]);
      const gwIds = (gws || []).map((g: any) => g.id);
      let totalEntries = 0, uniqueUsers = 0;
      if (gwIds.length > 0) {
        const { count } = await supabase.from("entries").select("id", { count: "exact", head: true }).in("gameweek_id", gwIds);
        totalEntries = count ?? 0;
        const { data: users } = await supabase.from("entries").select("user_id").in("gameweek_id", gwIds);
        uniqueUsers = new Set((users || []).map((u: any) => u.user_id)).size;
      }
      const fourteenDaysAgo = new Date(Date.now() - 14 * 86400000).toISOString();
      const { data: recentEntries } = await supabase.from("entries").select("created_at").gte("created_at", fourteenDaysAgo);
      const dailyMap: Record<string, number> = {};
      for (let i = 13; i >= 0; i--) { const d = new Date(Date.now() - i * 86400000); dailyMap[d.toISOString().slice(0, 10)] = 0; }
      for (const e of recentEntries || []) { const day = e.created_at.slice(0, 10); if (dailyMap[day] !== undefined) dailyMap[day]++; }
      const dailyEntries = Object.entries(dailyMap).map(([date, count]) => ({ date, count }));
      // Total wallet balance across all users
      const { data: balanceData } = await supabase.from("profiles").select("wallet_balance");
      const totalWalletBalance = (balanceData || []).reduce((sum: number, p: any) => sum + (Number(p.wallet_balance) || 0), 0);
      return json({ totalEntries, revenue: totalEntries * 100, activeUsers: uniqueUsers, dailyEntries, totalWalletBalance });
    }

    // ---- GAMEWEEKS ----
    if (action === "list-gameweeks") {
      const [{ data: gws }, { data: entryRows }] = await Promise.all([
        supabase.from("gameweeks").select("*").order("season", { ascending: false }).order("gw_number", { ascending: false }),
        supabase.from("entries").select("gameweek_id"),
      ]);
      const entryCounts: Record<string, number> = {};
      for (const row of entryRows || []) {
        entryCounts[row.gameweek_id] = (entryCounts[row.gameweek_id] || 0) + 1;
      }
      return json((gws || []).map((gw: any) => ({ ...gw, entry_count: entryCounts[gw.id] || 0, revenue: (entryCounts[gw.id] || 0) * 100 })));
    }
    if (action === "create-gameweek" && req.method === "POST") {
      const body = await req.json();
      const { data, error } = await supabase.from("gameweeks").insert({ league: body.league, gw_number: body.gw_number, deadline: body.deadline, season: body.season, status: "open" }).select().single();
      if (error) throw error;
      return json(data);
    }
    if (action === "update-gameweek-status" && req.method === "POST") {
      const { id, status } = await req.json();
      const { error } = await supabase.from("gameweeks").update({ status }).eq("id", id);
      if (error) throw error;
      return json({ success: true });
    }

    // ---- PLAYERS ----
    if (action === "list-players") {
      const { data } = await supabase.from("players").select("*").order("league").order("club").order("name");
      return json(data);
    }
    if (action === "add-player" && req.method === "POST") {
      const body = await req.json();
      const { data, error } = await supabase.from("players").insert(body).select().single();
      if (error) throw error;
      return json(data);
    }
    if (action === "toggle-player" && req.method === "POST") {
      const { id, is_active } = await req.json();
      await supabase.from("players").update({ is_active }).eq("id", id);
      return json({ success: true });
    }
    if (action === "bulk-toggle-players" && req.method === "POST") {
      const { club, league, is_active } = await req.json();
      let q = supabase.from("players").update({ is_active });
      if (club) q = q.eq("club", club);
      if (league) q = q.eq("league", league);
      await q;
      return json({ success: true });
    }
    if (action === "import-players" && req.method === "POST") {
      const { players } = await req.json();
      const { data, error } = await supabase.from("players").insert(players).select();
      if (error) throw error;
      return json({ imported: (data || []).length });
    }

    // ---- SCORING ----
    // Compute fantasy points for a single player using the official 5Liga rubric.
    function computePlayerPoints(stats: any, position: string, ctx?: { isWc?: boolean; roundType?: string | null }) {
      const breakdown: Record<string, number> = {};
      const lines: { label: string; points: number }[] = [];
      const add = (key: string, label: string, points: number) => {
        if (!points) return;
        breakdown[key] = (breakdown[key] || 0) + points;
        lines.push({ label, points });
      };
      const minutes = stats.minutes_played || 0;
      if (minutes > 0) {
        if (minutes >= 62) add("playing_62", "Played 62+ minutes", 2);
        else add("playing_61", "Played up to 61 minutes", 1);
        if (minutes >= 90) add("full_90", "Played the full 90 minutes", 1);
      }
      const goals = stats.goals || 0;
      if (goals > 0) {
        const perGoal = position === "GK" || position === "DEF" ? 7 : position === "MID" ? 5 : 4;
        add("goals", `${goals} goal(s) ×${perGoal}`, goals * perGoal);
        if (goals === 2) add("brace_bonus", "Bonus: scored 2 goals", 4);
        else if (goals >= 3) add("hattrick_bonus", "Bonus: scored 3+ goals", 7);
      }
      const assists = stats.assists || 0;
      if (assists > 0) add("assists", `${assists} assist(s) ×3`, assists * 3);
      if (stats.clean_sheet && minutes >= 60) {
        if (position === "GK" || position === "DEF") add("clean_sheet", "Clean sheet", 4);
        else if (position === "MID") add("clean_sheet", "Clean sheet", 1);
      }
      if (position === "GK") {
        const saveBlocks = Math.floor((stats.saves || 0) / 3);
        if (saveBlocks > 0) add("saves", `${saveBlocks} × (3 saves)`, saveBlocks);
        const psaves = stats.penalty_saves || 0;
        if (psaves > 0) add("penalty_saves", `${psaves} penalty save(s) ×5`, psaves * 5);
        const ssaves = stats.shootout_saves || 0;
        if (ctx?.isWc && ssaves > 0) add("shootout_saves", `${ssaves} shootout save(s) ×8`, ssaves * 8);
      }
      const pmiss = stats.penalty_misses || 0;
      if (pmiss > 0) add("penalty_misses", `${pmiss} penalty miss(es) ×-2`, pmiss * -2);
      if ((position === "GK" || position === "DEF") && (stats.goals_conceded || 0) > 0) {
        const blocks = Math.floor(stats.goals_conceded / 2);
        if (blocks > 0) add("goals_conceded", `${blocks} × (2 conceded)`, blocks * -1);
      }
      if ((stats.yellow_cards || 0) > 0) add("yellow_card", `${stats.yellow_cards} yellow`, stats.yellow_cards * -1);
      if ((stats.red_cards || 0) > 0) add("red_card", `${stats.red_cards} red`, stats.red_cards * -3);
      if ((stats.own_goals || 0) > 0) add("own_goals", `${stats.own_goals} own goal(s) ×-2`, stats.own_goals * -2);

      let wcBonus = 0;
      if (ctx?.isWc) {
        if (stats.man_of_match) { add("man_of_match", "Man of the Match", 5); wcBonus += 5; }
        const isKnockout = ctx.roundType && ctx.roundType !== "group_stage";
        if (isKnockout && stats.advancement_bonus && minutes > 0) {
          add("advancement_bonus", "Nation advanced", 3); wcBonus += 3;
        }
        if (ctx.isWc && (stats.shootout_saves || 0) > 0) {
          wcBonus += (stats.shootout_saves || 0) * 8;
        }
      }
      const total = lines.reduce((s, l) => s + l.points, 0);
      return { breakdown: { ...breakdown, _lines: lines }, total, wcBonus };
    }


    if (action === "list-gw-players") {
      const gwId = url.searchParams.get("gameweek_id");
      if (!gwId) return json({ error: "gameweek_id required" }, 400);
      const { data: entries } = await supabase.from("entries").select("players").eq("gameweek_id", gwId);
      const ids = new Set<string>();
      for (const e of entries || []) {
        const ps = Array.isArray(e.players) ? e.players : [];
        for (const p of ps as any[]) if (p?.id) ids.add(p.id);
      }
      const idList = [...ids];
      if (idList.length === 0) return json({ players: [], stats: [] });
      const { data: players } = await supabase.from("players").select("id, name, club, position, league").in("id", idList);
      const { data: stats } = await supabase.from("player_match_stats").select("*").eq("gameweek_id", gwId);
      return json({ players: players || [], stats: stats || [] });
    }

    if (action === "save-player-stats" && req.method === "POST") {
      const { gameweek_id, player_id, stats } = await req.json();
      if (!gameweek_id || !player_id) return json({ error: "gameweek_id and player_id required" }, 400);
      const row = { gameweek_id, player_id, ...stats };
      const { error } = await supabase
        .from("player_match_stats")
        .upsert(row, { onConflict: "gameweek_id,player_id" });
      if (error) throw error;
      await logAudit(supabase, staffUser, "save_player_stats", "player_match_stats", player_id, { gameweek_id });
      return json({ success: true });
    }

    if (action === "bulk-save-player-stats" && req.method === "POST") {
      const { gameweek_id, rows } = await req.json();
      if (!gameweek_id || !Array.isArray(rows)) return json({ error: "gameweek_id and rows required" }, 400);
      const upserts = rows.map((r: any) => ({ gameweek_id, ...r }));
      if (upserts.length === 0) return json({ success: true, saved: 0 });
      const { error } = await supabase
        .from("player_match_stats")
        .upsert(upserts, { onConflict: "gameweek_id,player_id" });
      if (error) throw error;
      await logAudit(supabase, staffUser, "bulk_save_player_stats", "player_match_stats", gameweek_id, { count: upserts.length });
      return json({ success: true, saved: upserts.length });
    }

    if (action === "run-scoring" && req.method === "POST") {
      const guard = requireElevated(staffUser); if (guard) return guard;
      const { gameweek_id, force } = await req.json();
      const startTime = Date.now();
      const { data: gw } = await supabase.from("gameweeks").select("*").eq("id", gameweek_id).single();
      if (!gw) return json({ error: "Gameweek not found" }, 404);
      if (gw.status === "scored" && !force) return json({ error: "Gameweek already scored" }, 400);
      const { data: entries } = await supabase.from("entries").select("id, user_id, players, created_at").eq("gameweek_id", gameweek_id);
      if (!entries || entries.length === 0) {
        await supabase.from("scores").delete().eq("gameweek_id", gameweek_id);
        await supabase.from("gameweeks").update({ status: "scored" }).eq("id", gameweek_id);
        await logAudit(supabase, staffUser, force ? "rescore_gameweek" : "run_scoring", "gameweek", gameweek_id, {
          entries_scored: 0, players_with_stats: 0, players_missing: 0, force: !!force,
        });
        return json({
          success: true,
          message: `GW${gw.gw_number} ${gw.league} marked as scored — no entries to process`,
          entries_scored: 0, players_with_stats: 0, players_missing: 0, elapsed: "0.0",
        });
      }

      // Load all per-player stats for this gameweek into a map
      const { data: statsRows } = await supabase
        .from("player_match_stats")
        .select("*")
        .eq("gameweek_id", gameweek_id);
      const statsMap = new Map<string, any>();
      for (const s of statsRows || []) statsMap.set(s.player_id, s);

      // Wipe any previous score rows for this GW (idempotency)
      await supabase.from("scores").delete().eq("gameweek_id", gameweek_id);

      const isWc = !!gw.is_wc;
      const roundType = gw.round_type || null;

      const scoreInserts: any[] = [];
      const entryUpdates: { id: string; user_id: string; total_points: number; created_at: string }[] = [];
      let playersWithStats = 0;
      let playersMissing = 0;

      // Pre-compute Golden Boot top-3 across all scored WC gameweeks so far + this one
      const goldenBootIds = new Set<string>();
      if (isWc) {
        const { data: wcGws } = await supabase.from("gameweeks").select("id").eq("is_wc", true);
        const wcGwIds = (wcGws || []).map((g: any) => g.id);
        if (wcGwIds.length > 0) {
          const { data: allStats } = await supabase
            .from("player_match_stats")
            .select("player_id, goals")
            .in("gameweek_id", wcGwIds);
          const totals = new Map<string, number>();
          for (const s of allStats || []) {
            totals.set(s.player_id, (totals.get(s.player_id) || 0) + (s.goals || 0));
          }
          const top3 = [...totals.entries()]
            .filter(([, g]) => g > 0)
            .sort((a, b) => b[1] - a[1])
            .slice(0, 3)
            .map(([id]) => id);
          for (const id of top3) goldenBootIds.add(id);
        }
      }

      for (const entry of entries) {
        const players = Array.isArray(entry.players) ? entry.players : [];
        let entryTotal = 0;
        for (const p of players as any[]) {
          const stats = statsMap.get(p.id);
          if (stats) playersWithStats++; else playersMissing++;
          const safeStats = stats || {
            minutes_played: 0, goals: 0, assists: 0, clean_sheet: false,
            saves: 0, penalty_saves: 0, penalty_misses: 0, goals_conceded: 0,
            yellow_cards: 0, red_cards: 0, own_goals: 0,
            man_of_match: false, advancement_bonus: false, shootout_saves: 0,
          };
          const { breakdown, total, wcBonus } = computePlayerPoints(safeStats, p.position, { isWc, roundType });
          let playerTotal = total;
          let bonusPts = wcBonus;
          if (isWc && goldenBootIds.has(p.id)) {
            (breakdown as any).golden_boot = ((breakdown as any).golden_boot || 0) + 2;
            (breakdown as any)._lines = [ ...((breakdown as any)._lines || []), { label: "Golden Boot top-3", points: 2 } ];
            playerTotal += 2;
            bonusPts += 2;
          }
          entryTotal += playerTotal;
          scoreInserts.push({
            entry_id: entry.id,
            player_id: p.id,
            gameweek_id,
            points_breakdown: breakdown,
            total_points: playerTotal,
            wc_bonus_points: bonusPts,
          });
        }
        entryUpdates.push({ id: entry.id, user_id: (entry as any).user_id, total_points: entryTotal, created_at: entry.created_at });
      }

      if (scoreInserts.length > 0) await supabase.from("scores").insert(scoreInserts);
      for (const upd of entryUpdates) {
        await supabase.from("entries").update({ total_points: upd.total_points }).eq("id", upd.id);
      }
      entryUpdates.sort((a, b) => {
        if (b.total_points !== a.total_points) return b.total_points - a.total_points;
        return new Date(a.created_at).getTime() - new Date(b.created_at).getTime();
      });
      for (let i = 0; i < entryUpdates.length; i++) {
        await supabase.from("entries").update({ rank: i + 1 }).eq("id", entryUpdates[i].id);
      }
      await supabase.from("gameweeks").update({ status: "scored" }).eq("id", gameweek_id);

      // Upsert WC tournament standings
      if (isWc) {
        const isKnockout = roundType && roundType !== "group_stage";
        const userBest = new Map<string, number>();
        for (const u of entryUpdates) {
          const cur = userBest.get(u.user_id) ?? -1;
          if (u.total_points > cur) userBest.set(u.user_id, u.total_points);
        }
        for (const [uid, mdScore] of userBest) {
          const { data: existing } = await supabase
            .from("wc_tournament_standings")
            .select("*")
            .eq("user_id", uid)
            .maybeSingle();
          if (existing) {
            const newBest = Math.max(existing.best_match_day_score || 0, mdScore);
            await supabase.from("wc_tournament_standings").update({
              total_points: (existing.total_points || 0) + mdScore,
              match_days_played: (existing.match_days_played || 0) + 1,
              best_match_day_score: newBest,
              best_match_day_id: newBest === mdScore ? gameweek_id : existing.best_match_day_id,
              knockout_points: (existing.knockout_points || 0) + (isKnockout ? mdScore : 0),
              last_updated_at: new Date().toISOString(),
            }).eq("user_id", uid);
          } else {
            await supabase.from("wc_tournament_standings").insert({
              user_id: uid,
              total_points: mdScore,
              match_days_played: 1,
              best_match_day_score: mdScore,
              best_match_day_id: gameweek_id,
              knockout_points: isKnockout ? mdScore : 0,
              last_updated_at: new Date().toISOString(),
            });
          }
        }
      }

      await logAudit(supabase, staffUser, force ? "rescore_gameweek" : "run_scoring", "gameweek", gameweek_id, {
        entries_scored: entries.length, players_with_stats: playersWithStats, players_missing: playersMissing, force: !!force, is_wc: isWc,
      });
      const elapsed = ((Date.now() - startTime) / 1000).toFixed(1);
      const note = playersMissing > 0 ? ` (${playersMissing} player slot(s) had no stats — counted as 0)` : "";
      const verb = force ? "re-scored" : "scored";
      const label = isWc ? `MD${gw.gw_number} WC` : `GW${gw.gw_number} ${gw.league}`;
      return json({
        success: true,
        message: `${label} ${verb} — ${entries.length} entries in ${elapsed}s${note}`,
        entries_scored: entries.length,
        players_with_stats: playersWithStats,
        players_missing: playersMissing,
        elapsed,
      });
    }

    // Recalculate Golden Boot bonuses across all WC scored gameweeks
    if (action === "recalc-wc-golden-boot" && req.method === "POST") {
      const guard = requireElevated(staffUser); if (guard) return guard;
      const { data: wcGws } = await supabase.from("gameweeks").select("id, gw_number").eq("is_wc", true).eq("status", "scored");
      const wcGwIds = (wcGws || []).map((g: any) => g.id);
      if (wcGwIds.length === 0) return json({ success: true, message: "No WC gameweeks scored yet.", updated: 0 });
      const { data: allStats } = await supabase
        .from("player_match_stats")
        .select("player_id, goals")
        .in("gameweek_id", wcGwIds);
      const totals = new Map<string, number>();
      for (const s of allStats || []) totals.set(s.player_id, (totals.get(s.player_id) || 0) + (s.goals || 0));
      const top3 = new Set(
        [...totals.entries()].filter(([, g]) => g > 0).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([id]) => id)
      );
      // Reset and re-apply golden_boot bonus across all WC scores
      const { data: scoreRows } = await supabase
        .from("scores")
        .select("id, entry_id, player_id, points_breakdown, total_points, wc_bonus_points, gameweek_id")
        .in("gameweek_id", wcGwIds);
      let updated = 0;
      const entryDelta = new Map<string, number>();
      for (const sr of scoreRows || []) {
        const bd: any = sr.points_breakdown || {};
        const had = (bd.golden_boot || 0) > 0;
        const should = top3.has(sr.player_id);
        if (had === should) continue;
        const delta = should ? 2 : -2;
        const newBd = { ...bd };
        if (should) {
          newBd.golden_boot = 2;
          newBd._lines = [ ...(newBd._lines || []).filter((l: any) => l.label !== "Golden Boot top-3"), { label: "Golden Boot top-3", points: 2 } ];
        } else {
          delete newBd.golden_boot;
          newBd._lines = (newBd._lines || []).filter((l: any) => l.label !== "Golden Boot top-3");
        }
        await supabase.from("scores").update({
          points_breakdown: newBd,
          total_points: (sr.total_points || 0) + delta,
          wc_bonus_points: (sr.wc_bonus_points || 0) + delta,
        }).eq("id", sr.id);
        entryDelta.set(sr.entry_id, (entryDelta.get(sr.entry_id) || 0) + delta);
        updated++;
      }
      // Apply deltas to entries
      for (const [entryId, delta] of entryDelta) {
        const { data: e } = await supabase.from("entries").select("total_points").eq("id", entryId).single();
        await supabase.from("entries").update({ total_points: (e?.total_points || 0) + delta }).eq("id", entryId);
      }
      await logAudit(supabase, staffUser, "recalc_golden_boot", "wc", null, { top3: [...top3], updated });
      return json({ success: true, message: `Recalculated Golden Boot — ${updated} score row(s) updated, top 3: ${[...top3].length}`, updated });
    }



    if (action === "list-scoring-audit") {
      const { data: logs } = await supabase
        .from("audit_logs")
        .select("id, action, actor_email, target_id, details, created_at")
        .in("action", ["run_scoring", "rescore_gameweek"])
        .order("created_at", { ascending: false })
        .limit(50);
      const gwIds = [...new Set((logs || []).map((l: any) => l.target_id).filter(Boolean))];
      const { data: gws } = gwIds.length
        ? await supabase.from("gameweeks").select("id, gw_number, league").in("id", gwIds)
        : { data: [] as any[] };
      const gwMap = new Map((gws || []).map((g: any) => [g.id, g]));
      const rows = (logs || []).map((l: any) => {
        const g = gwMap.get(l.target_id);
        return { ...l, gw_label: g ? `GW${g.gw_number} — ${g.league}` : "—" };
      });
      return json(rows);
    }

    // ---- ENTRIES ----
    if (action === "list-entries") {
      const league = url.searchParams.get("league");
      const gwId = url.searchParams.get("gameweek_id");
      const search = url.searchParams.get("search");
      const ticket = url.searchParams.get("ticket");

      let q = supabase.from("entries").select("id, ticket_number, user_id, gameweek_id, players, total_points, rank, created_at").order("created_at", { ascending: false }).limit(500);
      if (gwId) q = q.eq("gameweek_id", gwId);
      if (ticket) q = q.ilike("ticket_number", `%${ticket}%`);

      const { data: entries, error } = await q;
      if (error) throw error;

      const gwIds = [...new Set((entries || []).map((e: any) => e.gameweek_id))];
      const { data: gws } = await supabase.from("gameweeks").select("id, league, gw_number, status").in("id", gwIds.length ? gwIds : ["none"]);
      const gwMap = new Map((gws || []).map((g: any) => [g.id, g]));

      const userIds = [...new Set((entries || []).map((e: any) => e.user_id))];
      const { data: profiles } = await supabase.from("profiles").select("id, display_name, phone, is_suspended").in("id", userIds.length ? userIds : ["none"]);
      const profileMap = new Map((profiles || []).map((p: any) => [p.id, p]));

      let rows = (entries || []).map((e: any) => {
        const gw = gwMap.get(e.gameweek_id) || {};
        const profile = profileMap.get(e.user_id) || {};
        return { ...e, league: (gw as any).league, gw_number: (gw as any).gw_number, gw_status: (gw as any).status, display_name: (profile as any).display_name || "Player", phone: (profile as any).phone, is_suspended: (profile as any).is_suspended };
      });

      if (league) rows = rows.filter((r: any) => r.league === league);
      if (search) {
        const s = search.toLowerCase();
        rows = rows.filter((r: any) => (r.display_name || "").toLowerCase().includes(s) || (r.phone || "").includes(s));
      }

      const userEntryMap = new Map<string, any[]>();
      for (const r of rows) { const arr = userEntryMap.get(r.user_id) || []; arr.push(r); userEntryMap.set(r.user_id, arr); }
      for (const [, userEntries] of userEntryMap) {
        if (userEntries.length < 3) continue;
        const playerSets = userEntries.map((e: any) => { const ps = Array.isArray(e.players) ? e.players : []; return ps.map((p: any) => p.id || p.name).sort().join(","); });
        const counts = new Map<string, number>();
        for (const ps of playerSets) counts.set(ps, (counts.get(ps) || 0) + 1);
        for (let i = 0; i < userEntries.length; i++) { const ps = playerSets[i]; if ((counts.get(ps) || 0) >= 3) userEntries[i].suspicious = true; }
      }
      return json(rows);
    }

    // ---- PRIZES ----
    if (action === "prize-list") {
      const gwId = url.searchParams.get("gameweek_id");
      if (!gwId) return json({ error: "gameweek_id required" }, 400);
      const { data: entries } = await supabase.from("entries").select("id, ticket_number, user_id, total_points, rank").eq("gameweek_id", gwId).order("rank", { ascending: true }).limit(30);
      const userIds = [...new Set((entries || []).map((e: any) => e.user_id))];
      const { data: profiles } = await supabase.from("profiles").select("id, display_name").in("id", userIds.length ? userIds : ["none"]);
      const profileMap = new Map((profiles || []).map((p: any) => [p.id, p.display_name]));
      const { data: payments } = await supabase.from("prize_payments").select("*").eq("gameweek_id", gwId);
      const paymentMap = new Map((payments || []).map((p: any) => [p.entry_id, p]));
      const rows = (entries || []).filter((e: any) => e.rank && e.rank <= 30).map((e: any) => ({
        entry_id: e.id, ticket_number: e.ticket_number, user_id: e.user_id,
        display_name: profileMap.get(e.user_id) || "Player", total_points: e.total_points, rank: e.rank,
        prize_amount: PRIZE_MAP[e.rank] || 0, payment_status: paymentMap.get(e.id)?.payment_status || "pending", paid_at: paymentMap.get(e.id)?.paid_at || null,
      }));
      const totalAwarded = rows.reduce((s: number, r: any) => s + (r.payment_status === "paid" ? r.prize_amount : 0), 0);
      const totalPending = rows.reduce((s: number, r: any) => s + (r.payment_status !== "paid" ? r.prize_amount : 0), 0);
      return json({ rows, totalAwarded, totalPending });
    }

    if (action === "process-prizes" && req.method === "POST") {
      const guard = requireElevated(staffUser); if (guard) return guard;
      const { gameweek_id } = await req.json();
      const { data: entries } = await supabase.from("entries").select("id, user_id, rank").eq("gameweek_id", gameweek_id).lte("rank", 30).order("rank");
      const inserts = (entries || []).filter((e: any) => e.rank && PRIZE_MAP[e.rank]).map((e: any) => ({
        gameweek_id, entry_id: e.id, user_id: e.user_id, rank: e.rank,
        prize_amount: PRIZE_MAP[e.rank], payment_status: "paid", paid_at: new Date().toISOString(),
      }));
      await supabase.from("prize_payments").delete().eq("gameweek_id", gameweek_id);
      if (inserts.length > 0) await supabase.from("prize_payments").insert(inserts);
      return json({ success: true, processed: inserts.length });
    }

    if (action === "mark-paid" && req.method === "POST") {
      const { gameweek_id, entry_id, user_id, rank, prize_amount } = await req.json();
      await supabase.from("prize_payments").delete().eq("entry_id", entry_id);
      await supabase.from("prize_payments").insert({ gameweek_id, entry_id, user_id, rank, prize_amount, payment_status: "paid", paid_at: new Date().toISOString() });
      return json({ success: true });
    }

    if (action === "prize-history") {
      const { data } = await supabase.from("prize_payments").select("*").order("created_at", { ascending: false }).limit(500);
      const gwIds = [...new Set((data || []).map((p: any) => p.gameweek_id))];
      const { data: gws } = await supabase.from("gameweeks").select("id, league, gw_number").in("id", gwIds.length ? gwIds : ["none"]);
      const gwMap = new Map((gws || []).map((g: any) => [g.id, g]));
      const rows = (data || []).map((p: any) => { const gw = gwMap.get(p.gameweek_id) || {}; return { ...p, league: (gw as any).league, gw_number: (gw as any).gw_number }; });
      return json(rows);
    }

    // ---- USERS ----
    if (action === "list-users") {
      const search = url.searchParams.get("search");
      const { data: profiles } = await supabase.from("profiles").select("*").order("created_at", { ascending: false }).limit(500);
      const { data: allEntries } = await supabase.from("entries").select("user_id");
      const entryCounts = new Map<string, number>();
      for (const e of allEntries || []) entryCounts.set(e.user_id, (entryCounts.get(e.user_id) || 0) + 1);
      let rows = (profiles || []).map((p: any) => ({ ...p, entry_count: entryCounts.get(p.id) || 0 }));
      if (search) {
        const s = search.toLowerCase();
        rows = rows.filter((r: any) => (r.display_name || "").toLowerCase().includes(s) || (r.phone || "").includes(s) || (r.email || "").toLowerCase().includes(s));
      }
      return json(rows);
    }

    if (action === "user-entries") {
      const userId = url.searchParams.get("user_id");
      if (!userId) return json({ error: "user_id required" }, 400);
      const { data: entries } = await supabase.from("entries").select("id, ticket_number, gameweek_id, players, total_points, rank, created_at").eq("user_id", userId).order("created_at", { ascending: false });
      const gwIds = [...new Set((entries || []).map((e: any) => e.gameweek_id))];
      const { data: gws } = await supabase.from("gameweeks").select("id, league, gw_number").in("id", gwIds.length ? gwIds : ["none"]);
      const gwMap = new Map((gws || []).map((g: any) => [g.id, g]));
      const rows = (entries || []).map((e: any) => { const gw = gwMap.get(e.gameweek_id) || {}; return { ...e, league: (gw as any).league, gw_number: (gw as any).gw_number }; });
      return json(rows);
    }

    if (action === "suspend-user" && req.method === "POST") {
      const guard = requireElevated(staffUser); if (guard) return guard;
      const { user_id, is_suspended } = await req.json();
      const { error } = await supabase.from("profiles").update({ is_suspended }).eq("id", user_id);
      if (error) throw error;
      return json({ success: true });
    }

    // ---- AGENTS (LIST + STATUS) ----
    if (action === "list-agents") {
      const [{ data: agents }, { data: devices }, { data: entries }] = await Promise.all([
        supabase.from("agents").select("*").order("created_at", { ascending: false }),
        supabase.from("agent_devices").select("agent_id, status, licence_end"),
        supabase.from("entries").select("agent_id").not("agent_id", "is", null),
      ]);
      const today = new Date().toISOString().slice(0, 10);
      const activeDeviceCount = new Map<string, number>();
      for (const d of devices || []) {
        if (d.status === "active" && d.licence_end && d.licence_end >= today) {
          activeDeviceCount.set(d.agent_id, (activeDeviceCount.get(d.agent_id) || 0) + 1);
        }
      }
      const entryCount = new Map<string, number>();
      for (const e of entries || []) entryCount.set(e.agent_id!, (entryCount.get(e.agent_id!) || 0) + 1);
      const rows = (agents || []).map((a: any) => ({
        ...a,
        active_devices: activeDeviceCount.get(a.id) || 0,
        total_entries: entryCount.get(a.id) || 0,
      }));
      return json(rows);
    }

    // ---- NETWORK SUMMARY METRICS ----
    if (action === "agents-summary") {
      const [{ data: agents }, { data: devices }, { data: licenceTx }] = await Promise.all([
        supabase.from("agents").select("id, status, wallet_balance"),
        supabase.from("agent_devices").select("status, licence_end"),
        supabase.from("agent_wallet_transactions").select("amount").eq("type", "licence_fee"),
      ]);
      const today = new Date().toISOString().slice(0, 10);
      const totalAgents = (agents || []).length;
      const activeAgents = (agents || []).filter((a: any) => a.status === "active").length;
      const pendingAgents = (agents || []).filter((a: any) => a.status === "pending").length;
      const suspendedAgents = (agents || []).filter((a: any) => a.status === "suspended").length;
      const activeLicences = (devices || []).filter((d: any) => d.status === "active" && d.licence_end && d.licence_end >= today).length;
      // licence fees are stored as negative (debit). Sum of absolute values = revenue collected.
      const networkRevenue = (licenceTx || []).reduce((s: number, t: any) => s + Math.abs(Number(t.amount) || 0), 0);
      const walletFloat = (agents || []).reduce((s: number, a: any) => s + (Number(a.wallet_balance) || 0), 0);
      const lowBalance = (agents || []).filter((a: any) => Number(a.wallet_balance) < 5000 && Number(a.wallet_balance) > 0).length;
      const zeroBalance = (agents || []).filter((a: any) => Number(a.wallet_balance) <= 0 && a.status === "active").length;
      return json({
        totalAgents, activeAgents, pendingAgents, suspendedAgents,
        activeLicences, networkRevenue, walletFloat, lowBalance, zeroBalance,
      });
    }

    // ---- AGENT PROFILE ----
    if (action === "agent-profile") {
      const agentId = url.searchParams.get("agent_id");
      if (!agentId) return json({ error: "agent_id required" }, 400);
      const [{ data: agent }, { data: devices }, { data: txns }, { data: entries }] = await Promise.all([
        supabase.from("agents").select("*").eq("id", agentId).maybeSingle(),
        supabase.from("agent_devices").select("*").eq("agent_id", agentId).order("created_at", { ascending: false }),
        supabase.from("agent_wallet_transactions").select("*").eq("agent_id", agentId).order("created_at", { ascending: false }).limit(200),
        supabase.from("entries").select("id, ticket_number, customer_phone, total_points, rank, created_at, gameweek_id, device_id")
          .eq("agent_id", agentId).order("created_at", { ascending: false }).limit(200),
      ]);
      if (!agent) return json({ error: "Agent not found" }, 404);
      const gwIds = [...new Set((entries || []).map((e: any) => e.gameweek_id))];
      const { data: gws } = gwIds.length
        ? await supabase.from("gameweeks").select("id, league, gw_number, status").in("id", gwIds)
        : { data: [] as any[] };
      const gwMap = new Map((gws || []).map((g: any) => [g.id, g]));
      const enrichedEntries = (entries || []).map((e: any) => {
        const gw: any = gwMap.get(e.gameweek_id) || {};
        return { ...e, league: gw.league, gw_number: gw.gw_number, gw_status: gw.status };
      });
      return json({ agent, devices: devices || [], transactions: txns || [], entries: enrichedEntries });
    }

    // ---- UPDATE AGENT (status / details) ----
    if (action === "update-agent-status" && req.method === "POST") {
      const guard = requireElevated(staffUser); if (guard) return guard;
      const body = await req.json();
      const { agent_id, status, agent_code, reason } = body || {};
      if (!agent_id || !["pending", "active", "suspended"].includes(status)) {
        return json({ error: "Invalid agent_id or status" }, 400);
      }
      const { data: existing } = await supabase.from("agents").select("status, agent_code, business_name, contact_name, phone").eq("id", agent_id).maybeSingle();
      if (!existing) return json({ error: "Agent not found" }, 404);

      const updates: Record<string, unknown> = { status };
      let assignedCode = existing.agent_code as string | null;

      // Auto-generate agent_code on first activation
      if (status === "active" && !existing.agent_code) {
        if (agent_code) {
          assignedCode = agent_code;
        } else {
          const { data: last } = await supabase.from("agents")
            .select("agent_code")
            .not("agent_code", "is", null)
            .order("agent_code", { ascending: false })
            .limit(1);
          const lastCode = (last?.[0]?.agent_code as string | undefined) ?? null;
          const next = lastCode ? parseInt(lastCode.replace("AGT-", ""), 10) + 1 : 1;
          assignedCode = `AGT-${String(next).padStart(5, "0")}`;
        }
        updates.agent_code = assignedCode;
      } else if (agent_code) {
        updates.agent_code = agent_code;
        assignedCode = agent_code;
      }

      const { error } = await supabase.from("agents").update(updates).eq("id", agent_id);
      if (error) throw error;
      await logAudit(supabase, staffUser, `agent_${status}`, "agent", agent_id, { agent_code: assignedCode, reason });

      // Fire welcome SMS on first activation
      if (status === "active" && existing.status !== "active" && existing.phone) {
        try {
          const message = `Welcome to the 5Liga Agent Network! Your agent code is ${assignedCode}. Log in at 5liga.com/agent`;
          await supabase.functions.invoke("send-sms", {
            body: { to: existing.phone, message, template: "agent_welcome", metadata: { agent_id, agent_code: assignedCode } },
          });
        } catch (e) {
          console.error("Welcome SMS failed", e);
        }
      }
      return json({ success: true, agent_code: assignedCode });
    }

    if (action === "update-agent-details" && req.method === "POST") {
      const { agent_id, business_name, contact_name, email, state, lga, address } = await req.json();
      if (!agent_id) return json({ error: "agent_id required" }, 400);
      const updates: Record<string, unknown> = {};
      if (business_name !== undefined) updates.business_name = business_name;
      if (contact_name !== undefined) updates.contact_name = contact_name;
      if (email !== undefined) updates.email = email;
      if (state !== undefined) updates.state = state;
      if (lga !== undefined) updates.lga = lga;
      if (address !== undefined) updates.address = address;
      const { error } = await supabase.from("agents").update(updates).eq("id", agent_id);
      if (error) throw error;
      await logAudit(supabase, staffUser, "agent_details_updated", "agent", agent_id, updates);
      return json({ success: true });
    }

    if (action === "credit-agent-wallet" && req.method === "POST") {
      const guard = requireElevated(staffUser); if (guard) return guard;
      const { agent_id, amount, description, reference } = await req.json();
      const amt = Number(amount);
      if (!agent_id || !Number.isFinite(amt) || amt === 0) return json({ error: "agent_id and non-zero amount required" }, 400);

      // Read current balance
      const { data: agent } = await supabase.from("agents").select("wallet_balance").eq("id", agent_id).maybeSingle();
      if (!agent) return json({ error: "Agent not found" }, 404);
      const current = Number(agent.wallet_balance) || 0;
      const newBalance = current + amt;
      if (newBalance < 0) return json({ error: "Adjustment would make balance negative" }, 400);

      const { error: updErr } = await supabase.from("agents").update({ wallet_balance: newBalance }).eq("id", agent_id);
      if (updErr) throw updErr;
      const { error: txErr } = await supabase.from("agent_wallet_transactions").insert({
        agent_id,
        type: amt > 0 ? "admin_credit" : "admin_debit",
        amount: amt,
        balance_after: newBalance,
        description: description || (amt > 0 ? "Admin credit" : "Admin adjustment"),
        reference: reference || null,
      });
      if (txErr) throw txErr;
      await logAudit(supabase, staffUser, "agent_wallet_adjusted", "agent", agent_id, { amount: amt, description, reference, new_balance: newBalance });
      return json({ success: true, new_balance: newBalance });
    }

    // ---- DEVICES (NETWORK-WIDE) ----
    if (action === "list-devices") {
      const status = url.searchParams.get("status");
      const agentId = url.searchParams.get("agent_id");
      const state = url.searchParams.get("state");
      let q = supabase.from("agent_devices").select("*").order("created_at", { ascending: false });
      if (agentId) q = q.eq("agent_id", agentId);
      if (status === "active" || status === "suspended") q = q.eq("status", status);
      const { data: devices, error } = await q;
      if (error) throw error;

      const today = new Date().toISOString().slice(0, 10);
      const agentIds = [...new Set((devices || []).map((d: any) => d.agent_id))];
      const { data: agents } = agentIds.length
        ? await supabase.from("agents").select("id, business_name, contact_name, phone, state, agent_code").in("id", agentIds)
        : { data: [] as any[] };
      const agentMap = new Map((agents || []).map((a: any) => [a.id, a]));
      let rows = (devices || []).map((d: any) => {
        const a: any = agentMap.get(d.agent_id) || {};
        const expired = !d.licence_end || d.licence_end < today;
        const effective_status = d.status === "suspended" ? "suspended" : (expired ? "expired" : "active");
        return {
          ...d,
          business_name: a.business_name,
          contact_name: a.contact_name,
          phone: a.phone,
          state: a.state,
          agent_code: a.agent_code,
          effective_status,
        };
      });
      if (status === "expired") rows = rows.filter((r: any) => r.effective_status === "expired");
      if (state) rows = rows.filter((r: any) => r.state === state);
      return json(rows);
    }

    if (action === "bulk-device-action" && req.method === "POST") {
      if (staffUser.staffRole !== "super_admin") return json({ error: "Only super admins can bulk-modify devices" }, 403);
      const { device_ids, op } = await req.json();
      if (!Array.isArray(device_ids) || device_ids.length === 0) return json({ error: "device_ids required" }, 400);
      if (!["expire", "suspend", "reactivate"].includes(op)) return json({ error: "Invalid op" }, 400);

      let updates: Record<string, unknown>;
      if (op === "expire") {
        updates = { licence_end: new Date(Date.now() - 86400000).toISOString().slice(0, 10) };
      } else if (op === "suspend") {
        updates = { status: "suspended" };
      } else {
        updates = { status: "active" };
      }
      const { error } = await supabase.from("agent_devices").update(updates).in("id", device_ids);
      if (error) throw error;
      await logAudit(supabase, staffUser, `bulk_device_${op}`, "agent_devices", null, { device_ids, count: device_ids.length });
      return json({ success: true, updated: device_ids.length });
    }

    if (action === "device-licence-revenue") {
      // Group licence_fee debits by month for the last 12 months
      const since = new Date();
      since.setMonth(since.getMonth() - 11);
      since.setDate(1); since.setHours(0, 0, 0, 0);
      const { data: txns } = await supabase
        .from("agent_wallet_transactions")
        .select("amount, created_at")
        .eq("type", "licence_fee")
        .gte("created_at", since.toISOString());
      const buckets: Record<string, number> = {};
      // Pre-fill 12 months
      for (let i = 0; i < 12; i++) {
        const d = new Date(since); d.setMonth(d.getMonth() + i);
        const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
        buckets[key] = 0;
      }
      for (const t of txns || []) {
        const k = (t.created_at as string).slice(0, 7);
        buckets[k] = (buckets[k] ?? 0) + Math.abs(Number(t.amount) || 0);
      }
      const rows = Object.entries(buckets).map(([month, revenue]) => ({ month, revenue }));
      return json(rows);
    }

    if (action === "upcoming-expirations") {
      const today = new Date().toISOString().slice(0, 10);
      const in30 = new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);
      const { data: devices } = await supabase
        .from("agent_devices")
        .select("id, device_id, device_name, licence_end, agent_id, status")
        .gte("licence_end", today)
        .lte("licence_end", in30)
        .eq("status", "active")
        .order("licence_end", { ascending: true });
      const agentIds = [...new Set((devices || []).map((d: any) => d.agent_id))];
      const { data: agents } = agentIds.length
        ? await supabase.from("agents").select("id, business_name, contact_name, phone, state, agent_code").in("id", agentIds)
        : { data: [] as any[] };
      const agentMap = new Map((agents || []).map((a: any) => [a.id, a]));
      const rows = (devices || []).map((d: any) => {
        const a: any = agentMap.get(d.agent_id) || {};
        const days = Math.ceil((new Date(d.licence_end).getTime() - Date.now()) / 86400000);
        return { ...d, business_name: a.business_name, contact_name: a.contact_name, phone: a.phone, state: a.state, agent_code: a.agent_code, days_until_expiry: days };
      });
      return json(rows);
    }

    // ---- WALLET OVERSIGHT ----
    if (action === "agent-wallet-oversight") {
      const { data: agents } = await supabase.from("agents").select("id, agent_code, business_name, contact_name, phone, state, status, wallet_balance").order("wallet_balance", { ascending: true });
      return json(agents || []);
    }

    // ---- PRICING ----
    if (action === "get-agent-pricing") {
      const { data } = await supabase.from("agent_pricing").select("*").order("updated_at", { ascending: false }).limit(1).maybeSingle();
      return json(data || null);
    }

    if (action === "update-agent-pricing" && req.method === "POST") {
      const guard = requireElevated(staffUser); if (guard) return guard;
      const { device_licence_annual, entry_cost, min_wallet_topup } = await req.json();
      const updates: Record<string, unknown> = { updated_at: new Date().toISOString() };
      if (device_licence_annual !== undefined) updates.device_licence_annual = Number(device_licence_annual);
      if (entry_cost !== undefined) updates.entry_cost = Number(entry_cost);
      if (min_wallet_topup !== undefined) updates.min_wallet_topup = Number(min_wallet_topup);
      // Validate
      for (const [k, v] of Object.entries(updates)) {
        if (k === "updated_at") continue;
        if (!Number.isFinite(v as number) || (v as number) < 0) return json({ error: `Invalid ${k}` }, 400);
      }
      const { data: existing } = await supabase.from("agent_pricing").select("id").order("updated_at", { ascending: false }).limit(1).maybeSingle();
      if (existing) {
        const { error } = await supabase.from("agent_pricing").update(updates).eq("id", existing.id);
        if (error) throw error;
      } else {
        const { error } = await supabase.from("agent_pricing").insert(updates);
        if (error) throw error;
      }
      await logAudit(supabase, staffUser, "agent_pricing_updated", "agent_pricing", null, updates);
      return json({ success: true });
    }

    // ---- ADMIN RENEW DEVICE LICENCE ----
    if (action === "renew-device" && req.method === "POST") {
      const { device_uuid } = await req.json();
      if (!device_uuid || typeof device_uuid !== "string") {
        return json({ error: "device_uuid required" }, 400);
      }
      const { data: dev } = await supabase
        .from("agent_devices")
        .select("id, agent_id, device_id, device_name, licence_end")
        .eq("id", device_uuid)
        .maybeSingle();
      if (!dev) return json({ error: "Device not found" }, 404);

      const { data, error } = await supabase.rpc("agent_renew_device", { _device_uuid: device_uuid });
      if (error) return json({ error: error.message }, 400);
      const result = Array.isArray(data) ? data[0] : data;

      await logAudit(supabase, staffUser, "device_renewed", "agent_device", dev.id, {
        device_id: dev.device_id,
        agent_id: dev.agent_id,
        previous_licence_end: dev.licence_end,
        new_licence_end: result?.licence_end,
        new_balance: result?.new_balance,
      });
      return json({ licence_end: result?.licence_end, new_balance: result?.new_balance });
    }


    if (action === "agent-performance") {
      const gwId = url.searchParams.get("gameweek_id");
      const stateFilter = url.searchParams.get("state");

      // Pricing for revenue calc
      const { data: pricing } = await supabase.from("agent_pricing").select("entry_cost").order("updated_at", { ascending: false }).limit(1).maybeSingle();
      const entryCost = Number(pricing?.entry_cost) || 100;

      // Entries (optionally filtered by gw)
      let eq = supabase.from("entries").select("agent_id, gameweek_id, total_points").not("agent_id", "is", null);
      if (gwId) eq = eq.eq("gameweek_id", gwId);
      const { data: entries } = await eq;

      // Aggregate
      const perAgent = new Map<string, { entries: number; top_score: number }>();
      for (const e of entries || []) {
        const cur = perAgent.get(e.agent_id!) || { entries: 0, top_score: 0 };
        cur.entries += 1;
        if ((e.total_points ?? 0) > cur.top_score) cur.top_score = e.total_points ?? 0;
        perAgent.set(e.agent_id!, cur);
      }

      const today = new Date().toISOString().slice(0, 10);
      const { data: devices } = await supabase.from("agent_devices").select("agent_id, status, licence_end");
      const activeDeviceCount = new Map<string, number>();
      for (const d of devices || []) {
        if (d.status === "active" && d.licence_end && d.licence_end >= today) {
          activeDeviceCount.set(d.agent_id, (activeDeviceCount.get(d.agent_id) || 0) + 1);
        }
      }

      const { data: agents } = await supabase.from("agents").select("id, agent_code, business_name, state, status");
      let rows = (agents || []).map((a: any) => {
        const agg = perAgent.get(a.id) || { entries: 0, top_score: 0 };
        const devs = activeDeviceCount.get(a.id) || 0;
        return {
          agent_id: a.id,
          agent_code: a.agent_code,
          business_name: a.business_name,
          state: a.state,
          status: a.status,
          entries: agg.entries,
          revenue: agg.entries * entryCost,
          active_devices: devs,
          avg_per_device: devs > 0 ? Math.round((agg.entries / devs) * 10) / 10 : 0,
          top_score: agg.top_score,
        };
      });
      if (stateFilter) rows = rows.filter((r: any) => r.state === stateFilter);
      rows.sort((a: any, b: any) => b.entries - a.entries);
      return json({ rows, entry_cost: entryCost });
    }

    if (action === "state-performance") {
      const gwId = url.searchParams.get("gameweek_id");

      const { data: pricing } = await supabase.from("agent_pricing").select("entry_cost").order("updated_at", { ascending: false }).limit(1).maybeSingle();
      const entryCost = Number(pricing?.entry_cost) || 100;

      const { data: agents } = await supabase.from("agents").select("id, state, status");
      const stateOfAgent = new Map<string, string>();
      const stateAgentCounts = new Map<string, { total: number; active: number }>();
      for (const a of agents || []) {
        const st = (a.state && a.state.trim()) || "Unknown";
        stateOfAgent.set(a.id, st);
        const cur = stateAgentCounts.get(st) || { total: 0, active: 0 };
        cur.total += 1;
        if (a.status === "active") cur.active += 1;
        stateAgentCounts.set(st, cur);
      }

      const today = new Date().toISOString().slice(0, 10);
      const { data: devices } = await supabase.from("agent_devices").select("agent_id, status, licence_end");
      const stateDevices = new Map<string, number>();
      for (const d of devices || []) {
        if (d.status === "active" && d.licence_end && d.licence_end >= today) {
          const st = stateOfAgent.get(d.agent_id) || "Unknown";
          stateDevices.set(st, (stateDevices.get(st) || 0) + 1);
        }
      }

      let eq = supabase.from("entries").select("agent_id").not("agent_id", "is", null);
      if (gwId) eq = eq.eq("gameweek_id", gwId);
      const { data: entries } = await eq;
      const stateEntries = new Map<string, number>();
      for (const e of entries || []) {
        const st = stateOfAgent.get(e.agent_id!) || "Unknown";
        stateEntries.set(st, (stateEntries.get(st) || 0) + 1);
      }

      const allStates = new Set<string>([
        ...stateAgentCounts.keys(),
        ...stateDevices.keys(),
        ...stateEntries.keys(),
      ]);

      const rows = Array.from(allStates).map((st) => {
        const counts = stateAgentCounts.get(st) || { total: 0, active: 0 };
        const ents = stateEntries.get(st) || 0;
        const devs = stateDevices.get(st) || 0;
        return {
          state: st,
          agents_total: counts.total,
          agents_active: counts.active,
          active_devices: devs,
          entries: ents,
          revenue: ents * entryCost,
          avg_per_agent: counts.active > 0 ? Math.round((ents / counts.active) * 10) / 10 : 0,
        };
      });

      rows.sort((a, b) => b.entries - a.entries || b.agents_active - a.agents_active);

      const totals = rows.reduce(
        (acc, r) => ({
          entries: acc.entries + r.entries,
          revenue: acc.revenue + r.revenue,
          agents_active: acc.agents_active + r.agents_active,
          active_devices: acc.active_devices + r.active_devices,
        }),
        { entries: 0, revenue: 0, agents_active: 0, active_devices: 0 },
      );

      return json({ rows, totals, entry_cost: entryCost, states_with_activity: rows.filter((r) => r.entries > 0).length });
    }

    if (action === "live-terminals") {
      const { data: sessions } = await supabase
        .from("device_sessions")
        .select("id, agent_id, device_uuid, session_token, created_at, last_seen_at, expires_at, locked, fingerprint_hash")
        .is("ended_at", null)
        .gt("expires_at", new Date().toISOString())
        .order("last_seen_at", { ascending: false });

      const list = sessions || [];
      const agentIds = [...new Set(list.map((s: any) => s.agent_id))];
      const deviceIds = [...new Set(list.map((s: any) => s.device_uuid))];
      const sessionIds = list.map((s: any) => s.id);

      const [{ data: agents }, { data: devices }, { data: customerSessions }] = await Promise.all([
        agentIds.length
          ? supabase.from("agents").select("id, business_name, agent_code, state, wallet_balance, status").in("id", agentIds)
          : Promise.resolve({ data: [] as any[] }),
        deviceIds.length
          ? supabase.from("agent_devices").select("id, device_id, device_name, licence_end").in("id", deviceIds)
          : Promise.resolve({ data: [] as any[] }),
        sessionIds.length
          ? supabase.from("terminal_customer_sessions")
              .select("id, device_session_id, gameweek_id, league, credits_purchased, credits_used, amount_charged, customer_phone, created_at, status")
              .in("device_session_id", sessionIds)
              .eq("status", "active")
          : Promise.resolve({ data: [] as any[] }),
      ]);

      const agentMap = new Map((agents || []).map((a: any) => [a.id, a]));
      const deviceMap = new Map((devices || []).map((d: any) => [d.id, d]));
      const csMap = new Map((customerSessions || []).map((c: any) => [c.device_session_id, c]));

      const rows = list.map((s: any) => {
        const a: any = agentMap.get(s.agent_id) || {};
        const d: any = deviceMap.get(s.device_uuid) || {};
        const cs: any = csMap.get(s.id);
        return {
          session_id: s.id,
          agent_id: s.agent_id,
          agent_code: a.agent_code,
          business_name: a.business_name,
          state: a.state,
          wallet_balance: Number(a.wallet_balance ?? 0),
          agent_status: a.status,
          device_uuid: s.device_uuid,
          device_id: d.device_id,
          device_name: d.device_name,
          licence_end: d.licence_end,
          locked: s.locked,
          last_seen_at: s.last_seen_at,
          created_at: s.created_at,
          expires_at: s.expires_at,
          customer_session: cs ? {
            id: cs.id,
            league: cs.league,
            gameweek_id: cs.gameweek_id,
            credits_purchased: cs.credits_purchased,
            credits_used: cs.credits_used,
            credits_remaining: Math.max(cs.credits_purchased - cs.credits_used, 0),
            amount_charged: Number(cs.amount_charged),
            customer_phone: cs.customer_phone,
            started_at: cs.created_at,
          } : null,
        };
      });

      return json({ rows, count: rows.length, with_customer: rows.filter((r: any) => r.customer_session).length });
    }

    if (action === "force-end-session" && req.method === "POST") {
      if (staffUser.staffRole !== "super_admin") return json({ error: "Only super admins can force-end terminal sessions" }, 403);
      const { session_id } = await req.json();
      if (!session_id) return json({ error: "session_id required" }, 400);
      const { data, error } = await supabase.rpc("admin_force_end_device_session", { _session_id: session_id });
      if (error) return json({ error: error.message }, 400);
      const result = (data && data[0]) || { refunded: 0, agent_new_balance: 0, customer_session_ended: false };
      await logAudit(supabase, staffUser, "force_end_terminal_session", "device_session", session_id, result);
      return json({ ok: true, ...result });
    }

    return json({ error: "Unknown action" }, 400);
  } catch (err: any) {
    console.error("Admin error:", err);
    return json({ error: "Internal server error" }, 500);
  }
});
