import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  BarChart3,
  BookmarkCheck,
  Check,
  Clock,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  Monitor,
  Phone,
  RefreshCcw,
  ScanLine,
  ShieldCheck,
  Smartphone,
  Trash2,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useAuth } from '../context/AuthContext.tsx';
import { RingoLogo, ThemeSwitcher } from '../components/CommonUI.tsx';

const ONBOARDING_SLIDES = [
  {
    icon: Clock,
    accent: 'bg-[#991B1B]',
    title: 'إدارة يوم العمل والحضور بدقة',
    desc: 'تسجيل حضور ومغادرة مستقل تماماً عن تسجيل الدخول، وفق جداول دوام ومهل زمنية دقيقة وهدف يومي واضح.',
  },
  {
    icon: ScanLine,
    accent: 'bg-[#D97706]',
    title: 'مسح أولي سلس في شاشة واحدة',
    desc: 'توثيق المنافذ التجارية الجديدة بسرعة فائقة مع تحديد الموقع عبر خرائط جوجل وربط الملكية الدائمة للمروج.',
  },
  {
    icon: RefreshCcw,
    accent: 'bg-[#15803D]',
    title: 'إعادة المسح وتاريخ غير قابل للاستبدال',
    desc: 'إعادة مسح منافذك أو المنافذ المكلف بها إدارياً مع حفظ كل زيارة كسجل تاريخي مستقل وموثق.',
  },
  {
    icon: BarChart3,
    accent: 'bg-[#991B1B]',
    title: 'تقارير دقيقة ومزامنة دون انقطاع',
    desc: 'متابعة نسبة إنجازك اليومي واستخراج تقارير Excel وPDF والملخص النصي، مع العمل الموثوق عند ضعف الاتصال.',
  },
];

