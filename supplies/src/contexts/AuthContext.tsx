import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import type { Session, User } from '@supabase/supabase-js';
import { supabase } from '@/lib/supabase';
import {
  fetchMySupplier,
  fetchUserProjectsWithStages,
  registerSupplierAccount,
  type GroundworkProjectContext,
  type SupplierRecord,
} from '@/lib/suppliers';

export type SuppliesRole = 'guest' | 'client' | 'contractor' | 'supplier' | 'verifier' | 'admin';

interface AuthContextValue {
  session: Session | null;
  user: User | null;
  loading: boolean;
  role: SuppliesRole;
  isAdmin: boolean;
  isStaff: boolean;
  isSupplier: boolean;
  isContractor: boolean;
  isVerifier: boolean;
  mySupplier: SupplierRecord | null;
  projects: GroundworkProjectContext[];
  selectedProjectId: string;
  selectedStageId: string;
  setSelectedProjectId: (id: string) => void;
  setSelectedStageId: (id: string) => void;
  refreshAccount: () => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const [role, setRole] = useState<SuppliesRole>('guest');
  const [isAdmin, setIsAdmin] = useState(false);
  const [isStaff, setIsStaff] = useState(false);
  const [isSupplier, setIsSupplier] = useState(false);
  const [isContractor, setIsContractor] = useState(false);
  const [isVerifier, setIsVerifier] = useState(false);
  const [mySupplier, setMySupplier] = useState<SupplierRecord | null>(null);
  const [projects, setProjects] = useState<GroundworkProjectContext[]>([]);
  const [selectedProjectId, setSelectedProjectIdState] = useState('');
  const [selectedStageId, setSelectedStageId] = useState('');
  const bootstrappedUsersRef = useRef<Set<string>>(new Set());

  const hydrateForSession = useCallback(async (active: Session | null) => {
    if (!active?.user?.id) {
      setRole('guest');
      setIsAdmin(false);
      setIsStaff(false);
      setIsSupplier(false);
      setIsContractor(false);
      setIsVerifier(false);
      setMySupplier(null);
      setProjects([]);
      setSelectedProjectIdState('');
      setSelectedStageId('');
      return;
    }

    let adminFlag = false;
    let staffFlag = false;
    let supplierFlag = false;
    let contractorFlag = false;
    let verifierFlag = false;

    try {
      const { data } = await supabase.rpc('my_account_access');
      if (data && data.user_id === active.user.id) {
        const rolesList = String(data.roles ?? '')
          .split(',')
          .map(r => r.trim().toLowerCase())
          .filter(Boolean);
        adminFlag = data.is_admin === true || rolesList.includes('admin');
        staffFlag = adminFlag || rolesList.some(r => ['ops', 'finance', 'growth'].includes(r));
        supplierFlag = data.is_supplier === true || rolesList.includes('supplier');
        contractorFlag = data.is_contractor === true || rolesList.includes('contractor');
        verifierFlag = data.is_verifier === true || rolesList.includes('verifier');
      }
    } catch {
      // Fallback to direct supplier ownership check below if RPC is unavailable
    }

    const [initialSupRec, userProjects] = await Promise.all([
      fetchMySupplier().catch(() => null),
      fetchUserProjectsWithStages().catch(() => []),
    ]);

    let supRec = initialSupRec;
    // Auto-activate supplier profile right after a brand-new supplier confirms
    // their email link (signUp stored their company name & city in user_metadata).
    const meta = (active.user.user_metadata ?? {}) as Record<string, unknown>;
    if (
      !supRec &&
      meta.signup_intent === 'supplier' &&
      !bootstrappedUsersRef.current.has(active.user.id)
    ) {
      bootstrappedUsersRef.current.add(active.user.id);
      const company = typeof meta.supplier_company_name === 'string' ? meta.supplier_company_name.trim() : '';
      const city = typeof meta.supplier_city === 'string' && meta.supplier_city.trim() ? meta.supplier_city.trim() : 'Douala';
      if (company) {
        try {
          await registerSupplierAccount(company, city);
          supRec = await fetchMySupplier().catch(() => null);
        } catch {
          // Leave supRec null so the user can retry cleanly on the KYB page.
        }
      }
    }

    if (supRec) supplierFlag = true;

    const resolvedRole: SuppliesRole = adminFlag
      ? 'admin'
      : verifierFlag
        ? 'verifier'
        : supplierFlag
          ? 'supplier'
          : contractorFlag
            ? 'contractor'
            : 'client';

    setIsAdmin(adminFlag);
    setIsStaff(staffFlag);
    setIsSupplier(supplierFlag);
    setIsContractor(contractorFlag);
    setIsVerifier(verifierFlag);
    setRole(resolvedRole);
    setMySupplier(supRec);
    setProjects(userProjects);

    if (userProjects.length > 0) {
      const first = userProjects[0];
      setSelectedProjectIdState(prev => (prev && userProjects.some(p => p.id === prev) ? prev : first.id));
      const activeStage =
        first.stages.find(s => s.status === 'in_progress' || s.status === 'open') ?? first.stages[0];
      if (activeStage) {
        setSelectedStageId(prev => prev || activeStage.id);
      }
    }
  }, []);

  const refreshAccount = useCallback(async () => {
    const { data } = await supabase.auth.getSession();
    setSession(data.session);
    await hydrateForSession(data.session);
  }, [hydrateForSession]);

  useEffect(() => {
    let alive = true;
    supabase.auth.getSession().then(async ({ data }) => {
      if (!alive) return;
      setSession(data.session);
      await hydrateForSession(data.session);
      if (alive) setLoading(false);
    });

    const { data: sub } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (!alive) return;
      setSession(nextSession);
      void hydrateForSession(nextSession).finally(() => {
        if (alive) setLoading(false);
      });
    });

    return () => {
      alive = false;
      sub.subscription.unsubscribe();
    };
  }, [hydrateForSession]);

  function setSelectedProjectId(id: string) {
    setSelectedProjectIdState(id);
    const found = projects.find(p => p.id === id);
    const activeStage =
      found?.stages.find(s => s.status === 'in_progress' || s.status === 'open') ?? found?.stages[0];
    setSelectedStageId(activeStage?.id ?? '');
  }

  async function signOut() {
    await supabase.auth.signOut();
  }

  return (
    <AuthContext.Provider
      value={{
        session,
        user: session?.user ?? null,
        loading,
        role,
        isAdmin,
        isStaff,
        isSupplier,
        isContractor,
        isVerifier,
        mySupplier,
        projects,
        selectedProjectId,
        selectedStageId,
        setSelectedProjectId,
        setSelectedStageId,
        refreshAccount,
        signOut,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
