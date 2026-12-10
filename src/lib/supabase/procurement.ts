import { supabase } from './client';
import { compressImageForUpload } from '@/lib/mobile/compress-image';
import {
  calculateOfferEconomics,
  calculateStageVerificationFee,
  DEFAULT_XAF_PER_USD,
  MAX_QUOTE_VALID_HOURS,
  type PayoutSplitMode,
} from '@/lib/procurement/economics';
import type { ProjectDocumentRow } from '@/types/project';
import type { ProjectTakeoffRow } from './takeoffs';

// =========================================================
// Groundwork Managed Materials Procurement — Main App Service Layer
// Framework v1.1 (Dec 2026)
// =========================================================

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

export type BoqReferenceMode = 'itemized' | 'project_boq_only' | 'takeoff_prefilled';

export interface ProcurementRequestRow {
  id: string;
  request_number: string;
  project_id: string | null;
  stage_id: string | null;
  source_document_id: string | null;
  source_takeoff_id: string | null;
  boq_reference_mode: BoqReferenceMode;
  created_by_user_id: string;
  created_by_role: 'homeowner' | 'contractor' | 'admin';
  homeowner_user_id: string | null;
  ops_owner_id: string | null;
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
}

export interface ProcurementRequestItemRow {
  id: string;
  request_id: string;
  category: string;
  item_name: string;
  preferred_spec: string | null;
  unit: string;
  quantity: number;
  indicative_unit_xaf: number;
  notes: string | null;
}

export interface ProcurementQuoteRow {
  id: string;
  quote_number: string;
  request_id: string;
  winning_bid_id: string;
  winning_supplier_id: string;
  seller_of_record_name: string;
  supplier_net_xaf: number;
  supplier_retail_xaf: number;
  local_market_estimate_xaf: number;
  market_benchmark_xaf: number;
  market_price_evidence_notes: string | null;
  market_price_evidence_url: string | null;
  verified_savings_pool_xaf: number;
  buyer_savings_share_xaf: number;
  groundwork_revenue_xaf: number;
  cap_applied: boolean;
  cap_pct: number;
  payout_split_mode: PayoutSplitMode;
  delivery_fee_xaf: number;
  taxes_xaf: number;
  optional_service_fee_xaf: number;
  buyer_total_xaf: number;
  fx_rate_xaf_per_usd: number;
  buyer_total_usd: number;
  valid_hours: number;
  expires_at: string;
  status: 'active' | 'accepted' | 'paid' | 'expired' | 'superseded';
  stage_verification_opted_in: boolean;
  exception_approval_note: string | null;
  locked_items_json: Array<{
    item_name: string;
    brand_name: string;
    grade_spec: string;
    unit: string;
    quantity: number;
  }>;
  tos_accepted_at: string | null;
  tos_accepted_by: string | null;
  funding_status: 'pending' | 'confirmed' | 'released_upfront' | 'settled';
  payment_method: 'ach' | 'wire' | 'sepa' | null;
  payment_rail: 'stripe_ach_wire' | 'bridge_virtual_account' | 'manual_wire';
  payment_reference: string | null;
  payment_confirmed_at: string | null;
  created_at: string;
}

export interface ProcurementDeliveryRow {
  id: string;
  request_id: string;
  quote_id: string;
  supplier_id: string;
  seller_invoice_number: string | null;
  seller_invoice_url: string | null;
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
  posted_to_project_ledger_at: string | null;
  status: 'awaiting_upfront' | 'preparing' | 'dispatched' | 'arrived_verifying' | 'verified_aligned' | 'disputed';
  created_at: string;
  updated_at: string;
}

export interface ProcurementRfqRow {
  id: string;
  request_id: string;
  supplier_id: string;
  status: 'open' | 'bid_submitted' | 'won' | 'not_selected' | 'closed';
  notes_to_supplier: string | null;
  due_at: string | null;
  sent_at: string;
}

export interface ProcurementBidRow {
  id: string;
  rfq_id: string;
  request_id: string;
  supplier_id: string;
  stock_confirmed: boolean;
  subtotal_net_xaf: number;
  delivery_fee_xaf: number;
  total_net_xaf: number;
  vat_included: boolean;
  lead_time_label: string;
  delivery_terms: string | null;
  warranty_terms: string | null;
  supplier_notes: string | null;
  is_winner: boolean;
  created_at: string;
  items?: Array<{
    id: string;
    item_name: string;
    brand_name: string;
    grade_spec: string;
    unit: string;
    quantity: number;
    unit_net_xaf: number;
    line_net_xaf: number;
  }>;
  supplier?: {
    id: string;
    business_name: string;
    city: string;
    phone: string | null;
    email: string | null;
  };
}

export interface ProcurementPayoutRow {
  id: string;
  request_id: string;
  quote_id: string;
  supplier_id: string;
  tranche: 'upfront_50' | 'final_50' | 'full_100';
  amount_xaf: number;
  rail: 'manual_xaf_bank' | 'yellow_card' | 'circle_cpn';
  bank_name: string | null;
  bank_rib_iban: string | null;
  transfer_reference: string | null;
  status: 'locked' | 'eligible' | 'processing' | 'paid';
  released_at: string | null;
}

export interface ProjectProcurementContext {
  id: string;
  name: string;
  city: string;
  location: string;
  homeownerId: string | null;
  stages: Array<{ id: string; name: string; status: string }>;
  boqDocuments: ProjectDocumentRow[];
  takeoffs: ProjectTakeoffRow[];
}

export interface SupplierCatalogItemLite {
  id: string;
  supplier_id: string;
  name: string;
  category: string;
  unit: string;
  price_xaf: number;
  updated_at: string;
}

export interface ApprovedSupplierWithMetrics {
  id: string;
  business_name: string;
  legal_name: string;
  city: string;
  categories: string[];
  phone: string | null;
  email: string | null;
  bank_name: string | null;
  bank_rib_iban: string | null;
  bank_verified: boolean;
  kyb_status: 'draft' | 'pending_review' | 'approved' | 'rejected' | 'suspended';
  rccm_number: string | null;
  niu_number: string | null;
  default_payout_split: PayoutSplitMode;
  totalDeliveries: number;
  alignedDeliveries: number;
  reliabilityPct: number | null;
  catalogItems: SupplierCatalogItemLite[];
}

export interface CatalogRetailMatchResult {
  matchedTotalXaf: number;
  matchedLines: number;
  totalLines: number;
  latestUpdatedAt: string | null;
}

/**
 * Matches a supplier's RFQ bid lines against that exact supplier's normal walk-in
 * store retail catalog (`supplier_products`) to compute the local benchmark total.
 */
export function estimateSupplierCatalogRetailXaf(
  bid: Pick<ProcurementBidRow, 'items' | 'subtotal_net_xaf'>,
  catalogItems: SupplierCatalogItemLite[],
): CatalogRetailMatchResult {
  const bidItems = bid.items ?? [];
  if (!bidItems.length || !catalogItems.length) {
    return { matchedTotalXaf: 0, matchedLines: 0, totalLines: bidItems.length, latestUpdatedAt: null };
  }

  let matchedTotalXaf = 0;
  let matchedLines = 0;
  let latestMs = 0;
  let latestUpdatedAt: string | null = null;

  for (const li of bidItems) {
    const tokens = `${li.item_name} ${li.brand_name} ${li.grade_spec}`
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter(tok => tok.length >= 3);

    let bestProduct: SupplierCatalogItemLite | null = null;
    let bestScore = 0;

    for (const prod of catalogItems) {
      const hay = `${prod.name} ${prod.category} ${prod.unit}`.toLowerCase();
      let score = 0;
      for (const tok of tokens) {
        if (hay.includes(tok)) score += 1;
      }
      if (score > bestScore) {
        bestScore = score;
        bestProduct = prod;
      }
    }

    if (bestProduct && bestScore > 0) {
      matchedTotalXaf += Math.round(bestProduct.price_xaf * li.quantity);
      matchedLines += 1;
      const ts = Date.parse(bestProduct.updated_at);
      if (Number.isFinite(ts) && ts > latestMs) {
        latestMs = ts;
        latestUpdatedAt = bestProduct.updated_at;
      }
    }
  }

  return {
    matchedTotalXaf,
    matchedLines,
    totalLines: bidItems.length,
    latestUpdatedAt,
  };
}

