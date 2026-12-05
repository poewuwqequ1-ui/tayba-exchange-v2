/*
# Admin notes on deposit/withdraw requests + fix profiles UPDATE policy

1. Modified Tables
- `transactions`: new nullable column `admin_note` (text) — the reason the manager writes when approving/rejecting a deposit or withdrawal; shown to the client in the history section.
2. Security fixes
- `profiles` had NO UPDATE policy (only INSERT/SELECT), so the client could not save their name in حسابي. Added owner-scoped UPDATE policy.
- `transactions`: client INSERT grant narrowed to the columns the app actually writes (no admin_note); admin_note is set only by the SECURITY DEFINER admin function.
3. Modified Functions
- `admin_approve_tx(p_tx_id, p_approve, p_note)`: new optional p_note parameter stored on the transaction as admin_note (works for both approve and reject).
- `admin_list_pending`: returns out_admin_note so the admin panel can prefill.
4. Notes
- Existing behavior unchanged: rejection of withdrawals refunds the amount; referral gift logic untouched.
*/

ALTER TABLE public.transactions ADD COLUMN IF NOT EXISTS admin_note text;

DROP POLICY IF EXISTS "Users can update own profile" ON public.profiles;
CREATE POLICY "Users can update own profile"
ON public.profiles FOR UPDATE
TO authenticated
USING (auth.uid() = id)
WITH CHECK (auth.uid() = id);

REVOKE INSERT ON public.transactions FROM authenticated;
GRANT INSERT (user_id, kind, asset, to_asset, amount, fee, net_amount, destination, bank_name, account_holder, account_number, status) ON public.transactions TO authenticated;

DROP FUNCTION IF EXISTS admin_approve_tx(uuid, boolean);
CREATE FUNCTION admin_approve_tx(p_tx_id uuid, p_approve boolean, p_note text DEFAULT NULL)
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
UPDATE public.transactions SET status = 'completed',
admin_note = nullif(btrim(COALESCE(p_note, '')), '')
WHERE id = v_tx.id;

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
UPDATE public.transactions SET status = 'rejected',
admin_note = nullif(btrim(COALESCE(p_note, '')), '')
WHERE id = v_tx.id;
END IF;
ELSIF v_tx.kind = 'withdraw' THEN
IF p_approve THEN
UPDATE public.transactions SET status = 'completed',
admin_note = nullif(btrim(COALESCE(p_note, '')), '')
WHERE id = v_tx.id;
ELSE
UPDATE public.wallets SET
usdt_balance = wallets.usdt_balance + CASE WHEN v_tx.asset = 'USDT' THEN v_tx.amount ELSE 0 END,
usd_balance = wallets.usd_balance + CASE WHEN v_tx.asset = 'USD' THEN v_tx.amount ELSE 0 END,
updated_at = now()
WHERE user_id = v_tx.user_id;
UPDATE public.transactions SET status = 'rejected',
admin_note = nullif(btrim(COALESCE(p_note, '')), '')
WHERE id = v_tx.id;
END IF;
ELSE
RAISE EXCEPTION 'نوع غير قابل للمعالجة';
END IF;
END;
$$;

DROP FUNCTION IF EXISTS admin_list_pending();
CREATE FUNCTION admin_list_pending()
RETURNS TABLE (
  out_tx_id uuid,
  out_user_id uuid,
  out_phone text,
  out_kind text,
  out_asset text,
  out_amount numeric,
  out_net numeric,
  out_destination text,
  out_bank_name text,
  out_account_holder text,
  out_account_number text,
  out_admin_note text,
  out_created_at timestamptz
)
LANGUAGE sql
SECURITY DEFINER
SET search_path = ''
AS $$
SELECT t.id, t.user_id, p.phone, t.kind, t.asset, t.amount, t.net_amount,
t.destination, t.bank_name, t.account_holder, t.account_number, t.admin_note, t.created_at
FROM public.transactions t
JOIN public.profiles p ON p.id = t.user_id
WHERE t.status = 'pending'
  AND EXISTS (
    SELECT 1 FROM public.profiles admin
    WHERE admin.id = auth.uid() AND admin.is_admin = true
  )
ORDER BY t.created_at ASC;
$$;

REVOKE EXECUTE ON FUNCTION admin_approve_tx(uuid, boolean, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION admin_approve_tx(uuid, boolean, text) TO authenticated;
REVOKE EXECUTE ON FUNCTION admin_list_pending() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION admin_list_pending() TO authenticated;