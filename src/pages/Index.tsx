import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Trophy, Users, Zap, Target, Star, MessageSquare, Hash, Globe, Smartphone, ChevronRight, ArrowRight } from "lucide-react";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import heroStadium from "@/assets/hero-stadium.jpg";

const steps = [
  { icon: Users, title: "Subscribe", desc: "Create your account via SMS, USSD, or web", emoji: "📲" },
  { icon: Target, title: "Pick 5", desc: "Choose 5 players from EPL or La Liga fixtures", emoji: "⚽" },
  { icon: Hash, title: "Pay ₦100", desc: "One entry costs just ₦100 from your wallet", emoji: "💰" },
  { icon: Zap, title: "Score Points", desc: "Earn points from real match performances", emoji: "⚡" },
  { icon: Trophy, title: "Win Prizes", desc: "Top the leaderboard and claim cash prizes", emoji: "🏆" },
];

const eplPrizes = [
  { rank: "1st", amount: "₦100,000", highlight: true },
  { rank: "2nd", amount: "₦75,000", highlight: true },
  { rank: "3rd", amount: "₦50,000", highlight: true },
  { rank: "4th–10th", amount: "₦10,000 each", highlight: false },
  { rank: "11th–20th", amount: "₦5,000 airtime", highlight: false },
  { rank: "21st–30th", amount: "₦1,000 airtime", highlight: false },
];

const channels = [
  { icon: MessageSquare, title: "SMS", instruction: "Send 5LIGA to 40404", desc: "Play from any phone — no internet needed" },
  { icon: Hash, title: "USSD", instruction: "Dial *347*5#", desc: "Instant access, works on all networks" },
  { icon: Globe, title: "Web", instruction: "5liga.com", desc: "Full experience on any browser" },
  { icon: Smartphone, title: "App", instruction: "Install PWA", desc: "Add to your home screen for quick access" },
];

const stats = [
  { value: "50K+", label: "Active Players" },
  { value: "₦5M+", label: "Prizes Paid" },
  { value: "200+", label: "Gameweeks" },
];