export interface VerifierLineCheck {
  item_name: string;
  expected_brand: string;
  expected_grade: string;
  ordered_qty: number;
  delivered_qty: number;
  brand_ok: boolean;
  grade_ok: boolean;
  unit: string;
}

export interface PilotKpiSnapshot {
  totalRequests: number;
  activeQuotes: number;
  acceptedOrFundedOrders: number;
  quoteToOrderConversionPct: number;
  avgBuyerSavingsPct: number;
  avgEffectiveTakeRatePct: number;
  supplierQuoteParticipationPct: number;
  active24hVerifications: number;
}

export function isProcurementTableMissing(error: unknown): boolean {
  const code = (error as { code?: string } | null)?.code;
  const msg = String((error as { message?: string } | null)?.message ?? '');
  return code === '42P01' || code === 'PGRST205' || msg.includes('procurement_requests');
}

// =========================================================
// 1. Project Vault BOQ & Take-Off Auto-Detection
// =========================================================

export async function fetchUserProjectsWithBoqSources(): Promise<ProjectProcurementContext[]> {
  const { data: projects, error } = await supabase
    .from('projects')
    .select('id, name, location, city, owner_id')
    .order('updated_at', { ascending: false })
    .limit(25);

  if (error || !projects?.length) return [];

  const projectIds = projects.map(p => p.id as string);

  const [stagesRes, docsRes, takeoffsRes] = await Promise.all([
    supabase
      .from('project_stages')
      .select('id, project_id, name, status, sort_order')
      .in('project_id', projectIds)
      .order('sort_order', { ascending: true }),
    supabase
      .from('project_documents')
      .select('*')
      .in('project_id', projectIds)
      .order('created_at', { ascending: false }),
    supabase
      .from('project_takeoffs')
      .select('*')
      .in('project_id', projectIds)
      .order('created_at', { ascending: false }),
  ]);

  const stagesByProject = new Map<string, Array<{ id: string; name: string; status: string }>>();
  for (const row of stagesRes.data ?? []) {
    const pid = row.project_id as string;
    const list = stagesByProject.get(pid) ?? [];
    list.push({ id: row.id as string, name: (row.name as string) ?? 'Stage', status: (row.status as string) ?? 'planned' });
    stagesByProject.set(pid, list);
  }

  const docsByProject = new Map<string, ProjectDocumentRow[]>();
  for (const doc of (docsRes.data ?? []) as ProjectDocumentRow[]) {
    const pid = doc.project_id;
    const list = docsByProject.get(pid) ?? [];
    const nameLower = doc.file_name.toLowerCase();
    const isLikelyBoq =
      doc.category === 'boq' ||
      doc.category === 'floor_plan' ||
      doc.category === 'other' ||
      nameLower.includes('boq') ||
      nameLower.includes('devis') ||
      nameLower.includes('quant') ||
      nameLower.endsWith('.xlsx') ||
      nameLower.endsWith('.xls') ||
      nameLower.endsWith('.csv') ||
      nameLower.endsWith('.pdf');
    if (isLikelyBoq) {
      if (doc.category === 'boq') list.unshift(doc);
      else list.push(doc);
    }
    docsByProject.set(pid, list);
  }

  const takeoffsByProject = new Map<string, ProjectTakeoffRow[]>();
  for (const t of (takeoffsRes.data ?? []) as ProjectTakeoffRow[]) {
    const list = takeoffsByProject.get(t.project_id) ?? [];
    list.push(t);
    takeoffsByProject.set(t.project_id, list);
  }

  return projects.map(p => {
    const pid = p.id as string;
    const locationStr = String(p.location ?? '');
    const cityStr = String(p.city ?? '').trim() || (locationStr.split(',')[0]?.trim() || 'Douala');
    return {
      id: pid,
      name: String(p.name ?? 'Untitled Project'),
      city: cityStr,
      location: locationStr,
      homeownerId: (p.owner_id as string | null) ?? null,
      stages: stagesByProject.get(pid) ?? [],
      boqDocuments: docsByProject.get(pid) ?? [],
      takeoffs: takeoffsByProject.get(pid) ?? [],
    };
  });
}

// =========================================================
// 2. Buyer & Contractor Request Creation & Tracking
// =========================================================

export interface CreateProcurementRequestInput {
  projectId: string | null;
  stageId: string | null;
  sourceDocumentId?: string | null;
  sourceTakeoffId?: string | null;
  boqReferenceMode: BoqReferenceMode;
  createdByUserId: string;
  createdByRole: 'homeowner' | 'contractor' | 'admin';
  homeownerUserId?: string | null;
  city: string;
  deliveryAddress: string;
  siteContactName?: string;
  siteContactPhone?: string;
  targetDeliveryDate?: string;
  boqFileUrl?: string | null;
  boqFileName?: string | null;
  notes?: string;
  items: Array<{
    category: string;
    item_name: string;
    preferred_spec?: string;
    unit: string;
    quantity: number;
    indicative_unit_xaf?: number;
    notes?: string;
  }>;
}

export async function createProcurementRequest(
  input: CreateProcurementRequestInput,
): Promise<ProcurementRequestRow> {
  const { data: req, error } = await supabase
    .from('procurement_requests')
    .insert({
      project_id: input.projectId,
      stage_id: input.stageId,
      source_document_id: input.sourceDocumentId ?? null,
      source_takeoff_id: input.sourceTakeoffId ?? null,
      boq_reference_mode: input.boqReferenceMode,
      created_by_user_id: input.createdByUserId,
      created_by_role: input.createdByRole,
      homeowner_user_id: input.homeownerUserId ?? (input.createdByRole === 'homeowner' ? input.createdByUserId : null),
      city: input.city,
      delivery_address: input.deliveryAddress,
      site_contact_name: input.siteContactName?.trim() || null,
      site_contact_phone: input.siteContactPhone?.trim() || null,
      target_delivery_date: input.targetDeliveryDate || null,
      boq_file_url: input.boqFileUrl ?? null,
      boq_file_name: input.boqFileName ?? null,
      notes: input.notes?.trim() || null,
      status: 'submitted',
    })
    .select('*')
    .single<ProcurementRequestRow>();

  if (error || !req) throw error ?? new Error('Failed to create material request');

  if (input.items.length > 0) {
    const rows = input.items.map(it => ({
      request_id: req.id,
      category: it.category || 'general',
      item_name: it.item_name.trim(),
      preferred_spec: it.preferred_spec?.trim() || null,
      unit: it.unit || 'unit',
      quantity: Math.max(1, Math.round(it.quantity)),
      indicative_unit_xaf: Math.max(0, Math.round(it.indicative_unit_xaf ?? 0)),
      notes: it.notes?.trim() || null,
    }));
    const { error: itemErr } = await supabase.from('procurement_request_items').insert(rows);
    if (itemErr) throw itemErr;
  }

  return req;
}

export async function uploadStandaloneBoqFile(userId: string, file: File): Promise<{ url: string; name: string }> {
  const prepared = await compressImageForUpload(file);
  const safe = prepared.name.replace(/[^a-zA-Z0-9._-]/g, '_');
  const path = `procurement-boq/${userId}/${Date.now()}_${safe}`;
  const { error } = await supabase.storage.from('documents').upload(path, prepared, { upsert: false });
  if (error) throw error;
  return { url: path, name: file.name };
}

export async function fetchMyProcurementRequests(): Promise<
  Array<ProcurementRequestRow & { itemCount: number; latestQuote: ProcurementQuoteRow | null }>
