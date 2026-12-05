/*
# Create profiles, wallets and transactions tables

1. Plain-English explanation
   This app is a USDT/USD exchange wallet. Each person who signs up gets:
   - a profile row linked to their auth account (phone number + referral code)
   - a wallet row holding two balances (USDT and USD)
   - transaction rows recording every swap, deposit request, and withdrawal request

2. New Tables
   - `profiles`
     - `id` (uuid, primary key, matches auth.users id)
     - `phone` (text, unique, Syrian mobile number 09xxxxxxxx)
     - `referral_code` (text, unique)
     - `created_at` (timestamp)
   - `wallets`
     - `id` (uuid, primary key)
     - `user_id` (uuid, unique, references auth.users, defaults to the signed-in user)
     - `usdt_balance` (numeric, default 0)
     - `usd_balance` (numeric, default 0)
     - `created_at`, `updated_at` (timestamps)
   - `transactions`
     - `id` (uuid, primary key)
     - `user_id` (uuid, references auth.users, defaults to the signed-in user)
     - `kind` (text: swap, deposit, withdraw)
     - `asset` (text: USDT or USD)
     - `to_asset` (text, nullable, for swaps)
     - `amount` (numeric)
     - `fee` (numeric, default 0)
     - `net_amount` (numeric)
     - `destination` (text, nullable: TRC20 address or Sham Cash account)
     - `status` (text, default completed)
     - `created_at` (timestamp)

3. Security
   - RLS enabled on all three tables.
   - SELECT/INSERT granted to `authenticated` on profiles and transactions;
     SELECT/UPDATE granted on wallets (wallet changes happen through guarded updates).
   - All policies scoped to `authenticated` with ownership checks via auth.uid().
   - Wallet UPDATE restricted with WITH CHECK so a wallet row can never move to
     another owner; balance edits are app-driven per signed-in user.
   - Transactions are insert-only for users (no UPDATE/DELETE: history is immutable).
   - A trigger creates a wallet automatically for every new auth user.

4. Notes
   - user_id columns default to auth.uid() so inserts from the frontend omit it.
   - Balances use numeric(20,2) to avoid floating point drift.
*/

CREATE TABLE IF NOT EXISTS profiles (
  id uuid PRIMARY KEY DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  phone text UNIQUE NOT NULL,
  referral_code text UNIQUE NOT NULL DEFAULT 'REF' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 5)),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS wallets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL UNIQUE DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  usdt_balance numeric(20, 2) NOT NULL DEFAULT 0,
  usd_balance numeric(20, 2) NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('swap', 'deposit', 'withdraw')),
  asset text NOT NULL,
  to_asset text,
  amount numeric(20, 2) NOT NULL,
  fee numeric(20, 2) NOT NULL DEFAULT 0,
  net_amount numeric(20, 2) NOT NULL,
  destination text,
  status text NOT NULL DEFAULT 'completed',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_transactions_user_created ON transactions (user_id, created_at DESC);

ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE wallets ENABLE ROW LEVEL SECURITY;
ALTER TABLE transactions ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT ON profiles TO authenticated;
GRANT SELECT, UPDATE ON wallets TO authenticated;
GRANT SELECT, INSERT ON transactions TO authenticated;

DROP POLICY IF EXISTS "Users can view own profile" ON profiles;
CREATE POLICY "Users can view own profile"
ON profiles FOR SELECT
TO authenticated
USING (auth.uid() = id);

DROP POLICY IF EXISTS "Users can insert own profile" ON profiles;
CREATE POLICY "Users can insert own profile"
ON profiles FOR INSERT
TO authenticated
WITH CHECK (auth.uid() = id);

DROP POLICY IF EXISTS "Users can view own wallet" ON wallets;
CREATE POLICY "Users can view own wallet"
ON wallets FOR SELECT
TO authenticated
USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can update own wallet" ON wallets;
CREATE POLICY "Users can update own wallet"
ON wallets FOR UPDATE
TO authenticated
USING (auth.uid() = user_id)
WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can view own transactions" ON transactions;
CREATE POLICY "Users can view own transactions"
ON transactions FOR SELECT
TO authenticated
USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can insert own transactions" ON transactions;
CREATE POLICY "Users can insert own transactions"
ON transactions FOR INSERT
TO authenticated
WITH CHECK (auth.uid() = user_id);

CREATE OR REPLACE FUNCTION public.create_wallet_for_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.wallets (user_id) VALUES (NEW.id)
  ON CONFLICT (user_id) DO NOTHING;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
AFTER INSERT ON auth.users
FOR EACH ROW EXECUTE FUNCTION public.create_wallet_for_new_user();

REVOKE EXECUTE ON FUNCTION public.create_wallet_for_new_user() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_wallet_for_new_user() TO service_role;
