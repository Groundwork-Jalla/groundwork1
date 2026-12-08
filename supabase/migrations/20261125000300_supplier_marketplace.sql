-- Groundwork Supplies: Supplier Portal, KYB Verification, Non-Custodial Direct Pay,
-- Product Catalogue & Stock, Multi-Staff RBAC, and Audited 3-Way Order Chat.
-- Ships simultaneously for Web and Capacitor iOS/Android apps.
BEGIN;

-- =========================================================
-- 1. Extend Account Roles to support `supplier`
-- =========================================================
DO $$
DECLARE
  v_constraint text;
BEGIN
  SELECT conname INTO v_constraint
  FROM pg_constraint
  WHERE conrelid = 'public.user_roles'::regclass
    AND contype = 'c'
    AND pg_get_constraintdef(oid) ILIKE '%role%';
  IF v_constraint IS NOT NULL THEN
    EXECUTE format('ALTER TABLE public.user_roles DROP CONSTRAINT %I', v_constraint);
  END IF;
  ALTER TABLE public.user_roles
    ADD CONSTRAINT user_roles_role_check
    CHECK (role IN ('homeowner', 'contractor', 'supplier', 'admin', 'verifier', 'ops', 'finance', 'growth'));
END $$;

DO $$
DECLARE
  v_constraint text;
BEGIN
  IF to_regclass('public.account_role_notifications') IS NOT NULL THEN
    SELECT conname INTO v_constraint
    FROM pg_constraint
    WHERE conrelid = 'public.account_role_notifications'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) ILIKE '%to_role%';
    IF v_constraint IS NOT NULL THEN
      EXECUTE format('ALTER TABLE public.account_role_notifications DROP CONSTRAINT %I', v_constraint);
    END IF;
    ALTER TABLE public.account_role_notifications
      ADD CONSTRAINT account_role_notifications_to_role_check
      CHECK (to_role IN ('client', 'contractor', 'supplier', 'verifier', 'admin'));
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.my_account_access()
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_roles text[];
  v_legacy boolean;
  v_is_supplier boolean;
  v_role text;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'not_signed_in'; END IF;
  SELECT coalesce(array_agg(role ORDER BY role), '{}') INTO v_roles
  FROM public.user_roles
  WHERE user_id = auth.uid();

  v_legacy := cardinality(v_roles) = 0
    AND EXISTS (
      SELECT 1 FROM public.contractor_invites
      WHERE contractor_user_id = auth.uid() AND status = 'accepted'
    );

  v_is_supplier := 'supplier' = ANY(v_roles);

  v_role := CASE
    WHEN 'admin' = ANY(v_roles) THEN 'admin'
    WHEN 'verifier' = ANY(v_roles) THEN 'verifier'
    WHEN v_is_supplier THEN 'supplier'
    WHEN 'contractor' = ANY(v_roles) OR v_legacy THEN 'contractor'
    ELSE 'client'
  END;

  RETURN jsonb_build_object(
    'user_id', auth.uid(),
    'role', v_role,
    'roles', array_to_string(v_roles, ','),
    'is_admin', 'admin' = ANY(v_roles),
    'is_verifier', 'verifier' = ANY(v_roles),
    'is_supplier', v_is_supplier,
    'is_contractor', 'contractor' = ANY(v_roles) OR v_legacy
  );
END $$;

REVOKE ALL ON FUNCTION public.my_account_access() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_account_access() TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_set_user_role(
  p_user uuid,
  p_role text,
  p_expected_roles text
)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_before text;
  v_expected text;
  v_target text;
  v_actor uuid := auth.uid();
  v_changed boolean;
  v_projects jsonb := jsonb_build_object('corrected_projects', '[]'::jsonb, 'review_projects', '[]'::jsonb);
  v_notification uuid;