> {
  const { data: rows, error } = await supabase
    .from('procurement_requests')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(50);

  if (error) {
    if (isProcurementTableMissing(error)) return [];
    throw error;
  }
  const requests = (rows ?? []) as ProcurementRequestRow[];
  if (!requests.length) return [];

  const ids = requests.map(r => r.id);
  const [itemsRes, quotesRes] = await Promise.all([
    supabase.from('procurement_request_items').select('id, request_id').in('request_id', ids),
    supabase.from('procurement_quotes').select('*').in('request_id', ids).order('created_at', { ascending: false }),
  ]);

  const countMap = new Map<string, number>();
  for (const row of itemsRes.data ?? []) {
    const rid = row.request_id as string;
    countMap.set(rid, (countMap.get(rid) ?? 0) + 1);
  }

  const quoteMap = new Map<string, ProcurementQuoteRow>();
  for (const q of (quotesRes.data ?? []) as ProcurementQuoteRow[]) {
    if (!quoteMap.has(q.request_id)) quoteMap.set(q.request_id, q);
  }

  return requests.map(r => ({
    ...r,
    itemCount: countMap.get(r.id) ?? 0,
    latestQuote: quoteMap.get(r.id) ?? null,
  }));
}

export interface ProcurementRequestDetailBundle {
  request: ProcurementRequestRow;
  items: ProcurementRequestItemRow[];
  linkedDocument: { id: string; file_name: string; file_path: string; signedUrl: string | null } | null;
  quote: ProcurementQuoteRow | null;
  delivery: ProcurementDeliveryRow | null;
  projectName: string | null;
  stageName: string | null;
}

export async function fetchProcurementRequestDetail(
  requestId: string,
): Promise<ProcurementRequestDetailBundle | null> {
  const { data: request, error } = await supabase
    .from('procurement_requests')
    .select('*')
    .eq('id', requestId)
    .maybeSingle<ProcurementRequestRow>();

  if (error || !request) return null;

  const [itemsRes, quotesRes, deliveryRes, projectRes, stageRes, docRes] = await Promise.all([
    supabase.from('procurement_request_items').select('*').eq('request_id', requestId).order('created_at'),
    supabase
      .from('procurement_quotes')
      .select('*')
      .eq('request_id', requestId)
      .neq('status', 'superseded')
      .order('created_at', { ascending: false })
      .limit(1),
    supabase.from('procurement_deliveries').select('*').eq('request_id', requestId).maybeSingle<ProcurementDeliveryRow>(),
    request.project_id
      ? supabase.from('projects').select('name').eq('id', request.project_id).maybeSingle()
      : Promise.resolve({ data: null }),
    request.stage_id
      ? supabase.from('project_stages').select('name').eq('id', request.stage_id).maybeSingle()
      : Promise.resolve({ data: null }),
    request.source_document_id
      ? supabase
          .from('project_documents')
          .select('id, file_name, file_path')
          .eq('id', request.source_document_id)
          .maybeSingle()
      : Promise.resolve({ data: null }),
  ]);

  let linkedDocument: ProcurementRequestDetailBundle['linkedDocument'] = null;
  const docRow = docRes.data as { id: string; file_name: string; file_path: string } | null;
  if (docRow) {
    const { data: signed } = await supabase.storage.from('documents').createSignedUrl(docRow.file_path, 3600);
    linkedDocument = { ...docRow, signedUrl: signed?.signedUrl ?? null };
  } else if (request.boq_file_url) {
    const { data: signed } = await supabase.storage.from('documents').createSignedUrl(request.boq_file_url, 3600);
    linkedDocument = {
      id: 'uploaded',
      file_name: request.boq_file_name || 'Uploaded BOQ',
      file_path: request.boq_file_url,
      signedUrl: signed?.signedUrl ?? null,
    };
  }

  return {
    request,
    items: (itemsRes.data ?? []) as ProcurementRequestItemRow[],
    linkedDocument,
    quote: ((quotesRes.data ?? [])[0] as ProcurementQuoteRow | undefined) ?? null,
    delivery: deliveryRes.data ?? null,
    projectName: (projectRes.data as { name?: string } | null)?.name ?? null,
    stageName: (stageRes.data as { name?: string } | null)?.name ?? null,
  };
}

export async function approveBuyerOffer(params: {
  quote: ProcurementQuoteRow;
  userId: string;
  paymentMethod: 'ach' | 'wire' | 'sepa';
  optInStageVerification: boolean;
}): Promise<void> {
  const { quote, userId, paymentMethod, optInStageVerification } = params;
  const materialTotal = Number(quote.supplier_net_xaf) + Number(quote.groundwork_revenue_xaf);
  const optionalFee = optInStageVerification ? calculateStageVerificationFee(materialTotal) : 0;
  const updatedBuyerTotalXaf =
    materialTotal + Number(quote.delivery_fee_xaf) + Number(quote.taxes_xaf) + optionalFee;
  const fx = Number(quote.fx_rate_xaf_per_usd) || DEFAULT_XAF_PER_USD;
  const updatedBuyerTotalUsd = Math.round((updatedBuyerTotalXaf / fx) * 100) / 100;

  const { error: qErr } = await supabase
    .from('procurement_quotes')
    .update({
      status: 'accepted',
      stage_verification_opted_in: optInStageVerification,
      optional_service_fee_xaf: optionalFee,
      buyer_total_xaf: updatedBuyerTotalXaf,
      buyer_total_usd: updatedBuyerTotalUsd,
      payment_method: paymentMethod,
      payment_rail: 'manual_wire',
      tos_accepted_at: new Date().toISOString(),
      tos_accepted_by: userId,
    })
    .eq('id', quote.id);

  if (qErr) throw qErr;

  const { error: rErr } = await supabase
    .from('procurement_requests')
    .update({ status: 'awaiting_payment', updated_at: new Date().toISOString() })
    .eq('id', quote.request_id);

  if (rErr) throw rErr;
}

export async function confirmDeliveryByClient(
  deliveryId: string,
  requestId: string,
  userId: string,
  photoFiles: File[] = [],
): Promise<void> {
  const now = new Date().toISOString();
  const uploadedUrls: string[] = [];
  for (const rawFile of photoFiles) {
    try {
      const compressed = await compressImageForUpload(rawFile);
      const safe = compressed.name.replace(/[^a-zA-Z0-9._-]/g, '_');
      const path = `procurement-client/${deliveryId}/${Date.now()}_${safe}`;
      const { error: upErr } = await supabase.storage.from('documents').upload(path, compressed, { upsert: false });
      if (!upErr) {
        const { data: signed } = await supabase.storage.from('documents').createSignedUrl(path, 60 * 60 * 24 * 7);
        if (signed?.signedUrl) uploadedUrls.push(signed.signedUrl);
      }
    } catch {
      // Optional client photo upload must never block delivery sign-off
    }
  }

  const { error } = await supabase
    .from('procurement_deliveries')
    .update({
      client_confirmed_at: now,
      client_confirmed_by: userId,
      client_dispute_reason: null,
      status: 'verified_aligned',
      updated_at: now,
    })
    .eq('id', deliveryId);
  if (error) throw error;

  if (uploadedUrls.length > 0) {
    await supabase
      .from('procurement_messages')
      .insert({
        request_id: requestId,
        sender_user_id: userId,
        sender_role: 'homeowner',
        visibility: 'all',
        body: `Pool 3 Homeowner/Contractor On-Site Verification (Brand ✓ · Grade ✓ · Count ✓) with ${uploadedUrls.length} photo(s): ${uploadedUrls.join(' ')}`,
      })
      .then(() => {}, () => {});
  }

  const { data: qRow } = await supabase
    .from('procurement_quotes')
    .select('payout_split_mode')
    .eq('request_id', requestId)
    .neq('status', 'superseded')
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  const isUpfront100 = (qRow as { payout_split_mode?: string } | null)?.payout_split_mode === '100_upfront';

  if (isUpfront100) {
    await supabase
      .from('procurement_deliveries')
      .update({ posted_to_project_ledger_at: now, updated_at: now })
      .eq('id', deliveryId);
    await supabase
      .from('procurement_requests')
      .update({ status: 'completed', updated_at: now })
      .eq('id', requestId);
    await postCompletedOrderToProjectVault({ requestId, actorUserId: userId }).catch(() => {});
  } else {
    await supabase
      .from('procurement_requests')
      .update({ status: 'verified_ready_payout', updated_at: now })
      .eq('id', requestId);
  }
}

