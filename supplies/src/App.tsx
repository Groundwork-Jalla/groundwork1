import { BrowserRouter, Navigate, Route, Routes } from 'react-router';
import { I18nProvider } from '@/i18n';
import { AuthProvider, useAuth } from '@/contexts/AuthContext';
import { AppShell } from '@/components/AppShell';
import { NativeAppBridge } from '@/components/NativeAppBridge';
import { SuppliesLaunchSplash } from '@/components/SuppliesLaunchSplash';
import AuthPage from '@/pages/AuthPage';
import SupplierRfqDeskPage from '@/pages/SupplierRfqDeskPage';
import SupplierDriverDispatchPage from '@/pages/SupplierDriverDispatchPage';
import SupplierOpsChatPage from '@/pages/SupplierOpsChatPage';
import SupplierCatalogPage from '@/pages/SupplierCatalogPage';
import SupplierPayoutsPage from '@/pages/SupplierPayoutsPage';
import SupplierKybPage from '@/pages/SupplierKybPage';
import AdminKybPage from '@/pages/AdminKybPage';
import AccountPrivacyPage from '@/pages/AccountPrivacyPage';

/**
 * Groundwork Supplies — Dedicated Supplier-Only Partner App (Web + iOS/Android).
 *
 * Buyers, Contractors, Procurement Ops, and Verifiers live inside the main
 * Groundwork app (`tryjalla.com` / `com.tryjalla.groundwork`). Keeping this app
 * strictly Supplier-only guarantees zero buyer-margin UI exposure and a focused
 * workflow for Cameroon depots and truck drivers.
 */
function SupplierHomeRoute() {
  const { loading, session, mySupplier, isAdmin, isStaff } = useAuth();
  if (loading) return null;
  if (!session) return <Navigate to="/auth/supplier-signup" replace />;
  if (!isAdmin && !isStaff && (!mySupplier || mySupplier.kyb_status === 'draft')) {
    return <Navigate to={mySupplier ? '/kyb' : '/auth/supplier-signup'} replace />;
  }
  return <SupplierRfqDeskPage />;
}

export default function App() {
  return (
    <BrowserRouter>
      <NativeAppBridge />
      <I18nProvider>
        <AuthProvider>
          <SuppliesLaunchSplash />
          <Routes>
            {/* Full-bleed split-screen Supplier Auth & Onboarding (no portal sidebar) */}
            <Route path="/auth/login" element={<AuthPage defaultTab="login" />} />
            <Route path="/auth/supplier-signup" element={<AuthPage defaultTab="supplier" />} />
            <Route path="/auth/signup" element={<Navigate to="/auth/supplier-signup" replace />} />

            {/* Authenticated Supplier Partner Portal */}
            <Route
              path="/*"
              element={
                <AppShell>
                  <Routes>
                    <Route path="/" element={<SupplierHomeRoute />} />
                    <Route path="/dispatch" element={<SupplierDriverDispatchPage />} />
                    <Route path="/ops-chat" element={<SupplierOpsChatPage />} />
                    <Route path="/catalog" element={<SupplierCatalogPage />} />
                    <Route path="/payouts" element={<SupplierPayoutsPage />} />
                    <Route path="/kyb" element={<SupplierKybPage />} />
                    <Route path="/privacy" element={<AccountPrivacyPage />} />

                    {/* Legacy /portal/* paths redirect cleanly */}
                    <Route path="/portal" element={<Navigate to="/" replace />} />
                    <Route path="/portal/catalog" element={<Navigate to="/catalog" replace />} />
                    <Route path="/portal/payouts" element={<Navigate to="/payouts" replace />} />
                    <Route path="/portal/kyb" element={<Navigate to="/kyb" replace />} />

                    {/* Concierge Supplier KYB Onboarding (Staff only) */}
                    <Route path="/admin/kyb" element={<AdminKybPage />} />

                    <Route path="*" element={<Navigate to="/" replace />} />
                  </Routes>
                </AppShell>
              }
            />
          </Routes>
        </AuthProvider>
      </I18nProvider>
    </BrowserRouter>
  );
}
