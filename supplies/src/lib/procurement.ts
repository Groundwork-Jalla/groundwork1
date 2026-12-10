import { supabase } from './supabase';
import { uploadSupplierAsset, type SupplierCategory, type SupplierRecord } from './suppliers';
import {
  computeQuoteEconomics,
  DEFAULT_FX_XAF_PER_USD,
  DEFAULT_QUOTE_VALID_HOURS,
  VERIFICATION_WINDOW_HOURS,
  type BuyerPaymentMethod,
  type CollectionRail,
  type DisbursementRail,
} from './payment-adapter';

export type ProcurementStatus =
  | 'submitted'
  | 'standardizing'
  | 'sourcing_bids'
  | 'quote_ready'
  | 'awaiting_payment'
  | 'paid_100'
  | 'upfront_50_paid'
  | 'dispatched'
  | 'delivered_verifying'
  | 'verified_ready_payout'
  | 'completed'
  | 'disputed'
  | 'cancelled'
  | 'expired';

export interface ShowroomMaterialTemplate {
  id: string;
  category: SupplierCategory;
  name: string;
  nameFr: string;
  defaultSpec: string;
  unit: string;
  indicativeMinXaf: number;
  indicativeMaxXaf: number;
  recommendedStages: string[];
  typicalQty: number;
}

/**
 * Curated Cameroon construction material showroom templates.
 * Guides buyers & contractors when building a stage Material Request List
 * (no direct vendor checkout — Groundwork sources net bids across approved suppliers).
 */
export const SHOWROOM_CATALOG: readonly ShowroomMaterialTemplate[] = [
  {
    id: 'cement-425r',
    category: 'cement',
    name: 'Portland Cement 42.5R (50kg Bag)',
    nameFr: 'Ciment Portland 42.5R (Sac 50 kg)',
    defaultSpec: 'Cimencam / Dangote 42.5R — fresh mill batch',
    unit: 'bag (50kg)',
    indicativeMinXaf: 5100,
    indicativeMaxXaf: 5600,
    recommendedStages: ['Foundation', 'Elevation', 'Slab & Beams'],
    typicalQty: 100,
  },
  {
    id: 'blocks-15',
    category: 'cement',
    name: 'Vibrating Hollow Concrete Blocks 15cm',
    nameFr: 'Parpaings creux vibrés 15 cm',
    defaultSpec: '15×20×40 cm machine-vibrated structural block',
    unit: 'block',
    indicativeMinXaf: 380,
    indicativeMaxXaf: 450,
    recommendedStages: ['Elevation', 'Partitioning'],
    typicalQty: 1500,
  },
  {
    id: 'rebar-ha12',
    category: 'steel',
    name: 'High-Yield Deformed Rebar HA12 (12m)',
    nameFr: 'Fer à béton haute adhérence HA12 (12 m)',
    defaultSpec: '12mm FE500 certified high-yield steel bar',
    unit: 'bar (12m)',
    indicativeMinXaf: 6200,
    indicativeMaxXaf: 7100,
    recommendedStages: ['Foundation', 'Columns & Beams', 'Slab & Beams'],
    typicalQty: 120,
  },
  {
    id: 'rebar-ha10',
    category: 'steel',
    name: 'High-Yield Deformed Rebar HA10 (12m)',
    nameFr: 'Fer à béton haute adhérence HA10 (12 m)',
    defaultSpec: '10mm FE500 certified steel bar',
    unit: 'bar (12m)',
    indicativeMinXaf: 4300,
    indicativeMaxXaf: 5000,
    recommendedStages: ['Foundation', 'Slab & Beams'],
    typicalQty: 100,
  },
  {
    id: 'rebar-ha8',
    category: 'steel',
    name: 'Stirrup Steel Rebar HA8 (12m)',
    nameFr: 'Fer à béton cadre HA8 (12 m)',
    defaultSpec: '8mm structural stirrup steel',
    unit: 'bar (12m)',
    indicativeMinXaf: 2900,
    indicativeMaxXaf: 3400,
    recommendedStages: ['Foundation', 'Columns & Beams'],
    typicalQty: 80,
  },
  {
    id: 'sand-sanaga',
    category: 'aggregates',
    name: 'Washed Sanaga River Sand (20T Truck)',
    nameFr: 'Sable lavé de la Sanaga (Camion 20T)',
    defaultSpec: 'Clean washed structural concrete sand — full 16m³ load',
    unit: 'truck (20T)',
    indicativeMinXaf: 165000,
    indicativeMaxXaf: 195000,
    recommendedStages: ['Foundation', 'Elevation', 'Plastering'],
    typicalQty: 2,
  },
  {
    id: 'gravel-5-15',
    category: 'aggregates',
    name: 'Crushed Basalt Gravel 5/15 (20T Truck)',
    nameFr: 'Gravier concassé basalte 5/15 (Camion 20T)',
    defaultSpec: 'Quarry-washed 5/15 structural aggregate',
    unit: 'truck (20T)',
    indicativeMinXaf: 240000,
    indicativeMaxXaf: 285000,
    recommendedStages: ['Foundation', 'Slab & Beams'],
    typicalQty: 2,
  },
  {
    id: 'roof-bac-alu',
    category: 'roofing',
    name: 'Pre-Painted Bac Alu Roofing Sheet 0.55mm',
    nameFr: 'Tôle Bac Alu prélaquée 0,55 mm',
    defaultSpec: 'Alucam / certified 0.55mm ribbed sheet (per linear meter)',
    unit: 'linear m',
    indicativeMinXaf: 5400,
    indicativeMaxXaf: 6500,
    recommendedStages: ['Roofing'],
    typicalQty: 180,
  },
  {
    id: 'tiles-60x60',
    category: 'finishing',
    name: 'Rectified Porcelain Floor Tiles 60×60cm',
    nameFr: 'Carreaux grès cérame rectifiés 60×60 cm',
    defaultSpec: 'Grade-A full-body porcelain (1.44m²/box)',
    unit: 'box (1.44m²)',
    indicativeMinXaf: 9500,
    indicativeMaxXaf: 13500,
    recommendedStages: ['Finishing'],
    typicalQty: 90,
  },
  {
    id: 'pvc-electrical-kit',
    category: 'plumbing_electrical',
    name: 'PPR Plumbing + 2.5mm² Copper Cable Bundle',
    nameFr: 'Lot Plomberie PPR + Câble Cuivre 2,5 mm²',
    defaultSpec: 'PN20 PPR pipes & certified pure-copper insulated rolls',
    unit: 'lot',
    indicativeMinXaf: 185000,
    indicativeMaxXaf: 245000,
    recommendedStages: ['MEP / Rough-in', 'Finishing'],
    typicalQty: 1,
  },
];

