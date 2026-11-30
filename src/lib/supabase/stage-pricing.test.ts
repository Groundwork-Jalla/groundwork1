import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
const h = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock('./client', () => ({ supabase: { rpc: h.rpc } }));
import { approvedStageIdsFromHistory, stagePricePreview, proposeStagePrices, decideStagePrices, fetchStagePriceContext, type StagePriceContext } from './stage-pricing';
import { accountType, setAccountType } from './admin-users';
const context: StagePriceContext = { project_id: 'project', currency: 'XAF', fx_rate: '600', total: '141407337.524', base_hash: 'snapshot', can_propose: true, can_approve: false, history: [],
  stages: [{ id: 'stage', stage_number: 3, stage_key: null, name: 'Foundation', amount: '60000.125', editable: true },
    { id: 'zero', stage_number: 1, stage_key: null, name: 'Land', amount: '0', editable: false }] };
beforeEach(() => { vi.clearAllMocks(); h.rpc.mockResolvedValue({ data: null, error: null }); });
describe('client-approved stage price requests', () => {
  it('previews native price increases and decreases without changing the current total', () => {
    expect(stagePricePreview(context, { stage: '72000.125' })).toEqual({ rows: [{ stage_id: 'stage', amount: '72000.125' }], total: '141419337.524000' });
    expect(stagePricePreview(context, { stage: '48000.125' })?.total).toBe('141395337.524000');
    expect(context.total).toBe('141407337.524');
  });
  it('retains six-decimal changes at large source amounts', () => {
    const huge = { ...context, total: '987654321098.123456' };
    expect(stagePricePreview(huge, { stage: '60000.125001' })?.total).toBe('987654321098.123457');
  });
  it('keeps fixed stages unchanged and treats equivalent decimal notation as unchanged', () => {
    expect(stagePricePreview(context, { zero: '1', stage: '60000.125000' })?.rows).toEqual([]);
  });
  it.each(['-1', 'NaN', '', '1.1234567', '1000000000001'])('refuses unsupported stage price %s', amount => {
    expect(stagePricePreview(context, { stage: amount })).toBeNull();
  });
  it('allows approved stage reductions to zero and ignores reverted draft values',()=>{expect(stagePricePreview(context,{stage:'0'})?.rows).toEqual([{stage_id:'stage',amount:'0'}]);expect(stagePricePreview(context,{stage:'60000.125'})?.rows).toEqual([]);});
  it('allows proposing a single stage price even when other editable stages have null amounts', () => {
    const withNulls: StagePriceContext = {
      ...context,
      stages: [
        { id: 'land', stage_number: 1, stage_key: null, name: 'Land', amount: null, editable: true },
        { id: 'design', stage_number: 2, stage_key: null, name: 'Design', amount: null, editable: true },
        { id: 'stage', stage_number: 3, stage_key: null, name: 'Foundation', amount: '60000.125', editable: true },
      ],
    };
    expect(stagePricePreview(withNulls, { design: '200000' })).toEqual({
      rows: [{ stage_id: 'design', amount: '200000' }],
      total: '141607337.524000',
    });
  });
  it('sends the exact rows and original snapshot for server validation', async () => {
    const rows = [{ stage_id: 'stage', amount: '72000.125' }];
    await proposeStagePrices('project', rows, 'snapshot', ' Materials ');
    expect(h.rpc).toHaveBeenCalledWith('propose_stage_prices', { p_project: 'project', p_rows: rows, p_base_hash: 'snapshot', p_note: 'Materials' });
    await decideStagePrices('proposal', 'approved');
    expect(h.rpc).toHaveBeenLastCalledWith('decide_stage_prices', { p_proposal: 'proposal', p_decision: 'approved' });
  });
  it('propagates server refusals instead of displaying an approved price', async () => {
    h.rpc.mockResolvedValue({ error: { message: 'stale_stage_prices' } });
    await expect(decideStagePrices('proposal', 'approved')).rejects.toMatchObject({ message: 'stale_stage_prices' });
  });
  it('rejects a context belonging to a different project', async () => {
    h.rpc.mockResolvedValue({ data: context });
    await expect(fetchStagePriceContext('other')).rejects.toThrow('stage_prices_unavailable');
  });
  it('tracks approved revised stage IDs individually so untouched stages remain estimates', () => {
    const ids = approvedStageIdsFromHistory([
      {
        id: 'p1', status: 'approved', proposed_at: '2026-11-30T10:00:00Z', note: 'Revised stage 5',
        currency: 'XAF', old_total: '100', new_total: '120', can_withdraw: false, stale: false,
        changes: [{ stage_id: 's5', stage_number: 5, stage_key: null, name: 'Structure', before: '50', after: '70' }],
      },
      {
        id: 'p2', status: 'pending', proposed_at: '2026-11-30T11:00:00Z', note: 'Pending stage 6',
        currency: 'XAF', old_total: '120', new_total: '130', can_withdraw: true, stale: false,
        changes: [{ stage_id: 's6', stage_number: 6, stage_key: null, name: 'Roofing', before: '20', after: '30' }],
      },
    ]);
    expect([...ids]).toEqual(['s5']);
  });
  it('enforces single-edit starting stage rule in SQL and bolds the warning in UI', () => {
    const root = resolve(__dirname, '..', '..', '..');
    const sql = readFileSync(join(root, 'supabase/migrations/20261201000000_starting_stage_single_edit.sql'), 'utf8');
    expect(sql).toContain("action = 'project.starting_stage_updated'");
    expect(sql).toContain('starting_stage_already_changed');
    for (const file of ['src/components/project/StageTracker.tsx', 'src/app/routes/work/projects.detail.tsx']) {
      const src = readFileSync(join(root, file), 'utf8');
      expect(src, file).toContain('data-starting-stage-once-warning');
      expect(src, file).toContain('starting_stage_already_changed');
    }
  });
});
describe('administrator account-type correction', () => {
  it('reads the base type independently of staff and verifier roles', () => {
    expect(accountType('admin, contractor, verifier')).toBe('contractor');
    expect(accountType('admin,verifier')).toBe('client');
    expect(accountType('homeowner')).toBe('client');
  });
  it('carries the expected old type and returns the canonical role list', async () => {
    h.rpc.mockResolvedValue({ data: { account_type: 'contractor', roles: 'contractor,verifier' } });
    expect(await setAccountType('user', 'contractor', 'client')).toBe('contractor,verifier');
    expect(h.rpc).toHaveBeenCalledWith('admin_set_account_type', { p_user: 'user', p_type: 'contractor', p_expected_type: 'client' });
  });
  it('keeps the assignment guard visible to the admin editor', async () => {
    h.rpc.mockResolvedValue({ error: { message: 'contractor_assignments_exist' } });
    await expect(setAccountType('user', 'client', 'contractor')).rejects.toMatchObject({ message: 'contractor_assignments_exist' });
  });
});
