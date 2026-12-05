import { useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { CheckCircle2, Loader2, Upload, X, Plus, Info, AlertTriangle, Save, ChevronLeft, ChevronRight } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import { useLanguage, type TKey } from '@/lib/i18n';
import { COUNTRIES, DEFAULT_COUNTRY_CODE } from '@/lib/countries';
import { isValidEmail } from '@/lib/email/is-valid-email';
import { PhoneField } from '@/components/ui/PhoneField';
import { isValidPhone } from '@/lib/phone';
import { STEPS } from '@/lib/contractor/application-steps';
import {
  CONTRACTOR_ROLES, credentialTrack, qualifies, submitContractorApplication,
  uploadCredential,
  type ContractorApplicationInput, type ContractorRole,
  type ProjectEntry, type UploadedFile,
} from '@/lib/supabase/contractor-applications';
import { YEARS_KEYS, OPERATES_KEYS, PROJECT_TYPE_KEYS, CONCURRENT_KEYS } from '@/lib/contractor/application-options';
import {
  clearDraftId, draftId, markDraftSubmitted, saveApplicationDraft, fetchDraftPayload, existingDraftId,
} from '@/lib/supabase/application-drafts';

// ── Shared field primitives ───────────────────────────────
// Deliberately mirrors the auth form: Label above Input, 1.5 gap, same Input
// component. A form should look like a Groundwork form wherever it appears.

function Field({ label, hint, required, htmlFor, children }: {
  label: string; hint?: string; required?: boolean; htmlFor?: string; children: React.ReactNode;
}) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={htmlFor}>
        {label}
        {required && <span className="text-state-alert">*</span>}
      </Label>
      {children}
      {hint && <p className="text-[11px] text-brand-mid-grey">{hint}</p>}
    </div>
  );
}

/**
 * The numeric badge that used to sit here is gone. It counted 1..9 through the sections,
 * which now sit across six steps — so "3" appearing under "Step 2 of 6" read as a
 * contradiction. Numbering belongs to the step header; a section keeps its name.
 */
function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-4">
      <div className="flex items-center gap-2.5 pt-2">
        <h3 className="text-sm font-bold text-brand-near-black">{title}</h3>
        <div className="flex-1 h-px bg-brand-border-grey" />
      </div>
      {children}
    </section>
  );
}


function Textarea({ id, value, onChange, rows = 3 }: {
  id?: string; value: string; onChange: (v: string) => void; rows?: number;
}) {
  return (
    <textarea
      id={id}
      rows={rows}
      value={value}
      onChange={e => onChange(e.target.value)}
      className="flex w-full min-w-0 rounded-md border border-brand-border-grey bg-white px-3 py-2 text-base sm:text-sm text-brand-near-black outline-none transition-colors placeholder:text-brand-mid-grey focus-visible:border-brand-near-black resize-y"
    />
  );
}

function Select({ id, value, onChange, children }: {
  id?: string; value: string; onChange: (v: string) => void; children: React.ReactNode;
}) {
  return (
    <select
      id={id}
      value={value}
      onChange={e => onChange(e.target.value)}
      className="flex h-10 w-full min-w-0 rounded-md border border-brand-border-grey bg-white px-3 py-2 text-base sm:text-sm text-brand-near-black outline-none transition-colors focus-visible:border-brand-near-black"
    >
      {children}
    </select>
  );
}

function YesNo({ label, hint, value, onChange }: {
  label: string; hint?: string; value: boolean | null; onChange: (v: boolean) => void;
}) {
  const { t } = useLanguage();
  return (
    <div className="space-y-1.5">
      <Label>{label}<span className="text-state-alert">*</span></Label>
      {/* Sits between the question and the answer on purpose. A term someone does not
          know is not a detail to be footnoted — if they have to guess what they are
          agreeing to, the answer we get back is worthless. */}
      {hint && (
        <p className="rounded-xl bg-brand-off-white px-3.5 py-2.5 text-[11px] leading-relaxed text-brand-mid-grey">
          {hint}
        </p>
      )}
      <div className="flex gap-2">
        {[true, false].map(v => (
          <button
            key={String(v)}
            type="button"
            onClick={() => onChange(v)}
            className={cn(
              'flex-1 rounded-md border px-4 py-2 text-sm font-medium transition-colors',
              value === v
                ? 'border-brand-green bg-brand-green text-white'
                : 'border-brand-border-grey bg-white text-brand-mid-grey hover:border-brand-near-black',
            )}
          >
            {v ? t('contractorApply.form.yes') : t('contractorApply.form.no')}
          </button>
        ))}
      </div>
    </div>
  );
}

