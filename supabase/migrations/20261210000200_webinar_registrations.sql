-- =========================================================
-- 20261210000200 — Contractor Webinar Registrations (Bilingual EN/FR)
--
-- Supports the Dec 22, 2026 Contractor Webinar (and future Groundwork events):
--   - Public 2-step language-first registration page (`/webinar`) captures
--     `preferred_lang` ('en' | 'fr') to gauge French interpreter demand.
--   - Instant Resend EN/FR confirmation email stamped idempotently via
--     `confirmation_email_sent_at`.
--   - Admin-only read/delete RLS so registrant PII is never publicly readable.
-- =========================================================

BEGIN;

CREATE TABLE IF NOT EXISTS public.webinar_registrations (
  id                         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  webinar_slug               text NOT NULL DEFAULT 'contractors-2026-12-22',
  preferred_lang             text NOT NULL CHECK (preferred_lang IN ('en', 'fr')),
  full_name                  text NOT NULL,
  email                      text NOT NULL,
  whatsapp_phone             text,
  company_name               text,
  city                       text,
  specialty                  text,
  biggest_challenge          text,
  utm_source                 text,
  utm_medium                 text,
  utm_campaign               text,
  confirmation_email_sent_at timestamptz,
  confirmation_email_id      text,
  created_at                 timestamptz NOT NULL DEFAULT now(),
  updated_at                 timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS webinar_registrations_slug_email_uidx
  ON public.webinar_registrations (webinar_slug, lower(btrim(email)));

CREATE INDEX IF NOT EXISTS webinar_registrations_slug_lang_idx
  ON public.webinar_registrations (webinar_slug, preferred_lang, created_at DESC);

ALTER TABLE public.webinar_registrations ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS webinar_reg_admin_select ON public.webinar_registrations;
CREATE POLICY webinar_reg_admin_select
  ON public.webinar_registrations
  FOR SELECT
  TO authenticated
  USING (public.is_admin());

DROP POLICY IF EXISTS webinar_reg_admin_delete ON public.webinar_registrations;
CREATE POLICY webinar_reg_admin_delete
  ON public.webinar_registrations
  FOR DELETE
  TO authenticated
  USING (public.is_admin());

NOTIFY pgrst, 'reload schema';
COMMIT;