export async function flagDeliveryDiscrepancyByClient(
  deliveryId: string,
  requestId: string,
  reason: string,
): Promise<void> {
  const now = new Date().toISOString();
  const { error } = await supabase
    .from('procurement_deliveries')
    .update({
      client_dispute_reason: reason.trim(),
      status: 'disputed',
      updated_at: now,
    })
    .eq('id', deliveryId);
  if (error) throw error;

  await supabase
    .from('procurement_requests')
    .update({ status: 'disputed', updated_at: now })
    .eq('id', requestId);
}

// =========================================================
// 3. Admin Procurement Operations Desk
// =========================================================

export interface AdminProcurementRecord {
  request: ProcurementRequestRow;
  items: ProcurementRequestItemRow[];
  rfqs: ProcurementRfqRow[];
  bids: ProcurementBidRow[];
  quote: ProcurementQuoteRow | null;
  delivery: ProcurementDeliveryRow | null;
  payouts: ProcurementPayoutRow[];
  projectName: string | null;
  linkedDocName: string | null;
  linkedDocPath: string | null;
}

export async function fetchAdminProcurementWorkspace(): Promise<{
  records: AdminProcurementRecord[];
  suppliers: ApprovedSupplierWithMetrics[];
  allSuppliers: ApprovedSupplierWithMetrics[];
  kpis: PilotKpiSnapshot;
}> {
  const [reqRes, supRes, catalogRes, delHistoryRes] = await Promise.all([
    supabase.from('procurement_requests').select('*').order('created_at', { ascending: false }).limit(80),
    supabase
      .from('suppliers')
      .select(
        'id, legal_name, trade_name, primary_category, city, contact_phone, contact_email, bank_name, bank_rib_iban, bank_verified, kyb_status, rccm_number, niu_number, default_payout_split',
      )
      .order('legal_name'),
    supabase
      .from('supplier_products')
      .select('id, supplier_id, name, category, unit, price_xaf, updated_at')
      .eq('is_active', true),
    supabase.from('procurement_deliveries').select('supplier_id, status, gw_spec_match, gw_qty_match'),
  ]);

  if (reqRes.error) {
    if (isProcurementTableMissing(reqRes.error)) {
      return {
        records: [],
        suppliers: [],
        allSuppliers: [],
        kpis: {
          totalRequests: 0,
          activeQuotes: 0,
          acceptedOrFundedOrders: 0,
          quoteToOrderConversionPct: 0,
          avgBuyerSavingsPct: 0,
          avgEffectiveTakeRatePct: 0,
          supplierQuoteParticipationPct: 0,
          active24hVerifications: 0,
        },
      };
    }
    throw reqRes.error;
  }

  const requests = (reqRes.data ?? []) as ProcurementRequestRow[];
  const reqIds = requests.map(r => r.id);

  // Build supplier reliability map from completed deliveries
  const supStats = new Map<string, { total: number; aligned: number }>();
  for (const d of delHistoryRes.data ?? []) {
    const sid = d.supplier_id as string;
    const entry = supStats.get(sid) ?? { total: 0, aligned: 0 };
    if (d.status === 'verified_aligned' || d.status === 'disputed') {
      entry.total += 1;
      if (d.status === 'verified_aligned' && d.gw_spec_match !== false && d.gw_qty_match !== false) {
        entry.aligned += 1;
      }
    }
    supStats.set(sid, entry);
  }

  const catalogBySupplier = new Map<string, SupplierCatalogItemLite[]>();
  for (const prod of (catalogRes.data ?? []) as SupplierCatalogItemLite[]) {
    const list = catalogBySupplier.get(prod.supplier_id) ?? [];
    list.push({
      id: prod.id,
      supplier_id: prod.supplier_id,
      name: String(prod.name ?? ''),
      category: String(prod.category ?? 'general'),
      unit: String(prod.unit ?? 'unit'),
      price_xaf: Number(prod.price_xaf ?? 0),
      updated_at: String(prod.updated_at ?? ''),
    });
    catalogBySupplier.set(prod.supplier_id, list);
  }

  const allSuppliers: ApprovedSupplierWithMetrics[] = (supRes.data ?? []).map(s => {
    const st = supStats.get(s.id as string) ?? { total: 0, aligned: 0 };
    const legalName = String(s.legal_name ?? '');
    const tradeName = String(s.trade_name ?? '').trim();
    return {
      id: s.id as string,
      business_name: tradeName || legalName || 'Supplier',
      legal_name: legalName,
      city: String(s.city ?? 'Douala'),
      categories: s.primary_category ? [String(s.primary_category)] : [],
      phone: (s.contact_phone as string | null) ?? null,
      email: (s.contact_email as string | null) ?? null,
      bank_name: (s.bank_name as string | null) ?? null,
      bank_rib_iban: (s.bank_rib_iban as string | null) ?? null,
      bank_verified: Boolean(s.bank_verified),
      kyb_status: (s.kyb_status as ApprovedSupplierWithMetrics['kyb_status']) ?? 'draft',
      rccm_number: (s.rccm_number as string | null) ?? null,
      niu_number: (s.niu_number as string | null) ?? null,
      default_payout_split: (s.default_payout_split as PayoutSplitMode | null) ?? '50_50',
      totalDeliveries: st.total,
      alignedDeliveries: st.aligned,
      reliabilityPct: st.total > 0 ? Math.round((st.aligned / st.total) * 100) : null,
      catalogItems: catalogBySupplier.get(s.id as string) ?? [],
    };
  });

  const suppliers = allSuppliers.filter(s => s.kyb_status === 'approved');

  if (!reqIds.length) {
    return {
      records: [],
      suppliers,
      allSuppliers,
      kpis: {
        totalRequests: 0,
        activeQuotes: 0,
        acceptedOrFundedOrders: 0,
        quoteToOrderConversionPct: 0,
        avgBuyerSavingsPct: 0,
        avgEffectiveTakeRatePct: 0,
        supplierQuoteParticipationPct: 0,
        active24hVerifications: 0,
      },
    };
  }

  const projectIds = [...new Set(requests.map(r => r.project_id).filter(Boolean) as string[])];
  const docIds = [...new Set(requests.map(r => r.source_document_id).filter(Boolean) as string[])];

  const [itemsRes, rfqsRes, bidsRes, bidItemsRes, quotesRes, delRes, payoutsRes, projectsRes, docsRes] =
    await Promise.all([
      supabase.from('procurement_request_items').select('*').in('request_id', reqIds),
      supabase.from('procurement_rfqs').select('*').in('request_id', reqIds),
      supabase.from('procurement_bids').select('*').in('request_id', reqIds).order('total_net_xaf'),
      supabase.from('procurement_bid_items').select('*'),
      supabase
        .from('procurement_quotes')
        .select('*')
        .in('request_id', reqIds)
        .neq('status', 'superseded')
        .order('created_at', { ascending: false }),
      supabase.from('procurement_deliveries').select('*').in('request_id', reqIds),
      supabase.from('procurement_payouts').select('*').in('request_id', reqIds),
      projectIds.length
        ? supabase.from('projects').select('id, name').in('id', projectIds)
        : Promise.resolve({ data: [] }),
      docIds.length
        ? supabase.from('project_documents').select('id, file_name, file_path').in('id', docIds)
        : Promise.resolve({ data: [] }),
    ]);

  const supplierMap = new Map(allSuppliers.map(s => [s.id, s]));
  const projectMap = new Map((projectsRes.data ?? []).map(p => [p.id as string, p.name as string]));
  const docMap = new Map(
    (docsRes.data ?? []).map(d => [d.id as string, { name: d.file_name as string, path: d.file_path as string }]),
  );

  const bidItemsByBid = new Map<string, NonNullable<ProcurementBidRow['items']>>();
  for (const bi of bidItemsRes.data ?? []) {
    const bidId = bi.bid_id as string;
    const list = bidItemsByBid.get(bidId) ?? [];
    list.push({
      id: bi.id as string,
      item_name: bi.item_name as string,
      brand_name: bi.brand_name as string,
      grade_spec: bi.grade_spec as string,
      unit: bi.unit as string,
      quantity: Number(bi.quantity),
      unit_net_xaf: Number(bi.unit_net_xaf),
      line_net_xaf: Number(bi.line_net_xaf),
    });
    bidItemsByBid.set(bidId, list);
  }

  const allRfqs = (rfqsRes.data ?? []) as ProcurementRfqRow[];
  const allQuotes = (quotesRes.data ?? []) as ProcurementQuoteRow[];
  const allDeliveries = (delRes.data ?? []) as ProcurementDeliveryRow[];

  const records: AdminProcurementRecord[] = requests.map(request => {
    const items = ((itemsRes.data ?? []) as ProcurementRequestItemRow[]).filter(i => i.request_id === request.id);
    const rfqs = allRfqs.filter(r => r.request_id === request.id);
    const bids = ((bidsRes.data ?? []) as ProcurementBidRow[])
      .filter(b => b.request_id === request.id)
      .map(b => ({
        ...b,
        items: bidItemsByBid.get(b.id) ?? [],
        supplier: supplierMap.get(b.supplier_id)
          ? {
              id: supplierMap.get(b.supplier_id)!.id,
              business_name: supplierMap.get(b.supplier_id)!.business_name,
              city: supplierMap.get(b.supplier_id)!.city,
              phone: supplierMap.get(b.supplier_id)!.phone,
              email: supplierMap.get(b.supplier_id)!.email,
            }
          : undefined,
      }));
    const quote = allQuotes.find(q => q.request_id === request.id) ?? null;
    const delivery = allDeliveries.find(d => d.request_id === request.id) ?? null;
    const payouts = ((payoutsRes.data ?? []) as ProcurementPayoutRow[]).filter(p => p.request_id === request.id);
    const linkedDoc = request.source_document_id ? docMap.get(request.source_document_id) : null;

    return {
      request,
      items,
      rfqs,
      bids,
      quote,
      delivery,
      payouts,
      projectName: request.project_id ? projectMap.get(request.project_id) ?? null : null,
      linkedDocName: linkedDoc?.name ?? request.boq_file_name ?? null,
      linkedDocPath: linkedDoc?.path ?? request.boq_file_url ?? null,
    };
  });

  // Compute §7.3 Pilot Metrics KPIs
  const totalQuotes = allQuotes.length;
  const acceptedOrFundedOrders = allQuotes.filter(q => q.status === 'accepted' || q.status === 'paid').length;
  const quoteToOrderConversionPct = totalQuotes > 0 ? Math.round((acceptedOrFundedOrders / totalQuotes) * 100) : 0;

  const savingsRates = allQuotes
    .filter(q => Number(q.market_benchmark_xaf) > 0)
    .map(q => (Number(q.buyer_savings_share_xaf) / Number(q.market_benchmark_xaf)) * 100);
  const avgBuyerSavingsPct =
    savingsRates.length > 0
      ? Math.round((savingsRates.reduce((a, b) => a + b, 0) / savingsRates.length) * 10) / 10
      : 0;

  const takeRates = allQuotes
    .filter(q => Number(q.supplier_net_xaf) > 0)
    .map(q => (Number(q.groundwork_revenue_xaf) / Number(q.supplier_net_xaf)) * 100);
  const avgEffectiveTakeRatePct =
    takeRates.length > 0
      ? Math.round((takeRates.reduce((a, b) => a + b, 0) / takeRates.length) * 100) / 100
      : 0;

  const respondedRfqs = allRfqs.filter(r => r.status === 'bid_submitted' || r.status === 'won' || r.status === 'not_selected').length;
  const supplierQuoteParticipationPct =
    allRfqs.length > 0 ? Math.round((respondedRfqs / allRfqs.length) * 100) : 0;

  const active24hVerifications = allDeliveries.filter(d => d.status === 'arrived_verifying').length;

  return {
    records,
    suppliers,
    allSuppliers,
    kpis: {
      totalRequests: requests.length,
      activeQuotes: allQuotes.filter(q => q.status === 'active').length,
      acceptedOrFundedOrders,
      quoteToOrderConversionPct,
      avgBuyerSavingsPct,
      avgEffectiveTakeRatePct,
      supplierQuoteParticipationPct,
      active24hVerifications,
    },
  };
}