BEGIN
  IF v_actor IS NULL OR NOT public.is_admin() THEN RAISE EXCEPTION 'not_admin'; END IF;
  IF p_role IS NULL OR p_role NOT IN ('client', 'contractor', 'supplier', 'verifier', 'admin') OR p_expected_roles IS NULL THEN
    RAISE EXCEPTION 'invalid_account_role';
  END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('groundwork.admin_user_roles', 0));
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'not_admin'; END IF;
  PERFORM 1 FROM auth.users WHERE id = p_user FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'account_not_found'; END IF;
  SELECT coalesce(string_agg(role, ',' ORDER BY role), '') INTO v_before FROM public.user_roles WHERE user_id = p_user;
  SELECT coalesce(string_agg(value, ',' ORDER BY value), '') INTO v_expected
    FROM (SELECT DISTINCT btrim(value) AS value FROM unnest(string_to_array(p_expected_roles, ',')) value WHERE btrim(value) <> '') normal;
  IF v_before <> v_expected THEN RAISE EXCEPTION 'stale_account_role'; END IF;
  v_target := CASE WHEN p_role = 'client' THEN 'homeowner' ELSE p_role END;
  v_changed := v_before <> v_target;
  IF v_changed THEN
    IF EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = p_user AND role = 'admin')
       AND p_role <> 'admin'
       AND (SELECT count(*) FROM public.user_roles WHERE role = 'admin') <= 1 THEN
      RAISE EXCEPTION 'last_admin';
    END IF;
    INSERT INTO public.user_roles (user_id, role) VALUES (p_user, v_target) ON CONFLICT (user_id, role) DO NOTHING;
  END IF;
  IF p_role = 'contractor' THEN
    v_projects := public.correct_contractor_owned_projects(p_user);
  END IF;
  IF v_changed THEN
    DELETE FROM public.user_roles WHERE user_id = p_user AND role <> v_target;
    UPDATE auth.users
    SET raw_user_meta_data = (coalesce(raw_user_meta_data, '{}'::jsonb) - 'signup_intent')
      || jsonb_build_object('role', p_role, 'onboarding_complete', true)
    WHERE id = p_user;
    PERFORM public.log_activity(
      NULL,
      'account.role_changed',
      'profile',
      p_user,
      p_user,
      jsonb_build_object('from_roles', v_before, 'to_role', p_role)
    );
  END IF;
  IF v_changed OR jsonb_array_length(v_projects -> 'corrected_projects') > 0 THEN
    INSERT INTO public.account_role_notifications (user_id, actor_id, from_roles, to_role)
      VALUES (p_user, v_actor, v_before, p_role) RETURNING id INTO v_notification;
    INSERT INTO public.notifications (user_id, type, title, body, data, event_key)
      VALUES (
        p_user,
        'account_role_changed',
        'Your Groundwork account has been updated',
        CASE
          WHEN p_role = 'contractor' THEN 'Open your contractor account to complete setup and access your projects.'
          WHEN p_role = 'supplier' THEN 'Open your Groundwork Supplier Portal to complete KYB verification and manage your catalogue.'
          ELSE 'Open your account to continue with your updated role.'
        END,
        jsonb_build_object('account_role', p_role, 'account_role_notification_id', v_notification),
        'account-role:' || v_notification
      );
  END IF;
  RETURN v_projects || jsonb_build_object(
    'user_id', p_user,
    'role', p_role,
    'roles', v_target,
    'changed', v_changed,
    'notification_id', v_notification
  );
END $$;

