import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  Bell,
  CheckCircle2,
  ClipboardList,
  Clock,
  CloudOff,
  Fingerprint,
  History,
  Home,
  KeyRound,
  Loader2,
  LogOut,
  RefreshCw,
  ScanLine,
  User,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { motion } from 'motion/react';
import { useAuth } from '../context/AuthContext.tsx';
import { apiRequest } from '../lib/api.ts';
import {
  clearSyncedOutboxItems,
  enqueueOutboxItem,
  getOutboxItems,
  syncOutboxQueue,
} from '../lib/offline-outbox.ts';
import { ARABIC_LABELS, DEFAULT_POLICY_SETTINGS } from '../shared/business-rules.ts';
import type {
  AttendanceEvaluation,
  OfflineOutboxItem,
  SystemPolicySettings,
} from '../shared/types.ts';
import { Modal, RingoLogo, StatusText, ThemeSwitcher } from '../components/CommonUI.tsx';
import { PromoterScanFlow } from './PromoterScanFlow.tsx';
import { PromoterReportsView, PromoterScanHistoryView } from './PromoterHistoryReports.tsx';

type PromoterTab = 'home' | 'attendance' | 'scan' | 'history' | 'reports';

function AchievementRing({ percentage }: { percentage: number }) {
  const clamped = Math.max(0, Math.min(100, percentage));
  const r = 42;
  const circ = 2 * Math.PI * r;
  const offset = circ - (clamped / 100) * circ;
  const strokeColor =
    percentage >= 100 ? '#10B981' : percentage >= 50 ? '#E5B84B' : '#FB7185';

  return (
    <div className="relative w-26 h-26 shrink-0 flex items-center justify-center">
      <svg viewBox="0 0 100 100" className="w-full h-full -rotate-90" aria-hidden="true">
        <circle
          cx="50"
          cy="50"
          r={r}
          fill="none"
          stroke="rgba(255,255,255,0.12)"
          strokeWidth="8"
        />
        <circle
          cx="50"
          cy="50"
          r={r}
          fill="none"
          stroke={strokeColor}
          strokeWidth="8"
          strokeLinecap="round"
          strokeDasharray={circ}
          strokeDashoffset={offset}
          style={{ transition: 'stroke-dashoffset 400ms cubic-bezier(0.16, 1, 0.3, 1)' }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="text-xl font-display font-bold text-white font-mono-nums">
          {percentage}%
        </span>
        <span className="text-[10px] text-stone-300">الإنجاز</span>
      </div>
    </div>
  );
}

export function PromoterApp({ onReplayOnboarding }: { onReplayOnboarding: () => void }) {
  const { user, logout } = useAuth();
  const [activeTab, setActiveTab] = useState<PromoterTab>('home');
  const [evaluation, setEvaluation] = useState<AttendanceEvaluation | null>(null);
  const [todayRecord, setTodayRecord] = useState<Record<string, unknown> | null>(null);
  const [schedule, setSchedule] = useState<Record<string, unknown> | null>(null);
  const [attendanceHistory, setAttendanceHistory] = useState<Array<Record<string, unknown>>>([]);
  const [notificationsList, setNotificationsList] = useState<Array<Record<string, unknown>>>([]);
  const [refData, setRefData] = useState<{
    distributors: Array<{ id: number; name: string; status: string }>;
    supervisors: Array<{ id: number; name: string; status: string }>;
    settings: SystemPolicySettings;
  }>({
    distributors: [],
    supervisors: [],
    settings: DEFAULT_POLICY_SETTINGS,
  });

  // Connectivity & Offline Outbox
  const [simulatedOffline, setSimulatedOffline] = useState(false);
  const [browserOnline, setBrowserOnline] = useState(navigator.onLine);
  const [outbox, setOutbox] = useState<OfflineOutboxItem[]>(() => getOutboxItems());
  const [syncing, setSyncing] = useState(false);

  // Attendance confirmation modals (independent from login!)
  const [attModal, setAttModal] = useState<'CHECK_IN' | 'CHECK_OUT' | null>(null);
  const [attMethod, setAttMethod] = useState<'BIOMETRIC' | 'ATTENDANCE_PASSWORD'>('ATTENDANCE_PASSWORD');
  const [attPassword, setAttPassword] = useState('');
  const [attSubmitting, setAttSubmitting] = useState(false);
  const [attError, setAttError] = useState<string | null>(null);
  const [attSuccess, setAttSuccess] = useState<string | null>(null);

  // Profile / Notifications / Quick Biometric Setup modals
  const [showProfile, setShowProfile] = useState(false);
  const [showNotif, setShowNotif] = useState(false);
  const [biometricEnabled, setBiometricEnabled] = useState(
    () => localStorage.getItem(`ringo_bio_${user?.id}`) === 'true',
  );
  const [showBioPrompt, setShowBioPrompt] = useState(() => {
    if (!user?.id) return false;
    return !localStorage.getItem(`ringo_bio_prompted_${user.id}`);
  });

  const isOffline = simulatedOffline || !browserOnline;

  const loadData = useCallback(async () => {
    if (isOffline) return;
    try {
      const [todayRes, histRes, refRes, notifRes] = await Promise.all([
        apiRequest<{
          record: Record<string, unknown> | null;
          evaluation: AttendanceEvaluation;
          schedule: Record<string, unknown>;
        }>('/api/attendance/me/today'),
        apiRequest<{ history: Array<Record<string, unknown>> }>('/api/attendance/me/history'),
        apiRequest<typeof refData>('/api/reference'),
        apiRequest<{ notifications: Array<Record<string, unknown>> }>('/api/notifications'),
      ]);
      setTodayRecord(todayRes.record);
      setEvaluation(todayRes.evaluation);
      setSchedule(todayRes.schedule);
      setAttendanceHistory(histRes.history);
      setRefData(refRes);
      setNotificationsList(notifRes.notifications);
      localStorage.setItem('ringo_cached_ref', JSON.stringify(refRes));
      localStorage.setItem('ringo_cached_eval', JSON.stringify(todayRes.evaluation));
    } catch {
      const cachedRef = localStorage.getItem('ringo_cached_ref');
      if (cachedRef) {
        try {
          setRefData(JSON.parse(cachedRef));
        } catch {
          // ignore
        }
      }
    }
  }, [isOffline]);

  const handleSync = useCallback(async () => {
    if (isOffline) return;
    setSyncing(true);
    try {
      const res = await syncOutboxQueue();
      setOutbox(res.items);
      if (res.syncedCount > 0) {
        await loadData();
      }
    } finally {
      setSyncing(false);
    }
  }, [isOffline, loadData]);

  useEffect(() => {
    const onOnline = () => setBrowserOnline(true);
    const onOffline = () => setBrowserOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    if (!isOffline && outbox.some((i) => i.status === 'PENDING')) {
      handleSync();
    }
  }, [isOffline, handleSync, outbox]);

  const submitAttendanceAction = async () => {
    if (!attModal) return;
    setAttSubmitting(true);
    setAttError(null);

    if (attMethod === 'ATTENDANCE_PASSWORD' && !attPassword.trim()) {
      setAttError('يرجى إدخال كلمة مرور الحضور المستقلة');
      setAttSubmitting(false);
      return;
    }

    if (attModal === 'CHECK_IN' && isOffline) {
      const uuid = crypto.randomUUID ? crypto.randomUUID() : `ci-${Date.now()}`;
      const next = enqueueOutboxItem({
        id: uuid,
        idempotencyKey: uuid,
        type: 'CHECK_IN',
        createdAtDevice: new Date().toISOString(),
        payload: { method: attMethod, attendancePassword: attPassword },
        summaryLabel: 'محاولة تسجيل حضور (دون اتصال — بانتظار التحقق)',
      });
      setOutbox(next);
      setAttModal(null);
      setAttPassword('');
      setAttSubmitting(false);
      setAttSuccess('تم حفظ محاولة الحضور محلياً بحالة «بانتظار التحقق» وستُرسل للإدارة عند عودة الاتصال.');
      return;
    }

    try {
      const endpoint =
        attModal === 'CHECK_IN' ? '/api/attendance/check-in' : '/api/attendance/check-out';
      const res = await apiRequest<{
        record: Record<string, unknown> | null;
        evaluation: AttendanceEvaluation;
        message?: string;
      }>(endpoint, {
        method: 'POST',
        body: {
          method: attMethod,
          attendancePassword: attMethod === 'ATTENDANCE_PASSWORD' ? attPassword : undefined,
        },
      });
      setTodayRecord(res.record);
      setEvaluation(res.evaluation);
      setAttModal(null);
      setAttPassword('');
      setAttSuccess(
        res.message ||
          (attModal === 'CHECK_IN'
            ? 'تم إثبات حضورك لهذا اليوم بنجاح'
            : 'تم تسجيل المغادرة واعتماد نتيجة الدوام بنجاح'),
      );
      await loadData();
    } catch (e) {
      setAttError((e as Error).message);
    } finally {
      setAttSubmitting(false);
    }
  };

  const pendingSyncCount = outbox.filter((i) => i.status === 'PENDING' || i.status === 'FAILED').length;
  const failedSyncCount = outbox.filter((i) => i.status === 'FAILED').length;
  const unreadNotifs = notificationsList.filter((n) => !n.readAt).length;

  const statusHeadline = (() => {
    if (!evaluation) return 'جاري فحص حالة الدوام...';
    switch (evaluation.windowState) {
      case 'NOT_OPEN':
        return 'لم يبدأ وقت تسجيل الحضور بعد';
      case 'OPEN_ON_TIME':
        return 'نافذة تسجيل الحضور مفتوحة الآن';
      case 'OPEN_LATE_GRACE':
        return 'نافذة الحضور مفتوحة (ضمن مهلة السماح)';
      case 'MISSED_GRACE':
      case 'ABSENT':
        return 'تم تسجيل الغياب';
      case 'CHECKED_IN':
        return todayRecord?.checkInStatus === 'LATE_IN_GRACE'
          ? 'تم تسجيل الحضور (متأخر ضمن المهلة)'
          : todayRecord?.checkInStatus === 'PENDING_VERIFICATION'
            ? 'الحضور بانتظار تحقق الإدارة'
            : 'تم تسجيل الحضور بنجاح';
      case 'READY_CHECKOUT':
        return 'جاهز لتسجيل المغادرة';
      case 'CHECKED_OUT':
        return evaluation.expectedResult === 'FULL_DAY'
          ? 'اكتمل الدوام (دوام كامل)'
          : 'اكتمل الدوام (نصف يوم)';
      case 'EXCUSED':
        return ARABIC_LABELS.attendanceResult[evaluation.expectedResult] || 'حالة إدارية معتمدة';
      default:
        return 'حالة الدوام';
    }
  })();

  const todayFormatted = new Intl.DateTimeFormat('ar-YE', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(new Date());

  return (
    <div className="min-h-screen ringo-canvas flex flex-col text-[#171214] dark:text-[#F6F3EE] pb-24">
      {/* Compact Frosted Glass Top Header */}
      <header className="sticky top-0 z-30 h-15 px-4 sm:px-6 ringo-glass border-b flex items-center justify-between gap-3 no-print">
        <div className="flex items-center gap-3 min-w-0">
          <RingoLogo size="sm" />
          <div className="hidden sm:block border-r border-stone-200/80 dark:border-white/[0.08] pr-3 min-w-0">
            <div className="text-xs font-bold text-[#171214] dark:text-[#F6F3EE] truncate">
              {user?.fullName}
            </div>
            <div className="text-[11px] text-stone-500 dark:text-stone-400 truncate">
              {todayFormatted}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleSync}
            title={isOffline ? 'غير متصل بالإنترنت' : 'متصل ومتزامن'}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-[11px] font-semibold cursor-pointer transition-colors ${
              isOffline
                ? 'bg-[#C69214]/15 text-[#9A6F0A] dark:text-[#F4D37A]'
                : pendingSyncCount > 0
                  ? 'bg-[#B91C2E]/12 text-[#B91C2E] dark:text-[#FB7185]'
                  : 'text-[#0F7A52] dark:text-[#34D399]'
            }`}
          >
            {isOffline ? <WifiOff className="w-3.5 h-3.5" /> : <Wifi className="w-3.5 h-3.5" />}
            <span className="hidden xs:inline">
              {isOffline
                ? 'غير متصل'
                : syncing
                  ? 'جاري المزامنة...'
                  : pendingSyncCount > 0
                    ? `بانتظار الإرسال (${pendingSyncCount})`
                    : 'متصل'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setShowNotif(true)}
            aria-label="الإشعارات"
            className="relative w-10 h-10 rounded-xl flex items-center justify-center text-stone-600 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-white/[0.06] cursor-pointer"
          >
            <Bell className="w-4 h-4" />
            {unreadNotifs > 0 && (
              <span className="absolute top-1.5 right-1.5 min-w-[16px] h-4 px-1 rounded-full bg-[#B91C2E] text-white text-[10px] font-mono-nums font-bold flex items-center justify-center">
                {unreadNotifs}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setShowProfile(true)}
            aria-label="الملف الشخصي والإعدادات"
            className="w-10 h-10 rounded-xl text-[#F4D37A] flex items-center justify-center font-bold text-xs cursor-pointer border border-[#E5B84B]/35 shadow-xs"
            style={{ background: 'linear-gradient(145deg, #B91C2E 0%, #6D0C19 100%)' }}
          >
            <User className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Main Responsive Content */}
      <main className="flex-1 w-full max-w-5xl mx-auto p-4 md:p-6 space-y-5">
        {attSuccess && (
          <div className="p-3.5 rounded-2xl bg-[#0F7A52]/10 dark:bg-[#0F7A52]/20 border border-[#0F7A52]/30 text-xs text-[#0B5E3F] dark:text-[#6EE7B7] flex items-center justify-between gap-2">
            <span className="flex items-center gap-2 font-medium">
              <CheckCircle2 className="w-4 h-4 shrink-0" /> {attSuccess}
            </span>
            <button type="button" onClick={() => setAttSuccess(null)} className="underline cursor-pointer">
              إغلاق
            </button>
          </div>
        )}

        <motion.div
          key={activeTab}
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
        >
          {/* TAB 1: HOME */}
          {activeTab === 'home' && (
            <div className="space-y-5">
              {/* Literal Late Absence Banner */}
              {evaluation?.lateAbsenceLiteralMessage && (
                <div className="p-4 rounded-2xl bg-[#B91C2E]/10 dark:bg-[#B91C2E]/25 border border-[#B91C2E]/35 text-[#8E1222] dark:text-[#FDA4AF] flex items-start gap-3">
                  <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" />
                  <div className="text-xs leading-6 font-bold">
                    {evaluation.lateAbsenceLiteralMessage}
                  </div>
                </div>
              )}

              {/* Sovereign Obsidian-Crimson-Gold Field Hero Card */}
              <div className="ringo-hero-sovereign rounded-3xl p-5 sm:p-7 text-white space-y-5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-5">
                  <div className="space-y-2 flex-1">
                    <div className="text-xs font-semibold text-[#F4D37A]">
                      مرحباً، {user?.fullName} · {todayFormatted}
                    </div>
                    <h2 className="text-xl sm:text-2xl font-display font-bold text-white">
                      {statusHeadline}
                    </h2>
                    <p className="text-xs text-stone-300">
                      هدف اليوم الإجمالي:{' '}
                      <strong className="text-white font-mono-nums">
                        {evaluation ? `${evaluation.totalAchievement} / ${evaluation.target}` : '—'}
                      </strong>{' '}
                      · النتيجة المتوقعة:{' '}
                      <strong className="text-[#34D399]">
                        {evaluation ? ARABIC_LABELS.attendanceResult[evaluation.expectedResult] : '—'}
                      </strong>
                    </p>

                    {evaluation && (
                      <div className="grid grid-cols-3 gap-2 pt-2 text-xs font-mono-nums max-w-md">
                        <div className="p-2.5 rounded-xl bg-white/[0.06] border border-white/[0.08]">
                          <div className="text-[10px] text-stone-400 font-sans">بداية الدوام</div>
                          <div className="font-bold text-white mt-0.5">{evaluation.shiftStartTime}</div>
                        </div>
                        <div className="p-2.5 rounded-xl bg-white/[0.06] border border-white/[0.08]">
                          <div className="text-[10px] text-stone-400 font-sans">آخر مهلة</div>
                          <div className="font-bold text-[#F4D37A] mt-0.5">{evaluation.lastAllowedTime}</div>
                        </div>
                        <div className="p-2.5 rounded-xl bg-white/[0.06] border border-white/[0.08]">
                          <div className="text-[10px] text-stone-400 font-sans">المغادرة</div>
                          <div className="font-bold text-[#34D399] mt-0.5">
                            {evaluation.checkOutAvailableTime}
                          </div>
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="flex items-center justify-between sm:flex-col gap-3">
                    <AchievementRing percentage={evaluation?.percentage ?? 0} />
                    <div className="flex items-center gap-3 text-[11px] text-stone-300 font-mono-nums">
                      <span>أولي: <strong className="text-[#FB7185]">{evaluation?.initialCount ?? 0}</strong></span>
                      <span>·</span>
                      <span>إعادة: <strong className="text-[#F4D37A]">{evaluation?.rescanCount ?? 0}</strong></span>
                      <span>·</span>
                      <span>متبقي: <strong className="text-[#34D399]">{evaluation?.remainingToTarget ?? 0}</strong></span>
                    </div>
                  </div>
                </div>

                <div className="ringo-gold-line" />

                <div className="flex flex-wrap gap-2.5">
                  {evaluation?.canCheckIn && (
                    <button
                      type="button"
                      onClick={() => {
                        setAttError(null);
                        setAttModal('CHECK_IN');
                      }}
                      className="ringo-btn-gold flex-1 min-w-[160px] py-3.5 min-h-[48px] rounded-xl text-sm font-bold cursor-pointer"
                    >
                      إثبات الحضور الآن
                    </button>
                  )}
                  {evaluation?.canCheckOut && (
                    <button
                      type="button"
                      onClick={() => {
                        setAttError(null);
                        setAttModal('CHECK_OUT');
                      }}
                      className="ringo-btn-emerald flex-1 min-w-[160px] py-3.5 min-h-[48px] rounded-xl text-sm font-bold cursor-pointer"
                    >
                      تسجيل المغادرة
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setActiveTab('scan')}
                    className="ringo-btn-crimson flex-1 min-w-[160px] py-3.5 min-h-[48px] rounded-xl text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <ScanLine className="w-4 h-4 text-[#F4D37A]" />
                    <span>بدء مسح منفذ الآن</span>
                  </button>
                </div>
              </div>

              {/* Quick Access Bento Strip */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <button
                  type="button"
                  onClick={() => setActiveTab('scan')}
                  className="p-4 min-h-[84px] rounded-2xl ringo-card hover:border-[#B91C2E]/40 text-right transition-all hover:-translate-y-0.5 cursor-pointer flex flex-col justify-between"
                >
                  <div className="w-9 h-9 rounded-xl bg-[#B91C2E]/12 text-[#B91C2E] dark:text-[#FB7185] flex items-center justify-center">
                    <ScanLine className="w-5 h-5" />
                  </div>
                  <span className="text-sm font-display font-bold">مسح المنافذ</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('history')}
                  className="p-4 min-h-[84px] rounded-2xl ringo-card hover:border-[#C69214]/45 text-right transition-all hover:-translate-y-0.5 cursor-pointer flex flex-col justify-between"
                >
                  <div className="w-9 h-9 rounded-xl bg-[#C69214]/15 text-[#9A6F0A] dark:text-[#E5B84B] flex items-center justify-center">
                    <History className="w-5 h-5" />
                  </div>
                  <span className="text-sm font-display font-bold">سجل المسح</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('reports')}
                  className="p-4 min-h-[84px] rounded-2xl ringo-card hover:border-[#0F7A52]/40 text-right transition-all hover:-translate-y-0.5 cursor-pointer flex flex-col justify-between"
                >
                  <div className="w-9 h-9 rounded-xl bg-[#0F7A52]/12 text-[#0F7A52] dark:text-[#34D399] flex items-center justify-center">
                    <BarChart3 className="w-5 h-5" />
                  </div>
                  <span className="text-sm font-display font-bold">تقاريري</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('attendance')}
                  className="p-4 min-h-[84px] rounded-2xl ringo-card hover:border-[#C69214]/45 text-right transition-all hover:-translate-y-0.5 cursor-pointer flex flex-col justify-between"
                >
                  <div className="w-9 h-9 rounded-xl bg-[#C69214]/15 text-[#9A6F0A] dark:text-[#E5B84B] flex items-center justify-center">
                    <Clock className="w-5 h-5" />
                  </div>
                  <span className="text-sm font-display font-bold">تفاصيل الدوام</span>
                </button>
              </div>

              {/* Offline Sync Outbox Card */}
              <div className="p-4 sm:p-5 rounded-2xl ringo-card space-y-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 font-display font-bold text-[#171214] dark:text-[#F6F3EE]">
                    {isOffline ? (
                      <CloudOff className="w-4 h-4 text-[#C69214]" />
                    ) : (
                      <RefreshCw
                        className={`w-4 h-4 text-[#0F7A52] dark:text-[#34D399] ${syncing ? 'animate-spin' : ''}`}
                      />
                    )}
                    <span>حالة الاتصال والمزامنة</span>
                  </div>
                  <div className="flex items-center gap-2">
                    {(failedSyncCount > 0 || pendingSyncCount > 0) && !isOffline && (
                      <button
                        type="button"
                        disabled={syncing}
                        onClick={handleSync}
                        className="ringo-btn-crimson px-3.5 py-1.5 rounded-xl font-bold cursor-pointer"
                      >
                        {syncing ? 'تتم المزامنة...' : 'إعادة المحاولة / مزامنة'}
                      </button>
                    )}
                    {outbox.some((i) => i.status === 'SYNCED') && (
                      <button
                        type="button"
                        onClick={() => setOutbox(clearSyncedOutboxItems())}
                        className="text-stone-500 hover:underline cursor-pointer"
                      >
                        مسح المكتمل
                      </button>
                    )}
                  </div>
                </div>

                {outbox.length === 0 ? (
                  <p className="text-stone-500 dark:text-stone-400">
                    {isOffline
                      ? 'أنت حالياً في وضع عدم الاتصال — أي عملية مسح ستُحفظ محلياً في قائمة الانتظار وتُرسل تلقائياً عند عودة الشبكة.'
                      : 'متصل ومتزامن بالكامل — لا توجد عمليات معلقة.'}
                  </p>
                ) : (
                  <div className="divide-y divide-stone-100 dark:divide-white/[0.06]">
                    {outbox.map((item) => (
                      <div key={item.id} className="py-2.5 flex items-center justify-between gap-2">
                        <div>
                          <div className="font-semibold text-stone-800 dark:text-stone-200">
                            {item.summaryLabel}
                          </div>
                          {item.lastError && (
                            <div className="text-[11px] text-[#B47D09] dark:text-[#E5B84B]">
                              {item.lastError}
                            </div>
                          )}
                        </div>
                        <StatusText
                          tone={
                            item.status === 'SYNCED'
                              ? 'success'
                              : item.status === 'FAILED'
                                ? 'danger'
                                : 'warning'
                          }
                          label={
                            item.status === 'SYNCED'
                              ? 'تمت المزامنة'
                              : item.status === 'FAILED'
                                ? 'فشل الإرسال'
                                : item.status === 'NEEDS_REVIEW'
                                  ? 'تحتاج مراجعة'
                                  : 'بانتظار الإرسال'
                          }
                        />
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 2: ATTENDANCE */}
          {activeTab === 'attendance' && (
            <div className="space-y-4 text-xs">
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div className="p-5 rounded-2xl ringo-card space-y-3.5">
                  <h3 className="text-sm font-display font-bold text-[#171214] dark:text-[#F6F3EE]">
                    إثبات الحضور اليومي (مستقل عن تسجيل الدخول)
                  </h3>
                  {evaluation && (
                    <div className="space-y-1.5 text-stone-600 dark:text-stone-300 font-mono-nums">
                      <div>تاريخ اليوم: <strong>{evaluation.workDate}</strong></div>
                      <div>فتح نافذة الحضور: <strong>{evaluation.checkInOpenTime}</strong></div>
                      <div>بداية الدوام: <strong>{evaluation.shiftStartTime}</strong> (مهلة {evaluation.graceMinutes} دقيقة)</div>
                      <div>آخر وقت مسموح: <strong>{evaluation.lastAllowedTime}</strong></div>
                      <div>توقيت الخادم الحالي: <strong>{evaluation.nowTimeStr}</strong></div>
                    </div>
                  )}

                  {evaluation?.lateAbsenceLiteralMessage && (
                    <div className="p-3.5 rounded-xl bg-[#B91C2E]/10 dark:bg-[#B91C2E]/25 border border-[#B91C2E]/35 text-[#8E1222] dark:text-[#FDA4AF] font-semibold">
                      {evaluation.lateAbsenceLiteralMessage}
                    </div>
                  )}

                  {evaluation?.canCheckIn || (isOffline && !todayRecord?.checkInAt) ? (
                    <button
                      type="button"
                      onClick={() => {
                        setAttError(null);
                        setAttModal('CHECK_IN');
                      }}
                      className="ringo-btn-crimson w-full py-3.5 min-h-[48px] rounded-xl text-sm font-bold cursor-pointer"
                    >
                      {isOffline ? 'تسجيل محاولة حضور (دون اتصال)' : 'تسجيل الحضور'}
                    </button>
                  ) : (
                    <p className="p-3.5 rounded-xl bg-[#FAF8F4] dark:bg-white/[0.03] border border-stone-200/80 dark:border-white/[0.08] text-stone-600 dark:text-stone-400">
                      {evaluation?.checkInBlockedReason || 'تم تسجيل الحضور'}
                    </p>
                  )}
                </div>

                <div className="p-5 rounded-2xl ringo-card space-y-3.5">
                  <h3 className="text-sm font-display font-bold text-[#171214] dark:text-[#F6F3EE]">
                    تسجيل المغادرة واحتساب نتيجة الدوام
                  </h3>
                  {evaluation && (
                    <div className="space-y-1.5 text-stone-600 dark:text-stone-300">
                      <div>وقت إتاحة المغادرة: <strong className="font-mono-nums">{evaluation.checkOutAvailableTime}</strong></div>
                      <div>الهدف اليومي: <strong className="font-mono-nums">{evaluation.target}</strong> عملية</div>
                      <div>
                        إنجازك المعتمد: <strong className="font-mono-nums">{evaluation.totalAchievement}</strong>{' '}
                        (أولي: {evaluation.initialCount} + إعادة: {evaluation.rescanCount}) —{' '}
                        <strong className="text-[#C69214] dark:text-[#E5B84B] font-mono-nums">{evaluation.percentage}%</strong>
                      </div>
                      <div>
                        النتيجة المتوقعة:{' '}
                        <strong className="text-[#0F7A52] dark:text-[#34D399]">
                          {ARABIC_LABELS.attendanceResult[evaluation.expectedResult]}
                        </strong>
                      </div>
                    </div>
                  )}

                  {evaluation?.canCheckOut ? (
                    <button
                      type="button"
                      onClick={() => {
                        setAttError(null);
                        setAttModal('CHECK_OUT');
                      }}
                      className="ringo-btn-emerald w-full py-3.5 min-h-[48px] rounded-xl text-sm font-bold cursor-pointer"
                    >
                      تأكيد المغادرة
                    </button>
                  ) : (
                    <p className="p-3.5 rounded-xl bg-[#FAF8F4] dark:bg-white/[0.03] border border-stone-200/80 dark:border-white/[0.08] text-stone-600 dark:text-stone-400">
                      {evaluation?.checkOutBlockedReason || 'لم تتحقق شروط المغادرة بعد'}
                    </p>
                  )}
                </div>
              </div>

              {/* Personal Attendance History */}
              <div className="p-5 rounded-2xl ringo-card space-y-3">
                <h3 className="text-sm font-display font-bold text-[#171214] dark:text-[#F6F3EE]">
                  سجل الدوام الشخصي (للعرض فقط)
                </h3>
                {attendanceHistory.length === 0 ? (
                  <p className="py-6 text-center text-stone-500">لا توجد سجلات حضور سابقة بعد</p>
                ) : (
                  <div className="divide-y divide-stone-100 dark:divide-white/[0.06]">
                    {attendanceHistory.map((h) => (
                      <div key={String(h.id)} className="py-3 flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <div className="font-mono-nums font-bold text-[#171214] dark:text-[#F6F3EE]">
                            {String(h.workDate)}
                          </div>
                          <div className="text-[11px] text-stone-500">
                            {ARABIC_LABELS.checkInStatus[String(h.checkInStatus)] || String(h.checkInStatus)} ·{' '}
                            {h.checkInAt ? new Date(String(h.checkInAt)).toLocaleTimeString('ar-YE') : '—'}
                          </div>
                        </div>
                        <div className="text-left">
                          <StatusText
                            tone={
                              h.attendanceResult === 'FULL_DAY'
                                ? 'success'
                                : h.attendanceResult === 'HALF_DAY'
                                  ? 'warning'
                                  : h.attendanceResult === 'ABSENT'
                                    ? 'danger'
                                    : 'info'
                            }
                            label={ARABIC_LABELS.attendanceResult[String(h.attendanceResult)] || String(h.attendanceResult)}
                          />
                          <div className="text-[11px] font-mono-nums text-stone-500">
                            إنجاز: {String(h.achievementPercentage)}%
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 3: SCAN OUTLETS */}
          {activeTab === 'scan' && (
            <PromoterScanFlow
              refData={refData}
              evaluation={evaluation}
              isOffline={isOffline}
              onCompleted={() => {
                setOutbox(getOutboxItems());
                loadData();
              }}
            />
          )}

          {/* TAB 4: SCAN HISTORY */}
          {activeTab === 'history' && <PromoterScanHistoryView />}

          {/* TAB 5: MY REPORTS */}
          {activeTab === 'reports' && <PromoterReportsView />}
        </motion.div>
      </main>

      {/* Flagship 2027 Glassmorphic Bottom Nav Bar with Raised Crimson-Gold Center Scan Action */}
      <nav className="fixed bottom-0 left-0 right-0 z-40 ringo-glass border-t pb-safe no-print">
        <div className="max-w-5xl mx-auto grid grid-cols-5 h-16 items-center">
          {(
            [
              ['home', 'الرئيسية', Home],
              ['attendance', 'الدوام', Clock],
              ['scan', 'المسح', ScanLine],
              ['history', 'السجل', ClipboardList],
              ['reports', 'تقاريري', BarChart3],
            ] as const
          ).map(([id, label, Icon]) => {
            const active = activeTab === id;
            if (id === 'scan') {
              return (
                <div key={id} className="flex flex-col items-center justify-center -mt-5">
                  <button
                    type="button"
                    onClick={() => setActiveTab(id)}
                    aria-label="مسح المنافذ"
                    className={`w-13 h-13 rounded-2xl flex items-center justify-center text-white shadow-lg transition-transform duration-150 cursor-pointer border-2 ${
                      active
                        ? 'scale-105 border-[#F4D37A]'
                        : 'border-[#E5B84B]/50 hover:scale-105'
                    }`}
                    style={{
                      background: 'linear-gradient(145deg, #D92638 0%, #9E1224 62%, #6E0D1B 100%)',
                      boxShadow: '0 10px 24px -6px rgba(185, 28, 46, 0.65)',
                    }}
                  >
                    <Icon className="w-6 h-6 text-[#F4D37A]" />
                  </button>
                  <span
                    className={`text-[10px] mt-1 font-bold ${
                      active ? 'text-[#B91C2E] dark:text-[#E5B84B]' : 'text-stone-500 dark:text-stone-400'
                    }`}
                  >
                    {label}
                  </span>
                </div>
              );
            }
            return (
              <button
                key={id}
                type="button"
                onClick={() => setActiveTab(id)}
                className={`flex flex-col items-center justify-center gap-1 min-h-[44px] cursor-pointer transition-colors ${
                  active
                    ? 'text-[#B91C2E] dark:text-[#E5B84B] font-bold'
                    : 'text-stone-500 dark:text-stone-400 hover:text-[#171214] dark:hover:text-stone-200'
                }`}
              >
                <Icon className="w-5 h-5" />
                <span className="text-[11px] whitespace-nowrap">{label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Attendance Confirmation Modal */}
      <Modal
        open={attModal !== null}
        onClose={() => setAttModal(null)}
        title={attModal === 'CHECK_IN' ? 'تأكيد تسجيل الحضور' : 'تأكيد تسجيل المغادرة'}
        maxWidth="max-w-md"
      >
        <div className="space-y-4 text-xs">
          <p className="text-stone-600 dark:text-stone-300 leading-5">
            اختر وسيلة الإثبات المعتمدة (بصمة الإصبع المحلية على الجهاز أو كلمة مرور الحضور المستقلة — لا يُستخدم التعرف على الوجه).
          </p>

          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => setAttMethod('BIOMETRIC')}
              className={`p-3.5 rounded-2xl border flex flex-col items-center gap-1.5 font-bold cursor-pointer transition-colors ${
                attMethod === 'BIOMETRIC'
                  ? 'border-[#C69214] bg-[#C69214]/12 text-[#8A6108] dark:text-[#F4D37A]'
                  : 'border-stone-200 dark:border-white/10'
              }`}
            >
              <Fingerprint className="w-6 h-6" />
              <span>بصمة الإصبع</span>
            </button>
            <button
              type="button"
              onClick={() => setAttMethod('ATTENDANCE_PASSWORD')}
              className={`p-3.5 rounded-2xl border flex flex-col items-center gap-1.5 font-bold cursor-pointer transition-colors ${
                attMethod === 'ATTENDANCE_PASSWORD'
                  ? 'border-[#C69214] bg-[#C69214]/12 text-[#8A6108] dark:text-[#F4D37A]'
                  : 'border-stone-200 dark:border-white/10'
              }`}
            >
              <KeyRound className="w-6 h-6" />
              <span>كلمة مرور الحضور</span>
            </button>
          </div>

          {attMethod === 'ATTENDANCE_PASSWORD' ? (
            <div>
              <label className="block font-semibold mb-1.5">كلمة مرور الحضور المستقلة *</label>
              <input
                type="password"
                value={attPassword}
                onChange={(e) => setAttPassword(e.target.value)}
                placeholder="أدخل كلمة مرور الحضور (منفصلة عن كلمة مرور الحساب)"
                className="ringo-input w-full px-3.5 py-3 rounded-xl text-sm"
              />
            </div>
          ) : (
            <div className="p-4 rounded-2xl bg-[#FAF8F4] dark:bg-white/[0.03] border border-stone-200/80 dark:border-white/[0.08] text-center space-y-2">
              <Fingerprint className="w-10 h-10 text-[#C69214] mx-auto" />
              <p className="text-stone-700 dark:text-stone-200 font-medium">
                المصادقة المحلية الآمنة عبر النظام (لا تُخزن بيانات البصمة ولا تُرسل للخادم)
              </p>
            </div>
          )}

          {attError && (
            <div className="p-3 rounded-xl bg-[#B91C2E]/10 dark:bg-[#B91C2E]/25 text-[#9E1224] dark:text-[#FDA4AF]">
              {attError}
            </div>
          )}

          <button
            type="button"
            disabled={attSubmitting}
            onClick={submitAttendanceAction}
            className={`${
              attModal === 'CHECK_OUT' ? 'ringo-btn-emerald' : 'ringo-btn-crimson'
            } w-full py-3.5 min-h-[48px] rounded-xl text-sm font-bold cursor-pointer disabled:opacity-50`}
          >
            {attSubmitting ? (
              <Loader2 className="w-4 h-4 animate-spin mx-auto" />
            ) : attModal === 'CHECK_IN' ? (
              'تأكيد وتسجيل الحضور'
            ) : (
              'تأكيد وتسجيل المغادرة'
            )}
          </button>
        </div>
      </Modal>

      {/* Optional Quick Biometric Enrollment Prompt */}
      <Modal
        open={showBioPrompt}
        onClose={() => {
          if (user?.id) localStorage.setItem(`ringo_bio_prompted_${user.id}`, '1');
          setShowBioPrompt(false);
        }}
        title="تفعيل الدخول السريع"
        maxWidth="max-w-sm"
      >
        <div className="space-y-4 text-center text-xs">
          <div className="w-16 h-16 rounded-2xl bg-[#C69214]/15 text-[#C69214] dark:text-[#E5B84B] flex items-center justify-center mx-auto">
            <Fingerprint className="w-9 h-9" />
          </div>
          <p className="text-sm font-display font-bold text-[#171214] dark:text-[#F6F3EE]">
            هل تريد تفعيل الدخول السريع بالبصمة؟
          </p>
          <p className="text-stone-500 dark:text-stone-400 leading-5">
            تستخدم المصادقة المحلية الآمنة للجهاز فقط دون تخزين البصمة ودون استخدام التعرف على الوجه.
            الدخول السريع لا يسجل الحضور تلقائياً.
          </p>
          <div className="flex gap-2.5">
            <button
              type="button"
              onClick={() => {
                if (user?.id) localStorage.setItem(`ringo_bio_prompted_${user.id}`, '1');
                setShowBioPrompt(false);
              }}
              className="flex-1 py-2.5 min-h-[44px] rounded-xl border border-stone-200 dark:border-white/10 font-semibold cursor-pointer"
            >
              لاحقاً
            </button>
            <button
              type="button"
              onClick={() => {
                if (user?.id) {
                  localStorage.setItem(`ringo_bio_${user.id}`, 'true');
                  localStorage.setItem(`ringo_bio_prompted_${user.id}`, '1');
                }
                setBiometricEnabled(true);
                setShowBioPrompt(false);
              }}
              className="ringo-btn-crimson flex-1 py-2.5 min-h-[44px] rounded-xl font-bold cursor-pointer"
            >
              تفعيل
            </button>
          </div>
        </div>
      </Modal>

      {/* Notifications Modal */}
      <Modal open={showNotif} onClose={() => setShowNotif(false)} title="الإشعارات والتنبيهات">
        <div className="divide-y divide-stone-100 dark:divide-white/[0.06] text-xs">
          {notificationsList.length === 0 ? (
            <p className="py-8 text-center text-stone-500">لا توجد إشعارات حالياً</p>
          ) : (
            notificationsList.map((n) => (
              <div key={String(n.id)} className="py-3">
                <div className="font-bold text-[#171214] dark:text-[#F6F3EE]">{String(n.title)}</div>
                <div className="text-stone-600 dark:text-stone-300 mt-0.5">{String(n.body)}</div>
                <div className="text-[10px] font-mono-nums text-stone-400 mt-1">
                  {new Date(String(n.createdAt)).toLocaleString('ar-YE')}
                </div>
              </div>
            ))
          )}
        </div>
      </Modal>

      {/* Profile & Settings Modal */}
      <Modal
        open={showProfile}
        onClose={() => setShowProfile(false)}
        title="الملف الشخصي والإعدادات"
        maxWidth="max-w-md"
      >
        <div className="space-y-4 text-xs">
          <div className="p-4 rounded-2xl bg-[#FAF8F4] dark:bg-white/[0.03] border border-[#C69214]/25 space-y-1">
            <div className="text-sm font-display font-bold text-[#171214] dark:text-[#F6F3EE]">
              {user?.fullName}
            </div>
            <div className="font-mono-nums text-stone-500" dir="ltr">
              {user?.phone}
            </div>
            <div className="text-stone-500">
              المنطقة: {user?.areaName || '—'} · الهدف: {user?.defaultTarget}
            </div>
            {schedule && <div className="text-stone-500">جدول الدوام: {String(schedule.name)}</div>}
          </div>

          <div className="flex items-center justify-between">
            <span className="font-semibold">المظهر (الثيم)</span>
            <ThemeSwitcher />
          </div>

          <label className="flex items-center justify-between p-3.5 rounded-xl border border-stone-200/80 dark:border-white/[0.08] cursor-pointer">
            <span>الدخول السريع بالبصمة (المحلية)</span>
            <input
              type="checkbox"
              checked={biometricEnabled}
              onChange={(e) => {
                setBiometricEnabled(e.target.checked);
                if (user?.id) localStorage.setItem(`ringo_bio_${user.id}`, String(e.target.checked));
              }}
            />
          </label>

          <label className="flex items-center justify-between p-3.5 rounded-xl border border-stone-200/80 dark:border-white/[0.08] cursor-pointer">
            <span>وضع عدم الاتصال (Offline Test)</span>
            <input
              type="checkbox"
              checked={simulatedOffline}
              onChange={(e) => setSimulatedOffline(e.target.checked)}
            />
          </label>

          <button
            type="button"
            onClick={() => {
              setShowProfile(false);
              onReplayOnboarding();
            }}
            className="w-full py-3 rounded-xl border border-stone-200 dark:border-white/10 font-semibold cursor-pointer hover:bg-stone-50 dark:hover:bg-white/5"
          >
            إعادة عرض الدليل التعريفي
          </button>

          <button
            type="button"
            onClick={logout}
            className="ringo-btn-crimson w-full py-3 rounded-xl font-bold flex items-center justify-center gap-2 cursor-pointer"
          >
            <LogOut className="w-4 h-4" /> تسجيل الخروج
          </button>
        </div>
      </Modal>
    </div>
  );
}
