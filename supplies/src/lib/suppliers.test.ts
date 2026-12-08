import { describe, expect, it } from 'vitest';
import * as XLSX from 'xlsx';
import {
  approxUsdFromXaf,
  computeOrderTotals,
  DELIVERY_VERIFIER_FEE_XAF,
  formatXaf,
  normalizeSupplierCategory,
  parseCatalogSpreadsheet,
} from './suppliers';

describe('Groundwork Supplies standalone app — pricing & Excel/CSV catalogue parsing', () => {
  it('computes 0%-markup totals, delivery waivers, and delivery verifier add-on', () => {
    const order = computeOrderTotals({
      items: [
        { quantity: 100, unit_price_xaf: 5200 },
        { quantity: 40, unit_price_xaf: 5500 },
      ],
      deliveryFeeXaf: 35_000,
      freeDeliveryThresholdXaf: 900_000,
      includeVerifierAddon: true,
    });
    expect(order.subtotalXaf).toBe(740_000);
    expect(order.deliveryWaived).toBe(false);
    expect(order.deliveryFeeXaf).toBe(35_000);
    expect(order.verifierAddonXaf).toBe(DELIVERY_VERIFIER_FEE_XAF);
    expect(order.totalXaf).toBe(790_000);

    const waived = computeOrderTotals({
      items: [{ quantity: 180, unit_price_xaf: 5200 }],
      deliveryFeeXaf: 35_000,
      freeDeliveryThresholdXaf: 900_000,
      includeVerifierAddon: false,
    });
    expect(waived.deliveryWaived).toBe(true);
    expect(waived.deliveryFeeXaf).toBe(0);
    expect(waived.totalXaf).toBe(936_000);
  });

  it('categorizes English and French Cameroon building materials', () => {
    expect(normalizeSupplierCategory('Cimencam 42.5R 50kg')).toBe('cement');
    expect(normalizeSupplierCategory('Dangote 42.5N')).toBe('cement');
    expect(normalizeSupplierCategory('Fer à béton HA12')).toBe('steel');
    expect(normalizeSupplierCategory('Sable Sanaga 20T')).toBe('aggregates');
    expect(normalizeSupplierCategory('Bac Alu 0.7mm')).toBe('roofing');
    expect(normalizeSupplierCategory('Carreaux 60x60')).toBe('finishing');
    expect(normalizeSupplierCategory('Tuyau PVC 110mm')).toBe('plumbing_electrical');
  });

  it('parses bilingual Excel/CSV supplier catalogues cleanly', () => {
    const wb = XLSX.utils.book_new();
    const sheet = XLSX.utils.json_to_sheet([
      {
        SKU: 'CIM-425',
        'Désignation Produit': 'Cimencam 42.5R (50kg)',
        Unité: 'sac',
        'Prix Unitaire (FCFA)': '5 200 XAF',
        MOQ: 50,
        Stock: 1400,
        TVA: 'TTC',
      },
      {
        Code: 'REB-HA12',
        'Product Name': 'High-Tensile Rebar HA12 (12m)',
        Unit: 'bar',
        'Price XAF': 5500,
        MOQ: 20,
        Stock: 620,
        VAT: 'Excl',
      },
    ]);
    XLSX.utils.book_append_sheet(wb, sheet, 'Catalogue');
    const buf = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;

    const rows = parseCatalogSpreadsheet(buf);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ sku: 'CIM-425', category: 'cement', price_xaf: 5200, vat_included: true, moq: 50 });
    expect(rows[1]).toMatchObject({ sku: 'REB-HA12', category: 'steel', price_xaf: 5500, vat_included: false, moq: 20 });
  });

  it('formats XAF and USD equivalents cleanly', () => {
    expect(formatXaf(5200)).toBe('5,200 XAF');
    expect(approxUsdFromXaf(610_000)).toBe('$1,000');
  });
});