export interface ProcurementRequestItem {
  id: string;
  request_id: string;
  category: SupplierCategory;
  item_name: string;
  preferred_spec: string | null;
  unit: string;
  quantity: number;
  indicative_unit_xaf: number;
  notes: string | null;
}

export interface ProcurementQuote {
  id: string;
  quote_number: string;
  request_id: string;
  winning_bid_id: string;
  winning_supplier_id: string;
  supplier_net_xaf: number;
  market_benchmark_xaf: number;
  buyer_total_xaf: number;
  groundwork_margin_xaf: number;
  fx_rate_xaf_per_usd: number;
  buyer_total_usd: number;
  valid_hours: number;
  expires_at: string;
  status: 'active' | 'accepted' | 'paid' | 'expired' | 'superseded';
  locked_items_json: {
    item_name: string;
    brand_name: string;
    grade_spec: string;
    unit: string;
    quantity: number;
  }[];
  tos_accepted_at: string | null;
  tos_accepted_by: string | null;
  payment_method: BuyerPaymentMethod | null;
  payment_rail: CollectionRail;
  payment_reference: string | null;
  payment_receipt_url: string | null;
  payment_confirmed_at: string | null;
  created_at: string;
  winning_supplier?: Pick<SupplierRecord, 'id' | 'trade_name' | 'legal_name' | 'city' | 'contact_phone'> | null;
}

export interface ProcurementDelivery {
  id: string;
  request_id: string;
  quote_id: string;
  supplier_id: string;
  driver_name: string | null;
  driver_phone: string | null;
  truck_plate: string | null;
  depot_loading_photos: string[];
  dispatched_at: string | null;
  arrived_at: string | null;
  verification_deadline_at: string | null;
  supplier_proof_photos: string[];
  supplier_verified_at: string | null;
  gw_verifier_user_id: string | null;
  gw_verified_at: string | null;
  gw_verification_photos: string[];
  gw_verification_notes: string | null;
  gw_spec_match: boolean | null;
  gw_qty_match: boolean | null;
  client_confirmed_at: string | null;
  client_confirmed_by: string | null;
  client_dispute_reason: string | null;
  status: 'awaiting_upfront' | 'preparing' | 'dispatched' | 'arrived_verifying' | 'verified_aligned' | 'disputed';
  supplier?: Pick<SupplierRecord, 'id' | 'trade_name' | 'legal_name' | 'city' | 'contact_phone'> | null;
}

export interface ProcurementPayout {
  id: string;
  request_id: string;
  quote_id: string;
  supplier_id: string;
  tranche: 'upfront_50' | 'final_50' | 'full_100';
  amount_xaf: number;
  rail: DisbursementRail;
  bank_name: string | null;
  bank_rib_iban: string | null;
  transfer_reference: string | null;
  receipt_url: string | null;
  status: 'locked' | 'eligible' | 'processing' | 'paid';
  released_at: string | null;
  created_at: string;
}

export interface ProcurementBidItem {
  id: string;
  bid_id: string;
  request_item_id: string | null;
  item_name: string;
  brand_name: string;
  grade_spec: string;
  unit: string;
  quantity: number;
  unit_net_xaf: number;
  line_net_xaf: number;
}

export interface ProcurementBid {
  id: string;
  rfq_id: string;
  request_id: string;
  supplier_id: string;
  submitted_by_user_id: string;
  stock_confirmed: boolean;
  subtotal_net_xaf: number;
  delivery_fee_xaf: number;
  total_net_xaf: number;
  lead_time_label: string;
  supplier_notes: string | null;
  is_winner: boolean;
  created_at: string;
  supplier?: Pick<SupplierRecord, 'id' | 'trade_name' | 'legal_name' | 'city' | 'bank_name' | 'bank_rib_iban' | 'bank_verified'> | null;
  items?: ProcurementBidItem[];
}

