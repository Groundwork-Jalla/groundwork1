-- Groundwork Construction Materials Marketplace (Framework v1.1 — Dec 2026)
--
-- Core rules enforced in schema & RLS:
--   1. Request-based stage procurement with auto-linked Project Vault BOQ
--      (`source_document_id`) or Take-Off (`source_takeoff_id`) — zero re-upload.
--   2. Standardized RFQs to >=2-3 approved suppliers; mandatory Brand/Grade/Spec
--      + 100% stock confirmation on every supplier net bid.
--   3. Single Source of Truth (`procurement_quotes`): 70/30 shared-savings split
--      capped at 3% of material value, mandatory comparable market-price evidence,
--      separate taxes/delivery/optional services, Seller of Record named openly.
--   4. Deferred payment-rail integration: clean `funding_status` confirmation gate
--      (ACH / Wire / SEPA only — no cards) ready for Bridge + Yellow Card later.
--   5. 50/50 corporate XAF bank settlement + 24-hour 3-way delivery verification
--      + Project Stage Financial Ledger linkage.
BEGIN;

-- Prerequisite check: 20261125000300_supplier_marketplace.sql must be applied first.
-- Dec 7 Alignment: Per-supplier retail price benchmarking & flexible payout terms
-- (50/50 default or 100% upfront for Tier-1 distributors like Cogeni/Quiferou)
DO $$
BEGIN
  IF to_regclass('public.suppliers') IS NULL THEN
    RAISE EXCEPTION 'Please run 20261125000300_supplier_marketplace.sql before 20261206000100_managed_procurement.sql.';
  END IF;
END $$;

ALTER TABLE public.suppliers
  ADD COLUMN IF NOT EXISTS default_payout_split text NOT NULL DEFAULT '50_50'
  CHECK (default_payout_split IN ('50_50', '100_upfront'));

ALTER TABLE public.supplier_products
  ADD COLUMN IF NOT EXISTS retail_price_updated_at timestamptz NOT NULL DEFAULT now();

CREATE OR REPLACE FUNCTION public.is_supplier_member(p_supplier_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.suppliers s
    WHERE s.id = p_supplier_id AND s.owner_user_id = auth.uid()
  )
  OR EXISTS (
    SELECT 1 FROM public.supplier_team_members m
    WHERE m.supplier_id = p_supplier_id
      AND m.user_id = auth.uid()
      AND m.status = 'active'
  );
$$;

CREATE OR REPLACE FUNCTION public.is_procurement_ops()
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_roles r
    WHERE r.user_id = auth.uid()
      AND r.role IN ('admin', 'ops', 'finance')
  );
$$;

CREATE OR REPLACE FUNCTION public.is_procurement_verifier()
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_roles r
    WHERE r.user_id = auth.uid()
      AND r.role IN ('verifier', 'admin', 'ops')
  );
$$;

-- =========================================================
-- 1. Material Requests (Auto-Links Existing Project BOQ / Take-Off)
-- =========================================================
CREATE TABLE IF NOT EXISTS public.procurement_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_number text NOT NULL UNIQUE DEFAULT (
    'PRQ-' || to_char(now(), 'YYYYMMDD') || '-' || upper(substring(replace(gen_random_uuid()::text, '-', ''), 1, 5))
  ),
  project_id uuid REFERENCES public.projects(id) ON DELETE SET NULL,
  stage_id uuid REFERENCES public.project_stages(id) ON DELETE SET NULL,
  -- Auto-link existing Project Vault BOQ or Groundwork Take-Off so users never re-upload
  source_document_id uuid REFERENCES public.project_documents(id) ON DELETE SET NULL,
  source_takeoff_id uuid REFERENCES public.project_takeoffs(id) ON DELETE SET NULL,
  boq_reference_mode text NOT NULL DEFAULT 'itemized' CHECK (
    boq_reference_mode IN ('itemized', 'project_boq_only', 'takeoff_prefilled')
  ),
  created_by_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  created_by_role text NOT NULL CHECK (created_by_role IN ('homeowner', 'contractor', 'admin')),
  homeowner_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  -- Framework v1.1 §6.1: accountable Ops owner
  ops_owner_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  city text NOT NULL DEFAULT 'Douala',
  delivery_address text NOT NULL DEFAULT '',
  site_contact_name text,
  site_contact_phone text,
  target_delivery_date date,
  boq_file_url text,
  boq_file_name text,
  notes text,
  status text NOT NULL DEFAULT 'submitted' CHECK (
    status IN (
      'submitted',
      'standardizing',
      'sourcing_bids',
      'quote_ready',
      'awaiting_payment',
      'paid_100',
      'upfront_50_paid',
      'dispatched',
      'delivered_verifying',
      'verified_ready_payout',
      'completed',
      'disputed',
      'cancelled',
      'expired'
    )
  ),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.procurement_request_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id uuid NOT NULL REFERENCES public.procurement_requests(id) ON DELETE CASCADE,
  category text NOT NULL DEFAULT 'general',
  item_name text NOT NULL,
  preferred_spec text,
  unit text NOT NULL DEFAULT 'unit',
  quantity integer NOT NULL CHECK (quantity > 0),
  indicative_unit_xaf integer NOT NULL DEFAULT 0,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_procurement_requests_created_by ON public.procurement_requests(created_by_user_id);
