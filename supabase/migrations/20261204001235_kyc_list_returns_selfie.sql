/*
# KYC list returns selfie image instead of video

1. Modified Functions
- `admin_list_kyc`: now returns the customer's face-with-ID photo (`k.selfie_path` AS out_selfie) instead of the removed video field (`out_video`). Admin-only via internal is_admin check (unchanged).
2. Security
- SECURITY DEFINER with pinned empty search_path, EXECUTE restricted to admin via the same grants as before (re-applied for the new return type signature).
*/

DROP FUNCTION IF EXISTS admin_list_kyc();

CREATE FUNCTION admin_list_kyc()
RETURNS TABLE (
  out_id uuid,
  out_user_id uuid,
  out_phone text,
  out_front text,
  out_back text,
  out_selfie text,
  out_status text,
  out_created_at timestamptz
)
LANGUAGE sql
SECURITY DEFINER
SET search_path = ''
AS $$
SELECT k.id, k.user_id, p.phone, k.front_path, k.back_path, k.selfie_path, k.status, k.created_at
FROM public.kyc_submissions k
JOIN public.profiles p ON p.id = k.user_id
WHERE k.status = 'pending'
  AND EXISTS (
    SELECT 1 FROM public.profiles admin
    WHERE admin.id = auth.uid() AND admin.is_admin = true
  )
ORDER BY k.created_at ASC;
$$;

REVOKE EXECUTE ON FUNCTION admin_list_kyc() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION admin_list_kyc() TO authenticated;