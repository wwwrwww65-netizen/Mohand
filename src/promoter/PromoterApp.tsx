import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  Bell,
  CheckCircle2,
  ClipboardList,
  ClipboardPlus,
  Clock,
  CloudOff,
  Fingerprint,
  History,
  Home,
  KeyRound,
  Loader2,
  Lock,
  LogOut,
  RefreshCcw,
  RefreshCw,
  ScanLine,
  ShieldCheck,
  Smartphone,
  Trash2,
  User,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { motion } from 'motion/react';
import { useAuth } from '../context/AuthContext.tsx';
import { apiRequest, ensureBackendMode, isLocalBackendMode } from '../lib/api.ts';
import { authenticateWithPhoneBiometric } from '../lib/native-biometric.ts';
import { useBackHandler } from '../lib/back-navigation.ts';
import { useKeyboardOpen } from '../lib/use-keyboard-open.ts';
import { useScrollToTop } from '../lib/scroll-top.ts';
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
import { PWAInstallButton } from '../components/PWAInstallButton.tsx';
import { APP_PACKAGE_ID, APP_VERSION } from '../shared/app-meta.ts';
import { PromoterScanFlow } from './PromoterScanFlow.tsx';
import { PromoterReportsView, PromoterScanHistoryView } from './PromoterHistoryReports.tsx';

type PromoterTab = 'home' | 'attendance' | 'scan' | 'history' | 'reports';

function AchievementRing({ percentage }: { percentage: number }) {
  const clamped = Math.max(0, Math.min(100, percentage));
  const r = 42;
  const circ = 2 * Math.PI * r;
  const offset = circ - (clamped / 100) * circ;
  const strokeColor =
    percentage >= 100 ? '#4ADE80' : percentage >= 50 ? '#FDE047' : '#FCD34D';

  return (
    <div className="relative w-26 h-26 shrink-0 flex items-center justify-center">
      <svg viewBox="0 0 100 100" className="w-full h-full -rotate-90" aria-hidden="true">
        <circle
          cx="50"
          cy="50"
          r={r}
          fill="none"
          stroke="rgba(255,255,255,0.22)"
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
        <span className="text-xl font-display font-extrabold text-white font-mono-nums">
          {percentage}%
        </span>
        <span className="text-[10px] font-semibold text-white/85">الإنجاز</span>
      </div>
    </div>
  );
}