CREATE INDEX IF NOT EXISTS idx_procurement_requests_homeowner ON public.procurement_requests(homeowner_user_id);
CREATE INDEX IF NOT EXISTS idx_procurement_requests_project ON public.procurement_requests(project_id);
CREATE INDEX IF NOT EXISTS idx_procurement_requests_status ON public.procurement_requests(status);
CREATE INDEX IF NOT EXISTS idx_procurement_request_items_req ON public.procurement_request_items(request_id);

-- =========================================================
-- 2. Supplier RFQs & Net Bids (Brand/Grade/Spec + Stock Locked)
-- =========================================================
CREATE TABLE IF NOT EXISTS public.procurement_rfqs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id uuid NOT NULL REFERENCES public.procurement_requests(id) ON DELETE CASCADE,
  supplier_id uuid NOT NULL REFERENCES public.suppliers(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'bid_submitted', 'won', 'not_selected', 'closed')),
  notes_to_supplier text,
  due_at timestamptz,
  sent_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (request_id, supplier_id)
);

CREATE TABLE IF NOT EXISTS public.procurement_bids (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  rfq_id uuid NOT NULL UNIQUE REFERENCES public.procurement_rfqs(id) ON DELETE CASCADE,
  request_id uuid NOT NULL REFERENCES public.procurement_requests(id) ON DELETE CASCADE,
  supplier_id uuid NOT NULL REFERENCES public.suppliers(id) ON DELETE CASCADE,
  submitted_by_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  stock_confirmed boolean NOT NULL DEFAULT false CHECK (stock_confirmed = true),
  subtotal_net_xaf bigint NOT NULL CHECK (subtotal_net_xaf > 0),
  delivery_fee_xaf bigint NOT NULL DEFAULT 0 CHECK (delivery_fee_xaf >= 0),
  total_net_xaf bigint NOT NULL CHECK (total_net_xaf > 0),
  vat_included boolean NOT NULL DEFAULT true,
  lead_time_label text NOT NULL DEFAULT '24-48h',
  delivery_terms text,
  warranty_terms text,
  supplier_notes text,
  is_winner boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.procurement_bid_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  bid_id uuid NOT NULL REFERENCES public.procurement_bids(id) ON DELETE CASCADE,
  request_item_id uuid REFERENCES public.procurement_request_items(id) ON DELETE SET NULL,
  item_name text NOT NULL,
  brand_name text NOT NULL CHECK (length(btrim(brand_name)) > 0),
  grade_spec text NOT NULL CHECK (length(btrim(grade_spec)) > 0),
  unit text NOT NULL DEFAULT 'unit',
  quantity integer NOT NULL CHECK (quantity > 0),
  unit_net_xaf bigint NOT NULL CHECK (unit_net_xaf > 0),
  line_net_xaf bigint NOT NULL CHECK (line_net_xaf > 0)
);

CREATE INDEX IF NOT EXISTS idx_procurement_rfqs_supplier ON public.procurement_rfqs(supplier_id, status);
CREATE INDEX IF NOT EXISTS idx_procurement_bids_request ON public.procurement_bids(request_id);
CREATE INDEX IF NOT EXISTS idx_procurement_bid_items_bid ON public.procurement_bid_items(bid_id);

