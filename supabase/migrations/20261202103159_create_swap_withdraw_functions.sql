/*
# Atomic swap, deposit and withdraw RPCs

1. Plain-English explanation
   Balances must never be corrupted by double-clicks or two devices at once.
   Instead of the frontend reading a balance and writing a new one, these
   database functions do the whole operation in one atomic step:
   - `do_swap(from_asset, amount)` moves money between USDT and USD, taking a 2% fee.
   - `request_withdraw(asset, amount, destination)` deducts the amount (2% fee for
     USDT, none for USD) and records the withdrawal request.
   Both return the new wallet balances and record a transaction row. They run as
   the signed-in user (security invoker) so RLS and ownership always apply.

2. New Functions
   - `do_swap(from_asset text, amount numeric)` returns table
     (usdt_balance numeric, usd_balance numeric)
   - `request_withdraw(asset text, amount numeric, destination text)` returns table
     (usdt_balance numeric, usd_balance numeric)

3. Security
   - EXECUTE granted to `authenticated` only; revoked from PUBLIC and anon.
   - Functions check auth.uid() is present and validate amounts server-side.
*/

CREATE OR REPLACE FUNCTION public.do_swap(from_asset text, p_amount numeric)
RETURNS TABLE (usdt_balance numeric, usd_balance numeric)
LANGUAGE plpgsql
AS $$
DECLARE
  w wallets;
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

  SELECT * INTO w FROM wallets WHERE user_id = auth.uid() FOR UPDATE;

  IF (CASE WHEN from_asset = 'usdt' THEN w.usdt_balance ELSE w.usd_balance END) < p_amount THEN
    RAISE EXCEPTION 'الرصيد غير كافي';
  END IF;

  fee := round(p_amount * 0.02, 2);
  net := p_amount - fee;

  UPDATE wallets SET
    usdt_balance = CASE WHEN from_asset = 'usdt' THEN usdt_balance - p_amount ELSE usdt_balance + net END,
    usd_balance = CASE WHEN from_asset = 'usd' THEN usd_balance - p_amount ELSE usd_balance + net END,
    updated_at = now()
  WHERE user_id = auth.uid()
  RETURNING * INTO w;

  INSERT INTO transactions (user_id, kind, asset, to_asset, amount, fee, net_amount)
  VALUES (auth.uid(), 'swap', upper(from_asset), upper(to_asset), p_amount, fee, net);

  RETURN QUERY SELECT w.usdt_balance, w.usd_balance;
END;
$$;

CREATE OR REPLACE FUNCTION public.request_withdraw(p_asset text, p_amount numeric, p_destination text)
RETURNS TABLE (usdt_balance numeric, usd_balance numeric)
LANGUAGE plpgsql
AS $$
DECLARE
  w wallets;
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

  UPDATE wallets SET
    usdt_balance = CASE WHEN p_asset = 'usdt' THEN usdt_balance - p_amount ELSE usdt_balance END,
    usd_balance = CASE WHEN p_asset = 'usd' THEN usd_balance - p_amount ELSE usd_balance END,
    updated_at = now()
  WHERE user_id = auth.uid()
    AND (CASE WHEN p_asset = 'usdt' THEN usdt_balance ELSE usd_balance END) >= p_amount
  RETURNING * INTO w;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'الرصيد غير كافي';
  END IF;

  INSERT INTO transactions (user_id, kind, asset, amount, fee, net_amount, destination, status)
  VALUES (auth.uid(), 'withdraw', upper(p_asset), p_amount, fee, net, btrim(p_destination), 'pending');

  RETURN QUERY SELECT w.usdt_balance, w.usd_balance;
END;
$$;

GRANT EXECUTE ON FUNCTION public.do_swap(text, numeric) TO authenticated;
GRANT EXECUTE ON FUNCTION public.request_withdraw(text, numeric, text) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.do_swap(text, numeric) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.request_withdraw(text, numeric, text) FROM PUBLIC, anon;