export interface ProcurementRfq {
  id: string;
  request_id: string;
  supplier_id: string;
  status: 'open' | 'bid_submitted' | 'won' | 'not_selected' | 'closed';
  notes_to_supplier: string | null;
  due_at: string | null;
  sent_at: string;
  request?: ProcurementRequest;
  bid?: ProcurementBid | null;
  supplier?: Pick<SupplierRecord, 'id' | 'trade_name' | 'legal_name' | 'city'> | null;
}

export interface ProcurementMessage {
  id: string;
  request_id: string;
  sender_user_id: string;
  sender_role: 'homeowner' | 'contractor' | 'supplier' | 'verifier' | 'admin';
  sender_name: string;
  visibility: 'buyer_ops' | 'supplier_ops' | 'all';
  body: string;
  created_at: string;
}

export interface ProcurementRequest {
  id: string;
  request_number: string;
  project_id: string | null;
  stage_id: string | null;
  created_by_user_id: string;
  created_by_role: 'homeowner' | 'contractor' | 'admin';
  homeowner_user_id: string | null;
  city: string;
  delivery_address: string;
  site_contact_name: string | null;
  site_contact_phone: string | null;
  target_delivery_date: string | null;
  boq_file_url: string | null;
  boq_file_name: string | null;
  notes: string | null;
  status: ProcurementStatus;
  created_at: string;
  updated_at: string;
  items?: ProcurementRequestItem[];
  quotes?: ProcurementQuote[];
  delivery?: ProcurementDelivery | null;
  rfqs?: ProcurementRfq[];
  bids?: ProcurementBid[];
  payouts?: ProcurementPayout[];
}

export const PROCUREMENT_STATUS_META: Record<
  ProcurementStatus,
  { label: string; labelFr: string; tone: 'teal' | 'amber' | 'dark' | 'red' | 'neutral' }
> = {
  submitted: { label: 'Request Submitted', labelFr: 'Demande soumise', tone: 'neutral' },
  standardizing: { label: 'Standardizing BOQ', labelFr: 'Standardisation DQE', tone: 'neutral' },
  sourcing_bids: { label: 'Sourcing Supplier Bids', labelFr: 'Recherche de devis', tone: 'amber' },
  quote_ready: { label: 'Quote Ready (48h Lock)', labelFr: 'Devis prêt (48h)', tone: 'teal' },
  awaiting_payment: { label: 'Awaiting Bank Transfer', labelFr: 'En attente de virement', tone: 'amber' },
  paid_100: { label: 'Paid · Releasing 50% Upfront', labelFr: 'Payé · Acompte 50 %', tone: 'teal' },
  upfront_50_paid: { label: '50% Paid · Preparing Truck', labelFr: '50 % payé · Préparation', tone: 'dark' },
  dispatched: { label: 'Truck Dispatched', labelFr: 'Camion en route', tone: 'dark' },
  delivered_verifying: { label: 'Delivered · 24h Verification', labelFr: 'Livré · Vérif. 24h', tone: 'amber' },
  verified_ready_payout: { label: 'Verified · Final 50% Ready', labelFr: 'Vérifié · Solde 50 % prêt', tone: 'teal' },
  completed: { label: 'Completed & Settled', labelFr: 'Terminé et réglé', tone: 'teal' },
  disputed: { label: 'Discrepancy Flagged', labelFr: 'Anomalie signalée', tone: 'red' },
  cancelled: { label: 'Cancelled', labelFr: 'Annulé', tone: 'neutral' },
  expired: { label: 'Quote Expired', labelFr: 'Devis expiré', tone: 'neutral' },
};

/**
 * Framework v1.1 (§2.1, §5.3, §8.2): The approved supplier remains Seller of Record
 * and is always transparently named to the buyer right on the offer.
 */
export function shouldRevealSupplierToBuyer(_status: ProcurementStatus): boolean {
  return true;
}

// ── Buyer / Contractor Operations ─────────────────────────────────────────────

