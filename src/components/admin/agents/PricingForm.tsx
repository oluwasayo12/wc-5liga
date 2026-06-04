import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { adminFetch } from "@/lib/admin-api";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Loader2, Save } from "lucide-react";
import { toast } from "sonner";
import { type AgentPricing, formatNGN } from "@/lib/admin-agents-types";

const PricingForm = () => {
  const qc = useQueryClient();
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({ device_licence_annual: 15000, entry_cost: 100, min_wallet_topup: 5000 });
  const [dirty, setDirty] = useState(false);

  const { data: pricing, isLoading } = useQuery({
    queryKey: ["admin-agent-pricing"],
    queryFn: async () => (await adminFetch("get-agent-pricing")) as AgentPricing | null,
  });

  useEffect(() => {
    if (pricing) {
      setForm({
        device_licence_annual: Number(pricing.device_licence_annual),
        entry_cost: Number(pricing.entry_cost),
        min_wallet_topup: Number(pricing.min_wallet_topup),
      });
      setDirty(false);
    }
  }, [pricing]);

  const update = (k: keyof typeof form, v: string) => {
    const n = Number(v);
    if (!Number.isFinite(n) || n < 0) return;
    setForm({ ...form, [k]: n });
    setDirty(true);
  };

  const save = async () => {
    setSaving(true);
    try {
      await adminFetch("update-agent-pricing", form);
      toast.success("Pricing updated — applies to new transactions");
      qc.invalidateQueries({ queryKey: ["admin-agent-pricing"] });
      setDirty(false);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Save failed");
    } finally {
      setSaving(false);
    }
  };

  if (isLoading) return <p className="text-sm text-muted-foreground py-6"><Loader2 className="h-4 w-4 animate-spin inline mr-1" /> Loading…</p>;

  return (
    <div className="max-w-xl space-y-4">
      <Card>
        <CardHeader><CardTitle className="text-base">Agent Pricing</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div>
            <Label className="text-xs">Annual device licence fee (₦)</Label>
            <Input type="number" value={form.device_licence_annual} onChange={(e) => update("device_licence_annual", e.target.value)} />
            <p className="text-[11px] text-muted-foreground mt-1">Currently {formatNGN(form.device_licence_annual)}. Existing licences are not retroactively charged.</p>
          </div>
          <div>
            <Label className="text-xs">Entry cost per submission (₦)</Label>
            <Input type="number" value={form.entry_cost} onChange={(e) => update("entry_cost", e.target.value)} />
            <p className="text-[11px] text-muted-foreground mt-1">Currently {formatNGN(form.entry_cost)} per ticket sold.</p>
          </div>
          <div>
            <Label className="text-xs">Minimum wallet top-up (₦)</Label>
            <Input type="number" value={form.min_wallet_topup} onChange={(e) => update("min_wallet_topup", e.target.value)} />
            <p className="text-[11px] text-muted-foreground mt-1">Currently {formatNGN(form.min_wallet_topup)}. Agents cannot top up less than this.</p>
          </div>
          <div className="flex justify-end pt-2">
            <Button onClick={save} disabled={!dirty || saving}>
              <Save className="h-4 w-4 mr-1" /> {saving ? "Saving…" : "Save changes"}
            </Button>
          </div>
          {pricing && <p className="text-[11px] text-muted-foreground">Last updated {new Date(pricing.updated_at).toLocaleString()}</p>}
        </CardContent>
      </Card>
    </div>
  );
};

export default PricingForm;
