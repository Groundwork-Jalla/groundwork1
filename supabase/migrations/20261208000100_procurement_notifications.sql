-- Groundwork Managed Procurement Lifecycle Bell Notifications
-- Automatically inserts in-app notifications into `public.notifications` across
-- every key procurement transition (Request -> RFQ -> Bid -> 3-Tier Offer ->
-- Approval -> 24h Site Arrival -> Discrepancy Hold).
BEGIN;

CREATE OR REPLACE FUNCTION public.emit_procurement_notification(
  p_user_id uuid,
  p_project_id uuid,
  p_type text,
  p_title text,
  p_body text,
  p_data jsonb,
  p_event_key text
)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  IF p_user_id IS NULL THEN RETURN; END IF;
  INSERT INTO public.notifications (
    user_id, project_id, type, title, body, data, event_key
  )
  VALUES (
    p_user_id, p_project_id, p_type, p_title, p_body, coalesce(p_data, '{}'::jsonb), p_event_key
  )
  ON CONFLICT DO NOTHING;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'procurement notification failed (% / %): %', p_type, p_user_id, SQLERRM;
END;
$$;

-- 1. New Material Request -> Notify Admin & Ops
CREATE OR REPLACE FUNCTION public.trg_fn_notify_proc_request()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_rec RECORD;
BEGIN
  FOR v_rec IN
    SELECT DISTINCT ur.user_id FROM public.user_roles ur
    WHERE ur.role IN ('admin', 'ops')
      AND ur.user_id <> NEW.created_by_user_id
  LOOP
    PERFORM public.emit_procurement_notification(
      v_rec.user_id,
      NEW.project_id,
      'procurement_request_submitted',
      'New Material Request · ' || NEW.request_number,
      'A ' || NEW.created_by_role || ' submitted a stage materials request for ' || NEW.city || '.',
      jsonb_build_object('procurement_request_id', NEW.id, 'procurement_event', 'request_submitted'),
      'proc_req:' || NEW.id::text || ':' || v_rec.user_id::text
    );
  END LOOP;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_notify_proc_request ON public.procurement_requests;
CREATE TRIGGER trg_notify_proc_request
  AFTER INSERT ON public.procurement_requests
  FOR EACH ROW EXECUTE FUNCTION public.trg_fn_notify_proc_request();

-- 2. Dispatched RFQ -> Notify Supplier Owner + Active Team Members
CREATE OR REPLACE FUNCTION public.trg_fn_notify_proc_rfq()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_req RECORD;
  v_rec RECORD;
BEGIN
  SELECT request_number, city, project_id INTO v_req
  FROM public.procurement_requests WHERE id = NEW.request_id;

  FOR v_rec IN
    SELECT DISTINCT uid AS user_id FROM (
      SELECT s.owner_user_id AS uid FROM public.suppliers s WHERE s.id = NEW.supplier_id
      UNION
      SELECT m.user_id AS uid FROM public.supplier_team_members m
      WHERE m.supplier_id = NEW.supplier_id AND m.status = 'active'
    ) targets WHERE uid IS NOT NULL
  LOOP
    PERFORM public.emit_procurement_notification(
      v_rec.user_id,
      NULL,
      'procurement_rfq_dispatched',
      'New Groundwork RFQ · ' || coalesce(v_req.city, 'Cameroon'),
      'Request ' || coalesce(v_req.request_number, '') || ' is open for your net quote in Groundwork Supplies.',
      jsonb_build_object('procurement_rfq_id', NEW.id, 'procurement_request_id', NEW.request_id, 'procurement_event', 'rfq_dispatched'),
      'proc_rfq:' || NEW.id::text || ':' || v_rec.user_id::text
    );
  END LOOP;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_notify_proc_rfq ON public.procurement_rfqs;
CREATE TRIGGER trg_notify_proc_rfq
  AFTER INSERT ON public.procurement_rfqs
  FOR EACH ROW EXECUTE FUNCTION public.trg_fn_notify_proc_rfq();

