import { Suspense, lazy, useEffect } from "react";
import { useNavigate } from "react-router";
import { useAuth } from "@/contexts/AuthContext";
import { useForceLight } from "@/hooks/useForceLight";
import { useHomePath } from "@/lib/auth/home-path";
import { isNativeApp } from "@/lib/mobile/runtime";
import { WebinarPromoPopup } from "@/components/webinar/WebinarPromoPopup";

// Lazy-load the marketing landing page so native iOS/Android apps never parse
// or render marketing hero/carousel code on launch.
const LandingPage = lazy(() => import("@/components/landing/LandingPage"));

function WebLanding() {
  useForceLight();
  const navigate = useNavigate();
  const { session, loading } = useAuth();
  // Their own surface, not the client one. Null while the roles are still being
  // read — redirecting on a half-known role is how somebody lands in the wrong app.
  const home = useHomePath();

  useEffect(() => {
    if (!loading && session && home && home !== "/") {
      navigate(home, { replace: true });
    }
  }, [loading, session, home, navigate]);

  return (
    <Suspense
      fallback={
        <div className="flex min-h-dvh items-center justify-center bg-white">
          <div className="size-7 animate-spin rounded-full border-2 border-[#e4e3df] border-t-[#122d2b]" />
        </div>
      }
    >
      <LandingPage />
      {!loading && !session ? <WebinarPromoPopup /> : null}
    </Suspense>
  );
}

/**
 * Native iOS/Android entry route: skips the marketing landing page completely.
 * Signed-out users go straight into role onboarding ("How will you use Groundwork?")
 * behind the animated Groundwork launch splash; signed-in users go straight to
 * their role dashboard.
 */
function NativeEntryRedirect() {
  const navigate = useNavigate();
  const { session, loading } = useAuth();
  const home = useHomePath();

  useEffect(() => {
    if (loading) return;
    if (session) {
      if (home && home !== "/") {
        navigate(home, { replace: true });
      }
      return;
    }
    navigate("/auth/signup", { replace: true });
  }, [loading, session, home, navigate]);

  return <div className="min-h-dvh w-full bg-[#122D2B]" aria-hidden="true" />;
}

export default function Landing() {
  return isNativeApp() ? <NativeEntryRedirect /> : <WebLanding />;
}