export async function createProcurementRequest(input: {
  projectId: string | null;
  stageId: string | null;
  homeownerUserId: string | null;
  createdByRole: 'homeowner' | 'contractor' | 'admin';
  city: string;
  deliveryAddress: string;
  siteContactName: string;
  siteContactPhone: string;
  targetDeliveryDate: string;
  notes: string;
  boqFile?: File | null;
  items: {
    category: SupplierCategory;
    item_name: string;
    preferred_spec: string;
    unit: string;
    quantity: number;
    indicative_unit_xaf: number;
  }[];
}): Promise<ProcurementRequest> {
  const { data: userRes } = await supabase.auth.getUser();
  const uid = userRes.user?.id;
  if (!uid) throw new Error('Please sign in to submit a material request.');
  if (input.items.length === 0) throw new Error('Add at least one material line item.');

  let boqFileUrl: string | null = null;
  let boqFileName: string | null = null;
  if (input.boqFile) {
    boqFileUrl = await uploadSupplierAsset('boq', input.boqFile);
    boqFileName = input.boqFile.name;
  }

  const homeownerId =
    input.homeownerUserId
    || (input.createdByRole === 'homeowner' ? uid : null);

  const { data: req, error: reqErr } = await supabase
    .from('procurement_requests')
    .insert({
      project_id: input.projectId || null,
      stage_id: input.stageId || null,
      created_by_user_id: uid,
      created_by_role: input.createdByRole,
      homeowner_user_id: homeownerId,
      city: input.city.trim() || 'Douala',
      delivery_address: input.deliveryAddress.trim(),
      site_contact_name: input.siteContactName.trim() || null,
      site_contact_phone: input.siteContactPhone.trim() || null,
      target_delivery_date: input.targetDeliveryDate || null,
      boq_file_url: boqFileUrl,
      boq_file_name: boqFileName,
      notes: input.notes.trim() || null,
      status: 'submitted',
    })
    .select('*')
    .single();

  if (reqErr || !req) throw new Error(reqErr?.message || 'Could not create material request.');

  const itemRows = input.items.map(it => ({
    request_id: req.id,
    category: it.category,
    item_name: it.item_name.trim(),
    preferred_spec: it.preferred_spec.trim() || null,
    unit: it.unit.trim() || 'unit',
    quantity: Math.max(1, Math.round(it.quantity)),
    indicative_unit_xaf: Math.max(0, Math.round(it.indicative_unit_xaf)),
  }));

  const { error: itemsErr } = await supabase.from('procurement_request_items').insert(itemRows);
  if (itemsErr) throw new Error(itemsErr.message);

  return req as ProcurementRequest;
}

export async function fetchMyProcurementRequests(): Promise<ProcurementRequest[]> {
  const { data, error } = await supabase
    .from('procurement_requests')
    .select('*, items:procurement_request_items(*), quotes:procurement_quotes(*), delivery:procurement_deliveries(*)')
    .order('created_at', { ascending: false });

  if (error) throw new Error(error.message);
  return ((data ?? []) as unknown[]).map(row => {
    const r = row as ProcurementRequest & { delivery?: ProcurementDelivery | ProcurementDelivery[] | null };
    return {
      ...r,
      delivery: Array.isArray(r.delivery) ? (r.delivery[0] ?? null) : (r.delivery ?? null),
    };
  });
}

export async function fetchProcurementRequestDetail(requestId: string): Promise<ProcurementRequest | null> {
  const { data, error } = await supabase
    .from('procurement_requests')
    .select(
      '*, items:procurement_request_items(*), quotes:procurement_quotes(*, winning_supplier:suppliers(id, trade_name, legal_name, city, contact_phone)), delivery:procurement_deliveries(*, supplier:suppliers(id, trade_name, legal_name, city, contact_phone))',
    )
    .eq('id', requestId)
    .maybeSingle();

  if (error) throw new Error(error.message);
  if (!data) return null;
  const r = data as ProcurementRequest & { delivery?: ProcurementDelivery | ProcurementDelivery[] | null };
  return {
    ...r,
    delivery: Array.isArray(r.delivery) ? (r.delivery[0] ?? null) : (r.delivery ?? null),
  };
}

export async function acceptQuoteAndSubmitBankTransfer(input: {
  requestId: string;
  quoteId: string;
  paymentMethod: BuyerPaymentMethod;
  paymentReference: string;
  receiptFile?: File | null;
}): Promise<void> {
  const { data: userRes } = await supabase.auth.getUser();
  const uid = userRes.user?.id;
  if (!uid) throw new Error('Sign in required.');

  let receiptUrl: string | null = null;
  if (input.receiptFile) {
    receiptUrl = await uploadSupplierAsset('buyer-wire', input.receiptFile);
  }

  const { error: qErr } = await supabase
    .from('procurement_quotes')
    .update({
      status: 'accepted',
      tos_accepted_at: new Date().toISOString(),
      tos_accepted_by: uid,
      payment_method: input.paymentMethod,
      payment_reference: input.paymentReference.trim() || null,
      ...(receiptUrl ? { payment_receipt_url: receiptUrl } : {}),
    })
    .eq('id', input.quoteId);

  if (qErr) throw new Error(qErr.message);

  const { error: rErr } = await supabase
    .from('procurement_requests')
    .update({ status: 'awaiting_payment', updated_at: new Date().toISOString() })
    .eq('id', input.requestId);

  if (rErr) throw new Error(rErr.message);
}

export async function clientConfirmDelivery(input: {
  requestId: string;
  deliveryId: string;
}): Promise<void> {
  const { data: userRes } = await supabase.auth.getUser();
  const uid = userRes.user?.id;
  if (!uid) throw new Error('Sign in required.');

  const { error } = await supabase
    .from('procurement_deliveries')
    .update({
      client_confirmed_at: new Date().toISOString(),
      client_confirmed_by: uid,
      client_dispute_reason: null,
      updated_at: new Date().toISOString(),
    })
    .eq('id', input.deliveryId);
  if (error) throw new Error(error.message);

  // Check if Pool 1 & Pool 2 are already aligned so status advances cleanly
  const { data: d } = await supabase
    .from('procurement_deliveries')
    .select('supplier_verified_at, gw_verified_at, gw_spec_match, gw_qty_match')
    .eq('id', input.deliveryId)
    .single();
  if (d?.supplier_verified_at && d?.gw_verified_at && d?.gw_spec_match && d?.gw_qty_match) {
    await supabase
      .from('procurement_deliveries')
      .update({ status: 'verified_aligned', updated_at: new Date().toISOString() })
      .eq('id', input.deliveryId);
    await supabase
      .from('procurement_requests')
      .update({ status: 'verified_ready_payout', updated_at: new Date().toISOString() })
      .eq('id', input.requestId);
  }
}