export async function addStandardizedRequestItem(params: {
  requestId: string;
  category: string;
  item_name: string;
  preferred_spec: string;
  unit: string;
  quantity: number;
  indicative_unit_xaf: number;
}): Promise<void> {
  const { error } = await supabase.from('procurement_request_items').insert({
    request_id: params.requestId,
    category: params.category || 'general',
    item_name: params.item_name.trim(),
    preferred_spec: params.preferred_spec.trim() || null,
    unit: params.unit || 'unit',
    quantity: Math.max(1, Math.round(params.quantity)),
    indicative_unit_xaf: Math.max(0, Math.round(params.indicative_unit_xaf)),
  });
  if (error) throw error;

  await supabase
    .from('procurement_requests')
    .update({ status: 'standardizing', updated_at: new Date().toISOString() })
    .eq('id', params.requestId)
    .eq('status', 'submitted');
}

export async function dispatchRfqsToSuppliers(params: {
  requestId: string;
  supplierIds: string[];
  notesToSupplier: string;
  dueHours?: number;
  opsOwnerId: string;
}): Promise<void> {
  const dueAt = new Date(Date.now() + (params.dueHours ?? 24) * 3_600_000).toISOString();
  const rows = params.supplierIds.map(sid => ({
    request_id: params.requestId,
    supplier_id: sid,
    status: 'open',
    notes_to_supplier: params.notesToSupplier.trim() || null,
    due_at: dueAt,
  }));

  const { error } = await supabase
    .from('procurement_rfqs')
    .upsert(rows, { onConflict: 'request_id,supplier_id' });
  if (error) throw error;

  await supabase
    .from('procurement_requests')
    .update({
      status: 'sourcing_bids',
      ops_owner_id: params.opsOwnerId,
      updated_at: new Date().toISOString(),
    })
    .eq('id', params.requestId);
}

/**
 * Dec 9 Alignment: Allows Groundwork Ops to fulfill material requests even before
 * a supplier formally completes self-onboarding (e.g. informal sand/gravel quarries
 * or Tier-1 distributors negotiated via phone/WhatsApp). Defaults to 100% upfront terms.
 */
