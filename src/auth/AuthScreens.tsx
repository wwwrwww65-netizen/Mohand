import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  BarChart3,
  BookmarkCheck,
  Check,
  Clock,
  Eye,
  EyeOff,
  Fingerprint,
  KeyRound,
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
import { authenticateWithPhoneBiometric } from '../lib/native-biometric.ts';
import { scrollPageToTop } from '../lib/scroll-top.ts';
import { RingoLogo, ThemeSwitcher } from '../components/CommonUI.tsx';

const ONBOARDING_SLIDES = [
  {
    icon: Clock,
    accent: 'bg-[#991B1B]',
    title: 'إدارة يوم العمل والحضور بدقة',
    desc: 'تسجيل حضور ومغادرة مستقل تماماً عن تسجيل الدخول، وفق جداول دوام ومهل زمنية دقيقة وعدد منافذ يومي واضح.',
  },
  {
    icon: ScanLine,
    accent: 'bg-[#B91C1C]',
    title: 'مسح أولي سلس ومنظم',
    desc: 'جدول يومي للمنافذ المضافة مع فلتر زمني وإمكانية التعديل، وتوثيق المنافذ الجديدة مع تحديد الموقع عبر خرائط جوجل.',
  },
  {
    icon: RefreshCcw,
    accent: 'bg-[#991B1B]',
    title: 'إعادة المسح وسجل زيارات موثق',
    desc: 'متابعة جدول المنافذ المعاد مسحها وعدد مرات إعادة المسح لكل منفذ، مع البحث السريع وتوثيق كل زيارة.',
  },
  {
    icon: BarChart3,
    accent: 'bg-[#7F1D1D]',
    title: 'تقارير دقيقة ومزامنة مستمرة',
    desc: 'متابعة نسبة إنجازك اليومي واستخراج تقارير Excel وPDF والملخص النصي، مع العمل الموثوق في جميع الظروف.',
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
        transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
        className="w-full max-w-lg rounded-3xl ringo-card overflow-hidden"
      >
        <div className="h-1.5 w-full ringo-brand-stripe" />
        <div className="p-6 sm:p-9 space-y-8 text-center">
          <div className="flex items-center justify-between">
            <RingoLogo size="sm" />
            <button
              type="button"
              onClick={onDone}
              className="text-xs font-semibold text-[#525866] dark:text-[#9CA3AF] hover:text-[#991B1B] dark:hover:text-[#F87171] transition-colors cursor-pointer"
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
                    ? 'w-9 bg-[#991B1B] dark:bg-[#EF4444]'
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
                className="ringo-btn-crimson flex-1 py-3.5 min-h-[48px] rounded-xl text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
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
const DEVICE_BIO_LOGIN_KEY = 'ringo_device_bio_login';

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

function readDeviceBioSetting(): { enabled: boolean; identifier: string; fullName: string } | null {
  try {
    const raw = localStorage.getItem(DEVICE_BIO_LOGIN_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { enabled?: boolean; identifier?: string; fullName?: string };
    if (parsed && parsed.enabled) {
      return {
        enabled: true,
        identifier: parsed.identifier || '',
        fullName: parsed.fullName || '',
      };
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
  const [bioUnlockLoading, setBioUnlockLoading] = useState(false);
  const [showPasswordForm, setShowPasswordForm] = useState(true);
  const [deviceBioInfo, setDeviceBioInfo] = useState<{
    enabled: boolean;
    identifier: string;
    fullName: string;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Auto-load saved credentials & check whether Device Fingerprint Quick Unlock is enabled for returning promoter
  useEffect(() => {
    const saved = readSavedCredentials(portal);
    const devBio = !isAdmin ? readDeviceBioSetting() : null;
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
    if (!isAdmin && devBio?.enabled && saved?.identifier && saved?.password) {
      setDeviceBioInfo(devBio);
      setShowPasswordForm(false);
    } else {
      setDeviceBioInfo(null);
      setShowPasswordForm(true);
    }
    setSavedNotice(null);
    setError(null);
  }, [portal, isAdmin]);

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
    if (!isAdmin) {
      localStorage.removeItem(DEVICE_BIO_LOGIN_KEY);
      setDeviceBioInfo(null);
      setShowPasswordForm(true);
    }
    setHasSavedForPortal(false);
    setRememberMe(false);
    setSavedNotice('تم مسح بيانات التسجيل المحفوظة لهذا الحساب');
  };

  const handleDeviceBiometricLogin = async () => {
    const saved = readSavedCredentials('PROMOTER');
    if (!saved?.identifier || !saved?.password) {
      setError('لم يتم العثور على بيانات محفوظة — يرجى الدخول بكلمة المرور لأول مرة');
      setShowPasswordForm(true);
      return;
    }
    setBioUnlockLoading(true);
    setError(null);
    try {
      const auth = await authenticateWithPhoneBiometric({
        title: 'الدخول السريع — RINGO',
        subtitle: 'استخدم بصمة الهاتف أو رمز القفل / النمط للدخول إلى حسابك',
        description: deviceBioInfo?.fullName ? `الحساب: ${deviceBioInfo.fullName}` : undefined,
      });
      if (!auth.verified) {
        setError(auth.error || 'لم يكتمل التحقق ببصمة الهاتف — يمكنك إعادة المحاولة أو الدخول بكلمة المرور');
        return;
      }
      scrollPageToTop({ blurActive: true });
      await loginWithCredentials({
        identifier: saved.identifier,
        password: saved.password,
        portal: 'PROMOTER',
      });
    } catch (err) {
      setError((err as Error).message || 'تعذر التحقق ببصمة الهاتف، يمكنك الدخول بكلمة المرور');
      setShowPasswordForm(true);
    } finally {
      setBioUnlockLoading(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    scrollPageToTop({ blurActive: true });
    setLoading(true);
    setError(null);
    try {
      if (rememberMe || !isAdmin) {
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
      {/* Top Bar Contract: Zone 1 (Brand) — Zone 2 (Clean Portal Context) — Zone 3 (Theme Action) */}
      <header className="h-16 px-5 sm:px-8 flex items-center justify-between gap-8 border-b border-[#E5E7EB] dark:border-[#2A2F3A] ringo-glass sticky top-0 z-20">
        <RingoLogo size="md" />
        <div className="hidden sm:flex items-center gap-2 text-xs font-bold text-[#991B1B] dark:text-[#F87171] whitespace-nowrap shrink-0">
          {isAdmin ? <Monitor className="w-4 h-4" /> : <Smartphone className="w-4 h-4" />}
          <span>{isAdmin ? 'بوابة الإدارة المستقلة' : 'بوابة المروجين الميدانيين'}</span>
        </div>
        <div className="flex items-center gap-3 shrink-0">
          <ThemeSwitcher />
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center p-4 sm:p-7 lg:p-10">
        <motion.div
          key={portal}
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
          className="w-full max-w-5xl rounded-3xl overflow-hidden ringo-card shadow-xl shadow-black/5 dark:shadow-black/35"
        >
          <div className="h-1.5 w-full ringo-brand-stripe" />

          <div className="grid grid-cols-1 lg:grid-cols-12 items-stretch">
            {/* Brand & Operational Showcase Panel — Sovereign Deep Red + Gold Trim */}
            <div className="lg:col-span-5 ringo-hero-sovereign p-6 sm:p-9 lg:p-10 text-white relative overflow-hidden flex flex-col justify-between gap-7 border-0">
              <svg
                viewBox="0 0 400 400"
                className="pointer-events-none absolute -bottom-24 -left-24 w-80 h-80 opacity-15"
                fill="none"
                aria-hidden="true"
              >
                <circle cx="200" cy="200" r="170" stroke="#FDE68A" strokeWidth="1.2" strokeDasharray="5 7" />
                <circle cx="200" cy="200" r="126" stroke="#FFFFFF" strokeWidth="1" strokeOpacity="0.45" />
                <circle cx="200" cy="200" r="82" stroke="#F59E0B" strokeWidth="1.4" />
              </svg>

              <div className="relative z-10 space-y-5">
                {/* Brand Emblem Lockup */}
                <div className="flex items-center justify-between gap-3">
                  <div className="inline-flex items-center gap-2.5">
                    <div className="w-11 h-11 rounded-2xl bg-white/14 border border-[#FDE68A]/40 flex items-center justify-center shadow-sm backdrop-blur-xs shrink-0">
                      <img
                        src="/ringo_icon.png"
                        alt="شعار رينجو"
                        referrerPolicy="no-referrer"
                        className="w-8 h-8 object-contain"
                      />
                    </div>
                    <div>
                      <div className="text-xs font-bold text-[#FDE68A] tracking-wide">
                        RINGO FIELD SYSTEM
                      </div>
                      <div className="text-[11px] text-white/80">
                        {isAdmin ? 'مركز القيادة والحوكمة الإدارية' : 'منظومة المروجين والمسح الميداني'}
                      </div>
                    </div>
                  </div>
                  <ShieldCheck className="w-5 h-5 text-[#FDE68A] shrink-0" />
                </div>

                <div className="space-y-2.5 pt-1">
                  <h1 className="text-2xl sm:text-[28px] font-display font-extrabold leading-snug text-balance text-white">
                    {isAdmin
                      ? 'لوحة إدارة منظومة RINGO للعمليات الميدانية'
                      : 'بوابة المروج الميداني وتوثيق المنافذ'}
                  </h1>
                  <p className="text-xs sm:text-sm text-white/85 leading-7">
                    {isAdmin
                      ? 'إدارة المروجين وجداول الدوام والتكليفات الإدارية والتقارير الإحصائية الدقيقة وسجل التدقيق في بيئة محمية ومستقلة.'
                      : 'سجّل دخولك للوصول إلى سجل الحضور اليومي وتحديد مهمتك الميدانية وتوثيق المنافذ التجارية عبر خرائط جوجل بدقة وسرعة.'}
                  </p>
                </div>

                {/* Structured Workflow Steps on Desktop & Tablet */}
                <div className="hidden sm:block space-y-2.5 pt-2 border-t border-white/15 text-xs text-white/90">
                  <div className="flex items-center gap-2.5">
                    <span className="font-mono-nums font-bold text-[#FDE68A]">01.</span>
                    <span>{isAdmin ? 'متابعة حضور المروجين والإنجاز اليومي' : 'تسجيل بصمة الحضور واختيار مهمة اليوم'}</span>
                  </div>
                  <div className="flex items-center gap-2.5">
                    <span className="font-mono-nums font-bold text-[#FDE68A]">02.</span>
                    <span>{isAdmin ? 'تحديد عدد المنافذ المطلوبة وجداول الدوام' : 'تنفيذ المسح الأولي أو إعادة المسح للمنافذ'}</span>
                  </div>
                  <div className="flex items-center gap-2.5">
                    <span className="font-mono-nums font-bold text-[#FDE68A]">03.</span>
                    <span>{isAdmin ? 'تصدير التقارير المعتمدة بصيغ Excel وPDF' : 'توثيق الموقع الجغرافي والصور وإتمام المغادرة'}</span>
                  </div>
                </div>
              </div>

              <div className="relative z-10 space-y-3 pt-2">
                <div className="h-px w-full bg-[#FDE68A]/25" />
                <div className="grid grid-cols-3 gap-2.5 text-right">
                  <div className="p-2.5 rounded-xl bg-black/20 border border-white/15">
                    <div className="text-sm sm:text-base font-display font-extrabold text-[#FDE68A] font-mono-nums">
                      100%
                    </div>
                    <div className="text-[11px] text-white/85 mt-0.5 leading-tight">ملكية محمية</div>
                  </div>
                  <div className="p-2.5 rounded-xl bg-black/20 border border-white/15">
                    <div className="text-sm sm:text-base font-display font-extrabold text-white font-mono-nums">
                      GPS
                    </div>
                    <div className="text-[11px] text-white/85 mt-0.5 leading-tight">توثيق جغرافي</div>
                  </div>
                  <div className="p-2.5 rounded-xl bg-black/20 border border-white/15">
                    <div className="text-sm sm:text-base font-display font-extrabold text-[#FDE68A] font-mono-nums">
                      24/7
                    </div>
                    <div className="text-[11px] text-white/85 mt-0.5 leading-tight">مزامنة فورية</div>
                  </div>
                </div>
              </div>
            </div>

            {/* Clean, Structured Login Form Panel — Crimson & Neutral Hierarchy */}
            <div className="lg:col-span-7 p-6 sm:p-10 lg:p-12 flex flex-col justify-center space-y-6 bg-white dark:bg-[#171A21]">
              {/* Form Header */}
              <div className="flex items-start justify-between gap-4 border-b border-[#F3F4F6] dark:border-[#2A2F3A] pb-5">
                <div className="flex items-center gap-3.5">
                  <div className="w-12 h-12 rounded-2xl flex items-center justify-center shrink-0 border bg-[#FEF2F2] text-[#991B1B] border-[#FECACA] dark:bg-[#991B1B]/20 dark:text-[#F87171] dark:border-[#991B1B]/40 shadow-2xs">
                    {isAdmin ? <Monitor className="w-6 h-6" /> : <Smartphone className="w-6 h-6" />}
                  </div>
                  <div>
                    <h2 className="text-xl sm:text-2xl font-display font-extrabold text-[#111318] dark:text-[#F3F4F6]">
                      {isAdmin ? 'تسجيل دخول الإدارة' : 'تسجيل دخول المروج'}
                    </h2>
                    <p className="text-xs text-[#525866] dark:text-[#9CA3AF] mt-1 leading-5">
                      {isAdmin
                        ? 'أدخل بيانات مسؤول النظام أو المشرف للمتابعة إلى لوحة التحكم.'
                        : 'أدخل رقم هاتفك وكلمة المرور للدخول إلى حسابك الميداني.'}
                    </p>
                  </div>
                </div>
              </div>

              {error && (
                <div className="p-3.5 rounded-xl bg-[#FEF2F2] dark:bg-[#991B1B]/15 border border-[#FECACA] dark:border-[#991B1B]/35 text-xs font-bold text-[#991B1B] dark:text-[#FCA5A5] leading-5">
                  {error}
                </div>
              )}

              {/* Returning Promoter Device Fingerprint Quick Unlock Panel — Pure Crimson & Gold */}
              {!isAdmin && deviceBioInfo?.enabled && !showPasswordForm ? (
                <div className="space-y-4">
                  <div className="p-6 rounded-2xl border border-[#FECACA] dark:border-[#991B1B]/40 bg-gradient-to-br from-[#FEF2F2] via-white to-[#FFFBEB] dark:from-[#261215] dark:via-[#171A21] dark:to-[#241B0F] text-center space-y-4">
                    <div className="w-16 h-16 rounded-2xl bg-[#991B1B] text-white flex items-center justify-center mx-auto shadow-lg shadow-[#991B1B]/25 ring-4 ring-[#F59E0B]/25">
                      {bioUnlockLoading ? (
                        <Loader2 className="w-8 h-8 animate-spin" />
                      ) : (
                        <Fingerprint className="w-9 h-9" />
                      )}
                    </div>
                    <div className="space-y-1">
                      <div className="text-base font-display font-extrabold text-[#111318] dark:text-[#F3F4F6]">
                        مرحباً بعودتك{deviceBioInfo.fullName ? `، ${deviceBioInfo.fullName}` : ''}
                      </div>
                      <div className="text-xs font-mono-nums text-[#525866] dark:text-[#9CA3AF]" dir="ltr">
                        {deviceBioInfo.identifier || identifier}
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={bioUnlockLoading}
                      onClick={handleDeviceBiometricLogin}
                      className="ringo-btn-crimson w-full py-3.5 min-h-[50px] rounded-xl text-sm font-bold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                    >
                      <Fingerprint className="w-5 h-5" />
                      <span>
                        {bioUnlockLoading ? 'جاري التحقق ببصمة الهاتف...' : 'الدخول السريع ببصمة الهاتف'}
                      </span>
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => setShowPasswordForm(true)}
                    className="w-full py-3 min-h-[46px] rounded-xl border border-[#E5E7EB] dark:border-[#2A2F3A] text-xs font-bold text-[#374151] dark:text-[#E5E7EB] hover:bg-[#F9FAFB] dark:hover:bg-[#1E222B] flex items-center justify-center gap-2 cursor-pointer transition-colors"
                  >
                    <KeyRound className="w-4 h-4 text-[#991B1B] dark:text-[#F59E0B]" />
                    <span>الدخول بكلمة المرور أو تبديل الحساب</span>
                  </button>
                </div>
              ) : (
                <form onSubmit={handleLogin} className="space-y-5 text-xs">
                  {!isAdmin && deviceBioInfo?.enabled && (
                    <button
                      type="button"
                      onClick={() => setShowPasswordForm(false)}
                      className="w-full py-3 px-3.5 rounded-xl bg-[#FEF2F2] dark:bg-[#991B1B]/15 border border-[#FECACA] dark:border-[#991B1B]/35 text-[#991B1B] dark:text-[#FCA5A5] font-bold flex items-center justify-center gap-2 cursor-pointer hover:bg-[#FEE2E2] transition-colors"
                    >
                      <Fingerprint className="w-4 h-4" />
                      <span>العودة للدخول السريع ببصمة الهاتف</span>
                    </button>
                  )}

                  {/* Phone / Identifier Field */}
                  <div className="space-y-1.5">
                    <label className="block font-bold text-[#111318] dark:text-[#E5E7EB] text-xs">
                      {isAdmin ? 'البريد الإلكتروني أو رقم الهاتف' : 'رقم هاتف المروج'}
                    </label>
                    <div className="relative">
                      <div className="w-9 h-9 rounded-lg bg-[#FEF2F2] dark:bg-[#991B1B]/20 text-[#991B1B] dark:text-[#F87171] flex items-center justify-center absolute right-2 top-1/2 -translate-y-1/2 pointer-events-none">
                        <Phone className="w-4 h-4" />
                      </div>
                      <input
                        type="text"
                        dir="ltr"
                        required
                        autoComplete="username"
                        value={identifier}
                        onChange={(e) => setIdentifier(e.target.value)}
                        placeholder={isAdmin ? 'admin@ringo.app' : '785737088'}
                        className="ringo-input w-full pr-13 pl-4 py-3.5 min-h-[50px] rounded-xl text-sm text-left font-mono-nums"
                      />
                    </div>
                  </div>

                  {/* Password Field */}
                  <div className="space-y-1.5">
                    <label className="block font-bold text-[#111318] dark:text-[#E5E7EB] text-xs">
                      كلمة المرور
                    </label>
                    <div className="relative">
                      <div className="w-9 h-9 rounded-lg bg-[#FEF2F2] dark:bg-[#991B1B]/20 text-[#991B1B] dark:text-[#F87171] flex items-center justify-center absolute right-2 top-1/2 -translate-y-1/2 pointer-events-none">
                        <Lock className="w-4 h-4" />
                      </div>
                      <input
                        type={showPass ? 'text' : 'password'}
                        required
                        autoComplete="current-password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="••••••••"
                        className="ringo-input w-full pr-13 pl-11 py-3.5 min-h-[50px] rounded-xl text-sm"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPass(!showPass)}
                        aria-label={showPass ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}
                        className="w-9 h-9 rounded-lg flex items-center justify-center absolute left-2 top-1/2 -translate-y-1/2 text-[#6B7280] hover:text-[#991B1B] dark:hover:text-[#F87171] transition-colors cursor-pointer"
                      >
                        {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  {/* Save Login Credentials Bar — Organized & Unified in Crimson/Gold */}
                  <div className="p-3 rounded-2xl bg-[#F9FAFB] dark:bg-[#14171F] border border-[#E5E7EB] dark:border-[#2A2F3A] flex flex-wrap items-center justify-between gap-2.5">
                    <div
                      onClick={() => setRememberMe((v) => !v)}
                      role="checkbox"
                      aria-checked={rememberMe}
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === ' ' || e.key === 'Enter') {
                          e.preventDefault();
                          setRememberMe((v) => !v);
                        }
                      }}
                      className="inline-flex items-center gap-2.5 cursor-pointer select-none py-1"
                    >
                      <span
                        className={`w-5 h-5 rounded-md border flex items-center justify-center transition-colors ${
                          rememberMe
                            ? 'bg-[#991B1B] border-[#991B1B] text-white'
                            : 'bg-white dark:bg-[#171A21] border-[#D1D5DB] dark:border-[#374151]'
                        }`}
                      >
                        {rememberMe && <Check className="w-3.5 h-3.5" />}
                      </span>
                      <span className="text-xs font-semibold text-[#374151] dark:text-[#D1D5DB]">
                        تذكّر بيانات الدخول تلقائياً
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={handleSaveNow}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[36px] rounded-xl bg-[#FEF2F2] dark:bg-[#991B1B]/20 border border-[#FECACA] dark:border-[#991B1B]/35 text-[#991B1B] dark:text-[#FCA5A5] text-[11px] font-bold hover:bg-[#FEE2E2] transition-colors cursor-pointer whitespace-nowrap shrink-0"
                      >
                        <BookmarkCheck className="w-3.5 h-3.5" />
                        <span>حفظ البيانات</span>
                      </button>
                      {hasSavedForPortal && (
                        <button
                          type="button"
                          onClick={handleClearSaved}
                          title="مسح البيانات المحفوظة"
                          className="p-2 min-h-[36px] min-w-[36px] rounded-xl border border-[#E5E7EB] dark:border-[#2A2F3A] text-[#6B7280] hover:text-[#991B1B] hover:border-[#FECACA] flex items-center justify-center cursor-pointer transition-colors"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  {savedNotice && (
                    <div className="px-3.5 py-2.5 rounded-xl bg-[#FEF2F2] dark:bg-[#991B1B]/15 border border-[#FECACA] dark:border-[#991B1B]/35 text-[11px] font-bold text-[#991B1B] dark:text-[#FCA5A5]">
                      {savedNotice}
                    </div>
                  )}

                  {/* Primary Submit CTA — Sovereign Crimson Red */}
                  <button
                    type="submit"
                    disabled={loading}
                    className="ringo-btn-crimson w-full py-3.5 min-h-[52px] rounded-xl text-sm font-bold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                  >
                    {loading && <Loader2 className="w-4 h-4 animate-spin" />}
                    <span>{isAdmin ? 'الدخول إلى لوحة الإدارة' : 'تسجيل الدخول إلى تطبيق المروج'}</span>
                    {!loading && <ArrowLeft className="w-4 h-4" />}
                  </button>
                </form>
              )}

              {!isAdmin && (
                <div className="pt-2 border-t border-[#F3F4F6] dark:border-[#2A2F3A] flex items-center justify-center gap-2 text-[11px] text-[#525866] dark:text-[#9CA3AF] text-center leading-5">
                  <ShieldCheck className="w-4 h-4 text-[#991B1B] dark:text-[#F87171] shrink-0" />
                  <span>
                    تُحفظ بيانات الدخول لسهولة الوصول، ويمكنك تفعيل الدخول السريع ببصمة الهاتف من الإعدادات.
                  </span>
                </div>
              )}
            </div>
          </div>
        </motion.div>
      </main>
    </div>
  );
}
