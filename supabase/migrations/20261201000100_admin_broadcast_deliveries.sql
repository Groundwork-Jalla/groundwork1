-- =========================================================
-- Admin broadcast delivery ledger (1 Dec 2026)
--
-- Records per-recipient delivery outcomes (`sent` / `failed`) for broadcasts sent
-- from `/admin/users` so staff can immediately tell who received an email vs. who
-- still needs a resend (for example, after hitting a Resend daily quota).
--
-- Run in: Supabase Dashboard > SQL Editor
-- =========================================================

BEGIN;

CREATE TABLE IF NOT EXISTS public.admin_broadcast_deliveries (
  id         uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  batch_id   uuid        NOT NULL,
  user_id    uuid        NOT NULL,
  email      text        NOT NULL,
  subject    text        NOT NULL,
  lang       text        NOT NULL CHECK (lang IN ('en', 'fr')),
  status     text        NOT NULL CHECK (status IN ('sent', 'failed')),
  error      text,
  sent_by    uuid        REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS admin_broadcast_deliveries_user_idx
  ON public.admin_broadcast_deliveries (user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS admin_broadcast_deliveries_batch_idx
  ON public.admin_broadcast_deliveries (batch_id, status);

ALTER TABLE public.admin_broadcast_deliveries ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "admins_read_broadcast_deliveries" ON public.admin_broadcast_deliveries;
CREATE POLICY "admins_read_broadcast_deliveries"
  ON public.admin_broadcast_deliveries
  FOR SELECT
  TO authenticated
  USING (public.is_admin());

COMMENT ON TABLE public.admin_broadcast_deliveries IS
  'Per-recipient audit of admin broadcast emails sent from /admin/users.';

NOTIFY pgrst, 'reload schema';
COMMIT;
