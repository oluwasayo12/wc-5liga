
CREATE OR REPLACE FUNCTION public.deduct_entry_fee(p_user_id uuid, p_amount numeric DEFAULT 100)
RETURNS numeric
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_new_balance numeric;
BEGIN
  UPDATE public.profiles
  SET wallet_balance = wallet_balance - p_amount
  WHERE id = p_user_id
    AND wallet_balance >= p_amount
  RETURNING wallet_balance INTO v_new_balance;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Insufficient wallet balance';
  END IF;

  -- Record the transaction
  INSERT INTO public.wallet_transactions (user_id, amount, type, description, balance_after)
  VALUES (p_user_id, -p_amount, 'debit', 'Entry fee', v_new_balance);

  RETURN v_new_balance;
END;
$$;
