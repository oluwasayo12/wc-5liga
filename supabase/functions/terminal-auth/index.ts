// Terminal sign-in / session edge function for the 5Liga POS terminal.
// Auth model: an anonymous Supabase auth user is created on successful PIN verification,
// and a device_session row is recorded. Client stores both the supabase session and
// our opaque session_token in localStorage.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.4";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

const admin = () =>
  createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  );

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  const url = new URL(req.url);
  const action = url.searchParams.get("action") || "";

  try {
    const sb = admin();

    if (action === "verify" && req.method === "POST") {
      const { agent_code, device_id, pin, fingerprint } = await req.json();
      if (!agent_code || !device_id || !fingerprint) {
        return json({ error: "agent_code, device_id, fingerprint required" }, 400);
      }
      const { data, error } = await sb.rpc("terminal_verify", {
        _agent_code: String(agent_code).trim(),
        _device_id: String(device_id).trim(),
        _pin: String(pin || ""),
        _fingerprint: String(fingerprint),
      });
      if (error) return json({ error: error.message }, 400);
      const r = Array.isArray(data) ? data[0] : data;
      return json(r);
    }

    if (action === "set-pin" && req.method === "POST") {
      const { agent_code, device_id, pin, fingerprint } = await req.json();
      if (!/^\d{4}$/.test(String(pin || ""))) return json({ error: "PIN must be 4 digits" }, 400);
      // Re-verify identity (must be in pin_setup_required state)
      const { data: vData, error: vErr } = await sb.rpc("terminal_verify", {
        _agent_code: String(agent_code).trim(),
        _device_id: String(device_id).trim(),
        _pin: "0000",
        _fingerprint: String(fingerprint),
      });
      if (vErr) return json({ error: vErr.message }, 400);
      const v = Array.isArray(vData) ? vData[0] : vData;
      if (!v?.ok || !v.needs_pin_setup) {
        return json({ error: v?.reason || "Cannot set PIN now" }, 400);
      }
      const { error: setErr } = await sb.rpc("terminal_set_pin", {
        _device_uuid: v.device_uuid,
        _pin: String(pin),
      });
      if (setErr) return json({ error: setErr.message }, 400);
      return json({ ok: true, device_uuid: v.device_uuid, agent_id: v.agent_id });
    }

    if (action === "create-session" && req.method === "POST") {
      // Called immediately after a successful verify (PIN matched, OR right after set-pin).
      const { agent_code, device_id, pin, fingerprint } = await req.json();
      const { data: vData, error: vErr } = await sb.rpc("terminal_verify", {
        _agent_code: String(agent_code).trim(),
        _device_id: String(device_id).trim(),
        _pin: String(pin || ""),
        _fingerprint: String(fingerprint),
      });
      if (vErr) return json({ error: vErr.message }, 400);
      const v = Array.isArray(vData) ? vData[0] : vData;
      if (!v?.ok || v.needs_pin_setup) {
        return json({ error: v?.reason || "Sign-in failed", attempts_left: v?.attempts_left }, 401);
      }

      // Create an anonymous auth user for this terminal session
      const { data: anon, error: anonErr } = await sb.auth.admin.createUser({
        email: `terminal-${v.device_uuid}-${Date.now()}@5liga.local`,
        password: crypto.randomUUID(),
        email_confirm: true,
        user_metadata: { kind: "terminal", device_uuid: v.device_uuid, agent_id: v.agent_id },
      });
      if (anonErr || !anon?.user) {
        return json({ error: anonErr?.message || "Failed to create terminal session" }, 500);
      }

      const { data: sess, error: sErr } = await sb.rpc("terminal_create_session", {
        _device_uuid: v.device_uuid,
        _agent_id: v.agent_id,
        _auth_user_id: anon.user.id,
        _fingerprint: String(fingerprint),
      });
      if (sErr) return json({ error: sErr.message }, 400);
      const s = Array.isArray(sess) ? sess[0] : sess;

      // Generate a sign-in link the client can exchange for a session
      const { data: link, error: linkErr } = await sb.auth.admin.generateLink({
        type: "magiclink",
        email: anon.user.email!,
      });
      if (linkErr) return json({ error: linkErr.message }, 500);

      return json({
        ok: true,
        session_token: s.session_token,
        expires_at: s.expires_at,
        device_uuid: v.device_uuid,
        agent_id: v.agent_id,
        agent_code: v.agent_code,
        business_name: v.business_name,
        wallet_balance: v.wallet_balance,
        fingerprint_changed: v.fingerprint_changed,
        // The client uses verifyOtp with this token to complete the supabase login
        action_link: link?.properties?.action_link,
        email_otp: link?.properties?.email_otp,
        email: anon.user.email,
      });
    }

    if (action === "heartbeat" && req.method === "POST") {
      const { token } = await req.json();
      if (!token) return json({ error: "token required" }, 400);
      const { data, error } = await sb.rpc("terminal_heartbeat", { _token: token });
      if (error) return json({ error: error.message }, 400);
      const r = Array.isArray(data) ? data[0] : data;
      return json(r);
    }

    if (action === "lock" && req.method === "POST") {
      const { token } = await req.json();
      const { error } = await sb.rpc("terminal_set_locked", { _token: token, _locked: true });
      if (error) return json({ error: error.message }, 400);
      return json({ ok: true });
    }

    if (action === "unlock" && req.method === "POST") {
      const { token, pin } = await req.json();
      const { data, error } = await sb.rpc("terminal_unlock_with_pin", { _token: token, _pin: String(pin || "") });
      if (error) return json({ error: error.message }, 400);
      const r = Array.isArray(data) ? data[0] : data;
      if (!r?.ok) return json({ error: r?.reason || "Unlock failed" }, 401);
      return json({ ok: true });
    }

    if (action === "end-session" && req.method === "POST") {
      const { token } = await req.json();
      const { error } = await sb.rpc("terminal_end_session", { _token: token });
      if (error) return json({ error: error.message }, 400);
      return json({ ok: true });
    }

    return json({ error: "Unknown action" }, 400);
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Internal error";
    console.error("terminal-auth error:", msg);
    return json({ error: "Internal server error" }, 500);
  }
});
