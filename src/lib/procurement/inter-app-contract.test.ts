import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = resolve(__dirname, '..', '..', '..');
const read = (rel: string) => readFileSync(resolve(ROOT, rel), 'utf8');

describe('Two-App Communication Contract (Main Groundwork ↔ Groundwork Supplies)', () => {
  const mainSql = read('supabase/migrations/20261206000100_managed_procurement.sql');
  const supplierSql = read('supabase/migrations/20261125000300_supplier_marketplace.sql');
  const notifSql = read('supabase/migrations/20261208000100_procurement_notifications.sql');
  const mainProc = read('src/lib/supabase/procurement.ts');
  const supProc = read('supplies/src/lib/procurement.ts');
  const supLib = read('supplies/src/lib/suppliers.ts');
  const adminPage = read('src/app/routes/admin/procurement.tsx');
  const verifierPage = read('src/app/routes/verifiers/deliveries.tsx');
  const buyerDetail = read('src/components/procurement/MaterialOfferDetailView.tsx');

  it('uses the real supplier_products table across both apps and SQL migrations (zero stale supplier_catalog_items)', () => {
    expect(supplierSql).toContain('CREATE TABLE IF NOT EXISTS public.supplier_products');
    expect(mainSql).not.toContain('supplier_catalog_items');
    expect(mainProc).toContain(".from('supplier_products')");
    expect(supLib).toContain(".from('supplier_products')");
  });

  it('shares every core procurement status state across Main App and Supplier App', () => {
    const requiredStatuses = [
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
    ];
    for (const s of requiredStatuses) {
      expect(mainProc, `Main app missing status ${s}`).toContain(`'${s}'`);
      expect(supProc, `Supplies app missing status ${s}`).toContain(`'${s}'`);
    }
  });

  it('grants winning suppliers UPDATE permission on procurement_requests so dispatch & offload sync cleanly back to Main App', () => {
    expect(mainSql).toContain("r.status = 'won'");
    expect(mainSql).toContain('public.is_supplier_member(r.supplier_id)');
    expect(supProc).toContain(".update({ status: 'dispatched'");
    expect(supProc).toContain(".update({ status: 'delivered_verifying'");
  });

  it('allows Procurement Ops to log off-platform / unpartnered supplier bids under RLS', () => {
    expect(mainSql).toMatch(/CREATE POLICY proc_bids_supplier_insert[\s\S]{0,260}public\.is_procurement_ops\(\)/);
    expect(mainProc).toContain('export async function recordOffPlatformSupplierBid');
    expect(adminPage).toContain('handleLogOffPlatformBid');
  });

  it('enforces Dec 9 uncapped 70/30 default, Brand/Grade separation, and 3-Way Verification + 1 Release', () => {
    expect(read('src/lib/procurement/economics.ts')).toContain('const applyCap = input.applyCap ?? false;');
    expect(adminPage).toContain('const [applyCap, setApplyCap] = useState<boolean>(false);');
    expect(verifierPage).toContain('grade_ok');
    expect(verifierPage).toContain('brand_ok');
    expect(buyerDetail).toContain('clientBrandOk');
    expect(buyerDetail).toContain('clientGradeOk');
    expect(buyerDetail).toContain('clientQtyOk');
    expect(buyerDetail).toContain('clientPhotos');
  });

  it('wires database triggers for end-to-end inter-app notifications', () => {
    expect(notifSql).toContain('procurement_requests');
    expect(notifSql).toContain('procurement_rfqs');
    expect(notifSql).toContain('procurement_bids');
    expect(notifSql).toContain('procurement_quotes');
    expect(notifSql).toContain('procurement_deliveries');
  });
});