const Index = () => {
  const [ticker, setTicker] = useState({ gw: "", league: "", deadline: "", pool: "₦355,000" });

  useEffect(() => {
    const fetchActiveGw = async () => {
      const { data } = await supabase
        .from("gameweeks")
        .select("*")
        .eq("status", "open")
        .order("deadline", { ascending: true })
        .limit(1);
      if (data && data.length > 0) {
        const gw = data[0];
        setTicker({
          gw: `GW${gw.gw_number}`,
          league: gw.league,
          deadline: gw.deadline,
          pool: "₦355,000",
        });
      }
    };
    fetchActiveGw();
  }, []);

  const [countdown, setCountdown] = useState("");
  useEffect(() => {
    if (!ticker.deadline) return;
    const update = () => {
      const diff = new Date(ticker.deadline).getTime() - Date.now();
      if (diff <= 0) { setCountdown("Closed"); return; }
      const h = Math.floor(diff / 3600000);
      const m = Math.floor((diff % 3600000) / 60000);
      setCountdown(`${h}hrs ${m}min`);
    };
    update();
    const id = setInterval(update, 60000);
    return () => clearInterval(id);
  }, [ticker.deadline]);

  return (
    <div className="flex flex-col">
      {/* Hero */}
      <section className="relative overflow-hidden bg-accent py-24 md:py-40">
        {/* Stadium background */}
        <img src={heroStadium} alt="" width={1920} height={1080} className="absolute inset-0 w-full h-full object-cover" />
        <div className="absolute inset-0 bg-accent/80 backdrop-blur-[2px]" />
        <div className="absolute inset-0 overflow-hidden">
          <div className="absolute -top-32 -right-32 w-96 h-96 rounded-full bg-primary/20 blur-3xl animate-float" />
          <div className="absolute -bottom-20 right-1/4 w-64 h-64 rounded-full bg-gold/10 blur-3xl animate-float" style={{ animationDelay: "2s" }} />
        </div>

        <div className="container text-center relative z-10">

          <h1 className="text-5xl md:text-7xl lg:text-8xl font-black text-accent-foreground mb-6 animate-fade-in-up stagger-2 leading-tight tracking-tight">
            Pick 5.<br />
            <span className="gradient-text">Beat the rest.</span>
          </h1>

          <p className="text-lg md:text-xl text-accent-foreground/70 max-w-lg mx-auto mb-10 animate-fade-in-up stagger-3">
            Select 5 players each gameweek, compete against thousands, and win real cash prizes every week.
          </p>

          <div className="flex flex-col sm:flex-row gap-4 justify-center items-stretch animate-fade-in-up stagger-4">
            <Link to="/play?league=EPL" className="w-full sm:w-56">
              <Button size="lg" className="text-base font-bold px-6 py-6 w-full h-full whitespace-nowrap bg-primary-foreground text-primary hover:bg-primary-foreground/90 shadow-lg hover:shadow-xl transition-all hover:-translate-y-0.5">
                🏴󠁧󠁢󠁥󠁮󠁧󠁿 Play EPL
                <ArrowRight className="ml-2 h-5 w-5" />
              </Button>
            </Link>
            <Link to="/play?league=La Liga" className="w-full sm:w-56">
              <button className="inline-flex items-center justify-center gap-2 text-base font-bold px-6 py-6 w-full h-full whitespace-nowrap rounded-md border border-white/30 bg-transparent text-white hover:bg-white/10 transition-all hover:-translate-y-0.5">
                🇪🇸 Play La Liga
                <ArrowRight className="ml-2 h-5 w-5" />
              </button>
            </Link>
            <Link to="/play?league=WC2026" className="w-full sm:w-56">
              <button className="inline-flex items-center justify-center gap-2 text-base font-bold px-6 py-6 w-full h-full whitespace-nowrap rounded-md bg-[#E6A800] text-black hover:bg-[#E6A800]/90 shadow-lg hover:shadow-xl transition-all hover:-translate-y-0.5">
                ★ Play 2026 World Cup
                <ArrowRight className="ml-2 h-5 w-5" />
              </button>
            </Link>
          </div>


          {/* Stats row */}
          <div className="flex items-center justify-center gap-8 md:gap-16 mt-16 animate-fade-in-up stagger-5">
            {stats.map((stat, i) => (
              <div key={i} className="text-center">
                <div className="text-2xl md:text-3xl font-black text-accent-foreground">{stat.value}</div>
                <div className="text-xs md:text-sm text-accent-foreground/60 font-medium">{stat.label}</div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Ticker */}
      {ticker.gw && (
        <div className="bg-primary text-primary-foreground py-2.5 overflow-hidden">
          <div className="container flex items-center justify-center gap-3 text-sm font-medium">
            <span className="inline-block w-2 h-2 rounded-full bg-emerald animate-pulse" />
            <span>
              {ticker.gw} {ticker.league} — Deadline in {countdown} · Prize pool: {ticker.pool}
            </span>
            <Link to="/play" className="ml-2 underline underline-offset-2 hover:no-underline">
              Play now →
            </Link>
          </div>
        </div>
      )}

      {/* How it works */}
      <section className="py-20 md:py-28 bg-card relative overflow-hidden">
        <div className="container relative z-10">
          <div className="text-center mb-14">
            <span className="text-sm font-bold uppercase tracking-widest text-primary mb-2 block">Simple & Fun</span>
            <h2 className="text-3xl md:text-4xl font-black">How It Works</h2>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-5 gap-4 md:gap-6">
            {steps.map((step, i) => (
              <div
                key={i}
                className="group relative flex flex-col items-center text-center p-6 md:p-8 rounded-2xl bg-background border border-border/60 hover:border-primary/40 hover:shadow-lg transition-all duration-300 hover:-translate-y-1"
              >
                <div className="absolute -top-3 -right-3 text-xs font-black bg-primary text-primary-foreground w-7 h-7 rounded-full flex items-center justify-center">
                  {i + 1}
                </div>
                <div className="text-4xl mb-4">{step.emoji}</div>
                <h3 className="font-bold text-base mb-1">{step.title}</h3>
                <p className="text-sm text-muted-foreground leading-relaxed">{step.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Prizes */}
      <section className="py-20 md:py-28 relative overflow-hidden">
        <div className="absolute inset-0 bg-gradient-to-b from-background via-background to-card" />
        <div className="container relative z-10">
          <div className="text-center mb-14">
            <span className="text-sm font-bold uppercase tracking-widest text-gold mb-2 block">💰 Real Cash Prizes</span>
            <h2 className="text-3xl md:text-4xl font-black">Win Big Every Gameweek</h2>
            <p className="text-muted-foreground mt-3 max-w-md mx-auto">
              Cash prizes for top performers. The more you play, the more you can win.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 max-w-3xl mx-auto">
            {["EPL", "La Liga"].map((league) => (
              <div key={league} className="rounded-2xl border bg-card p-6 hover:shadow-lg transition-shadow">
                <h3 className="font-bold text-lg mb-5 text-center flex items-center justify-center gap-2">
                  <span className="text-2xl">{league === "EPL" ? "🏴󠁧󠁢󠁥󠁮󠁧󠁿" : "🇪🇸"}</span>
                  {league} Prizes
                </h3>
                <div className="space-y-1.5">
                  {eplPrizes.map((p) => (
                    <div
                      key={p.rank}
                      className={`flex justify-between items-center py-2.5 px-4 rounded-lg text-sm transition-colors ${
                        p.highlight
                          ? "bg-primary/10 border border-primary/20"
                          : "even:bg-muted/50"
                      }`}
                    >
                      <span className="font-semibold">{p.rank}</span>
                      <span className={`font-bold ${p.highlight ? "text-primary text-base" : "text-muted-foreground"}`}>
                        {p.amount}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>

          {/* Grand prize */}
          <div className="mt-10 text-center">
            <div className="inline-block px-10 py-6 rounded-2xl bg-accent text-accent-foreground animate-pulse-glow">
              <p className="text-sm font-medium opacity-80 mb-1">🏆 Season Grand Prize</p>
              <p className="text-4xl md:text-5xl font-black gradient-text">₦1,000,000</p>
              <p className="text-sm opacity-70 mt-2">For the overall season winner</p>
            </div>
          </div>
        </div>
      </section>

      {/* Channels */}
      <section className="py-20 md:py-28 bg-card">
        <div className="container">
          <div className="text-center mb-14">
            <span className="text-sm font-bold uppercase tracking-widest text-primary mb-2 block">📱 Multi-Channel</span>
            <h2 className="text-3xl md:text-4xl font-black">Play Anywhere</h2>
            <p className="text-muted-foreground mt-3">Multiple channels to play — pick what works for you</p>
          </div>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4 max-w-3xl mx-auto">
            {channels.map((ch) => (
              <div key={ch.title} className="group flex flex-col items-center text-center p-6 rounded-2xl bg-background border hover:border-primary/40 hover:shadow-lg transition-all duration-300 hover:-translate-y-1">
                <div className="w-14 h-14 rounded-2xl bg-primary/10 flex items-center justify-center mb-4 group-hover:bg-primary/20 transition-colors">
                  <ch.icon className="h-7 w-7 text-primary" />
                </div>
                <h3 className="font-bold mb-1">{ch.title}</h3>
                <p className="text-sm font-semibold text-primary mb-1">{ch.instruction}</p>
                <p className="text-xs text-muted-foreground">{ch.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Final CTA */}
      <section className="py-20 md:py-28 bg-accent text-center relative overflow-hidden">
        <div className="absolute inset-0 overflow-hidden">
          <div className="absolute -top-20 left-1/4 w-64 h-64 rounded-full bg-primary/20 blur-3xl" />
          <div className="absolute -bottom-20 right-1/4 w-72 h-72 rounded-full bg-gold/10 blur-3xl" />
        </div>
        <div className="container relative z-10">
          <h2 className="text-3xl md:text-5xl font-black text-accent-foreground mb-4">
            Ready to play?
          </h2>
          <p className="text-accent-foreground/70 mb-8 text-lg max-w-md mx-auto">
            Join thousands of Nigerian football fans competing every week.
          </p>
          <Link to="/play">
            <Button size="lg" className="text-base font-bold px-10 py-7 bg-primary-foreground text-primary hover:bg-primary-foreground/90 shadow-xl hover:shadow-2xl transition-all hover:-translate-y-1">
              Get Started — It's Free
              <ChevronRight className="ml-1 h-5 w-5" />
            </Button>
          </Link>
        </div>
      </section>

      {/* Footer */}
      <footer className="py-10 border-t text-center text-sm text-muted-foreground bg-background">
        <p className="font-medium">© 2026 5Liga. All rights reserved.</p>
      </footer>
    </div>
  );
};

export default Index;
