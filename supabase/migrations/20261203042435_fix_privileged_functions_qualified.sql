/*
# Fix privileged functions (qualified columns)

1. Plain-English explanation
   Same bug fix as before, now with fully qualified column names inside the
   UPDATE statements so the database no longer confuses the wallet's balance
   columns with the function's output column names.

2. Modified Functions (all SECURITY DEFINER, search_path pinned, auth.uid check inside)
   - `do_swap`, `request_withdraw`, `invest_usd`, `claim_profit`, `close_investment`.
   - Transactions kind check already updated to allow 'invest' and 'profit'.

3. Security
   - EXECUTE granted to `authenticated` only; revoked from PUBLIC/anon.
   - Each function derives the actor from auth.uid() and validates inputs.
*/

DROP FUNCTION IF EXISTS public.do_swap(text, numeric);
DROP FUNCTION IF EXISTS public.request_withdraw(text, numeric, text);
DROP FUNCTION IF EXISTS public.invest_usd(numeric);
DROP FUNCTION IF EXISTS public.claim_profit(uuid);
DROP FUNCTION IF EXISTS public.close_investment(uuid);

CREATE OR REPLACE FUNCTION public.do_swap(from_asset text, p_amount numeric)
RETURNS TABLE (usdt_balance numeric, usd_balance numeric)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  w public.wallets;
  fee numeric;
  net numeric;
  to_asset text;
  v_user uuid := auth.uid();
BEGIN
  IF v_user IS NULL THEN
    RAISE EXCEPTION 'غير مصرح';
  END IF;

  IF p_amount IS NULL OR p_amount <= 0 THEN
    RAISE EXCEPTION 'المبلغ غير صالح';
  END IF;

  from_asset := lower(from_asset);
  IF from_asset NOT IN ('usdt', 'usd') THEN
    RAISE EXCEPTION 'نوع غير صالح';
  END IF;

  to_asset := CASE WHEN from_asset = 'usdt' THEN 'usd' ELSE 'usdt' END;

  SELECT * INTO w FROM public.wallets WHERE user_id = v_user FOR UPDATE;

  IF (CASE WHEN from_asset = 'usdt' THEN w.usdt_balance ELSE w.usd_balance END) < p_amount THEN
    RAISE EXCEPTION 'الرصيد غير كافي';
  END IF;

  fee := round(p_amount * 0.02, 2);
  net := p_amount - fee;

  UPDATE public.wallets SET
    usdt_balance = CASE WHEN from_asset = 'usdt'
                    THEN wallets.usdt_balance - p_amount ELSE wallets.usdt_balance + net END,
    usd_balance = CASE WHEN from_asset = 'usd'
                    THEN wallets.usd_balance - p_amount ELSE wallets.usd_balance + net END,
    updated_at = now()
  WHERE user_id = v_user
  RETURNING * INTO w;

  INSERT INTO public.transactions (user_id, kind, asset, to_asset, amount, fee, net_amount)
  VALUES (v_user, 'swap', upper(from_asset), upper(to_asset), p_amount, fee, net);

  RETURN QUERY SELECT w.usdt_balance, w.usd_balance;
END;
$$;

CREATE OR REPLACE FUNCTION public.request_withdraw(p_asset text, p_amount numeric, p_destination text)
RETURNS TABLE (usdt_balance numeric, usd_balance numeric)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  w public.wallets;
  fee numeric;
  net numeric;
  v_user uuid := auth.uid();
BEGIN
  IF v_user IS NULL THEN
    RAISE EXCEPTION 'غير مصرح';
  END IF;

  IF p_amount IS NULL OR p_amount <= 0 THEN
    RAISE EXCEPTION 'المبلغ غير صالح';
  END IF;

  IF p_destination IS NULL OR btrim(p_destination) = '' THEN
    RAISE EXCEPTION 'العنوان مطلوب';
  END IF;

  p_asset := lower(p_asset);
  IF p_asset NOT IN ('usdt', 'usd') THEN
    RAISE EXCEPTION 'نوع غير صالح';
  END IF;

  fee := CASE WHEN p_asset = 'usdt' THEN round(p_amount * 0.02, 2) ELSE 0 END;
  net := p_amount - fee;

  UPDATE public.wallets SET
    usdt_balance = CASE WHEN p_asset = 'usdt' THEN wallets.usdt_balance - p_amount ELSE wallets.usdt_balance END,
    usd_balance = CASE WHEN p_asset = 'usd' THEN wallets.usd_balance - p_amount ELSE wallets.usd_balance END,
    updated_at = now()
  WHERE user_id = v_user
    AND (CASE WHEN p_asset = 'usdt' THEN wallets.usdt_balance ELSE wallets.usd_balance END) >= p_amount
  RETURNING * INTO w;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'الرصيد غير كافي';
  END IF;

  INSERT INTO public.transactions (user_id, kind, asset, amount, fee, net_amount, destination, status)
  VALUES (v_user, 'withdraw', upper(p_asset), p_amount, fee, net, btrim(p_destination), 'pending');

  RETURN QUERY SELECT w.usdt_balance, w.usd_balance;
