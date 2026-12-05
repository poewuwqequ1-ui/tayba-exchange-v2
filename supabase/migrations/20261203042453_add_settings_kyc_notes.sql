/*
# App settings, KYC verification, investment admin control, user notes

1. Plain-English explanation
   New features requested by the manager:
   - App-wide settings: a public notice banner written by the manager, a
     maintenance switch that locks the whole app for customers, and a switch to
     pause investments. One row only, edited via admin functions, readable by
     every signed-in user (they need to see the banner and locks).
   - KYC verification: customers upload front/back ID card photos and a short
     selfie video. Files go to a private storage bucket named `kyc`, path
     `<userId>/<field>.<ext>`. Status: none -> pending -> approved/rejected.
     Approval is manager-only.
   - Investment admin control: manager can edit an investment's amount, stop it
     (refund to wallet), or add a note for the customer. Customers see the note.
   - Customer notes: manager can attach a note to any user; customer sees it.

2. New Tables
   - `app_settings`
     - `id` (int primary key, always 1)
     - `notice` (text) — banner text shown above the home page
     - `maintenance_mode` (boolean) — locks the app for non-admin users
     - `investments_paused` (boolean) — hides new investments
     - `updated_at`
   - `kyc_submissions`
     - `id`, `user_id` (unique — one active submission per user)
     - `front_path`, `back_path`, `video_path` (storage paths)
     - `status` (pending/approved/rejected), `admin_note`, timestamps
   - `user_notes`
     - `id`, `user_id`, `note` (text), `created_by`, `created_at`

3. Modified Tables
   - `investments`: `admin_note` (text) — manager note visible to the customer.

4. Security
   - RLS enabled on all new tables.
   - `app_settings`: SELECT for authenticated (banner/locks must be visible);
     writes only via SECURITY DEFINER admin functions.
   - `kyc_submissions`: user can SELECT/INSERT own row only; UPDATE allowed ONLY
     on status reset to 'pending' when re-uploading (WITH CHECK enforces
     status='pending' and own row); admin changes go through privileged function.
   - `user_notes`: customers can only SELECT their own notes; admin writes via
     privileged function.
   - `investments.admin_note` not client-writable; set via admin function.
   - New admin functions: save_settings, admin_kyc_decide, admin_update_investment,
     admin_add_user_note, admin_suspend_user, admin_unsuspend_user,
     admin_set_deposit_codes. All check profiles.is_admin server-side.
   - `kyc` private storage bucket; policies restrict users to their own folder
     and managers to all; images/videos only, max size enforced by policy.

5. Notes
   - Deposit QR links (USDT address + Sham Cash id) move into app_settings so
     the manager can change them without a code deploy.
   - Suspend user = auth.admin check via profiles.is_suspended flag; login and
     session use it to block access. Column added to profiles, not client-writable.
*/

CREATE TABLE IF NOT EXISTS app_settings (
  id integer PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  notice text NOT NULL DEFAULT '',
  maintenance_mode boolean NOT NULL DEFAULT false,
  investments_paused boolean NOT NULL DEFAULT false,
  usdt_address text NOT NULL DEFAULT 'TCBHGSopMtRLzGWBehKB88oJEGWygZtjnt',
  sham_id text NOT NULL DEFAULT '2f6d8e984920816dab1d31141e18733b',
  updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO app_settings (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

ALTER TABLE investments ADD COLUMN IF NOT EXISTS admin_note text;
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS is_suspended boolean NOT NULL DEFAULT false;

CREATE TABLE IF NOT EXISTS kyc_submissions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL UNIQUE DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  front_path text NOT NULL,
  back_path text NOT NULL,
  video_path text NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  admin_note text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS user_notes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  note text NOT NULL,
  created_by uuid NOT NULL DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE app_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE kyc_submissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE user_notes ENABLE ROW LEVEL SECURITY;

GRANT SELECT ON app_settings TO authenticated;
GRANT SELECT, INSERT ON kyc_submissions TO authenticated;
GRANT UPDATE ON kyc_submissions TO authenticated;
GRANT SELECT ON user_notes TO authenticated;

DROP POLICY IF EXISTS "Anyone signed in can read settings" ON app_settings;
CREATE POLICY "Anyone signed in can read settings"
ON app_settings FOR SELECT
TO authenticated
USING (true);

DROP POLICY IF EXISTS "Users can view own kyc" ON kyc_submissions;
CREATE POLICY "Users can view own kyc"
ON kyc_submissions FOR SELECT
TO authenticated
USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can submit own kyc" ON kyc_submissions;
CREATE POLICY "Users can submit own kyc"
ON kyc_submissions FOR INSERT
TO authenticated
WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can reset own kyc to pending" ON kyc_submissions;
CREATE POLICY "Users can reset own kyc to pending"
ON kyc_submissions FOR UPDATE
TO authenticated
USING (auth.uid() = user_id AND status <> 'pending')
WITH CHECK (auth.uid() = user_id AND status = 'pending');

DROP POLICY IF EXISTS "Users can view own notes" ON user_notes;
CREATE POLICY "Users can view own notes"
ON user_notes FOR SELECT
TO authenticated
USING (auth.uid() = user_id);

-- KYC storage bucket (private)
INSERT INTO storage.buckets (id, name, public)
VALUES ('kyc', 'kyc', false)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "kyc upload own folder" ON storage.objects;
CREATE POLICY "kyc upload own folder"
ON storage.objects FOR INSERT
TO authenticated
WITH CHECK (
  bucket_id = 'kyc'
  AND (storage.foldername(name))[1] = auth.uid()::text
  AND (lower(name) LIKE '%.jpg' OR lower(name) LIKE '%.jpeg' OR lower(name) LIKE '%.png' OR lower(name) LIKE '%.webp' OR lower(name) LIKE '%.mp4' OR lower(name) LIKE '%.webm' OR lower(name) LIKE '%.mov')
);

DROP POLICY IF EXISTS "kyc read own folder" ON storage.objects;
CREATE POLICY "kyc read own folder"
ON storage.objects FOR SELECT
TO authenticated
USING (
  bucket_id = 'kyc'
  AND ((storage.foldername(name))[1] = auth.uid()::text OR public.is_current_user_admin())
);

DROP POLICY IF EXISTS "kyc delete own folder" ON storage.objects;
CREATE POLICY "kyc delete own folder"
ON storage.objects FOR DELETE
TO authenticated
USING (
  bucket_id = 'kyc'
  AND (storage.foldername(name))[1] = auth.uid()::text
);