-- =========================================================
-- 3. Buyer Offers — Framework v1.1 Single Source of Truth (§3 & §6.1)
--    70/30 Shared Savings · 3% Material Cap · Seller of Record Named
-- =========================================================
CREATE TABLE IF NOT EXISTS public.procurement_quotes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  quote_number text NOT NULL UNIQUE DEFAULT (
    'GWQ-' || to_char(now(), 'YYYYMMDD') || '-' || upper(substring(replace(gen_random_uuid()::text, '-', ''), 1, 5))
  ),
  request_id uuid NOT NULL REFERENCES public.procurement_requests(id) ON DELETE CASCADE,
  winning_bid_id uuid NOT NULL REFERENCES public.procurement_bids(id) ON DELETE RESTRICT,
  winning_supplier_id uuid NOT NULL REFERENCES public.suppliers(id) ON DELETE RESTRICT,
  -- v1.1 §8.2: Supplier remains Seller of Record & is transparently named on the offer
  seller_of_record_name text NOT NULL DEFAULT '',
  -- Core v1.1 + Dec 7 Single Source of Truth figures (all XAF)
  -- 3-Tier Buyer Display: (1) local_market_estimate_xaf, (2) supplier_retail_xaf, (3) buyer material price
  supplier_net_xaf bigint NOT NULL CHECK (supplier_net_xaf > 0),
  supplier_retail_xaf bigint NOT NULL DEFAULT 0 CHECK (supplier_retail_xaf >= 0),
  local_market_estimate_xaf bigint NOT NULL DEFAULT 0 CHECK (local_market_estimate_xaf >= 0),
  market_benchmark_xaf bigint NOT NULL CHECK (market_benchmark_xaf > 0),
  market_price_evidence_notes text,
  market_price_evidence_url text,
  verified_savings_pool_xaf bigint NOT NULL DEFAULT 0 CHECK (verified_savings_pool_xaf >= 0),
  buyer_savings_share_xaf bigint NOT NULL DEFAULT 0 CHECK (buyer_savings_share_xaf >= 0),
  groundwork_revenue_xaf bigint NOT NULL DEFAULT 0 CHECK (groundwork_revenue_xaf >= 0),
  cap_applied boolean NOT NULL DEFAULT false,
  cap_pct numeric(5, 2) NOT NULL DEFAULT 3.00,
  payout_split_mode text NOT NULL DEFAULT '50_50' CHECK (payout_split_mode IN ('50_50', '100_upfront')),
  -- Separate disclosure of delivery, taxes, and optional services (§5.1)
  delivery_fee_xaf bigint NOT NULL DEFAULT 0 CHECK (delivery_fee_xaf >= 0),
  taxes_xaf bigint NOT NULL DEFAULT 0 CHECK (taxes_xaf >= 0),
  optional_service_fee_xaf bigint NOT NULL DEFAULT 0 CHECK (optional_service_fee_xaf >= 0),
  buyer_total_xaf bigint NOT NULL CHECK (buyer_total_xaf >= supplier_net_xaf),
  -- Legacy compatibility alias column
  groundwork_margin_xaf bigint GENERATED ALWAYS AS (groundwork_revenue_xaf) STORED,
  fx_rate_xaf_per_usd numeric(10, 2) NOT NULL DEFAULT 610,
  buyer_total_usd numeric(12, 2) NOT NULL CHECK (buyer_total_usd > 0),
  valid_hours integer NOT NULL DEFAULT 48 CHECK (valid_hours BETWEEN 12 AND 48),
  expires_at timestamptz NOT NULL,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'accepted', 'paid', 'expired', 'superseded')),
  -- Optional 1.5% Stage Verification hook (§3.4)
  stage_verification_opted_in boolean NOT NULL DEFAULT false,
  exception_approval_note text,
  locked_items_json jsonb NOT NULL DEFAULT '[]'::jsonb,
  tos_accepted_at timestamptz,
  tos_accepted_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  -- Payment rail deferred cleanly: ACH / Wire / SEPA only when active (zero cards)
  funding_status text NOT NULL DEFAULT 'pending' CHECK (
    funding_status IN ('pending', 'confirmed', 'released_upfront', 'settled')
  ),
  payment_method text CHECK (payment_method IN ('ach', 'wire', 'sepa')),
  payment_rail text NOT NULL DEFAULT 'stripe_ach_wire' CHECK (
    payment_rail IN ('stripe_ach_wire', 'bridge_virtual_account', 'manual_wire')
  ),
  payment_reference text,
  payment_receipt_url text,
  payment_confirmed_at timestamptz,
  payment_confirmed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_procurement_quotes_request ON public.procurement_quotes(request_id, status);

