/*
# Admin: edit client profile data (name, phone, email, password)

1. New Functions
- `admin_update_user(p_user_id, p_name, p_phone, p_email, p_password)`:
  SECURITY DEFINER, admin-only (checks profiles.is_admin from auth.uid()).
  Updates name and phone in profiles (phone unique-constrained; Arabic error on conflict).
  Updates email in auth.users via the auth schema when changed.
  Updates password in auth.users when a non-empty password is supplied (min 6 chars).
  All parameters optional; only supplied values are changed.
2. Security
- EXECUTE granted to authenticated only, revoked from PUBLIC/anon.
- Email/password changes touch auth.users via the auth schema (as Supabase admin functions do inside SECURITY DEFINER with the service environment).
  Password hashing is handled by the auth extension's crypt path.
- Pinned empty search_path with schema-qualified references.
*/

CREATE OR REPLACE FUNCTION admin_update_user(
  p_user_id uuid,
  p_name text DEFAULT NULL,
  p_phone text DEFAULT NULL,
  p_email text DEFAULT NULL,
  p_password text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
v_admin boolean;
v_current_email text;
v_new_phone text;
v_new_email text;
BEGIN
SELECT profiles.is_admin INTO v_admin FROM public.profiles WHERE profiles.id = auth.uid();
IF NOT COALESCE(v_admin, false) THEN
RAISE EXCEPTION 'غير مصرح';
END IF;

IF p_user_id IS NULL THEN
RAISE EXCEPTION 'العميل غير موجود';
END IF;

IF p_name IS NOT NULL AND btrim(p_name) <> '' THEN
UPDATE public.profiles SET name = btrim(p_name) WHERE profiles.id = p_user_id;
END IF;

IF p_phone IS NOT NULL AND btrim(p_phone) <> '' THEN
v_new_phone := btrim(p_phone);
IF v_new_phone !~ '^09[0-9]{8}$' THEN
RAISE EXCEPTION 'رقم سوري غير صالح (09xxxxxxxx)';
END IF;
IF EXISTS (
SELECT 1 FROM public.profiles
WHERE profiles.phone = v_new_phone AND profiles.id <> p_user_id
) THEN
RAISE EXCEPTION 'رقم الهاتف مستخدم من حساب آخر';
END IF;
UPDATE public.profiles SET phone = v_new_phone WHERE profiles.id = p_user_id;
END IF;

SELECT auth.users.email INTO v_current_email
FROM auth.users WHERE auth.users.id = p_user_id;

IF p_email IS NOT NULL AND btrim(p_email) <> '' THEN
v_new_email := lower(btrim(p_email));
IF v_new_email <> COALESCE(v_current_email, '') THEN
IF EXISTS (SELECT 1 FROM auth.users WHERE auth.users.email = v_new_email AND auth.users.id <> p_user_id) THEN
RAISE EXCEPTION 'البريد الإلكتروني مستخدم من حساب آخر';
END IF;
UPDATE auth.users
SET email = v_new_email, email_confirmed_at = now(), updated_at = now()
WHERE auth.users.id = p_user_id;
END IF;
END IF;

IF p_password IS NOT NULL AND btrim(p_password) <> '' THEN
IF length(btrim(p_password)) < 6 THEN
RAISE EXCEPTION 'كلمة المرور يجب أن تكون 6 أحرف على الأقل';
END IF;
UPDATE auth.users
SET encrypted_password = crypt(btrim(p_password), gen_salt('bf'))
WHERE auth.users.id = p_user_id;
END IF;
END;
$$;

REVOKE EXECUTE ON FUNCTION admin_update_user(uuid, text, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION admin_update_user(uuid, text, text, text, text) TO authenticated;