-- 3. Supplier Bid Submitted -> Notify Admin & Ops
CREATE OR REPLACE FUNCTION public.trg_fn_notify_proc_bid()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_req RECORD;
  v_supplier_name text;
  v_rec RECORD;
BEGIN
  SELECT request_number, project_id INTO v_req FROM public.procurement_requests WHERE id = NEW.request_id;
  SELECT coalesce(NULLIF(btrim(trade_name), ''), legal_name, 'Supplier') INTO v_supplier_name
  FROM public.suppliers WHERE id = NEW.supplier_id;

  FOR v_rec IN
    SELECT DISTINCT ur.user_id FROM public.user_roles ur WHERE ur.role IN ('admin', 'ops')
  LOOP
    PERFORM public.emit_procurement_notification(
      v_rec.user_id,
      v_req.project_id,
      'procurement_bid_received',
      'Supplier Quote Received · ' || coalesce(v_req.request_number, 'RFQ'),
      v_supplier_name || ' submitted a binding net quote of ' || to_char(NEW.total_net_xaf, 'FM999,999,999') || ' XAF.',
      jsonb_build_object('procurement_request_id', NEW.request_id, 'procurement_bid_id', NEW.id, 'procurement_event', 'bid_received'),
      'proc_bid:' || NEW.id::text || ':' || v_rec.user_id::text
    );
  END LOOP;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_notify_proc_bid ON public.procurement_bids;
CREATE TRIGGER trg_notify_proc_bid
  AFTER INSERT ON public.procurement_bids
  FOR EACH ROW EXECUTE FUNCTION public.trg_fn_notify_proc_bid();

-- 4. 3-Tier Offer Published / Buyer Approved -> Notify Buyer OR Admin/Finance
CREATE OR REPLACE FUNCTION public.trg_fn_notify_proc_quote()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_req RECORD;
  v_rec RECORD;
BEGIN
  SELECT request_number, project_id, created_by_user_id, homeowner_user_id INTO v_req
  FROM public.procurement_requests WHERE id = NEW.request_id;

  -- Published active offer -> notify Homeowner & Request Creator
  IF TG_OP = 'INSERT' AND NEW.status = 'active' THEN
    FOR v_rec IN
      SELECT DISTINCT uid AS user_id FROM (
        SELECT v_req.homeowner_user_id AS uid
        UNION
        SELECT v_req.created_by_user_id AS uid
      ) targets WHERE uid IS NOT NULL
    LOOP
      PERFORM public.emit_procurement_notification(
        v_rec.user_id,
        v_req.project_id,
        'procurement_offer_ready',
        '3-Tier Material Offer Ready (48h Lock) · ' || coalesce(v_req.request_number, ''),
        'Your negotiated Groundwork offer with ' || coalesce(NULLIF(btrim(NEW.seller_of_record_name), ''), 'approved partner') ||
        ' is ready for review (' || to_char(NEW.buyer_total_xaf, 'FM999,999,999') || ' XAF).',
        jsonb_build_object('procurement_request_id', NEW.request_id, 'procurement_quote_id', NEW.id, 'procurement_event', 'offer_ready'),
        'proc_quote_ready:' || NEW.id::text || ':' || v_rec.user_id::text
      );
    END LOOP;
  END IF;

  -- Buyer approved offer -> notify Admin / Ops / Finance
  IF TG_OP = 'UPDATE' AND OLD.status <> 'accepted' AND NEW.status = 'accepted' THEN
    FOR v_rec IN
      SELECT DISTINCT ur.user_id FROM public.user_roles ur WHERE ur.role IN ('admin', 'ops', 'finance')
    LOOP
      PERFORM public.emit_procurement_notification(
        v_rec.user_id,
        v_req.project_id,
        'procurement_offer_approved',
        'Buyer Approved Offer · ' || coalesce(v_req.request_number, ''),
        'Offer ' || NEW.quote_number || ' was approved (' || coalesce(upper(NEW.payment_method), 'WIRE') || '). Confirm funding once transfer clears.',
        jsonb_build_object('procurement_request_id', NEW.request_id, 'procurement_quote_id', NEW.id, 'procurement_event', 'offer_approved'),
        'proc_quote_accepted:' || NEW.id::text || ':' || v_rec.user_id::text
      );
    END LOOP;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_notify_proc_quote ON public.procurement_quotes;