REVOKE ALL ON FUNCTION public.admin_set_user_role(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_set_user_role(uuid, text, text) TO authenticated;

-- =========================================================
-- 2. Suppliers & Multi-Staff RBAC
-- =========================================================
CREATE TABLE IF NOT EXISTS public.suppliers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  legal_name text NOT NULL,
  trade_name text,
  slug text UNIQUE,
  logo_url text,
  description text,
  primary_category text NOT NULL DEFAULT 'cement'
    CHECK (primary_category IN ('cement', 'steel', 'aggregates', 'roofing', 'finishing', 'plumbing_electrical', 'general')),
  city text NOT NULL DEFAULT 'Douala',
  depot_address text,
  depot_gps_lat double precision,
  depot_gps_lng double precision,
  delivery_zones text[] NOT NULL DEFAULT ARRAY['Douala']::text[],
  delivery_fee_xaf integer NOT NULL DEFAULT 0 CHECK (delivery_fee_xaf >= 0),
  free_delivery_threshold_xaf integer CHECK (free_delivery_threshold_xaf IS NULL OR free_delivery_threshold_xaf >= 0),
  fleet_summary text,
  lead_time_label text NOT NULL DEFAULT 'Same-day / 24h',
  operating_hours text,
  preferred_language text NOT NULL DEFAULT 'en' CHECK (preferred_language IN ('en', 'fr')),
  contact_phone text,
  contact_email text,

  -- KYB verification fields
  kyb_status text NOT NULL DEFAULT 'draft'
    CHECK (kyb_status IN ('draft', 'pending_review', 'approved', 'rejected', 'suspended')),
  rccm_number text,
  rccm_doc_url text,
  niu_number text,
  niu_doc_url text,
  director_id_url text,
  yard_photo_urls jsonb NOT NULL DEFAULT '[]'::jsonb,
  kyb_submitted_at timestamptz,
  kyb_notes text,
  approved_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  approved_at timestamptz,

  -- Verified direct-pay accounts (non-custodial)
  bank_name text,
  bank_account_holder text,
  bank_rib_iban text,
  bank_swift text,
  momo_provider text CHECK (momo_provider IS NULL OR momo_provider IN ('mtn_momo', 'orange_money', 'both')),
  momo_merchant_code text,
  momo_phone text,
  bank_verified boolean NOT NULL DEFAULT false,

  rating_avg numeric(2,1) NOT NULL DEFAULT 5.0,
  rating_count integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS suppliers_kyb_status_idx ON public.suppliers(kyb_status);
CREATE INDEX IF NOT EXISTS suppliers_owner_idx ON public.suppliers(owner_user_id);

CREATE TABLE IF NOT EXISTS public.supplier_team_members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  supplier_id uuid NOT NULL REFERENCES public.suppliers(id) ON DELETE CASCADE,
  user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  full_name text NOT NULL,
  email text NOT NULL,
  phone text,
  role text NOT NULL DEFAULT 'sales' CHECK (role IN ('owner', 'finance', 'sales', 'dispatch')),
  preferred_language text NOT NULL DEFAULT 'en' CHECK (preferred_language IN ('en', 'fr')),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'invited', 'disabled')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (supplier_id, email)
);

CREATE INDEX IF NOT EXISTS supplier_team_members_user_idx ON public.supplier_team_members(user_id);

