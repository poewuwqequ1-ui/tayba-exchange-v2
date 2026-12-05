/*
# Harden function search paths and revoke trigger function (retry)

1. Plain-English explanation
   Security cleanup: the swap and withdraw functions now pin their search path
   (with schema-qualified table names, required when search_path is empty) so
   nothing can hijack object lookups, and the trigger function that creates a
   wallet for new users is no longer callable by signed-in users through the API.

2. Modified Functions
   - `do_swap`: SET search_path = '', tables qualified as public.wallets / public.transactions
   - `request_withdraw`: same qualification
   - `create_wallet_for_new_user`: REVOKE EXECUTE from authenticated too.

3. Security
   - No permission changes for end users; hardening only.
*/

CREATE OR REPLACE FUNCTION public.do_swap(from_asset text, p_amount numeric)
RETURNS TABLE (usdt_balance numeric, usd_balance numeric)
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  w public.wallets;
  fee numeric;
  net numeric;
  to_asset text;
BEGIN
  IF auth.uid() IS NULL THEN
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

  SELECT * INTO w FROM public.wallets WHERE user_id = auth.uid() FOR UPDATE;

  IF (CASE WHEN from_asset = 'usdt' THEN w.usdt_balance ELSE w.usd_balance END) < p_amount THEN
    RAISE EXCEPTION 'الرصيد غير كافي';
  END IF;

  fee := round(p_amount * 0.02, 2);
  net := p_amount - fee;

  UPDATE public.wallets SET
    usdt_balance = CASE WHEN from_asset = 'usdt' THEN usdt_balance - p_amount ELSE usdt_balance + net END,
    usd_balance = CASE WHEN from_asset = 'usd' THEN usd_balance - p_amount ELSE usd_balance + net END,
    updated_at = now()
  WHERE user_id = auth.uid()
  RETURNING * INTO w;

  INSERT INTO public.transactions (user_id, kind, asset, to_asset, amount, fee, net_amount)
  VALUES (auth.uid(), 'swap', upper(from_asset), upper(to_asset), p_amount, fee, net);

  RETURN QUERY SELECT w.usdt_balance, w.usd_balance;
END;
$$;

CREATE OR REPLACE FUNCTION public.request_withdraw(p_asset text, p_amount numeric, p_destination text)
RETURNS TABLE (usdt_balance numeric, usd_balance numeric)
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  w public.wallets;
  fee numeric;
  net numeric;
BEGIN
  IF auth.uid() IS NULL THEN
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
    usdt_balance = CASE WHEN p_asset = 'usdt' THEN usdt_balance - p_amount ELSE usdt_balance END,
    usd_balance = CASE WHEN p_asset = 'usd' THEN usd_balance - p_amount ELSE usd_balance END,
    updated_at = now()
  WHERE user_id = auth.uid()
    AND (CASE WHEN p_asset = 'usdt' THEN usdt_balance ELSE usd_balance END) >= p_amount
  RETURNING * INTO w;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'الرصيد غير كافي';
  END IF;

  INSERT INTO public.transactions (user_id, kind, asset, amount, fee, net_amount, destination, status)
  VALUES (auth.uid(), 'withdraw', upper(p_asset), p_amount, fee, net, btrim(p_destination), 'pending');

  RETURN QUERY SELECT w.usdt_balance, w.usd_balance;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.create_wallet_for_new_user() FROM authenticated;