CREATE TRIGGER trg_notify_proc_quote
  AFTER INSERT OR UPDATE OF status ON public.procurement_quotes
  FOR EACH ROW EXECUTE FUNCTION public.trg_fn_notify_proc_quote();

-- 5. Delivery Arrived (Pool 1 Uploaded) OR Discrepancy Flagged -> Notify Verifiers, Ops & Buyer
CREATE OR REPLACE FUNCTION public.trg_fn_notify_proc_delivery()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_req RECORD;
  v_rec RECORD;
BEGIN
  SELECT request_number, city, project_id, created_by_user_id, homeowner_user_id INTO v_req
  FROM public.procurement_requests WHERE id = NEW.request_id;

  -- Pool 1 supplier proof uploaded -> notify Verifiers + Buyer/Creator + Ops
  IF NEW.supplier_verified_at IS NOT NULL AND (TG_OP = 'INSERT' OR OLD.supplier_verified_at IS NULL) THEN
    FOR v_rec IN
      SELECT DISTINCT uid AS user_id FROM (
        SELECT ur.user_id AS uid FROM public.user_roles ur WHERE ur.role IN ('verifier', 'admin', 'ops')
        UNION
        SELECT v_req.homeowner_user_id AS uid
        UNION
        SELECT v_req.created_by_user_id AS uid
      ) targets WHERE uid IS NOT NULL
    LOOP
      PERFORM public.emit_procurement_notification(
        v_rec.user_id,
        v_req.project_id,
        'procurement_delivery_arrived',
        'Materials Delivered · 24h Verification Open (' || coalesce(v_req.request_number, '') || ')',
        'Supplier uploaded site offload proof in ' || coalesce(v_req.city, 'site') || '. Verify brand, grade, and count within 24 hours.',
        jsonb_build_object('procurement_request_id', NEW.request_id, 'procurement_delivery_id', NEW.id, 'procurement_event', 'delivery_arrived'),
        'proc_del_arrived:' || NEW.id::text || ':' || v_rec.user_id::text
      );
    END LOOP;
  END IF;

  -- Discrepancy flagged -> notify Admin & Ops
  IF NEW.status = 'disputed' AND (TG_OP = 'INSERT' OR OLD.status <> 'disputed') THEN
    FOR v_rec IN
      SELECT DISTINCT ur.user_id FROM public.user_roles ur WHERE ur.role IN ('admin', 'ops', 'finance')
    LOOP
      PERFORM public.emit_procurement_notification(
        v_rec.user_id,
        v_req.project_id,
        'procurement_delivery_disputed',
        'Delivery Discrepancy Flagged · ' || coalesce(v_req.request_number, ''),
        coalesce(NULLIF(btrim(NEW.client_dispute_reason), ''), 'Verifier or buyer flagged a brand/quantity mismatch. Final settlement is held.'),
        jsonb_build_object('procurement_request_id', NEW.request_id, 'procurement_delivery_id', NEW.id, 'procurement_event', 'delivery_disputed'),
        'proc_del_disputed:' || NEW.id::text || ':' || v_rec.user_id::text
      );
    END LOOP;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_notify_proc_delivery ON public.procurement_deliveries;
CREATE TRIGGER trg_notify_proc_delivery
  AFTER INSERT OR UPDATE OF supplier_verified_at, status ON public.procurement_deliveries
  FOR EACH ROW EXECUTE FUNCTION public.trg_fn_notify_proc_delivery();

NOTIFY pgrst, 'reload schema';
COMMIT;
