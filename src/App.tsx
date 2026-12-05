import React, { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { ThemeProvider } from './context/ThemeContext.tsx';
import { AuthProvider, useAuth } from './context/AuthContext.tsx';
import { RingoLogo } from './components/CommonUI.tsx';
import { LoginScreen, OnboardingScreen } from './auth/AuthScreens.tsx';
import { AdminLayout } from './admin/AdminLayout.tsx';
import { PromoterApp } from './promoter/PromoterApp.tsx';
import { useScrollToTop } from './lib/scroll-top.ts';

function isAdminRoute(pathname: string): boolean {
  const clean = pathname.toLowerCase();
  return clean === '/admin' || clean.startsWith('/admin/');
}

function RingoRouter() {
  const { user, loading } = useAuth();
  const [pathname, setPathname] = useState(() => window.location.pathname || '/');
  const [splashDone, setSplashDone] = useState(false);
  const [showOnboarding, setShowOnboarding] = useState(
    () => localStorage.getItem('ringo_onboarding_done') !== '1',
  );

  useEffect(() => {
    const t = setTimeout(() => setSplashDone(true), 450);
    return () => clearTimeout(t);
  }, []);

  useEffect(() => {
    const onPop = () => setPathname(window.location.pathname || '/');
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const adminPath = isAdminRoute(pathname);

  useScrollToTop([user?.id ?? null, splashDone, showOnboarding, pathname, loading]);

  // Keep browser URL aligned with authenticated role
  useEffect(() => {
    if (!user) return;
    if (user.role === 'PROMOTER' && adminPath) {
      window.history.replaceState({}, '', '/');
      setPathname('/');
    } else if (user.role !== 'PROMOTER' && !adminPath) {
      window.history.replaceState({}, '', '/admin');
      setPathname('/admin');
    }
  }, [user, adminPath]);

  if (!splashDone || loading) {
    return (
      <div
        className={`min-h-screen flex flex-col items-center justify-center gap-4 ${
          adminPath ? 'ringo-hero-sovereign' : 'ringo-hero-emerald'
        } text-white border-0`}
      >
        <RingoLogo size="lg" inverted />
        <p className="text-xs text-[#FDE68A] font-semibold">
          {adminPath ? 'مركز القيادة ولوحة إدارة RINGO' : 'منظومة إدارة المروجين والمسح الميداني والتقارير'}
        </p>
        <Loader2 className="w-5 h-5 animate-spin text-[#FDE68A] mt-1" />
      </div>
    );
  }

  // Promoter mobile onboarding applies only to the Promoter portal (/), never to /admin
  if (!adminPath && !user && showOnboarding) {
    return (
      <OnboardingScreen
        onDone={() => {
          localStorage.setItem('ringo_onboarding_done', '1');
          setShowOnboarding(false);
        }}
      />
    );
  }

  if (!user) {
    return <LoginScreen portal={adminPath ? 'ADMIN' : 'PROMOTER'} />;
  }

  if (user.role === 'PROMOTER') {
    return (
      <PromoterApp
        onReplayOnboarding={() => {
          setShowOnboarding(true);
        }}
      />
    );
  }

  return <AdminLayout />;
}

class AppErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean; errorMessage: string }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: Error) {
    return { hasError: true, errorMessage: error?.message || 'خطأ غير متوقع في عرض الصفحة' };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div
          dir="rtl"
          className="min-h-screen ringo-canvas flex items-center justify-center p-6 text-[#111318] dark:text-[#F3F4F6]"
        >
          <div className="max-w-md w-full p-6 rounded-2xl ringo-card space-y-4 text-center">
            <h2 className="text-lg font-display font-bold text-[#C81E1E]">
              حدث خطأ أثناء تحميل الشاشة
            </h2>
            <p className="text-xs text-[#525866] dark:text-[#9CA3AF] leading-6">
              {this.state.errorMessage}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="w-full py-3 rounded-xl ringo-btn-crimson text-sm font-bold cursor-pointer"
            >
              إعادة تحميل الصفحة
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

export default function App() {
  const [mapsQuotaExceeded, setMapsQuotaExceeded] = useState(false);

  useEffect(() => {
    const onQuota = () => setMapsQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', onQuota);
    return () => window.removeEventListener('gmp-quota-exceeded', onQuota);
  }, []);

  return (
    <AppErrorBoundary>
      <ThemeProvider>
        <AuthProvider>
          {mapsQuotaExceeded && (
            <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm">
              <span>
                Google Maps Platform quota reached. If you are the app owner, visit{' '}
                <a
                  href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="underline font-semibold text-amber-950 hover:text-amber-800"
                >
                  maps developer site
                </a>{' '}
                for instructions to update your account.
              </span>
            </div>
          )}
          <RingoRouter />
        </AuthProvider>
      </ThemeProvider>
    </AppErrorBoundary>
  );
}