export async function recordOffPlatformSupplierBid(params: {
  requestId: string;
  city: string;
  supplierName: string;
  supplierPhone?: string;
  brandName: string;
  gradeSpec: string;
  subtotalNetXaf: number;
  deliveryFeeXaf: number;
  leadTimeLabel?: string;
  notes?: string;
  requestItems: ProcurementRequestItemRow[];
  opsOwnerId: string;
}): Promise<{ supplierId: string; bidId: string }> {
  const cleanName = params.supplierName.trim();
  if (!cleanName) throw new Error('Enter supplier name');
  const netXaf = Math.max(1, Math.round(params.subtotalNetXaf));
  const deliveryXaf = Math.max(0, Math.round(params.deliveryFeeXaf || 0));

  // Reuse existing supplier row by legal_name if present, else create lightweight concierge record
  const { data: existingSup } = await supabase
    .from('suppliers')
    .select('id')
    .ilike('legal_name', cleanName)
    .limit(1)
    .maybeSingle();

  let supplierId = (existingSup as { id: string } | null)?.id ?? '';
  if (!supplierId) {
    const { data: createdSup, error: supErr } = await supabase
      .from('suppliers')
      .insert({
        legal_name: cleanName,
        trade_name: cleanName,
        city: params.city.trim() || 'Douala',
        primary_category: 'general',
        contact_phone: params.supplierPhone?.trim() || null,
        kyb_status: 'pending_review',
        default_payout_split: '100_upfront',
      })
      .select('id')
      .single();
    if (supErr || !createdSup) throw supErr ?? new Error('Could not create off-platform supplier record');
    supplierId = (createdSup as { id: string }).id;
  }

  // Upsert RFQ row for this request + supplier
  const { data: rfq, error: rfqErr } = await supabase
    .from('procurement_rfqs')
    .upsert(
      {
        request_id: params.requestId,
        supplier_id: supplierId,
        status: 'bid_submitted',
        notes_to_supplier: 'Off-platform concierge quote logged by Groundwork Ops',
      },
      { onConflict: 'request_id,supplier_id' },
    )
    .select('id')
    .single();
  if (rfqErr || !rfq) throw rfqErr ?? new Error('Could not create RFQ link');
  const rfqId = (rfq as { id: string }).id;

  const { data: bid, error: bidErr } = await supabase
    .from('procurement_bids')
    .insert({
      rfq_id: rfqId,
      request_id: params.requestId,
      supplier_id: supplierId,
      submitted_by_user_id: params.opsOwnerId,
      subtotal_net_xaf: netXaf,
      delivery_fee_xaf: deliveryXaf,
      total_net_xaf: netXaf + deliveryXaf,
      lead_time_label: params.leadTimeLabel?.trim() || '24–48h',
      stock_confirmed: true,
      supplier_notes: params.notes?.trim() || 'Unpartnered / on-demand supplier quote (100% upfront default)',
    })
    .select('id')
    .single();
  if (bidErr || !bid) throw bidErr ?? new Error('Could not save off-platform supplier quote');
  const bidId = (bid as { id: string }).id;

  const lineSource = params.requestItems.length > 0
    ? params.requestItems
    : [{ id: null as unknown as string, item_name: 'Stage Material Lot', unit: 'lot', quantity: 1 }];

  const perLineNet = Math.max(1, Math.round(netXaf / lineSource.length));
  const bidItems = lineSource.map((it, idx) => {
    const qty = Math.max(1, Number(it.quantity) || 1);
    const lineNet = idx === lineSource.length - 1 ? Math.max(1, netXaf - perLineNet * (lineSource.length - 1)) : perLineNet;
    return {
      bid_id: bidId,
      request_item_id: it.id || null,
      item_name: it.item_name,
      brand_name: params.brandName.trim() || cleanName,
      grade_spec: params.gradeSpec.trim() || 'Verified Spec',
      unit: it.unit || 'unit',
      quantity: qty,
      unit_net_xaf: Math.max(1, Math.round(lineNet / qty)),
      line_net_xaf: lineNet,
    };
  });

  await supabase.from('procurement_bid_items').insert(bidItems);

  await supabase
    .from('procurement_requests')
    .update({
      status: 'sourcing_bids',
      ops_owner_id: params.opsOwnerId,
      updated_at: new Date().toISOString(),
    })
    .eq('id', params.requestId);

  return { supplierId, bidId };
}

export async function publishBuyerOffer(params: {
  requestId: string;
  bid: ProcurementBidRow;
  sellerOfRecordName: string;
  supplierRetailXaf: number;
  localMarketEstimateXaf: number;
  marketEvidenceNotes: string;
  marketEvidenceUrl?: string;
  taxesXaf?: number;
  applyCap?: boolean;
  payoutSplitMode?: PayoutSplitMode;
  validHours?: number;
  fxRateXafPerUsd?: number;
  adminUserId: string;
}): Promise<ProcurementQuoteRow> {
  const econ = calculateOfferEconomics({
    supplierNetXaf: Number(params.bid.subtotal_net_xaf),
    supplierRetailXaf: params.supplierRetailXaf,
    localMarketEstimateXaf: params.localMarketEstimateXaf,
    marketBenchmarkXaf: params.supplierRetailXaf,
    deliveryFeeXaf: Number(params.bid.delivery_fee_xaf),
    taxesXaf: params.taxesXaf ?? 0,
    applyCap: params.applyCap ?? false,
    payoutSplitMode: params.payoutSplitMode ?? '50_50',
    fxRateXafPerUsd: params.fxRateXafPerUsd ?? DEFAULT_XAF_PER_USD,
  });

  // Mark previous quotes superseded
  await supabase
    .from('procurement_quotes')
    .update({ status: 'superseded' })
    .eq('request_id', params.requestId)
    .in('status', ['active']);

  // Mark winning bid & RFQs
  await supabase.from('procurement_bids').update({ is_winner: false }).eq('request_id', params.requestId);
  await supabase.from('procurement_bids').update({ is_winner: true }).eq('id', params.bid.id);
  await supabase
    .from('procurement_rfqs')
    .update({ status: 'not_selected' })
    .eq('request_id', params.requestId)
    .neq('id', params.bid.rfq_id);
  await supabase.from('procurement_rfqs').update({ status: 'won' }).eq('id', params.bid.rfq_id);

  // Dec 7 alignment: hard 48-hour maximum validity
  const validHours = Math.min(MAX_QUOTE_VALID_HOURS, Math.max(12, params.validHours ?? MAX_QUOTE_VALID_HOURS));
  const expiresAt = new Date(Date.now() + validHours * 3_600_000).toISOString();

  const lockedItems = (params.bid.items ?? []).map(it => ({
    item_name: it.item_name,
    brand_name: it.brand_name,
    grade_spec: it.grade_spec,
    unit: it.unit,
    quantity: it.quantity,
  }));

  const { data: quote, error } = await supabase
    .from('procurement_quotes')
    .insert({
      request_id: params.requestId,
      winning_bid_id: params.bid.id,
      winning_supplier_id: params.bid.supplier_id,
      seller_of_record_name: params.sellerOfRecordName,
      supplier_net_xaf: econ.supplierNetXaf,
      supplier_retail_xaf: econ.supplierRetailXaf,
      local_market_estimate_xaf: econ.localMarketEstimateXaf,
      market_benchmark_xaf: econ.supplierRetailXaf,
      market_price_evidence_notes: params.marketEvidenceNotes.trim() || null,
      market_price_evidence_url: params.marketEvidenceUrl?.trim() || null,
      verified_savings_pool_xaf: econ.verifiedSavingsPoolXaf,
      buyer_savings_share_xaf: econ.buyerSavingsShareXaf,
      groundwork_revenue_xaf: econ.groundworkRevenueXaf,
      cap_applied: econ.capApplied,
      cap_pct: econ.capPct,
      payout_split_mode: econ.payoutSplitMode,
      delivery_fee_xaf: econ.deliveryFeeXaf,
      taxes_xaf: econ.taxesXaf,
      optional_service_fee_xaf: 0,
      buyer_total_xaf: econ.buyerTotalXaf,
      fx_rate_xaf_per_usd: params.fxRateXafPerUsd ?? DEFAULT_XAF_PER_USD,
      buyer_total_usd: econ.buyerTotalUsd,
      valid_hours: validHours,
      expires_at: expiresAt,
      status: 'active',
      locked_items_json: lockedItems,
      funding_status: 'pending',
      payment_rail: 'manual_wire',
      created_by: params.adminUserId,
    })
    .select('*')
    .single<ProcurementQuoteRow>();

  if (error || !quote) throw error ?? new Error('Failed to publish buyer offer');

  await supabase
    .from('procurement_requests')
    .update({ status: 'quote_ready', updated_at: new Date().toISOString() })
    .eq('id', params.requestId);

  return quote;
}