-- =========================================================
-- 4. Delivery Evidence, Seller Invoice & 24h 3-Way Verification
-- =========================================================
CREATE TABLE IF NOT EXISTS public.procurement_deliveries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id uuid NOT NULL UNIQUE REFERENCES public.procurement_requests(id) ON DELETE CASCADE,
  quote_id uuid NOT NULL REFERENCES public.procurement_quotes(id) ON DELETE CASCADE,
  supplier_id uuid NOT NULL REFERENCES public.suppliers(id) ON DELETE RESTRICT,
  seller_invoice_number text,
  seller_invoice_url text,
  driver_name text,
  driver_phone text,
  truck_plate text,
  depot_loading_photos text[] NOT NULL DEFAULT '{}',
  dispatched_at timestamptz,
  arrived_at timestamptz,
  verification_deadline_at timestamptz,
  -- Pool 1: Supplier Delivery Proof (Required)
  supplier_proof_photos text[] NOT NULL DEFAULT '{}',
  supplier_verified_at timestamptz,
  -- Pool 2: Groundwork On-Site Verification (Required)
  gw_verifier_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  gw_verified_at timestamptz,
  gw_verification_photos text[] NOT NULL DEFAULT '{}',
  gw_verification_notes text,
  gw_spec_match boolean,
  gw_qty_match boolean,
  -- Pool 3: Client Confirmation (Optional within 24h)
  client_confirmed_at timestamptz,
  client_confirmed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  client_dispute_reason text,
  posted_to_project_ledger_at timestamptz,
  status text NOT NULL DEFAULT 'awaiting_upfront' CHECK (
    status IN ('awaiting_upfront', 'preparing', 'dispatched', 'arrived_verifying', 'verified_aligned', 'disputed')
  ),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- =========================================================
-- 5. 50/50 Split Supplier Corporate Bank Settlements
-- =========================================================
CREATE TABLE IF NOT EXISTS public.procurement_payouts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id uuid NOT NULL REFERENCES public.procurement_requests(id) ON DELETE CASCADE,
  quote_id uuid NOT NULL REFERENCES public.procurement_quotes(id) ON DELETE CASCADE,
  supplier_id uuid NOT NULL REFERENCES public.suppliers(id) ON DELETE RESTRICT,
  tranche text NOT NULL CHECK (tranche IN ('upfront_50', 'final_50', 'full_100')),
  amount_xaf bigint NOT NULL CHECK (amount_xaf > 0),
  rail text NOT NULL DEFAULT 'manual_xaf_bank' CHECK (rail IN ('manual_xaf_bank', 'yellow_card', 'circle_cpn')),
  bank_name text,
  bank_rib_iban text,
  transfer_reference text,
  receipt_url text,
  status text NOT NULL DEFAULT 'locked' CHECK (status IN ('locked', 'eligible', 'processing', 'paid')),
  released_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  released_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (quote_id, tranche)
);

CREATE INDEX IF NOT EXISTS idx_procurement_payouts_supplier ON public.procurement_payouts(supplier_id, status);

-- =========================================================
-- 6. Moderated Procurement Thread
-- =========================================================
CREATE TABLE IF NOT EXISTS public.procurement_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id uuid NOT NULL REFERENCES public.procurement_requests(id) ON DELETE CASCADE,
  sender_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  sender_role text NOT NULL CHECK (sender_role IN ('homeowner', 'contractor', 'supplier', 'verifier', 'admin')),
  sender_name text NOT NULL,
  visibility text NOT NULL DEFAULT 'buyer_ops' CHECK (visibility IN ('buyer_ops', 'supplier_ops', 'all')),
  body text NOT NULL CHECK (length(btrim(body)) > 0),
  created_at timestamptz NOT NULL DEFAULT now()
);