-- =========================================================
-- 3. Supplier Product Catalogue & Stock
-- =========================================================
CREATE TABLE IF NOT EXISTS public.supplier_products (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  supplier_id uuid NOT NULL REFERENCES public.suppliers(id) ON DELETE CASCADE,
  sku text NOT NULL,
  name text NOT NULL,
  category text NOT NULL DEFAULT 'cement'
    CHECK (category IN ('cement', 'steel', 'aggregates', 'roofing', 'finishing', 'plumbing_electrical', 'general')),
  specification text,
  unit text NOT NULL DEFAULT 'bag',
  price_xaf integer NOT NULL CHECK (price_xaf > 0),
  vat_included boolean NOT NULL DEFAULT true,
  moq integer NOT NULL DEFAULT 1 CHECK (moq >= 1),
  bulk_tier_note text,
  stock_quantity integer NOT NULL DEFAULT 0 CHECK (stock_quantity >= 0),
  stock_status text NOT NULL DEFAULT 'in_stock'
    CHECK (stock_status IN ('in_stock', 'low_stock', 'out_of_stock', 'made_to_order')),
  lead_time text NOT NULL DEFAULT 'Same-day',
  photo_url text,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS supplier_products_supplier_idx ON public.supplier_products(supplier_id);
CREATE INDEX IF NOT EXISTS supplier_products_cat_idx ON public.supplier_products(category) WHERE is_active;

-- =========================================================
-- 4. Non-Custodial Direct-Pay Orders, Items & 3-Way Chat
-- =========================================================
CREATE TABLE IF NOT EXISTS public.supplier_orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_number text NOT NULL UNIQUE DEFAULT ('SUP-' || to_char(now(), 'YYMM') || '-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 5))),
  supplier_id uuid NOT NULL REFERENCES public.suppliers(id) ON DELETE RESTRICT,
  project_id uuid REFERENCES public.projects(id) ON DELETE SET NULL,
  stage_id uuid REFERENCES public.project_stages(id) ON DELETE SET NULL,
  requested_by_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  requested_by_role text NOT NULL DEFAULT 'homeowner' CHECK (requested_by_role IN ('homeowner', 'contractor', 'admin')),
  homeowner_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,

  status text NOT NULL DEFAULT 'awaiting_payment'
    CHECK (status IN (
      'requested',
      'quote_sent',
      'awaiting_payment',
      'receipt_uploaded',
      'payment_confirmed',
      'dispatched',
      'delivered',
      'discrepancy',
      'cancelled'
    )),

  subtotal_xaf integer NOT NULL DEFAULT 0 CHECK (subtotal_xaf >= 0),
  delivery_fee_xaf integer NOT NULL DEFAULT 0 CHECK (delivery_fee_xaf >= 0),
  verifier_addon_xaf integer NOT NULL DEFAULT 0 CHECK (verifier_addon_xaf >= 0),
  total_xaf integer NOT NULL DEFAULT 0 CHECK (total_xaf >= 0),

  delivery_address text,
  delivery_notes text,
  requested_delivery_date date,

  -- Direct payment receipt tracking (0% buyer markup, non-custodial)
  payment_method text CHECK (payment_method IS NULL OR payment_method IN ('bank_transfer', 'mtn_momo', 'orange_money', 'cash_on_depot')),
  receipt_url text,
  receipt_reference text,
  receipt_uploaded_at timestamptz,
  payment_confirmed_at timestamptz,
  payment_confirmed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,

  -- Dispatch & Truck-Gate Site Sign-Off
  truck_plate text,
  driver_name text,
  driver_phone text,
  eta_note text,
  dispatched_at timestamptz,
  delivered_at timestamptz,
  delivered_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  waybill_url text,
  offload_photo_urls jsonb NOT NULL DEFAULT '[]'::jsonb,
  discrepancy_note text,
  discrepancy_photo_urls jsonb NOT NULL DEFAULT '[]'::jsonb,

  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS supplier_orders_supplier_idx ON public.supplier_orders(supplier_id, created_at DESC);
CREATE INDEX IF NOT EXISTS supplier_orders_project_idx ON public.supplier_orders(project_id);
CREATE INDEX IF NOT EXISTS supplier_orders_requester_idx ON public.supplier_orders(requested_by_user_id);
CREATE INDEX IF NOT EXISTS supplier_orders_homeowner_idx ON public.supplier_orders(homeowner_user_id);

CREATE TABLE IF NOT EXISTS public.supplier_order_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES public.supplier_orders(id) ON DELETE CASCADE,
  product_id uuid REFERENCES public.supplier_products(id) ON DELETE SET NULL,
  sku text,
  product_name text NOT NULL,
  unit text NOT NULL DEFAULT 'unit',
  quantity integer NOT NULL CHECK (quantity > 0),
  unit_price_xaf integer NOT NULL CHECK (unit_price_xaf >= 0),
  line_total_xaf integer NOT NULL CHECK (line_total_xaf >= 0),
  received_quantity integer CHECK (received_quantity IS NULL OR received_quantity >= 0),
  damaged_quantity integer NOT NULL DEFAULT 0 CHECK (damaged_quantity >= 0),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS supplier_order_items_order_idx ON public.supplier_order_items(order_id);

CREATE TABLE IF NOT EXISTS public.supplier_order_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES public.supplier_orders(id) ON DELETE CASCADE,
  sender_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  sender_role text NOT NULL CHECK (sender_role IN ('homeowner', 'contractor', 'supplier', 'admin')),
  sender_name text NOT NULL,
  body text NOT NULL,
  quote_payload jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS supplier_order_messages_order_idx ON public.supplier_order_messages(order_id, created_at ASC);

-- =========================================================
-- 5. Membership & Authorization Helpers
-- =========================================================
CREATE OR REPLACE FUNCTION public.is_supplier_member(p_supplier_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.suppliers s
    WHERE s.id = p_supplier_id AND s.owner_user_id = auth.uid()
  ) OR EXISTS (
    SELECT 1 FROM public.supplier_team_members m
    WHERE m.supplier_id = p_supplier_id
      AND m.status = 'active'
      AND (
        m.user_id = auth.uid()
        OR lower(m.email) = lower(coalesce((SELECT email FROM auth.users WHERE id = auth.uid()), ''))
      )
  );
$$;

CREATE OR REPLACE FUNCTION public.is_supplier_finance_or_owner(p_supplier_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.suppliers s
    WHERE s.id = p_supplier_id AND s.owner_user_id = auth.uid()
  ) OR EXISTS (
    SELECT 1 FROM public.supplier_team_members m
    WHERE m.supplier_id = p_supplier_id
      AND m.status = 'active'
      AND m.role IN ('owner', 'finance')
      AND (
        m.user_id = auth.uid()
        OR lower(m.email) = lower(coalesce((SELECT email FROM auth.users WHERE id = auth.uid()), ''))
      )
  );
$$;

CREATE OR REPLACE FUNCTION public.can_access_supplier_order(p_order_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT public.is_staff() OR EXISTS (
    SELECT 1 FROM public.supplier_orders o
    WHERE o.id = p_order_id
      AND (
        o.requested_by_user_id = auth.uid()
        OR o.homeowner_user_id = auth.uid()
        OR public.is_supplier_member(o.supplier_id)
        OR (
          o.project_id IS NOT NULL
          AND EXISTS (
            SELECT 1 FROM public.projects p
            WHERE p.id = o.project_id AND p.user_id = auth.uid()
          )
        )
        OR (
          o.project_id IS NOT NULL
          AND EXISTS (
            SELECT 1 FROM public.contractor_invites ci
            WHERE ci.project_id = o.project_id
              AND ci.contractor_user_id = auth.uid()
              AND ci.status = 'accepted'
          )
        )
      )
  );
$$;

GRANT EXECUTE ON FUNCTION public.is_supplier_member(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_supplier_finance_or_owner(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.can_access_supplier_order(uuid) TO authenticated;

-- =========================================================
-- 6. Row-Level Security Policies
-- =========================================================
ALTER TABLE public.suppliers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.supplier_team_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.supplier_products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.supplier_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.supplier_order_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.supplier_order_messages ENABLE ROW LEVEL SECURITY;

-- suppliers (public e-commerce storefront for approved suppliers; full access for members & staff)
DROP POLICY IF EXISTS suppliers_read ON public.suppliers;
CREATE POLICY suppliers_read ON public.suppliers FOR SELECT TO anon, authenticated
USING (kyb_status = 'approved' OR (auth.uid() IS NOT NULL AND (public.is_supplier_member(id) OR public.is_staff())));

DROP POLICY IF EXISTS suppliers_insert ON public.suppliers;
CREATE POLICY suppliers_insert ON public.suppliers FOR INSERT TO authenticated
WITH CHECK (owner_user_id = auth.uid() OR public.is_staff());

DROP POLICY IF EXISTS suppliers_update ON public.suppliers;
CREATE POLICY suppliers_update ON public.suppliers FOR UPDATE TO authenticated
USING (public.is_supplier_finance_or_owner(id) OR public.is_staff())
WITH CHECK (public.is_supplier_finance_or_owner(id) OR public.is_staff());

-- supplier_team_members
DROP POLICY IF EXISTS supplier_team_read ON public.supplier_team_members;
CREATE POLICY supplier_team_read ON public.supplier_team_members FOR SELECT TO authenticated
USING (public.is_supplier_member(supplier_id) OR public.is_staff());

DROP POLICY IF EXISTS supplier_team_write ON public.supplier_team_members;
CREATE POLICY supplier_team_write ON public.supplier_team_members FOR ALL TO authenticated
USING (public.is_supplier_finance_or_owner(supplier_id) OR public.is_staff())
WITH CHECK (public.is_supplier_finance_or_owner(supplier_id) OR public.is_staff());

-- supplier_products (publicly browsable for approved suppliers)
DROP POLICY IF EXISTS supplier_products_read ON public.supplier_products;
CREATE POLICY supplier_products_read ON public.supplier_products FOR SELECT TO anon, authenticated
USING (
  (is_active AND EXISTS (SELECT 1 FROM public.suppliers s WHERE s.id = supplier_id AND s.kyb_status = 'approved'))
  OR (auth.uid() IS NOT NULL AND (public.is_supplier_member(supplier_id) OR public.is_staff()))
);

DROP POLICY IF EXISTS supplier_products_write ON public.supplier_products;
CREATE POLICY supplier_products_write ON public.supplier_products FOR ALL TO authenticated
USING (public.is_supplier_member(supplier_id) OR public.is_staff())
WITH CHECK (public.is_supplier_member(supplier_id) OR public.is_staff());

-- supplier_orders
DROP POLICY IF EXISTS supplier_orders_read ON public.supplier_orders;
CREATE POLICY supplier_orders_read ON public.supplier_orders FOR SELECT TO authenticated
USING (public.can_access_supplier_order(id));

DROP POLICY IF EXISTS supplier_orders_insert ON public.supplier_orders;
CREATE POLICY supplier_orders_insert ON public.supplier_orders FOR INSERT TO authenticated
WITH CHECK (requested_by_user_id = auth.uid() OR public.is_staff());

DROP POLICY IF EXISTS supplier_orders_update ON public.supplier_orders;
CREATE POLICY supplier_orders_update ON public.supplier_orders FOR UPDATE TO authenticated
USING (public.can_access_supplier_order(id))
WITH CHECK (public.can_access_supplier_order(id));

-- supplier_order_items
DROP POLICY IF EXISTS supplier_order_items_read ON public.supplier_order_items;
CREATE POLICY supplier_order_items_read ON public.supplier_order_items FOR SELECT TO authenticated
USING (public.can_access_supplier_order(order_id));

DROP POLICY IF EXISTS supplier_order_items_write ON public.supplier_order_items;
CREATE POLICY supplier_order_items_write ON public.supplier_order_items FOR ALL TO authenticated
USING (public.can_access_supplier_order(order_id))
WITH CHECK (public.can_access_supplier_order(order_id));

-- supplier_order_messages
DROP POLICY IF EXISTS supplier_order_messages_read ON public.supplier_order_messages;
CREATE POLICY supplier_order_messages_read ON public.supplier_order_messages FOR SELECT TO authenticated
USING (public.can_access_supplier_order(order_id));

DROP POLICY IF EXISTS supplier_order_messages_insert ON public.supplier_order_messages;
CREATE POLICY supplier_order_messages_insert ON public.supplier_order_messages FOR INSERT TO authenticated
WITH CHECK (sender_user_id = auth.uid() AND public.can_access_supplier_order(order_id));

-- =========================================================
-- 7. Workflow & Governance RPCs
-- =========================================================

-- Self-service registration for a newly signed-up supplier
CREATE OR REPLACE FUNCTION public.register_supplier_account(
  p_legal_name text DEFAULT NULL,
  p_city text DEFAULT 'Douala'
)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_email text;
  v_name text;
  v_supplier_id uuid;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'not_signed_in'; END IF;
  SELECT email INTO v_email FROM auth.users WHERE id = v_uid;
  SELECT coalesce(nullif(btrim(full_name), ''), split_part(coalesce(v_email, ''), '@', 1), 'Supplier')
    INTO v_name FROM public.profiles WHERE id = v_uid;

  INSERT INTO public.user_roles (user_id, role)
  VALUES (v_uid, 'supplier')
  ON CONFLICT (user_id, role) DO NOTHING;

  SELECT id INTO v_supplier_id
  FROM public.suppliers
  WHERE owner_user_id = v_uid
  ORDER BY created_at ASC
  LIMIT 1;

  IF v_supplier_id IS NULL THEN
    INSERT INTO public.suppliers (
      owner_user_id,
      legal_name,
      city,
      contact_email,
      kyb_status
    ) VALUES (
      v_uid,
      coalesce(nullif(btrim(p_legal_name), ''), v_name || ' Materials'),
      coalesce(nullif(btrim(p_city), ''), 'Douala'),
      v_email,
      'draft'
    )
    RETURNING id INTO v_supplier_id;

    INSERT INTO public.supplier_team_members (
      supplier_id, user_id, full_name, email, role, status
    ) VALUES (
      v_supplier_id, v_uid, coalesce(v_name, 'Owner'), coalesce(v_email, v_uid::text || '@supplier.local'), 'owner', 'active'
    ) ON CONFLICT (supplier_id, email) DO NOTHING;
  END IF;

  RETURN v_supplier_id;
END $$;

REVOKE ALL ON FUNCTION public.register_supplier_account(text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.register_supplier_account(text, text) TO authenticated;

-- Admin KYB Review (Approve / Reject / Suspend)
CREATE OR REPLACE FUNCTION public.admin_review_supplier_kyb(
  p_supplier_id uuid,
  p_decision text,
  p_notes text DEFAULT NULL
)
RETURNS public.suppliers
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_row public.suppliers%ROWTYPE;
BEGIN
  IF NOT public.is_staff() THEN RAISE EXCEPTION 'not_staff'; END IF;
  IF p_decision NOT IN ('approved', 'rejected', 'suspended', 'pending_review') THEN
    RAISE EXCEPTION 'invalid_kyb_decision';
  END IF;

  UPDATE public.suppliers
  SET
    kyb_status = p_decision,
    kyb_notes = coalesce(p_notes, kyb_notes),
    bank_verified = CASE WHEN p_decision = 'approved' THEN true ELSE bank_verified END,
    approved_by = CASE WHEN p_decision = 'approved' THEN auth.uid() ELSE approved_by END,
    approved_at = CASE WHEN p_decision = 'approved' THEN now() ELSE approved_at END,
    updated_at = now()
  WHERE id = p_supplier_id
  RETURNING * INTO v_row;

  IF NOT FOUND THEN RAISE EXCEPTION 'supplier_not_found'; END IF;

  IF v_row.owner_user_id IS NOT NULL THEN
    INSERT INTO public.notifications (user_id, type, title, body, data)
    VALUES (
      v_row.owner_user_id,
      'supplier_kyb_reviewed',
      CASE WHEN p_decision = 'approved' THEN 'Your supplier storefront is live!' ELSE 'Supplier KYB review update' END,
      CASE
        WHEN p_decision = 'approved' THEN v_row.legal_name || ' passed KYB verification and is now live on Groundwork Supplies.'
        ELSE coalesce(p_notes, 'Please review your KYB onboarding details and resubmit.')
      END,
      jsonb_build_object('supplier_id', v_row.id, 'kyb_status', p_decision)
    );
  END IF;

  INSERT INTO public.project_audit_log (actor_id, person_id, action, entity_type, details)
  VALUES (
    auth.uid(),
    v_row.owner_user_id,
    'supplier_kyb_' || p_decision,
    'supplier',
    jsonb_build_object('supplier_id', v_row.id, 'legal_name', v_row.legal_name, 'notes', p_notes)
  );

  RETURN v_row;
END $$;

REVOKE ALL ON FUNCTION public.admin_review_supplier_kyb(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_review_supplier_kyb(uuid, text, text) TO authenticated;

-- Supplier Finance confirms direct buyer payment arrived
CREATE OR REPLACE FUNCTION public.supplier_confirm_order_payment(p_order_id uuid)
RETURNS public.supplier_orders
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_order public.supplier_orders%ROWTYPE;
BEGIN
  SELECT * INTO v_order FROM public.supplier_orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'order_not_found'; END IF;
  IF NOT (public.is_supplier_finance_or_owner(v_order.supplier_id) OR public.is_staff()) THEN
    RAISE EXCEPTION 'not_supplier_finance';
  END IF;

  UPDATE public.supplier_orders
  SET
    status = 'payment_confirmed',
    payment_confirmed_at = now(),
    payment_confirmed_by = auth.uid(),
    updated_at = now()
  WHERE id = p_order_id
  RETURNING * INTO v_order;

  RETURN v_order;
END $$;

REVOKE ALL ON FUNCTION public.supplier_confirm_order_payment(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.supplier_confirm_order_payment(uuid) TO authenticated;

-- Supplier Dispatch sends truck with plate & ETA
CREATE OR REPLACE FUNCTION public.supplier_dispatch_order(
  p_order_id uuid,
  p_truck_plate text,
  p_driver_name text,
  p_driver_phone text DEFAULT NULL,
  p_eta_note text DEFAULT NULL
)
RETURNS public.supplier_orders
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_order public.supplier_orders%ROWTYPE;
BEGIN
  SELECT * INTO v_order FROM public.supplier_orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'order_not_found'; END IF;
  IF NOT (public.is_supplier_member(v_order.supplier_id) OR public.is_staff()) THEN
    RAISE EXCEPTION 'not_supplier_member';
  END IF;

  UPDATE public.supplier_orders
  SET
    status = 'dispatched',
    truck_plate = nullif(btrim(p_truck_plate), ''),
    driver_name = nullif(btrim(p_driver_name), ''),
    driver_phone = nullif(btrim(p_driver_phone), ''),
    eta_note = nullif(btrim(p_eta_note), ''),
    dispatched_at = now(),
    updated_at = now()
  WHERE id = p_order_id
  RETURNING * INTO v_order;

  RETURN v_order;
END $$;

REVOKE ALL ON FUNCTION public.supplier_dispatch_order(uuid, text, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.supplier_dispatch_order(uuid, text, text, text, text) TO authenticated;

-- Site Delivery Sign-Off (Full Delivery OR Short/Damaged Discrepancy)
CREATE OR REPLACE FUNCTION public.supplier_submit_delivery_proof(
  p_order_id uuid,
  p_waybill_url text DEFAULT NULL,
  p_offload_photos jsonb DEFAULT '[]'::jsonb,
  p_discrepancy boolean DEFAULT false,
  p_discrepancy_note text DEFAULT NULL,
  p_discrepancy_photos jsonb DEFAULT '[]'::jsonb
)
RETURNS public.supplier_orders
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_order public.supplier_orders%ROWTYPE;
BEGIN
  SELECT * INTO v_order FROM public.supplier_orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'order_not_found'; END IF;
  IF NOT public.can_access_supplier_order(p_order_id) THEN
    RAISE EXCEPTION 'forbidden';
  END IF;

  UPDATE public.supplier_orders
  SET
    status = CASE WHEN p_discrepancy THEN 'discrepancy' ELSE 'delivered' END,
    waybill_url = coalesce(p_waybill_url, waybill_url),
    offload_photo_urls = CASE
      WHEN jsonb_typeof(p_offload_photos) = 'array' AND jsonb_array_length(p_offload_photos) > 0
      THEN p_offload_photos ELSE offload_photo_urls END,
    discrepancy_note = CASE WHEN p_discrepancy THEN p_discrepancy_note ELSE NULL END,
    discrepancy_photo_urls = CASE
      WHEN p_discrepancy AND jsonb_typeof(p_discrepancy_photos) = 'array'
      THEN p_discrepancy_photos ELSE discrepancy_photo_urls END,
    delivered_at = now(),
    delivered_by = auth.uid(),
    updated_at = now()
  WHERE id = p_order_id
  RETURNING * INTO v_order;

  RETURN v_order;
END $$;

REVOKE ALL ON FUNCTION public.supplier_submit_delivery_proof(uuid, text, jsonb, boolean, text, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.supplier_submit_delivery_proof(uuid, text, jsonb, boolean, text, jsonb) TO authenticated;

-- =========================================================
-- 8. Storage Bucket for Supplier KYB, Product & Delivery Assets
-- =========================================================
INSERT INTO storage.buckets (id, name, public)
VALUES ('supplier-assets', 'supplier-assets', true)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS supplier_assets_read ON storage.objects;
CREATE POLICY supplier_assets_read ON storage.objects FOR SELECT
USING (bucket_id = 'supplier-assets');

DROP POLICY IF EXISTS supplier_assets_upload ON storage.objects;
CREATE POLICY supplier_assets_upload ON storage.objects FOR INSERT TO authenticated
WITH CHECK (bucket_id = 'supplier-assets');

DROP POLICY IF EXISTS supplier_assets_update ON storage.objects;
CREATE POLICY supplier_assets_update ON storage.objects FOR UPDATE TO authenticated
USING (bucket_id = 'supplier-assets' AND owner = auth.uid());

NOTIFY pgrst, 'reload schema';
COMMIT;
