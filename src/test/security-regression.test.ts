/**
 * Security regression tests.
 *
 * Two layers of defence in depth:
 *  1. Edge-function auth: each protected function MUST reject unauthenticated
 *     calls with 401/403 (never 200, never 500 leaking data).
 *  2. RLS: anonymous clients MUST be unable to read/write protected tables.
 *
 * These are live integration tests against the deployed Supabase project.
 * They are skipped automatically if env vars or network are unavailable so
 * unit-test runs in offline sandboxes don't fail.
 */

import { describe, it, expect, beforeAll } from "vitest";
import { createClient } from "@supabase/supabase-js";

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as
  | string
  | undefined;

const HAS_ENV = Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);
const d = HAS_ENV ? describe : describe.skip;

// Functions that MUST reject unauthenticated callers with an explicit
// 401/403 (never 200, never a 5xx that suggests business logic ran).
// (leaderboard is intentionally public; auth-email-hook/handle-* are webhooks
// guarded by signed payloads; terminal-* use device-session tokens covered below.)
const PROTECTED_FUNCTIONS: Array<{
  name: string;
  method?: "GET" | "POST";
  body?: unknown;
}> = [
  { name: "submit-entry", method: "POST", body: {} },
  { name: "agent", method: "POST", body: { action: "noop" } },
  { name: "admin", method: "POST", body: { action: "noop" } },
  // service-role only:
  { name: "expire-agent-devices", method: "POST", body: {} },
  { name: "send-sms", method: "POST", body: { to: "+2348012345678", message: "x" } },
  { name: "send-transactional-email", method: "POST", body: {} },
  { name: "process-email-queue", method: "POST", body: {} },
];

// Functions that are intentionally disabled / always-reject regardless of auth.
// They MUST NOT return 200; any 4xx/5xx that doesn't perform the action is OK.
const DISABLED_FUNCTIONS: Array<{ name: string; body?: unknown }> = [
  { name: "wallet-topup", body: {} },
];

// Functions that authenticate via a custom token (device session) rather than
// the user JWT. They MUST reject calls carrying an invalid/forged token.
const TOKEN_AUTH_FUNCTIONS: Array<{
  name: string;
  action: string;
  body: Record<string, unknown>;
}> = [
  {
    name: "terminal-submit",
    action: "submit-ticket",
    body: {
      token: "forged-token-does-not-exist",
      customer_session_id: "00000000-0000-0000-0000-000000000000",
      customer_phone: "08012345678",
      player_ids: [],
    },
  },
];

// Tables that anonymous users must not be able to read.
const PROTECTED_TABLES_NO_ANON_SELECT = [
  "profiles",
  "entries",
  "scores",
  "agents",
  "agent_devices",
  "agent_wallet_transactions",
  "wallet_transactions",
  "device_sessions",
  "terminal_customer_sessions",
  "audit_logs",
  "user_roles",
  "prize_payments",
  "raw_player_stats",
  "pipeline_runs",
  "api_usage_daily",
  "email_send_log",
  "email_unsubscribe_tokens",
  "suppressed_emails",
];

// Tables anonymous users may read (public-read by design).
const PUBLIC_READ_TABLES = ["gameweeks", "players", "matches", "agent_pricing"];

async function callFunction(name: string, method: "GET" | "POST", body?: unknown) {
  const url = `${SUPABASE_URL}/functions/v1/${name}`;
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    // No Authorization header → simulate unauthenticated caller.
    // apikey is the anon key (required by the gateway to route at all).
    apikey: SUPABASE_ANON_KEY!,
  };
  return fetch(url, {
    method,
    headers,
    body: method === "POST" ? JSON.stringify(body ?? {}) : undefined,
  });
}

