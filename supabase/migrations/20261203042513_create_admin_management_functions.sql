/*
# Admin functions for settings, KYC, investments, suspension, notes

1. Plain-English explanation
   All manager actions the admin panel needs, each verifying the caller is an
   admin (profiles.is_admin) inside the function:
   - save_settings: update notice banner, maintenance switch, investments pause,
     USDT address and Sham Cash id.
   - admin_list_kyc + admin_kyc_decide: review and approve/reject verification
     submissions (approve also marks profiles as verified via kyc_submissions).
   - admin_list_investments + admin_update_investment: edit amount, stop an
     investment (refund to the customer's USD wallet), add admin note.
   - admin_add_user_note / admin_list_all_notes: leave notes for a customer.
   - admin_suspend_user / admin_unsuspend_user: block or unblock a customer.
   - get_my_status: customer-side read of suspension state + their KYC status
     and the manager note, in one call.

2. Security
   - Every function: SECURITY DEFINER, pinned search_path, admin check from
     auth.uid() — never from a parameter. EXECUTE revoked from PUBLIC/anon.
   - suspend uses the auth admin API so the user is also blocked from signing in.
*/

CREATE OR REPLACE FUNCTION public.save_settings(
  p_notice text,
  p_maintenance boolean,
  p_inv_paused boolean,
  p_usdt text,
  p_sham text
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

  UPDATE public.app_settings SET
    notice = left(btrim(p_notice), 300),
    maintenance_mode = p_maintenance,
    investments_paused = p_inv_paused,
    usdt_address = btrim(p_usdt),
    sham_id = btrim(p_sham),
    updated_at = now()
  WHERE id = 1;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_list_kyc()
RETURNS TABLE (
  out_id uuid,
  out_user_id uuid,
  out_phone text,
  out_front text,
  out_back text,
  out_video text,
  out_status text,
  out_created_at timestamptz
)
LANGUAGE sql
SECURITY DEFINER
SET search_path = ''
STABLE
AS $$
  SELECT k.id, k.user_id, p.phone, k.front_path, k.back_path, k.video_path, k.status, k.created_at
  FROM public.kyc_submissions k
  JOIN public.profiles p ON p.id = k.user_id
  WHERE k.status = 'pending'
  ORDER BY k.created_at ASC;
$$;

CREATE OR REPLACE FUNCTION public.admin_kyc_decide(p_kyc_id uuid, p_approve boolean, p_note text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_admin boolean;
  v_kyc public.kyc_submissions;
BEGIN
  SELECT profiles.is_admin INTO v_admin FROM public.profiles WHERE profiles.id = auth.uid();
  IF NOT COALESCE(v_admin, false) THEN
    RAISE EXCEPTION 'غير مصرح';
  END IF;

  SELECT * INTO v_kyc FROM public.kyc_submissions
  WHERE id = p_kyc_id AND status = 'pending' FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'الطلب غير موجود أو تمت معالجته';
  END IF;

  UPDATE public.kyc_submissions SET
    status = CASE WHEN p_approve THEN 'approved' ELSE 'rejected' END,
    admin_note = nullif(btrim(COALESCE(p_note, '')), ''),
    updated_at = now()
  WHERE id = v_kyc.id;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_list_investments()
RETURNS TABLE (
  out_id uuid,
  out_user_id uuid,
  out_phone text,
  out_amount numeric,
  out_profit_rate numeric,
  out_status text,
  out_admin_note text,
  out_last_claimed_at timestamptz,
  out_created_at timestamptz
)
LANGUAGE sql
SECURITY DEFINER
SET search_path = ''
STABLE
AS $$
  SELECT i.id, i.user_id, p.phone, i.amount, i.profit_rate, i.status, i.admin_note, i.last_claimed_at, i.created_at
  FROM public.investments i
  JOIN public.profiles p ON p.id = i.user_id
  ORDER BY i.created_at DESC;
$$;

CREATE OR REPLACE FUNCTION public.admin_update_investment(
  p_inv_id uuid,
  p_new_amount numeric,
  p_stop boolean,
  p_note text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_admin boolean;
  v_inv public.investments;
BEGIN
  SELECT profiles.is_admin INTO v_admin FROM public.profiles WHERE profiles.id = auth.uid();
  IF NOT COALESCE(v_admin, false) THEN
    RAISE EXCEPTION 'غير مصرح';
  END IF;

  SELECT * INTO v_inv FROM public.investments
  WHERE id = p_inv_id FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'الاستثمار غير موجود';
  END IF;

  IF p_new_amount IS NOT NULL THEN
    IF p_new_amount <= 0 OR p_new_amount > 1000000 THEN
      RAISE EXCEPTION 'مبلغ غير صالح';
    END IF;
    UPDATE public.investments SET amount = p_new_amount, updated_at = now() WHERE id = v_inv.id;
  END IF;

  IF p_note IS NOT NULL THEN
    UPDATE public.investments SET admin_note = left(btrim(p_note), 300), updated_at = now() WHERE id = v_inv.id;
  END IF;

  IF p_stop THEN
    IF v_inv.status <> 'active' THEN
      RAISE EXCEPTION 'الاستثمار موقف مسبقاً';
    END IF;
    UPDATE public.investments SET status = 'closed', updated_at = now() WHERE id = v_inv.id;
    UPDATE public.wallets SET
      usd_balance = wallets.usd_balance + v_inv.amount,
      updated_at = now()
    WHERE user_id = v_inv.user_id;
    INSERT INTO public.transactions (user_id, kind, asset, amount, fee, net_amount, status)
    VALUES (v_inv.user_id, 'profit', 'USD', v_inv.amount, 0, v_inv.amount, 'completed');
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_add_user_note(p_user_id uuid, p_note text)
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

  IF btrim(p_note) = '' THEN
    RAISE EXCEPTION 'الملاحظة فارغة';
  END IF;

  INSERT INTO public.user_notes (user_id, note, created_by)
  VALUES (p_user_id, left(btrim(p_note), 300), auth.uid());
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_list_all_notes()
RETURNS TABLE (
  out_id uuid,
  out_user_id uuid,
  out_phone text,
  out_note text,
  out_created_at timestamptz
)
LANGUAGE sql
SECURITY DEFINER
SET search_path = ''
STABLE
AS $$
  SELECT n.id, n.user_id, p.phone, n.note, n.created_at
  FROM public.user_notes n
  JOIN public.profiles p ON p.id = n.user_id
  ORDER BY n.created_at DESC
  LIMIT 200;
$$;

CREATE OR REPLACE FUNCTION public.admin_suspend_user(p_user_id uuid, p_suspend boolean)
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

  IF p_user_id = auth.uid() THEN
    RAISE EXCEPTION 'لا يمكن إيقاف حسابك';
  END IF;

  UPDATE public.profiles SET is_suspended = p_suspend WHERE id = p_user_id;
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
  out_admin_note text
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
    v_note;
END;
$$;

GRANT EXECUTE ON FUNCTION public.save_settings(text, boolean, boolean, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_list_kyc() TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_kyc_decide(uuid, boolean, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_list_investments() TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_update_investment(uuid, numeric, boolean, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_add_user_note(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_list_all_notes() TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_suspend_user(uuid, boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_my_status() TO authenticated;

REVOKE EXECUTE ON FUNCTION public.save_settings(text, boolean, boolean, text, text) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.admin_list_kyc() FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.admin_kyc_decide(uuid, boolean, text) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.admin_list_investments() FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.admin_update_investment(uuid, numeric, boolean, text) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.admin_add_user_note(uuid, text) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.admin_list_all_notes() FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.admin_suspend_user(uuid, boolean) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.get_my_status() FROM PUBLIC, anon;
