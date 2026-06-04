
-- Fix: Protect is_suspended in the trigger too
CREATE OR REPLACE FUNCTION public.protect_wallet_balance()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- Only service_role can change wallet_balance
  IF NEW.wallet_balance IS DISTINCT FROM OLD.wallet_balance THEN
    IF current_setting('role') != 'service_role' THEN
      NEW.wallet_balance := OLD.wallet_balance;
    END IF;
  END IF;
  -- Only service_role can change is_suspended
  IF NEW.is_suspended IS DISTINCT FROM OLD.is_suspended THEN
    IF current_setting('role') != 'service_role' THEN
      NEW.is_suspended := OLD.is_suspended;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

-- Fix privilege escalation: only super_admin can insert roles
DROP POLICY IF EXISTS "Admins can insert roles" ON public.user_roles;

CREATE POLICY "Only super admins can insert roles"
ON public.user_roles
FOR INSERT
TO public
WITH CHECK (public.has_role(auth.uid(), 'super_admin'::app_role));

-- Also restrict role deletion to super_admin
DROP POLICY IF EXISTS "Admins can delete roles" ON public.user_roles;

CREATE POLICY "Only super admins can delete roles"
ON public.user_roles
FOR DELETE
TO public
USING (public.has_role(auth.uid(), 'super_admin'::app_role));

-- Ensure role_permissions SELECT is restricted (drop if leftover)
DROP POLICY IF EXISTS "Staff can view permissions" ON public.role_permissions;
