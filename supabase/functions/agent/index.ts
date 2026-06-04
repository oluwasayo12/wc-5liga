// Edge function backing the agent dashboard.
// Actions:
//  - activate-device: deduct fee, create device row
//  - renew-device:    extend licence by 365 days
//  - topup-mock:      MOCK Paystack — credit wallet immediately + log txn
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.4";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
}

async function getAgent(req: Request) {
  const authHeader = req.headers.get("Authorization");
  if (!authHeader) return null;
  const userClient = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_ANON_KEY")!,
    { global: { headers: { Authorization: authHeader } } }
  );
  const { data: { user } } = await userClient.auth.getUser();
  if (!user) return null;

  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const { data: agent } = await admin.from("agents").select("*").eq("user_id", user.id).maybeSingle();
  if (!agent || agent.status !== "active") return null;
  return { user, agent, admin };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  const ctx = await getAgent(req);
  if (!ctx) return json({ error: "Unauthorized or agent not active" }, 403);

  const url = new URL(req.url);
  const action = url.searchParams.get("action");

  try {
    if (action === "activate-device" && req.method === "POST") {
      const body = await req.json();
      const name = String(body?.device_name || "").trim();
      if (!name || name.length > 60) return json({ error: "Device name required (max 60 chars)" }, 400);

      const { data, error } = await ctx.admin.rpc("agent_activate_device", { _agent_id: ctx.agent.id, _device_name: name });
      if (error) return json({ error: error.message }, 400);
      const result = Array.isArray(data) ? data[0] : data;
      return json(result);
    }

    if (action === "renew-device" && req.method === "POST") {
      const body = await req.json();
      const deviceUuid = String(body?.device_uuid || "");
      if (!deviceUuid) return json({ error: "device_uuid required" }, 400);

      // Verify device belongs to this agent
      const { data: dev } = await ctx.admin.from("agent_devices").select("agent_id").eq("id", deviceUuid).maybeSingle();
      if (!dev || dev.agent_id !== ctx.agent.id) return json({ error: "Device not found" }, 404);

      const { data, error } = await ctx.admin.rpc("agent_renew_device", { _device_uuid: deviceUuid });
      if (error) return json({ error: error.message }, 400);
      const result = Array.isArray(data) ? data[0] : data;
      return json(result);
    }

    if (action === "topup-mock" && req.method === "POST") {
      // Mock payment endpoint disabled — would allow free wallet credits in production.
      // Re-enable behind a real Paystack webhook with signature verification.
      return json(
        { error: "Wallet top-ups are temporarily unavailable. A payment provider must be configured." },
        503,
      );
    }

    return json({ error: "Unknown action" }, 400);
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Internal error";
    console.error("agent fn error:", msg);
    return json({ error: "Internal server error" }, 500);
  }
});