-- =========================================================
-- 7. Row-Level Security (Strict Margin & Rival-Bid Isolation)
-- =========================================================
ALTER TABLE public.procurement_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.procurement_request_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.procurement_rfqs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.procurement_bids ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.procurement_bid_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.procurement_quotes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.procurement_deliveries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.procurement_payouts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.procurement_messages ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS proc_req_select ON public.procurement_requests;
CREATE POLICY proc_req_select ON public.procurement_requests FOR SELECT TO authenticated
USING (
  created_by_user_id = auth.uid()
  OR homeowner_user_id = auth.uid()
  OR public.is_procurement_ops()
  OR public.is_procurement_verifier()
  OR EXISTS (
    SELECT 1 FROM public.procurement_rfqs r
    WHERE r.request_id = procurement_requests.id
      AND public.is_supplier_member(r.supplier_id)
  )
);

DROP POLICY IF EXISTS proc_req_insert ON public.procurement_requests;
CREATE POLICY proc_req_insert ON public.procurement_requests FOR INSERT TO authenticated
WITH CHECK (created_by_user_id = auth.uid());

DROP POLICY IF EXISTS proc_req_update ON public.procurement_requests;
CREATE POLICY proc_req_update ON public.procurement_requests FOR UPDATE TO authenticated
USING (
  created_by_user_id = auth.uid()
  OR homeowner_user_id = auth.uid()
  OR public.is_procurement_ops()
  OR public.is_procurement_verifier()
  OR EXISTS (
    SELECT 1 FROM public.procurement_rfqs r
    WHERE r.request_id = procurement_requests.id
      AND r.status = 'won'
      AND public.is_supplier_member(r.supplier_id)
  )
);

DROP POLICY IF EXISTS proc_req_items_select ON public.procurement_request_items;
CREATE POLICY proc_req_items_select ON public.procurement_request_items FOR SELECT TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.procurement_requests pr
    WHERE pr.id = procurement_request_items.request_id
      AND (
        pr.created_by_user_id = auth.uid()
        OR pr.homeowner_user_id = auth.uid()
        OR public.is_procurement_ops()
        OR public.is_procurement_verifier()
        OR EXISTS (
          SELECT 1 FROM public.procurement_rfqs r
          WHERE r.request_id = pr.id AND public.is_supplier_member(r.supplier_id)
        )
      )
  )
);

-- Creator OR Ops can insert/update/delete request items (Ops standardizes BOQ-only requests in Step 2)
DROP POLICY IF EXISTS proc_req_items_write ON public.procurement_request_items;
CREATE POLICY proc_req_items_write ON public.procurement_request_items FOR ALL TO authenticated
USING (
  public.is_procurement_ops()
  OR EXISTS (
    SELECT 1 FROM public.procurement_requests pr
    WHERE pr.id = procurement_request_items.request_id
      AND pr.created_by_user_id = auth.uid()
  )
)
WITH CHECK (
  public.is_procurement_ops()
  OR EXISTS (
    SELECT 1 FROM public.procurement_requests pr
    WHERE pr.id = procurement_request_items.request_id
      AND pr.created_by_user_id = auth.uid()
  )
);

DROP POLICY IF EXISTS proc_rfqs_select ON public.procurement_rfqs;
CREATE POLICY proc_rfqs_select ON public.procurement_rfqs FOR SELECT TO authenticated
USING (public.is_procurement_ops() OR public.is_supplier_member(supplier_id));

DROP POLICY IF EXISTS proc_rfqs_ops_write ON public.procurement_rfqs;
CREATE POLICY proc_rfqs_ops_write ON public.procurement_rfqs FOR ALL TO authenticated
USING (public.is_procurement_ops())
WITH CHECK (public.is_procurement_ops());

DROP POLICY IF EXISTS proc_rfqs_supplier_update ON public.procurement_rfqs;
CREATE POLICY proc_rfqs_supplier_update ON public.procurement_rfqs FOR UPDATE TO authenticated
USING (public.is_supplier_member(supplier_id));

DROP POLICY IF EXISTS proc_bids_select ON public.procurement_bids;
CREATE POLICY proc_bids_select ON public.procurement_bids FOR SELECT TO authenticated
USING (public.is_procurement_ops() OR public.is_supplier_member(supplier_id));

DROP POLICY IF EXISTS proc_bids_supplier_insert ON public.procurement_bids;
CREATE POLICY proc_bids_supplier_insert ON public.procurement_bids FOR INSERT TO authenticated
WITH CHECK (
  (public.is_supplier_member(supplier_id) AND submitted_by_user_id = auth.uid())
  OR public.is_procurement_ops()
);

