-- 1. Extend app_role enum with 'agent'
ALTER TYPE public.app_role ADD VALUE IF NOT EXISTS 'agent';

-- 2. AGENTS TABLE
CREATE TABLE public.agents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid UNIQUE,
  business_name text NOT NULL,
  contact_name text NOT NULL,
  phone text NOT NULL UNIQUE,
  email text,
  state text,
  lga text,
  address text,
  wallet_balance numeric NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'pending',
  agent_code text UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT agents_status_check CHECK (status IN ('pending','active','suspended'))
);

ALTER TABLE public.agents ENABLE ROW LEVEL SECURITY;

-- Helper: protect wallet_balance and status from client tampering (same pattern as profiles)
CREATE OR REPLACE FUNCTION public.protect_agent_protected_fields()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.wallet_balance IS DISTINCT FROM OLD.wallet_balance THEN
    IF current_setting('role') != 'service_role' THEN
      NEW.wallet_balance := OLD.wallet_balance;
    END IF;
  END IF;
  IF NEW.status IS DISTINCT FROM OLD.status THEN
    IF current_setting('role') != 'service_role' THEN
      NEW.status := OLD.status;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_protect_agent_fields
BEFORE UPDATE ON public.agents
FOR EACH ROW
EXECUTE FUNCTION public.protect_agent_protected_fields();

-- Public registration: anyone can insert a new pending agent
CREATE POLICY "Anyone can register as agent"
ON public.agents FOR INSERT
TO anon, authenticated
WITH CHECK (status = 'pending' AND wallet_balance = 0);

-- Agents can view their own row
CREATE POLICY "Agents view own record"
ON public.agents FOR SELECT
TO authenticated
USING (auth.uid() = user_id);

-- Agents can update editable fields on their own row (protected fields handled by trigger)
CREATE POLICY "Agents update own record"
ON public.agents FOR UPDATE
TO authenticated
USING (auth.uid() = user_id)
WITH CHECK (auth.uid() = user_id);

-- Staff can view & manage all agents
CREATE POLICY "Staff view all agents"
ON public.agents FOR SELECT
TO authenticated
USING (has_role(auth.uid(), 'super_admin'::app_role) OR has_role(auth.uid(), 'admin'::app_role));

CREATE POLICY "Staff update agents"
ON public.agents FOR UPDATE
TO authenticated
USING (has_role(auth.uid(), 'super_admin'::app_role) OR has_role(auth.uid(), 'admin'::app_role))
WITH CHECK (has_role(auth.uid(), 'super_admin'::app_role) OR has_role(auth.uid(), 'admin'::app_role));

CREATE POLICY "Super admins delete agents"
ON public.agents FOR DELETE
TO authenticated
USING (has_role(auth.uid(), 'super_admin'::app_role));

-- 3. AGENT_DEVICES TABLE
CREATE TABLE public.agent_devices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  agent_id uuid NOT NULL REFERENCES public.agents(id) ON DELETE CASCADE,
  device_id text UNIQUE NOT NULL,
  device_name text,
  licence_start date,
  licence_end date,
  licence_fee numeric NOT NULL DEFAULT 15000,
  status text NOT NULL DEFAULT 'inactive',
  last_seen_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT agent_devices_status_check CHECK (status IN ('inactive','active','expired','suspended'))
);

CREATE INDEX idx_agent_devices_agent_id ON public.agent_devices(agent_id);

ALTER TABLE public.agent_devices ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Agents view own devices"
ON public.agent_devices FOR SELECT
TO authenticated
USING (EXISTS (SELECT 1 FROM public.agents a WHERE a.id = agent_devices.agent_id AND a.user_id = auth.uid()));

CREATE POLICY "Staff manage devices"
ON public.agent_devices FOR ALL
TO authenticated
USING (has_role(auth.uid(), 'super_admin'::app_role) OR has_role(auth.uid(), 'admin'::app_role))
WITH CHECK (has_role(auth.uid(), 'super_admin'::app_role) OR has_role(auth.uid(), 'admin'::app_role));

-- 4. AGENT_WALLET_TRANSACTIONS TABLE
CREATE TABLE public.agent_wallet_transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  agent_id uuid NOT NULL REFERENCES public.agents(id) ON DELETE CASCADE,
  type text NOT NULL,
  amount numeric NOT NULL,
  balance_after numeric NOT NULL,
  reference text,
  description text,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT agent_wallet_tx_type_check CHECK (type IN ('topup','entry_debit','licence_fee','refund'))
);

CREATE INDEX idx_agent_wallet_tx_agent_id ON public.agent_wallet_transactions(agent_id);

ALTER TABLE public.agent_wallet_transactions ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Agents view own wallet tx"
ON public.agent_wallet_transactions FOR SELECT
TO authenticated
USING (EXISTS (SELECT 1 FROM public.agents a WHERE a.id = agent_wallet_transactions.agent_id AND a.user_id = auth.uid()));

CREATE POLICY "Staff view all agent wallet tx"
ON public.agent_wallet_transactions FOR SELECT
TO authenticated
USING (has_role(auth.uid(), 'super_admin'::app_role) OR has_role(auth.uid(), 'admin'::app_role));

-- inserts are server-side only (service role) — no INSERT policy for clients

-- 5. EXTEND ENTRIES TABLE
ALTER TABLE public.entries
  ADD COLUMN agent_id uuid REFERENCES public.agents(id) ON DELETE SET NULL,
  ADD COLUMN device_id uuid REFERENCES public.agent_devices(id) ON DELETE SET NULL,
  ADD COLUMN customer_phone text,
  ADD COLUMN receipt_printed boolean NOT NULL DEFAULT false,
  ADD COLUMN receipt_sms_sent boolean NOT NULL DEFAULT false;

CREATE INDEX idx_entries_agent_id ON public.entries(agent_id) WHERE agent_id IS NOT NULL;

-- Let agents view entries placed through them
CREATE POLICY "Agents view own entries"
ON public.entries FOR SELECT
TO authenticated
USING (
  agent_id IS NOT NULL
  AND EXISTS (SELECT 1 FROM public.agents a WHERE a.id = entries.agent_id AND a.user_id = auth.uid())
);

-- 6. AGENT_PRICING TABLE (single-row config)
CREATE TABLE public.agent_pricing (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  device_licence_annual numeric NOT NULL DEFAULT 15000,
  entry_cost numeric NOT NULL DEFAULT 100,
  min_wallet_topup numeric NOT NULL DEFAULT 5000,
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.agent_pricing ENABLE ROW LEVEL SECURITY;

-- Anyone (including anonymous registration page) can read pricing
CREATE POLICY "Anyone can view pricing"
ON public.agent_pricing FOR SELECT
TO anon, authenticated
USING (true);

CREATE POLICY "Admins manage pricing"
ON public.agent_pricing FOR ALL
TO authenticated
USING (has_role(auth.uid(), 'super_admin'::app_role) OR has_role(auth.uid(), 'admin'::app_role))
WITH CHECK (has_role(auth.uid(), 'super_admin'::app_role) OR has_role(auth.uid(), 'admin'::app_role));

-- Seed default pricing
INSERT INTO public.agent_pricing (device_licence_annual, entry_cost, min_wallet_topup)
VALUES (15000, 100, 5000);
