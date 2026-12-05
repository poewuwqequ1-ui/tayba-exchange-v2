/*
# Return deposit addresses in get_my_status

1. Plain-English explanation
   The customer deposit screen shows the USDT address and Sham Cash id from
   app_settings (editable by the manager). These two values are now returned by
   the existing status function so the app always shows current codes.

2. Modified Functions
   - `get_my_status`: two new output columns out_usdt_address, out_sham_id.
*/

DROP FUNCTION IF EXISTS public.get_my_status();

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
  out_sham_id text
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
    COALESCE(v_settings.sham_id, '');
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_my_status() TO authenticated;
REVOKE EXECUTE ON FUNCTION public.get_my_status() FROM PUBLIC, anon;