export function PromoterApp({ onReplayOnboarding }: { onReplayOnboarding: () => void }) {
  const { user, logout } = useAuth();
  const keyboardOpen = useKeyboardOpen();
  const [activeTab, setActiveTab] = useState<PromoterTab>('home');
  const [tabHistory, setTabHistory] = useState<PromoterTab[]>([]);
  useScrollToTop([activeTab]);

  useEffect(() => {
    setTabHistory((prev) => {
      if (activeTab === 'home') return [];
      const filtered = prev.filter((t) => t !== activeTab);
      return [...filtered, activeTab];
    });
  }, [activeTab]);

  useBackHandler(() => {
    if (activeTab !== 'home') {
      if (tabHistory.length > 1) {
        const prevTab = tabHistory[tabHistory.length - 2];
        setTabHistory((h) => h.slice(0, -1));
        setActiveTab(prevTab);
      } else {
        setTabHistory([]);
        setActiveTab('home');
      }
      return true;
    }
    return false;
  }, activeTab !== 'home');
  const [requestedScanMode, setRequestedScanMode] = useState<'MENU' | 'INITIAL' | 'RESCAN' | null>(null);
  const [evaluation, setEvaluation] = useState<AttendanceEvaluation | null>(null);
  const [todayRecord, setTodayRecord] = useState<Record<string, unknown> | null>(null);
  const [schedule, setSchedule] = useState<Record<string, unknown> | null>(null);
  const [taskModalOpen, setTaskModalOpen] = useState(false);
  const [taskSaving, setTaskSaving] = useState(false);
  const [taskError, setTaskError] = useState<string | null>(null);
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
  const [attMethod, setAttMethod] = useState<'SYSTEM_BIOMETRIC' | 'ATTENDANCE_PASSWORD'>(
    'SYSTEM_BIOMETRIC',
  );
  const [attPassword, setAttPassword] = useState('');
  const [attSysBioCode, setAttSysBioCode] = useState('');
  const [attSysBioTouched, setAttSysBioTouched] = useState(false);
  const [attSubmitting, setAttSubmitting] = useState(false);
  const [attError, setAttError] = useState<string | null>(null);
  const [attSuccess, setAttSuccess] = useState<string | null>(null);

  // Account-bound System Attendance Biometric (works across ANY phone if device breaks!)
  const [sysBioStatus, setSysBioStatus] = useState<{
    registered: boolean;
    label: string | null;
    registeredAt: string | null;
  }>({
    registered: Boolean(user?.systemBiometricRegistered),
    label: user?.systemBiometricLabel ?? null,
    registeredAt: user?.systemBiometricRegisteredAt ?? null,
  });
  const [sysBioFormOpen, setSysBioFormOpen] = useState(false);
  const [sysBioLabelInput, setSysBioLabelInput] = useState('بصمة الحضور بالنظام');
  const [sysBioCodeInput, setSysBioCodeInput] = useState('');
  const [sysBioConfirmInput, setSysBioConfirmInput] = useState('');
  const [sysBioScanVerified, setSysBioScanVerified] = useState(false);
  const [sysBioSaving, setSysBioSaving] = useState(false);
  const [sysBioMsg, setSysBioMsg] = useState<string | null>(null);
  const [sysBioErr, setSysBioErr] = useState<string | null>(null);

  // Profile / Notifications / Device Fingerprint Quick Unlock (2nd+ Login)
  const [showProfile, setShowProfile] = useState(false);
  const [showNotif, setShowNotif] = useState(false);
  const [deviceQuickUnlockEnabled, setDeviceQuickUnlockEnabled] = useState(() => {
    try {
      const raw = localStorage.getItem('ringo_device_bio_login');
      if (raw) {
        const parsed = JSON.parse(raw) as { enabled?: boolean; userId?: number };
        if (parsed.enabled && (!user?.id || parsed.userId === user.id)) return true;
      }
    } catch {
      // ignore
    }
    return localStorage.getItem(`ringo_bio_${user?.id}`) === 'true';
  });
  const [showBioPrompt, setShowBioPrompt] = useState(() => {
    if (!user?.id) return false;
    return !localStorage.getItem(`ringo_bio_prompted_${user.id}`);
  });
  const [bioPromptLoading, setBioPromptLoading] = useState(false);
  const [bioPromptError, setBioPromptError] = useState<string | null>(null);
  const [attBioPrompting, setAttBioPrompting] = useState(false);

  const isOffline = simulatedOffline || !browserOnline;

  const setDeviceBioPreference = useCallback(
    (enabled: boolean) => {
      setDeviceQuickUnlockEnabled(enabled);
      if (user?.id) {
        localStorage.setItem(`ringo_bio_${user.id}`, String(enabled));
        localStorage.setItem(`ringo_bio_prompted_${user.id}`, '1');
      }
      try {
        localStorage.setItem(
          'ringo_device_bio_login',
          JSON.stringify({
            enabled,
            userId: user?.id ?? null,
            identifier: user?.phone || user?.email || '',
            fullName: user?.fullName || '',
            updatedAt: new Date().toISOString(),
          }),
        );
      } catch {
        // ignore storage errors
      }
    },
    [user?.email, user?.fullName, user?.id, user?.phone],
  );

  const handleToggleDeviceQuickUnlock = async (enable: boolean, closePromptOnSuccess = false) => {
    setBioPromptError(null);
    if (!enable) {
      setDeviceBioPreference(false);
      return;
    }
    setBioPromptLoading(true);
    try {
      const auth = await authenticateWithPhoneBiometric({
        title: 'تفعيل الدخول السريع — RINGO',
        subtitle: 'أكّد هويتك ببصمة الهاتف أو النمط / رمز القفل لتفعيل الدخول السريع',
      });
      if (!auth.verified) {
        setBioPromptError(
          auth.error || 'لم يتم التحقق ببصمة الهاتف أو رمز القفل — تأكد من تفعيل قفل الشاشة في هاتفك',
        );
        return;
      }
      setDeviceBioPreference(true);
      if (closePromptOnSuccess) setShowBioPrompt(false);
    } finally {
      setBioPromptLoading(false);
    }
  };

  const handleNativeSystemBioEnrollScan = async () => {
    setSysBioErr(null);
    setAttBioPrompting(true);
    try {
      const auth = await authenticateWithPhoneBiometric({
        title: 'تسجيل بصمة الحضور في النظام',
        subtitle: 'استخدم بصمة الهاتف أو رمز القفل / النمط لتأكيد تسجيل بصمتك',
      });
      if (!auth.verified) {
        setSysBioErr(auth.error || 'لم يكتمل التحقق ببصمة الهاتف أو رمز القفل');
        return;
      }
      setSysBioScanVerified(true);
    } finally {
      setAttBioPrompting(false);
    }
  };

  const handleNativeAttendanceScan = async () => {
    setAttError(null);
    setAttBioPrompting(true);
    try {
      const auth = await authenticateWithPhoneBiometric({
        title: attModal === 'CHECK_OUT' ? 'تأكيد بصمة المغادرة — RINGO' : 'تأكيد بصمة الحضور — RINGO',
        subtitle: 'استخدم بصمة الهاتف أو رمز القفل / النمط لإثبات هويتك',
      });
      if (!auth.verified) {
        setAttError(auth.error || 'لم يكتمل التحقق ببصمة الهاتف أو النمط / رمز القفل');
        return;
      }
      setAttSysBioTouched(true);
    } finally {
      setAttBioPrompting(false);
    }
  };

  const loadData = useCallback(async () => {
    const mode = await ensureBackendMode();
    if (isOffline && mode === 'remote') return;
    try {
      const [todayRes, histRes, refRes, notifRes, bioRes] = await Promise.all([
        apiRequest<{
          record: Record<string, unknown> | null;
          evaluation: AttendanceEvaluation;
          schedule: Record<string, unknown>;
        }>('/api/attendance/me/today'),
        apiRequest<{ history: Array<Record<string, unknown>> }>('/api/attendance/me/history'),
        apiRequest<typeof refData>('/api/reference'),
        apiRequest<{ notifications: Array<Record<string, unknown>> }>('/api/notifications'),
        apiRequest<{ registered: boolean; label: string | null; registeredAt: string | null }>(
          '/api/attendance/system-biometric',
        ).catch(() => null),
      ]);
      setTodayRecord(todayRes.record);
      setEvaluation(todayRes.evaluation);
      setSchedule(todayRes.schedule);
      setAttendanceHistory(histRes.history);
      setRefData(refRes);
      setNotificationsList(notifRes.notifications);
      if (bioRes) {
        setSysBioStatus(bioRes);
        if (!bioRes.registered) {
          setAttMethod('ATTENDANCE_PASSWORD');
        }
      }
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

  const isCheckedInToday = Boolean(
    todayRecord?.checkInAt && todayRecord?.checkInStatus !== 'NOT_STARTED',
  );
  const dailyTaskMode = evaluation?.dailyTaskMode ?? null;
  const canChangeDailyTask = Boolean(evaluation?.canChangeDailyTaskMode);
  const needsDailyTaskSelection = Boolean(
    isCheckedInToday &&
      !todayRecord?.checkOutAt &&
      evaluation &&
      evaluation.windowState !== 'ABSENT' &&
      evaluation.windowState !== 'EXCUSED' &&
      evaluation.windowState !== 'CHECKOUT_CLOSED' &&
      !dailyTaskMode,
  );

  // Automatically open the Daily Task Selection window right after check-in (or on re-entry if not selected yet)
  useEffect(() => {
    if (needsDailyTaskSelection) {
      setTaskError(null);
      setTaskModalOpen(true);
    }
  }, [needsDailyTaskSelection]);

  const handleSelectDailyTask = async (mode: 'INITIAL' | 'RESCAN') => {
    setTaskSaving(true);
    setTaskError(null);
    try {
      const res = await apiRequest<{
        record: Record<string, unknown> | null;
        evaluation: AttendanceEvaluation;
        schedule?: Record<string, unknown>;
        message?: string;
      }>('/api/attendance/task-mode', {
        method: 'POST',
        body: { taskMode: mode },
      });
      setTodayRecord(res.record);
      setEvaluation(res.evaluation);
      if (res.schedule) setSchedule(res.schedule);
      setTaskModalOpen(false);
      setAttSuccess(
        res.message ||
          (mode === 'INITIAL'
            ? 'تم تحديد مهمتك اليومية: المسح الأولي'
            : 'تم تحديد مهمتك اليومية: إعادة المسح'),
      );
      await loadData();
    } catch (e) {
      setTaskError((e as Error).message);
    } finally {
      setTaskSaving(false);
    }
  };

  const openScanTask = useCallback(
    (task: 'MENU' | 'INITIAL' | 'RESCAN') => {
      if (!isCheckedInToday) {
        if (evaluation?.canCheckIn) {
          setAttError(null);
          setAttSysBioTouched(false);
          setAttModal('CHECK_IN');
        } else {
          setActiveTab('attendance');
        }
        return;
      }
      if (!dailyTaskMode) {
        setTaskError(null);
        setTaskModalOpen(true);
        return;
      }
      // Strictly block launching the opposite task on the same day
      if (task !== 'MENU' && task !== dailyTaskMode) {
        setAttSuccess(null);
        setActiveTab('scan');
        setRequestedScanMode('MENU');
        return;
      }
      setRequestedScanMode(task === 'MENU' ? dailyTaskMode : task);
      setActiveTab('scan');
    },
    [isCheckedInToday, evaluation?.canCheckIn, dailyTaskMode],
  );

  const handleSaveSystemBiometric = async (e: React.FormEvent) => {
    e.preventDefault();
    setSysBioErr(null);
    setSysBioMsg(null);
    if (!sysBioScanVerified) {
      setSysBioErr('يرجى النقر على مستشعر البصمة أدناه أولاً لإتمام التسجيل');
      return;
    }
    if (sysBioCodeInput.trim().length < 4) {
      setSysBioErr('الرمز السري لبصمة النظام يجب أن لا يقل عن 4 أحرف أو أرقام');
      return;
    }
    if (sysBioCodeInput.trim() !== sysBioConfirmInput.trim()) {
      setSysBioErr('الرمز السري وتأكيده غير متطابقين');
      return;
    }
    setSysBioSaving(true);
    try {
      const res = await apiRequest<{
        registered: boolean;
        label: string | null;
        registeredAt: string | null;
        message?: string;
      }>('/api/attendance/system-biometric', {
        method: 'POST',
        body: {
          biometricCode: sysBioCodeInput.trim(),
          label: sysBioLabelInput.trim() || 'بصمة الحضور بالنظام',
        },
      });
      setSysBioStatus({
        registered: res.registered,
        label: res.label,
        registeredAt: res.registeredAt,
      });
      setSysBioMsg(
        res.message ||
          'تم حفظ بصمة الحضور في النظام بنجاح — يمكنك التحضير بها الآن من أي هاتف.',
      );
      setSysBioCodeInput('');
      setSysBioConfirmInput('');
      setSysBioScanVerified(false);
      setSysBioFormOpen(false);
      setAttMethod('SYSTEM_BIOMETRIC');
    } catch (err) {
      setSysBioErr((err as Error).message);
    } finally {
      setSysBioSaving(false);
    }
  };

  const handleDeleteSystemBiometric = async () => {
    setSysBioSaving(true);
    setSysBioErr(null);
    setSysBioMsg(null);
    try {
      await apiRequest('/api/attendance/system-biometric', { method: 'DELETE' });
      setSysBioStatus({ registered: false, label: null, registeredAt: null });
      setSysBioMsg('تم إلغاء بصمة الحضور المسجلة في النظام');
      setAttMethod('ATTENDANCE_PASSWORD');
    } catch (err) {
      setSysBioErr((err as Error).message);
    } finally {
      setSysBioSaving(false);
    }
  };

  const submitAttendanceAction = async () => {
    if (!attModal) return;
    setAttSubmitting(true);
    setAttError(null);

    if (attMethod === 'ATTENDANCE_PASSWORD' && !attPassword.trim()) {
      setAttError('يرجى إدخال كلمة مرور الحضور المستقلة');
      setAttSubmitting(false);
      return;
    }
    if (attMethod === 'SYSTEM_BIOMETRIC') {
      if (!sysBioStatus.registered) {
        setAttError('لم تنشئ بصمة حضور في النظام بعد — افتح الإعدادات لإنشائها أولاً');
        setAttSubmitting(false);
        return;
      }
      if (!attSysBioTouched) {
        setAttError('يرجى لمس زر بصمة النظام لتأكيد التحقق أولاً');
        setAttSubmitting(false);
        return;
      }
      if (!attSysBioCode.trim()) {
        setAttError('يرجى إدخال الرمز السري المرتبط ببصمة الحضور في النظام');
        setAttSubmitting(false);
        return;
      }
    }

    if (attModal === 'CHECK_IN' && isOffline && (simulatedOffline || !isLocalBackendMode())) {
      const uuid = crypto.randomUUID ? crypto.randomUUID() : `ci-${Date.now()}`;
      const next = enqueueOutboxItem({
        id: uuid,
        idempotencyKey: uuid,
        type: 'CHECK_IN',
        createdAtDevice: new Date().toISOString(),
        payload: {
          method: attMethod,
          attendancePassword: attMethod === 'ATTENDANCE_PASSWORD' ? attPassword : undefined,
          systemBiometricCode: attMethod === 'SYSTEM_BIOMETRIC' ? attSysBioCode : undefined,
        },
        summaryLabel: 'محاولة تسجيل حضور (دون اتصال — بانتظار التحقق)',
      });
      setOutbox(next);
      setAttModal(null);
      setAttPassword('');
      setAttSysBioCode('');
      setAttSysBioTouched(false);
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
          systemBiometricCode: attMethod === 'SYSTEM_BIOMETRIC' ? attSysBioCode : undefined,
        },
      });
      setTodayRecord(res.record);
      setEvaluation(res.evaluation);
      setAttModal(null);
      setAttPassword('');
      setAttSysBioCode('');
      setAttSysBioTouched(false);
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
        return 'بصمة المغادرة مفتوحة الآن';
      case 'CHECKOUT_CLOSED':
        return 'أُغلقت بصمة المغادرة (انتهت المهلة)';
      case 'CHECKED_OUT':
        return evaluation.expectedResult === 'FULL_DAY'
          ? 'اكتمل الدوام (دوام كامل)'
          : 'اكتمل الدوام (نصف دوام - نصف راتب)';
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
    <div className="min-h-screen ringo-canvas flex flex-col text-[#111318] dark:text-[#F3F4F6] pb-24">
      {/* Compact Frosted Glass Top Header */}
      <header className="sticky top-0 z-30 ringo-glass border-b h-16 px-4 sm:px-6 flex items-center justify-between gap-3 no-print">
        <div className="max-w-5xl w-full mx-auto flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <RingoLogo size="sm" />
            <div className="hidden sm:block border-r border-[#E5E7EB] dark:border-[#2A2F3A] pr-3 min-w-0">
              <div className="text-xs font-bold text-[#111318] dark:text-[#F3F4F6] truncate">
                {user?.fullName}
              </div>
              <div className="text-[11px] text-[#525866] dark:text-[#9CA3AF] truncate">
                {todayFormatted}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <PWAInstallButton compact />
            <button
              type="button"
              onClick={handleSync}
              title={isOffline ? 'غير متصل بالإنترنت' : 'متصل ومتزامن'}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-[11px] font-semibold cursor-pointer transition-colors ${
                isOffline
                  ? 'bg-[#FFFBEB] dark:bg-[#D97706]/15 text-[#B45309] dark:text-[#F59E0B]'
                  : pendingSyncCount > 0
                    ? 'bg-[#FEF2F2] dark:bg-[#991B1B]/15 text-[#991B1B] dark:text-[#F87171]'
                    : 'text-[#15803D] dark:text-[#22C55E]'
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
              className="relative w-10 h-10 rounded-xl flex items-center justify-center text-[#525866] dark:text-[#9CA3AF] hover:bg-[#F3F4F6] dark:hover:bg-[#1E222B] cursor-pointer"
            >
              <Bell className="w-4 h-4" />
              {unreadNotifs > 0 && (
                <span className="absolute top-1.5 right-1.5 min-w-[16px] h-4 px-1 rounded-full bg-[#991B1B] text-white text-[10px] font-mono-nums font-bold flex items-center justify-center">
                  {unreadNotifs}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => setShowProfile(true)}
              aria-label="الملف الشخصي والإعدادات"
              className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#B91C1C] to-[#7F1D1D] ring-1 ring-[#F59E0B]/45 hover:brightness-110 text-white flex items-center justify-center font-bold text-xs cursor-pointer shadow-sm transition-all"
            >
              <User className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      {/* Main Responsive Content */}
      <main className="flex-1 w-full max-w-5xl mx-auto p-4 md:p-6 space-y-5">
        {attSuccess && (
          <div className="p-3.5 rounded-2xl bg-[#ECFDF5] dark:bg-[#15803D]/15 border border-[#BBF7D0] dark:border-[#15803D]/30 text-xs text-[#15803D] dark:text-[#4ADE80] flex items-center justify-between gap-2">
            <span className="flex items-center gap-2 font-semibold">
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
                <div className="p-4 rounded-2xl bg-[#FEF2F2] dark:bg-[#C81E1E]/15 border border-[#FECACA] dark:border-[#C81E1E]/35 text-[#C81E1E] dark:text-[#FCA5A5] flex items-start gap-3">
                  <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" />
                  <div className="text-xs leading-6 font-bold">
                    {evaluation.lateAbsenceLiteralMessage}
                  </div>
                </div>
              )}

              {/* Royal Deep Red & Gold Field Hero Card */}
              <div className="ringo-hero-sovereign rounded-3xl p-5 sm:p-7 text-white space-y-5 relative overflow-hidden">
                <svg
                  viewBox="0 0 320 320"
                  className="pointer-events-none absolute -top-20 -left-20 w-64 h-64 opacity-15"
                  fill="none"
                  aria-hidden="true"
                >
                  <circle cx="160" cy="160" r="140" stroke="#FDE68A" strokeWidth="1.2" strokeDasharray="5 6" />
                  <circle cx="160" cy="160" r="96" stroke="#FFFFFF" strokeWidth="1" />
                </svg>

                <div className="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-5">
                  <div className="space-y-2.5 flex-1">
                    <div className="text-xs font-bold text-[#FDE68A]">
                      مرحباً، {user?.fullName} · {todayFormatted}
                    </div>
                    <h2 className="text-xl sm:text-2xl font-display font-extrabold text-white leading-snug">
                      {statusHeadline}
                    </h2>
                    <p className="text-xs sm:text-[13px] text-white/90 leading-6">
                      {dailyTaskMode ? (
                        <>
                          مهمة اليوم:{' '}
                          <strong className="text-[#FDE68A]">
                            {dailyTaskMode === 'INITIAL' ? 'المسح الأولي' : 'إعادة المسح'}
                          </strong>{' '}
                          · الإنجاز:{' '}
                          <strong className="text-white font-mono-nums">
                            {evaluation ? `${evaluation.activeTaskCount} / ${evaluation.target} منفذ` : '—'}
                          </strong>
                        </>
                      ) : (
                        <>
                          عدد المنافذ المطلوبة لليوم:{' '}
                          <strong className="text-white font-mono-nums">
                            {evaluation ? `${evaluation.target} منفذ` : '—'}
                          </strong>{' '}
                          ·{' '}
                          <strong className="text-[#86EFAC]">
                            {isCheckedInToday ? 'يرجى تحديد مهمة اليوم' : 'اختر مهمتك بعد الحضور'}
                          </strong>
                        </>
                      )}
                    </p>

                    {evaluation && (
                      <div className="grid grid-cols-3 gap-2 pt-2 text-xs font-mono-nums max-w-md">
                        <div className="p-2.5 rounded-xl bg-white/12 border border-white/20 backdrop-blur-xs">
                          <div className="text-[10px] text-white/80 font-sans">بداية الدوام</div>
                          <div className="font-bold text-white mt-0.5">{evaluation.shiftStartTime}</div>
                        </div>
                        <div className="p-2.5 rounded-xl bg-white/12 border border-white/20 backdrop-blur-xs">
                          <div className="text-[10px] text-white/80 font-sans">آخر مهلة</div>
                          <div className="font-bold text-[#FDE68A] mt-0.5">{evaluation.lastAllowedTime}</div>
                        </div>
                        <div className="p-2.5 rounded-xl bg-white/12 border border-white/20 backdrop-blur-xs">
                          <div className="text-[10px] text-white/80 font-sans">بصمة المغادرة</div>
                          <div className="font-bold text-[#86EFAC] mt-0.5 text-[11px]">
                            {evaluation.checkOutAvailableTime} - {evaluation.checkOutCloseTime}
                          </div>
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="flex items-center justify-between sm:flex-col gap-3">
                    <AchievementRing percentage={evaluation?.percentage ?? 0} />
                    <div className="text-[11px] text-white/95 font-bold text-center">
                      {dailyTaskMode === 'INITIAL'
                        ? 'مهمة اليوم: المسح الأولي'
                        : dailyTaskMode === 'RESCAN'
                          ? 'مهمة اليوم: إعادة المسح'
                          : 'لم تُحدد المهمة بعد'}
                    </div>
                  </div>
                </div>

                <div className="relative z-10 h-px w-full bg-[#FDE68A]/25" />

                {/* Check-out biometric live status strip when checked in and not yet checked out */}
                {evaluation && Boolean(todayRecord?.checkInAt) && !todayRecord?.checkOutAt && !evaluation.canCheckOut && evaluation.checkOutBlockedReason && (
                  <div className="relative z-10 p-3 rounded-xl bg-black/25 border border-[#FDE68A]/35 flex items-start gap-2.5 text-xs text-[#FEF3C7] leading-5">
                    <Lock className="w-4 h-4 text-[#FDE68A] shrink-0 mt-0.5" />
                    <span>{evaluation.checkOutBlockedReason}</span>
                  </div>
                )}

                <div className="relative z-10 flex flex-wrap gap-2.5">
                  {evaluation?.canCheckIn && (
                    <button
                      type="button"
                      onClick={() => {
                        setAttError(null);
                        setAttSysBioTouched(false);
                        setAttModal('CHECK_IN');
                      }}
                      className="ringo-btn-gold flex-1 min-w-[160px] py-3.5 min-h-[48px] rounded-xl text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <Fingerprint className="w-4 h-4" />
                      <span>بصمة الحضور الآن</span>
                    </button>
                  )}
                  {needsDailyTaskSelection && (
                    <button
                      type="button"
                      onClick={() => {
                        setTaskError(null);
                        setTaskModalOpen(true);
                      }}
                      className="ringo-btn-gold flex-1 min-w-[190px] py-3.5 min-h-[48px] rounded-xl text-sm font-extrabold inline-flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <ClipboardPlus className="w-4 h-4" />
                      <span>تحديد المهمة اليومية الآن</span>
                    </button>
                  )}
                  {evaluation?.canCheckOut && (
                    <button
                      type="button"
                      onClick={() => {
                        setAttError(null);
                        setAttSysBioTouched(false);
                        setAttModal('CHECK_OUT');
                      }}
                      className="ringo-btn-emerald flex-1 min-w-[160px] py-3.5 min-h-[48px] rounded-xl text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <Fingerprint className="w-4 h-4" />
                      <span>بصمة المغادرة الآن (مفتوحة)</span>
                    </button>
                  )}
                  {dailyTaskMode === 'INITIAL' && (
                    <button
                      type="button"
                      onClick={() => openScanTask('INITIAL')}
                      className="ringo-btn-hero-light flex-1 min-w-[160px] py-3.5 min-h-[48px] rounded-xl text-sm font-extrabold inline-flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <ClipboardPlus className="w-4 h-4 text-[#991B1B]" />
                      <span>بدء المسح الأولي</span>
                    </button>
                  )}
                  {dailyTaskMode === 'RESCAN' && (
                    <button
                      type="button"
                      onClick={() => openScanTask('RESCAN')}
                      className="flex-1 min-w-[160px] py-3.5 min-h-[48px] rounded-xl text-sm font-extrabold bg-[#15803D] hover:bg-[#166534] text-white border border-[#86EFAC]/40 inline-flex items-center justify-center gap-2 cursor-pointer transition-colors"
                    >
                      <RefreshCcw className="w-4 h-4 text-[#FDE68A]" />
                      <span>بدء إعادة المسح</span>
                    </button>
                  )}
                  {dailyTaskMode && canChangeDailyTask && (
                    <button
                      type="button"
                      onClick={() => {
                        setTaskError(null);
                        setTaskModalOpen(true);
                      }}
                      className="px-4 py-3.5 min-h-[48px] rounded-xl text-xs font-bold bg-white/15 hover:bg-white/25 text-[#FDE68A] border border-[#FDE68A]/45 inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                    >
                      <RefreshCcw className="w-3.5 h-3.5" />
                      <span>تعديل المهمة</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Daily Mission Status Banner (Editable before first scan / Locked permanently after first scan) */}
              {isCheckedInToday && dailyTaskMode && (
                <div
                  className={`p-3.5 rounded-2xl border flex flex-wrap items-center justify-between gap-3 text-xs ${
                    canChangeDailyTask
                      ? 'bg-[#FFFBEB] dark:bg-[#D97706]/10 border-[#FDE68A] dark:border-[#D97706]/35 text-[#92400E] dark:text-[#FCD34D]'
                      : 'bg-[#FEF2F2] dark:bg-[#991B1B]/12 border-[#FECACA] dark:border-[#991B1B]/35 text-[#7F1D1D] dark:text-[#FCA5A5]'
                  }`}
                >
                  <div className="flex items-center gap-2 font-bold">
                    {canChangeDailyTask ? (
                      <RefreshCcw className="w-4 h-4 text-[#D97706] shrink-0" />
                    ) : (
                      <Lock className="w-4 h-4 text-[#991B1B] dark:text-[#F87171] shrink-0" />
                    )}
                    <span>
                      {canChangeDailyTask
                        ? `مهمتك اليومية: ${dailyTaskMode === 'INITIAL' ? 'المسح الأولي' : 'إعادة المسح'} — يمكنك تعديلها الآن فقط قبل مسح أي منفذ.`
                        : `مهمة اليوم مقفلة نهائياً (${dailyTaskMode === 'INITIAL' ? 'المسح الأولي' : 'إعادة المسح'}) — لا يمكن التعديل بعد إضافة منفذ.`}
                    </span>
                  </div>
                  {canChangeDailyTask && (
                    <button
                      type="button"
                      onClick={() => {
                        setTaskError(null);
                        setTaskModalOpen(true);
                      }}
                      className="px-3.5 py-1.5 rounded-xl bg-[#D97706] hover:bg-[#B45309] text-white font-bold cursor-pointer shrink-0"
                    >
                      تغيير المهمة
                    </button>
                  )}
                </div>
              )}

              {/* TWO Completely Separated Exclusive Daily Tasks (Initial Scan vs Rescan — Only ONE allowed per day) */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                {(() => {
                  const isLockedOut = dailyTaskMode === 'RESCAN';
                  const isActiveTask = dailyTaskMode === 'INITIAL';
                  return (
                    <div
                      className={`p-4 sm:p-5 rounded-2xl ringo-card space-y-3.5 border-r-4 border-r-[#991B1B] transition-opacity ${
                        isLockedOut ? 'opacity-55' : isActiveTask ? 'ring-2 ring-[#991B1B]/45' : ''
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div>
                          <p className="text-sm font-display font-extrabold text-[#991B1B] dark:text-[#F87171]">
                            مهمة المسح الأولي {isActiveTask ? '(مهمة اليوم)' : isLockedOut ? '(مغلقة اليوم)' : ''}
                          </p>
                          <p className="text-[11px] text-[#525866] dark:text-[#9CA3AF] mt-0.5">
                            {isLockedOut
                              ? 'لا يمكن الجمع بين المسح الأولي وإعادة المسح في نفس اليوم'
                              : 'إضافة ومسح منافذ جديدة بالكامل ضمن العدد المطلوب لليوم'}
                          </p>
                        </div>
                        <span className="text-lg font-display font-extrabold font-mono-nums text-[#991B1B] dark:text-[#F87171]">
                          {evaluation?.initialPercentage ?? 0}%
                        </span>
                      </div>
                      <div className="flex items-baseline justify-between font-mono-nums">
                        <span className="text-2xl font-display font-extrabold text-[#111318] dark:text-[#F3F4F6]">
                          {evaluation?.initialCount ?? 0}{' '}
                          <span className="text-sm font-semibold text-[#525866] dark:text-[#9CA3AF]">
                            / {evaluation?.target ?? user?.defaultTarget ?? 20} منفذ
                          </span>
                        </span>
                        <span className="text-xs font-semibold text-[#525866] dark:text-[#9CA3AF]">
                          متبقي: {evaluation?.initialRemaining ?? 0}
                        </span>
                      </div>
                      <div className="h-2 rounded-full bg-[#FEE2E2] dark:bg-[#991B1B]/25 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-[#991B1B] dark:bg-[#F87171] transition-all duration-300"
                          style={{ width: `${Math.min(100, evaluation?.initialPercentage ?? 0)}%` }}
                        />
                      </div>
                      <div className="flex items-center justify-between gap-2 pt-1">
                        <span className="text-[11px] font-semibold text-[#525866] dark:text-[#9CA3AF]">
                          {isLockedOut
                            ? 'مغلق — اخترت إعادة المسح لهذا اليوم'
                            : (evaluation?.initialPercentage ?? 0) >= (refData.settings.halfDayThreshold || 50)
                              ? '✓ تم بلوغ شرط 50% لفتح بصمة المغادرة'
                              : `شرط فتح المغادرة: ${Math.ceil(((evaluation?.target ?? user?.defaultTarget ?? 20) * (refData.settings.halfDayThreshold || 50)) / 100)} منفذ (50%)`}
                        </span>
                        <button
                          type="button"
                          disabled={isLockedOut}
                          onClick={() => openScanTask('INITIAL')}
                          className={`px-3.5 py-2 rounded-xl text-xs font-bold shrink-0 inline-flex items-center gap-1.5 ${
                            isLockedOut
                              ? 'bg-[#E5E7EB] dark:bg-[#2A2F3A] text-[#6B7280] cursor-not-allowed'
                              : 'ringo-btn-crimson cursor-pointer'
                          }`}
                        >
                          {isLockedOut ? (
                            <>
                              <Lock className="w-3.5 h-3.5" /> مغلق اليوم
                            </>
                          ) : (
                            'بدء المسح الأولي'
                          )}
                        </button>
                      </div>
                    </div>
                  );
                })()}

                {(() => {
                  const isLockedOut = dailyTaskMode === 'INITIAL';
                  const isActiveTask = dailyTaskMode === 'RESCAN';
                  return (
                    <div
                      className={`p-4 sm:p-5 rounded-2xl ringo-card space-y-3.5 border-r-4 border-r-[#15803D] transition-opacity ${
                        isLockedOut ? 'opacity-55' : isActiveTask ? 'ring-2 ring-[#15803D]/45' : ''
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div>
                          <p className="text-sm font-display font-extrabold text-[#15803D] dark:text-[#22C55E]">
                            مهمة إعادة المسح {isActiveTask ? '(مهمة اليوم)' : isLockedOut ? '(مغلقة اليوم)' : ''}
                          </p>
                          <p className="text-[11px] text-[#525866] dark:text-[#9CA3AF] mt-0.5">
                            {isLockedOut
                              ? 'لا يمكن الجمع بين المسح الأولي وإعادة المسح في نفس اليوم'
                              : 'إعادة مسح المنافذ السابقة بعد يومين إلى ثلاثة أيام ضمن العدد المطلوب لليوم'}
                          </p>
                        </div>
                        <span className="text-lg font-display font-extrabold font-mono-nums text-[#15803D] dark:text-[#22C55E]">
                          {evaluation?.rescanPercentage ?? 0}%
                        </span>
                      </div>
                      <div className="flex items-baseline justify-between font-mono-nums">
                        <span className="text-2xl font-display font-extrabold text-[#111318] dark:text-[#F3F4F6]">
                          {evaluation?.rescanCount ?? 0}{' '}
                          <span className="text-sm font-semibold text-[#525866] dark:text-[#9CA3AF]">
                            / {evaluation?.target ?? user?.defaultTarget ?? 20} منفذ
                          </span>
                        </span>
                        <span className="text-xs font-semibold text-[#525866] dark:text-[#9CA3AF]">
                          متبقي: {evaluation?.rescanRemaining ?? 0}
                        </span>
                      </div>
                      <div className="h-2 rounded-full bg-[#DCFCE7] dark:bg-[#15803D]/25 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-[#15803D] dark:bg-[#22C55E] transition-all duration-300"
                          style={{ width: `${Math.min(100, evaluation?.rescanPercentage ?? 0)}%` }}
                        />
                      </div>
                      <div className="flex items-center justify-between gap-2 pt-1">
                        <span className="text-[11px] font-semibold text-[#525866] dark:text-[#9CA3AF]">
                          {isLockedOut
                            ? 'مغلق — اخترت المسح الأولي لهذا اليوم'
                            : (evaluation?.rescanPercentage ?? 0) >= (refData.settings.halfDayThreshold || 50)
                              ? '✓ تم بلوغ شرط 50% لفتح بصمة المغادرة'
                              : `شرط فتح المغادرة: ${Math.ceil(((evaluation?.target ?? user?.defaultTarget ?? 20) * (refData.settings.halfDayThreshold || 50)) / 100)} منفذ (50%)`}
                        </span>
                        <button
                          type="button"
                          disabled={isLockedOut}
                          onClick={() => openScanTask('RESCAN')}
                          className={`px-3.5 py-2 rounded-xl text-xs font-bold shrink-0 inline-flex items-center gap-1.5 ${
                            isLockedOut
                              ? 'bg-[#E5E7EB] dark:bg-[#2A2F3A] text-[#6B7280] cursor-not-allowed'
                              : 'ringo-btn-emerald cursor-pointer'
                          }`}
                        >
                          {isLockedOut ? (
                            <>
                              <Lock className="w-3.5 h-3.5" /> مغلق اليوم
                            </>
                          ) : (
                            'بدء إعادة المسح'
                          )}
                        </button>
                      </div>
                    </div>
                  );
                })()}
              </div>

              {/* Quick Access Bento Strip */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <button
                  type="button"
                  disabled={dailyTaskMode === 'RESCAN'}
                  onClick={() => openScanTask('INITIAL')}
                  className={`p-4 min-h-[108px] rounded-2xl ringo-card text-right transition-all flex flex-col justify-between gap-3 ${
                    dailyTaskMode === 'RESCAN'
                      ? 'opacity-45 cursor-not-allowed'
                      : 'hover:border-[#991B1B]/50 hover:-translate-y-0.5 cursor-pointer'
                  }`}
                >
                  <div className="w-10 h-10 rounded-xl bg-[#FEF2F2] text-[#991B1B] border border-[#FECACA] dark:bg-[#991B1B]/20 dark:text-[#F87171] dark:border-[#991B1B]/35 flex items-center justify-center">
                    {dailyTaskMode === 'RESCAN' ? <Lock className="w-5 h-5" /> : <ClipboardPlus className="w-5 h-5" />}
                  </div>
                  <div>
                    <div className="text-sm font-display font-bold text-[#111318] dark:text-[#F3F4F6]">المسح الأولي</div>
                    <div className="text-[11px] text-[#525866] dark:text-[#9CA3AF] mt-0.5">
                      {dailyTaskMode === 'RESCAN' ? 'مغلق لبقية اليوم' : 'تسجيل منفذ جديد'}
                    </div>
                  </div>
                </button>
                <button
                  type="button"
                  disabled={dailyTaskMode === 'INITIAL'}
                  onClick={() => openScanTask('RESCAN')}
                  className={`p-4 min-h-[108px] rounded-2xl ringo-card text-right transition-all flex flex-col justify-between gap-3 ${
                    dailyTaskMode === 'INITIAL'
                      ? 'opacity-45 cursor-not-allowed'
                      : 'hover:border-[#15803D]/50 hover:-translate-y-0.5 cursor-pointer'
                  }`}
                >
                  <div className="w-10 h-10 rounded-xl bg-[#ECFDF5] text-[#15803D] border border-[#BBF7D0] dark:bg-[#15803D]/20 dark:text-[#22C55E] dark:border-[#15803D]/35 flex items-center justify-center">
                    {dailyTaskMode === 'INITIAL' ? <Lock className="w-5 h-5" /> : <RefreshCcw className="w-5 h-5" />}
                  </div>
                  <div>
                    <div className="text-sm font-display font-bold text-[#111318] dark:text-[#F3F4F6]">إعادة المسح</div>
                    <div className="text-[11px] text-[#525866] dark:text-[#9CA3AF] mt-0.5">
                      {dailyTaskMode === 'INITIAL' ? 'مغلق لبقية اليوم' : 'متابعة منفذ مسجل'}
                    </div>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('reports')}
                  className="p-4 min-h-[108px] rounded-2xl ringo-card hover:border-[#D97706]/50 text-right transition-all hover:-translate-y-0.5 cursor-pointer flex flex-col justify-between gap-3"
                >
                  <div className="w-10 h-10 rounded-xl bg-[#FFFBEB] text-[#D97706] border border-[#FDE68A] dark:bg-[#D97706]/20 dark:text-[#F59E0B] dark:border-[#D97706]/35 flex items-center justify-center">
                    <BarChart3 className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="text-sm font-display font-bold text-[#111318] dark:text-[#F3F4F6]">تقاريري</div>
                    <div className="text-[11px] text-[#525866] dark:text-[#9CA3AF] mt-0.5">تقارير منفصلة وشاملة</div>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('attendance')}
                  className="p-4 min-h-[108px] rounded-2xl ringo-card hover:border-[#D97706]/50 text-right transition-all hover:-translate-y-0.5 cursor-pointer flex flex-col justify-between gap-3"
                >
                  <div className="w-10 h-10 rounded-xl bg-[#FFFBEB] text-[#D97706] border border-[#FDE68A] dark:bg-[#D97706]/20 dark:text-[#F59E0B] dark:border-[#D97706]/35 flex items-center justify-center">
                    <Clock className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="text-sm font-display font-bold text-[#111318] dark:text-[#F3F4F6]">الحضور والمغادرة</div>
                    <div className="text-[11px] text-[#525866] dark:text-[#9CA3AF] mt-0.5">بصمة الدوام والمهل</div>
                  </div>
                </button>
              </div>

              {/* Offline Sync Outbox Card */}
              <div className="p-4 sm:p-5 rounded-2xl ringo-card space-y-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 font-display font-bold text-[#111318] dark:text-[#F3F4F6]">
                    {isOffline ? (
                      <CloudOff className="w-4 h-4 text-[#D97706]" />
                    ) : (
                      <RefreshCw
                        className={`w-4 h-4 text-[#15803D] dark:text-[#22C55E] ${syncing ? 'animate-spin' : ''}`}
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
                        className="text-[#525866] hover:underline cursor-pointer"
                      >
                        مسح المكتمل
                      </button>
                    )}
                  </div>
                </div>

                {outbox.length === 0 ? (
                  <p className="text-[#525866] dark:text-[#9CA3AF]">
                    {isOffline
                      ? 'أنت حالياً في وضع عدم الاتصال — أي عملية مسح ستُحفظ محلياً في قائمة الانتظار وتُرسل تلقائياً عند عودة الشبكة.'
                      : 'متصل ومتزامن بالكامل — لا توجد عمليات معلقة.'}
                  </p>
                ) : (
                  <div className="divide-y divide-[#F3F4F6] dark:divide-[#2A2F3A]">
                    {outbox.map((item) => (
                      <div key={item.id} className="py-2.5 flex items-center justify-between gap-2">
                        <div>
                          <div className="font-semibold text-[#111318] dark:text-[#E5E7EB]">
                            {item.summaryLabel}
                          </div>
                          {item.lastError && (
                            <div className="text-[11px] text-[#B45309] dark:text-[#F59E0B]">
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
                  <h3 className="text-sm font-display font-bold text-[#111318] dark:text-[#F3F4F6]">
                    إثبات الحضور اليومي (مستقل عن تسجيل الدخول)
                  </h3>
                  {evaluation && (
                    <div className="space-y-1.5 text-[#525866] dark:text-[#D1D5DB] font-mono-nums">
                      <div>تاريخ اليوم: <strong className="text-[#111318] dark:text-[#F3F4F6]">{evaluation.workDate}</strong></div>
                      <div>فتح نافذة الحضور: <strong className="text-[#111318] dark:text-[#F3F4F6]">{evaluation.checkInOpenTime}</strong></div>
                      <div>بداية الدوام: <strong className="text-[#111318] dark:text-[#F3F4F6]">{evaluation.shiftStartTime}</strong> (مهلة {evaluation.graceMinutes} دقيقة)</div>
                      <div>آخر وقت مسموح: <strong className="text-[#111318] dark:text-[#F3F4F6]">{evaluation.lastAllowedTime}</strong></div>
                      <div>توقيت الخادم الحالي: <strong className="text-[#111318] dark:text-[#F3F4F6]">{evaluation.nowTimeStr}</strong></div>
                    </div>
                  )}

                  {evaluation?.lateAbsenceLiteralMessage && (
                    <div className="p-3.5 rounded-xl bg-[#FEF2F2] dark:bg-[#C81E1E]/15 border border-[#FECACA] dark:border-[#C81E1E]/35 text-[#C81E1E] dark:text-[#FCA5A5] font-semibold">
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
                    <p className="p-3.5 rounded-xl bg-[#F9FAFB] dark:bg-[#14171F] border border-[#E5E7EB] dark:border-[#2A2F3A] text-[#525866] dark:text-[#9CA3AF]">
                      {evaluation?.checkInBlockedReason || 'تم تسجيل الحضور'}
                    </p>
                  )}
                </div>

                <div className="p-5 rounded-2xl ringo-card space-y-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-display font-bold text-[#111318] dark:text-[#F3F4F6]">
                      بصمة المغادرة واحتساب نتيجة الدوام
                    </h3>
                    {evaluation && (
                      <StatusText
                        tone={
                          evaluation.canCheckOut
                            ? 'success'
                            : evaluation.windowState === 'CHECKED_OUT'
                              ? 'success'
                              : evaluation.windowState === 'CHECKOUT_CLOSED'
                                ? 'danger'
                                : 'warning'
                        }
                        label={
                          evaluation.canCheckOut
                            ? 'مفتوحة الآن'
                            : evaluation.windowState === 'CHECKED_OUT'
                              ? 'تم تسجيل المغادرة'
                              : evaluation.windowState === 'CHECKOUT_CLOSED'
                                ? 'مغلقة (انتهت المهلة)'
                                : 'مغلقة'
                        }
                      />
                    )}
                  </div>
                  {evaluation && (
                    <div className="space-y-2 text-[#525866] dark:text-[#D1D5DB]">
                      <div className="grid grid-cols-2 gap-2 p-2.5 rounded-xl bg-[#F9FAFB] dark:bg-[#14171F] border border-[#E5E7EB] dark:border-[#2A2F3A] font-mono-nums">
                        <div>
                          <div className="text-[10px] font-sans text-[#9CA3AF]">فتح بصمة المغادرة</div>
                          <div className="font-bold text-[#15803D] dark:text-[#4ADE80] mt-0.5">
                            {evaluation.checkOutAvailableTime}
                          </div>
                        </div>
                        <div>
                          <div className="text-[10px] font-sans text-[#9CA3AF]">إغلاق بصمة المغادرة</div>
                          <div className="font-bold text-[#991B1B] dark:text-[#FCA5A5] mt-0.5">
                            {evaluation.checkOutCloseTime}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center justify-between p-2.5 rounded-xl border border-[#E5E7EB] dark:border-[#2A2F3A] bg-white dark:bg-[#171A21]">
                        <span className="font-semibold">شرط فتح البصمة (50% على الأقل):</span>
                        <span
                          className={`font-bold font-mono-nums ${
                            evaluation.percentage >= (refData.settings.halfDayThreshold || 50)
                              ? 'text-[#15803D] dark:text-[#22C55E]'
                              : 'text-[#991B1B] dark:text-[#F87171]'
                          }`}
                        >
                          {evaluation.percentage >= (refData.settings.halfDayThreshold || 50)
                            ? `مكتمل (${evaluation.percentage}%) ✓`
                            : `غير مكتمل (${evaluation.percentage}% / 50%)`}
                        </span>
                      </div>
                      <div>
                        إنجاز اليوم من المنافذ المطلوبة:{' '}
                        <strong className="font-mono-nums text-[#991B1B] dark:text-[#F59E0B]">
                          {evaluation.activeTaskCount} / {evaluation.target} منفذ ({evaluation.percentage}%)
                        </strong>
                      </div>
                      <div>
                        مهمة اليوم:{' '}
                        <strong className="text-[#111318] dark:text-[#F3F4F6]">
                          {dailyTaskMode === 'INITIAL'
                            ? 'المسح الأولي'
                            : dailyTaskMode === 'RESCAN'
                              ? 'إعادة المسح'
                              : 'لم تُحدد بعد'}
                        </strong>
                      </div>
                      {(todayRecord?.checkOutAt || evaluation.expectedResult !== 'ABSENT') && (
                        <div>
                          النتيجة:{' '}
                          <strong className="text-[#15803D] dark:text-[#22C55E]">
                            {ARABIC_LABELS.attendanceResult[evaluation.expectedResult]}
                          </strong>
                        </div>
                      )}
                    </div>
                  )}

                  {evaluation?.canCheckOut ? (
                    <button
                      type="button"
                      onClick={() => {
                        setAttError(null);
                        setAttSysBioTouched(false);
                        setAttModal('CHECK_OUT');
                      }}
                      className="ringo-btn-emerald w-full py-3.5 min-h-[48px] rounded-xl text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <Fingerprint className="w-5 h-5" />
                      <span>تأكيد بصمة المغادرة الآن</span>
                    </button>
                  ) : (
                    <div
                      className={`p-3.5 rounded-xl border flex items-start gap-2.5 leading-6 ${
                        evaluation?.windowState === 'CHECKOUT_CLOSED' ||
                        (evaluation && evaluation.percentage < (refData.settings.halfDayThreshold || 50))
                          ? 'bg-[#FEF2F2] dark:bg-[#991B1B]/15 border-[#FECACA] dark:border-[#991B1B]/35 text-[#991B1B] dark:text-[#FCA5A5] font-semibold'
                          : 'bg-[#FFFBEB] dark:bg-[#D97706]/12 border-[#FDE68A] dark:border-[#D97706]/30 text-[#92400E] dark:text-[#FDE68A]'
                      }`}
                    >
                      <Lock className="w-4 h-4 shrink-0 mt-1" />
                      <span>{evaluation?.checkOutBlockedReason || 'لم تتحقق شروط فتح بصمة المغادرة بعد'}</span>
                    </div>
                  )}
                </div>
              </div>

              {/* Personal Attendance History */}
              <div className="p-5 rounded-2xl ringo-card space-y-3">
                <h3 className="text-sm font-display font-bold text-[#111318] dark:text-[#F3F4F6]">
                  سجل الدوام الشخصي (للعرض فقط)
                </h3>
                {attendanceHistory.length === 0 ? (
                  <p className="py-6 text-center text-[#525866] dark:text-[#9CA3AF]">لا توجد سجلات حضور سابقة بعد</p>
                ) : (
                  <div className="divide-y divide-[#F3F4F6] dark:divide-[#2A2F3A]">
                    {attendanceHistory.map((h) => (
                      <div key={String(h.id)} className="py-3 flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <div className="font-mono-nums font-bold text-[#111318] dark:text-[#F3F4F6]">
                            {String(h.workDate)}
                          </div>
                          <div className="text-[11px] text-[#525866] dark:text-[#9CA3AF]">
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
                          <div className="text-[11px] font-mono-nums text-[#525866] dark:text-[#9CA3AF]">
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
              isCheckedIn={isCheckedInToday}
              requestedMode={requestedScanMode}
              onModeConsumed={() => setRequestedScanMode(null)}
              onOpenTaskSelector={() => {
                setTaskError(null);
                setTaskModalOpen(true);
              }}
              onOpenCheckIn={() => {
                if (evaluation?.canCheckIn) {
                  setAttError(null);
                  setAttSysBioTouched(false);
                  setAttModal('CHECK_IN');
                } else {
                  setActiveTab('attendance');
                }
              }}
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

      {/* Fixed Bottom Navigation Bar with Prominent Raised Center Scan Button — hidden automatically when virtual keyboard opens */}
      {!keyboardOpen && (
      <nav
        aria-label="التنقل السفلي لتطبيق المروج"
        className="fixed bottom-0 inset-x-0 z-30 ringo-glass border-t safe-bottom no-print"
      >
        <div className="max-w-5xl mx-auto grid grid-cols-5 items-end px-2 py-1.5">
          {(
            [
              ['home', 'الرئيسية', Home],
              ['attendance', 'الدوام', Clock],
              ['scan', 'مسح المنافذ', ScanLine],
              ['history', 'السجل', ClipboardList],
              ['reports', 'تقاريري', BarChart3],
            ] as const
          ).map(([id, label, Icon]) => {
            const active = activeTab === id;
            const isCenterScan = id === 'scan';

            if (isCenterScan) {
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setActiveTab(id)}
                  className="relative flex flex-col items-center justify-center -mt-6 pb-1 cursor-pointer group"
                >
                  <span
                    className={`w-14 h-14 rounded-2xl flex items-center justify-center transition-all duration-200 ${
                      active
                        ? 'bg-gradient-to-br from-[#B91C1C] via-[#991B1B] to-[#7F1D1D] text-white ring-4 ring-[#F59E0B]/70 shadow-[0_10px_24px_-4px_rgba(153,27,27,0.65)] scale-105'
                        : 'bg-gradient-to-br from-[#991B1B] to-[#7F1D1D] text-white ring-[3px] ring-[#F59E0B]/45 shadow-[0_8px_20px_-4px_rgba(153,27,27,0.5)] group-hover:scale-105 group-hover:ring-[#F59E0B]/75'
                    }`}
                  >
                    <Icon className="w-6 h-6 stroke-[2.3]" />
                  </span>
                  <span
                    className={`mt-1 text-[11px] font-extrabold truncate max-w-full px-0.5 ${
                      active
                        ? 'text-[#991B1B] dark:text-[#F59E0B]'
                        : 'text-[#7F1D1D] dark:text-[#FDE68A]'
                    }`}
                  >
                    {label}
                  </span>
                </button>
              );
            }

            return (
              <button
                key={id}
                type="button"
                onClick={() => setActiveTab(id)}
                className={`relative flex flex-col items-center justify-center gap-1 py-1.5 min-h-[54px] rounded-xl text-[11px] font-bold transition-all cursor-pointer ${
                  active
                    ? 'text-[#991B1B] dark:text-[#F59E0B] bg-[#991B1B]/[0.07] dark:bg-[#F59E0B]/[0.10]'
                    : 'text-[#525866] dark:text-[#9CA3AF] hover:text-[#111318] dark:hover:text-[#F3F4F6]'
                }`}
              >
                {active && (
                  <span className="absolute top-0 inset-x-4 h-[2.5px] rounded-full bg-gradient-to-l from-[#991B1B] via-[#D97706] to-[#991B1B]" />
                )}
                <Icon className={`w-5 h-5 ${active ? 'stroke-[2.3]' : ''}`} />
                <span className="truncate max-w-full px-0.5">{label}</span>
              </button>
            );
          })}
        </div>
      </nav>
      )}

      {/* Attendance Confirmation Modal (System Account-Bound Biometric OR Independent Attendance Password) */}
      <Modal
        open={attModal !== null}
        onClose={() => setAttModal(null)}
        title={attModal === 'CHECK_IN' ? 'تأكيد بصمة الحضور' : 'تأكيد بصمة المغادرة'}
        maxWidth="max-w-md"
      >
        <div className="space-y-4 text-xs">
          <p className="text-[#525866] dark:text-[#9CA3AF] leading-6">
            اختر وسيلة الإثبات المعتمدة: <strong className="text-[#111318] dark:text-[#F3F4F6]">بصمة الحضور المسجلة في النظام</strong> (منفردة عن بصمة الهاتف وتعمل على أي هاتف آخر) أو <strong className="text-[#111318] dark:text-[#F3F4F6]">كلمة مرور الحضور المستقلة</strong>.
          </p>

          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => {
                setAttMethod('SYSTEM_BIOMETRIC');
                setAttError(null);
              }}
              className={`p-3.5 rounded-2xl border flex flex-col items-center gap-1.5 font-bold cursor-pointer transition-colors ${
                attMethod === 'SYSTEM_BIOMETRIC'
                  ? 'border-[#991B1B] bg-[#FEF2F2] dark:bg-[#991B1B]/20 text-[#991B1B] dark:text-[#F59E0B]'
                  : 'border-[#E5E7EB] dark:border-[#2A2F3A] text-[#525866] dark:text-[#9CA3AF]'
              }`}
            >
              <Fingerprint className="w-6 h-6" />
              <span>بصمة الحضور بالنظام</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setAttMethod('ATTENDANCE_PASSWORD');
                setAttError(null);
              }}
              className={`p-3.5 rounded-2xl border flex flex-col items-center gap-1.5 font-bold cursor-pointer transition-colors ${
                attMethod === 'ATTENDANCE_PASSWORD'
                  ? 'border-[#991B1B] bg-[#FEF2F2] dark:bg-[#991B1B]/20 text-[#991B1B] dark:text-[#F59E0B]'
                  : 'border-[#E5E7EB] dark:border-[#2A2F3A] text-[#525866] dark:text-[#9CA3AF]'
              }`}
            >
              <KeyRound className="w-6 h-6" />
              <span>كلمة مرور الحضور</span>
            </button>
          </div>

          {attMethod === 'ATTENDANCE_PASSWORD' ? (
            <div>
              <label className="block font-semibold text-[#374151] dark:text-[#D1D5DB] mb-1.5">
                كلمة مرور الحضور المستقلة *
              </label>
              <input
                type="password"
                value={attPassword}
                onChange={(e) => setAttPassword(e.target.value)}
                placeholder="أدخل كلمة مرور الحضور (منفصلة عن كلمة مرور الحساب)"
                className="ringo-input w-full px-3.5 py-3 rounded-xl text-sm"
              />
            </div>
          ) : !sysBioStatus.registered ? (
            <div className="p-4 rounded-2xl bg-[#FFFBEB] dark:bg-[#D97706]/15 border border-[#FDE68A] dark:border-[#D97706]/35 text-center space-y-3">
              <Fingerprint className="w-10 h-10 text-[#D97706] mx-auto" />
              <div className="space-y-1">
                <p className="font-bold text-[#92400E] dark:text-[#FDE68A]">
                  لم تقم بإنشاء بصمة حضور مسجلة في النظام بعد
                </p>
                <p className="text-[11px] text-[#525866] dark:text-[#D1D5DB] leading-5">
                  أنشئ بصمة حضور خاصة بحسابك في النظام مرة واحدة لتتمكن من التحضير من أي هاتف حتى في حال تلف هاتفك الحالي.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setAttModal(null);
                  setShowProfile(true);
                  setSysBioFormOpen(true);
                }}
                className="ringo-btn-gold w-full py-2.5 rounded-xl font-bold text-xs cursor-pointer"
              >
                إنشاء بصمة الحضور في الإعدادات الآن
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              <button
                type="button"
                disabled={attBioPrompting}
                onClick={handleNativeAttendanceScan}
                className={`w-full p-4 rounded-2xl border-2 border-dashed text-center space-y-2 transition-all cursor-pointer disabled:opacity-60 ${
                  attSysBioTouched
                    ? 'border-[#15803D] bg-[#ECFDF5] dark:bg-[#15803D]/15 text-[#15803D] dark:text-[#4ADE80]'
                    : 'border-[#D97706]/50 bg-[#FFFBEB] dark:bg-[#14171F] hover:border-[#991B1B] text-[#111318] dark:text-[#F3F4F6]'
                }`}
              >
                <Fingerprint
                  className={`w-11 h-11 mx-auto ${
                    attSysBioTouched ? 'text-[#15803D] dark:text-[#22C55E]' : 'text-[#991B1B] dark:text-[#F59E0B]'
                  }`}
                />
                <p className="font-bold text-xs">
                  {attBioPrompting
                    ? 'جاري فتح نافذة بصمة الهاتف / رمز القفل...'
                    : attSysBioTouched
                      ? `تم التحقق ببصمة الهاتف بنجاح (${sysBioStatus.label || 'بصمة النظام'}) ✓ — أدخل الرمز السري للتأكيد`
                      : `انقر هنا لفتح بصمة الهاتف أو النمط (${sysBioStatus.label || 'بصمة النظام'})`}
                </p>
              </button>

              <div>
                <label className="block font-semibold text-[#374151] dark:text-[#D1D5DB] mb-1.5">
                  الرمز السري لبصمة النظام (يعمل على أي هاتف) *
                </label>
                <input
                  type="password"
                  value={attSysBioCode}
                  onChange={(e) => setAttSysBioCode(e.target.value)}
                  placeholder="أدخل الرمز السري المرتبط ببصمتك في النظام"
                  className="ringo-input w-full px-3.5 py-3 rounded-xl text-sm"
                />
              </div>
            </div>
          )}

          {attError && (
            <div className="p-3 rounded-xl bg-[#FEF2F2] dark:bg-[#991B1B]/15 border border-[#FECACA] dark:border-[#991B1B]/30 text-[#991B1B] dark:text-[#FCA5A5] font-semibold">
              {attError}
            </div>
          )}

          <button
            type="button"
            disabled={attSubmitting || (attMethod === 'SYSTEM_BIOMETRIC' && !sysBioStatus.registered)}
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

      {/* Optional Quick Phone Fingerprint Login Enrollment Prompt (Item #7) */}
      <Modal
        open={showBioPrompt}
        onClose={() => {
          if (user?.id) localStorage.setItem(`ringo_bio_prompted_${user.id}`, '1');
          setShowBioPrompt(false);
        }}
        title="تفعيل الدخول السريع ببصمة الهاتف"
        maxWidth="max-w-sm"
      >
        <div className="space-y-4 text-center text-xs">
          <div className="w-16 h-16 rounded-2xl bg-[#FFFBEB] dark:bg-[#D97706]/15 text-[#D97706] dark:text-[#F59E0B] flex items-center justify-center mx-auto border border-[#FDE68A]">
            <Smartphone className="w-9 h-9" />
          </div>
          <p className="text-sm font-display font-bold text-[#111318] dark:text-[#F3F4F6]">
            هل تريد تفعيل الدخول السريع ببصمة الهاتف من المرة القادمة؟
          </p>
          <p className="text-[#525866] dark:text-[#9CA3AF] leading-6">
            تُكتب بيانات الدخول لأول مرة فقط، ومن المرة الثانية تفتح نافذة <strong>بصمة الهاتف أو النمط / رمز القفل</strong> الحقيقية (مثل تطبيقات البنوك) لتسجيل الدخول فوراً.
          </p>
          {bioPromptError && (
            <div className="p-2.5 rounded-xl bg-[#FEF2F2] dark:bg-[#991B1B]/20 border border-[#FECACA] text-[#991B1B] dark:text-[#FCA5A5] font-semibold text-right leading-5">
              {bioPromptError}
            </div>
          )}
          <div className="flex gap-2.5">
            <button
              type="button"
              disabled={bioPromptLoading}
              onClick={() => {
                if (user?.id) localStorage.setItem(`ringo_bio_prompted_${user.id}`, '1');
                setBioPromptError(null);
                setShowBioPrompt(false);
              }}
              className="flex-1 py-2.5 min-h-[44px] rounded-xl border border-[#E5E7EB] dark:border-[#2A2F3A] text-[#374151] dark:text-[#E5E7EB] font-semibold cursor-pointer disabled:opacity-50"
            >
              لاحقاً
            </button>
            <button
              type="button"
              disabled={bioPromptLoading}
              onClick={() => handleToggleDeviceQuickUnlock(true, true)}
              className="ringo-btn-emerald flex-1 py-2.5 min-h-[44px] rounded-xl font-bold cursor-pointer disabled:opacity-50"
            >
              {bioPromptLoading ? 'جاري فتح البصمة...' : 'تفعيل الآن'}
            </button>
          </div>
        </div>
      </Modal>

      {/* Notifications Modal */}
      <Modal open={showNotif} onClose={() => setShowNotif(false)} title="الإشعارات والتنبيهات">
        <div className="divide-y divide-[#F3F4F6] dark:divide-[#2A2F3A] text-xs">
          {notificationsList.length === 0 ? (
            <p className="py-8 text-center text-[#525866] dark:text-[#9CA3AF]">لا توجد إشعارات حالياً</p>
          ) : (
            notificationsList.map((n) => (
              <div key={String(n.id)} className="py-3">
                <div className="font-bold text-[#111318] dark:text-[#F3F4F6]">{String(n.title)}</div>
                <div className="text-[#525866] dark:text-[#9CA3AF] mt-0.5">{String(n.body)}</div>
                <div className="text-[10px] font-mono-nums text-[#9CA3AF] mt-1">
                  {new Date(String(n.createdAt)).toLocaleString('ar-YE')}
                </div>
              </div>
            ))
          )}
        </div>
      </Modal>

      {/* Profile & Settings Modal (Includes System Attendance Biometric + Device Quick Unlock Toggle) */}
      <Modal
        open={showProfile}
        onClose={() => setShowProfile(false)}
        title="الملف الشخصي والإعدادات"
        maxWidth="max-w-lg"
      >
        <div className="space-y-4 text-xs">
          {/* Account Info Card */}
          <div className="p-4 rounded-2xl bg-[#F9FAFB] dark:bg-[#14171F] border border-[#E5E7EB] dark:border-[#2A2F3A] space-y-1.5">
            <div className="text-sm font-display font-bold text-[#111318] dark:text-[#F3F4F6]">
              {user?.fullName}
            </div>
            <div className="font-mono-nums text-[#525866] dark:text-[#9CA3AF]" dir="ltr">
              {user?.phone}
            </div>
            <div className="text-[#525866] dark:text-[#9CA3AF] leading-5">
              المنطقة: {user?.areaName || '—'} · عدد المنافذ المطلوبة يومياً:{' '}
              <strong className="font-mono-nums">{user?.defaultTarget ?? 20} منفذ</strong>
            </div>
            {schedule && <div className="text-[#525866] dark:text-[#9CA3AF]">جدول الدوام: {String(schedule.name)}</div>}
          </div>

          {/* 1) Account-Bound System Attendance Biometric (Item #2 — Portable Across Any Phone) */}
          <div className="p-4 rounded-2xl border border-[#FDE68A] dark:border-[#D97706]/35 bg-[#FFFBEB]/70 dark:bg-[#241A0E]/60 space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-[#991B1B] text-[#FDE68A] flex items-center justify-center shrink-0">
                  <ShieldCheck className="w-5 h-5" />
                </div>
                <div>
                  <h4 className="text-xs sm:text-sm font-display font-bold text-[#111318] dark:text-[#F3F4F6]">
                    بصمة الحضور المسجلة في النظام (مستقلة عن الهاتف)
                  </h4>
                  <p className="text-[11px] text-[#525866] dark:text-[#D1D5DB] leading-5 mt-0.5">
                    تُحفظ بحسابك في النظام نفسه؛ إذا تلف هاتفك يمكنك التحضير من أي هاتف آخر بموجب بصمتك المسجلة.
                  </p>
                </div>
              </div>
              <StatusText
                tone={sysBioStatus.registered ? 'success' : 'warning'}
                label={sysBioStatus.registered ? 'مفعلة بالنظام' : 'غير مسجلة'}
              />
            </div>

            {sysBioStatus.registered && !sysBioFormOpen && (
              <div className="p-3 rounded-xl bg-white dark:bg-[#171A21] border border-[#E5E7EB] dark:border-[#2A2F3A] flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="font-bold text-[#15803D] dark:text-[#22C55E]">
                    {sysBioStatus.label || 'بصمة الحضور بالنظام'}
                  </div>
                  {sysBioStatus.registeredAt && (
                    <div className="text-[10px] text-[#525866] dark:text-[#9CA3AF] font-mono-nums mt-0.5">
                      تاريخ التسجيل: {new Date(sysBioStatus.registeredAt).toLocaleDateString('ar-YE')}
                    </div>
                  )}
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setSysBioLabelInput(sysBioStatus.label || 'بصمة الحضور بالنظام');
                      setSysBioFormOpen(true);
                      setSysBioErr(null);
                      setSysBioMsg(null);
                    }}
                    className="px-3 py-1.5 rounded-lg border border-[#D97706]/40 text-[#B45309] dark:text-[#F59E0B] font-bold cursor-pointer"
                  >
                    تحديث البصمة
                  </button>
                  <button
                    type="button"
                    disabled={sysBioSaving}
                    onClick={handleDeleteSystemBiometric}
                    className="p-1.5 rounded-lg border border-[#FECACA] text-[#991B1B] hover:bg-[#FEF2F2] cursor-pointer"
                    title="إلغاء بصمة النظام"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            )}

            {!sysBioStatus.registered && !sysBioFormOpen && (
              <button
                type="button"
                onClick={() => {
                  setSysBioFormOpen(true);
                  setSysBioErr(null);
                  setSysBioMsg(null);
                }}
                className="ringo-btn-crimson w-full py-2.5 rounded-xl font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <Fingerprint className="w-4 h-4" />
                <span>إنشاء بصمة حضور جديدة في النظام</span>
              </button>
            )}

            {sysBioFormOpen && (
              <form onSubmit={handleSaveSystemBiometric} className="space-y-3 pt-2 border-t border-[#FDE68A]/60 dark:border-[#D97706]/25">
                <button
                  type="button"
                  disabled={attBioPrompting}
                  onClick={handleNativeSystemBioEnrollScan}
                  className={`w-full p-3.5 rounded-xl border-2 border-dashed flex items-center justify-center gap-2.5 font-bold cursor-pointer transition-all disabled:opacity-60 ${
                    sysBioScanVerified
                      ? 'border-[#15803D] bg-[#ECFDF5] dark:bg-[#15803D]/15 text-[#15803D] dark:text-[#4ADE80]'
                      : 'border-[#991B1B]/40 bg-white dark:bg-[#171A21] text-[#991B1B] dark:text-[#F59E0B]'
                  }`}
                >
                  <Fingerprint className="w-6 h-6" />
                  <span>
                    {attBioPrompting
                      ? 'جاري فتح نافذة بصمة الهاتف / رمز القفل...'
                      : sysBioScanVerified
                        ? 'تم التحقق ببصمة الهاتف والتقاط البصمة بنجاح ✓'
                        : 'اضغط هنا لفتح بصمة الهاتف أو النمط وتسجيلها في النظام'}
                  </span>
                </button>

                <div>
                  <label className="block font-semibold text-[#374151] dark:text-[#D1D5DB] mb-1">
                    اسم/وصف البصمة
                  </label>
                  <input
                    type="text"
                    value={sysBioLabelInput}
                    onChange={(e) => setSysBioLabelInput(e.target.value)}
                    placeholder="مثال: بصمة الإبهام اليمنى"
                    className="ringo-input w-full px-3 py-2.5 rounded-xl text-xs"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block font-semibold text-[#374151] dark:text-[#D1D5DB] mb-1">
                      الرمز السري للبصمة (4+ أرقام/أحرف) *
                    </label>
                    <input
                      type="password"
                      value={sysBioCodeInput}
                      onChange={(e) => setSysBioCodeInput(e.target.value)}
                      placeholder="••••"
                      className="ringo-input w-full px-3 py-2.5 rounded-xl text-xs"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-[#374151] dark:text-[#D1D5DB] mb-1">
                      تأكيد الرمز السري *
                    </label>
                    <input
                      type="password"
                      value={sysBioConfirmInput}
                      onChange={(e) => setSysBioConfirmInput(e.target.value)}
                      placeholder="••••"
                      className="ringo-input w-full px-3 py-2.5 rounded-xl text-xs"
                    />
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="submit"
                    disabled={sysBioSaving}
                    className="ringo-btn-emerald flex-1 py-2.5 rounded-xl font-bold cursor-pointer disabled:opacity-50"
                  >
                    {sysBioSaving ? 'جاري الحفظ...' : 'حفظ بصمة الحضور في النظام'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSysBioFormOpen(false);
                      setSysBioScanVerified(false);
                    }}
                    className="px-4 py-2.5 rounded-xl border border-[#E5E7EB] dark:border-[#2A2F3A] font-semibold cursor-pointer"
                  >
                    إلغاء
                  </button>
                </div>
              </form>
            )}

            {sysBioErr && (
              <div className="p-2.5 rounded-xl bg-[#FEF2F2] dark:bg-[#991B1B]/20 text-[#991B1B] dark:text-[#FCA5A5] font-semibold">
                {sysBioErr}
              </div>
            )}
            {sysBioMsg && (
              <div className="p-2.5 rounded-xl bg-[#ECFDF5] dark:bg-[#15803D]/20 text-[#15803D] dark:text-[#4ADE80] font-semibold">
                {sysBioMsg}
              </div>
            )}
          </div>

          {/* 2) Device OS Fingerprint Quick Unlock for Subsequent Logins (Item #7 — Optional Toggle) */}
          <div className="space-y-2">
            <label className="flex items-center justify-between gap-3 p-3.5 rounded-2xl border border-[#E5E7EB] dark:border-[#2A2F3A] bg-white dark:bg-[#171A21] cursor-pointer">
              <div className="space-y-0.5">
                <div className="font-bold text-[#111318] dark:text-[#F3F4F6] inline-flex items-center gap-1.5">
                  <Smartphone className="w-4 h-4 text-[#15803D] dark:text-[#22C55E]" />
                  <span>الدخول السريع ببصمة الهاتف أو النمط / الرمز</span>
                </div>
                <p className="text-[11px] text-[#525866] dark:text-[#9CA3AF] leading-5">
                  خيار اختياري: يفتح نافذة بصمة الأندرويد الحقيقية (أو النمط/الرمز إن لم توجد بصمة) لفتح التطبيق لاحقاً.
                </p>
              </div>
              <input
                type="checkbox"
                disabled={bioPromptLoading}
                className="w-5 h-5 accent-[#15803D] shrink-0 cursor-pointer"
                checked={deviceQuickUnlockEnabled}
                onChange={(e) => handleToggleDeviceQuickUnlock(e.target.checked, false)}
              />
            </label>
            {bioPromptError && (
              <div className="p-2.5 rounded-xl bg-[#FEF2F2] dark:bg-[#991B1B]/20 text-[#991B1B] dark:text-[#FCA5A5] font-semibold">
                {bioPromptError}
              </div>
            )}
          </div>

          <div className="flex items-center justify-between p-3 rounded-xl border border-[#E5E7EB] dark:border-[#2A2F3A]">
            <span className="font-semibold text-[#111318] dark:text-[#F3F4F6]">المظهر (الثيم)</span>
            <ThemeSwitcher />
          </div>

          <label className="flex items-center justify-between p-3.5 rounded-xl border border-[#E5E7EB] dark:border-[#2A2F3A] cursor-pointer">
            <span>وضع عدم الاتصال (Offline Test)</span>
            <input
              type="checkbox"
              className="w-4 h-4 accent-[#991B1B]"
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
            className="w-full py-3 rounded-xl border border-[#E5E7EB] dark:border-[#2A2F3A] font-semibold cursor-pointer hover:bg-[#F3F4F6] dark:hover:bg-[#1E222B]"
          >
            إعادة عرض الدليل التعريفي
          </button>

          <PWAInstallButton />

          <button
            type="button"
            onClick={logout}
            className="ringo-btn-crimson w-full py-3 rounded-xl font-bold flex items-center justify-center gap-2 cursor-pointer"
          >
            <LogOut className="w-4 h-4" /> تسجيل الخروج
          </button>

          <div className="pt-2 border-t border-[#E5E7EB] dark:border-[#2A2F3A] flex items-center justify-between text-[11px] text-[#525866] dark:text-[#9CA3AF]">
            <span>حزمة التطبيق: <strong className="font-mono-nums" dir="ltr">{APP_PACKAGE_ID}</strong></span>
            <span className="font-mono-nums font-bold text-[#991B1B] dark:text-[#F59E0B]">v{APP_VERSION}</span>
          </div>
        </div>
      </Modal>

      {/* Mandatory Daily Task Selection Modal (Appears automatically after Check-In; editable only before first scan) */}
      <Modal
        open={taskModalOpen}
        onClose={() => {
          if (!taskSaving) setTaskModalOpen(false);
        }}
        title={dailyTaskMode ? 'تعديل المهمة اليومية (قبل إضافة أي منفذ)' : 'تحديد المهمة اليومية لليوم'}
      >
        <div className="space-y-4">
          <div className="p-3.5 rounded-2xl bg-[#FFFBEB] dark:bg-[#D97706]/12 border border-[#FDE68A] dark:border-[#D97706]/35 text-xs text-[#92400E] dark:text-[#FCD34D] leading-6">
            <strong className="block text-[#78350F] dark:text-[#FDE68A] mb-1">
              اختر مهمتك اليومية لكامل اليوم:
            </strong>
            لا يمكن الجمع بين <strong>المسح الأولي</strong> و<strong>إعادة المسح</strong> في نفس اليوم. يمكنك تعديل اختيارك فقط <strong>قبل إضافة أو مسح أي منفذ</strong>، وبمجرد مسح أول منفذ تُقفل المهمة نهائياً طوال اليوم.
          </div>

          <div className="grid grid-cols-1 gap-3">
            <button
              type="button"
              disabled={taskSaving}
              onClick={() => handleSelectDailyTask('INITIAL')}
              className={`p-4 rounded-2xl text-right border-2 transition-all cursor-pointer flex items-center justify-between gap-3 ${
                dailyTaskMode === 'INITIAL'
                  ? 'border-[#991B1B] bg-[#FEF2F2] dark:bg-[#991B1B]/20'
                  : 'border-[#FECACA] dark:border-[#991B1B]/40 bg-white dark:bg-[#171A21] hover:border-[#991B1B]'
              }`}
            >
              <div className="flex items-start gap-3">
                <div className="w-11 h-11 rounded-xl bg-[#991B1B] text-white flex items-center justify-center shrink-0">
                  <ClipboardPlus className="w-5 h-5" />
                </div>
                <div className="space-y-1">
                  <div className="text-sm font-display font-extrabold text-[#991B1B] dark:text-[#F87171]">
                    المسح الأولي {dailyTaskMode === 'INITIAL' ? '(المحدد حالياً)' : ''}
                  </div>
                  <p className="text-[11px] text-[#525866] dark:text-[#9CA3AF] leading-5">
                    إضافة ومسح منافذ جديدة بالكامل طوال اليوم (تُقفل إعادة المسح لهذا اليوم).
                  </p>
                  <div className="text-[11px] font-bold text-[#7F1D1D] dark:text-[#FDE68A] font-mono-nums">
                    المطلوب لليوم: {evaluation?.target ?? user?.defaultTarget ?? 20} منفذ · شرط المغادرة (50%): {Math.ceil(((evaluation?.target ?? user?.defaultTarget ?? 20) * (refData.settings.halfDayThreshold || 50)) / 100)} منفذ
                  </div>
                </div>
              </div>
              <CheckCircle2
                className={`w-5 h-5 shrink-0 ${
                  dailyTaskMode === 'INITIAL' ? 'text-[#991B1B]' : 'text-[#D1D5DB]'
                }`}
              />
            </button>

            <button
              type="button"
              disabled={taskSaving}
              onClick={() => handleSelectDailyTask('RESCAN')}
              className={`p-4 rounded-2xl text-right border-2 transition-all cursor-pointer flex items-center justify-between gap-3 ${
                dailyTaskMode === 'RESCAN'
                  ? 'border-[#15803D] bg-[#ECFDF5] dark:bg-[#15803D]/20'
                  : 'border-[#BBF7D0] dark:border-[#15803D]/40 bg-white dark:bg-[#171A21] hover:border-[#15803D]'
              }`}
            >
              <div className="flex items-start gap-3">
                <div className="w-11 h-11 rounded-xl bg-[#15803D] text-white flex items-center justify-center shrink-0">
                  <RefreshCcw className="w-5 h-5" />
                </div>
                <div className="space-y-1">
                  <div className="text-sm font-display font-extrabold text-[#15803D] dark:text-[#22C55E]">
                    إعادة المسح {dailyTaskMode === 'RESCAN' ? '(المحدد حالياً)' : ''}
                  </div>
                  <p className="text-[11px] text-[#525866] dark:text-[#9CA3AF] leading-5">
                    إعادة مسح المنافذ السابقة طوال اليوم (يُقفل المسح الأولي لهذا اليوم).
                  </p>
                  <div className="text-[11px] font-bold text-[#14532D] dark:text-[#86EFAC] font-mono-nums">
                    المطلوب لليوم: {evaluation?.target ?? user?.defaultTarget ?? 20} منفذ · شرط المغادرة (50%): {Math.ceil(((evaluation?.target ?? user?.defaultTarget ?? 20) * (refData.settings.halfDayThreshold || 50)) / 100)} منفذ
                  </div>
                </div>
              </div>
              <CheckCircle2
                className={`w-5 h-5 shrink-0 ${
                  dailyTaskMode === 'RESCAN' ? 'text-[#15803D]' : 'text-[#D1D5DB]'
                }`}
              />
            </button>
          </div>

          {taskError && (
            <div className="p-3 rounded-xl bg-[#FEF2F2] dark:bg-[#991B1B]/20 border border-[#FECACA] text-xs font-bold text-[#991B1B] dark:text-[#FCA5A5]">
              {taskError}
            </div>
          )}

          {taskSaving && (
            <div className="flex items-center justify-center gap-2 text-xs font-bold text-[#991B1B] dark:text-[#F59E0B] py-1">
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>جاري اعتماد المهمة اليومية...</span>
            </div>
          )}
        </div>
      </Modal>
    </div>
  );
}
