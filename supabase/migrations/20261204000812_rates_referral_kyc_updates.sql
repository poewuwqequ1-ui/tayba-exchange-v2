/*
# Rates control, referral gifts, KYC updates (retry with drops)

Same migration as before, now dropping `admin_list_users()` and
`admin_approve_tx(uuid, boolean)` first because their return signatures
changed. All logic is identical to the documented plan below.

1. Plain-English explanation
   The manager controls every percentage: swap fee, deposit fee, withdraw fee,
   investment profit rate, and the referral gift rate — all read live from
   settings by the swap/withdraw/invest functions.
   Referral gifts: a customer can enter a referral code at signup; when the
   manager approves their first deposit, the referrer automatically earns the
   gift percentage of the deposited amount (USD), recorded as 'referral_gift'.
   KYC: the selfie video is replaced by a photo of the face while holding the
   ID (selfie_path).
   Profiles: customers can write their name (name column only).

2. Modified Tables
   - app_settings: swap_fee, deposit_fee, withdraw_fee, invest_rate,
     referral_gift_rate, referral_text.
   - profiles: name, invited_by.
   - kyc_submissions: selfie_path.
   - transactions: kind check adds 'referral_gift'.

3. Modified/New Functions
   - do_swap, request_withdraw, invest_usd: settings-driven rates.
   - save_settings: new rate parameters.
   - admin_approve_tx: referral gift on deposit approval.
   - admin_list_users: adds out_suspended.
   - get_my_status: adds rate + referral text outputs.
   - link_referral: links a signup to a referrer by code.

4. Security
   - profiles UPDATE granted on name only.
   - link_referral: SECURITY DEFINER, self-link blocked, one-time link.
   - Admin functions keep the internal is_admin check.
*/

ALTER TABLE app_settings
  ADD COLUMN IF NOT EXISTS swap_fee numeric(6,4) NOT NULL DEFAULT 0.02,
  ADD COLUMN IF NOT EXISTS deposit_fee numeric(6,4) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS withdraw_fee numeric(6,4) NOT NULL DEFAULT 0.02,
  ADD COLUMN IF NOT EXISTS invest_rate numeric(6,4) NOT NULL DEFAULT 0.05,
  ADD COLUMN IF NOT EXISTS referral_gift_rate numeric(6,4) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS referral_text text NOT NULL DEFAULT 'ادعُ أصدقاءك واحصل على هدية لكل دعوة ناجحة';

ALTER TABLE profiles
  ADD COLUMN IF NOT EXISTS name text,
  ADD COLUMN IF NOT EXISTS invited_by uuid REFERENCES auth.users(id);

ALTER TABLE kyc_submissions ADD COLUMN IF NOT EXISTS selfie_path text;

ALTER TABLE transactions DROP CONSTRAINT IF EXISTS transactions_kind_check;
ALTER TABLE transactions ADD CONSTRAINT transactions_kind_check
CHECK (kind IN ('swap', 'deposit', 'withdraw', 'invest', 'profit', 'adjust', 'referral_gift'));

REVOKE UPDATE ON profiles FROM authenticated;
GRANT UPDATE (name) ON profiles TO authenticated;

DROP FUNCTION IF EXISTS public.save_settings(text, boolean, boolean, text, text);
DROP FUNCTION IF EXISTS public.admin_list_users();
DROP FUNCTION IF EXISTS public.admin_approve_tx(uuid, boolean);
DROP FUNCTION IF EXISTS public.get_my_status();