d("Edge function auth regression", () => {
  for (const fn of PROTECTED_FUNCTIONS) {
    it(`${fn.name} rejects unauthenticated callers`, async () => {
      const res = await callFunction(fn.name, fn.method ?? "POST", fn.body);
      // Must be 401 or 403. Never 200 (success), never 500 (we want a clean
      // auth rejection before reaching business logic).
      expect([401, 403]).toContain(res.status);
      // Drain body to avoid resource leaks.
      await res.text().catch(() => "");
    }, 15_000);
  }

  for (const fn of DISABLED_FUNCTIONS) {
    it(`${fn.name} is disabled and never returns 200`, async () => {
      const res = await callFunction(fn.name, "POST", fn.body);
      expect(res.status).not.toBe(200);
      expect(res.status).toBeGreaterThanOrEqual(400);
      await res.text().catch(() => "");
    }, 15_000);
  }

  for (const fn of TOKEN_AUTH_FUNCTIONS) {
    it(`${fn.name} (${fn.action}) rejects forged session tokens`, async () => {
      const url = `${SUPABASE_URL}/functions/v1/${fn.name}?action=${fn.action}`;
      const res = await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          apikey: SUPABASE_ANON_KEY!,
        },
        body: JSON.stringify(fn.body),
      });
      // Forged token must be rejected. Critically: must NOT be 200, and must
      // not echo back a created ticket.
      expect(res.status).not.toBe(200);
      expect(res.status).toBeGreaterThanOrEqual(400);
      const text = await res.text().catch(() => "");
      expect(text.toLowerCase()).not.toContain("ticket_number");
    }, 15_000);
  }
});

d("RLS regression: anonymous reads", () => {
  let anon: ReturnType<typeof createClient>;

  beforeAll(() => {
    anon = createClient(SUPABASE_URL!, SUPABASE_ANON_KEY!, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  });

  for (const table of PROTECTED_TABLES_NO_ANON_SELECT) {
    it(`anon SELECT on ${table} returns no rows`, async () => {
      const { data, error } = await anon.from(table as never).select("*").limit(1);
      // RLS yields either an explicit error OR an empty array — both are
      // acceptable. What is NOT acceptable is leaking any row.
      if (error) {
        expect(error).toBeTruthy();
      } else {
        expect(Array.isArray(data) ? data.length : 0).toBe(0);
      }
    }, 15_000);
  }

  for (const table of PUBLIC_READ_TABLES) {
    it(`anon SELECT on ${table} is allowed (public-read)`, async () => {
      const { error } = await anon.from(table as never).select("*").limit(1);
      expect(error).toBeNull();
    }, 15_000);
  }
});

d("RLS regression: anonymous writes are rejected", () => {
  let anon: ReturnType<typeof createClient>;

  beforeAll(() => {
    anon = createClient(SUPABASE_URL!, SUPABASE_ANON_KEY!, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  });

  it("anon cannot INSERT into entries", async () => {
    const { error } = await anon.from("entries" as never).insert({
      user_id: "00000000-0000-0000-0000-000000000000",
      gameweek_id: "00000000-0000-0000-0000-000000000000",
      players: [],
    } as never);
    expect(error).toBeTruthy();
  }, 15_000);

  it("anon cannot INSERT into profiles", async () => {
    const { error } = await anon.from("profiles" as never).insert({
      id: "00000000-0000-0000-0000-000000000000",
    } as never);
    expect(error).toBeTruthy();
  }, 15_000);

  it("anon cannot INSERT into user_roles (privilege escalation)", async () => {
    const { error } = await anon.from("user_roles" as never).insert({
      user_id: "00000000-0000-0000-0000-000000000000",
      role: "super_admin",
    } as never);
    expect(error).toBeTruthy();
  }, 15_000);

  it("anon cannot INSERT into audit_logs", async () => {
    const { error } = await anon.from("audit_logs" as never).insert({
      actor_id: "00000000-0000-0000-0000-000000000000",
      action: "test",
      target_type: "test",
    } as never);
    expect(error).toBeTruthy();
  }, 15_000);
});