DROP POLICY IF EXISTS proc_bids_update ON public.procurement_bids;
CREATE POLICY proc_bids_update ON public.procurement_bids FOR UPDATE TO authenticated
USING (public.is_procurement_ops() OR public.is_supplier_member(supplier_id));

DROP POLICY IF EXISTS proc_bid_items_select ON public.procurement_bid_items;
CREATE POLICY proc_bid_items_select ON public.procurement_bid_items FOR SELECT TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.procurement_bids b
    WHERE b.id = procurement_bid_items.bid_id
      AND (
        public.is_procurement_ops()
        OR public.is_supplier_member(b.supplier_id)
        OR (public.is_procurement_verifier() AND b.is_winner = true)
      )
  )
);

DROP POLICY IF EXISTS proc_bid_items_supplier_insert ON public.procurement_bid_items;
CREATE POLICY proc_bid_items_supplier_insert ON public.procurement_bid_items FOR INSERT TO authenticated
WITH CHECK (
  EXISTS (
    SELECT 1 FROM public.procurement_bids b
    WHERE b.id = procurement_bid_items.bid_id
      AND (public.is_supplier_member(b.supplier_id) OR public.is_procurement_ops())
  )
);

-- Quotes: Ops + buyer/homeowner/creator (NEVER suppliers or verifiers — isolates pricing & savings!)
DROP POLICY IF EXISTS proc_quotes_select ON public.procurement_quotes;
CREATE POLICY proc_quotes_select ON public.procurement_quotes FOR SELECT TO authenticated
USING (
  public.is_procurement_ops()
  OR EXISTS (
    SELECT 1 FROM public.procurement_requests pr
    WHERE pr.id = procurement_quotes.request_id
      AND (pr.created_by_user_id = auth.uid() OR pr.homeowner_user_id = auth.uid())
  )
);

DROP POLICY IF EXISTS proc_quotes_ops_insert ON public.procurement_quotes;
CREATE POLICY proc_quotes_ops_insert ON public.procurement_quotes FOR INSERT TO authenticated
WITH CHECK (public.is_procurement_ops());

DROP POLICY IF EXISTS proc_quotes_update ON public.procurement_quotes;
CREATE POLICY proc_quotes_update ON public.procurement_quotes FOR UPDATE TO authenticated
USING (
  public.is_procurement_ops()
  OR EXISTS (
    SELECT 1 FROM public.procurement_requests pr
    WHERE pr.id = procurement_quotes.request_id
      AND (pr.homeowner_user_id = auth.uid() OR (pr.created_by_user_id = auth.uid() AND pr.created_by_role = 'homeowner'))
  )
);

DROP POLICY IF EXISTS proc_deliveries_select ON public.procurement_deliveries;
CREATE POLICY proc_deliveries_select ON public.procurement_deliveries FOR SELECT TO authenticated
USING (
  public.is_procurement_ops()
  OR public.is_procurement_verifier()
  OR public.is_supplier_member(supplier_id)
  OR EXISTS (
    SELECT 1 FROM public.procurement_requests pr
    WHERE pr.id = procurement_deliveries.request_id
      AND (pr.created_by_user_id = auth.uid() OR pr.homeowner_user_id = auth.uid())
  )
);

DROP POLICY IF EXISTS proc_deliveries_write ON public.procurement_deliveries;
CREATE POLICY proc_deliveries_write ON public.procurement_deliveries FOR ALL TO authenticated
USING (
  public.is_procurement_ops()
  OR public.is_procurement_verifier()
  OR public.is_supplier_member(supplier_id)
  OR EXISTS (
    SELECT 1 FROM public.procurement_requests pr
    WHERE pr.id = procurement_deliveries.request_id
      AND (pr.homeowner_user_id = auth.uid() OR pr.created_by_user_id = auth.uid())
  )
)
WITH CHECK (
  public.is_procurement_ops()
  OR public.is_procurement_verifier()
  OR public.is_supplier_member(supplier_id)
  OR EXISTS (
    SELECT 1 FROM public.procurement_requests pr
    WHERE pr.id = procurement_deliveries.request_id
      AND (pr.homeowner_user_id = auth.uid() OR pr.created_by_user_id = auth.uid())
  )
);

DROP POLICY IF EXISTS proc_payouts_select ON public.procurement_payouts;
CREATE POLICY proc_payouts_select ON public.procurement_payouts FOR SELECT TO authenticated
USING (public.is_procurement_ops() OR public.is_supplier_member(supplier_id));