export async function confirmManualFundingAndCreateSettlementPlan(params: {
  quote: ProcurementQuoteRow;
  supplier: ApprovedSupplierWithMetrics | undefined;
  paymentReference: string;
  adminUserId: string;
}): Promise<void> {
  const now = new Date().toISOString();
  const { quote, supplier, paymentReference, adminUserId } = params;

  const { error: qErr } = await supabase
    .from('procurement_quotes')
    .update({
      status: 'paid',
      funding_status: 'confirmed',
      payment_reference: paymentReference.trim() || `MANUAL-FUND-${Date.now()}`,
      payment_confirmed_at: now,
      payment_confirmed_by: adminUserId,
    })
    .eq('id', quote.id);
  if (qErr) throw qErr;

  await supabase
    .from('procurement_requests')
    .update({ status: 'paid_100', updated_at: now })
    .eq('id', quote.request_id);

  // Create delivery tracking row
  await supabase.from('procurement_deliveries').upsert(
    {
      request_id: quote.request_id,
      quote_id: quote.id,
      supplier_id: quote.winning_supplier_id,
      status: 'awaiting_upfront',
    },
    { onConflict: 'request_id' },
  );

  // Create supplier corporate bank settlement tranche(s): 50/50 default or 100% upfront for Tier-1 distributors
  const supplierTotal = Number(quote.supplier_net_xaf) + Number(quote.delivery_fee_xaf);
  const splitMode: PayoutSplitMode = quote.payout_split_mode ?? supplier?.default_payout_split ?? '50_50';

  if (splitMode === '100_upfront') {
    await supabase.from('procurement_payouts').upsert(
      [
        {
          request_id: quote.request_id,
          quote_id: quote.id,
          supplier_id: quote.winning_supplier_id,
          tranche: 'full_100',
          amount_xaf: supplierTotal,
          rail: 'manual_xaf_bank',
          bank_name: supplier?.bank_name ?? null,
          bank_rib_iban: supplier?.bank_rib_iban ?? null,
          status: 'eligible',
        },
      ],
      { onConflict: 'quote_id,tranche' },
    );
  } else {
    const upfront50 = Math.round(supplierTotal * 0.5);
    const final50 = Math.max(1, supplierTotal - upfront50);

    await supabase.from('procurement_payouts').upsert(
      [
        {
          request_id: quote.request_id,
          quote_id: quote.id,
          supplier_id: quote.winning_supplier_id,
          tranche: 'upfront_50',
          amount_xaf: upfront50,
          rail: 'manual_xaf_bank',
          bank_name: supplier?.bank_name ?? null,
          bank_rib_iban: supplier?.bank_rib_iban ?? null,
          status: 'eligible',
        },
        {
          request_id: quote.request_id,
          quote_id: quote.id,
          supplier_id: quote.winning_supplier_id,
          tranche: 'final_50',
          amount_xaf: final50,
          rail: 'manual_xaf_bank',
          bank_name: supplier?.bank_name ?? null,
          bank_rib_iban: supplier?.bank_rib_iban ?? null,
          status: 'locked',
        },
      ],
      { onConflict: 'quote_id,tranche' },
    );
  }
}

/**
 * Posts a closed procurement order's Seller-of-Record invoice & delivery verification summary
 * directly into the project's Document Vault (`project_documents`, category: 'invoice')
 * so it is permanently visible on the Project Detail -> Documents tab.
 */
async function postCompletedOrderToProjectVault(params: {
  requestId: string;
  actorUserId: string;
}): Promise<void> {
  const [reqRes, quoteRes, delRes] = await Promise.all([
    supabase
      .from('procurement_requests')
      .select('id, request_number, project_id, city, delivery_address')
      .eq('id', params.requestId)
      .maybeSingle(),
    supabase
      .from('procurement_quotes')
      .select(
        'quote_number, seller_of_record_name, supplier_retail_xaf, buyer_total_xaf, buyer_savings_share_xaf, locked_items_json',
      )
      .eq('request_id', params.requestId)
      .neq('status', 'superseded')
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle(),
    supabase
      .from('procurement_deliveries')
      .select('seller_invoice_number, seller_invoice_url, driver_name, truck_plate, gw_verified_at, client_confirmed_at')
      .eq('request_id', params.requestId)
      .maybeSingle(),
  ]);

  const req = reqRes.data as { id: string; request_number: string; project_id: string | null; city: string; delivery_address: string } | null;
  if (!req?.project_id) return;

  const quote = quoteRes.data as {
    quote_number: string;
    seller_of_record_name: string;
    supplier_retail_xaf: number;
    buyer_total_xaf: number;
    buyer_savings_share_xaf: number;
    locked_items_json: Array<{ item_name: string; brand_name: string; grade_spec: string; quantity: number; unit: string }>;
  } | null;
  const del = delRes.data as {
    seller_invoice_number: string | null;
    seller_invoice_url: string | null;
    driver_name: string | null;
    truck_plate: string | null;
    gw_verified_at: string | null;
    client_confirmed_at: string | null;
  } | null;

  const linesText = (quote?.locked_items_json ?? [])
    .map(i => `  - ${i.item_name} (${i.brand_name} · ${i.grade_spec}) x ${i.quantity} ${i.unit}`)
    .join('\n');

  const summaryContent = [
    `GROUNDWORK MANAGED MATERIALS — PROJECT LEDGER RECORD`,
    `====================================================`,
    `Request Number:       ${req.request_number}`,
    `Quote Number:         ${quote?.quote_number ?? 'N/A'}`,
    `Seller of Record:     ${quote?.seller_of_record_name ?? 'Approved Partner Supplier'}`,
    `Seller Invoice #:     ${del?.seller_invoice_number ?? 'Attached on delivery'}`,
    `Seller Invoice URL:   ${del?.seller_invoice_url ?? 'N/A'}`,
    `Delivery Site:        ${req.city} — ${req.delivery_address}`,
    `Driver / Truck:       ${del?.driver_name ?? 'N/A'} (${del?.truck_plate ?? 'N/A'})`,
    `Supplier Retail Ref:  ${Number(quote?.supplier_retail_xaf ?? 0).toLocaleString()} XAF`,
    `Buyer Total Paid:     ${Number(quote?.buyer_total_xaf ?? 0).toLocaleString()} XAF`,
    `Buyer Savings (70%):  ${Number(quote?.buyer_savings_share_xaf ?? 0).toLocaleString()} XAF`,
    `Verifier Sign-Off:    ${del?.gw_verified_at ?? 'Completed'}`,
    `Client Confirmation:  ${del?.client_confirmed_at ?? '24h window cleared'}`,
    ``,
    `Verified Items:`,
    linesText || '  (See linked BOQ)',
  ].join('\n');

  const fileName = `Materials_Ledger_${req.request_number}.txt`;
  const path = `${req.project_id}/${Date.now()}_${fileName}`;
  const blob = new Blob([summaryContent], { type: 'text/plain;charset=utf-8' });

  const { error: upErr } = await supabase.storage.from('documents').upload(path, blob, {
    contentType: 'text/plain',
    upsert: false,
  });
  if (upErr) return;

  await supabase.from('project_documents').insert({
    project_id: req.project_id,
    file_name: fileName,
    file_path: path,
    file_size: blob.size,
    mime_type: 'text/plain',
    uploaded_by: params.actorUserId,
    category: 'invoice',
  });
}

export async function updateSupplierKybFromAdmin(params: {
  supplierId: string;
  kybStatus?: ApprovedSupplierWithMetrics['kyb_status'];
  defaultPayoutSplit?: PayoutSplitMode;
  bankVerified?: boolean;
  adminUserId: string;
}): Promise<void> {
  const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (params.kybStatus) {
    patch.kyb_status = params.kybStatus;
    if (params.kybStatus === 'approved') {
      patch.approved_by = params.adminUserId;
      patch.approved_at = new Date().toISOString();
    }
  }
  if (params.defaultPayoutSplit) patch.default_payout_split = params.defaultPayoutSplit;
  if (typeof params.bankVerified === 'boolean') patch.bank_verified = params.bankVerified;

  const { error } = await supabase.from('suppliers').update(patch).eq('id', params.supplierId);
  if (error) throw error;
}

