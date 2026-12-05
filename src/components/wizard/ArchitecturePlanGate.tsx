import { useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { ArrowLeft, ArrowRight, Check, FileText, Loader2, Paperclip, Ruler, X } from 'lucide-react';
import { useT, useLanguage } from '@/lib/i18n';
import type { TKey } from '@/lib/i18n/translate';
import {
  BOQ_ACCEPT_ATTR, FLOOR_PLAN_ACCEPT_ATTR, MAX_FILE_MB, fileProblem,
  isBoqFile, isFloorPlanFile,
} from '@/lib/documents/accepted-files';
import { extractBqTotal, extractFloorPlanFacts, canExtract, type FloorPlanFacts } from '@/lib/budget/extract-bq';
import { moneyPair } from '@/lib/budget/money-pair';
import { readPlanWithModel, mergeModelReading } from '@/lib/budget/model-plan-reading';
import { readUpload, type NamedSheetKind } from '@/lib/documents/plan-sheet';
import type { BqLineItem, BqReading } from '@/lib/budget/read-bq-total';
import { cn } from '@/lib/utils';
import { GroundworkLogo } from '@/components/ui/GroundworkLogo';
import { LanguageToggle } from '@/components/ui/LanguageToggle';
import { ThemeToggle } from '@/components/ui/ThemeToggle';
import { useHomePath } from '@/lib/auth/home-path';

// =========================================================
// "Does your project have an architecture plan?"
//
// Asked BEFORE the wizard, and the same question in the same words whether a client is
// setting up their own project or a partner contractor is doing it for them.
//
// ── Why it comes first ──────────────────────────────────────────────────────────────
// It is the document everything else depends on. Somebody with drawings and a priced
// bill of quantities has nothing to estimate — the BQ is the budget. Somebody without
// them has nothing to upload, and asking for a BQ at the end of an eleven-step form
// they were never going to fill is asking twice.
//
// ── Why it sits outside the wizard rather than inside it ────────────────────────────
// The wizard steps are hardcoded by number in the progress bar, the building
// preview and the shell. Inserting steps at the front would renumber all of them.
// Asking before it starts also matches what the branch actually is: a question about
// which flow you belong in, not a step within one.
// =========================================================

export type PlanAnswer =
  | { hasPlan: false }
  | {
      hasPlan: true;
      floorPlans: File[];
      bq: File | null;
      reading: BqReading | null;
      lineItems: BqLineItem[];
      floorPlanFacts: FloorPlanFacts[];
      /** A storey count the bill of quantities states, when the drawing did not. */
      bqStatedFloors: number | null;
    };

/** A sheet kind, as a person would name it. `unknown` is never shown — it is not a finding. */
const SHEET_KIND_KEYS = {
  floor_plan: 'planGate.sheetFloorPlan',
  site_plan:  'planGate.sheetSitePlan',
  foundation: 'planGate.sheetFoundation',
  structural: 'planGate.sheetStructural',
  elevation:  'planGate.sheetElevation',
  section:    'planGate.sheetSection',
  roof_plan:  'planGate.sheetRoofPlan',
  schedule:   'planGate.sheetSchedule',
} as const satisfies Record<NamedSheetKind, TKey>;


/**
 * Drawings may continue in the background after this grace period. A bill's amount
 * must finish before normal Continue; a slow bill instead offers an explicit manual
 * entry route, so leaving this component cannot silently drop its eventual total.
 */
const READ_GRACE_SECONDS = 20;

/** Versions are independent: replacing a drawing must not discard a bill's read. */
export function createDocumentReadRequests() {
  const generations = { floorPlan: 0, boq: 0 };
  return {
    begin(kind: keyof typeof generations) {
      const generation = ++generations[kind];
      return () => generation === generations[kind];
    },
    invalidate(kind: keyof typeof generations) { generations[kind]++; },
  };
}

export function ArchitecturePlanGate({
  onAnswered, onCancel, backLabel, currencyCode, fxRate, reviewMode = false,
}: {
  onAnswered: (answer: PlanAnswer) => void;
  onCancel?: () => void;
  backLabel?: string;
  /** The project country's currency and rate, so a bill can be shown in both. */
  currencyCode?: string | null;
  fxRate?: number | null;
  /** When returning via Back from Summary, open directly on the upload/review slide. */
  reviewMode?: boolean;
}) {
  const t = useT();
  const { lang } = useLanguage();
  const [slide, setSlide] = useState<'ask' | 'upload'>(reviewMode ? 'upload' : 'ask');
  const [selectedHasPlan, setSelectedHasPlan] = useState<boolean | null>(null);
  const [floorPlans, setFloorPlans] = useState<File[]>([]);
  /** The person confirmed an upload with no sign of a drawing IS their floor plan. Reset per upload. */
  const [planVouched, setPlanVouched] = useState(false);
  const [bq, setBq] = useState<File | null>(null);
  const [reading, setReading] = useState<BqReading | null>(null);
  const [lineItems, setLineItems] = useState<BqLineItem[]>([]);
  const [bqStatedFloors, setBqStatedFloors] = useState<number | null>(null);
  // The document's own currency wins over the country's: a bill priced in euros for a
  // build in Cameroon says so, and guessing XAF would misstate it by a factor of 600.
  const bqMoney = moneyPair(reading?.total ?? 0, reading?.currencyCode ?? currencyCode, fxRate);
  const [floorPlanFacts, setFloorPlanFacts] = useState<FloorPlanFacts[]>([]);
  // What the uploaded drawings add up to: a plan of a level, something else, or nothing
  // we could read. Derived rather than stored — it is a pure function of the readings.
  const uploadReading = readUpload(floorPlanFacts);
  /**
   * "a site layout and a foundation plan" — joined in the reader's own language.
   *
   * `Intl.ListFormat` rather than `join(', ')`, because French puts "et" where English
   * puts "and" and neither uses a comma before it.
   */
  const sheetKindList = (() => {
    const names = uploadReading.insteadFound
      .map(kind => t(SHEET_KIND_KEYS[kind]))
      .filter(Boolean);
    if (names.length < 2) return names[0] ?? '';
    try {
      return new Intl.ListFormat(lang === 'fr' ? 'fr' : 'en',
        { style: 'long', type: 'conjunction' }).format(names);
    } catch {
      return names.join(', ');
    }
  })();
  const [scanCount, setScanCount] = useState(0);
  /** Seconds the current read has been running, so the screen can say so. */
  const [readSeconds, setReadSeconds] = useState(0);
  const [readRequests] = useState(createDocumentReadRequests);
  const [boqScanning, setBoqScanning] = useState(false);
  const [boqReadStarted, setBoqReadStarted] = useState<number | null>(null);
  const [boqReadSeconds, setBoqReadSeconds] = useState(0);
  useEffect(() => {
    if (!boqScanning || boqReadStarted === null) { setBoqReadSeconds(0); return; }
    const id = setInterval(() => setBoqReadSeconds(Math.floor((Date.now() - boqReadStarted) / 1000)), 1000);
    return () => clearInterval(id);
  }, [boqScanning, boqReadStarted]);
  const scanning = scanCount > 0;

  /**
   * Count the wait out loud.
   *
   * A scanned plan is read page by page by Tesseract and can genuinely take a minute.
   * The screen used to say "Reading…" with no sense of whether that meant two seconds
   * or for ever, and the Continue button simply sat dead beneath it. A number moving
   * is the difference between "it is working" and "it is broken".
   */
  useEffect(() => {
    if (!scanning) { setReadSeconds(0); return; }
    const startedAt = Date.now();
    const id = setInterval(
      () => setReadSeconds(Math.round((Date.now() - startedAt) / 1000)), 1000);
    return () => clearInterval(id);
  }, [scanning]);

  /**
   * The read is taking long enough that the person should not be held by it.
   *
   * The read continues; only the hold is released. Whatever it finds still lands, and
   * the generation guard keeps a late answer from overwriting a newer pick.
   */
  const heldByRead = scanning && readSeconds < READ_GRACE_SECONDS;
  const [unreadable, setUnreadable] = useState(false);
  // The second, slower read. Never gates Continue — see `inspectFloorPlans`.
  const [looking, setLooking] = useState(false);
  // Counted out loud for the same reason the text read is: a spinner with no number
  // beside it cannot be told from a stall, and the drawing read is the longer of the two.
  const [lookSeconds, setLookSeconds] = useState(0);
  useEffect(() => {
    if (!looking) { setLookSeconds(0); return; }
    const startedAt = Date.now();
    const id = setInterval(
      () => setLookSeconds(Math.round((Date.now() - startedAt) / 1000)), 1000);
    return () => clearInterval(id);
  }, [looking]);
  // Read from a picture rather than from the file. Said plainly wherever the figure
  // appears: OCR confuses 8 with 3 and 1 with 7, and this number becomes ten payments.
  const [fromOcr, setFromOcr] = useState(false);
  const [error, setError] = useState<string | null>(null);

  /**
   * Read the plans twice: off the text layer, then by looking at them.
   *
   * The two are deliberately not awaited together. The extractor is instant and local
   * and its answer is what the budget is built from, so it goes on screen the moment
   * it is ready. The model read is a network call that costs money and takes seconds,
   * and it arrives afterwards to fill in what counting could not — above all how many
   * separate dwellings the layout holds, which decides whether this is one build or
   * three and which no string on a drawing ever states.
   *
   * `looking` is tracked apart from `scanCount` on purpose. Continue must not wait on
   * it: the extractor has already produced everything the next step needs, and a
   * model that is slow, unconfigured or down cannot be allowed to hold up a project.
   */
  async function inspectFloorPlans(files: File[]) {
    const isCurrent = readRequests.begin('floorPlan');
    setScanCount(count => count + 1);
    let facts: FloorPlanFacts[];
    try {
      // Read in full. `extractFloorPlanFacts` never throws — an unreadable sheet comes
      // back as "nothing stated", which is a true answer and not a failure.
      facts = await Promise.all(files.map(file => extractFloorPlanFacts(file)));
      if (!isCurrent()) return;
      setFloorPlanFacts(facts);
    } finally {
      setScanCount(count => Math.max(0, count - 1));
    }

    setLooking(true);
    try {
      const readings = await Promise.all(files.map(file => readPlanWithModel(file)));
      if (!isCurrent()) return;
      if (readings.every(reading => reading == null)) return;
      setFloorPlanFacts(facts.map((fact, i) => mergeModelReading(fact, readings[i] ?? null)));
    } finally {
      if (isCurrent()) setLooking(false);
    }
  }

  /**
   * Try to read a construction total out of the BQ as soon as it is picked.
   *
   * Only for the delimited formats `readBqTotal` genuinely handles. The figure is a
   * SUGGESTION — it is shown back with the row it came from, and confirmed later
   * against the budget, because it becomes ten stage payments.
   */
  async function inspect(file: File) {
    const isCurrent = readRequests.begin('boq');
    setReading(null);
    setLineItems([]);
    setBqStatedFloors(null);
    setUnreadable(false);
    setFromOcr(false);
    if (!canExtract(file.name)) { setUnreadable(true); return; }
    setBoqScanning(true);
    setBoqReadSeconds(0);
    setBoqReadStarted(Date.now());
    setScanCount(count => count + 1);
    try {
      const out = await extractBqTotal(file);
      if (!isCurrent()) return;
      setReading(out.reading);
      setLineItems(out.lineItems);
      setBqStatedFloors(out.statedFloors);
      setFromOcr(out.ocr);
      // Told apart on purpose: a file we could not read at all (a scanned PDF) is a
      // different thing to say than a file we read but found no total in.
      setUnreadable(!out.readable);
    } catch {
      if (!isCurrent()) return;
      setReading(null);
      setLineItems([]);
      setBqStatedFloors(null);
      setUnreadable(true);
    } finally {
      setScanCount(count => Math.max(0, count - 1));
      if (isCurrent()) setBoqScanning(false);
    }
  }

  if (slide === 'ask') {
    return (
      <Slide>
        <div className="mb-6">
          <span className="mb-4 inline-flex size-11 items-center justify-center rounded-full bg-brand-off-white">
            <Ruler className="size-5 text-brand-near-black" aria-hidden />
          </span>
          <h1 className="text-2xl font-bold leading-snug text-brand-near-black sm:text-3xl">
            {t('planGate.question')}
          </h1>
          <p className="mt-2 max-w-lg text-sm leading-relaxed text-brand-mid-grey">
            {t('planGate.questionBody')}
          </p>
        </div>

        <div className="grid gap-3 sm:grid-cols-2" data-tour="plan-question">
          <Choice
            id="plan-yes"
            title={t('planGate.yes')} body={t('planGate.yesBody')}
            selected={selectedHasPlan === true}
            onClick={() => { setError(null); setSelectedHasPlan(true); }}
          />
          <Choice
            id="plan-no"
            title={t('planGate.no')} body={t('planGate.noBody')}
            selected={selectedHasPlan === false}
            onClick={() => { setError(null); setSelectedHasPlan(false); }}
          />
        </div>

        <div className="mt-7 flex items-center gap-4">
          {onCancel && (
            <button
              type="button" onClick={onCancel}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-brand-mid-grey hover:text-brand-near-black"
            >
              <ArrowLeft className="size-3.5" aria-hidden />{backLabel ?? t('planGate.back')}
            </button>
          )}
          <motion.button
            type="button" whileTap={{ scale: 0.99 }}
            disabled={selectedHasPlan === null}
            onClick={() => {
              if (selectedHasPlan === true) setSlide('upload');
              else if (selectedHasPlan === false) onAnswered({ hasPlan: false });
            }}
            className="ml-auto inline-flex items-center gap-2 rounded-xl bg-brand-green px-5 py-3 text-sm font-semibold text-white disabled:opacity-40"
          >
            {t('planGate.continue')}<ArrowRight className="size-4" aria-hidden />
          </motion.button>
        </div>
      </Slide>
    );
  }

  return (
    <Slide>
      <div className="mb-6">
        <span className="mb-4 inline-flex size-11 items-center justify-center rounded-full bg-brand-off-white">
          <Paperclip className="size-5 text-brand-near-black" aria-hidden />
        </span>
        <h1 className="text-2xl font-bold leading-snug text-brand-near-black sm:text-3xl">
          {t('planGate.uploadTitle')}
        </h1>
      </div>

      <div className="space-y-3">
        <Drop
          label={t('planGate.floorPlan')} hint={t('planGate.floorPlanHint')}
          files={floorPlans} multiple kind="floorPlan" accept={FLOOR_PLAN_ACCEPT_ATTR}
          onPick={files => {
            const chosen = Array.isArray(files) ? files : files ? [files] : [];
            setError(null);
            readRequests.invalidate('floorPlan');
            setLooking(false);
            setFloorPlans(chosen);
            setPlanVouched(false);
            setFloorPlanFacts([]);
            if (chosen.length) void inspectFloorPlans(chosen);
          }}
          onError={setError}
        />
        <Drop
          label={t('planGate.bqOptional')} hint={t('planGate.bqOptionalHint')}
          file={bq} busy={boqScanning} kind="boq" accept={BOQ_ACCEPT_ATTR}
          onPick={selection => {
            const file = Array.isArray(selection) ? selection[0] ?? null : selection;
            setError(null);
            readRequests.invalidate('boq');
            setBq(file);
            setBoqScanning(false);
            setReading(null);
            setLineItems([]);
            setBqStatedFloors(null);
            setFromOcr(false);
            if (file) void inspect(file);
          }}
          onError={setError}
        />
      </div>

      {floorPlans.length > 0 && !bq && !uploadReading.notADrawing && (
        <p className="mt-4 rounded-xl border border-brand-green/25 bg-brand-green/[0.04] px-4 py-3 text-xs leading-relaxed text-brand-near-black dark:text-white" data-plan-without-boq-note>
          {t('planGate.noBoqNote')}
        </p>
      )}

      {/* The total and nothing else.
          
          It used to carry the row the figure came from ("NET PAYABLE 26,687,728") and
          the rate ("600 XAF = $1"). Both were there so the reading could be checked —
          but this screen's job is to say we read the bill, and the figure is confirmed
          again on the summary before anything is created. Stripped 29 October. */}
      {reading && (
        <div className="mt-4 rounded-xl border border-brand-border-grey bg-brand-off-white px-4 py-3">
          <p className="text-xs font-semibold text-brand-near-black">
            {t(fromOcr ? 'planGate.scannedTotal'
              : reading.confidence === 'grand' ? 'planGate.readTotal'
              : 'planGate.guessedTotal')}
          </p>
          {/* The bill's own currency, dollars beside it. */}
          <p className="mt-1 flex flex-wrap items-baseline gap-x-2">
            <span className="font-mono text-lg font-bold tabular-nums text-brand-near-black">
              {bqMoney.local}
            </span>
            {bqMoney.usd && (
              <span className="font-mono text-xs font-semibold tabular-nums text-brand-mid-grey">
                ≈ {bqMoney.usd}
              </span>
            )}
          </p>
          {/* Only a scan gets a caution, because only a scan can misread a digit.
              A clean read needs no paragraph — the figure is confirmed again on the
              summary step either way, so saying so here was noise. */}
          {fromOcr && (
            <p className="mt-2 text-[11px] leading-relaxed text-brand-mid-grey">
              {t('planGate.checkScanned')}
            </p>
          )}
        </div>
      )}
      {scanning && (
        /*
          * What is happening, how long it has been, and whether it is still worth
          * waiting for. The old version said "Reading…" and nothing else, beside a
          * Continue button it had silently disabled — so a slow OCR pass and a broken
          * screen looked exactly alike.
          */
        <div role="status" className="mt-4 space-y-1">
          <p className="flex items-center gap-2 text-xs text-brand-mid-grey">
            <Loader2 className="size-3.5 animate-spin" aria-hidden />
            {t('planGate.reading')}
            <span className="tabular-nums">{t('planGate.readingElapsed', { s: readSeconds })}</span>
          </p>
          <p className="pl-5 text-[11px] leading-relaxed text-brand-mid-grey">
            {t('planGate.readingScanned')}
          </p>
          {!heldByRead && !boqScanning && (
            // Released, and said so. The read carries on and its figures still land if
            // they arrive before this screen is left.
            <p className="pl-5 text-[11px] font-medium leading-relaxed text-brand-near-black dark:text-white">
              {t('planGate.readingContinueAnyway')}
            </p>
          )}
        </div>
      )}
      {looking && !scanning && (
        <div role="status" className="mt-3 space-y-1">
          <p className="flex items-center gap-2 text-xs text-brand-mid-grey">
            <Loader2 className="size-3.5 animate-spin" aria-hidden />{t('planGate.lookingAtPlan')}
          </p>
          <p className="pl-5 text-[11px] leading-relaxed text-brand-mid-grey tabular-nums">
            {t('planGate.lookingElapsed', { s: lookSeconds })}
          </p>
        </div>
      )}
      {/*
        * What they actually uploaded, when it is not a plan of a level.
        *
        * Of the eleven drawings contractors had filed as their floor plan on 9 Nov 2026,
        * seven were not: two site layouts, two foundation plans, two structural sets and
        * a sheet of elevations. A site layout and a foundation plan are both drawn in
        * plan view, so they look like the thing that was asked for — and three projects
        * reached a budget and a stage schedule on sheets showing no rooms at all.
        *
        * A notice, never a block. The drawing they have is still the drawing they have,
        * and Continue stays enabled: refusing the upload would make a reading into a
        * gate. Shown only once the reading has finished, so it cannot flash mid-scan.
        */}
      {!scanning && !looking && uploadReading.insteadFound.length > 0 && (
        <div className="mt-4 rounded-xl border border-brand-border-grey bg-brand-off-white px-4 py-3">
          <p className="text-xs font-semibold text-brand-near-black">
            {t('planGate.noFloorPlanTitle')}
          </p>
          <p className="mt-1 text-[11px] leading-relaxed text-brand-mid-grey">
            {t('planGate.noFloorPlanBody').replace('{kinds}', sheetKindList)}
          </p>
        </div>
      )}
      {/*
        * The one reading that IS a gate. Everything above is a notice because a wrong
        * sheet or an unreadable scan is still somebody's drawing. This is a document that
        * is not a drawing at all — an itinerary went through here on 16 November and a
        * budget was built from it. Nobody is stranded: "Back" leads to the answer for
        * somebody with no plan yet, and that path needs no file.
        */}
      {floorPlans.length > 0 && uploadReading.notADrawing && (
        <div role="alert" className="mt-4 rounded-xl border border-state-alert/40 bg-brand-off-white px-4 py-3">
          <p className="text-xs font-semibold text-brand-near-black">{t('planGate.notADrawingTitle')}</p>
          <p className="mt-1 text-[11px] leading-relaxed text-brand-mid-grey">{t('planGate.notADrawingBody')}</p>
        </div>
      )}
      {/* No sign of a drawing at all (18 Nov): flagged, and the person must say it IS their
          floor plan before the wizard carries on. Replaces the quiet "could not read" note. */}
      {!scanning && !looking && floorPlans.length > 0 && uploadReading.noPlanEvidence && (
        <div role="alert" data-plan-unproven className="mt-4 rounded-xl border border-state-held/50 bg-[#fbf8f2] px-4 py-3 dark:bg-[#231f17]">
          <p className="text-xs font-semibold text-brand-near-black dark:text-white">{t('planGate.noEvidenceTitle')}</p>
          <p className="mt-1 text-[11px] leading-relaxed text-brand-mid-grey">{t('planGate.noEvidenceBody')}</p>
          <label className="mt-2.5 flex items-start gap-2 text-xs font-medium text-brand-near-black dark:text-white">
            <input type="checkbox" checked={planVouched} onChange={e => setPlanVouched(e.target.checked)} className="mt-0.5 size-4 accent-brand-green" />
            {t('planGate.noEvidenceConfirm')}
          </label>
        </div>
      )}
      {!scanning && !looking && floorPlans.length > 0 && uploadReading.unreadable && !uploadReading.noPlanEvidence && (
        <p className="mt-4 rounded-xl bg-brand-off-white px-4 py-3 text-xs leading-relaxed text-brand-mid-grey">
          {t('planGate.noFloorPlanUnreadable')}
        </p>
      )}
      {bq && !reading && !scanning && (
        <p className="mt-4 rounded-xl bg-brand-off-white px-4 py-3 text-xs leading-relaxed text-brand-mid-grey">
          {t(unreadable ? 'planGate.couldNotRead' : 'planGate.noTotalFound')}
        </p>
      )}
      {/* The per-plan details — bedrooms, bathrooms, kitchens, living rooms — used to
          be listed here as each drawing was read. Removed 29 October with the same
          block on the summary: a CAD plan set repeats its rooms across sheets, so the
          counts came out wrong often enough to mislead (15 bathrooms and no bedrooms
          on a five-bed house). Nothing in `lib/budget` reads them. */}
      {bq && lineItems.length === 0 && !scanning && (
        <p className="mt-2 text-xs text-brand-mid-grey">
          {t('planGate.noLineItems')}
        </p>
      )}

      {boqScanning && boqReadSeconds >= READ_GRACE_SECONDS && floorPlans.length > 0 && bq && !uploadReading.notADrawing && (
        <div className="mt-4 space-y-2">
          <p className="text-xs text-brand-mid-grey">{t('planGate.boqStillReading')}</p>
          <button type="button" className="text-sm font-semibold underline underline-offset-4"
            onClick={() => {
              readRequests.invalidate('boq');
              setBoqScanning(false);
              onAnswered({ hasPlan: true, floorPlans, bq, reading: null, lineItems: [],
                floorPlanFacts, bqStatedFloors: null });
            }}>
            {t('planGate.enterTotalManually')}
          </button>
        </div>
      )}

      {error && <p role="alert" className="mt-3 text-xs text-state-alert">{error}</p>}

      <div className="mt-7 flex items-center gap-4">
        <button
          type="button" onClick={() => { setError(null); setSlide('ask'); }}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-brand-mid-grey hover:text-brand-near-black"
        >
          <ArrowLeft className="size-3.5" aria-hidden />{t('planGate.back')}
        </button>
        {/* A disabled fieldset disables the button inside it. The refusal of a document
            that is not a drawing is held here, apart from the button's own condition,
            which is about the two files being present and read. */}
        <fieldset disabled={uploadReading.notADrawing} data-refused={uploadReading.notADrawing || undefined} className="m-0 ml-auto min-w-0 border-0 p-0">
        <motion.button
          type="button" whileTap={{ scale: 0.99 }}
          // Floor plan is required; BOQ is optional. If a BOQ was attached, wait for its read
          // or let the user take the manual-entry shortcut after the grace period.
          disabled={!floorPlans.length || heldByRead || boqScanning || (uploadReading.noPlanEvidence && !planVouched)}
          onClick={() => { if (!uploadReading.notADrawing && !(uploadReading.noPlanEvidence && !planVouched)) onAnswered({
            hasPlan: true, floorPlans, bq, reading, lineItems, floorPlanFacts, bqStatedFloors,
          }); }}
          className="ml-auto inline-flex items-center gap-2 rounded-xl bg-brand-green px-5 py-3 text-sm font-semibold text-white disabled:opacity-40"
        >
          {scanning && <Loader2 className="size-4 animate-spin" aria-hidden />}
          {t('planGate.continue')}<ArrowRight className="size-4" aria-hidden />
        </motion.button>
        </fieldset>
      </div>
    </Slide>
  );
}

/**
 * The page this question is asked on.
 *
 * 30 Oct 2026. This used to be a bare `max-w-2xl` box. It is rendered INSTEAD of the
 * step component, and the step component is what renders `WizardShell` — so on this
 * one screen the whole frame vanished: no background below the content, no logo, no
 * language or theme control, and no way out of the wizard except pressing Back twice.
 * A contractor who opened it saw half a dark panel on a white page and reported that
 * something weird had happened.
 *
 * It does not get the progress bar or the building preview. Those are per numbered
 * step and this is deliberately not one — it is a question asked on the way past. It
 * does get the frame, because every screen in the product has one.
 */
function Slide({ children }: { children: React.ReactNode }) {
  // Where the logo goes. The wizard is reached from the contractor surface as well as
  // the client one, and sending everybody to `/dashboard` is how a contractor ended up
  // in the client view — the redirect Philip reported twice.
  const home = useHomePath();

  return (
    <div className="flex min-h-dvh flex-col bg-white">
      <header className="safe-top shrink-0 border-b border-brand-border-grey dark:border-[#2c2c2c]">
        <div className="flex items-center justify-between px-4 py-3.5 sm:px-10 sm:py-4">
          <GroundworkLogo linkTo={home ?? '/'} />
          <div className="flex items-center gap-2">
            <LanguageToggle compact />
            <ThemeToggle compact />
          </div>
        </div>
      </header>

      <main className="safe-bottom-bar flex-1 overflow-y-auto">
        <motion.div
          initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.25, ease: 'easeOut' }}
          className="mx-auto w-full max-w-2xl px-6 py-10 sm:px-10 sm:py-14"
        >
          {children}
        </motion.div>
      </main>
    </div>
  );
}