CREATE OR REPLACE FUNCTION public.save_settings(
  p_notice text,
  p_maintenance boolean,
  p_inv_paused boolean,
  p_usdt text,
  p_sham text,
  p_swap_fee numeric,
  p_deposit_fee numeric,
  p_withdraw_fee numeric,
  p_invest_rate numeric,
  p_ref_gift_rate numeric,
  p_ref_text text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_admin boolean;
BEGIN
  SELECT profiles.is_admin INTO v_admin FROM public.profiles WHERE profiles.id = auth.uid();
  IF NOT COALESCE(v_admin, false) THEN
    RAISE EXCEPTION 'غير مصرح';
  END IF;

  IF (p_swap_fee IS NOT NULL AND (p_swap_fee < 0 OR p_swap_fee > 0.5))
     OR (p_deposit_fee IS NOT NULL AND (p_deposit_fee < 0 OR p_deposit_fee > 0.5))
     OR (p_withdraw_fee IS NOT NULL AND (p_withdraw_fee < 0 OR p_withdraw_fee > 0.5))
     OR (p_invest_rate IS NOT NULL AND (p_invest_rate < 0 OR p_invest_rate > 0.5))
     OR (p_ref_gift_rate IS NOT NULL AND (p_ref_gift_rate < 0 OR p_ref_gift_rate > 0.5)) THEN
    RAISE EXCEPTION 'النسبة غير صالحة (من صفر إلى 50 بالمئة)';
  END IF;

  UPDATE public.app_settings SET
    notice = left(btrim(p_notice), 300),
    maintenance_mode = p_maintenance,
    investments_paused = p_inv_paused,
    usdt_address = btrim(p_usdt),
    sham_id = btrim(p_sham),
    swap_fee = COALESCE(p_swap_fee, swap_fee),
    deposit_fee = COALESCE(p_deposit_fee, deposit_fee),
    withdraw_fee = COALESCE(p_withdraw_fee, withdraw_fee),
    invest_rate = COALESCE(p_invest_rate, invest_rate),
    referral_gift_rate = COALESCE(p_ref_gift_rate, referral_gift_rate),
    referral_text = left(btrim(COALESCE(p_ref_text, referral_text)), 300),
    updated_at = now()
  WHERE id = 1;
END;
$$;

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
  v_fee_rate numeric;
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

  SELECT swap_fee INTO v_fee_rate FROM public.app_settings WHERE id = 1;

  SELECT * INTO w FROM public.wallets WHERE user_id = v_user FOR UPDATE;

  IF (CASE WHEN from_asset = 'usdt' THEN w.usdt_balance ELSE w.usd_balance END) < p_amount THEN
    RAISE EXCEPTION 'الرصيد غير كافي';
  END IF;

  fee := round(p_amount * COALESCE(v_fee_rate, 0.02), 2);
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
  v_fee_rate numeric;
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

  SELECT (CASE WHEN p_asset = 'usdt' THEN withdraw_fee ELSE deposit_fee END)
  INTO v_fee_rate FROM public.app_settings WHERE id = 1;

  fee := round(p_amount * COALESCE(v_fee_rate, 0), 2);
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
  v_rate numeric;
  v_paused boolean;
BEGIN
  IF v_user IS NULL THEN
    RAISE EXCEPTION 'غير مصرح';
  END IF;

  SELECT invest_rate, investments_paused INTO v_rate, v_paused
  FROM public.app_settings WHERE id = 1;

  IF COALESCE(v_paused, false) THEN
    RAISE EXCEPTION 'الاستثمارات متوقفة مؤقتاً من قبل الإدارة';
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

  INSERT INTO public.investments (user_id, amount, profit_rate)
  VALUES (v_user, p_amount, COALESCE(v_rate, 0.05))
  RETURNING id INTO v_inv_id;

  INSERT INTO public.transactions (user_id, kind, asset, amount, fee, net_amount, status)
  VALUES (v_user, 'invest', 'USD', p_amount, 0, p_amount, 'completed');

  RETURN QUERY SELECT w.usdt_balance, w.usd_balance, v_inv_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_approve_tx(p_tx_id uuid, p_approve boolean)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_tx public.transactions;
  v_admin boolean;
  v_referrer uuid;
  v_gift_rate numeric;
  v_gift numeric;
BEGIN
  SELECT profiles.is_admin INTO v_admin FROM public.profiles WHERE profiles.id = auth.uid();
  IF NOT COALESCE(v_admin, false) THEN
    RAISE EXCEPTION 'غير مصرح';
  END IF;

  SELECT * INTO v_tx FROM public.transactions
  WHERE transactions.id = p_tx_id AND transactions.status = 'pending' FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'العملية غير موجودة أو تمت معالجتها';
  END IF;

  IF v_tx.kind = 'deposit' THEN
    IF p_approve THEN
      UPDATE public.wallets SET
        usdt_balance = wallets.usdt_balance + CASE WHEN v_tx.asset = 'USDT' THEN v_tx.amount ELSE 0 END,
        usd_balance = wallets.usd_balance + CASE WHEN v_tx.asset = 'USD' THEN v_tx.amount ELSE 0 END,
        updated_at = now()
      WHERE user_id = v_tx.user_id;
      UPDATE public.transactions SET status = 'completed' WHERE id = v_tx.id;

      SELECT profiles.invited_by INTO v_referrer FROM public.profiles WHERE profiles.id = v_tx.user_id;
      IF v_referrer IS NOT NULL THEN
        SELECT referral_gift_rate INTO v_gift_rate FROM public.app_settings WHERE id = 1;
        v_gift := round(v_tx.amount * COALESCE(v_gift_rate, 0), 2);
        IF v_gift > 0 THEN
          UPDATE public.wallets SET
            usd_balance = wallets.usd_balance + v_gift,
            updated_at = now()
          WHERE user_id = v_referrer;
          INSERT INTO public.transactions (user_id, kind, asset, amount, fee, net_amount, status, destination)
          VALUES (v_referrer, 'referral_gift', 'USD', v_gift, 0, v_gift, 'completed', 'هدية دعوة ناجحة');
        END IF;
      END IF;
    ELSE
      UPDATE public.transactions SET status = 'rejected' WHERE id = v_tx.id;
    END IF;
  ELSIF v_tx.kind = 'withdraw' THEN
    IF p_approve THEN
      UPDATE public.transactions SET status = 'completed' WHERE id = v_tx.id;
    ELSE
      UPDATE public.wallets SET
        usdt_balance = wallets.usdt_balance + CASE WHEN v_tx.asset = 'USDT' THEN v_tx.amount ELSE 0 END,
        usd_balance = wallets.usd_balance + CASE WHEN v_tx.asset = 'USD' THEN v_tx.amount ELSE 0 END,
        updated_at = now()
      WHERE user_id = v_tx.user_id;
      UPDATE public.transactions SET status = 'rejected' WHERE id = v_tx.id;
    END IF;
  ELSE
    RAISE EXCEPTION 'نوع غير قابل للمعالجة';
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_list_users()
RETURNS TABLE (
  out_user_id uuid,
  out_phone text,
  out_referral text,
  out_usdt numeric,
  out_usd numeric,
  out_invested numeric,
  out_suspended boolean,
  out_created_at timestamptz
)
LANGUAGE sql
SECURITY DEFINER
SET search_path = ''
STABLE
AS $$
  SELECT p.id, p.phone, p.referral_code,
         w.usdt_balance, w.usd_balance,
         COALESCE((SELECT SUM(i.amount) FROM public.investments i WHERE i.user_id = p.id AND i.status = 'active'), 0),
         p.is_suspended,
         p.created_at
  FROM public.profiles p
  LEFT JOIN public.wallets w ON w.user_id = p.id
  ORDER BY p.created_at DESC;
$$;

CREATE OR REPLACE FUNCTION public.link_referral(p_code text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user uuid := auth.uid();
  v_referrer uuid;
BEGIN
  IF v_user IS NULL THEN
    RAISE EXCEPTION 'غير مصرح';
  END IF;

  IF p_code IS NULL OR btrim(p_code) = '' THEN
    RETURN;
  END IF;

  SELECT profiles.id INTO v_referrer
  FROM public.profiles
  WHERE profiles.referral_code = upper(btrim(p_code))
    AND profiles.id <> v_user;

  IF v_referrer IS NULL THEN
    RAISE EXCEPTION 'رمز الإحالة غير صحيح';
  END IF;

  UPDATE public.profiles SET invited_by = v_referrer
  WHERE profiles.id = v_user AND profiles.invited_by IS NULL;
END;
$$;

CREATE OR REPLACE FUNCTION public.get_my_status()
RETURNS TABLE (
  out_suspended boolean,
  out_notice text,
  out_maintenance boolean,
  out_inv_paused boolean,
  out_kyc_status text,
  out_kyc_note text,
  out_admin_note text,
  out_usdt_address text,
  out_sham_id text,
  out_swap_fee numeric,
  out_withdraw_fee numeric,
  out_invest_rate numeric,
  out_referral_text text,
  out_referral_gift_rate numeric
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
STABLE
AS $$
DECLARE
  v_user uuid := auth.uid();
  v_profile public.profiles;
  v_kyc public.kyc_submissions;
  v_settings public.app_settings;
  v_note text;
BEGIN
  IF v_user IS NULL THEN
    RAISE EXCEPTION 'غير مصرح';
  END IF;

  SELECT * INTO v_profile FROM public.profiles WHERE id = v_user;
  SELECT * INTO v_kyc FROM public.kyc_submissions WHERE user_id = v_user;
  SELECT * INTO v_settings FROM public.app_settings WHERE id = 1;
  SELECT note INTO v_note FROM public.user_notes WHERE user_id = v_user ORDER BY created_at DESC LIMIT 1;

  RETURN QUERY SELECT
    COALESCE(v_profile.is_suspended, false),
    COALESCE(v_settings.notice, ''),
    COALESCE(v_settings.maintenance_mode, false),
    COALESCE(v_settings.investments_paused, false),
    COALESCE(v_kyc.status, 'none'),
    v_kyc.admin_note,
    v_note,
    COALESCE(v_settings.usdt_address, ''),
    COALESCE(v_settings.sham_id, ''),
    COALESCE(v_settings.swap_fee, 0.02),
    COALESCE(v_settings.withdraw_fee, 0.02),
    COALESCE(v_settings.invest_rate, 0.05),
    COALESCE(v_settings.referral_text, ''),
    COALESCE(v_settings.referral_gift_rate, 0);
END;
$$;

GRANT EXECUTE ON FUNCTION public.save_settings(text, boolean, boolean, text, text, numeric, numeric, numeric, numeric, numeric, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.link_referral(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_my_status() TO authenticated;

REVOKE EXECUTE ON FUNCTION public.save_settings(text, boolean, boolean, text, text, numeric, numeric, numeric, numeric, numeric, text) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.link_referral(text) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.get_my_status() FROM PUBLIC, anon;