export async function markSupplierPayoutPaid(params: {
  payout: ProcurementPayoutRow;
  transferReference: string;
  adminUserId: string;
}): Promise<void> {
  const now = new Date().toISOString();
  const { payout, transferReference, adminUserId } = params;

  const { error } = await supabase
    .from('procurement_payouts')
    .update({
      status: 'paid',
      transfer_reference: transferReference.trim() || `XAF-BANK-${Date.now()}`,
      released_by: adminUserId,
      released_at: now,
    })
    .eq('id', payout.id);
  if (error) throw error;

  if (payout.tranche === 'upfront_50' || payout.tranche === 'full_100') {
    await supabase
      .from('procurement_quotes')
      .update({ funding_status: payout.tranche === 'full_100' ? 'settled' : 'released_upfront' })
      .eq('id', payout.quote_id);
    await supabase
      .from('procurement_requests')
      .update({ status: 'upfront_50_paid', updated_at: now })
      .eq('id', payout.request_id);
    await supabase
      .from('procurement_deliveries')
      .update({ status: 'preparing', updated_at: now })
      .eq('request_id', payout.request_id);
  } else {
    await supabase
      .from('procurement_quotes')
      .update({ funding_status: 'settled' })
      .eq('id', payout.quote_id);
    await supabase
      .from('procurement_requests')
      .update({ status: 'completed', updated_at: now })
      .eq('id', payout.request_id);
    await supabase
      .from('procurement_deliveries')
      .update({ posted_to_project_ledger_at: now, updated_at: now })
      .eq('request_id', payout.request_id);
    // Automatically post the Seller-of-Record invoice & delivery summary into Project Documents
    await postCompletedOrderToProjectVault({ requestId: payout.request_id, actorUserId: adminUserId }).catch(
      () => {},
    );
  }
}

// =========================================================
// 4. Verifier Pool 2 Delivery Queue (No Pricing Exposure)
// =========================================================

export interface VerifierDeliveryQueueItem {
  delivery: ProcurementDeliveryRow;
  requestNumber: string;
  city: string;
  deliveryAddress: string;
  siteContactName: string | null;
  siteContactPhone: string | null;
  sellerOfRecordName: string;
  lockedItems: Array<{
    item_name: string;
    brand_name: string;
    grade_spec: string;
    unit: string;
    quantity: number;
  }>;
}

export async function fetchVerifierDeliveryQueue(): Promise<VerifierDeliveryQueueItem[]> {
  // Prefer the SECURITY DEFINER zero-pricing RPC so verifiers never touch `procurement_quotes` pricing columns
  const rpcRes = await supabase.rpc('get_verifier_delivery_queue');
  if (!rpcRes.error && Array.isArray(rpcRes.data)) {
    return (
      rpcRes.data as Array<{
        delivery: ProcurementDeliveryRow;
        request_number: string;
        city: string;
        delivery_address: string;
        site_contact_name: string | null;
        site_contact_phone: string | null;
        seller_of_record_name: string;
        locked_items: VerifierDeliveryQueueItem['lockedItems'];
      }>
    ).map(row => ({
      delivery: row.delivery,
      requestNumber: String(row.request_number ?? 'PRQ'),
      city: String(row.city ?? 'Douala'),
      deliveryAddress: String(row.delivery_address ?? ''),
      siteContactName: row.site_contact_name ?? null,
      siteContactPhone: row.site_contact_phone ?? null,
      sellerOfRecordName: String(row.seller_of_record_name ?? 'Approved Supplier'),
      lockedItems: Array.isArray(row.locked_items) ? row.locked_items : [],
    }));
  }

  // Fallback for environments where the RPC has not been applied yet
  const { data: deliveries, error } = await supabase
    .from('procurement_deliveries')
    .select('*')
    .in('status', ['dispatched', 'arrived_verifying', 'verified_aligned', 'disputed'])
    .order('updated_at', { ascending: false })
    .limit(40);

  if (error) {
    if (isProcurementTableMissing(error)) return [];
    throw error;
  }

  const rows = (deliveries ?? []) as ProcurementDeliveryRow[];
  if (!rows.length) return [];

  const reqIds = [...new Set(rows.map(d => d.request_id))];
  const quoteIds = [...new Set(rows.map(d => d.quote_id))];

  const [reqRes, quoteRes] = await Promise.all([
    supabase
      .from('procurement_requests')
      .select('id, request_number, city, delivery_address, site_contact_name, site_contact_phone')
      .in('id', reqIds),
    supabase
      .from('procurement_quotes')
      .select('id, seller_of_record_name, locked_items_json')
      .in('id', quoteIds),
  ]);

  const reqMap = new Map((reqRes.data ?? []).map(r => [r.id as string, r]));
  const quoteMap = new Map((quoteRes.data ?? []).map(q => [q.id as string, q]));

  return rows.map(delivery => {
    const req = reqMap.get(delivery.request_id);
    const quote = quoteMap.get(delivery.quote_id);
    return {
      delivery,
      requestNumber: String(req?.request_number ?? 'PRQ'),
      city: String(req?.city ?? 'Douala'),
      deliveryAddress: String(req?.delivery_address ?? ''),
      siteContactName: (req?.site_contact_name as string | null) ?? null,
      siteContactPhone: (req?.site_contact_phone as string | null) ?? null,
      sellerOfRecordName: String(quote?.seller_of_record_name ?? 'Approved Supplier'),
      lockedItems: Array.isArray(quote?.locked_items_json)
        ? (quote.locked_items_json as VerifierDeliveryQueueItem['lockedItems'])
        : [],
    };
  });
}

export async function submitVerifierDeliveryCheck(params: {
  deliveryId: string;
  requestId: string;
  verifierUserId: string;
  lineChecks: VerifierLineCheck[];
  notes: string;
  photoFiles: File[];
}): Promise<void> {
  const uploadedUrls: string[] = [];
  for (const rawFile of params.photoFiles) {
    const compressed = await compressImageForUpload(rawFile);
    const safe = compressed.name.replace(/[^a-zA-Z0-9._-]/g, '_');
    const path = `procurement-verifier/${params.deliveryId}/${Date.now()}_${safe}`;
    const { error: upErr } = await supabase.storage.from('documents').upload(path, compressed, { upsert: false });
    if (!upErr) {
      const { data: signed } = await supabase.storage.from('documents').createSignedUrl(path, 60 * 60 * 24 * 7);
      if (signed?.signedUrl) uploadedUrls.push(signed.signedUrl);
    }
  }

  const allSpecsOk = params.lineChecks.every(l => l.brand_ok && l.grade_ok !== false);
  const allQtyOk = params.lineChecks.every(l => l.delivered_qty >= l.ordered_qty);
  const serializedNotes = JSON.stringify({
    summary: params.notes.trim(),
    lineChecks: params.lineChecks,
  });

  const now = new Date().toISOString();
  const { error } = await supabase
    .from('procurement_deliveries')
    .update({
      gw_verifier_user_id: params.verifierUserId,
      gw_verified_at: now,
      gw_spec_match: allSpecsOk,
      gw_qty_match: allQtyOk,
      gw_verification_notes: serializedNotes,
      gw_verification_photos: uploadedUrls,
      status: allSpecsOk && allQtyOk ? 'arrived_verifying' : 'disputed',
      updated_at: now,
    })
    .eq('id', params.deliveryId);

  if (error) throw error;

  if (!allSpecsOk || !allQtyOk) {
    await supabase
      .from('procurement_requests')
      .update({ status: 'disputed', updated_at: now })
      .eq('id', params.requestId);
  }
}