function Choice({ id, title, body, selected, onClick }: {
  id: string; title: string; body: string; selected: boolean; onClick: () => void;
}) {
  return (
    <button
      id={id} type="button" onClick={onClick} aria-pressed={selected}
      className={cn(
        'group rounded-2xl border border-brand-border-grey bg-white p-5 text-left transition-colors hover:border-brand-near-black',
        selected && 'border-brand-near-black bg-brand-off-white',
      )}
    >
      <span className="flex items-center justify-between gap-2">
        <span className="text-base font-semibold text-brand-near-black">{title}</span>
        <ArrowRight className="size-4 shrink-0 text-brand-mid-grey transition-transform group-hover:translate-x-0.5" aria-hidden />
      </span>
      <span className="mt-1.5 block text-xs leading-relaxed text-brand-mid-grey">{body}</span>
    </button>
  );
}

function Drop({ label, hint, file, files = [], multiple = false, kind, accept, busy, onPick, onError }: {
  label: string; hint: string; file?: File | null; files?: File[]; multiple?: boolean; busy?: boolean;
  kind: 'floorPlan' | 'boq'; accept: string;
  onPick: (f: File | File[] | null) => void;
  onError: (message: string) => void;
}) {
  const t = useT();
  const ref = useRef<HTMLInputElement>(null);
  const selectedFiles = multiple ? files : file ? [file] : [];
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-brand-border-grey p-4">
      <div className="min-w-0">
        <p className="text-sm font-medium text-brand-near-black">{label}</p>
        <p className="mt-0.5 truncate text-xs text-brand-mid-grey">
          {selectedFiles.length
            ? <span className="inline-flex items-center gap-1 text-state-success"><Check className="size-3" aria-hidden />{selectedFiles.map(f => f.name).join(', ')}</span>
            : hint}
        </p>
      </div>
      <div className="flex shrink-0 items-center gap-2">
        {selectedFiles.length > 0 && (
          <button
            type="button" onClick={() => { onPick(multiple ? [] : null); if (ref.current) ref.current.value = ''; }}
            aria-label={t('planGate.remove')}
            className="rounded-lg p-1.5 text-brand-mid-grey hover:bg-brand-off-white"
          >
            <X className="size-4" aria-hidden />
          </button>
        )}
        <button
          type="button" onClick={() => ref.current?.click()}
          className="inline-flex items-center gap-1.5 rounded-lg border border-brand-border-grey px-3.5 py-2 text-xs font-semibold text-brand-near-black"
        >
          {busy ? <Loader2 className="size-3.5 animate-spin" aria-hidden /> : <FileText className="size-3.5" aria-hidden />}
          {multiple && selectedFiles.length
            ? t('planGate.addMore')
            : selectedFiles.length
              ? t('planGate.replace')
              : t('planGate.choose')}
        </button>
      </div>
      <input
        ref={ref} type="file" className="sr-only" accept={accept} multiple={multiple}
        onChange={e => {
          const pickedFiles = [...(e.target.files ?? [])];
          e.target.value = '';
          if (!pickedFiles.length) return;
          // The same size and type rules the rest of the product applies, so a file
          // accepted here cannot be refused by storage a moment later.
          for (const picked of pickedFiles) {
            const generalProblem = fileProblem(picked);
            const roleProblem = kind === 'boq'
              ? isBoqFile(picked) ? null : 'type'
              : isFloorPlanFile(picked) ? null : 'type';
            const problem = generalProblem ?? roleProblem;
            if (problem) {
              onError(t(problem === 'size' ? 'wizard.confirmBudget.quoteTooLarge'
                                           : 'wizard.confirmBudget.quoteBadType', { mb: MAX_FILE_MB }));
              return;
            }
          }
          if (multiple) {
            const merged = [...selectedFiles, ...pickedFiles]
              .filter((candidate, index, all) =>
                index === all.findIndex(file =>
                  file.name === candidate.name
                  && file.size === candidate.size
                  && file.lastModified === candidate.lastModified,
                ));
            onPick(merged);
            return;
          }
          onPick(pickedFiles[0]);
        }}
      />
    </div>
  );
}
