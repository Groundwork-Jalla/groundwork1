-- =========================================================
-- 20261212000100 — Auto-Provision Suppliers on Sign-Up + Webinar Reminder Deliveries
--
-- 1. Fixes new supplier registrations not appearing in `/admin/suppliers`:
--    Whenever a user signs up on Groundwork Supplies (`signup_intent = 'supplier'`),
--    automatically create their `public.suppliers` row (`kyb_status = 'draft'`),
--    grant the `supplier` role in `public.user_roles`, and add them as `owner` in
--    `public.supplier_team_members` — server-side via trigger on `auth.users`,
--    plus backfill any existing supplier sign-ups missing a `suppliers` row.
-- 2. Adds `public.webinar_reminder_deliveries` to support idempotent automated
--    webinar reminders on Dec 14, 16, 18 and 3-day countdown on Dec 19, 20, 21
--    with separate templates for registered vs. not-yet-registered contractors.
-- =========================================================

BEGIN;

-- ── 1. Server-side auto-provisioning for Groundwork Supplies sign-ups ──────

CREATE OR REPLACE FUNCTION public.auto_provision_supplier_from_auth()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_intent text;
  v_company text;
  v_city text;
  v_full_name text;
  v_supplier_id uuid;
BEGIN
  v_intent := lower(btrim(coalesce(NEW.raw_user_meta_data->>'signup_intent', '')));
  IF v_intent <> 'supplier' THEN
    RETURN NEW;
  END IF;

  INSERT INTO public.user_roles (user_id, role)
  VALUES (NEW.id, 'supplier')
  ON CONFLICT (user_id, role) DO NOTHING;

  SELECT id INTO v_supplier_id
  FROM public.suppliers
  WHERE owner_user_id = NEW.id
  ORDER BY created_at ASC
  LIMIT 1;

  IF v_supplier_id IS NULL THEN
    v_full_name := coalesce(
      nullif(btrim(NEW.raw_user_meta_data->>'full_name'), ''),
      split_part(coalesce(NEW.email, ''), '@', 1),
      'Supplier'
    );
    v_company := coalesce(
      nullif(btrim(NEW.raw_user_meta_data->>'supplier_company_name'), ''),
      v_full_name || ' Materials'
    );
    v_city := coalesce(
      nullif(btrim(NEW.raw_user_meta_data->>'supplier_city'), ''),
      'Douala'
    );

    INSERT INTO public.suppliers (
      owner_user_id,
      legal_name,
      city,
      delivery_zones,
      contact_email,
      kyb_status
    ) VALUES (
      NEW.id,
      v_company,
      v_city,
      ARRAY[v_city]::text[],
      NEW.email,
      'draft'
    )
    RETURNING id INTO v_supplier_id;

    INSERT INTO public.supplier_team_members (
      supplier_id, user_id, full_name, email, role, status
    ) VALUES (
      v_supplier_id,
      NEW.id,
      v_full_name,
      coalesce(NEW.email, NEW.id::text || '@supplier.local'),
      'owner',
      'active'
    )
    ON CONFLICT (supplier_id, email) DO NOTHING;
  END IF;

  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS trg_auto_provision_supplier_from_auth ON auth.users;
CREATE TRIGGER trg_auto_provision_supplier_from_auth
  AFTER INSERT OR UPDATE OF email_confirmed_at, raw_user_meta_data ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.auto_provision_supplier_from_auth();

-- Backfill any existing supplier sign-ups (e.g. Ruth Limited / supply@mailinator.com)
DO $$
DECLARE
  u record;
  v_full_name text;
  v_company text;
  v_city text;
  v_supplier_id uuid;
BEGIN
  FOR u IN
    SELECT id, email, raw_user_meta_data
    FROM auth.users
    WHERE lower(btrim(coalesce(raw_user_meta_data->>'signup_intent', ''))) = 'supplier'
  LOOP
    INSERT INTO public.user_roles (user_id, role)
    VALUES (u.id, 'supplier')
    ON CONFLICT (user_id, role) DO NOTHING;

    SELECT id INTO v_supplier_id
    FROM public.suppliers
    WHERE owner_user_id = u.id
    LIMIT 1;

    IF v_supplier_id IS NULL THEN
      v_full_name := coalesce(
        nullif(btrim(u.raw_user_meta_data->>'full_name'), ''),
        split_part(coalesce(u.email, ''), '@', 1),
        'Supplier'
      );
      v_company := coalesce(
        nullif(btrim(u.raw_user_meta_data->>'supplier_company_name'), ''),
        v_full_name || ' Materials'
      );
      v_city := coalesce(
        nullif(btrim(u.raw_user_meta_data->>'supplier_city'), ''),
        'Douala'
      );

      INSERT INTO public.suppliers (
        owner_user_id, legal_name, city, delivery_zones, contact_email, kyb_status
      ) VALUES (
        u.id, v_company, v_city, ARRAY[v_city]::text[], u.email, 'draft'
      )
      RETURNING id INTO v_supplier_id;

      INSERT INTO public.supplier_team_members (
        supplier_id, user_id, full_name, email, role, status
      ) VALUES (
        v_supplier_id, u.id, v_full_name, coalesce(u.email, u.id::text || '@supplier.local'), 'owner', 'active'
      )
      ON CONFLICT (supplier_id, email) DO NOTHING;
    END IF;
  END LOOP;
END $$;

-- ── 2. Automated Dec 14–21 Webinar Reminder Deliveries ──────────────────────

CREATE TABLE IF NOT EXISTS public.webinar_reminder_deliveries (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  webinar_slug        text NOT NULL DEFAULT 'contractors-2026-12-22',
  campaign_day        text NOT NULL,
  audience            text NOT NULL CHECK (audience IN ('registered', 'unregistered')),
  email               text NOT NULL,
  lang                text NOT NULL DEFAULT 'en' CHECK (lang IN ('en', 'fr')),
  provider_message_id text,
  sent_at             timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS webinar_reminder_deliveries_uidx
  ON public.webinar_reminder_deliveries (webinar_slug, campaign_day, audience, lower(btrim(email)));

CREATE INDEX IF NOT EXISTS webinar_reminder_deliveries_day_idx
  ON public.webinar_reminder_deliveries (webinar_slug, campaign_day, audience);

ALTER TABLE public.webinar_reminder_deliveries ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS webinar_rem_admin_select ON public.webinar_reminder_deliveries;
CREATE POLICY webinar_rem_admin_select
  ON public.webinar_reminder_deliveries
  FOR SELECT
  TO authenticated
  USING (public.is_admin() OR public.is_staff());

NOTIFY pgrst, 'reload schema';
COMMIT;
