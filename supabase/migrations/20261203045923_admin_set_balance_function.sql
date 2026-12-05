/*
# Admin direct balance control

1. Plain-English explanation
   The manager can now set any customer's USDT and USD balances directly from
   the admin panel (add or subtract, or set exact values). Every change is
   recorded as a transaction row of kind 'adjust' so the history stays complete.

2. New Functions
   - `admin_set_balance(p_user_id uuid, p_usdt numeric, p_usd numeric, p_note text)`:
     sets exact balances for that customer. Negative values are rejected. A
     transaction row records the delta for each currency that changed.

3. Security
   - SECURITY DEFINER, pinned search_path, admin check from auth.uid() inside.
   - EXECUTE granted to `authenticated` only, revoked from PUBLIC/anon.
*/

CREATE OR REPLACE FUNCTION public.admin_set_balance(
  p_user_id uuid,
  p_usdt numeric,
  p_usd numeric,
  p_note text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_admin boolean;
  v_old public.wallets;
  v_new public.wallets;
  v_delta numeric;
BEGIN
  SELECT profiles.is_admin INTO v_admin FROM public.profiles WHERE profiles.id = auth.uid();
  IF NOT COALESCE(v_admin, false) THEN
    RAISE EXCEPTION 'غير مصرح';
  END IF;

  IF p_usdt IS NULL AND p_usd IS NULL THEN
    RAISE EXCEPTION 'لا يوجد تغيير';
  END IF;

  IF (p_usdt IS NOT NULL AND p_usdt < 0) OR (p_usd IS NOT NULL AND p_usd < 0) THEN
    RAISE EXCEPTION 'الرصيد لا يمكن أن يكون سالباً';
  END IF;

  SELECT * INTO v_old FROM public.wallets WHERE user_id = p_user_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'المحفظة غير موجودة';
  END IF;

  UPDATE public.wallets SET
    usdt_balance = COALESCE(p_usdt, wallets.usdt_balance),
    usd_balance = COALESCE(p_usd, wallets.usd_balance),
    updated_at = now()
  WHERE user_id = p_user_id
  RETURNING * INTO v_new;

  v_delta := v_new.usdt_balance - v_old.usdt_balance;
  IF v_delta <> 0 THEN
    INSERT INTO public.transactions (user_id, kind, asset, amount, fee, net_amount, status, destination)
    VALUES (p_user_id, 'adjust', 'USDT', abs(v_delta), 0, abs(v_delta), 'completed',
            'تعديل إداري: ' || CASE WHEN v_delta > 0 THEN '+' ELSE '-' END || round(abs(v_delta), 2));
  END IF;

  v_delta := v_new.usd_balance - v_old.usd_balance;
  IF v_delta <> 0 THEN
    INSERT INTO public.transactions (user_id, kind, asset, amount, fee, net_amount, status, destination)
    VALUES (p_user_id, 'adjust', 'USD', abs(v_delta), 0, abs(v_delta), 'completed',
            'تعديل إداري: ' || CASE WHEN v_delta > 0 THEN '+' ELSE '-' END || round(abs(v_delta), 2));
  END IF;
END;
$$;

GRANT EXECUTE ON FUNCTION public.admin_set_balance(uuid, numeric, numeric, text) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.admin_set_balance(uuid, numeric, numeric, text) FROM PUBLIC, anon;
