/*
# Admin user list returns name, email

1. Modified Functions
- `admin_list_users`: now also returns out_name (profiles.name) and out_email (auth.users.email) so the admin panel can prefill the client-data edit form.
2. Security
- Same admin-only internal check; grants re-applied after the DROP.
*/

DROP FUNCTION IF EXISTS admin_list_users();

CREATE FUNCTION admin_list_users()
RETURNS TABLE (
  out_user_id uuid,
  out_phone text,
  out_name text,
  out_email text,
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
AS $$
SELECT p.id, p.phone, p.name, u.email, p.referral_code,
w.usdt_balance, w.usd_balance,
COALESCE((SELECT SUM(i.amount) FROM public.investments i WHERE i.user_id = p.id AND i.status = 'active'), 0),
p.is_suspended,
p.created_at
FROM public.profiles p
LEFT JOIN public.wallets w ON w.user_id = p.id
LEFT JOIN auth.users u ON u.id = p.id
WHERE EXISTS (
  SELECT 1 FROM public.profiles admin
  WHERE admin.id = auth.uid() AND admin.is_admin = true
)
ORDER BY p.created_at DESC;
$$;

REVOKE EXECUTE ON FUNCTION admin_list_users() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION admin_list_users() TO authenticated;