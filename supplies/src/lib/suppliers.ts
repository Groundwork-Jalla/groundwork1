import * as XLSX from 'xlsx';
import { supabase } from './supabase';
import { compressImageForUpload } from './compress-image';

export const XAF_PER_USD = 610;
export const DELIVERY_VERIFIER_FEE_XAF = 15_000;

export const SUPPLIER_CATEGORIES = [
  'cement',
  'steel',
  'aggregates',
  'roofing',
  'finishing',
  'plumbing_electrical',
  'general',
] as const;

export type SupplierCategory = (typeof SUPPLIER_CATEGORIES)[number];
export type SupplierKybStatus = 'draft' | 'pending_review' | 'approved' | 'rejected' | 'suspended';
export type SupplierStaffRole = 'owner' | 'finance' | 'sales' | 'dispatch';
export type SupplierStockStatus = 'in_stock' | 'low_stock' | 'out_of_stock' | 'made_to_order';
export type SupplierOrderStatus =
  | 'requested'
  | 'quote_sent'
  | 'awaiting_payment'
  | 'receipt_uploaded'
  | 'payment_confirmed'
  | 'dispatched'
  | 'delivered'
  | 'discrepancy'
  | 'cancelled';

export interface SupplierRecord {
  id: string;
  owner_user_id: string | null;
  legal_name: string;
  trade_name: string | null;
  slug: string | null;
  logo_url: string | null;
  description: string | null;
  primary_category: SupplierCategory;
  city: string;
  depot_address: string | null;
  depot_gps_lat: number | null;
  depot_gps_lng: number | null;
  delivery_zones: string[];
  delivery_fee_xaf: number;
  free_delivery_threshold_xaf: number | null;
  fleet_summary: string | null;
  lead_time_label: string;
  operating_hours: string | null;
  preferred_language: 'en' | 'fr';
  contact_phone: string | null;
  contact_email: string | null;
  kyb_status: SupplierKybStatus;
  rccm_number: string | null;
  rccm_doc_url: string | null;
  niu_number: string | null;
  niu_doc_url: string | null;
  director_id_url: string | null;
  yard_photo_urls: string[];
  kyb_submitted_at: string | null;
  kyb_notes: string | null;
  approved_by: string | null;
  approved_at: string | null;
  bank_name: string | null;
  bank_account_holder: string | null;
  bank_rib_iban: string | null;
  bank_swift: string | null;
  momo_provider: 'mtn_momo' | 'orange_money' | 'both' | null;
  momo_merchant_code: string | null;
  momo_phone: string | null;
  bank_verified: boolean;
  rating_avg: number;
  rating_count: number;
  created_at: string;
  updated_at: string;
}

export interface SupplierWithSample extends SupplierRecord {
  product_count: number;
  sample_product?: { name: string; price_xaf: number; unit: string } | null;
}

export interface SupplierTeamMember {
  id: string;
  supplier_id: string;
  user_id: string | null;
  full_name: string;
  email: string;
  phone: string | null;
  role: SupplierStaffRole;
  preferred_language: 'en' | 'fr';
  status: 'active' | 'invited' | 'disabled';
  created_at: string;
}

