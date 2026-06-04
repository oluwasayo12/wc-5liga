import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";

const STORAGE_KEY = "5liga_terminal_session";

export type TerminalSession = {
  token: string;
  expires_at: string;
  device_uuid: string;
  agent_id: string;
  agent_code: string;
  business_name: string;
  device_id: string;
  wallet_balance: number;
  locked: boolean;
  licence_end: string | null;
};

type StoredSession = Pick<
  TerminalSession,
  "token" | "expires_at" | "device_uuid" | "agent_id" | "agent_code" | "business_name" | "device_id"
>;

export function getStoredTerminal(): StoredSession | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as StoredSession;
  } catch {
    return null;
  }
}

export function setStoredTerminal(s: StoredSession | null) {
  if (!s) localStorage.removeItem(STORAGE_KEY);
  else localStorage.setItem(STORAGE_KEY, JSON.stringify(s));
}

export function useTerminalSession() {
  const [session, setSession] = useState<TerminalSession | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const tickRef = useRef<number | null>(null);

  const heartbeat = useCallback(async () => {
    const stored = getStoredTerminal();
    if (!stored?.token) {
      setSession(null);
      setLoading(false);
      return null;
    }
    const { data, error: fnErr } = await supabase.functions.invoke("terminal-auth?action=heartbeat", {
      body: { token: stored.token },
    });
    if (fnErr || !data?.ok) {
      setStoredTerminal(null);
      setSession(null);
      setLoading(false);
      setError(data?.reason || fnErr?.message || null);
      return null;
    }
    const next: TerminalSession = {
      token: stored.token,
      expires_at: stored.expires_at,
      device_uuid: data.device_uuid,
      agent_id: data.agent_id,
      agent_code: data.agent_code,
      business_name: data.business_name,
      device_id: data.device_id,
      wallet_balance: Number(data.wallet_balance ?? 0),
      locked: !!data.locked,
      licence_end: data.licence_end ?? null,
    };
    setSession(next);
    setLoading(false);
    return next;
  }, []);

  useEffect(() => {
    heartbeat();
    tickRef.current = window.setInterval(heartbeat, 30_000);
    return () => {
      if (tickRef.current) window.clearInterval(tickRef.current);
    };
  }, [heartbeat]);

  const lock = useCallback(async () => {
    const stored = getStoredTerminal();
    if (!stored?.token) return;
    await supabase.functions.invoke("terminal-auth?action=lock", { body: { token: stored.token } });
    await heartbeat();
  }, [heartbeat]);

  const unlock = useCallback(
    async (pin: string) => {
      const stored = getStoredTerminal();
      if (!stored?.token) throw new Error("No session");
      const { data, error: fnErr } = await supabase.functions.invoke("terminal-auth?action=unlock", {
        body: { token: stored.token, pin },
      });
      if (fnErr || !data?.ok) throw new Error(data?.error || fnErr?.message || "Unlock failed");
      await heartbeat();
    },
    [heartbeat],
  );

  const endSession = useCallback(async () => {
    const stored = getStoredTerminal();
    if (stored?.token) {
      await supabase.functions.invoke("terminal-auth?action=end-session", { body: { token: stored.token } });
    }
    setStoredTerminal(null);
    await supabase.auth.signOut();
    setSession(null);
  }, []);

  return { session, loading, error, heartbeat, lock, unlock, endSession };
}
