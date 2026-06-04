import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";

const AgentLogin = () => {
  const navigate = useNavigate();
  const [phone, setPhone] = useState("");
  const [otp, setOtp] = useState("");
  const [step, setStep] = useState<"phone" | "otp">("phone");
  const [loading, setLoading] = useState(false);

  const fullPhone = () => {
    const clean = phone.replace(/\D/g, "").replace(/^0/, "");
    return `+234${clean}`;
  };

  const sendOtp = async () => {
    if (!phone) return;
    setLoading(true);
    // Verify the phone belongs to a registered agent before sending OTP
    const { data: agent, error: lookupErr } = await supabase
      .from("agents")
      .select("id, status")
      .eq("phone", fullPhone())
      .maybeSingle();

    if (lookupErr) {
      setLoading(false);
      toast.error(lookupErr.message);
      return;
    }
    if (!agent) {
      setLoading(false);
      toast.error("No agent found with this phone number. Please register first.");
      return;
    }
    if (agent.status === "pending") {
      setLoading(false);
      toast.error("Your account is pending approval. Please wait for activation.");
      return;
    }
    if (agent.status === "suspended") {
      setLoading(false);
      toast.error("Your account is suspended. Contact support.");
      return;
    }

    const { error } = await supabase.auth.signInWithOtp({ phone: fullPhone() });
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
    const { error } = await supabase.auth.verifyOtp({ phone: fullPhone(), token: otp, type: "sms" });
    setLoading(false);
    if (error) {
      toast.error(error.message);
    } else {
      toast.success("Welcome back!");
      navigate("/agent/dashboard");
    }
  };

  return (
    <div className="min-h-[80vh] flex items-center justify-center px-4">
      <div className="w-full max-w-sm">
        <div className="text-center mb-8">
          <h1 className="text-2xl font-bold">Agent Login</h1>
          <p className="text-muted-foreground text-sm mt-1">Sign in to your agent dashboard</p>
        </div>

        <div className="space-y-4">
          {step === "phone" ? (
            <>
              <div className="space-y-2">
                <Label htmlFor="phone">Phone Number</Label>
                <div className="flex gap-2">
                  <span className="flex items-center px-3 rounded-md border bg-muted text-sm font-medium">+234</span>
                  <Input id="phone" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="8012345678" maxLength={11} />
                </div>
              </div>
              <Button className="w-full min-h-[44px]" onClick={sendOtp} disabled={loading}>
                {loading ? "Checking…" : "Send OTP"}
              </Button>
            </>
          ) : (
            <>
              <div className="space-y-2">
                <Label htmlFor="otp">Enter OTP</Label>
                <Input id="otp" value={otp} onChange={(e) => setOtp(e.target.value)} placeholder="123456" maxLength={6} />
              </div>
              <Button className="w-full min-h-[44px]" onClick={verifyOtp} disabled={loading}>
                {loading ? "Verifying…" : "Sign In"}
              </Button>
              <button className="text-sm text-primary hover:underline w-full text-center" onClick={() => setStep("phone")}>
                Use a different number
              </button>
            </>
          )}

          <p className="text-center text-sm text-muted-foreground pt-4">
            Not an agent yet?{" "}
            <Link to="/agent/register" className="text-primary font-medium hover:underline">Register here</Link>
          </p>
        </div>
      </div>
    </div>
  );
};

export default AgentLogin;
