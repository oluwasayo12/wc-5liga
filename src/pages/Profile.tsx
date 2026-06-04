import { useState, useEffect } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { toast } from "sonner";
import { Pencil, Check, Trophy, Star, Calendar, Target } from "lucide-react";
import { useNavigate } from "react-router-dom";

const NOTIF_LABELS: Record<string, string> = {
  gw_reminder_24h: "GW deadline reminder (24hrs before)",
  gw_reminder_2h: "GW deadline reminder (2hrs before)",
  points_notification: "Points notification (after GW scored)",
  prize_winner: "Prize winner notification",
  new_gameweek: "New gameweek opened alert",
  announcements: "Platform announcements",
};

const Profile = () => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [editingName, setEditingName] = useState(false);
  const [editingEmail, setEditingEmail] = useState(false);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");

  const { user, isReady } = useAuth();

  useEffect(() => {
    if (isReady && !user) navigate("/login");
  }, [user, isReady, navigate]);

  const { data: profile, isLoading } = useQuery({
    queryKey: ["profile", user?.id],
    queryFn: async () => {
      if (!user) return null;
      const { data } = await supabase.from("profiles").select("*").eq("id", user.id).single();
      return data;
    },
    enabled: !!user,
  });

  const { data: stats } = useQuery({
    queryKey: ["profile-stats", user?.id],
    queryFn: async () => {
      if (!user) return null;
      const { data: entries } = await supabase.from("entries").select("id, gameweek_id, total_points, rank").eq("user_id", user.id);
      const allEntries = entries || [];
      const totalEntries = allEntries.length;
      const bestRank = allEntries.reduce((best: number | null, e) => {
        if (!e.rank) return best;
        return best === null ? e.rank : Math.min(best, e.rank);
      }, null);
      const prizesWon = allEntries.filter(e => e.rank && e.rank <= 30).length;

      // GWs played this season - get unique GW ids
      const { data: gws } = await supabase.from("gameweeks").select("id, league, season").eq("season", "2025/26");
      const seasonGwIds = new Set((gws || []).map(g => g.id));
      const gwsPlayed = new Set(allEntries.filter(e => seasonGwIds.has(e.gameweek_id)).map(e => e.gameweek_id)).size;

      // Favourite league
      const leagueCounts: Record<string, number> = {};
      const gwMap = new Map((gws || []).map(g => [g.id, g.league]));
      for (const e of allEntries) {
        const league = gwMap.get(e.gameweek_id);
        if (league) leagueCounts[league] = (leagueCounts[league] || 0) + 1;
      }
      const favouriteLeague = Object.entries(leagueCounts).sort((a, b) => b[1] - a[1])[0]?.[0] || null;

      return { totalEntries, bestRank, prizesWon, gwsPlayed, favouriteLeague };
    },
    enabled: !!user,
  });

  useEffect(() => {
    if (profile) {
      setName(profile.display_name || "");
      setEmail(profile.email || "");
    }
  }, [profile]);

  const updateProfile = useMutation({
    mutationFn: async (updates: { display_name?: string; email?: string; phone?: string; notification_preferences?: Record<string, boolean> }) => {
      if (!user) return;
      const { error } = await supabase.from("profiles").update(updates).eq("id", user.id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Profile updated");
      queryClient.invalidateQueries({ queryKey: ["profile"] });
      setEditingName(false);
      setEditingEmail(false);
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const handleNotifToggle = (key: string, value: boolean) => {
    if (!profile) return;
    const prefs = typeof profile.notification_preferences === "object" && profile.notification_preferences
      ? { ...(profile.notification_preferences as Record<string, boolean>) }
      : {};
    prefs[key] = value;
    updateProfile.mutate({ notification_preferences: prefs });
  };

  const notifPrefs = (typeof profile?.notification_preferences === "object" && profile?.notification_preferences
    ? profile.notification_preferences
    : {}) as Record<string, boolean>;

  const initial = (profile?.display_name || "P")[0].toUpperCase();

  if (isLoading) {
    return <div className="flex items-center justify-center min-h-[60vh]"><div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary" /></div>;
  }

  return (
    <div className="container py-8 max-w-2xl">
      {/* Header */}
      <div className="flex items-center gap-4 mb-8">
        <div className="w-16 h-16 rounded-full bg-primary flex items-center justify-center text-primary-foreground text-2xl font-bold shrink-0">
          {initial}
        </div>
        <div className="flex-1 min-w-0">
          {editingName ? (
            <div className="flex items-center gap-2">
              <Input value={name} onChange={(e) => setName(e.target.value)} className="h-9 max-w-[200px]" />
              <Button size="sm" onClick={() => updateProfile.mutate({ display_name: name })} disabled={updateProfile.isPending}>
                <Check className="h-4 w-4" />
              </Button>
            </div>
          ) : (
            <h1 className="text-xl font-bold flex items-center gap-2">
              {profile?.display_name || "Player"}
              <button onClick={() => setEditingName(true)} className="text-muted-foreground hover:text-foreground">
                <Pencil className="h-3.5 w-3.5" />
              </button>
            </h1>
          )}
          <p className="text-sm text-muted-foreground">{profile?.phone || "No phone"}</p>
          {editingEmail ? (
            <div className="flex items-center gap-2 mt-1">
              <Input value={email} onChange={(e) => setEmail(e.target.value)} className="h-8 max-w-[220px] text-sm" />
              <Button size="sm" variant="outline" onClick={() => updateProfile.mutate({ email })} disabled={updateProfile.isPending}>
                <Check className="h-3.5 w-3.5" />
              </Button>
            </div>
          ) : (
            <p className="text-sm text-muted-foreground flex items-center gap-1">
              {profile?.email || "No email"}
              <button onClick={() => setEditingEmail(true)} className="text-muted-foreground hover:text-foreground">
                <Pencil className="h-3 w-3" />
              </button>
            </p>
          )}
          {stats?.favouriteLeague && (
            <Badge variant="secondary" className="mt-2">{stats.favouriteLeague === "EPL" ? "🏴󠁧󠁢󠁥󠁮󠁧󠁿" : "🇪🇸"} {stats.favouriteLeague}</Badge>
          )}
        </div>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-8">
        <Card>
          <CardContent className="p-4 text-center">
            <Target className="h-5 w-5 mx-auto mb-1 text-primary" />
            <p className="text-2xl font-bold">{stats?.totalEntries ?? 0}</p>
            <p className="text-xs text-muted-foreground">Total Entries</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4 text-center">
            <Trophy className="h-5 w-5 mx-auto mb-1 text-primary" />
            <p className="text-2xl font-bold">{stats?.bestRank ? `#${stats.bestRank}` : "—"}</p>
            <p className="text-xs text-muted-foreground">Best Rank</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4 text-center">
            <Star className="h-5 w-5 mx-auto mb-1 text-primary" />
            <p className="text-2xl font-bold">{stats?.prizesWon ?? 0}</p>
            <p className="text-xs text-muted-foreground">Prizes Won</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4 text-center">
            <Calendar className="h-5 w-5 mx-auto mb-1 text-primary" />
            <p className="text-2xl font-bold">{stats?.gwsPlayed ?? 0}</p>
            <p className="text-xs text-muted-foreground">GWs This Season</p>
          </CardContent>
        </Card>
      </div>

      {/* Season Progress */}
      <Card className="mb-8">
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Season Prize Eligibility</CardTitle>
        </CardHeader>
        <CardContent>
          {(() => {
            const played = stats?.gwsPlayed ?? 0;
            const needed = 10;
            const pct = Math.min(100, (played / needed) * 100);
            const remaining = Math.max(0, needed - played);
            return (
              <>
                <Progress value={pct} className="h-3 mb-3" />
                <p className="text-sm">
                  <span className="font-bold">{played} of {needed}</span> gameweeks played
                  {remaining > 0
                    ? <span className="text-muted-foreground"> — {remaining} more to qualify for season prizes</span>
                    : <span className="text-primary font-semibold"> — Eligible for season prizes! ✅</span>
                  }
                </p>
              </>
            );
          })()}
        </CardContent>
      </Card>

      {/* Notification Preferences */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Notification Preferences</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {Object.entries(NOTIF_LABELS).map(([key, label]) => (
            <div key={key} className="flex items-center justify-between">
              <label className="text-sm">{label}</label>
              <Switch
                checked={notifPrefs[key] !== false}
                onCheckedChange={(v) => handleNotifToggle(key, v)}
              />
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
};

export default Profile;