export async function clientFlagDeliveryDiscrepancy(input: {
  requestId: string;
  deliveryId: string;
  reason: string;
}): Promise<void> {
  const reason = input.reason.trim();
  if (!reason) throw new Error('Please describe the quantity or quality discrepancy.');

  const { error: dErr } = await supabase
    .from('procurement_deliveries')
    .update({
      client_dispute_reason: reason,
      status: 'disputed',
      updated_at: new Date().toISOString(),
    })
    .eq('id', input.deliveryId);
  if (dErr) throw new Error(dErr.message);

  const { error: rErr } = await supabase
    .from('procurement_requests')
    .update({ status: 'disputed', updated_at: new Date().toISOString() })
    .eq('id', input.requestId);
  if (rErr) throw new Error(rErr.message);
}

// ── Supplier RFQ Bidding, Dispatch & 50/50 Payouts ────────────────────────────

export async function fetchSupplierRfqs(supplierId: string): Promise<ProcurementRfq[]> {
  const { data, error } = await supabase
    .from('procurement_rfqs')
    .select(
      '*, request:procurement_requests(*, items:procurement_request_items(*), delivery:procurement_deliveries(*)), bid:procurement_bids(*, items:procurement_bid_items(*))',
    )
    .eq('supplier_id', supplierId)
    .order('sent_at', { ascending: false });

  if (error) throw new Error(error.message);
  return ((data ?? []) as unknown[]).map(row => {
    const r = row as ProcurementRfq & {
      bid?: ProcurementBid | ProcurementBid[] | null;
      request?: ProcurementRequest & { delivery?: ProcurementDelivery | ProcurementDelivery[] | null };
    };
    const bid = Array.isArray(r.bid) ? (r.bid[0] ?? null) : (r.bid ?? null);
    const req = r.request
      ? {
          ...r.request,
          delivery: Array.isArray(r.request.delivery) ? (r.request.delivery[0] ?? null) : (r.request.delivery ?? null),
        }
      : undefined;
    return { ...r, bid, request: req };
  });
}

export async function submitSupplierBid(input: {
  rfqId: string;
  requestId: string;
  supplierId: string;
  stockConfirmed: boolean;
  deliveryFeeXaf: number;
  leadTimeLabel: string;
  supplierNotes: string;
  items: {
    request_item_id: string | null;
    item_name: string;
    brand_name: string;
    grade_spec: string;
    unit: string;
    quantity: number;
    unit_net_xaf: number;
  }[];
}): Promise<ProcurementBid> {
  const { data: userRes } = await supabase.auth.getUser();
  const uid = userRes.user?.id;
  if (!uid) throw new Error('Sign in required.');
  if (!input.stockConfirmed) throw new Error('You must confirm physical stock availability before submitting a bid.');

  for (const item of input.items) {
    if (!item.brand_name.trim() || !item.grade_spec.trim()) {
      throw new Error(`Brand and grade specification are mandatory for "${item.item_name}".`);
    }
    if (item.unit_net_xaf <= 0) {
      throw new Error(`Enter a valid net unit price for "${item.item_name}".`);
    }
  }

  const subtotalNet = input.items.reduce(
    (sum, it) => sum + Math.round(it.quantity) * Math.round(it.unit_net_xaf),
    0,
  );
  const deliveryFee = Math.max(0, Math.round(input.deliveryFeeXaf));
  const totalNet = subtotalNet + deliveryFee;

  const { data: bid, error: bidErr } = await supabase
    .from('procurement_bids')
    .insert({
      rfq_id: input.rfqId,
      request_id: input.requestId,
      supplier_id: input.supplierId,
      submitted_by_user_id: uid,
      stock_confirmed: true,
      subtotal_net_xaf: subtotalNet,
      delivery_fee_xaf: deliveryFee,
      total_net_xaf: totalNet,
      lead_time_label: input.leadTimeLabel.trim() || '24–48h',
      supplier_notes: input.supplierNotes.trim() || null,
    })
    .select('*')
    .single();

  if (bidErr || !bid) throw new Error(bidErr?.message || 'Could not submit net bid.');

  const lines = input.items.map(it => ({
    bid_id: bid.id,
    request_item_id: it.request_item_id,
    item_name: it.item_name,
    brand_name: it.brand_name.trim(),
    grade_spec: it.grade_spec.trim(),
    unit: it.unit,
    quantity: Math.round(it.quantity),
    unit_net_xaf: Math.round(it.unit_net_xaf),
    line_net_xaf: Math.round(it.quantity) * Math.round(it.unit_net_xaf),
  }));

  const { error: lineErr } = await supabase.from('procurement_bid_items').insert(lines);
  if (lineErr) throw new Error(lineErr.message);

  await supabase.from('procurement_rfqs').update({ status: 'bid_submitted' }).eq('id', input.rfqId);

  return bid as ProcurementBid;
}