export interface SupplierProduct {
  id: string;
  supplier_id: string;
  sku: string;
  name: string;
  category: SupplierCategory;
  specification: string | null;
  unit: string;
  price_xaf: number;
  vat_included: boolean;
  moq: number;
  bulk_tier_note: string | null;
  stock_quantity: number;
  stock_status: SupplierStockStatus;
  lead_time: string;
  photo_url: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface SupplierOrderItem {
  id: string;
  order_id: string;
  product_id: string | null;
  sku: string | null;
  product_name: string;
  unit: string;
  quantity: number;
  unit_price_xaf: number;
  line_total_xaf: number;
  received_quantity: number | null;
  damaged_quantity: number;
}

export interface SupplierQuotePayload {
  quote_ref: string;
  items: { name: string; quantity: number; unit: string; unit_price_xaf: number; line_total_xaf: number }[];
  delivery_fee_xaf: number;
  total_xaf: number;
  valid_hours: number;
  accepted?: boolean;
}

export interface SupplierOrderMessage {
  id: string;
  order_id: string;
  sender_user_id: string;
  sender_role: 'homeowner' | 'contractor' | 'supplier' | 'admin';
  sender_name: string;
  body: string;
  quote_payload: SupplierQuotePayload | null;
  created_at: string;
}

export interface SupplierOrder {
  id: string;
  order_number: string;
  supplier_id: string;
  project_id: string | null;
  stage_id: string | null;
  requested_by_user_id: string;
  requested_by_role: 'homeowner' | 'contractor' | 'admin';
  homeowner_user_id: string | null;
  status: SupplierOrderStatus;
  subtotal_xaf: number;
  delivery_fee_xaf: number;
  verifier_addon_xaf: number;
  total_xaf: number;
  delivery_address: string | null;
  delivery_notes: string | null;
  requested_delivery_date: string | null;
  payment_method: 'bank_transfer' | 'mtn_momo' | 'orange_money' | 'cash_on_depot' | null;
  receipt_url: string | null;
  receipt_reference: string | null;
  receipt_uploaded_at: string | null;
  payment_confirmed_at: string | null;
  payment_confirmed_by: string | null;
  truck_plate: string | null;
  driver_name: string | null;
  driver_phone: string | null;
  eta_note: string | null;
  dispatched_at: string | null;
  delivered_at: string | null;
  delivered_by: string | null;
  waybill_url: string | null;
  offload_photo_urls: string[];
  discrepancy_note: string | null;
  discrepancy_photo_urls: string[];
  created_at: string;
  updated_at: string;
  supplier?: Pick<
    SupplierRecord,
    | 'id'
    | 'legal_name'
    | 'trade_name'
    | 'city'
    | 'bank_name'
    | 'bank_account_holder'
    | 'bank_rib_iban'
    | 'bank_swift'
    | 'momo_provider'
    | 'momo_merchant_code'
    | 'momo_phone'
  > | null;
  items?: SupplierOrderItem[];
}

export interface GroundworkProjectContext {
  id: string;
  name: string;
  location: string | null;
  user_id: string;
  stages: {
    id: string;
    stage_number: number;
    name: string;
    status: string;
    payment_milestone_usd: number;
  }[];
}

export interface ParsedCatalogRow {
  sku: string;
  name: string;
  category: SupplierCategory;
  specification: string;
  unit: string;
  price_xaf: number;
  vat_included: boolean;
  moq: number;
  stock_quantity: number;
  lead_time: string;
}

export function formatXaf(amount: number): string {
  return `${new Intl.NumberFormat('en-US').format(Math.round(amount))} XAF`;
}

export function approxUsdFromXaf(amount: number): string {
  return `$${new Intl.NumberFormat('en-US').format(Math.round(amount / XAF_PER_USD))}`;
}

export function computeOrderTotals(params: {
  items: { quantity: number; unit_price_xaf: number }[];
  deliveryFeeXaf: number;
  freeDeliveryThresholdXaf?: number | null;
  includeVerifierAddon?: boolean;
}): { subtotalXaf: number; deliveryFeeXaf: number; verifierAddonXaf: number; totalXaf: number; deliveryWaived: boolean } {
  const subtotalXaf = params.items.reduce(
    (sum, item) => sum + Math.max(0, Math.round(item.quantity)) * Math.max(0, Math.round(item.unit_price_xaf)),
    0,
  );
  const threshold = params.freeDeliveryThresholdXaf ?? null;
  const deliveryWaived = subtotalXaf > 0 && threshold !== null && threshold > 0 && subtotalXaf >= threshold;
  const deliveryFeeXaf = subtotalXaf === 0 || deliveryWaived ? 0 : Math.max(0, Math.round(params.deliveryFeeXaf));
  const verifierAddonXaf = subtotalXaf > 0 && params.includeVerifierAddon ? DELIVERY_VERIFIER_FEE_XAF : 0;
  return {
    subtotalXaf,
    deliveryFeeXaf,
    verifierAddonXaf,
    totalXaf: subtotalXaf + deliveryFeeXaf + verifierAddonXaf,
    deliveryWaived,
  };
}

export function normalizeSupplierCategory(raw: string | null | undefined): SupplierCategory {
  const s = (raw ?? '').toLowerCase();
  if (/cement|cimen|dangote|block|aggl|brique|mortar/.test(s)) return 'cement';
  if (/rebar|steel|fer|acier|mesh|iron|wire|ha10|ha12|ha14|ha8/.test(s)) return 'steel';
  if (/sand|sable|gravel|gravier|granite|aggregate|stone|laterite/.test(s)) return 'aggregates';
  if (/roof|bac\s*alu|truss|charpente|sheet|tôle|tole|tuile|zinc/.test(s)) return 'roofing';
  if (/tile|carreau|paint|peinture|gypsum|placo|sanitary|door|window|finish/.test(s)) return 'finishing';
  if (/pipe|pvc|plumb|cable|electr|breaker|switch|socket|faucet/.test(s)) return 'plumbing_electrical';
  return 'general';
}

export function parseCatalogSpreadsheet(buffer: ArrayBuffer): ParsedCatalogRow[] {
  const wb = XLSX.read(buffer, { type: 'array' });
  const firstSheet = wb.SheetNames[0];
  if (!firstSheet) return [];
  const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(wb.Sheets[firstSheet], { defval: '' });

  const pick = (row: Record<string, unknown>, patterns: RegExp[]): string => {
    for (const [k, v] of Object.entries(row)) {
      if (patterns.some(re => re.test(k.trim().toLowerCase()))) {
        const str = String(v ?? '').trim();
        if (str) return str;
      }
    }
    return '';
  };

  const out: ParsedCatalogRow[] = [];
  rawRows.forEach((row, index) => {
    const name = pick(row, [/^name$/, /product/, /produit/, /désignation/, /designation/, /article/, /item/, /libell/]);
    const priceRaw = pick(row, [/price/, /prix/, /tarif/, /xaf/, /fcfa/, /cost/, /montant/]);
    const numericPrice = Number(priceRaw.replace(/[^\d.]/g, ''));
    if (!name || !Number.isFinite(numericPrice) || numericPrice <= 0) return;

    const sku = pick(row, [/^sku$/, /^code$/, /ref/, /réf/]) || `ITEM-${String(index + 1).padStart(3, '0')}`;
    const catRaw = pick(row, [/cat/, /famille/, /type/, /group/]);
    const unit = pick(row, [/unit/, /unité/, /unite/, /uom/, /cond/]) || 'unit';
    const spec = pick(row, [/spec/, /desc/, /detail/, /détail/, /grade/, /dim/]);
    const moqRaw = Number(pick(row, [/moq/, /min/]).replace(/[^\d]/g, ''));
    const stockRaw = Number(pick(row, [/stock/, /qty/, /quant/, /dispo/]).replace(/[^\d]/g, ''));
    const lead = pick(row, [/lead/, /délai/, /delai/, /livraison/, /delivery/]) || 'Same-day / 24h';
    const vatRaw = pick(row, [/vat/, /tva/, /tax/]).toLowerCase();
    const vatIncluded = vatRaw ? !/(excl|ht|no|non|false)/.test(vatRaw) : true;

    out.push({
      sku,
      name,
      category: normalizeSupplierCategory(`${catRaw} ${name}`),
      specification: spec,
      unit,
      price_xaf: Math.round(numericPrice),
      vat_included: vatIncluded,
      moq: Number.isFinite(moqRaw) && moqRaw >= 1 ? moqRaw : 1,
      stock_quantity: Number.isFinite(stockRaw) && stockRaw >= 0 ? stockRaw : 100,
      lead_time: lead,
    });
  });

  return out;
}

export async function uploadSupplierAsset(folder: string, file: File): Promise<string> {
  const prepared = await compressImageForUpload(file);
  const safeName = prepared.name.replace(/[^a-zA-Z0-9._-]/g, '_');
  const path = `${folder}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}-${safeName}`;
  const { error } = await supabase.storage.from('supplier-assets').upload(path, prepared, {
    cacheControl: '3600',
    upsert: false,
  });
  if (error) throw new Error(error.message);
  const { data } = supabase.storage.from('supplier-assets').getPublicUrl(path);
  return data.publicUrl;
}

// ── Projects & Stages (for Sticky Buyer Context Strip) ─────────────────────

export async function fetchUserProjectsWithStages(): Promise<GroundworkProjectContext[]> {
  const { data: projects, error } = await supabase
    .from('projects')
    .select('id, name, location, user_id')
    .order('created_at', { ascending: false })
    .limit(12);
  if (error || !projects?.length) return [];

  const ids = projects.map(p => p.id as string);
  const { data: stages } = await supabase
    .from('project_stages')
    .select('id, project_id, stage_number, name, status, payment_milestone_usd')
    .in('project_id', ids)
    .order('stage_number', { ascending: true });

  const byProject = new Map<string, GroundworkProjectContext['stages']>();
  for (const s of stages ?? []) {
    const pid = s.project_id as string;
    const list = byProject.get(pid) ?? [];
    list.push({
      id: s.id as string,
      stage_number: Number(s.stage_number ?? 1),
      name: String(s.name ?? 'Stage'),
      status: String(s.status ?? 'pending'),
      payment_milestone_usd: Number(s.payment_milestone_usd ?? 0),
    });
    byProject.set(pid, list);
  }

  return projects.map(p => ({
    id: p.id as string,
    name: String(p.name ?? 'Project'),
    location: (p.location as string | null) ?? null,
    user_id: p.user_id as string,
    stages: byProject.get(p.id as string) ?? [],
  }));
}

// ── Supplier Account & KYB ──────────────────────────────────────────────────

export async function registerSupplierAccount(legalName?: string, city = 'Douala'): Promise<string> {
  const { data, error } = await supabase.rpc('register_supplier_account', {
    p_legal_name: legalName ?? null,
    p_city: city,
  });
  if (error) throw new Error(error.message);
  return String(data);
}

export async function fetchMySupplier(): Promise<SupplierRecord | null> {
  const { data: userRes } = await supabase.auth.getUser();
  const user = userRes.user;
  if (!user) return null;

  const { data: owned, error: ownedErr } = await supabase
    .from('suppliers')
    .select('*')
    .eq('owner_user_id', user.id)
    .order('created_at', { ascending: true })
    .limit(1)
    .maybeSingle();
  if (ownedErr) throw new Error(ownedErr.message);
  if (owned) return normalizeSupplier(owned);

  const { data: membership } = await supabase
    .from('supplier_team_members')
    .select('supplier_id')
    .or(`user_id.eq.${user.id},email.ilike.${user.email ?? ''}`)
    .eq('status', 'active')
    .limit(1)
    .maybeSingle();

  if (!membership?.supplier_id) return null;
  const { data: memberSupplier, error: memErr } = await supabase
    .from('suppliers')
    .select('*')
    .eq('id', membership.supplier_id)
    .maybeSingle();
  if (memErr) throw new Error(memErr.message);
  return memberSupplier ? normalizeSupplier(memberSupplier) : null;
}

export async function updateSupplierProfile(
  supplierId: string,
  patch: Partial<Omit<SupplierRecord, 'id' | 'created_at' | 'updated_at'>>,
): Promise<SupplierRecord> {
  const { data, error } = await supabase
    .from('suppliers')
    .update({ ...patch, updated_at: new Date().toISOString() })
    .eq('id', supplierId)
    .select('*')
    .single();
  if (error) throw new Error(error.message);
  return normalizeSupplier(data);
}

export async function submitSupplierKyb(supplierId: string): Promise<SupplierRecord> {
  return updateSupplierProfile(supplierId, {
    kyb_status: 'pending_review',
    kyb_submitted_at: new Date().toISOString(),
  });
}

// ── Public E-Commerce Marketplace & Admin Directory ─────────────────────────

export async function fetchApprovedSuppliersWithSamples(): Promise<SupplierWithSample[]> {
  const { data: sups, error } = await supabase
    .from('suppliers')
    .select('*')
    .eq('kyb_status', 'approved')
    .order('rating_avg', { ascending: false });
  if (error) throw new Error(error.message);
  const suppliers = (sups ?? []).map(normalizeSupplier);
  if (!suppliers.length) return [];

  const { data: prods } = await supabase
    .from('supplier_products')
    .select('supplier_id, name, price_xaf, unit')
    .in('supplier_id', suppliers.map(s => s.id))
    .eq('is_active', true)
    .order('created_at', { ascending: false });

  const grouped = new Map<string, { name: string; price_xaf: number; unit: string }[]>();
  for (const p of prods ?? []) {
    const sid = p.supplier_id as string;
    const arr = grouped.get(sid) ?? [];
    arr.push({ name: String(p.name), price_xaf: Number(p.price_xaf), unit: String(p.unit) });
    grouped.set(sid, arr);
  }

  return suppliers.map(s => {
    const list = grouped.get(s.id) ?? [];
    return { ...s, product_count: list.length, sample_product: list[0] ?? null };
  });
}

export async function fetchSupplierById(supplierId: string): Promise<SupplierRecord | null> {
  const { data, error } = await supabase.from('suppliers').select('*').eq('id', supplierId).maybeSingle();
  if (error) throw new Error(error.message);
  return data ? normalizeSupplier(data) : null;
}

export async function fetchAllSuppliersAdmin(): Promise<SupplierRecord[]> {
  const { data, error } = await supabase.from('suppliers').select('*').order('created_at', { ascending: false });
  if (error) throw new Error(error.message);
  return (data ?? []).map(normalizeSupplier);
}

export async function createSupplierAdmin(input: {
  legal_name: string;
  trade_name?: string;
  primary_category: SupplierCategory;
  city: string;
  depot_address?: string;
  contact_email?: string;
  contact_phone?: string;
  delivery_fee_xaf?: number;
  lead_time_label?: string;
  kyb_status?: SupplierKybStatus;
}): Promise<SupplierRecord> {
  const { data, error } = await supabase
    .from('suppliers')
    .insert({
      legal_name: input.legal_name.trim(),
      trade_name: input.trade_name?.trim() || null,
      primary_category: input.primary_category,
      city: input.city.trim() || 'Douala',
      depot_address: input.depot_address?.trim() || null,
      contact_email: input.contact_email?.trim() || null,
      contact_phone: input.contact_phone?.trim() || null,
      delivery_fee_xaf: input.delivery_fee_xaf ?? 0,
      lead_time_label: input.lead_time_label?.trim() || 'Same-day / 24h',
      kyb_status: input.kyb_status ?? 'pending_review',
      delivery_zones: [input.city.trim() || 'Douala'],
    })
    .select('*')
    .single();
  if (error) throw new Error(error.message);
  return normalizeSupplier(data);
}

export async function adminReviewSupplierKyb(
  supplierId: string,
  decision: 'approved' | 'rejected' | 'suspended' | 'pending_review',
  notes?: string,
): Promise<SupplierRecord> {
  const { data, error } = await supabase.rpc('admin_review_supplier_kyb', {
    p_supplier_id: supplierId,
    p_decision: decision,
    p_notes: notes ?? null,
  });
  if (error) throw new Error(error.message);
  return normalizeSupplier(data);
}

// ── Products & Bulk Import ──────────────────────────────────────────────────

export async function fetchSupplierProducts(supplierId: string, activeOnly = false): Promise<SupplierProduct[]> {
  let query = supabase
    .from('supplier_products')
    .select('*')
    .eq('supplier_id', supplierId)
    .order('created_at', { ascending: false });
  if (activeOnly) query = query.eq('is_active', true);
  const { data, error } = await query;
  if (error) throw new Error(error.message);
  return (data ?? []) as SupplierProduct[];
}

export async function upsertSupplierProduct(
  supplierId: string,
  product: Partial<SupplierProduct> & { sku: string; name: string; unit: string; price_xaf: number; category: SupplierCategory },
): Promise<SupplierProduct> {
  const payload = {
    supplier_id: supplierId,
    sku: product.sku.trim(),
    name: product.name.trim(),
    category: product.category,
    specification: product.specification?.trim() || null,
    unit: product.unit.trim(),
    price_xaf: Math.max(1, Math.round(product.price_xaf)),
    vat_included: product.vat_included ?? true,
    moq: Math.max(1, Math.round(product.moq ?? 1)),
    bulk_tier_note: product.bulk_tier_note?.trim() || null,
    stock_quantity: Math.max(0, Math.round(product.stock_quantity ?? 0)),
    stock_status: product.stock_status ?? 'in_stock',
    lead_time: product.lead_time?.trim() || 'Same-day',
    photo_url: product.photo_url ?? null,
    is_active: product.is_active ?? true,
    updated_at: new Date().toISOString(),
  };

  const query = product.id
    ? supabase.from('supplier_products').update(payload).eq('id', product.id).select('*').single()
    : supabase.from('supplier_products').insert(payload).select('*').single();

  const { data, error } = await query;
  if (error) throw new Error(error.message);
  return data as SupplierProduct;
}

export async function bulkImportSupplierProducts(supplierId: string, rows: ParsedCatalogRow[]): Promise<SupplierProduct[]> {
  if (!rows.length) return [];
  const payload = rows.map(row => ({
    supplier_id: supplierId,
    sku: row.sku,
    name: row.name,
    category: row.category,
    specification: row.specification || null,
    unit: row.unit,
    price_xaf: row.price_xaf,
    vat_included: row.vat_included,
    moq: row.moq,
    stock_quantity: row.stock_quantity,
    stock_status: row.stock_quantity > 10 ? 'in_stock' : row.stock_quantity > 0 ? 'low_stock' : 'made_to_order',
    lead_time: row.lead_time,
    is_active: true,
  }));
  const { data, error } = await supabase.from('supplier_products').insert(payload).select('*');
  if (error) throw new Error(error.message);
  return (data ?? []) as SupplierProduct[];
}

export async function deleteSupplierProduct(productId: string): Promise<void> {
  const { error } = await supabase.from('supplier_products').delete().eq('id', productId);
  if (error) throw new Error(error.message);
}

// ── Supplier Staff RBAC ─────────────────────────────────────────────────────

export async function fetchSupplierTeam(supplierId: string): Promise<SupplierTeamMember[]> {
  const { data, error } = await supabase
    .from('supplier_team_members')
    .select('*')
    .eq('supplier_id', supplierId)
    .order('created_at', { ascending: true });
  if (error) throw new Error(error.message);
  return (data ?? []) as SupplierTeamMember[];
}

export async function addSupplierTeamMember(
  supplierId: string,
  member: { full_name: string; email: string; phone?: string; role: SupplierStaffRole; preferred_language?: 'en' | 'fr' },
): Promise<SupplierTeamMember> {
  const { data, error } = await supabase
    .from('supplier_team_members')
    .insert({
      supplier_id: supplierId,
      full_name: member.full_name.trim(),
      email: member.email.trim().toLowerCase(),
      phone: member.phone?.trim() || null,
      role: member.role,
      preferred_language: member.preferred_language ?? 'en',
      status: 'active',
    })
    .select('*')
    .single();
  if (error) throw new Error(error.message);
  return data as SupplierTeamMember;
}

export async function updateSupplierTeamRole(memberId: string, role: SupplierStaffRole): Promise<SupplierTeamMember> {
  const { data, error } = await supabase
    .from('supplier_team_members')
    .update({ role, updated_at: new Date().toISOString() })
    .eq('id', memberId)
    .select('*')
    .single();
  if (error) throw new Error(error.message);
  return data as SupplierTeamMember;
}

export async function removeSupplierTeamMember(memberId: string): Promise<void> {
  const { error } = await supabase.from('supplier_team_members').delete().eq('id', memberId);
  if (error) throw new Error(error.message);
}

// ── Orders, Direct Pay Receipts, Dispatch, Site Sign-Off & 3-Way Chat ───────

export async function createSupplierOrder(input: {
  supplierId: string;
  projectId?: string | null;
  stageId?: string | null;
  requestedByRole: 'homeowner' | 'contractor' | 'admin';
  homeownerUserId?: string | null;
  items: { product_id?: string | null; sku?: string | null; product_name: string; unit: string; quantity: number; unit_price_xaf: number }[];
  deliveryFeeXaf: number;
  freeDeliveryThresholdXaf?: number | null;
  includeVerifierAddon?: boolean;
  deliveryAddress?: string;
  deliveryNotes?: string;
  paymentMethod?: 'bank_transfer' | 'mtn_momo' | 'orange_money' | 'cash_on_depot' | null;
  receiptUrl?: string | null;
  receiptReference?: string | null;
}): Promise<SupplierOrder> {
  const { data: userRes } = await supabase.auth.getUser();
  const uid = userRes.user?.id;
  if (!uid) throw new Error('Please sign in to place a material order.');

  const totals = computeOrderTotals({
    items: input.items,
    deliveryFeeXaf: input.deliveryFeeXaf,
    freeDeliveryThresholdXaf: input.freeDeliveryThresholdXaf,
    includeVerifierAddon: input.includeVerifierAddon,
  });

  const status: SupplierOrderStatus =
    input.requestedByRole === 'contractor'
      ? 'requested'
      : input.receiptUrl
        ? 'receipt_uploaded'
        : 'awaiting_payment';

  const { data: order, error } = await supabase
    .from('supplier_orders')
    .insert({
      supplier_id: input.supplierId,
      project_id: input.projectId ?? null,
      stage_id: input.stageId ?? null,
      requested_by_user_id: uid,
      requested_by_role: input.requestedByRole,
      homeowner_user_id: input.homeownerUserId ?? (input.requestedByRole === 'homeowner' ? uid : null),
      status,
      subtotal_xaf: totals.subtotalXaf,
      delivery_fee_xaf: totals.deliveryFeeXaf,
      verifier_addon_xaf: totals.verifierAddonXaf,
      total_xaf: totals.totalXaf,
      delivery_address: input.deliveryAddress?.trim() || null,
      delivery_notes: input.deliveryNotes?.trim() || null,
      payment_method: input.paymentMethod ?? null,
      receipt_url: input.receiptUrl ?? null,
      receipt_reference: input.receiptReference?.trim() || null,
      receipt_uploaded_at: input.receiptUrl ? new Date().toISOString() : null,
    })
    .select('*')
    .single();
  if (error) throw new Error(error.message);

  if (input.items.length > 0) {
    const itemRows = input.items.map(it => ({
      order_id: order.id,
      product_id: it.product_id ?? null,
      sku: it.sku ?? null,
      product_name: it.product_name,
      unit: it.unit,
      quantity: Math.max(1, Math.round(it.quantity)),
      unit_price_xaf: Math.max(0, Math.round(it.unit_price_xaf)),
      line_total_xaf: Math.max(1, Math.round(it.quantity)) * Math.max(0, Math.round(it.unit_price_xaf)),
    }));
    const { error: itemErr } = await supabase.from('supplier_order_items').insert(itemRows);
    if (itemErr) throw new Error(itemErr.message);
  }

  return normalizeOrder(order);
}

export async function fetchSupplierOrdersForSupplier(supplierId: string): Promise<SupplierOrder[]> {
  const { data, error } = await supabase
    .from('supplier_orders')
    .select('*, items:supplier_order_items(*)')
    .eq('supplier_id', supplierId)
    .order('created_at', { ascending: false });
  if (error) throw new Error(error.message);
  return (data ?? []).map(normalizeOrder);
}

export async function fetchBuyerMaterialOrders(): Promise<SupplierOrder[]> {
  const { data, error } = await supabase
    .from('supplier_orders')
    .select(
      '*, supplier:suppliers(id, legal_name, trade_name, city, bank_name, bank_account_holder, bank_rib_iban, bank_swift, momo_provider, momo_merchant_code, momo_phone), items:supplier_order_items(*)',
    )
    .order('created_at', { ascending: false });
  if (error) throw new Error(error.message);
  return (data ?? []).map(normalizeOrder);
}

export async function fetchSupplierOrderDetail(orderId: string): Promise<SupplierOrder | null> {
  const { data, error } = await supabase
    .from('supplier_orders')
    .select(
      '*, supplier:suppliers(id, legal_name, trade_name, city, bank_name, bank_account_holder, bank_rib_iban, bank_swift, momo_provider, momo_merchant_code, momo_phone), items:supplier_order_items(*)',
    )
    .eq('id', orderId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return data ? normalizeOrder(data) : null;
}

export async function uploadOrderPaymentReceipt(
  orderId: string,
  paymentMethod: 'bank_transfer' | 'mtn_momo' | 'orange_money',
  receiptUrl: string,
  receiptReference?: string,
): Promise<SupplierOrder> {
  const { data, error } = await supabase
    .from('supplier_orders')
    .update({
      status: 'receipt_uploaded',
      payment_method: paymentMethod,
      receipt_url: receiptUrl,
      receipt_reference: receiptReference?.trim() || null,
      receipt_uploaded_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    })
    .eq('id', orderId)
    .select('*')
    .single();
  if (error) throw new Error(error.message);
  return normalizeOrder(data);
}

export async function supplierConfirmOrderPayment(orderId: string): Promise<SupplierOrder> {
  const { data, error } = await supabase.rpc('supplier_confirm_order_payment', { p_order_id: orderId });
  if (error) throw new Error(error.message);
  return normalizeOrder(data);
}

export async function supplierDispatchOrder(params: {
  orderId: string;
  truckPlate: string;
  driverName: string;
  driverPhone?: string;
  etaNote?: string;
}): Promise<SupplierOrder> {
  const { data, error } = await supabase.rpc('supplier_dispatch_order', {
    p_order_id: params.orderId,
    p_truck_plate: params.truckPlate,
    p_driver_name: params.driverName,
    p_driver_phone: params.driverPhone ?? null,
    p_eta_note: params.etaNote ?? null,
  });
  if (error) throw new Error(error.message);
  return normalizeOrder(data);
}

export async function supplierSubmitDeliveryProof(params: {
  orderId: string;
  waybillUrl?: string | null;
  offloadPhotos?: string[];
  discrepancy?: boolean;
  discrepancyNote?: string | null;
  discrepancyPhotos?: string[];
}): Promise<SupplierOrder> {
  const { data, error } = await supabase.rpc('supplier_submit_delivery_proof', {
    p_order_id: params.orderId,
    p_waybill_url: params.waybillUrl ?? null,
    p_offload_photos: params.offloadPhotos ?? [],
    p_discrepancy: params.discrepancy ?? false,
    p_discrepancy_note: params.discrepancyNote ?? null,
    p_discrepancy_photos: params.discrepancyPhotos ?? [],
  });
  if (error) throw new Error(error.message);
  return normalizeOrder(data);
}

export async function fetchOrderMessages(orderId: string): Promise<SupplierOrderMessage[]> {
  const { data, error } = await supabase
    .from('supplier_order_messages')
    .select('*')
    .eq('order_id', orderId)
    .order('created_at', { ascending: true });
  if (error) throw new Error(error.message);
  return (data ?? []) as SupplierOrderMessage[];
}

export async function sendOrderMessage(params: {
  orderId: string;
  senderRole: 'homeowner' | 'contractor' | 'supplier' | 'admin';
  senderName: string;
  body: string;
  quotePayload?: SupplierQuotePayload | null;
}): Promise<SupplierOrderMessage> {
  const { data: userRes } = await supabase.auth.getUser();
  const uid = userRes.user?.id;
  if (!uid) throw new Error('not_signed_in');

  const { data, error } = await supabase
    .from('supplier_order_messages')
    .insert({
      order_id: params.orderId,
      sender_user_id: uid,
      sender_role: params.senderRole,
      sender_name: params.senderName,
      body: params.body.trim(),
      quote_payload: params.quotePayload ?? null,
    })
    .select('*')
    .single();
  if (error) throw new Error(error.message);
  return data as SupplierOrderMessage;
}

function normalizeSupplier(row: Record<string, unknown>): SupplierRecord {
  return {
    ...(row as unknown as SupplierRecord),
    delivery_zones: Array.isArray(row.delivery_zones) ? (row.delivery_zones as string[]) : [],
    yard_photo_urls: Array.isArray(row.yard_photo_urls) ? (row.yard_photo_urls as string[]) : [],
    delivery_fee_xaf: Number(row.delivery_fee_xaf ?? 0),
    rating_avg: Number(row.rating_avg ?? 5.0),
    rating_count: Number(row.rating_count ?? 0),
  };
}

function normalizeOrder(row: Record<string, unknown>): SupplierOrder {
  return {
    ...(row as unknown as SupplierOrder),
    subtotal_xaf: Number(row.subtotal_xaf ?? 0),
    delivery_fee_xaf: Number(row.delivery_fee_xaf ?? 0),
    verifier_addon_xaf: Number(row.verifier_addon_xaf ?? 0),
    total_xaf: Number(row.total_xaf ?? 0),
    offload_photo_urls: Array.isArray(row.offload_photo_urls) ? (row.offload_photo_urls as string[]) : [],
    discrepancy_photo_urls: Array.isArray(row.discrepancy_photo_urls) ? (row.discrepancy_photo_urls as string[]) : [],
  };
}
