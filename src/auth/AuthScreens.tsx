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
    accent: 'from-[#C81E32] to-[#8E1222]',
    title: 'إدارة يوم العمل والحضور بدقة',
    desc: 'تسجيل حضور ومغادرة مستقل تماماً عن تسجيل الدخول، وفق جداول دوام ومهل زمنية دقيقة وهدف يومي واضح.',
  },
  {
    icon: ScanLine,
    accent: 'from-[#D4A024] to-[#A6780E]',
    title: 'مسح أولي سلس في شاشة واحدة',
    desc: 'توثيق المنافذ التجارية الجديدة بسرعة فائقة مع التصوير المباشر من الكاميرا وربط الملكية الدائمة للمروج.',
  },
  {
    icon: RefreshCcw,
    accent: 'from-[#0F8A5B] to-[#0A5E3E]',
    title: 'إعادة المسح وتاريخ غير قابل للاستبدال',
    desc: 'إعادة مسح منافذك أو المنافذ المكلف بها إدارياً مع حفظ كل زيارة كسجل تاريخي مستقل وموثق.',
  },
  {
    icon: BarChart3,
    accent: 'from-[#C81E32] via-[#D4A024] to-[#0F8A5B]',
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
        transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
        className="w-full max-w-lg rounded-3xl ringo-card overflow-hidden"
      >
        <div className="h-1 w-full bg-gradient-to-l from-[#B91C2E] via-[#D4A024] to-[#0F7A52]" />
        <div className="p-6 sm:p-9 space-y-8 text-center">
          <div className="flex items-center justify-between">
            <RingoLogo size="sm" />
            <button
              type="button"
              onClick={onDone}
              className="text-xs font-semibold text-stone-500 hover:text-[#B91C2E] dark:hover:text-[#E5B84B] transition-colors cursor-pointer"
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
                className={`w-20 h-20 rounded-3xl bg-gradient-to-br ${slide.accent} text-white flex items-center justify-center mx-auto shadow-lg shadow-black/15 border border-white/20`}
              >
                <Icon className="w-9 h-9" />
              </div>
              <div className="space-y-2.5 max-w-sm mx-auto">
                <h2 className="text-2xl font-display font-bold text-[#171214] dark:text-[#F6F3EE] text-balance">
                  {slide.title}
                </h2>
                <p className="text-sm text-stone-600 dark:text-stone-300 leading-7">{slide.desc}</p>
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
                    ? 'w-10 bg-gradient-to-l from-[#B91C2E] to-[#D4A024]'
                    : 'w-2 bg-stone-300 dark:bg-white/15'
                }`}
              />
            ))}
          </div>

          <div className="flex items-center gap-2.5 pt-1">
            {idx > 0 && (
              <button
                type="button"
                onClick={() => setIdx((i) => i - 1)}
                className="px-5 py-3.5 min-h-[48px] rounded-xl border border-stone-200 dark:border-white/10 text-xs font-semibold text-stone-700 dark:text-stone-200 hover:bg-stone-100 dark:hover:bg-white/5 cursor-pointer"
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
      <header className="h-16 px-5 sm:px-8 flex items-center justify-between border-b border-stone-200/80 dark:border-white/[0.08] ringo-glass sticky top-0 z-20">
        <RingoLogo size="md" />
        <div className="flex items-center gap-3">
          <span
            className={`hidden sm:inline-flex items-center gap-1.5 text-xs font-extrabold ${
              isAdmin
                ? 'text-[#B91C2E] dark:text-[#F4D37A]'
                : 'text-[#0F7A52] dark:text-[#34D399]'
            }`}
          >
            {isAdmin ? <Monitor className="w-4 h-4" /> : <Smartphone className="w-4 h-4" />}
            <span>{isAdmin ? 'بوابة الإدارة المستقلة' : 'بوابة المروجين الميدانيين'}</span>
          </span>
          <ThemeSwitcher />
        </div>
      </header>

      <div className="flex-1 flex items-center justify-center p-4 sm:p-8 lg:p-12">
        <motion.div
          key={portal}
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
          className="w-full max-w-5xl grid grid-cols-1 lg:grid-cols-12 rounded-[28px] overflow-hidden ringo-card items-stretch"
        >
          {/* Dedicated Sovereign Brand Panel */}
          <div className="lg:col-span-5 ringo-hero-sovereign p-8 sm:p-10 text-white relative overflow-hidden flex flex-col justify-between gap-10 border-0">
            <svg
              viewBox="0 0 400 400"
              className="pointer-events-none absolute -bottom-24 -left-24 w-80 h-80 opacity-25"
              fill="none"
              aria-hidden="true"
            >
              <circle cx="200" cy="200" r="170" stroke="#E5B84B" strokeWidth="1" strokeDasharray="4 6" />
              <circle cx="200" cy="200" r="126" stroke="#DC2638" strokeWidth="1.2" />
              <circle cx="200" cy="200" r="82" stroke="#10B981" strokeWidth="1.2" />
            </svg>

            <div className="relative z-10 space-y-5">
              <div className="inline-flex items-center gap-2 text-xs font-bold text-[#F4D37A]">
                <ShieldCheck className="w-4 h-4 text-[#10B981]" />
                <span>
                  {isAdmin ? 'مركز القيادة والحوكمة الإدارية' : 'تطبيق المروج الميداني — صنعاء'}
                </span>
              </div>
              <h1 className="text-2xl sm:text-3xl font-display font-extrabold leading-snug text-balance text-white">
                {isAdmin
                  ? 'لوحة إدارة منظومة RINGO للعمليات الميدانية'
                  : 'مرحباً بك في تطبيق RINGO الميداني'}
              </h1>
              <p className="text-xs sm:text-sm text-stone-300 leading-7">
                {isAdmin
                  ? 'إدارة المروجين وجداول الدوام والتكليفات الإدارية والتقارير الإحصائية الدقيقة وسجل التدقيق في بيئة محمية ومستقلة.'
                  : 'سجّل حضورك اليومي ونفّذ المسح الأولي وإعادة المسح وتحديد المواقع عبر خرائط جوجل بسرعة وسلاسة من جوالك.'}
              </p>
            </div>

            <div className="relative z-10 space-y-4">
              <div className="ringo-gold-line" />
              <div className="grid grid-cols-3 gap-3 pt-1 text-right">
                <div>
                  <div className="text-base font-display font-extrabold text-[#F4D37A] font-mono-nums">
                    100%
                  </div>
                  <div className="text-[11px] text-stone-300 mt-0.5">ملكية محمية للمنافذ</div>
                </div>
                <div>
                  <div className="text-base font-display font-extrabold text-[#34D399] font-mono-nums">
                    0 تكرار
                  </div>
                  <div className="text-[11px] text-stone-300 mt-0.5">دقة التقارير الإحصائية</div>
                </div>
                <div>
                  <div className="text-base font-display font-extrabold text-[#FB7185] font-mono-nums">
                    Offline
                  </div>
                  <div className="text-[11px] text-stone-300 mt-0.5">مزامنة ميدانية آمنة</div>
                </div>
              </div>
            </div>
          </div>

          {/* Dedicated Clean Login Form Panel (Single Role — No Cross-Portal Tabs) */}
          <div className="lg:col-span-7 p-6 sm:p-10 flex flex-col justify-center space-y-6">
            <div className="flex items-center gap-3">
              <div
                className={`w-12 h-12 rounded-2xl flex items-center justify-center shrink-0 border ${
                  isAdmin
                    ? 'bg-[#B91C2E]/12 text-[#B91C2E] dark:text-[#F4D37A] border-[#C69214]/30'
                    : 'bg-[#0F7A52]/12 text-[#0F7A52] dark:text-[#34D399] border-[#0F7A52]/25'
                }`}
              >
                {isAdmin ? <Monitor className="w-6 h-6" /> : <Smartphone className="w-6 h-6" />}
              </div>
              <div>
                <h2 className="text-xl sm:text-2xl font-display font-extrabold text-[#171214] dark:text-[#F6F3EE]">
                  {isAdmin ? 'تسجيل دخول الإدارة' : 'تسجيل دخول المروج'}
                </h2>
                <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5 leading-5">
                  {isAdmin
                    ? 'هذه البوابة مخصصة لمسؤولي الإدارة والمشرفين فقط.'
                    : 'أدخل رقم هاتفك وكلمة المرور للوصول لحسابك الميداني.'}
                </p>
              </div>
            </div>

            {error && (
              <div className="p-3.5 rounded-2xl bg-[#B91C2E]/8 dark:bg-[#B91C2E]/20 border border-[#B91C2E]/30 text-xs font-bold text-[#9E1224] dark:text-[#FDA4AF]">
                {error}
              </div>
            )}

            <form onSubmit={handleLogin} className="space-y-4 text-xs">
              <div>
                <label className="block font-bold text-stone-700 dark:text-stone-300 mb-1.5">
                  {isAdmin ? 'البريد الإلكتروني أو رقم الهاتف' : 'رقم الهاتف'}
                </label>
                <div className="relative">
                  <Phone className="w-4 h-4 text-stone-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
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
                <label className="block font-bold text-stone-700 dark:text-stone-300 mb-1.5">
                  كلمة مرور الحساب
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-stone-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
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
                    className="absolute left-3 top-1/2 -translate-y-1/2 text-stone-400 hover:text-[#B91C2E] dark:hover:text-[#E5B84B] transition-colors cursor-pointer"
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
                        ? 'bg-[#0F7A52] border-[#0F7A52] text-white'
                        : 'bg-[#FAF8F4] dark:bg-white/[0.04] border-stone-300 dark:border-white/20'
                    }`}
                  >
                    {rememberMe && <Check className="w-3.5 h-3.5" />}
                  </button>
                  <span className="text-xs font-bold text-stone-700 dark:text-stone-200">
                    تذكّر وحفظ بيانات التسجيل تلقائياً
                  </span>
                </label>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handleSaveNow}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#C69214]/14 dark:bg-[#E5B84B]/15 border border-[#C69214]/35 text-[#8A6106] dark:text-[#F4D37A] text-[11px] font-bold hover:bg-[#C69214]/22 transition-colors cursor-pointer"
                  >
                    <BookmarkCheck className="w-3.5 h-3.5" />
                    <span>حفظ بيانات التسجيل</span>
                  </button>
                  {hasSavedForPortal && (
                    <button
                      type="button"
                      onClick={handleClearSaved}
                      title="مسح البيانات المحفوظة"
                      className="p-1.5 rounded-xl border border-stone-200 dark:border-white/10 text-stone-500 hover:text-[#B91C2E] cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>

              {savedNotice && (
                <div className="px-3 py-2 rounded-xl bg-[#0F7A52]/10 dark:bg-[#10B981]/12 border border-[#0F7A52]/25 text-[11px] font-bold text-[#0F7A52] dark:text-[#34D399]">
                  {savedNotice}
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                className={`${
                  isAdmin ? 'ringo-btn-crimson' : 'ringo-btn-emerald'
                } w-full py-3.5 min-h-[50px] rounded-xl text-sm font-extrabold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50`}
              >
                {loading && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>{isAdmin ? 'الدخول إلى لوحة الإدارة' : 'الدخول إلى تطبيق المروج'}</span>
                {!loading && <ArrowLeft className="w-4 h-4" />}
              </button>
            </form>

            {!isAdmin && (
              <p className="text-[11px] text-stone-500 dark:text-stone-400 text-center">
                تُنشأ حسابات المروجين وكلمات مرور الحضور من قِبل الإدارة (تسجيل الدخول لا يسجل حضوراً تلقائياً).
              </p>
            )}
          </div>
        </motion.div>
      </div>
    </div>
  );
}