export async function supplierSubmitDispatch(input: {
  requestId: string;
  deliveryId: string;
  driverName: string;
  driverPhone: string;
  truckPlate: string;
  loadingPhotos: File[];
}): Promise<void> {
  if (!input.driverName.trim() || !input.truckPlate.trim()) {
    throw new Error('Enter driver name and truck plate number.');
  }
  const uploaded: string[] = [];
  for (const photo of input.loadingPhotos) {
    uploaded.push(await uploadSupplierAsset('depot-loading', photo));
  }
  const now = new Date().toISOString();
  const { error: dErr } = await supabase
    .from('procurement_deliveries')
    .update({
      driver_name: input.driverName.trim(),
      driver_phone: input.driverPhone.trim() || null,
      truck_plate: input.truckPlate.trim(),
      depot_loading_photos: uploaded,
      dispatched_at: now,
      status: 'dispatched',
      updated_at: now,
    })
    .eq('id', input.deliveryId);
  if (dErr) throw new Error(dErr.message);

  await supabase
    .from('procurement_requests')
    .update({ status: 'dispatched', updated_at: now })
    .eq('id', input.requestId);
}

export async function supplierSubmitOnSiteDeliveryProof(input: {
  requestId: string;
  deliveryId: string;
  proofPhotos: File[];
}): Promise<void> {
  if (input.proofPhotos.length === 0) {
    throw new Error('Upload at least one on-site delivery photo to start the 24-hour verification window.');
  }
  const uploaded: string[] = [];
  for (const photo of input.proofPhotos) {
    uploaded.push(await uploadSupplierAsset('delivery-proof', photo));
  }
  const now = new Date();
  const deadline = new Date(now.getTime() + VERIFICATION_WINDOW_HOURS * 3600 * 1000);

  const { error: dErr } = await supabase
    .from('procurement_deliveries')
    .update({
      supplier_proof_photos: uploaded,
      supplier_verified_at: now.toISOString(),
      arrived_at: now.toISOString(),
      verification_deadline_at: deadline.toISOString(),
      status: 'arrived_verifying',
      updated_at: now.toISOString(),
    })
    .eq('id', input.deliveryId);
  if (dErr) throw new Error(dErr.message);

  await supabase
    .from('procurement_requests')
    .update({ status: 'delivered_verifying', updated_at: now.toISOString() })
    .eq('id', input.requestId);
}

export async function fetchSupplierPayouts(supplierId: string): Promise<ProcurementPayout[]> {
  const { data, error } = await supabase
    .from('procurement_payouts')
    .select('*')
    .eq('supplier_id', supplierId)
    .order('created_at', { ascending: false });
  if (error) throw new Error(error.message);
  return (data ?? []) as ProcurementPayout[];
}

// ── Admin Procurement Ops ─────────────────────────────────────────────────────

export async function fetchAllProcurementRequestsAdmin(): Promise<ProcurementRequest[]> {
  const { data, error } = await supabase
    .from('procurement_requests')
    .select(
      '*, items:procurement_request_items(*), rfqs:procurement_rfqs(*, supplier:suppliers(id, trade_name, legal_name, city)), bids:procurement_bids(*, supplier:suppliers(id, trade_name, legal_name, city, bank_name, bank_rib_iban, bank_verified), items:procurement_bid_items(*)), quotes:procurement_quotes(*), delivery:procurement_deliveries(*, supplier:suppliers(id, trade_name, legal_name, city, contact_phone)), payouts:procurement_payouts(*)',
    )
    .order('created_at', { ascending: false });

  if (error) throw new Error(error.message);
  return ((data ?? []) as unknown[]).map(row => {
    const r = row as ProcurementRequest & { delivery?: ProcurementDelivery | ProcurementDelivery[] | null };
    return {
      ...r,
      delivery: Array.isArray(r.delivery) ? (r.delivery[0] ?? null) : (r.delivery ?? null),
    };
  });
}

export async function adminBroadcastRfqs(input: {
  requestId: string;
  supplierIds: string[];
  notesToSupplier: string;
}): Promise<void> {
  if (input.supplierIds.length === 0) throw new Error('Select at least one approved supplier.');
  const dueAt = new Date(Date.now() + 24 * 3600 * 1000).toISOString();
  const rows = input.supplierIds.map(sid => ({
    request_id: input.requestId,
    supplier_id: sid,
    status: 'open',
    notes_to_supplier: input.notesToSupplier.trim() || null,
    due_at: dueAt,
  }));
  const { error } = await supabase.from('procurement_rfqs').upsert(rows, { onConflict: 'request_id,supplier_id' });
  if (error) throw new Error(error.message);

  await supabase
    .from('procurement_requests')
    .update({ status: 'sourcing_bids', updated_at: new Date().toISOString() })
    .eq('id', input.requestId);
}

