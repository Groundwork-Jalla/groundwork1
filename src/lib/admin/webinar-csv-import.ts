import { EMAIL_RE } from '../email/is-valid-email.js';

export interface ParsedWebinarImportRow {
  email: string;
  fullName: string;
  preferredLang: 'en' | 'fr';
  whatsappPhone: string | null;
  city: string | null;
  specialty: string | null;
}

export interface WebinarCsvParseResult {
  rows: ParsedWebinarImportRow[];
  duplicatesCollapsed: number;
  skippedInvalid: number;
}

/**
 * RFC-4180 CSV parser supporting quoted fields, escaped quotes, CRLF/LF, and UTF-8 BOM.
 */
export function parseCsvMatrix(raw: string): string[][] {
  const input = raw.replace(/^\uFEFF/, '');
  const matrix: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (inQuotes) {
      if (ch === '"') {
        if (input[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(cell.trim());
      cell = '';
    } else if (ch === '\r') {
      if (input[i + 1] === '\n') i++;
      row.push(cell.trim());
      matrix.push(row);
      row = [];
      cell = '';
    } else if (ch === '\n') {
      row.push(cell.trim());
      matrix.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }

  if (cell.length > 0 || row.length > 0) {
    row.push(cell.trim());
    matrix.push(row);
  }

  return matrix.filter(r => r.some(c => c.length > 0));
}

function normalizeHeader(h: string): string {
  return h.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

function parseLang(raw: string): 'en' | 'fr' {
  const v = raw.trim().toLowerCase();
  if (v === 'fr' || v.startsWith('fr') || v.includes('french') || v.includes('fran')) {
    return 'fr';
  }
  return 'en';
}

function cleanEmailCandidate(raw: string | undefined): string | null {
  if (!raw) return null;
  const cleaned = raw.trim().toLowerCase().replace(/\s+\(\d+\)$/, '');
  return EMAIL_RE.test(cleaned) ? cleaned : null;
}

function fallbackNameFromEmail(email: string): string {
  const local = email.split('@')[0] ?? 'Participant';
  const words = local
    .replace(/[._-]+/g, ' ')
    .replace(/\d+/g, '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (words.length === 0) return 'Participant';
  return words.map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
}

/**
 * Parses a Google Forms (or generic) webinar registrations CSV.
 *
 * Handles Google Forms quirks seen in production:
 * - Both automatic `Email Address` and question `What is your email address?` columns
 *   (falls back cleanly when a respondent types a city like "Yaounde" into the custom email question).
 * - Duplicate submissions by the same email (merges latest non-empty fields cleanly).
 * - Language values like `English`, `French`, `Français`, `EN`, `FR`.
 */
export function parseWebinarRegistrationsCsv(raw: string): WebinarCsvParseResult {
  const matrix = parseCsvMatrix(raw);
  if (matrix.length < 2) {
    return { rows: [], duplicatesCollapsed: 0, skippedInvalid: 0 };
  }

  const headers = matrix[0].map(normalizeHeader);

  const emailCols: number[] = [];
  let nameCol = -1;
  let langCol = -1;
  let phoneCol = -1;
  let cityCol = -1;
  let roleCol = -1;

  headers.forEach((h, idx) => {
    if (h.includes('email') || h.includes('e mail') || h.includes('courriel')) {
      emailCols.push(idx);
    } else if (nameCol === -1 && (h.includes('full name') || h === 'name' || h.includes('nom'))) {
      nameCol = idx;
    } else if (langCol === -1 && (h.includes('language') || h.includes('langue') || h === 'lang')) {
      langCol = idx;
    } else if (phoneCol === -1 && (h.includes('whatsapp') || h.includes('phone') || h.includes('tel'))) {
      phoneCol = idx;
    } else if (cityCol === -1 && (h.includes('city') || h.includes('location') || h.includes('ville'))) {
      cityCol = idx;
    } else if (roleCol === -1 && (h.includes('role') || h.includes('specialty') || h.includes('profession') || h.includes('trade'))) {
      roleCol = idx;
    }
  });

  // Prefer the custom "What is your email address?" column first, then fallback to auto-collected "Email Address"
  const orderedEmailCols = [...emailCols].sort((a, b) => {
    const aAuto = headers[a] === 'email address' ? 1 : 0;
    const bAuto = headers[b] === 'email address' ? 1 : 0;
    return aAuto - bAuto;
  });

  const byEmail = new Map<string, ParsedWebinarImportRow>();
  let duplicatesCollapsed = 0;
  let skippedInvalid = 0;

  for (const record of matrix.slice(1)) {
    let email: string | null = null;
    for (const idx of orderedEmailCols) {
      email = cleanEmailCandidate(record[idx]);
      if (email) break;
    }
    if (!email) {
      // Last-resort scan across all columns in case header wording differs
      for (const cell of record) {
        email = cleanEmailCandidate(cell);
        if (email) break;
      }
    }
    if (!email) {
      skippedInvalid += 1;
      continue;
    }

    const rawName = (nameCol >= 0 ? record[nameCol] : '')?.trim() ?? '';
    const rawLang = (langCol >= 0 ? record[langCol] : '')?.trim() ?? '';
    const rawPhone = (phoneCol >= 0 ? record[phoneCol] : '')?.trim() ?? '';
    const rawCity = (cityCol >= 0 ? record[cityCol] : '')?.trim() ?? '';
    const rawRole = (roleCol >= 0 ? record[roleCol] : '')?.trim() ?? '';

    const prev = byEmail.get(email);
    if (prev) {
      duplicatesCollapsed += 1;
      byEmail.set(email, {
        email,
        fullName: rawName.length >= 2 ? rawName.slice(0, 120) : prev.fullName,
        preferredLang: rawLang ? parseLang(rawLang) : prev.preferredLang,
        whatsappPhone: rawPhone ? rawPhone.slice(0, 40) : prev.whatsappPhone,
        city: rawCity ? rawCity.slice(0, 100) : prev.city,
        specialty: rawRole ? rawRole.slice(0, 100) : prev.specialty,
      });
    } else {
      byEmail.set(email, {
        email,
        fullName: rawName.length >= 2 ? rawName.slice(0, 120) : fallbackNameFromEmail(email),
        preferredLang: parseLang(rawLang),
        whatsappPhone: rawPhone ? rawPhone.slice(0, 40) : null,
        city: rawCity ? rawCity.slice(0, 100) : null,
        specialty: rawRole ? rawRole.slice(0, 100) : null,
      });
    }
  }

  return {
    rows: [...byEmail.values()],
    duplicatesCollapsed,
    skippedInvalid,
  };
}

export interface WebinarReminderDeliveryRow {
  id: string;
  campaign_day: string;
  audience: 'registered' | 'unregistered';
  email: string;
  lang: 'en' | 'fr';
  provider_message_id: string | null;
  sent_at: string;
}

export interface WebinarDayDeliverySummary {
  day: string;
  label: string;
  kind: 'reminder' | 'countdown';
  daysLeft: number;
  registered: number;
  unregistered: number;
  total: number;
  lastSentAt: string | null;
  status: 'sent' | 'scheduled' | 'past_empty';
}

const SHORT_MONTH_DAY: Record<string, string> = {
  '2026-12-14': 'Dec 14',
  '2026-12-16': 'Dec 16',
  '2026-12-18': 'Dec 18',
  '2026-12-19': 'Dec 19',
  '2026-12-20': 'Dec 20',
  '2026-12-21': 'Dec 21',
};

export function summarizeWebinarDeliveries(
  slots: readonly { day: string; daysLeft: number; kind: 'reminder' | 'countdown'; unlockAtIso: string }[],
  deliveries: readonly WebinarReminderDeliveryRow[],
  now = new Date(),
): WebinarDayDeliverySummary[] {
  const byDay = new Map<string, { reg: number; unreg: number; lastSentAt: string | null }>();
  for (const d of deliveries) {
    const bucket = byDay.get(d.campaign_day) ?? { reg: 0, unreg: 0, lastSentAt: null };
    if (d.audience === 'registered') bucket.reg += 1;
    else bucket.unreg += 1;
    if (!bucket.lastSentAt || d.sent_at > bucket.lastSentAt) {
      bucket.lastSentAt = d.sent_at;
    }
    byDay.set(d.campaign_day, bucket);
  }

  const nowMs = now.getTime();
  return slots.map(slot => {
    const bucket = byDay.get(slot.day) ?? { reg: 0, unreg: 0, lastSentAt: null };
    const total = bucket.reg + bucket.unreg;
    const unlockMs = Date.parse(slot.unlockAtIso);
    const status: WebinarDayDeliverySummary['status'] =
      total > 0 ? 'sent' : nowMs < unlockMs ? 'scheduled' : 'past_empty';
    return {
      day: slot.day,
      label: SHORT_MONTH_DAY[slot.day] ?? slot.day,
      kind: slot.kind,
      daysLeft: slot.daysLeft,
      registered: bucket.reg,
      unregistered: bucket.unreg,
      total,
      lastSentAt: bucket.lastSentAt,
      status,
    };
  });
}