export function OnboardingScreen({ onDone }: { onDone: () => void }) {
  const [idx, setIdx] = useState(0);
  const slide = ONBOARDING_SLIDES[idx];
  const Icon = slide.icon;

  return (
    <div className="min-h-screen ringo-canvas flex flex-col items-center justify-center p-5 sm:p-8">
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
        className="w-full max-w-lg rounded-3xl ringo-card overflow-hidden"
      >
        <div className="h-1.5 w-full ringo-brand-stripe" />
        <div className="p-6 sm:p-9 space-y-8 text-center">
          <div className="flex items-center justify-between">
            <RingoLogo size="sm" />
            <button
              type="button"
              onClick={onDone}
              className="text-xs font-semibold text-[#525866] dark:text-[#9CA3AF] hover:text-[#991B1B] dark:hover:text-[#F59E0B] transition-colors cursor-pointer"
            >
              تخطي
            </button>
          </div>

          <AnimatePresence mode="wait">
            <motion.div
              key={idx}
              initial={{ opacity: 0, x: -12 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: 12 }}
              transition={{ duration: 0.18 }}
              className="py-4 space-y-5"
            >
              <div
                className={`w-18 h-18 rounded-2xl ${slide.accent} text-white flex items-center justify-center mx-auto shadow-lg ring-2 ring-[#F59E0B]/35`}
              >
                <Icon className="w-8 h-8" />
              </div>
              <div className="space-y-2.5 max-w-sm mx-auto">
                <h2 className="text-2xl font-display font-bold text-[#111318] dark:text-[#F3F4F6] text-balance">
                  {slide.title}
                </h2>
                <p className="text-sm text-[#525866] dark:text-[#9CA3AF] leading-7">{slide.desc}</p>
              </div>
            </motion.div>
          </AnimatePresence>

          <div className="flex items-center justify-center gap-2">
            {ONBOARDING_SLIDES.map((_, i) => (
              <button
                key={i}
                type="button"
                aria-label={`الشريحة ${i + 1}`}
                onClick={() => setIdx(i)}
                className={`h-1.5 rounded-full transition-all duration-200 cursor-pointer ${
                  i === idx
                    ? 'w-9 bg-[#991B1B] dark:bg-[#F59E0B]'
                    : 'w-2 bg-[#D1D5DB] dark:bg-[#374151]'
                }`}
              />
            ))}
          </div>

          <div className="flex items-center gap-2.5 pt-1">
            {idx > 0 && (
              <button
                type="button"
                onClick={() => setIdx((i) => i - 1)}
                className="px-5 py-3.5 min-h-[48px] rounded-xl border border-[#E5E7EB] dark:border-[#2A2F3A] text-xs font-semibold text-[#374151] dark:text-[#E5E7EB] hover:bg-[#F3F4F6] dark:hover:bg-[#1E222B] cursor-pointer"
              >
                السابق
              </button>
            )}
            {idx < ONBOARDING_SLIDES.length - 1 ? (
              <button
                type="button"
                onClick={() => setIdx((i) => i + 1)}
                className="ringo-btn-crimson flex-1 py-3.5 min-h-[48px] rounded-xl text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <span>التالي</span>
                <ArrowLeft className="w-4 h-4" />
              </button>
            ) : (
              <button
                type="button"
                onClick={onDone}
                className="ringo-btn-emerald flex-1 py-3.5 min-h-[48px] rounded-xl text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <span>ابدأ الآن</span>
                <ArrowLeft className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>
      </motion.div>
    </div>
  );
}

const SAVED_LOGIN_PREFIX = 'ringo_saved_credentials_';

function readSavedCredentials(portal: 'ADMIN' | 'PROMOTER'): { identifier: string; password: string } | null {
  try {
    const raw = localStorage.getItem(`${SAVED_LOGIN_PREFIX}${portal}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { identifier?: string; password?: string };
    if (parsed && typeof parsed.identifier === 'string') {
      return { identifier: parsed.identifier, password: parsed.password || '' };
    }
    return null;
  } catch {
    return null;
  }
}

export function LoginScreen({ portal }: { portal: 'ADMIN' | 'PROMOTER' }) {
  const { loginWithCredentials } = useAuth();
  const isAdmin = portal === 'ADMIN';

  // Login inputs
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(true);
  const [hasSavedForPortal, setHasSavedForPortal] = useState(false);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [showPass, setShowPass] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Auto-load saved credentials for this dedicated portal
  useEffect(() => {
    const saved = readSavedCredentials(portal);
    if (saved) {
      setIdentifier(saved.identifier);
      setPassword(saved.password);
      setRememberMe(true);
      setHasSavedForPortal(true);
    } else {
      setIdentifier('');
      setPassword('');
      setHasSavedForPortal(false);
    }
    setSavedNotice(null);
    setError(null);
  }, [portal]);

  const handleSaveNow = () => {
    if (!identifier.trim()) {
      setError(
        isAdmin
          ? 'أدخل البريد الإلكتروني أو رقم الهاتف أولاً لحفظ بيانات التسجيل'
          : 'أدخل رقم الهاتف أولاً لحفظ بيانات التسجيل',
      );
      return;
    }
    try {
      localStorage.setItem(
        `${SAVED_LOGIN_PREFIX}${portal}`,
        JSON.stringify({ identifier: identifier.trim(), password }),
      );
      setRememberMe(true);
      setHasSavedForPortal(true);
      setError(null);
      setSavedNotice('تم حفظ بيانات التسجيل على هذا الجهاز بنجاح');
    } catch {
      setError('تعذر حفظ البيانات في المتصفح');
    }
  };

  const handleClearSaved = () => {
    localStorage.removeItem(`${SAVED_LOGIN_PREFIX}${portal}`);
    setHasSavedForPortal(false);
    setRememberMe(false);
    setSavedNotice('تم مسح بيانات التسجيل المحفوظة لهذا الحساب');
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      if (rememberMe) {
        localStorage.setItem(
          `${SAVED_LOGIN_PREFIX}${portal}`,
          JSON.stringify({ identifier: identifier.trim(), password }),
        );
        setHasSavedForPortal(true);
      } else {
        localStorage.removeItem(`${SAVED_LOGIN_PREFIX}${portal}`);
        setHasSavedForPortal(false);
      }
      await loginWithCredentials({ identifier, password, portal });
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen ringo-canvas flex flex-col">
      <header className="h-16 px-5 sm:px-8 flex items-center justify-between border-b border-[#E5E7EB] dark:border-[#2A2F3A] ringo-glass sticky top-0 z-20">
        <RingoLogo size="md" />
        <div className="flex items-center gap-3">
          <span
            className={`hidden sm:inline-flex items-center gap-1.5 text-xs font-bold ${
              isAdmin
                ? 'text-[#991B1B] dark:text-[#F59E0B]'
                : 'text-[#15803D] dark:text-[#22C55E]'
            }`}
          >
            {isAdmin ? <Monitor className="w-4 h-4" /> : <Smartphone className="w-4 h-4" />}
            <span>{isAdmin ? 'بوابة الإدارة المستقلة' : 'بوابة المروجين الميدانيين'}</span>
          </span>
          <ThemeSwitcher />
        </div>
      </header>

      <div className="flex-1 flex items-center justify-center p-4 sm:p-8 lg:p-10">
        <motion.div
          key={portal}
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
          className="w-full max-w-5xl rounded-3xl overflow-hidden ringo-card shadow-xl shadow-black/5 dark:shadow-black/30"
        >
          <div className="h-1.5 w-full ringo-brand-stripe" />
          <div className="grid grid-cols-1 lg:grid-cols-12 items-stretch">
            {/* Pure Brand Showcase Panel — Royal Deep Red (Admin) / Rich Emerald Green (Promoter) + Gold Trim */}
            <div
              className={`lg:col-span-5 ${
                isAdmin ? 'ringo-hero-sovereign' : 'ringo-hero-emerald'
              } p-7 sm:p-10 text-white relative overflow-hidden flex flex-col justify-between gap-8 border-0`}
            >
              <svg
                viewBox="0 0 400 400"
                className="pointer-events-none absolute -bottom-24 -left-24 w-80 h-80 opacity-20"
                fill="none"
                aria-hidden="true"
              >
                <circle cx="200" cy="200" r="170" stroke="#FDE68A" strokeWidth="1.2" strokeDasharray="5 7" />
                <circle cx="200" cy="200" r="126" stroke="#FFFFFF" strokeWidth="1" strokeOpacity="0.5" />
                <circle cx="200" cy="200" r="82" stroke="#F59E0B" strokeWidth="1.4" />
              </svg>

              <div className="relative z-10 space-y-4">
                <div className="inline-flex items-center gap-2 text-xs font-bold text-[#FDE68A]">
                  <ShieldCheck className="w-4 h-4 text-[#86EFAC]" />
                  <span>
                    {isAdmin ? 'مركز القيادة والحوكمة الإدارية' : 'تطبيق المروج الميداني — صنعاء'}
                  </span>
                </div>
                <h1 className="text-2xl sm:text-3xl font-display font-extrabold leading-snug text-balance text-white">
                  {isAdmin
                    ? 'لوحة إدارة منظومة RINGO للعمليات الميدانية'
                    : 'مرحباً بك في تطبيق RINGO الميداني'}
                </h1>
                <p className="text-xs sm:text-sm text-white/85 leading-7">
                  {isAdmin
                    ? 'إدارة المروجين وجداول الدوام والتكليفات الإدارية والتقارير الإحصائية الدقيقة وسجل التدقيق في بيئة محمية ومستقلة.'
                    : 'سجّل حضورك اليومي ونفّذ المسح الأولي وإعادة المسح وتحديد المواقع عبر خرائط جوجل بسرعة وسلاسة من جوالك.'}
                </p>
              </div>

              <div className="relative z-10 space-y-4">
                <div className="h-px w-full bg-[#FDE68A]/25" />
                <div className="grid grid-cols-3 gap-2.5 pt-1 text-right">
                  <div className="p-2.5 rounded-xl bg-white/10 border border-white/15">
                    <div className="text-sm sm:text-base font-display font-extrabold text-[#FDE68A] font-mono-nums">
                      100%
                    </div>
                    <div className="text-[11px] text-white/85 mt-0.5 leading-tight">ملكية محمية</div>
                  </div>
                  <div className="p-2.5 rounded-xl bg-white/10 border border-white/15">
                    <div className="text-sm sm:text-base font-display font-extrabold text-[#86EFAC] font-mono-nums">
                      0 تكرار
                    </div>
                    <div className="text-[11px] text-white/85 mt-0.5 leading-tight">دقة التقارير</div>
                  </div>
                  <div className="p-2.5 rounded-xl bg-white/10 border border-white/15">
                    <div className="text-sm sm:text-base font-display font-extrabold text-white font-mono-nums">
                      Offline
                    </div>
                    <div className="text-[11px] text-white/85 mt-0.5 leading-tight">مزامنة آمنة</div>
                  </div>
                </div>
              </div>
            </div>

            {/* Dedicated Clean Login Form Panel */}
            <div className="lg:col-span-7 p-6 sm:p-10 flex flex-col justify-center space-y-6 bg-white dark:bg-[#171A21]">
              <div className="flex items-center gap-3.5">
                <div
                  className={`w-12 h-12 rounded-2xl flex items-center justify-center shrink-0 border ${
                    isAdmin
                      ? 'bg-[#FEF2F2] text-[#991B1B] border-[#FECACA] dark:bg-[#991B1B]/20 dark:text-[#F59E0B] dark:border-[#991B1B]/40'
                      : 'bg-[#ECFDF5] text-[#15803D] border-[#BBF7D0] dark:bg-[#15803D]/20 dark:text-[#4ADE80] dark:border-[#15803D]/40'
                  }`}
                >
                  {isAdmin ? <Monitor className="w-6 h-6" /> : <Smartphone className="w-6 h-6" />}
                </div>
                <div>
                  <h2 className="text-xl sm:text-2xl font-display font-extrabold text-[#111318] dark:text-[#F3F4F6]">
                    {isAdmin ? 'تسجيل دخول الإدارة' : 'تسجيل دخول المروج'}
                  </h2>
                  <p className="text-xs text-[#525866] dark:text-[#9CA3AF] mt-0.5 leading-5">
                    {isAdmin
                      ? 'هذه البوابة مخصصة لمسؤولي الإدارة والمشرفين فقط.'
                      : 'أدخل رقم هاتفك وكلمة المرور للوصول لحسابك الميداني.'}
                  </p>
                </div>
              </div>

            {error && (
              <div className="p-3.5 rounded-xl bg-[#FEF2F2] dark:bg-[#C81E1E]/15 border border-[#FECACA] dark:border-[#C81E1E]/30 text-xs font-bold text-[#C81E1E] dark:text-[#FCA5A5]">
                {error}
              </div>
            )}

            <form onSubmit={handleLogin} className="space-y-4 text-xs">
              <div>
                <label className="block font-bold text-[#374151] dark:text-[#D1D5DB] mb-1.5">
                  {isAdmin ? 'البريد الإلكتروني أو رقم الهاتف' : 'رقم الهاتف'}
                </label>
                <div className="relative">
                  <Phone className="w-4 h-4 text-[#9CA3AF] absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    dir="ltr"
                    required
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    placeholder={isAdmin ? 'admin@ringo.app' : '777123456'}
                    className="ringo-input w-full pr-10 pl-3.5 py-3.5 rounded-xl text-sm text-left font-mono-nums"
                  />
                </div>
              </div>

              <div>
                <label className="block font-bold text-[#374151] dark:text-[#D1D5DB] mb-1.5">
                  كلمة مرور الحساب
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-[#9CA3AF] absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type={showPass ? 'text' : 'password'}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="ringo-input w-full pr-10 pl-10 py-3.5 rounded-xl text-sm"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPass(!showPass)}
                    aria-label={showPass ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}
                    className="absolute left-3 top-1/2 -translate-y-1/2 text-[#9CA3AF] hover:text-[#C81E1E] dark:hover:text-[#F87171] transition-colors cursor-pointer"
                  >
                    {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {/* Save Login Credentials Controls */}
              <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                <label className="inline-flex items-center gap-2 cursor-pointer select-none">
                  <button
                    type="button"
                    role="checkbox"
                    aria-checked={rememberMe}
                    onClick={() => setRememberMe((v) => !v)}
                    className={`w-5 h-5 rounded-md border flex items-center justify-center transition-colors cursor-pointer ${
                      rememberMe
                        ? 'bg-[#15803D] border-[#15803D] text-white'
                        : 'bg-[#F9FAFB] dark:bg-[#14171F] border-[#D1D5DB] dark:border-[#374151]'
                    }`}
                  >
                    {rememberMe && <Check className="w-3.5 h-3.5" />}
                  </button>
                  <span className="text-xs font-semibold text-[#374151] dark:text-[#D1D5DB]">
                    تذكّر وحفظ بيانات التسجيل تلقائياً
                  </span>
                </label>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handleSaveNow}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#FFFBEB] dark:bg-[#D97706]/15 border border-[#FDE68A] dark:border-[#D97706]/35 text-[#B45309] dark:text-[#F59E0B] text-[11px] font-bold hover:bg-[#FEF3C7] dark:hover:bg-[#D97706]/25 transition-colors cursor-pointer"
                  >
                    <BookmarkCheck className="w-3.5 h-3.5" />
                    <span>حفظ بيانات التسجيل</span>
                  </button>
                  {hasSavedForPortal && (
                    <button
                      type="button"
                      onClick={handleClearSaved}
                      title="مسح البيانات المحفوظة"
                      className="p-1.5 rounded-xl border border-[#E5E7EB] dark:border-[#2A2F3A] text-[#6B7280] hover:text-[#C81E1E] cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>

              {savedNotice && (
                <div className="px-3 py-2 rounded-xl bg-[#ECFDF5] dark:bg-[#15803D]/15 border border-[#BBF7D0] dark:border-[#15803D]/30 text-[11px] font-bold text-[#15803D] dark:text-[#22C55E]">
                  {savedNotice}
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                className={`${
                  isAdmin ? 'ringo-btn-crimson' : 'ringo-btn-emerald'
                } w-full py-3.5 min-h-[50px] rounded-xl text-sm font-bold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50`}
              >
                {loading && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>{isAdmin ? 'الدخول إلى لوحة الإدارة' : 'الدخول إلى تطبيق المروج'}</span>
                {!loading && <ArrowLeft className="w-4 h-4" />}
              </button>
            </form>

            {!isAdmin && (
              <p className="text-[11px] text-[#525866] dark:text-[#9CA3AF] text-center">
                تُنشأ حسابات المروجين وكلمات مرور الحضور من قِبل الإدارة (تسجيل الدخول لا يسجل حضوراً تلقائياً).
              </p>
            )}
            </div>
          </div>
        </motion.div>
      </div>
    </div>
  );
}

