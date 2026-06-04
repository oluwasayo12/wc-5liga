import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Loader2, ShieldCheck, AlertTriangle } from "lucide-react";
import { computeFingerprint } from "@/lib/terminal-fingerprint";
import { setStoredTerminal, getStoredTerminal } from "@/hooks/use-terminal";
import { toast } from "@/hooks/use-toast";

type Step = "credentials" | "set_pin" | "confirm_pin";

const TerminalSignIn = () => {
  const navigate = useNavigate();
  const [step, setStep] = useState<Step>("credentials");
  const [agentCode, setAgentCode] = useState("");
  const [deviceId, setDeviceId] = useState("");
  const [pin, setPin] = useState("");
  const [confirmPin, setConfirmPin] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [warning, setWarning] = useState<string | null>(null);
  const [fingerprint, setFingerprint] = useState<string>("");

  // If a valid session already exists, jump straight in
  useEffect(() => {
    const existing = getStoredTerminal();
    if (existing?.token) navigate("/terminal/play", { replace: true });
  }, [navigate]);

  useEffect(() => {
    computeFingerprint().then(setFingerprint).catch(() => setFingerprint("unknown"));
  }, []);

  async function call(action: string, body: Record<string, unknown>) {
    const { data, error: fnErr } = await supabase.functions.invoke(`terminal-auth?action=${action}`, { body });
    if (fnErr) throw new Error(fnErr.message);
    return data;
  }

  async function handleSignIn(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setWarning(null);
    setLoading(true);
    try {
      // Step 1: verify
      const v = await call("verify", {
        agent_code: agentCode.trim(),
        device_id: deviceId.trim(),
        pin,
        fingerprint,
      });
      if (!v?.ok) {
        setError(v?.reason || "Sign-in failed");
        if (v?.attempts_left !== undefined && v.attempts_left < 5 && v.attempts_left > 0) {
          setError(`${v.reason} — ${v.attempts_left} attempt(s) remaining`);
        }
        return;
      }
      if (v.fingerprint_changed) {
        setWarning("This device looks different from usual. Please confirm with your agent code to continue.");
      }
      if (v.needs_pin_setup) {
        setStep("set_pin");
        setPin("");
        return;
      }
      await completeSignIn(pin);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Sign-in failed");
    } finally {
      setLoading(false);
    }
  }

  async function handleSetPin(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!/^\d{4}$/.test(pin)) {
      setError("PIN must be exactly 4 digits");
      return;
    }
    setStep("confirm_pin");
  }

  async function handleConfirmPin(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (pin !== confirmPin) {
      setError("PINs do not match");
      return;
    }
    setLoading(true);
    try {
      const setRes = await call("set-pin", {
        agent_code: agentCode.trim(),
        device_id: deviceId.trim(),
        pin,
        fingerprint,
      });
      if (setRes?.error) throw new Error(setRes.error);
      await completeSignIn(pin);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not set PIN");
    } finally {
      setLoading(false);
    }
  }

  async function completeSignIn(usePin: string) {
    const res = await call("create-session", {
      agent_code: agentCode.trim(),
      device_id: deviceId.trim(),
      pin: usePin,
      fingerprint,
    });
    if (!res?.ok || !res.session_token) {
      throw new Error(res?.error || "Could not start session");
    }

    // Exchange the magic-link OTP for a real supabase session on this device
    if (res.email && res.email_otp) {
      const { error: otpErr } = await supabase.auth.verifyOtp({
        email: res.email,
        token: res.email_otp,
        type: "magiclink",
      });
      if (otpErr) {
        // Non-fatal: terminal session still works for our edge-function calls
        console.warn("OTP exchange failed:", otpErr.message);
      }
    }

    setStoredTerminal({
      token: res.session_token,
      expires_at: res.expires_at,
      device_uuid: res.device_uuid,
      agent_id: res.agent_id,
      agent_code: res.agent_code,
      business_name: res.business_name,
      device_id: deviceId.trim(),
    });

    toast({ title: "Welcome", description: res.business_name });
    navigate("/terminal/play", { replace: true });
  }

  const title =
    step === "set_pin"
      ? "Set a 4-digit PIN for this terminal"
      : step === "confirm_pin"
        ? "Confirm your new PIN"
        : "Agent Terminal Sign-In";

  return (
    <div className="min-h-screen w-full bg-gradient-to-br from-background via-background to-muted/30 flex items-center justify-center p-4">
      <div className="w-full max-w-md">
        <div className="text-center mb-8">
          <div className="inline-flex h-16 w-16 items-center justify-center rounded-2xl bg-primary text-primary-foreground text-2xl font-bold mb-4 shadow-lg">
            5L
          </div>
          <h1 className="text-2xl font-bold tracking-tight">5Liga</h1>
          <p className="text-sm text-muted-foreground mt-1">{title}</p>
        </div>

        <div className="bg-card border rounded-xl shadow-sm p-6 space-y-4">
          {warning && (
            <Alert>
              <AlertTriangle className="h-4 w-4" />
              <AlertDescription>{warning}</AlertDescription>
            </Alert>
          )}
          {error && (
            <Alert variant="destructive">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}

          {step === "credentials" && (
            <form onSubmit={handleSignIn} className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="agent_code">Agent Code</Label>
                <Input
                  id="agent_code"
                  placeholder="AGT-00142"
                  value={agentCode}
                  onChange={(e) => setAgentCode(e.target.value.toUpperCase())}
                  autoComplete="off"
                  required
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="device_id">Device ID</Label>
                <Input
                  id="device_id"
                  placeholder="DEV-A0142-001"
                  value={deviceId}
                  onChange={(e) => setDeviceId(e.target.value.toUpperCase())}
                  autoComplete="off"
                  required
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="pin">PIN</Label>
                <Input
                  id="pin"
                  type="password"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  maxLength={4}
                  placeholder="••••"
                  value={pin}
                  onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, 4))}
                  autoComplete="off"
                />
                <p className="text-xs text-muted-foreground">
                  First time on this device? Leave blank to set a new PIN.
                </p>
              </div>
              <Button type="submit" className="w-full h-11" disabled={loading || !fingerprint}>
                {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : "Sign In"}
              </Button>
            </form>
          )}

          {step === "set_pin" && (
            <form onSubmit={handleSetPin} className="space-y-4">
              <div className="flex items-center gap-2 text-sm text-muted-foreground">
                <ShieldCheck className="h-4 w-4" />
                <span>This device has no PIN yet. Choose one now.</span>
              </div>
              <div className="space-y-2">
                <Label htmlFor="new_pin">New 4-digit PIN</Label>
                <Input
                  id="new_pin"
                  type="password"
                  inputMode="numeric"
                  maxLength={4}
                  value={pin}
                  onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, 4))}
                  autoFocus
                  required
                />
              </div>
              <Button type="submit" className="w-full h-11" disabled={loading}>
                Continue
              </Button>
            </form>
          )}

          {step === "confirm_pin" && (
            <form onSubmit={handleConfirmPin} className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="confirm_pin">Confirm PIN</Label>
                <Input
                  id="confirm_pin"
                  type="password"
                  inputMode="numeric"
                  maxLength={4}
                  value={confirmPin}
                  onChange={(e) => setConfirmPin(e.target.value.replace(/\D/g, "").slice(0, 4))}
                  autoFocus
                  required
                />
              </div>
              <Button type="submit" className="w-full h-11" disabled={loading}>
                {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : "Set PIN & Sign In"}
              </Button>
            </form>
          )}
        </div>

        <p className="text-center text-xs text-muted-foreground mt-6">
          Not a terminal device?{" "}
          <a href="/" className="underline">
            Go to 5Liga
          </a>
        </p>
      </div>
    </div>
  );
};

export default TerminalSignIn;
