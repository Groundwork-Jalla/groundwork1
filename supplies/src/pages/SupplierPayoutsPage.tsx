import { useCallback, useEffect, useState } from 'react';
import { Building2, CheckCircle2, Landmark, Loader2, ShieldCheck, Trash2, Users } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import {
  addSupplierTeamMember,
  fetchSupplierTeam,
  formatXaf,
  removeSupplierTeamMember,
  updateSupplierProfile,
  updateSupplierTeamRole,
  type SupplierStaffRole,
  type SupplierTeamMember,
} from '@/lib/suppliers';
import { fetchSupplierPayouts, type ProcurementPayout } from '@/lib/procurement';

const ROLES: SupplierStaffRole[] = ['owner', 'finance', 'sales', 'dispatch'];

export default function SupplierPayoutsPage() {
  const { mySupplier, refreshAccount } = useAuth();
  const [payouts, setPayouts] = useState<ProcurementPayout[]>([]);
  const [team, setTeam] = useState<SupplierTeamMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [savingBank, setSavingBank] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [bankName, setBankName] = useState(mySupplier?.bank_name ?? '');
  const [bankHolder, setBankHolder] = useState(mySupplier?.bank_account_holder ?? mySupplier?.legal_name ?? '');
  const [bankRib, setBankRib] = useState(mySupplier?.bank_rib_iban ?? '');
  const [bankSwift, setBankSwift] = useState(mySupplier?.bank_swift ?? '');

  // Team invite form
  const [staffName, setStaffName] = useState('');
  const [staffEmail, setStaffEmail] = useState('');
  const [staffPhone, setStaffPhone] = useState('');
  const [staffRole, setStaffRole] = useState<SupplierStaffRole>('sales');
  const [addingStaff, setAddingStaff] = useState(false);

  useEffect(() => {
    if (!mySupplier) return;
    setBankName(mySupplier.bank_name ?? '');
    setBankHolder(mySupplier.bank_account_holder ?? mySupplier.legal_name ?? '');
    setBankRib(mySupplier.bank_rib_iban ?? '');
    setBankSwift(mySupplier.bank_swift ?? '');
  }, [mySupplier]);

  const load = useCallback(async () => {
    if (!mySupplier?.id) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const [p, t] = await Promise.all([
        fetchSupplierPayouts(mySupplier.id).catch(() => []),
        fetchSupplierTeam(mySupplier.id).catch(() => []),
      ]);
      setPayouts(p);
      setTeam(t);
    } finally {
      setLoading(false);
    }
  }, [mySupplier?.id]);

  useEffect(() => {
    void load();
  }, [load]);

  if (!mySupplier) {
    return (
      <div className="rounded-2xl border border-[#E2E5E1] bg-white p-6 text-sm font-bold text-[#122D2B]">
        Sign in with an approved Supplier account to manage corporate bank payouts and team roles.
      </div>
    );
  }

  async function saveBank(e: React.FormEvent) {
    e.preventDefault();
    if (!mySupplier) return;
    setSavingBank(true);
    setError(null);
    setNotice(null);
    try {
      await updateSupplierProfile(mySupplier.id, {
        bank_name: bankName.trim() || null,
        bank_account_holder: bankHolder.trim() || null,
        bank_rib_iban: bankRib.trim() || null,
        bank_swift: bankSwift.trim() || null,
        // Mobile Money intentionally cleared for high-ticket procurement payouts
        momo_provider: null,
        momo_merchant_code: null,
        momo_phone: null,
      });
      await refreshAccount();
      setNotice('Corporate XAF bank details saved. Groundwork Finance will verify name-match against your RCCM.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update corporate bank account.');
    } finally {
      setSavingBank(false);
    }
  }

  async function handleAddStaff(e: React.FormEvent) {
    e.preventDefault();
    if (!mySupplier || !staffName.trim() || !staffEmail.trim()) return;
    setAddingStaff(true);
    setError(null);
    try {
      await addSupplierTeamMember(mySupplier.id, {
        full_name: staffName.trim(),
        email: staffEmail.trim(),
        phone: staffPhone.trim() || undefined,
        role: staffRole,
      });
      setStaffName('');
      setStaffEmail('');
      setStaffPhone('');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not add team member.');
    } finally {
      setAddingStaff(false);
    }
  }

  const paidTotalXaf = payouts.filter(p => p.status === 'paid').reduce((s, p) => s + p.amount_xaf, 0);
  const pendingTotalXaf = payouts.filter(p => p.status !== 'paid').reduce((s, p) => s + p.amount_xaf, 0);

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-black tracking-tight text-[#122D2B]">
          Bank Settlements &amp; Payouts
        </h1>
        <p className="mt-0.5 text-xs font-medium text-[#6F7F7D]">
          Corporate XAF bank only · 50/50 default (or 100% upfront for Tier-1 terms).
        </p>
      </div>

      {notice && (
        <div className="rounded-xl border border-[#B9DDD7] bg-[#E6F3F1] px-4 py-3 text-xs font-bold text-[#006B5E]">
          {notice}
        </div>
      )}
      {error && (
        <div role="alert" className="rounded-xl border border-[#FECDCA] bg-[#FEF3F2] px-4 py-3 text-xs font-bold text-[#B42318]">
          {error}
        </div>
      )}

      {/* Payout KPIs */}
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-2xl border border-[#E2E5E1] bg-white p-4">
          <div className="text-[11px] font-bold text-[#6F7F7D]">Disbursed to Corporate Bank</div>
          <div className="mono mt-1 text-xl font-black text-[#006B5E]">{formatXaf(paidTotalXaf)}</div>
        </div>
        <div className="rounded-2xl border border-[#E2E5E1] bg-white p-4">
          <div className="text-[11px] font-bold text-[#6F7F7D]">Scheduled / In 24h Verification</div>
          <div className="mono mt-1 text-xl font-black text-[#9A5B00]">{formatXaf(pendingTotalXaf)}</div>
        </div>
        <div className="rounded-2xl border border-[#E2E5E1] bg-white p-4">
          <div className="text-[11px] font-bold text-[#6F7F7D]">Corporate Bank Status</div>
          <div className="mt-1 flex items-center gap-1.5 text-sm font-black text-[#122D2B]">
            <ShieldCheck className={`size-4 ${mySupplier.bank_verified ? 'text-[#006B5E]' : 'text-[#9A5B00]'}`} />
            {mySupplier.bank_verified ? 'Verified RIB Match' : 'Pending Finance Verification'}
          </div>
        </div>
      </div>

      {/* 50/50 Payout Ledger */}
      <section className="rounded-2xl border border-[#E2E5E1] bg-white p-5">
        <h2 className="flex items-center gap-2 text-base font-black text-[#122D2B]">
          <Landmark className="size-4 text-[#006B5E]" />
          Corporate Bank Disbursement Ledger
        </h2>
        {loading ? (
          <div className="flex justify-center py-8"><Loader2 className="size-5 animate-spin text-[#6F7F7D]" /></div>
        ) : payouts.length === 0 ? (
          <p className="mt-2 text-xs text-[#6F7F7D]">
            No payout tranches yet. Once you win an RFQ and the buyer settles their bank transfer, your 50% upfront and 50% final tranches appear here automatically.
          </p>
        ) : (
          <div className="mt-3 divide-y divide-[#E2E5E1] rounded-xl border border-[#E2E5E1]">
            {payouts.map(p => (
              <div key={p.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-xs">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-extrabold text-[#122D2B]">
                      {p.tranche === 'full_100'
                        ? '100% Upfront Tranche (Tier-1 Terms)'
                        : p.tranche === 'upfront_50'
                          ? '50% Upfront Tranche'
                          : '50% Final Delivery Tranche'}
                    </span>
                    <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                      p.status === 'paid'
                        ? 'bg-[#E6F3F1] text-[#006B5E]'
                        : p.status === 'eligible'
                          ? 'bg-[#FEF5E4] text-[#9A5B00]'
                          : 'bg-[#F6F7F4] text-[#6F7F7D]'
                    }`}>
                      {p.status}
                    </span>
                  </div>
                  <div className="mt-0.5 text-[11px] text-[#6F7F7D]">
                    Rail: {p.rail.replace(/_/g, ' ')} {p.transfer_reference ? `· Ref: ${p.transfer_reference}` : ''}
                    {p.receipt_url && (
                      <>
                        {' · '}
                        <a href={p.receipt_url} target="_blank" rel="noreferrer" className="font-bold text-[#006B5E] hover:underline">
                          Bank Receipt ↗
                        </a>
                      </>
                    )}
                  </div>
                </div>
                <div className="mono text-sm font-black text-[#122D2B]">{formatXaf(p.amount_xaf)}</div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Corporate XAF Bank Account Setup */}
      <form onSubmit={saveBank} className="rounded-2xl border border-[#E2E5E1] bg-white p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 text-base font-black text-[#122D2B]">
            <Building2 className="size-4 text-[#006B5E]" />
            Corporate XAF Bank Account (CEMAC RIB / IBAN)
          </h2>
          <span className="rounded-full bg-[#FEF5E4] px-2.5 py-0.5 text-[10.5px] font-bold text-[#9A5B00]">
            Corporate Bank Only (No Mobile Money Caps)
          </span>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-bold text-[#4A5A58]">Bank Name *</label>
            <input
              required
              value={bankName}
              onChange={e => setBankName(e.target.value)}
              placeholder="e.g. Afriland First Bank / SCB Cameroun / UBA"
              className="min-h-[44px] w-full rounded-xl border border-[#E2E5E1] px-3 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-bold text-[#4A5A58]">Corporate Account Holder (RCCM Match) *</label>
            <input
              required
              value={bankHolder}
              onChange={e => setBankHolder(e.target.value)}
              className="min-h-[44px] w-full rounded-xl border border-[#E2E5E1] px-3 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-bold text-[#4A5A58]">CEMAC RIB / IBAN *</label>
            <input
              required
              value={bankRib}
              onChange={e => setBankRib(e.target.value)}
              placeholder="10005 00001 01234567890 42"
              className="mono min-h-[44px] w-full rounded-xl border border-[#E2E5E1] px-3 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-bold text-[#4A5A58]">BIC / SWIFT</label>
            <input
              value={bankSwift}
              onChange={e => setBankSwift(e.target.value)}
              placeholder="e.g. CCEICMCX"
              className="mono min-h-[44px] w-full rounded-xl border border-[#E2E5E1] px-3 text-sm"
            />
          </div>
        </div>
        <button
          type="submit"
          disabled={savingBank}
          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-[#122D2B] px-5 text-xs font-extrabold text-white"
        >
          {savingBank ? <Loader2 className="size-4 animate-spin" /> : <CheckCircle2 className="size-4" />}
          Save Corporate Bank Details
        </button>
      </form>

      {/* Supplier Team RBAC */}
      <section className="rounded-2xl border border-[#E2E5E1] bg-white p-5 space-y-3">
        <h2 className="flex items-center gap-2 text-base font-black text-[#122D2B]">
          <Users className="size-4 text-[#006B5E]" />
          Depot Staff &amp; Dispatch Team
        </h2>
        <form onSubmit={handleAddStaff} className="grid gap-2 sm:grid-cols-4">
          <input
            required
            value={staffName}
            onChange={e => setStaffName(e.target.value)}
            placeholder="Full name"
            className="min-h-[42px] rounded-xl border border-[#E2E5E1] px-3 text-sm"
          />
          <input
            required
            type="email"
            value={staffEmail}
            onChange={e => setStaffEmail(e.target.value)}
            placeholder="Staff email"
            className="min-h-[42px] rounded-xl border border-[#E2E5E1] px-3 text-sm"
          />
          <select
            value={staffRole}
            onChange={e => setStaffRole(e.target.value as SupplierStaffRole)}
            className="min-h-[42px] rounded-xl border border-[#E2E5E1] px-3 text-sm font-semibold"
          >
            {ROLES.map(r => (
              <option key={r} value={r}>{r}</option>
            ))}
          </select>
          <button
            type="submit"
            disabled={addingStaff}
            className="min-h-[42px] rounded-xl bg-[#006B5E] px-4 text-xs font-extrabold text-white"
          >
            {addingStaff ? 'Adding...' : '+ Add Staff'}
          </button>
        </form>

        {team.length > 0 && (
          <div className="divide-y divide-[#E2E5E1] rounded-xl border border-[#E2E5E1]">
            {team.map(m => (
              <div key={m.id} className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 text-xs">
                <div>
                  <div className="font-bold text-[#122D2B]">{m.full_name}</div>
                  <div className="text-[11px] text-[#6F7F7D]">{m.email}</div>
                </div>
                <div className="flex items-center gap-2">
                  <select
                    value={m.role}
                    onChange={e => void updateSupplierTeamRole(m.id, e.target.value as SupplierStaffRole).then(load)}
                    className="min-h-[36px] rounded-lg border border-[#E2E5E1] px-2 text-xs font-semibold"
                  >
                    {ROLES.map(r => (
                      <option key={r} value={r}>{r}</option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => void removeSupplierTeamMember(m.id).then(load)}
                    aria-label="Remove staff member"
                    className="rounded-lg p-1.5 text-[#6F7F7D] hover:bg-[#FEF3F2] hover:text-[#B42318]"
                  >
                    <Trash2 className="size-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
