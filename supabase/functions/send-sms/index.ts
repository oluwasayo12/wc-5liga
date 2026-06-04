// Stub SMS sender for 5Liga.
// Currently logs the message and writes an audit_logs row so all sends are traceable.
// To plug in Termii / Africa's Talking later: replace the `sendViaProvider` block and
// keep the same input contract.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.4";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

interface SmsBody {
  to: string;
  message: string;
  template?: string;
  metadata?: Record<string, unknown>;
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function parseJwtClaims(token: string): Record<string, unknown> | null {
  const parts = token.split(".");
  if (parts.length < 2) return null;
  try {
    const payload = parts[1].replaceAll("-", "+").replaceAll("_", "/")
      .padEnd(Math.ceil(parts[1].length / 4) * 4, "=");
    return JSON.parse(atob(payload)) as Record<string, unknown>;
  } catch {
    return null;
  }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  // Internal helper — only service-role callers (other edge functions) may invoke.
  const authHeader = req.headers.get("Authorization");
  const token = authHeader?.startsWith("Bearer ") ? authHeader.slice("Bearer ".length).trim() : "";
  const claims = token ? parseJwtClaims(token) : null;
  if (claims?.role !== "service_role") {
    return json({ error: "Forbidden" }, 403);
  }

  let body: SmsBody;
  try {
    body = await req.json();
  } catch {
    return json({ error: "Invalid JSON body" }, 400);
  }

  if (!body?.to || !body?.message) {
    return json({ error: "to and message are required" }, 400);
  }

  // Validate Nigerian phone shape (lenient — accepts 0XXXXXXXXXX or +234XXXXXXXXXX)
  const digits = body.to.replace(/\D/g, "");
  if (digits.length < 10 || digits.length > 13) {
    return json({ error: "Invalid recipient phone number" }, 400);
  }

  // === MOCK PROVIDER ===
  // Real provider integration would go here. For now just log + record.
  const messageId = `mock_${crypto.randomUUID()}`;
  console.log(`[send-sms] MOCK to=${body.to} template=${body.template ?? "ad-hoc"} msg="${body.message}"`);

  // Write a non-blocking audit row so the operations team can see what was "sent".
  try {
    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    );
    const authHeader = req.headers.get("Authorization");
    let actorId = "00000000-0000-0000-0000-000000000000";
    let actorEmail: string | null = "system@5liga";
    if (authHeader) {
      const userClient = createClient(
        Deno.env.get("SUPABASE_URL")!,
        Deno.env.get("SUPABASE_ANON_KEY")!,
        { global: { headers: { Authorization: authHeader } } },
      );
      const { data: { user } } = await userClient.auth.getUser();
      if (user) {
        actorId = user.id;
        actorEmail = user.email ?? actorEmail;
      }
    }
    await supabase.from("audit_logs").insert({
      actor_id: actorId,
      actor_email: actorEmail,
      action: "sms_sent_mock",
      target_type: "sms",
      target_id: body.to,
      details: {
        to: body.to,
        message: body.message,
        template: body.template ?? null,
        message_id: messageId,
        ...(body.metadata ?? {}),
      },
    });
  } catch (e) {
    console.error("[send-sms] failed to write audit row", e);
  }

  return json({ success: true, message_id: messageId, mock: true });
});