export async function adminPublishBuyerQuote(input: {
  requestId: string;
  bid: ProcurementBid;
  marketBenchmarkXaf: number;
  buyerTotalXaf: number;
  fxRateXafPerUsd?: number;
  validHours?: number;
}): Promise<ProcurementQuote> {
  const { data: userRes } = await supabase.auth.getUser();
  const uid = userRes.user?.id ?? null;

  const fx = input.fxRateXafPerUsd || DEFAULT_FX_XAF_PER_USD;
  const validHours = input.validHours || DEFAULT_QUOTE_VALID_HOURS;
  const econ = computeQuoteEconomics({
    supplierNetXaf: input.bid.total_net_xaf,
    buyerTotalXaf: input.buyerTotalXaf,
    marketBenchmarkXaf: input.marketBenchmarkXaf,
    fxRateXafPerUsd: fx,
  });
  if (!econ.valid) throw new Error(econ.validationError || 'Invalid quote pricing.');

  // Mark winning bid & supersede older active quotes
  await supabase.from('procurement_bids').update({ is_winner: false }).eq('request_id', input.requestId);
  await supabase.from('procurement_bids').update({ is_winner: true }).eq('id', input.bid.id);
  await supabase.from('procurement_quotes').update({ status: 'superseded' }).eq('request_id', input.requestId).eq('status', 'active');

  const expiresAt = new Date(Date.now() + validHours * 3600 * 1000).toISOString();
  const lockedItems = (input.bid.items ?? []).map(it => ({
    item_name: it.item_name,
    brand_name: it.brand_name,
    grade_spec: it.grade_spec,
    unit: it.unit,
    quantity: it.quantity,
  }));

  const { data: quote, error: qErr } = await supabase
    .from('procurement_quotes')
    .insert({
      request_id: input.requestId,
      winning_bid_id: input.bid.id,
      winning_supplier_id: input.bid.supplier_id,
      seller_of_record_name: input.bid.supplier?.trade_name || input.bid.supplier?.legal_name || '',
      supplier_net_xaf: econ.supplierNetXaf,
      market_benchmark_xaf: econ.marketBenchmarkXaf,
      verified_savings_pool_xaf: econ.verifiedSavingsPoolXaf,
      buyer_savings_share_xaf: econ.buyerSavingsXaf,
      groundwork_revenue_xaf: econ.groundworkMarginXaf,
      cap_applied: econ.capApplied,
      buyer_total_xaf: econ.buyerTotalXaf,
      fx_rate_xaf_per_usd: fx,
      buyer_total_usd: econ.buyerTotalUsd,
      valid_hours: validHours,
      expires_at: expiresAt,
      status: 'active',
      locked_items_json: lockedItems,
      created_by: uid,
    })
    .select('*')
    .single();

  if (qErr || !quote) throw new Error(qErr?.message || 'Could not publish buyer quote.');

  await supabase
    .from('procurement_requests')
    .update({ status: 'quote_ready', updated_at: new Date().toISOString() })
    .eq('id', input.requestId);

  return quote as ProcurementQuote;
}

export async function adminConfirmBuyerPaymentAndInitSplit(input: {
  requestId: string;
  quote: ProcurementQuote;
  supplierBankName: string | null;
  supplierBankRib: string | null;
}): Promise<void> {
  const { data: userRes } = await supabase.auth.getUser();
  const uid = userRes.user?.id ?? null;
  const now = new Date().toISOString();

  await supabase
    .from('procurement_quotes')
    .update({ status: 'paid', payment_confirmed_at: now, payment_confirmed_by: uid })
    .eq('id', input.quote.id);

  await supabase.from('procurement_rfqs').update({ status: 'won' }).eq('request_id', input.requestId).eq('supplier_id', input.quote.winning_supplier_id);
  await supabase.from('procurement_rfqs').update({ status: 'not_selected' }).eq('request_id', input.requestId).neq('supplier_id', input.quote.winning_supplier_id);

  const upfront50 = Math.floor(input.quote.supplier_net_xaf / 2);
  const final50 = input.quote.supplier_net_xaf - upfront50;

  await supabase.from('procurement_payouts').upsert(
    [
      {
        request_id: input.requestId,
        quote_id: input.quote.id,
        supplier_id: input.quote.winning_supplier_id,
        tranche: 'upfront_50',
        amount_xaf: upfront50,
        bank_name: input.supplierBankName,
        bank_rib_iban: input.supplierBankRib,
        status: 'eligible',
      },
      {
        request_id: input.requestId,
        quote_id: input.quote.id,
        supplier_id: input.quote.winning_supplier_id,
        tranche: 'final_50',
        amount_xaf: final50,
        bank_name: input.supplierBankName,
        bank_rib_iban: input.supplierBankRib,
        status: 'locked',
      },
    ],
    { onConflict: 'quote_id,tranche' },
  );

  await supabase.from('procurement_deliveries').upsert(
    {
      request_id: input.requestId,
      quote_id: input.quote.id,
      supplier_id: input.quote.winning_supplier_id,
      status: 'awaiting_upfront',
    },
    { onConflict: 'request_id' },
  );

  await supabase
    .from('procurement_requests')
    .update({ status: 'paid_100', updated_at: now })
    .eq('id', input.requestId);
}

