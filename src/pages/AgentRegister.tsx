import { useState } from "react";
import { Link } from "react-router-dom";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { CheckCircle2 } from "lucide-react";
import { NIGERIAN_STATES } from "@/lib/nigeria-states";

const schema = z.object({
  business_name: z.string().trim().min(2, "Business name is required").max(120),
  contact_name: z.string().trim().min(2, "Contact name is required").max(120),
  phone: z.string().regex(/^\d{10}$/, "Enter a 10-digit number after +234, e.g. 8012345678"),
  email: z.string().trim().email("Invalid email").max(255).optional().or(z.literal("")),
  state: z.string().min(1, "Select a state"),
  lga: z.string().trim().min(2, "LGA is required").max(120),
  address: z.string().trim().min(5, "Address is required").max(300),
});

const AgentRegister = () => {
  const [form, setForm] = useState({
    business_name: "", contact_name: "", phone: "", email: "",
    state: "", lga: "", address: "",
  });
  const [agreed, setAgreed] = useState(false);
  const [loading, setLoading] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  const update = (k: keyof typeof form, v: string) => setForm((f) => ({ ...f, [k]: v }));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!agreed) { toast.error("Please agree to the Agent Terms and Conditions"); return; }

    const cleanPhone = form.phone.replace(/\D/g, "").replace(/^0/, "");
    const parsed = schema.safeParse({ ...form, phone: cleanPhone });
    if (!parsed.success) {
      toast.error(parsed.error.issues[0].message);
      return;
    }

    setLoading(true);
    const fullPhone = `+234${cleanPhone}`;
    const { error } = await supabase.from("agents").insert({
      business_name: parsed.data.business_name,
      contact_name: parsed.data.contact_name,
      phone: fullPhone,
      email: parsed.data.email || null,
      state: parsed.data.state,
      lga: parsed.data.lga,
      address: parsed.data.address,
      status: "pending",
      wallet_balance: 0,
    });
    setLoading(false);

    if (error) {
      if (error.code === "23505") {
        toast.error("An agent with this phone number is already registered");
      } else {
        toast.error(error.message);
      }
      return;
    }

    // Mock confirmation SMS — log only
    console.log("[MOCK SMS]", fullPhone, "5Liga: Your agent application has been received. We'll review and activate within 24 hours.");
    setSubmitted(true);
  };

  if (submitted) {
    return (
      <div className="min-h-[80vh] flex items-center justify-center px-4">
        <div className="w-full max-w-md text-center space-y-4">
          <div className="mx-auto w-16 h-16 rounded-full bg-primary/10 flex items-center justify-center">
            <CheckCircle2 className="h-9 w-9 text-primary" />
          </div>
          <h1 className="text-2xl font-bold">Registration submitted</h1>
          <p className="text-muted-foreground">
            Our team will activate your account within 24 hours. You'll receive an SMS once you're approved.
          </p>
          <Button asChild className="w-full"><Link to="/agent/login">Go to Agent Login</Link></Button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-[80vh] flex items-center justify-center px-4 py-8">
      <div className="w-full max-w-lg">
        <div className="text-center mb-6">
          <h1 className="text-2xl font-bold">Become a 5Liga Agent</h1>
          <p className="text-muted-foreground text-sm mt-1">Register your business to sell tickets</p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="business_name">Business Name *</Label>
            <Input id="business_name" value={form.business_name} onChange={(e) => update("business_name", e.target.value)} placeholder="e.g. Baller Sports Hub" />
          </div>

          <div className="space-y-2">
            <Label htmlFor="contact_name">Contact Name *</Label>
            <Input id="contact_name" value={form.contact_name} onChange={(e) => update("contact_name", e.target.value)} placeholder="Your full name" />
          </div>

          <div className="space-y-2">
            <Label htmlFor="phone">Phone Number *</Label>
            <div className="flex gap-2">
              <span className="flex items-center px-3 rounded-md border bg-muted text-sm font-medium">+234</span>
              <Input id="phone" value={form.phone} onChange={(e) => update("phone", e.target.value)} placeholder="8012345678" maxLength={11} />
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="email">Email <span className="text-muted-foreground font-normal">(optional)</span></Label>
            <Input id="email" type="email" value={form.email} onChange={(e) => update("email", e.target.value)} placeholder="you@example.com" />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="state">State *</Label>
              <Select value={form.state} onValueChange={(v) => update("state", v)}>
                <SelectTrigger id="state"><SelectValue placeholder="Select state" /></SelectTrigger>
                <SelectContent className="max-h-72">
                  {NIGERIAN_STATES.map((s) => <SelectItem key={s} value={s}>{s}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="lga">LGA *</Label>
              <Input id="lga" value={form.lga} onChange={(e) => update("lga", e.target.value)} placeholder="Local Government Area" />
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="address">Business Address *</Label>
            <Textarea id="address" value={form.address} onChange={(e) => update("address", e.target.value)} placeholder="Shop number, street, area" rows={3} />
          </div>

          <div className="flex items-start gap-2 pt-2">
            <Checkbox id="agree" checked={agreed} onCheckedChange={(v) => setAgreed(!!v)} className="mt-0.5" />
            <Label htmlFor="agree" className="text-sm font-normal leading-snug cursor-pointer">
              I agree to the <span className="text-primary underline">5Liga Agent Terms and Conditions</span>
            </Label>
          </div>

          <Button type="submit" className="w-full min-h-[44px]" disabled={loading || !agreed}>
            {loading ? "Submitting…" : "Register as Agent"}
          </Button>

          <p className="text-center text-sm text-muted-foreground pt-2">
            Already an agent?{" "}
            <Link to="/agent/login" className="text-primary font-medium hover:underline">Log in</Link>
          </p>
        </form>
      </div>
    </div>
  );
};

export default AgentRegister;
