import { describe, expect, it } from 'vitest';
import { en } from './en';
import { fr } from './fr';
import { translate, translatePlural } from './translate';
import { translateAuthError } from '@/lib/auth/auth-error';

function flattenKeys(obj: Record<string, unknown>, prefix = ''): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(obj)) {
    const key = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      Object.assign(out, flattenKeys(v as Record<string, unknown>, key));
    } else {
      out[key] = String(v ?? '');
    }
  }
  return out;
}

function placeholders(str: string): string[] {
  return Array.from(str.matchAll(/\{(\w+)\}/g), m => m[1]).sort();
}

describe('i18n EN/FR dictionary parity & runtime interpolation', () => {
  const enFlat = flattenKeys(en as unknown as Record<string, unknown>);
  const frFlat = flattenKeys(fr as unknown as Record<string, unknown>);
  const enKeys = Object.keys(enFlat);
  const frKeys = Object.keys(frFlat);

  it('has identical key sets in English and French', () => {
    const frSet = new Set(frKeys);
    const enSet = new Set(enKeys);
    expect(enKeys.filter(k => !frSet.has(k))).toEqual([]);
    expect(frKeys.filter(k => !enSet.has(k))).toEqual([]);
  });

  it('keeps interpolation placeholders identical between EN and FR', () => {
    const mismatches: string[] = [];
    for (const key of enKeys) {
      const a = placeholders(enFlat[key]);
      const b = placeholders(frFlat[key] ?? '');
      if (JSON.stringify(a) !== JSON.stringify(b)) {
        mismatches.push(`${key}: EN=[${a.join(',')}] FR=[${b.join(',')}]`);
      }
    }
    expect(mismatches).toEqual([]);
  });

  it('has no broken double-brace placeholders like {{n}}', () => {
    const broken: string[] = [];
    for (const [label, map] of [['en', enFlat], ['fr', frFlat]] as const) {
      for (const [k, v] of Object.entries(map)) {
        if (/\{\{\w+\}\}/.test(v)) broken.push(`${label}.${k}: ${v}`);
      }
    }
    expect(broken).toEqual([]);
  });

  it('resolves wizard plurals and city delta interpolation cleanly in EN and FR', () => {
    expect(translate('en', 'wizard.city.delta', { sign: '+', pct: 12 })).toBe('+12% to build');
    expect(translate('fr', 'wizard.city.delta', { sign: '+', pct: 12 })).toBe('+12 % à construire');

    expect(translatePlural('en', 'wizard.builtAreaAcross', 1, { count: 1 })).toContain('1 floor');
    expect(translatePlural('en', 'wizard.builtAreaAcross', 3, { count: 3 })).toContain('3 floors');
    expect(translatePlural('fr', 'wizard.builtAreaAcross', 3, { count: 3 })).toContain('3 niveaux');

    expect(translatePlural('en', 'wizard.rooms.emptyFloors', 2, { floors: 'Floor 1, Floor 2' })).toContain('those floors');
    expect(translatePlural('fr', 'wizard.rooms.emptyFloors', 2, { floors: 'Niveau 1, Niveau 2' })).toContain('niveaux suivants');
  });

  it('localizes common Supabase Auth error strings in French and English', () => {
    const enErr = translateAuthError('Invalid login credentials', k => translate('en', k));
    const frErr = translateAuthError('Invalid login credentials', k => translate('fr', k));
    expect(enErr).not.toBe('Invalid login credentials');
    expect(frErr).toContain('incorrect');
  });
});