export async function adminMarkPayoutDisbursed(input: {
  payoutId: string;
  requestId: string;
  tranche: 'upfront_50' | 'final_50' | 'full_100';
  rail: DisbursementRail;
  transferReference: string;
  receiptFile?: File | null;
}): Promise<void> {
  const { data: userRes } = await supabase.auth.getUser();
  const uid = userRes.user?.id ?? null;
  const now = new Date().toISOString();

  let receiptUrl: string | null = null;
  if (input.receiptFile) {
    receiptUrl = await uploadSupplierAsset('supplier-payout', input.receiptFile);
  }

  const { error: pErr } = await supabase
    .from('procurement_payouts')
    .update({
      status: 'paid',
      rail: input.rail,
      transfer_reference: input.transferReference.trim() || null,
      ...(receiptUrl ? { receipt_url: receiptUrl } : {}),
      released_by: uid,
      released_at: now,
    })
    .eq('id', input.payoutId);
  if (pErr) throw new Error(pErr.message);

  if (input.tranche === 'upfront_50') {
    await supabase
      .from('procurement_deliveries')
      .update({ status: 'preparing', updated_at: now })
      .eq('request_id', input.requestId);
    await supabase
      .from('procurement_requests')
      .update({ status: 'upfront_50_paid', updated_at: now })
      .eq('id', input.requestId);
  } else {
    await supabase
      .from('procurement_requests')
      .update({ status: 'completed', updated_at: now })
      .eq('id', input.requestId);
  }
}

// ── On-Site Groundwork Verifier Queue (Pool 2) ────────────────────────────────

export interface VerifierDeliveryQueueItem {
  delivery: ProcurementDelivery;
  request: ProcurementRequest;
  lockedBidItems: ProcurementBidItem[];
}

export async function fetchVerifierDeliveryQueue(): Promise<VerifierDeliveryQueueItem[]> {
  const { data, error } = await supabase
    .from('procurement_deliveries')
    .select(
      '*, supplier:suppliers(id, trade_name, legal_name, city, contact_phone), request:procurement_requests(*, items:procurement_request_items(*))',
    )
    .in('status', ['dispatched', 'arrived_verifying', 'verified_aligned', 'disputed'])
    .order('arrived_at', { ascending: true, nullsFirst: false });

  if (error) throw new Error(error.message);
  const rows = (data ?? []) as unknown as (ProcurementDelivery & { request: ProcurementRequest })[];

  const requestIds = rows.map(r => r.request_id);
  let bidItemsByReq = new Map<string, ProcurementBidItem[]>();
  if (requestIds.length > 0) {
    const { data: winningBids } = await supabase
      .from('procurement_bids')
      .select('id, request_id, items:procurement_bid_items(*)')
      .in('request_id', requestIds)
      .eq('is_winner', true);
    for (const wb of (winningBids ?? []) as unknown as { request_id: string; items: ProcurementBidItem[] }[]) {
      bidItemsByReq.set(wb.request_id, wb.items ?? []);
    }
  }

  return rows.map(r => ({
    delivery: r,
    request: r.request,
    lockedBidItems: bidItemsByReq.get(r.request_id) ?? [],
  }));
}

export async function submitGroundworkDeliveryVerification(input: {
  requestId: string;
  deliveryId: string;
  specMatch: boolean;
  qtyMatch: boolean;
  notes: string;
  photos: File[];
}): Promise<void> {
  const { data: userRes } = await supabase.auth.getUser();
  const uid = userRes.user?.id;
  if (!uid) throw new Error('Sign in required.');
  if (input.photos.length === 0) throw new Error('Snap at least one on-site verification photo.');

  const uploaded: string[] = [];
  for (const photo of input.photos) {
    uploaded.push(await uploadSupplierAsset('gw-verification', photo));
  }

  const now = new Date().toISOString();
  const aligned = input.specMatch && input.qtyMatch;

  const { error: dErr } = await supabase
    .from('procurement_deliveries')
    .update({
      gw_verifier_user_id: uid,
      gw_verified_at: now,
      gw_verification_photos: uploaded,
      gw_verification_notes: input.notes.trim() || null,
      gw_spec_match: input.specMatch,
      gw_qty_match: input.qtyMatch,
      status: aligned ? 'verified_aligned' : 'disputed',
      updated_at: now,
    })
    .eq('id', input.deliveryId);
  if (dErr) throw new Error(dErr.message);

  await supabase
    .from('procurement_requests')
    .update({
      status: aligned ? 'verified_ready_payout' : 'disputed',
      updated_at: now,
    })
    .eq('id', input.requestId);
}

// ── Moderated Messages ────────────────────────────────────────────────────────

export async function fetchProcurementMessages(requestId: string): Promise<ProcurementMessage[]> {
  const { data, error } = await supabase
    .from('procurement_messages')
    .select('*')
    .eq('request_id', requestId)
    .order('created_at', { ascending: true });
  if (error) throw new Error(error.message);
  return (data ?? []) as ProcurementMessage[];
}

export async function sendProcurementMessage(input: {
  requestId: string;
  senderRole: ProcurementMessage['sender_role'];
  senderName: string;
  visibility: ProcurementMessage['visibility'];
  body: string;
}): Promise<ProcurementMessage> {
  const { data: userRes } = await supabase.auth.getUser();
  const uid = userRes.user?.id;
  if (!uid) throw new Error('Sign in required.');

  const { data, error } = await supabase
    .from('procurement_messages')
    .insert({
      request_id: input.requestId,
      sender_user_id: uid,
      sender_role: input.senderRole,
      sender_name: input.senderName,
      visibility: input.visibility,
      body: input.body.trim(),
    })
    .select('*')
    .single();
  if (error || !data) throw new Error(error?.message || 'Could not send message.');
  return data as ProcurementMessage;
}