function CheckGroup({ label, options, selected, onToggle, required }: {
  label: string;
  options: { key: string; label: string }[];
  selected: string[];
  onToggle: (key: string) => void;
  required?: boolean;
}) {
  return (
    <div className="space-y-1.5">
      <Label>
        {label}{required && <span className="text-state-alert"> *</span>}
      </Label>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
        {options.map(o => {
          const on = selected.includes(o.key);
          return (
            <button
              key={o.key}
              type="button"
              onClick={() => onToggle(o.key)}
              className={cn(
                'flex items-center gap-2 rounded-md border px-3 py-2 text-left text-xs transition-colors',
                on ? 'border-brand-near-black bg-brand-off-white text-brand-near-black'
                   : 'border-brand-border-grey bg-white text-brand-mid-grey hover:border-brand-near-black',
              )}
            >
              <span className={cn(
                'flex size-4 shrink-0 items-center justify-center rounded border',
                on ? 'border-brand-green bg-brand-green' : 'border-brand-border-grey',
              )}>
                {on && <CheckCircle2 className="size-3 text-white" />}
              </span>
              {o.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

const emptyProject = (): ProjectEntry => ({
  name: '', location: '', budget: '', role: '', year: '',
  refName: '', refPhone: '', refEmail: '',
});

// ── Main form ─────────────────────────────────────────────

export default function ContractorApplicationForm({ onSuccess }: { onSuccess?: () => void }) {
  const { t, lang } = useLanguage();
  const f = (k: string, p?: Record<string, string | number>) =>
    t(`contractorApply.form.${k}` as TKey, p);

  // Section 1
  const [fullName, setFullName]         = useState('');
  const [businessName, setBusinessName] = useState('');
  const [phone, setPhone]               = useState('');
  const [email, setEmail]               = useState('');
  const [country, setCountry]           = useState(DEFAULT_COUNTRY_CODE);
  const [city, setCity]                 = useState('');
  const [portfolioUrl, setPortfolioUrl] = useState('');
  // Section 2
  const [role, setRole]           = useState<ContractorRole | ''>('');
  const [roleOther, setRoleOther] = useState('');
  // Section 3
  const [years, setYears]             = useState('');
  const [operatesAs, setOperatesAs]   = useState('');
  const [teamSize, setTeamSize]       = useState('');
  const [projectTypes, setProjectTypes] = useState<string[]>([]);
  // Section 4
  const [cred, setCred]       = useState<Record<string, string | string[] | boolean>>({});
  const [files, setFiles]     = useState<UploadedFile[]>([]);
  const [pending, setPending] = useState<File[]>([]);
  const fileRef = useRef<HTMLInputElement>(null);
  // Section 5
  const [projects, setProjects] = useState<ProjectEntry[]>([emptyProject(), emptyProject(), emptyProject()]);
  // Section 6
  const [milestones, setMilestones]     = useState<boolean | null>(null);
  const [verification, setVerification] = useState<boolean | null>(null);
  const [noSidePay, setNoSidePay]       = useState<boolean | null>(null);
  // Section 7
  const [videoUrl, setVideoUrl]             = useState('');
  const [whyJoin, setWhyJoin]               = useState('');
  const [differentiator, setDifferentiator] = useState('');
  const [readyEarly, setReadyEarly]         = useState<boolean | null>(null);
  // Section 8
  const [regions, setRegions]       = useState('');
  const [concurrent, setConcurrent] = useState('');
  // Section 9
  const [agreed, setAgreed] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError]           = useState<string | null>(null);
  const [done, setDone]             = useState(false);

  // ── Draft capture ───────────────────────────────────────
  // This form asks for nineteen things, three past projects and a document upload.
  // Everyone who starts it and stops half way is a contractor we wanted and never hear
  // from again. So what has been typed is written server-side as they go, and the
  // notice rendered under the header is what makes that honest — it is part of the
  // feature, not decoration. See supabase/migrations/043_application_drafts.sql.
  // Read BEFORE draftRef, and that ordering is load-bearing: `draftId()` mints and stores
  // an id when none exists, so once the next line has run every visitor looks like a
  // returning one. This is the only moment the answer is still knowable.
  const hadDraftRef = useRef(existingDraftId());
  const draftRef = useRef(draftId());
  const [draftSaved, setDraftSaved] = useState(false);
  const [resumed, setResumed] = useState(false);

  const track = role ? credentialTrack(role) : null;
  const setC = (k: string, v: string | string[] | boolean) => setCred(p => ({ ...p, [k]: v }));
  const toggleIn = (arr: string[], k: string) =>
    arr.includes(k) ? arr.filter(x => x !== k) : [...arr, k];

  const willDisqualify =
    milestones === false || verification === false || noSidePay === false;

  // Everything the form holds, in one object. Serialised rather than listed as
  // twenty-odd effect dependencies — what the autosave needs to know is "something
  // changed", not which thing. File contents are not included; only their names, since
  // the credential bucket is the place for the files themselves.
  const snapshot = {
    fullName, businessName, phone, email, country, city, portfolioUrl,
    role, roleOther, years, operatesAs, teamSize, projectTypes,
    credentials: cred,
    uploads: files.map(x => x.label), pendingUploads: pending.map(x => x.name),
    projects, milestones, verification, noSidePay,
    videoUrl, whyJoin, differentiator, readyEarly, regions, concurrent, agreed,
  };
  const serialised = JSON.stringify(snapshot);

  // The same conditions handleSubmit enforces, counted rather than checked. Keeping the
  // two lists side by side is what stops the progress figure drifting away from what
  // actually blocks submission — an admin chasing someone shown at 95% should find them
  // one field short, not ten.
  const complete = [
    !!fullName, !!businessName, !!phone, !!email, !!country, !!city, !!role,
    !!years, !!operatesAs, !!whyJoin, !!differentiator, !!regions, !!concurrent,
    projectTypes.length > 0,
    files.length + pending.length > 0,
    // A project only counts once its reference is contactable — see handleSubmit, which
    // enforces the same three conditions. References are verified before anyone is
    // accepted, so an unreachable one makes the project useless as evidence.
    projects.filter(p => p.name.trim() && p.location.trim() && isValidEmail(p.refEmail.trim())).length >= 3,
    milestones !== null, verification !== null, noSidePay !== null,
    readyEarly !== null, agreed,
  ];
  const progressPct = Math.round((100 * complete.filter(Boolean).length) / complete.length);

  const [step, setStep] = useState(0);
  /**
   * Progress through the *steps*, which is what the bar shows. Deliberately not the
   * field-level `progressPct` above: that one jumps around as optional fields are filled,
   * and a bar that moves backwards is worse than no bar. This one only ever advances.
   */

  const stepTop = useRef<HTMLDivElement>(null);
  const lastStep = STEPS.length - 1;
  const stepPct  = Math.round(((step + 1) / STEPS.length) * 100);

  /**
   * The rules, per step — and the only copy of them.
   *
   * `handleSubmit` runs this across every step rather than repeating the checks, because
   * the two drifting apart is the failure that matters here: a final submit that demands
   * something the wizard never asked for leaves the applicant reading an error about a
   * page they cannot see.
   */
  function stepError(i: number): string | null {
    switch (STEPS[i]?.key) {
      case 'identity':
        if (!fullName || !businessName || !phone || !email || !country || !city) return f('errorRequired');
        if (!isValidPhone(phone)) return f('errorPhone');
        if (!isValidEmail(email)) return f('errorEmail');
        return null;

      case 'category':
        // Role gates the credential questions further on, so it cannot be skipped.
        if (!role) return f('errorRequired');
        // "Other" with nothing beside it is not an answer. It also reaches the CRM as
        // the literal word — and from there into a WhatsApp message addressed to the
        // person whose trade it was supposed to name.
        if (role === 'other' && !roleOther.trim()) return f('errorRoleOther');
        return null;

      case 'experience':
        if (!years || !operatesAs) return f('errorRequired');
        if (projectTypes.length === 0) return f('errorProjectTypes');
        return null;

      case 'credentials':
        // Credentials are what makes an application reviewable — a role's documents are
        // the only evidence behind every other claim on the form. Checked before the
        // upload loop so nobody waits on a transfer only to be told it was needed.
        if (files.length + pending.length === 0) return f('errorDocuments');
        if (!agreed) return f('errorRequired');
        return null;

      case 'projects': {
        // Indexes are kept against `projects`, not a filtered copy, because every number
        // in these messages is a row the applicant has to scroll back to.
        const touched  = (pr: ProjectEntry) => Object.values(pr).some(v => v.trim());
        const isFilled = (pr: ProjectEntry) => !!(pr.name.trim() && pr.location.trim());

        if (projects.filter(isFilled).length < 3) {
          const partial = projects.findIndex(pr => touched(pr) && !isFilled(pr));
          return partial === -1 ? f('errorProjects') : f('errorProjectIncomplete', { n: partial + 1 });
        }
        // Separate from the count so the two failures read differently: "fewer than three
        // projects" and "project 2's reference cannot be reached" are different problems.
        const unreachable = projects.findIndex(pr => isFilled(pr) && !isValidEmail(pr.refEmail.trim()));
        if (unreachable !== -1) return f('errorRefEmail', { n: unreachable + 1 });
        return null;
      }

      case 'standards':
        if (milestones === null || verification === null || noSidePay === null) return f('errorRequired');
        return null;

      case 'alignment':
        if (!whyJoin || !differentiator || readyEarly === null) return f('errorRequired');
        return null;

      case 'capacity':
        if (!regions || !concurrent) return f('errorRequired');
        return null;

      default:
        return null;
    }
  }

  /** Is section `n` on the step being shown? Sections are wrapped in this, not sliced. */
  const onStep = (n: number) => STEPS[step]?.sections.includes(n) ?? false;

  /**
   * After a resume, open the step they had actually got to.
   *
   * Restoring seven screens of answers and then showing step 1 makes someone re-walk the
   * whole form to find where they were. Runs after the restore has committed — `resumed`
   * flipping is what schedules it — and picks the first step that is still incomplete,
   * which is a better answer than a stored cursor: it survives the steps being reordered
   * and it lands on a real gap rather than on wherever they happened to close the tab.
   */
  useEffect(() => {
    if (!resumed) return;
    const firstGap = STEPS.findIndex((_, i) => stepError(i) !== null);
    setStep(firstGap === -1 ? lastStep : firstGap);
    // Only when a resume happens; `stepError` reads state that is settled by then.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resumed]);

  function goTo(i: number) {
    setStep(Math.max(0, Math.min(lastStep, i)));
    setError(null);
    // Without this a step opens scrolled to wherever the previous one ended, which on a
    // phone is usually somewhere past its own heading.
    requestAnimationFrame(() => stepTop.current?.scrollIntoView({ block: 'start', behavior: 'smooth' }));
  }

  function next() {
    const problem = stepError(step);
    if (problem) { setError(problem); return; }
    goTo(step + 1);
  }


  /**
   * Resume where they left off.
   *
   * The form has always promised this — "you can close this page and finish later" — and
   * until migration 052 it was not true: drafts were write-only, so everybody started
   * again from blank. With eight steps that is seven screens of work thrown away by
   * closing a tab to go and find a reference's phone number.
   *
   * Runs once, and only onto an untouched form. If the draft is slow to arrive and the
   * applicant has already started typing, their typing wins — overwriting what someone is
   * in the middle of is worse than not restoring at all.
   *
   * Documents are the one thing that cannot come back: a browser cannot rehydrate a File,
   * and the draft only ever stored their names. They are on the last step, so this costs
   * nothing unless the applicant had already reached it.
   */
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      // Only ask if this browser had an id before the page loaded.
      const prior = hadDraftRef.current;
      if (!prior) return;

      const saved = await fetchDraftPayload(prior);
      if (cancelled || !saved) return;

      const str  = (v: unknown) => (typeof v === 'string' ? v : '');
      const bool = (v: unknown) => (typeof v === 'boolean' ? v : null);
      const list = <T,>(v: unknown) => (Array.isArray(v) ? (v as T[]) : null);

      setFullName(prev => (prev ? prev : str(saved.fullName)));
      setBusinessName(prev => (prev ? prev : str(saved.businessName)));
      setPhone(prev => (prev ? prev : str(saved.phone)));
      setEmail(prev => (prev ? prev : str(saved.email)));
      setCity(prev => (prev ? prev : str(saved.city)));
      setPortfolioUrl(prev => (prev ? prev : str(saved.portfolioUrl)));
      setRoleOther(prev => (prev ? prev : str(saved.roleOther)));
      setYears(prev => (prev ? prev : str(saved.years)));
      setOperatesAs(prev => (prev ? prev : str(saved.operatesAs)));
      setTeamSize(prev => (prev ? prev : str(saved.teamSize)));
      setVideoUrl(prev => (prev ? prev : str(saved.videoUrl)));
      setWhyJoin(prev => (prev ? prev : str(saved.whyJoin)));
      setDifferentiator(prev => (prev ? prev : str(saved.differentiator)));
      setRegions(prev => (prev ? prev : str(saved.regions)));
      setConcurrent(prev => (prev ? prev : str(saved.concurrent)));

      // Country is pre-filled with Cameroon, so "untouched" cannot be tested by emptiness.
      if (str(saved.country)) setCountry(str(saved.country));
      // `role` is a union, not a string: only restore a value the form still offers.
      const savedRole = str(saved.role) as ContractorRole | '';
      if (savedRole && (CONTRACTOR_ROLES as readonly string[]).includes(savedRole)) {
        setRole(prev => (prev ? prev : savedRole));
      }

      const types = list<string>(saved.projectTypes);
      if (types) setProjectTypes(prev => (prev.length ? prev : types));

      const projs = list<ProjectEntry>(saved.projects);
      if (projs?.length) setProjects(prev => (prev.some(x => Object.values(x).some(v => v.trim())) ? prev : projs));

      if (saved.credentials && typeof saved.credentials === 'object') {
        setCred(prev => (Object.keys(prev).length ? prev : saved.credentials as Record<string, string | string[] | boolean>));
      }

      setMilestones(prev => (prev === null ? bool(saved.milestones) : prev));
      setVerification(prev => (prev === null ? bool(saved.verification) : prev));
      setNoSidePay(prev => (prev === null ? bool(saved.noSidePay) : prev));
      setReadyEarly(prev => (prev === null ? bool(saved.readyEarly) : prev));
      if (saved.agreed === true) setAgreed(prev => prev || true);

      setResumed(true);
    })();
    return () => { cancelled = true; };
    // Once, on mount. `draftRef` is a ref and never changes identity.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    // No contact detail means nothing to follow up on, and it also stops a row being
    // created for every visitor who merely opens the page and reads it.
    if (done || (!email.trim() && !phone.trim())) return;

    // Two seconds after they stop typing, not on every keystroke.
    const timer = setTimeout(() => {
      void saveApplicationDraft(draftRef.current, {
        fullName, email, phone, role: role || undefined,
        payload: snapshot, progressPct,
      }).then(ok => { if (ok) setDraftSaved(true); });
    }, 2_000);
    return () => clearTimeout(timer);
    // `serialised` stands in for every field in `snapshot`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [serialised, done]);

  function updateProject(i: number, patch: Partial<ProjectEntry>) {
    setProjects(p => p.map((x, idx) => (idx === i ? { ...x, ...patch } : x)));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    // Every step in order, so the first thing wrong is also the earliest thing wrong —
    // and the applicant is taken to the page that holds it rather than being told about
    // a field that is not on screen.
    for (let i = 0; i < STEPS.length; i++) {
      const problem = stepError(i);
      if (problem) {
        goTo(i);
        setError(problem);
        return;
      }
    }

    setSubmitting(true);
    try {
      // Upload credentials first so their storage paths are part of the saved row.
      // A submission id namespaces them; the bucket is private and write-only.
      const submissionId = crypto.randomUUID();
      const uploaded: UploadedFile[] = [...files];
      for (const file of pending) {
        try {
          uploaded.push(await uploadCredential(file, file.name, submissionId));
        } catch {
          // One failed attachment among several must not cost someone their whole
          // application — the rest still arrive and an admin can chase the gap.
        }
      }

      // But documents are mandatory now, so an application with none of them is not
      // reviewable. Losing every upload means the transfer failed, not that they had
      // nothing to send; submitting silently would look like success and produce an
      // application no admin could act on.
      if (uploaded.length === 0) {
        setSubmitting(false);
        setError(f('errorUploadFailed'));
        return;
      }

      // `stepError` has already established these four are answered — but that proof
      // lives inside a function and the compiler cannot follow it there. Re-checking is
      // cheap and keeps the payload honestly typed instead of asserted with `!`.
      if (milestones === null || verification === null || noSidePay === null || readyEarly === null) {
        setSubmitting(false);
        setError(f('errorRequired'));
        return;
      }

      // Rows that count as a project: the same test `stepError` used to require three.
      // Half-filled rows are dropped rather than submitted as empty history.
      const filled = projects.filter(pr => pr.name.trim() && pr.location.trim());

      const input: ContractorApplicationInput = {
        fullName, businessName, phone, email, country, city, portfolioUrl,
        role: role as ContractorRole, roleOther,
        yearsExperience: years, operatesAs, teamSize, projectTypes,
        credentials: cred, uploads: uploaded,
        projects: filled,
        acceptsMilestones: milestones, acceptsVerification: verification,
        acceptsNoSidePay: noSidePay,
        videoUrl, whyJoin, differentiator, readyForEarly: readyEarly,
        regions, concurrentProjects: concurrent,
        agreedToTerms: agreed,
        lang,
      };

      const applicationId = await submitContractorApplication(input);

      // Ties the draft to the finished application, which is what takes this person off
      // the follow-up list. Fire-and-forget for the same reason as the mail below: they
      // are already through, and a bookkeeping failure must not read as a failed submit.
      void markDraftSubmitted(draftRef.current, applicationId);
      clearDraftId();

      // Sends the applicant's copy AND the alert to the team inbox. Fire-and-forget:
      // the application is already saved and a mail failure must not read as a failed
      // submission. Only the id is sent — the endpoint derives both recipients from the
      // stored row, so this cannot be used to send mail to an arbitrary address.
      void fetch('/api/contractor-application-notify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ applicationId }),
        keepalive: true,
      }).catch(() => { /* logged server-side; the applicant is already through */ });

      setDone(true);
      onSuccess?.();
    } catch {
      setError(f('errorGeneric'));
    } finally {
      setSubmitting(false);
    }
  }

  // ── Success ─────────────────────────────────────────────
  if (done) {
    return (
      <motion.div
        initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}
        className="text-center py-10 px-4"
      >
        <span className="inline-flex size-14 items-center justify-center rounded-full bg-brand-green mb-5">
          <CheckCircle2 className="size-7 text-white" />
        </span>
        <h3 className="font-sans text-xl font-bold text-brand-near-black">{f('successTitle')}</h3>
        <p className="text-sm text-brand-mid-grey mt-2 leading-relaxed max-w-sm mx-auto">
          {f('successBody')}
        </p>
      </motion.div>
    );
  }

  const roleOpts  = CONTRACTOR_ROLES.map(r => ({ key: r, label: f(`role.${r}`) }));
  const typeKeys  = PROJECT_TYPE_KEYS;
  const legalKeys = ['land_verification','contract_drafting','property_transfer','dispute_resolution','title_review','other'];

  return (
    // noValidate: the browser's own bubbles would otherwise pre-empt handleSubmit for
    // every type="email"/type="url" field here, and they are untranslated and point at a
    // field that is usually scrolled off-screen. This form already writes its own message
    // for each of those cases — errorEmail existed and was unreachable until now.
    <form
      onSubmit={handleSubmit}
      noValidate
      className="space-y-7"
      onKeyDown={e => {
        // Enter used to submit from anywhere. On a stepped form that means validating
        // pages the applicant has not reached yet and throwing them back to step one.
        // Here it does the obvious thing instead: moves on.
        if (e.key !== 'Enter' || step >= lastStep) return;
        const el = e.target as HTMLElement;
        if (el.tagName === 'TEXTAREA' || el.tagName === 'BUTTON') return;
        e.preventDefault();
        next();
      }}
    >
      {/* Header */}
      <div>
        <h2 className="font-sans text-xl font-bold text-brand-near-black leading-snug">{f('title')}</h2>
        <p className="text-sm text-brand-mid-grey mt-2 leading-relaxed">{f('subtitle')}</p>
        <p className="text-xs text-brand-mid-grey mt-3">{f('forIntro')}</p>
        <p className="text-xs font-medium text-brand-near-black mt-1 leading-relaxed">{f('forList')}</p>
        <div className="flex items-start gap-2 rounded-xl bg-brand-off-white px-4 py-3 mt-4">
          <Info className="size-4 text-brand-mid-grey mt-0.5 shrink-0" />
          <p className="text-[11px] text-brand-mid-grey leading-relaxed">{f('noGuarantee')}</p>
        </div>
        {/* The disclosure for the autosave above. Shown before any field, not buried at
            the bottom, because it has to be read before it is true of anything typed. */}
        <div className="flex items-start gap-2 mt-3">
          <Save className="size-3.5 text-brand-mid-grey mt-px shrink-0" />
          <p className="text-[11px] text-brand-mid-grey leading-relaxed">
            {resumed ? f('resumedNotice') : f('draftNotice')}
            {draftSaved && (
              <span className="ml-1.5 inline-flex items-center gap-1 font-medium text-brand-near-black">
                <CheckCircle2 className="size-3" />{f('draftSaved')}
              </span>
            )}
          </p>
        </div>
      </div>

      {/* Progress. The whole point of the steps: something that says how much is left,
          since "too long" was never about the number of questions but about not being
          able to see the end of them. */}
      <div ref={stepTop} className="scroll-mt-24 space-y-2">
        <div className="flex items-baseline justify-between gap-3">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-brand-near-black">
            {f('stepOf', { n: step + 1, total: STEPS.length })}
          </p>
          <p className="text-[11px] text-brand-mid-grey tabular-nums">{stepPct}%</p>
        </div>
        <div
          className="h-1.5 w-full overflow-hidden rounded-full bg-brand-light-grey"
          role="progressbar"
          aria-valuenow={step + 1}
          aria-valuemin={1}
          aria-valuemax={STEPS.length}
          aria-label={f('stepOf', { n: step + 1, total: STEPS.length })}
        >
          <div
            className="h-full rounded-full bg-brand-green transition-[width] duration-300 ease-out"
            style={{ width: `${stepPct}%` }}
          />
        </div>
      </div>

      {/* 1 — Basic information */}
      {onStep(1) && (
        <Section title={f('s1')}>
          <Field label={f('fullName')} required htmlFor="ca-name">
            <Input id="ca-name" value={fullName} onChange={e => setFullName(e.target.value)} autoComplete="name" />
          </Field>
          <Field label={f('businessName')} required htmlFor="ca-biz">
            <Input id="ca-biz" required value={businessName} onChange={e => setBusinessName(e.target.value)} autoComplete="organization" />
          </Field>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label={f('phone')} required htmlFor="ca-phone">
              <PhoneField
                id="ca-phone"
                required
                value={phone}
                defaultCountry={DEFAULT_COUNTRY_CODE}
                onChange={setPhone}
              />
            </Field>
            <Field label={f('email')} required htmlFor="ca-email">
              <Input id="ca-email" type="email" value={email} onChange={e => setEmail(e.target.value)} autoComplete="email" />
            </Field>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label={f('country')} required htmlFor="ca-country">
              <Select id="ca-country" value={country} onChange={setCountry}>
                <option value="">—</option>
                {COUNTRIES.map(c => <option key={c.code} value={c.code}>{c.name}</option>)}
              </Select>
            </Field>
            <Field label={f('city')} required htmlFor="ca-city">
              <Input id="ca-city" value={city} onChange={e => setCity(e.target.value)} />
            </Field>
          </div>
          <Field label={f('portfolio')} hint={f('portfolioHint')} htmlFor="ca-portfolio">
            <Input id="ca-portfolio" type="url" value={portfolioUrl} onChange={e => setPortfolioUrl(e.target.value)} placeholder="https://" />
          </Field>
        </Section>
      )}

      {/* 2 — Professional category */}
      {onStep(2) && (
        <Section title={f('s2')}>
          <Field label={f('roleQ')} required htmlFor="ca-role">
            <Select id="ca-role" value={role} onChange={v => setRole(v as ContractorRole)}>
              <option value="">{f('rolePlaceholder')}</option>
              {roleOpts.map(o => <option key={o.key} value={o.key}>{o.label}</option>)}
            </Select>
          </Field>
          {role === 'other' && (
            <Field label={f('roleOther')} htmlFor="ca-role-other">
              <Input id="ca-role-other" value={roleOther} onChange={e => setRoleOther(e.target.value)} />
            </Field>
          )}
        </Section>
      )}

      {/* 3 — Experience & operations */}
      {onStep(3) && (
        <Section title={f('s3')}>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label={f('yearsQ')} required htmlFor="ca-years">
              <Select id="ca-years" value={years} onChange={setYears}>
                <option value="">—</option>
                {YEARS_KEYS.map(k => (
                  <option key={k} value={k}>{f(`years.${k}`)}</option>
                ))}
              </Select>
            </Field>
            <Field label={f('operatesQ')} required htmlFor="ca-operates">
              <Select id="ca-operates" value={operatesAs} onChange={setOperatesAs}>
                <option value="">—</option>
                {OPERATES_KEYS.map(k => (
                  <option key={k} value={k}>{f(`operates.${k}`)}</option>
                ))}
              </Select>
            </Field>
          </div>
          <Field label={f('teamSize')} hint={f('optional')} htmlFor="ca-team">
            <Input id="ca-team" value={teamSize} onChange={e => setTeamSize(e.target.value)} inputMode="numeric" />
          </Field>
          <CheckGroup
            label={f('projectTypesQ')}
            required
            options={typeKeys.map(k => ({ key: k, label: f(`projectType.${k}`) }))}
            selected={projectTypes}
            onToggle={k => setProjectTypes(p => toggleIn(p, k))}
          />
        </Section>
      )}

      {/* 4 — Credentials (dynamic by role) */}
      {onStep(4) && track && (
        <Section title={f('s4')}>
          <div className="rounded-xl bg-brand-off-white px-4 py-3">
            <p className="text-[11px] font-semibold text-brand-near-black mb-1">
              {f('uploadsTitle')}
              <span className="text-state-alert"> *</span>
              <span className="ml-1.5 font-medium text-brand-mid-grey">{f('uploadsRequired')}</span>
            </p>
            <p className="text-[11px] text-brand-mid-grey leading-relaxed">
              {track === 'contractor' ? f('upContractor')
                : track === 'lawyer'  ? f('upLawyer')
                : track === 'technical' ? f('upTechnical')
                : f('upTrade')}
            </p>
            {/* The input has always accepted several files and repeated picks accumulate,
                but nothing said so — the plurality was only implied by "documents",
                "Choose files" and "max 10 MB each". */}
            <p className="text-[11px] text-brand-mid-grey leading-relaxed mt-1.5">
              {f('uploadMultiple')}
            </p>
            <input
              ref={fileRef}
              type="file"
              multiple
              accept=".pdf,.doc,.docx,.jpg,.jpeg,.png,.webp"
              className="hidden"
              onChange={e => {
                const picked = Array.from(e.target.files ?? []);
                setPending(p => [...p, ...picked]);
                if (fileRef.current) fileRef.current.value = '';
              }}
            />
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="mt-3 inline-flex items-center gap-2 rounded-lg border border-brand-border-grey bg-white px-3 py-2 text-xs font-medium text-brand-near-black hover:border-brand-near-black transition-colors"
            >
              <Upload className="size-3.5" /> {f('uploadCta')}
            </button>
            <p className="text-[10px] text-brand-mid-grey mt-1.5">
              {f('uploadHint')}
              {/* `uploadedCount` was already translated in both dictionaries and wired to
                  nothing. It demonstrates the multi-file behaviour rather than only
                  asserting it. */}
              {pending.length > 0 && <> · {f('uploadedCount', { n: pending.length })}</>}
            </p>

            {pending.length > 0 && (
              <div className="mt-3 space-y-1.5">
                {pending.map((file, i) => (
                  <div key={i} className="flex items-center gap-2 rounded-lg border border-brand-border-grey bg-white px-3 py-1.5">
                    <span className="flex-1 truncate text-[11px] text-brand-near-black">{file.name}</span>
                    <button
                      type="button"
                      onClick={() => setPending(p => p.filter((_, x) => x !== i))}
                      className="flex size-8 shrink-0 items-center justify-center rounded-lg text-brand-mid-grey hover:bg-brand-off-white hover:text-brand-near-black"
                      aria-label={f('removeFile')}
                    >
                      <X className="size-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {track === 'contractor' && (
            <>
              <Field label={f('avgProjectQ')} htmlFor="ca-avg">
                <Select id="ca-avg" value={(cred.avgProject as string) ?? ''} onChange={v => setC('avgProject', v)}>
                  <option value="">—</option>
                  {['under20','k20_50','k50_100','over100'].map(k => (
                    <option key={k} value={f(`avgProject.${k}`)}>{f(`avgProject.${k}`)}</option>
                  ))}
                </Select>
              </Field>
              <YesNo label={f('diasporaQ')} value={(cred.diaspora as boolean) ?? null} onChange={v => setC('diaspora', v)} />
              <Field label={f('paymentStructureQ')} htmlFor="ca-pay">
                <Textarea id="ca-pay" value={(cred.paymentStructure as string) ?? ''} onChange={v => setC('paymentStructure', v)} />
              </Field>
            </>
          )}

          {track === 'lawyer' && (
            <>
              <CheckGroup
                label={f('legalServicesQ')}
                options={legalKeys.map(k => ({ key: k, label: f(`legalService.${k}`) }))}
                selected={(cred.legalServices as string[]) ?? []}
                onToggle={k => setC('legalServices', toggleIn((cred.legalServices as string[]) ?? [], k))}
              />
              <YesNo label={f('diasporaPropertyQ')} value={(cred.diasporaProperty as boolean) ?? null} onChange={v => setC('diasporaProperty', v)} />
            </>
          )}

          {track === 'technical' && (
            <>
              <Field label={f('servicesQ')} htmlFor="ca-services">
                <Textarea id="ca-services" value={(cred.services as string) ?? ''} onChange={v => setC('services', v)} />
              </Field>
              <Field label={f('softwareQ')} hint={f('optional')} htmlFor="ca-software">
                <Input id="ca-software" value={(cred.software as string) ?? ''} onChange={e => setC('software', e.target.value)} />
              </Field>
            </>
          )}

          {track === 'trade' && (
            <>
              <Field label={f('tradeProjectsQ')} htmlFor="ca-trade">
                <Textarea id="ca-trade" value={(cred.tradeProjects as string) ?? ''} onChange={v => setC('tradeProjects', v)} />
              </Field>
              <Field label={f('workStyleQ')} htmlFor="ca-workstyle">
                <Select id="ca-workstyle" value={(cred.workStyle as string) ?? ''} onChange={v => setC('workStyle', v)}>
                  <option value="">—</option>
                  {['independently','under','both'].map(k => (
                    <option key={k} value={f(`workStyle.${k}`)}>{f(`workStyle.${k}`)}</option>
                  ))}
                </Select>
              </Field>
            </>
          )}
        </Section>
      )}

      {/* 5 — Project history */}
      {onStep(5) && (
        <Section title={f('s5')}>
          <p className="text-xs text-brand-mid-grey">{f('projectsIntro')}</p>
          {projects.map((p, i) => (
            <div key={i} className="rounded-xl border border-brand-border-grey p-4 space-y-3">
              <div className="flex items-center justify-between">
                <p className="text-xs font-bold text-brand-near-black">{f('projectN', { n: i + 1 })}</p>
                {projects.length > 3 && (
                  <button
                    type="button"
                    onClick={() => setProjects(ps => ps.filter((_, x) => x !== i))}
                    className="text-[11px] text-brand-mid-grey hover:text-brand-near-black underline underline-offset-2"
                  >
                    {f('removeProject')}
                  </button>
                )}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <Field label={f('projName')} required><Input value={p.name} onChange={e => updateProject(i, { name: e.target.value })} /></Field>
                <Field label={f('projLocation')} required><Input value={p.location} onChange={e => updateProject(i, { location: e.target.value })} /></Field>
                <Field label={f('projBudget')}><Input value={p.budget} onChange={e => updateProject(i, { budget: e.target.value })} /></Field>
                <Field label={f('projRole')}><Input value={p.role} onChange={e => updateProject(i, { role: e.target.value })} /></Field>
                <Field label={f('projYear')}><Input value={p.year} onChange={e => updateProject(i, { year: e.target.value })} inputMode="numeric" /></Field>
              </div>
              <p className="text-[11px] font-semibold text-brand-mid-grey pt-1">{f('refTitle', { n: i + 1 })}</p>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <Field label={f('refName')}><Input value={p.refName} onChange={e => updateProject(i, { refName: e.target.value })} /></Field>
                <Field label={f('refPhone')}><Input value={p.refPhone} onChange={e => updateProject(i, { refPhone: e.target.value })} type="tel" /></Field>
                {/* Required, unlike name and phone: references are verified before anyone is
                    accepted, and an address is the one contact detail we can actually use
                    from here. It was optional and was arriving blank. The asterisk is the
                    only marker — no `required` attribute, matching projName/projLocation, so
                    the message stays ours and stays translated instead of a native bubble. */}
                <Field label={f('refEmail')} required><Input value={p.refEmail} onChange={e => updateProject(i, { refEmail: e.target.value })} type="email" /></Field>
              </div>
            </div>
          ))}
          <button
            type="button"
            onClick={() => setProjects(p => [...p, emptyProject()])}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-brand-near-black hover:underline underline-offset-4"
          >
            <Plus className="size-3.5" /> {f('addProject')}
          </button>
        </Section>
      )}

      {/* 6 — Professional standards */}
      {onStep(6) && (
        <Section title={f('s6')}>
          <YesNo label={f('milestonesQ')} hint={f('milestonesHint')} value={milestones} onChange={setMilestones} />
          <YesNo label={f('verificationQ')} value={verification} onChange={setVerification} />
          <YesNo label={f('noSidePayQ')}    value={noSidePay}    onChange={setNoSidePay} />
          {willDisqualify && (
            <div className="flex items-start gap-2.5 rounded-xl border border-state-held/30 bg-brand-off-white px-4 py-3">
              <AlertTriangle className="size-4 text-state-held mt-0.5 shrink-0" />
              <p className="text-[11px] text-state-held leading-relaxed">{f('disqualifyWarn')}</p>
            </div>
          )}
        </Section>
      )}

      {/* 7 — Future alignment */}
      {onStep(7) && (
        <Section title={f('s7')}>
          <p className="text-xs text-brand-mid-grey leading-relaxed">{f('videoIntro')}</p>
          <Field label={f('videoUrl')} hint={f('videoHint')} htmlFor="ca-video">
            <Input id="ca-video" type="url" value={videoUrl} onChange={e => setVideoUrl(e.target.value)} placeholder="https://" />
          </Field>
          <Field label={f('whyJoinQ')} required htmlFor="ca-why">
            <Textarea id="ca-why" rows={4} value={whyJoin} onChange={setWhyJoin} />
          </Field>
          <Field label={f('differentiatorQ')} required htmlFor="ca-diff">
            <Textarea id="ca-diff" rows={4} value={differentiator} onChange={setDifferentiator} />
          </Field>
          <YesNo label={f('readyQ')} value={readyEarly} onChange={setReadyEarly} />
        </Section>
      )}

      {/* 8 — Regional capacity */}
      {onStep(8) && (
        <Section title={f('s8')}>
          <Field label={f('regionsQ')} required htmlFor="ca-regions">
            <Textarea id="ca-regions" rows={2} value={regions} onChange={setRegions} />
          </Field>
          <Field label={f('concurrentQ')} required htmlFor="ca-concurrent">
            <Select id="ca-concurrent" value={concurrent} onChange={setConcurrent}>
              <option value="">—</option>
              {CONCURRENT_KEYS.map(k => (
                <option key={k} value={k}>{f(`concurrent.${k}`)}</option>
              ))}
            </Select>
          </Field>
        </Section>
      )}

      {/* 9 — Final agreement */}
      {onStep(9) && (
        <Section title={f('s9')}>
          <div className="rounded-xl bg-brand-off-white px-4 py-3">
            <p className="text-xs font-semibold text-brand-near-black mb-2">{f('agreeIntro')}</p>
            <ul className="space-y-1.5">
              {['agree1','agree2','agree3','agree4'].map(k => (
                <li key={k} className="flex items-start gap-2 text-[11px] text-brand-mid-grey leading-relaxed">
                  <span className="mt-1.5 size-1 rounded-full bg-brand-mid-grey shrink-0" />
                  {f(k)}
                </li>
              ))}
            </ul>
          </div>
          <button
            type="button"
            onClick={() => setAgreed(a => !a)}
            className="flex items-start gap-2.5 text-left w-full"
          >
            <span className={cn(
              'mt-0.5 flex size-4 shrink-0 items-center justify-center rounded border',
              agreed ? 'border-brand-green bg-brand-green' : 'border-brand-border-grey',
            )}>
              {agreed && <CheckCircle2 className="size-3 text-white" />}
            </span>
            <span className="text-xs text-brand-near-black">
              {f('agreeCheckbox')}<span className="text-state-alert">*</span>
            </span>
          </button>
        </Section>
      )}

      {/* Navigation. Back stays available on every step, including the last two: someone
          who spots a typo in their own email on the final page must be able to fix it,
          and nothing is lost by going back — the draft holds every answer. */}
      <div className="pt-2 space-y-3">
        {error && (
          <p className="text-xs text-state-alert bg-brand-off-white rounded-lg px-3 py-2">{error}</p>
        )}
        <div className="flex items-center gap-3">
          {step > 0 && (
            <button
              type="button"
              onClick={() => goTo(step - 1)}
              className="inline-flex items-center gap-1 rounded-xl border border-brand-border-grey px-4 py-3.5 text-sm font-medium text-brand-near-black transition-colors hover:bg-brand-off-white"
            >
              <ChevronLeft className="size-4" />
              {f('back')}
            </button>
          )}
          {step < lastStep ? (
            <Button type="button" onClick={next} className="flex-1 h-auto py-3.5 font-semibold">
              {f('continueStep')}
              <ChevronRight className="size-4" />
            </Button>
          ) : (
            <Button type="submit" disabled={submitting} className="flex-1 h-auto py-3.5 font-semibold">
              {submitting && <Loader2 className="size-4 animate-spin" />}
              {submitting ? f('submitting') : f('submit')}
            </Button>
          )}
        </div>
        {step === lastStep && (
          <p className="text-[11px] text-brand-mid-grey text-center leading-relaxed">{f('reviewNote')}</p>
        )}
      </div>
    </form>
  );
}