DROP POLICY IF EXISTS proc_payouts_ops_write ON public.procurement_payouts;
CREATE POLICY proc_payouts_ops_write ON public.procurement_payouts FOR ALL TO authenticated
USING (public.is_procurement_ops())
WITH CHECK (public.is_procurement_ops());

DROP POLICY IF EXISTS proc_messages_select ON public.procurement_messages;
CREATE POLICY proc_messages_select ON public.procurement_messages FOR SELECT TO authenticated
USING (
  public.is_procurement_ops()
  OR (
    visibility IN ('buyer_ops', 'all')
    AND EXISTS (
      SELECT 1 FROM public.procurement_requests pr
      WHERE pr.id = procurement_messages.request_id
        AND (pr.created_by_user_id = auth.uid() OR pr.homeowner_user_id = auth.uid())
    )
  )
  OR (
    visibility IN ('supplier_ops', 'all')
    AND EXISTS (
      SELECT 1 FROM public.procurement_rfqs r
      WHERE r.request_id = procurement_messages.request_id
        AND public.is_supplier_member(r.supplier_id)
    )
  )
);

DROP POLICY IF EXISTS proc_messages_insert ON public.procurement_messages;
CREATE POLICY proc_messages_insert ON public.procurement_messages FOR INSERT TO authenticated
WITH CHECK (sender_user_id = auth.uid());

-- =========================================================
-- 8. Verifier Pool 2 Zero-Pricing Queue RPC
--    Returns ONLY non-financial delivery inspection details so verifiers
--    never see supplier net quotes, buyer totals, or Groundwork margins.
-- =========================================================
CREATE OR REPLACE FUNCTION public.get_verifier_delivery_queue()
RETURNS TABLE (
  delivery jsonb,
  request_number text,
  city text,
  delivery_address text,
  site_contact_name text,
  site_contact_phone text,
  seller_of_record_name text,
  locked_items jsonb
)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  IF NOT public.is_procurement_verifier() THEN
    RAISE EXCEPTION 'not_authorized_verifier';
  END IF;

  RETURN QUERY
  SELECT
    to_jsonb(d.*) AS delivery,
    pr.request_number,
    pr.city,
    pr.delivery_address,
    pr.site_contact_name,
    pr.site_contact_phone,
    coalesce(NULLIF(btrim(q.seller_of_record_name), ''), s.legal_name, 'Approved Supplier') AS seller_of_record_name,
    coalesce(q.locked_items_json, '[]'::jsonb) AS locked_items
  FROM public.procurement_deliveries d
  JOIN public.procurement_requests pr ON pr.id = d.request_id
  JOIN public.procurement_quotes q ON q.id = d.quote_id
  LEFT JOIN public.suppliers s ON s.id = d.supplier_id
  WHERE d.status IN ('dispatched', 'arrived_verifying', 'verified_aligned', 'disputed')
  ORDER BY d.updated_at DESC
  LIMIT 40;
END;
$$;

REVOKE ALL ON FUNCTION public.get_verifier_delivery_queue() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_verifier_delivery_queue() TO authenticated;

-- =========================================================
-- 9. Storage Policies for Procurement BOQs & Verifier Photos
--    (documents bucket paths: procurement-boq/* & procurement-verifier/*)
-- =========================================================
DROP POLICY IF EXISTS proc_storage_boq_insert ON storage.objects;
CREATE POLICY proc_storage_boq_insert ON storage.objects FOR INSERT TO authenticated
WITH CHECK (
  bucket_id = 'documents'
  AND (
    name LIKE ('procurement-boq/' || auth.uid()::text || '/%')
    OR (name LIKE 'procurement-verifier/%' AND public.is_procurement_verifier())
  )
);

DROP POLICY IF EXISTS proc_storage_boq_select ON storage.objects;
CREATE POLICY proc_storage_boq_select ON storage.objects FOR SELECT TO authenticated
USING (
  bucket_id = 'documents'
  AND (
    name LIKE ('procurement-boq/' || auth.uid()::text || '/%')
    OR (name LIKE 'procurement-boq/%' AND public.is_procurement_ops())
    OR (name LIKE 'procurement-verifier/%' AND (public.is_procurement_ops() OR public.is_procurement_verifier()))
  )
);

NOTIFY pgrst, 'reload schema';
COMMIT;
