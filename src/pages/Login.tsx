import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";

type LoginMethod = "phone" | "email";

const Login = () => {
  const navigate = useNavigate();
  const [method, setMethod] = useState<LoginMethod>("phone");
  const [phone, setPhone] = useState("");
  const [otp, setOtp] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [step, setStep] = useState<"phone" | "otp">("phone");
  const [loading, setLoading] = useState(false);

  const sendOtp = async () => {
    if (!phone) return;
    setLoading(true);
    const fullPhone = phone.startsWith("+234") ? phone : `+234${phone.replace(/^0/, "")}`;
    const { error } = await supabase.auth.signInWithOtp({ phone: fullPhone });
    setLoading(false);
    if (error) {
      toast.error(error.message);
    } else {
      setStep("otp");
      toast.success("OTP sent to your phone");
    }
  };

  const verifyOtp = async () => {
    if (!otp) return;
    setLoading(true);
    const fullPhone = phone.startsWith("+234") ? phone : `+234${phone.replace(/^0/, "")}`;
    const { error } = await supabase.auth.verifyOtp({ phone: fullPhone, token: otp, type: "sms" });
    setLoading(false);
    if (error) {
      toast.error(error.message);
    } else {
      toast.success("Logged in!");
      navigate("/play");
    }
  };

  const signInWithEmail = async () => {
    if (!email || !password) return;
    setLoading(true);
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    setLoading(false);
    if (error) {
      toast.error(error.message);
    } else {
      toast.success("Logged in!");
      // Auth context will pick up session and prefetch role — just navigate
      // Small delay to let onAuthStateChange fire and fetch role
      setTimeout(() => {
        navigate("/play");
      }, 100);
    }
  };

  const signInWithGoogle = async () => {
    const { error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: window.location.origin },
    });
    if (error) toast.error(error.message);
  };

  return (
    <div className="min-h-[80vh] flex items-center justify-center px-4">
      <div className="w-full max-w-sm">
        <div className="text-center mb-8">
          <h1 className="text-2xl font-bold">Welcome back</h1>
          <p className="text-muted-foreground text-sm mt-1">Log in to your 5Liga account</p>
        </div>

        {/* Demo credentials */}
        <div className="mb-6 p-4 rounded-lg border bg-muted/50">
          <p className="text-xs font-bold text-muted-foreground uppercase tracking-wider mb-2">Demo Accounts</p>
          <div className="space-y-1.5 text-xs">
            {[
              { role: "Super Admin", email: "superadmin@5liga.com", pw: "Sa1#kQz9wR!bN4xP" },
              { role: "Admin", email: "admin@5liga.com", pw: "Xk9#mLp2vR!qZ7nW" },
              { role: "Moderator", email: "mod@5liga.com", pw: "Jt4@wNc8bF!yQ3sK" },
              { role: "Player", email: "player@5liga.com", pw: "Uh6#rPx5dA!mE2jL" },
            ].map((d) => (
              <button
                key={d.role}
                type="button"
                className="w-full flex items-center justify-between p-2 rounded-md hover:bg-background transition-colors text-left"
                onClick={() => { setMethod("email"); setEmail(d.email); setPassword(d.pw); }}
              >
                <span className="font-semibold text-foreground">{d.role}</span>
                <span className="text-muted-foreground font-mono">{d.email}</span>
              </button>
            ))}
          </div>
          <p className="text-[10px] text-muted-foreground mt-2">Click to auto-fill credentials</p>
        </div>

        {/* Method toggle */}
        <div className="flex rounded-md border mb-6 overflow-hidden">
          <button
            onClick={() => setMethod("phone")}
            className={`flex-1 py-2 text-sm font-medium transition-colors ${method === "phone" ? "bg-primary text-primary-foreground" : "bg-background text-muted-foreground hover:bg-muted"}`}
          >
            Phone
          </button>
          <button
            onClick={() => setMethod("email")}
            className={`flex-1 py-2 text-sm font-medium transition-colors ${method === "email" ? "bg-primary text-primary-foreground" : "bg-background text-muted-foreground hover:bg-muted"}`}
          >
            Email
          </button>
        </div>

        <div className="space-y-4">
          {method === "phone" ? (
            step === "phone" ? (
              <>
                <div className="space-y-2">
                  <Label htmlFor="phone">Phone Number</Label>
                  <div className="flex gap-2">
                    <span className="flex items-center px-3 rounded-md border bg-muted text-sm font-medium">+234</span>
                    <Input
                      id="phone"
                      placeholder="8012345678"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                    />
                  </div>
                </div>
                <Button className="w-full" onClick={sendOtp} disabled={loading}>
                  {loading ? "Sending…" : "Send OTP"}
                </Button>
              </>
            ) : (
              <>
                <div className="space-y-2">
                  <Label htmlFor="otp">Enter OTP</Label>
                  <Input
                    id="otp"
                    placeholder="123456"
                    value={otp}
                    onChange={(e) => setOtp(e.target.value)}
                    maxLength={6}
                  />
                </div>
                <Button className="w-full" onClick={verifyOtp} disabled={loading}>
                  {loading ? "Verifying…" : "Verify & Login"}
                </Button>
                <button className="text-sm text-primary hover:underline w-full text-center" onClick={() => setStep("phone")}>
                  Change phone number
                </button>
              </>
            )
          ) : (
            <>
              <div className="space-y-2">
                <Label htmlFor="email">Email</Label>
                <Input
                  id="email"
                  type="email"
                  placeholder="you@example.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="password">Password</Label>
                <Input
                  id="password"
                  type="password"
                  placeholder="••••••••"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
              </div>
              <Button className="w-full" onClick={signInWithEmail} disabled={loading}>
                {loading ? "Signing in…" : "Sign In"}
              </Button>
              <div className="text-right">
                <Link to="/forgot-password" className="text-xs text-primary hover:underline">
                  Forgot password?
                </Link>
              </div>
            </>
          )}

          <div className="relative my-6">
            <div className="absolute inset-0 flex items-center"><span className="w-full border-t" /></div>
            <div className="relative flex justify-center text-xs"><span className="bg-background px-2 text-muted-foreground">or</span></div>
          </div>

          <Button variant="outline" className="w-full" onClick={signInWithGoogle}>
            Continue with Google
          </Button>

          <p className="text-center text-sm text-muted-foreground mt-6">
            Don't have an account?{" "}
            <Link to="/register" className="text-primary font-medium hover:underline">Register</Link>
          </p>
        </div>
      </div>
    </div>
  );
};

export default Login;