END;
$$;

CREATE OR REPLACE FUNCTION public.invest_usd(p_amount numeric)
RETURNS TABLE (usdt_balance numeric, usd_balance numeric, investment_id uuid)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  w public.wallets;
  v_inv_id uuid;
  v_user uuid := auth.uid();
BEGIN
  IF v_user IS NULL THEN
    RAISE EXCEPTION 'غير مصرح';
  END IF;

  IF p_amount IS NULL OR p_amount < 10 OR p_amount > 1000000 THEN
    RAISE EXCEPTION 'الحد الأدنى للاستثمار 10$ والحد الأقصى 1,000,000$';
  END IF;

  UPDATE public.wallets SET
    usd_balance = wallets.usd_balance - p_amount,
    updated_at = now()
  WHERE user_id = v_user AND wallets.usd_balance >= p_amount
  RETURNING * INTO w;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'الرصيد غير كافي';
  END IF;

  INSERT INTO public.investments (user_id, amount)
  VALUES (v_user, p_amount)
  RETURNING id INTO v_inv_id;

  INSERT INTO public.transactions (user_id, kind, asset, amount, fee, net_amount, status)
  VALUES (v_user, 'invest', 'USD', p_amount, 0, p_amount, 'completed');

  RETURN QUERY SELECT w.usdt_balance, w.usd_balance, v_inv_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.claim_profit(p_investment_id uuid)
RETURNS TABLE (usdt_balance numeric, usd_balance numeric, next_claim_at timestamptz)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  w public.wallets;
  v_inv public.investments;
  v_profit numeric;
  v_user uuid := auth.uid();
BEGIN
  IF v_user IS NULL THEN
    RAISE EXCEPTION 'غير مصرح';
  END IF;

  SELECT * INTO v_inv
  FROM public.investments
  WHERE id = p_investment_id AND user_id = v_user AND status = 'active'
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'استثمار غير موجود';
  END IF;

  UPDATE public.investments SET
    last_claimed_at = now(),
    updated_at = now()
  WHERE investments.id = v_inv.id
    AND (investments.last_claimed_at IS NULL OR investments.last_claimed_at <= now() - interval '24 hours')
  RETURNING * INTO v_inv;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'لم يحن موعد الربح بعد';
  END IF;

  v_profit := round(v_inv.amount * v_inv.profit_rate, 2);

  UPDATE public.wallets SET
    usd_balance = wallets.usd_balance + v_profit,
    updated_at = now()
  WHERE user_id = v_user
  RETURNING * INTO w;

  INSERT INTO public.transactions (user_id, kind, asset, amount, fee, net_amount, status)
  VALUES (v_user, 'profit', 'USD', v_profit, 0, v_profit, 'completed');

  RETURN QUERY SELECT w.usdt_balance, w.usd_balance, v_inv.last_claimed_at + interval '24 hours';
END;
$$;

CREATE OR REPLACE FUNCTION public.close_investment(p_investment_id uuid)
RETURNS TABLE (usdt_balance numeric, usd_balance numeric)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  w public.wallets;
  v_inv public.investments;
  v_user uuid := auth.uid();
BEGIN
  IF v_user IS NULL THEN
    RAISE EXCEPTION 'غير مصرح';
  END IF;

  UPDATE public.investments SET
    status = 'closed',
    updated_at = now()
  WHERE investments.id = p_investment_id
    AND investments.user_id = v_user
    AND investments.status = 'active'
  RETURNING * INTO v_inv;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'استثمار غير موجود';
  END IF;

  UPDATE public.wallets SET
    usd_balance = wallets.usd_balance + v_inv.amount,
    updated_at = now()
  WHERE user_id = v_user
  RETURNING * INTO w;

  RETURN QUERY SELECT w.usdt_balance, w.usd_balance;
END;
$$;

GRANT EXECUTE ON FUNCTION public.do_swap(text, numeric) TO authenticated;
GRANT EXECUTE ON FUNCTION public.request_withdraw(text, numeric, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.invest_usd(numeric) TO authenticated;
GRANT EXECUTE ON FUNCTION public.claim_profit(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.close_investment(uuid) TO authenticated;

REVOKE EXECUTE ON FUNCTION public.do_swap(text, numeric) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.request_withdraw(text, numeric, text) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.invest_usd(numeric) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.claim_profit(uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.close_investment(uuid) FROM PUBLIC, anon;
