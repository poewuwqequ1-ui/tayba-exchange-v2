/*
# One active investment per client

1. Modified Functions
- `invest_usd`: now rejects a new investment if the client already has an active
  investment (error «لديك استثمار نشط بالفعل — لا يمكن إضافة مبلغ آخر»). The amount
  is still deducted from the USD balance atomically. Return type unchanged
  (usdt_balance, usd_balance, investment_id).
2. Security
- Same grants re-applied after the function recreation (authenticated only).
*/

DROP FUNCTION IF EXISTS invest_usd(numeric);

CREATE FUNCTION invest_usd(p_amount numeric)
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

IF EXISTS (
SELECT 1 FROM public.investments
WHERE investments.user_id = v_user AND investments.status = 'active'
) THEN
RAISE EXCEPTION 'لديك استثمار نشط بالفعل — لا يمكن إضافة مبلغ آخر';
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

REVOKE EXECUTE ON FUNCTION invest_usd(numeric) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION invest_usd(numeric) TO authenticated;