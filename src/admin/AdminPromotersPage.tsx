import React, { useCallback, useEffect, useState } from 'react';
import {
  BarChart3,
  Briefcase,
  Calendar,
  CalendarClock,
  Clock,
  Edit3,
  FileSpreadsheet,
  KeyRound,
  Loader2,
  LogOut,
  Pencil,
  Plus,
  Search,
  ShieldAlert,
  Trash2,
  UserCheck,
  UserX,
  Wallet,
} from 'lucide-react';
import { apiRequest } from '../lib/api.ts';
import { exportPromotersToExcel } from '../lib/export-utils.ts';
import { ARABIC_LABELS } from '../shared/business-rules.ts';
import type { ReportSummary } from '../shared/types.ts';
import { Modal, ReportResultView, StatusText } from '../components/CommonUI.tsx';

export interface PromoterRow {
  id: number;
  fullName: string;
  phone: string;
  areaName: string;
  scheduleId: number | null;
  scheduleName: string;
  defaultTarget: number;
  status: string;
  accountStatus: string;
  todayStatus: string;
  todayResult: string;
  todayPercentage: number;
  todayAchievementCount: number;
  lastLoginAt: string | null;
  createdAt: string;
  adminNotes: string | null;
}

interface RefData {
  schedules: Array<{ id: number; name: string }>;
}

interface PromoterHrRecord {
  jobTitle: string;
  workEnvironment: string;
  contractType: string;
  joinDate: string;
  baseSalary: number;
  currency: string;
  shiftStartTime: string;
  checkInOpenTime: string;
  graceMinutes: number;
  firstOutletTargetTime: string;
  firstOutletGraceMinutes: number;
  firstOutletDeadlineTime: string;
  checkOutAvailableTime: string;
  checkOutCloseTime: string;
}

interface FinancialEntry {
  id: string;
  type: 'WITHDRAWAL' | 'BONUS' | 'DEDUCTION' | 'SALARY_PAYOUT';
  amount: number;
  date: string;
  note: string;
  createdAt: string;
}

interface LeaveEntry {
  id: string;
  leaveType: 'ANNUAL' | 'SICK' | 'EMERGENCY' | 'UNPAID' | 'MISSION';
  startDate: string;
  endDate: string;
  daysCount: number;
  status: 'APPROVED' | 'PENDING' | 'REJECTED';
  reason: string;
  createdAt: string;
}

interface PromoterExtendedData {
  hr: PromoterHrRecord;
  financials: FinancialEntry[];
  leaves: LeaveEntry[];
}

const HR_STORAGE_KEY = 'ringo_promoter_hr_payroll_leaves_v1';

const DEFAULT_HR_RECORD: PromoterHrRecord = {
  jobTitle: 'مروج ميداني ومسح منافذ',
  workEnvironment: 'ميداني — منافذ التجزئة والجملة والأسواق',
  contractType: 'دوام كامل',
  joinDate: new Date().toISOString().slice(0, 10),
  baseSalary: 120000,
  currency: 'ر.ي',
  shiftStartTime: '08:00',
  checkInOpenTime: '07:30',
  graceMinutes: 30,
  firstOutletTargetTime: '08:45',
  firstOutletGraceMinutes: 15,
  firstOutletDeadlineTime: '09:30',
  checkOutAvailableTime: '15:00',
  checkOutCloseTime: '16:00',
};

const FINANCIAL_TYPE_LABELS: Record<FinancialEntry['type'], { label: string; tone: 'danger' | 'success' | 'warning' | 'info' }> = {
  WITHDRAWAL: { label: 'سحب / سُلفة من الراتب', tone: 'warning' },
  BONUS: { label: 'مكافأة / حافز أداء', tone: 'success' },
  DEDUCTION: { label: 'خصم إداري / جزاء', tone: 'danger' },
  SALARY_PAYOUT: { label: 'صرف راتب مستحق', tone: 'info' },
};

const LEAVE_TYPE_LABELS: Record<LeaveEntry['leaveType'], string> = {
  ANNUAL: 'إجازة اعتيادية / سنوية',
  SICK: 'إجازة مرضية',
  EMERGENCY: 'إجازة طارئة بعذر',
  UNPAID: 'إجازة بدون راتب',
  MISSION: 'مهمة عمل ميدانية خاصة',
};

function getArabicDayName(ymd: string): string {
  if (!ymd) return '—';
  try {
    const d = new Date(`${ymd.slice(0, 10)}T12:00:00`);
    return d.toLocaleDateString('ar-YE', { weekday: 'long' });
  } catch {
    return '—';
  }
}

function calcDaysBetween(start: string, end: string): number {
  try {
    const s = new Date(`${start}T00:00:00`).getTime();
    const e = new Date(`${end}T00:00:00`).getTime();
    if (Number.isNaN(s) || Number.isNaN(e) || e < s) return 1;
    return Math.round((e - s) / (1000 * 60 * 60 * 24)) + 1;
  } catch {
    return 1;
  }
}

export function AdminPromotersPage({ refData }: { refData: RefData }) {
  const [list, setList] = useState<PromoterRow[]>([]);
  const [schedulesList, setSchedulesList] = useState<Array<Record<string, unknown>>>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [showCreate, setShowCreate] = useState(false);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [profile, setProfile] = useState<Record<string, unknown> | null>(null);
  const [profileTab, setProfileTab] = useState<string>('hr_profile');
  const [actionMsg, setActionMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Extended HR, Payroll, Withdrawals, Leaves, and Custom Timing per Promoter
  const [extendedMap, setExtendedMap] = useState<Record<string, PromoterExtendedData>>(() => {
    try {
      const raw = localStorage.getItem(HR_STORAGE_KEY);
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  });

  const saveExtendedForPromoter = useCallback(
    (promoterId: number, updater: (prev: PromoterExtendedData) => PromoterExtendedData) => {
      setExtendedMap((prevMap) => {
        const key = String(promoterId);
        const existing: PromoterExtendedData = prevMap[key] || {
          hr: { ...DEFAULT_HR_RECORD },
          financials: [],
          leaves: [],
        };
        const updated = updater(existing);
        const nextMap = { ...prevMap, [key]: updated };
        try {
          localStorage.setItem(HR_STORAGE_KEY, JSON.stringify(nextMap));
        } catch {
          // ignore
        }
        return nextMap;
      });
    },
    [],
  );

  const getPromoterExtended = useCallback(
    (promoterId: number): PromoterExtendedData => {
      return (
        extendedMap[String(promoterId)] || {
          hr: { ...DEFAULT_HR_RECORD },
          financials: [],
          leaves: [],
        }
      );
    },
    [extendedMap],
  );

  // Create form state (strictly decoupled from teams and supervisors)
  const [form, setForm] = useState({
    fullName: '',
    phone: '',
    password: '',
    attendancePassword: '',
    scheduleId: '',
    areaName: 'صنعاء — حدة والستين',
    defaultTarget: 20,
    baseSalary: 120000,
    jobTitle: 'مروج ميداني ومسح منافذ',
    workEnvironment: 'ميداني — منافذ التجزئة والجملة والأسواق',
    shiftStartTime: '08:00',
    graceMinutes: 30,
    firstOutletTargetTime: '08:45',
    firstOutletGraceMinutes: 15,
    firstOutletDeadlineTime: '09:30',
    checkOutAvailableTime: '15:00',
    checkOutCloseTime: '16:00',
    status: 'ACTIVE',
    adminNotes: '',
  });
  const [submitting, setSubmitting] = useState(false);

  // Edit HR & Profile state inside modal
  const [editProfileForm, setEditProfileForm] = useState({
    fullName: '',
    phone: '',
    areaName: '',
    scheduleId: '',
    defaultTarget: 20,
    adminNotes: '',
    jobTitle: DEFAULT_HR_RECORD.jobTitle,
    workEnvironment: DEFAULT_HR_RECORD.workEnvironment,
    contractType: DEFAULT_HR_RECORD.contractType,
    joinDate: DEFAULT_HR_RECORD.joinDate,
    baseSalary: DEFAULT_HR_RECORD.baseSalary,
    currency: DEFAULT_HR_RECORD.currency,
    checkInOpenTime: DEFAULT_HR_RECORD.checkInOpenTime,
    shiftStartTime: DEFAULT_HR_RECORD.shiftStartTime,
    graceMinutes: DEFAULT_HR_RECORD.graceMinutes,
    firstOutletTargetTime: DEFAULT_HR_RECORD.firstOutletTargetTime,
    firstOutletGraceMinutes: DEFAULT_HR_RECORD.firstOutletGraceMinutes,
    firstOutletDeadlineTime: DEFAULT_HR_RECORD.firstOutletDeadlineTime,
    checkOutAvailableTime: DEFAULT_HR_RECORD.checkOutAvailableTime,
    checkOutCloseTime: DEFAULT_HR_RECORD.checkOutCloseTime,
  });
  const [savingProfile, setSavingProfile] = useState(false);

  // Financial entry form state
  const [finForm, setFinForm] = useState<{
    type: FinancialEntry['type'];
    amount: string;
    date: string;
    note: string;
  }>({
    type: 'WITHDRAWAL',
    amount: '',
    date: new Date().toISOString().slice(0, 10),
    note: '',
  });

  // Leave entry form state
  const [leaveForm, setLeaveForm] = useState<{
    leaveType: LeaveEntry['leaveType'];
    startDate: string;
    endDate: string;
    status: LeaveEntry['status'];
    reason: string;
  }>({
    leaveType: 'ANNUAL',
    startDate: new Date().toISOString().slice(0, 10),
    endDate: new Date().toISOString().slice(0, 10),
    status: 'APPROVED',
    reason: '',
  });

  // Promoter individual report state
  const [repType, setRepType] = useState<'COMPREHENSIVE' | 'INITIAL' | 'RESCAN'>('COMPREHENSIVE');
  const [repFrom, setRepFrom] = useState(new Date().toISOString().slice(0, 10));
  const [repTo, setRepTo] = useState(new Date().toISOString().slice(0, 10));
  const [repData, setRepData] = useState<ReportSummary | null>(null);
  const [repLoading, setRepLoading] = useState(false);

  // Schedule inline edit/delete inside promoter timing tab
  const [editingScheduleModal, setEditingScheduleModal] = useState<Record<string, unknown> | null>(null);

  // Reset password modal inside profile
  const [resetModal, setResetModal] = useState<'account' | 'attendance' | null>(null);
  const [newSecret, setNewSecret] = useState('');

  const loadPromoters = useCallback(async () => {
    setLoading(true);
    try {
      const [res, schedRes] = await Promise.all([
        apiRequest<{ promoters: PromoterRow[] }>('/api/promoters'),
        apiRequest<{ schedules: Array<Record<string, unknown>> }>('/api/schedules').catch(() => ({
          schedules: [],
        })),
      ]);
      setList(res.promoters);
      setSchedulesList(schedRes.schedules || []);
    } catch (e) {
      setErrorMsg((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadPromoters();
  }, [loadPromoters]);

  const loadProfile = async (id: number, initialTab = 'hr_profile') => {
    setSelectedId(id);
    setProfileTab(initialTab);
    setProfile(null);
    setRepData(null);
    try {
      const res = await apiRequest<Record<string, unknown>>(`/api/promoters/${id}`);
      setProfile(res);
      const pd = res.promoter as PromoterRow | undefined;
      const ext = getPromoterExtended(id);
      if (pd) {
        setEditProfileForm({
          fullName: pd.fullName || '',
          phone: pd.phone || '',
          areaName: pd.areaName || '',
          scheduleId: pd.scheduleId ? String(pd.scheduleId) : String(refData.schedules[0]?.id || ''),
          defaultTarget: Number(pd.defaultTarget ?? 20),
          adminNotes: pd.adminNotes || '',
          jobTitle: ext.hr.jobTitle,
          workEnvironment: ext.hr.workEnvironment,
          contractType: ext.hr.contractType,
          joinDate: ext.hr.joinDate || (pd.createdAt ? pd.createdAt.slice(0, 10) : new Date().toISOString().slice(0, 10)),
          baseSalary: ext.hr.baseSalary,
          currency: ext.hr.currency,
          checkInOpenTime: ext.hr.checkInOpenTime,
          shiftStartTime: ext.hr.shiftStartTime,
          graceMinutes: ext.hr.graceMinutes,
          firstOutletTargetTime: ext.hr.firstOutletTargetTime,
          firstOutletGraceMinutes: ext.hr.firstOutletGraceMinutes,
          firstOutletDeadlineTime: ext.hr.firstOutletDeadlineTime,
          checkOutAvailableTime: ext.hr.checkOutAvailableTime,
          checkOutCloseTime: ext.hr.checkOutCloseTime,
        });
      }
    } catch (e) {
      setErrorMsg((e as Error).message);
    }
  };

  const generatePromoterReport = useCallback(
    async (promoterId: number) => {
      setRepLoading(true);
      try {
        const res = await apiRequest<{ report: ReportSummary }>('/api/reports/preview', {
          method: 'POST',
          body: {
            reportType: repType,
            dateFrom: repFrom,
            dateTo: repTo,
            promoterId,
          },
        });
        setRepData(res.report);
      } catch (e) {
        setErrorMsg((e as Error).message);
      } finally {
        setRepLoading(false);
      }
    },
    [repType, repFrom, repTo],
  );

  useEffect(() => {
    if (selectedId && profileTab === 'reports') {
      generatePromoterReport(selectedId);
    }
  }, [selectedId, profileTab, generatePromoterReport]);

  const handleSaveFullPromoterProfile = async (promoterId: number) => {
    setSavingProfile(true);
    setErrorMsg(null);
    try {
      const unified = Math.max(1, Number(editProfileForm.defaultTarget) || 1);
      await apiRequest(`/api/promoters/${promoterId}`, {
        method: 'PATCH',
        body: {
          fullName: editProfileForm.fullName.trim(),
          phone: editProfileForm.phone.trim(),
          areaName: editProfileForm.areaName.trim(),
          teamId: null,
          supervisorId: null,
          scheduleId: editProfileForm.scheduleId ? Number(editProfileForm.scheduleId) : null,
          defaultTarget: unified,
          adminNotes: editProfileForm.adminNotes.trim(),
          reason: 'تحديث السجل الوظيفي وبيئة العمل وإعدادات الدوام والراتب للمروج',
        },
      });

      saveExtendedForPromoter(promoterId, (prev) => ({
        ...prev,
        hr: {
          jobTitle: editProfileForm.jobTitle.trim() || DEFAULT_HR_RECORD.jobTitle,
          workEnvironment: editProfileForm.workEnvironment.trim() || DEFAULT_HR_RECORD.workEnvironment,
          contractType: editProfileForm.contractType,
          joinDate: editProfileForm.joinDate,
          baseSalary: Math.max(0, Number(editProfileForm.baseSalary) || 0),
          currency: editProfileForm.currency || 'ر.ي',
          checkInOpenTime: editProfileForm.checkInOpenTime,
          shiftStartTime: editProfileForm.shiftStartTime,
          graceMinutes: Math.max(0, Number(editProfileForm.graceMinutes) || 0),
          firstOutletTargetTime: editProfileForm.firstOutletTargetTime,
          firstOutletGraceMinutes: Math.max(0, Number(editProfileForm.firstOutletGraceMinutes) || 0),
          firstOutletDeadlineTime: editProfileForm.firstOutletDeadlineTime,
          checkOutAvailableTime: editProfileForm.checkOutAvailableTime,
          checkOutCloseTime: editProfileForm.checkOutCloseTime,
        },
      }));

      setActionMsg('تم حفظ السجل الوظيفي وبيئة العمل وأوقات الدوام وأول منفذ والراتب للمروج بنجاح');
      await Promise.all([loadPromoters(), loadProfile(promoterId, profileTab)]);
    } catch (e) {
      setErrorMsg((e as Error).message);
    } finally {
      setSavingProfile(false);
    }
  };

  const handleAddFinancialEntry = (promoterId: number) => {
    const amt = Number(finForm.amount);
    if (!Number.isFinite(amt) || amt <= 0) {
      setErrorMsg('يرجى إدخال مبلغ صحيح أكبر من صفر');
      return;
    }
    const entry: FinancialEntry = {
      id: `fin_${Date.now()}`,
      type: finForm.type,
      amount: amt,
      date: finForm.date || new Date().toISOString().slice(0, 10),
      note: finForm.note.trim() || FINANCIAL_TYPE_LABELS[finForm.type].label,
      createdAt: new Date().toISOString(),
    };
    saveExtendedForPromoter(promoterId, (prev) => ({
      ...prev,
      financials: [entry, ...prev.financials],
    }));
    setFinForm({
      type: 'WITHDRAWAL',
      amount: '',
      date: new Date().toISOString().slice(0, 10),
      note: '',
    });
    setActionMsg(`تم تسجيل عملية «${FINANCIAL_TYPE_LABELS[entry.type].label}» بمبلغ ${amt.toLocaleString()} بنجاح`);
  };

  const handleDeleteFinancialEntry = (promoterId: number, entryId: string) => {
    saveExtendedForPromoter(promoterId, (prev) => ({
      ...prev,
      financials: prev.financials.filter((f) => f.id !== entryId),
    }));
    setActionMsg('تم حذف القيد المالي من سجل المروج');
  };

  const handleAddLeaveEntry = (promoterId: number) => {
    if (!leaveForm.startDate || !leaveForm.endDate) {
      setErrorMsg('يرجى تحديد تاريخ بداية ونهاية الإجازة');
      return;
    }
    const daysCount = calcDaysBetween(leaveForm.startDate, leaveForm.endDate);
    const entry: LeaveEntry = {
      id: `lv_${Date.now()}`,
      leaveType: leaveForm.leaveType,
      startDate: leaveForm.startDate,
      endDate: leaveForm.endDate,
      daysCount,
      status: leaveForm.status,
      reason: leaveForm.reason.trim() || LEAVE_TYPE_LABELS[leaveForm.leaveType],
      createdAt: new Date().toISOString(),
    };
    saveExtendedForPromoter(promoterId, (prev) => ({
      ...prev,
      leaves: [entry, ...prev.leaves],
    }));
    setLeaveForm({
      leaveType: 'ANNUAL',
      startDate: new Date().toISOString().slice(0, 10),
      endDate: new Date().toISOString().slice(0, 10),
      status: 'APPROVED',
      reason: '',
    });
    setActionMsg(`تم تسجيل إجازة للمروج (${daysCount} يوم) بنجاح`);
  };

  const handleDeleteLeaveEntry = (promoterId: number, leaveId: string) => {
    saveExtendedForPromoter(promoterId, (prev) => ({
      ...prev,
      leaves: prev.leaves.filter((l) => l.id !== leaveId),
    }));
    setActionMsg('تم حذف سجل الإجازة');
  };

  const handleCreate = async (keepOpen: boolean) => {
    setSubmitting(true);
    setErrorMsg(null);
    try {
      const unifiedTarget = Math.max(1, Number(form.defaultTarget) || 20);
      const res = await apiRequest<{ promoter?: { id?: number } }>('/api/promoters', {
        method: 'POST',
        body: {
          fullName: form.fullName,
          phone: form.phone,
          password: form.password,
          attendancePassword: form.attendancePassword,
          teamId: null,
          supervisorId: null,
          scheduleId: form.scheduleId ? Number(form.scheduleId) : refData.schedules[0]?.id ?? null,
          areaName: form.areaName,
          defaultTarget: unifiedTarget,
          status: form.status,
          adminNotes: form.adminNotes,
        },
      });

      const createdId = res?.promoter?.id;
      if (createdId) {
        saveExtendedForPromoter(createdId, (prev) => ({
          ...prev,
          hr: {
            ...prev.hr,
            jobTitle: form.jobTitle,
            workEnvironment: form.workEnvironment,
            baseSalary: Number(form.baseSalary) || 120000,
            shiftStartTime: form.shiftStartTime,
            graceMinutes: Number(form.graceMinutes) || 30,
            firstOutletTargetTime: form.firstOutletTargetTime,
            firstOutletGraceMinutes: Number(form.firstOutletGraceMinutes) || 15,
            firstOutletDeadlineTime: form.firstOutletDeadlineTime,
            checkOutAvailableTime: form.checkOutAvailableTime,
            checkOutCloseTime: form.checkOutCloseTime,
          },
        }));
      }

      setActionMsg(`تم إنشاء حساب المروج «${form.fullName}» وسجله الوظيفي بنجاح`);
      setForm({
        fullName: '',
        phone: '',
        password: '',
        attendancePassword: '',
        scheduleId: '',
        areaName: 'صنعاء — حدة والستين',
        defaultTarget: 20,
        baseSalary: 120000,
        jobTitle: 'مروج ميداني ومسح منافذ',
        workEnvironment: 'ميداني — منافذ التجزئة والجملة والأسواق',
        shiftStartTime: '08:00',
        graceMinutes: 30,
        firstOutletTargetTime: '08:45',
        firstOutletGraceMinutes: 15,
        firstOutletDeadlineTime: '09:30',
        checkOutAvailableTime: '15:00',
        checkOutCloseTime: '16:00',
        status: 'ACTIVE',
        adminNotes: '',
      });
      if (!keepOpen) setShowCreate(false);
      await loadPromoters();
    } catch (e) {
      setErrorMsg((e as Error).message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleSaveScheduleEditInline = async () => {
    if (!editingScheduleModal) return;
    try {
      await apiRequest(`/api/schedules/${editingScheduleModal.id}`, {
        method: 'PATCH',
        body: editingScheduleModal,
      });
      setActionMsg('تم تحرير جدول الدوام بنجاح');
      setEditingScheduleModal(null);
      await loadPromoters();
      if (selectedId) await loadProfile(selectedId, profileTab);
    } catch (e) {
      setErrorMsg((e as Error).message);
    }
  };

  const handleDeleteScheduleInline = async (schedId: number, schedName: string) => {
    try {
      await apiRequest(`/api/schedules/${schedId}`, { method: 'DELETE' });
      setActionMsg(`تم حذف جدول الدوام «${schedName}» بنجاح`);
      await loadPromoters();
      if (selectedId) await loadProfile(selectedId, profileTab);
    } catch (e) {
      setErrorMsg((e as Error).message);
    }
  };

  const handleToggleStatus = async (p: PromoterRow) => {
    const next = p.accountStatus === 'ACTIVE' ? 'DISABLED' : 'ACTIVE';
    try {
      await apiRequest(`/api/promoters/${p.id}/status`, {
        method: 'PATCH',
        body: { status: next, reason: next === 'DISABLED' ? 'تعطيل من لوحة الإدارة' : 'إعادة تفعيل' },
      });
      setActionMsg(next === 'DISABLED' ? 'تم تعطيل الحساب وإنهاء جلساته' : 'تم تفعيل الحساب');
      await loadPromoters();
      if (selectedId === p.id) await loadProfile(p.id, profileTab);
    } catch (e) {
      setErrorMsg((e as Error).message);
    }
  };

  const handleResetSecret = async () => {
    if (!selectedId || !resetModal) return;
    try {
      const endpoint =
        resetModal === 'account'
          ? `/api/promoters/${selectedId}/reset-password`
          : `/api/promoters/${selectedId}/reset-attendance-password`;
      await apiRequest(endpoint, { method: 'POST', body: { newPassword: newSecret } });
      setActionMsg(
        resetModal === 'account'
          ? 'تمت إعادة تعيين كلمة مرور الحساب بنجاح'
          : 'تمت إعادة تعيين كلمة مرور الحضور المستقلة بنجاح',
      );
      setResetModal(null);
      setNewSecret('');
      await loadProfile(selectedId, profileTab);
    } catch (e) {
      setErrorMsg((e as Error).message);
    }
  };

  const handleRevokeSessions = async (id: number) => {
    try {
      await apiRequest(`/api/promoters/${id}/revoke-sessions`, { method: 'POST', body: {} });
      setActionMsg('تم إلغاء جميع جلسات الأجهزة النشطة للمروج');
      await loadProfile(id, profileTab);
    } catch (e) {
      setErrorMsg((e as Error).message);
    }
  };

  const exportListExcel = async () => {
    try {
      await exportPromotersToExcel(filtered);
      setActionMsg('تم تصدير قائمة المروجين بملف Excel منسّق');
    } catch (e) {
      setErrorMsg((e as Error).message);
    }
  };

  const filtered = list.filter((p) => {
    if (statusFilter && p.accountStatus !== statusFilter) return false;
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      return (
        p.fullName.toLowerCase().includes(q) ||
        p.phone.toLowerCase().includes(q) ||
        p.areaName.toLowerCase().includes(q)
      );
    }
    return true;
  });

  const pDetail = profile?.promoter as PromoterRow | undefined;
  const activeExt = selectedId ? getPromoterExtended(selectedId) : null;

  const computeFinancialTotals = (ext: PromoterExtendedData) => {
    const base = Number(ext.hr.baseSalary) || 0;
    const withdrawals = ext.financials
      .filter((f) => f.type === 'WITHDRAWAL')
      .reduce((acc, f) => acc + f.amount, 0);
    const bonuses = ext.financials
      .filter((f) => f.type === 'BONUS')
      .reduce((acc, f) => acc + f.amount, 0);
    const deductions = ext.financials
      .filter((f) => f.type === 'DEDUCTION')
      .reduce((acc, f) => acc + f.amount, 0);
    const payouts = ext.financials
      .filter((f) => f.type === 'SALARY_PAYOUT')
      .reduce((acc, f) => acc + f.amount, 0);
    const netRemaining = Math.max(0, base + bonuses - withdrawals - deductions - payouts);
    return { base, withdrawals, bonuses, deductions, payouts, netRemaining };
  };

  return (
    <div className="space-y-4">
      {actionMsg && (
        <div className="p-3.5 rounded-2xl bg-[#15803D]/10 dark:bg-[#15803D]/20 border border-[#15803D]/30 text-xs text-[#15803D] dark:text-[#4ADE80] flex items-center justify-between gap-2">
          <span>{actionMsg}</span>
          <button type="button" onClick={() => setActionMsg(null)} className="underline cursor-pointer shrink-0">
            إغلاق
          </button>
        </div>
      )}
      {errorMsg && (
        <div className="p-3.5 rounded-2xl bg-[#C81E1E]/10 dark:bg-[#C81E1E]/20 border border-[#C81E1E]/30 text-xs text-[#A51717] dark:text-[#FCA5A5] flex items-center justify-between gap-2">
          <span>{errorMsg}</span>
          <button type="button" onClick={() => setErrorMsg(null)} className="underline cursor-pointer shrink-0">
            إغلاق
          </button>
        </div>
      )}

      {/* Executive Summary Banner */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
        <div className="p-4 rounded-2xl ringo-card">
          <div className="text-[#525866] dark:text-[#9CA3AF]">إجمالي المروجين المسجلين</div>
          <div className="text-2xl font-extrabold font-mono-nums text-[#111318] dark:text-white mt-1">
            {list.length}
          </div>
        </div>
        <div className="p-4 rounded-2xl ringo-card">
          <div className="text-[#525866] dark:text-[#9CA3AF]">المروجون النشطون</div>
          <div className="text-2xl font-extrabold font-mono-nums text-[#15803D] dark:text-[#4ADE80] mt-1">
            {list.filter((p) => p.accountStatus === 'ACTIVE').length}
          </div>
        </div>
        <div className="p-4 rounded-2xl ringo-card">
          <div className="text-[#525866] dark:text-[#9CA3AF]">حاضرون في الدوام اليوم</div>
          <div className="text-2xl font-extrabold font-mono-nums text-[#D97706] dark:text-[#F59E0B] mt-1">
            {list.filter((p) => p.todayStatus === 'ON_TIME' || p.todayStatus === 'LATE_IN_GRACE').length}
          </div>
        </div>
        <div className="p-4 rounded-2xl ringo-card">
          <div className="text-[#525866] dark:text-[#9CA3AF]">إجمالي إنجاز المنافذ اليوم</div>
          <div className="text-2xl font-extrabold font-mono-nums text-[#C81E1E] dark:text-[#F87171] mt-1">
            {list.reduce((acc, p) => acc + (p.todayAchievementCount || 0), 0)} منفذ
          </div>
        </div>
      </div>

      {/* Toolbar (No Team/Supervisor filter — Promoters are completely independent) */}
      <div className="p-3.5 sm:p-4 rounded-2xl ringo-card flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="grid grid-cols-1 sm:flex sm:flex-wrap items-center gap-2 flex-1">
          <div className="sm:flex-1 sm:max-w-sm relative">
            <Search className="w-4 h-4 text-[#9CA3AF] absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              placeholder="بحث باسم المروج أو رقم الهاتف أو نطاق العمل..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="ringo-input w-full pr-10 pl-3 py-2.5 min-h-[42px] text-xs rounded-xl"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="ringo-input px-3.5 py-2.5 min-h-[42px] text-xs rounded-xl"
          >
            <option value="">كل حالات الحساب</option>
            <option value="ACTIVE">نشط</option>
            <option value="DISABLED">معطل</option>
          </select>
        </div>

        <div className="grid grid-cols-2 sm:flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={exportListExcel}
            className="ringo-btn-emerald inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 min-h-[42px] rounded-xl text-xs font-bold cursor-pointer whitespace-nowrap"
          >
            <FileSpreadsheet className="w-4 h-4" />
            تصدير Excel
          </button>
          <button
            type="button"
            onClick={() => setShowCreate(true)}
            className="ringo-btn-crimson inline-flex items-center justify-center gap-1.5 px-4 py-2.5 min-h-[42px] rounded-xl text-xs font-bold cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            إضافة مروج جديد
          </button>
        </div>
      </div>

      {/* Loading State */}
      {loading ? (
        <div className="py-16 flex justify-center rounded-2xl ringo-card">
          <Loader2 className="w-6 h-6 animate-spin text-[#D97706]" />
        </div>
      ) : (
        <>
          {/* Mobile Cards View (< md) */}
          <div className="md:hidden space-y-3">
            {filtered.length === 0 ? (
              <div className="p-8 rounded-2xl ringo-card text-center text-xs text-[#525866]">
                لا يوجد مروجون مطابقون — اضغط على «إضافة مروج جديد» للبدء.
              </div>
            ) : (
              filtered.map((p) => {
                const ext = getPromoterExtended(p.id);
                const fin = computeFinancialTotals(ext);
                return (
                  <div key={p.id} className="p-4 rounded-2xl ringo-card space-y-3 text-xs">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-display font-bold text-sm text-[#111318] dark:text-[#F3F4F6] truncate">
                          {p.fullName}
                        </div>
                        <div className="text-[11px] font-mono-nums text-[#525866] mt-0.5" dir="ltr">
                          {p.phone}
                        </div>
                      </div>
                      <StatusText
                        tone={p.accountStatus === 'ACTIVE' ? 'success' : 'danger'}
                        label={p.accountStatus === 'ACTIVE' ? 'نشط' : 'معطل'}
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-2 p-2.5 rounded-xl bg-[#F9FAFB] dark:bg-[#14171F] border border-[#E5E7EB] dark:border-[#2A2F3A] text-[11px]">
                      <div>
                        <span className="text-[#9CA3AF] block">بيئة ونطاق العمل</span>
                        <span className="font-semibold text-[#111318] dark:text-[#E5E7EB]">{p.areaName}</span>
                      </div>
                      <div>
                        <span className="text-[#9CA3AF] block">الراتب / السحوبات</span>
                        <span className="font-mono-nums font-bold text-[#991B1B] dark:text-[#F59E0B]">
                          {fin.base.toLocaleString()} {ext.hr.currency} (سحب: {fin.withdrawals.toLocaleString()})
                        </span>
                      </div>
                      <div>
                        <span className="text-[#9CA3AF] block">الدوام وأول منفذ</span>
                        <span className="font-mono-nums">
                          {ext.hr.shiftStartTime} (أول منفذ: {ext.hr.firstOutletTargetTime})
                        </span>
                      </div>
                      <div>
                        <span className="text-[#9CA3AF] block">الهدف اليومي الموحد</span>
                        <span className="font-mono-nums font-bold">{p.defaultTarget} منفذ</span>
                      </div>
                    </div>

                    <div className="flex items-center justify-between pt-2 border-t border-[#F3F4F6] dark:border-[#2A2F3A]">
                      <div className="space-y-0.5">
                        <StatusText
                          tone={
                            p.todayStatus === 'ON_TIME'
                              ? 'success'
                              : p.todayStatus === 'LATE_IN_GRACE'
                                ? 'warning'
                                : p.todayStatus === 'ABSENT_AUTO'
                                  ? 'danger'
                                  : 'neutral'
                          }
                          label={ARABIC_LABELS.checkInStatus[p.todayStatus] || p.todayStatus}
                        />
                        <div className="text-[11px] font-mono-nums text-[#525866]">
                          إنجاز اليوم: <strong className="text-[#111318] dark:text-white">{p.todayAchievementCount || 0} / {p.defaultTarget}</strong> ({p.todayPercentage}%)
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => loadProfile(p.id)}
                        className="px-4 py-2 min-h-[40px] rounded-xl ringo-btn-crimson font-bold cursor-pointer"
                      >
                        ملف المروج الشامل
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* Desktop Table View (md+) */}
          <div className="hidden md:block overflow-x-auto rounded-2xl ringo-card">
            <table className="w-full text-right text-xs">
              <thead className="bg-[#F9FAFB] dark:bg-[#14171F] text-[#525866] dark:text-[#D1D5DB] border-b border-[#E5E7EB] dark:border-[#2A2F3A]">
                <tr>
                  <th className="py-3.5 px-4 font-bold">المروج</th>
                  <th className="py-3.5 px-4 font-bold">السجل الوظيفي وبيئة العمل</th>
                  <th className="py-3.5 px-4 font-bold">الدوام ومهلة أول منفذ</th>
                  <th className="py-3.5 px-4 font-bold">الراتب والسحوبات</th>
                  <th className="py-3.5 px-4 font-bold">حالة الدوام اليوم</th>
                  <th className="py-3.5 px-4 font-bold">إنجاز اليوم</th>
                  <th className="py-3.5 px-4 font-bold">إجراءات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F3F4F6] dark:divide-[#2A2F3A]">
                {filtered.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-12 text-center text-[#525866] dark:text-[#9CA3AF]">
                      لا يوجد مروجون مطابقون — اضغط على «إضافة مروج جديد» لإنشاء حساب مروج ميداني.
                    </td>
                  </tr>
                ) : (
                  filtered.map((p) => {
                    const ext = getPromoterExtended(p.id);
                    const fin = computeFinancialTotals(ext);
                    const activeLeaves = ext.leaves.filter((l) => l.status === 'APPROVED').length;
                    return (
                      <tr key={p.id} className="hover:bg-[#F9FAFB] dark:hover:bg-[#1E222B]/60 transition-colors">
                        <td className="py-3 px-4">
                          <div className="font-bold text-[#111318] dark:text-[#F3F4F6]">{p.fullName}</div>
                          <div className="text-[11px] font-mono-nums text-[#525866] dark:text-[#9CA3AF]" dir="ltr">
                            {p.phone}
                          </div>
                          <div className="mt-1">
                            <StatusText
                              tone={p.accountStatus === 'ACTIVE' ? 'success' : 'danger'}
                              label={p.accountStatus === 'ACTIVE' ? 'حساب نشط' : 'حساب معطل'}
                            />
                          </div>
                        </td>
                        <td className="py-3 px-4">
                          <div className="font-bold text-[#111318] dark:text-[#E5E7EB]">{ext.hr.jobTitle}</div>
                          <div className="text-[11px] text-[#525866] dark:text-[#9CA3AF] mt-0.5">
                            {p.areaName} · {ext.hr.workEnvironment}
                          </div>
                        </td>
                        <td className="py-3 px-4 font-mono-nums text-[11px]">
                          <div className="font-bold text-[#111318] dark:text-[#F3F4F6]">
                            الدوام: {ext.hr.shiftStartTime} ← {ext.hr.checkOutAvailableTime} (مهلة {ext.hr.graceMinutes}د)
                          </div>
                          <div className="text-[#B45309] dark:text-[#F59E0B] mt-0.5">
                            أول منفذ: {ext.hr.firstOutletTargetTime} · مهلة {ext.hr.firstOutletGraceMinutes}د · ينتهي {ext.hr.firstOutletDeadlineTime}
                          </div>
                        </td>
                        <td className="py-3 px-4 font-mono-nums text-[11px]">
                          <div className="font-bold text-[#111318] dark:text-[#F3F4F6]">
                            الراتب: {fin.base.toLocaleString()} {ext.hr.currency}
                          </div>
                          <div className="text-[#C81E1E] dark:text-[#F87171]">
                            السحوبات: {fin.withdrawals.toLocaleString()} · الصافي: {fin.netRemaining.toLocaleString()}
                          </div>
                          {activeLeaves > 0 && (
                            <div className="text-[10px] text-[#15803D] dark:text-[#4ADE80] font-sans">
                              سجلات الإجازات: {activeLeaves}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-4">
                          <StatusText
                            tone={
                              p.todayStatus === 'ON_TIME'
                                ? 'success'
                                : p.todayStatus === 'LATE_IN_GRACE'
                                  ? 'warning'
                                  : p.todayStatus === 'ABSENT_AUTO'
                                    ? 'danger'
                                    : 'neutral'
                            }
                            label={ARABIC_LABELS.checkInStatus[p.todayStatus] || p.todayStatus}
                          />
                        </td>
                        <td className="py-3 px-4 font-mono-nums">
                          <div className="font-bold text-[#111318] dark:text-[#F3F4F6]">
                            {p.todayAchievementCount || 0} / {p.defaultTarget} منفذ ({p.todayPercentage}%)
                          </div>
                          <div className="text-[11px] text-[#525866] dark:text-[#9CA3AF]">
                            المطلوب يومياً: {p.defaultTarget} منفذ
                          </div>
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => loadProfile(p.id)}
                            className="px-3.5 py-2 rounded-xl ringo-btn-crimson text-xs font-bold cursor-pointer"
                          >
                            فتح الملف الشامل
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </>
      )}

      {/* Create Promoter Modal (Completely free of Team or Supervisor fields) */}
      <Modal
        open={showCreate}
        onClose={() => setShowCreate(false)}
        title="إضافة مروج ميداني جديد وتحديد سجله الوظيفي ودوامه وراتبه"
        maxWidth="max-w-2xl"
      >
        <div className="space-y-4 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-bold text-[#374151] dark:text-[#D1D5DB] mb-1">
                اسم المروج الكامل *
              </label>
              <input
                type="text"
                value={form.fullName}
                onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                placeholder="مثال: أحمد محمد الشمري"
                className="w-full px-3.5 py-2.5 rounded-xl ringo-input"
              />
            </div>
            <div>
              <label className="block font-bold text-[#374151] dark:text-[#D1D5DB] mb-1">
                رقم الهاتف الفريد *
              </label>
              <input
                type="tel"
                dir="ltr"
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                placeholder="777123456"
                className="w-full px-3.5 py-2.5 rounded-xl ringo-input text-left font-mono-nums"
              />
            </div>
            <div>
              <label className="block font-bold text-[#374151] dark:text-[#D1D5DB] mb-1">
                كلمة مرور الحساب الأولية *
              </label>
              <input
                type="password"
                value={form.password}
                onChange={(e) => setForm({ ...form, password: e.target.value })}
                placeholder="6 أحرف فأكثر"
                className="w-full px-3.5 py-2.5 rounded-xl ringo-input"
              />
            </div>
            <div>
              <label className="block font-bold text-[#374151] dark:text-[#D1D5DB] mb-1">
                كلمة مرور الحضور المستقلة *
              </label>
              <input
                type="password"
                value={form.attendancePassword}
                onChange={(e) => setForm({ ...form, attendancePassword: e.target.value })}
                placeholder="منفصلة عن كلمة مرور الحساب (4+ أحرف)"
                className="w-full px-3.5 py-2.5 rounded-xl ringo-input"
              />
            </div>

            <div>
              <label className="block font-bold text-[#374151] dark:text-[#D1D5DB] mb-1">
                المسمى الوظيفي للمروج
              </label>
              <input
                type="text"
                value={form.jobTitle}
                onChange={(e) => setForm({ ...form, jobTitle: e.target.value })}
                className="w-full px-3.5 py-2.5 rounded-xl ringo-input"
              />
            </div>
            <div>
              <label className="block font-bold text-[#374151] dark:text-[#D1D5DB] mb-1">
                بيئة العمل الميدانية
              </label>
              <input
                type="text"
                value={form.workEnvironment}
                onChange={(e) => setForm({ ...form, workEnvironment: e.target.value })}
                className="w-full px-3.5 py-2.5 rounded-xl ringo-input"
              />
            </div>

            <div>
              <label className="block font-bold text-[#374151] dark:text-[#D1D5DB] mb-1">
                نطاق العمل / المنطقة *
              </label>
              <input
                type="text"
                value={form.areaName}
                onChange={(e) => setForm({ ...form, areaName: e.target.value })}
                className="w-full px-3.5 py-2.5 rounded-xl ringo-input"
              />
            </div>
            <div>
              <label className="block font-bold text-[#374151] dark:text-[#D1D5DB] mb-1">
                الراتب الأساسي الشهري (ر.ي)
              </label>
              <input
                type="number"
                min={0}
                value={form.baseSalary}
                onChange={(e) => setForm({ ...form, baseSalary: Number(e.target.value) })}
                className="w-full px-3.5 py-2.5 rounded-xl ringo-input font-mono-nums"
              />
            </div>

            <div>
              <label className="block font-bold text-[#374151] dark:text-[#D1D5DB] mb-1">
                جدول الدوام المرتبط
              </label>
              <select
                value={form.scheduleId}
                onChange={(e) => setForm({ ...form, scheduleId: e.target.value })}
                className="w-full px-3.5 py-2.5 rounded-xl ringo-input"
              >
                {refData.schedules.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-bold text-[#991B1B] dark:text-[#FCA5A5] mb-1">
                عدد المنافذ المطلوبة يومياً *
              </label>
              <input
                type="number"
                min={1}
                max={200}
                value={form.defaultTarget}
                onChange={(e) => setForm({ ...form, defaultTarget: Number(e.target.value) })}
                className="w-full px-3.5 py-2.5 rounded-xl ringo-input font-mono-nums"
              />
            </div>

            {/* Timing & First Outlet Controls */}
            <div className="sm:col-span-2 p-3.5 rounded-2xl bg-[#FFFBEB]/80 dark:bg-[#D97706]/10 border border-[#FDE68A] dark:border-[#D97706]/35 space-y-2.5">
              <div className="font-extrabold text-[#92400E] dark:text-[#FDE68A]">
                توقيت دوام المروج ومهلته وأوقات إضافة أول منفذ:
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                <div>
                  <label className="block mb-1 font-semibold">وقت بداية الدوام</label>
                  <input
                    type="time"
                    value={form.shiftStartTime}
                    onChange={(e) => setForm({ ...form, shiftStartTime: e.target.value })}
                    className="w-full px-2.5 py-2 rounded-lg ringo-input font-mono-nums"
                  />
                </div>
                <div>
                  <label className="block mb-1 font-semibold">مهلة الحضور (دقيقة)</label>
                  <input
                    type="number"
                    min={0}
                    value={form.graceMinutes}
                    onChange={(e) => setForm({ ...form, graceMinutes: Number(e.target.value) })}
                    className="w-full px-2.5 py-2 rounded-lg ringo-input font-mono-nums"
                  />
                </div>
                <div>
                  <label className="block mb-1 font-semibold">وقت الانصراف</label>
                  <input
                    type="time"
                    value={form.checkOutAvailableTime}
                    onChange={(e) => setForm({ ...form, checkOutAvailableTime: e.target.value })}
                    className="w-full px-2.5 py-2 rounded-lg ringo-input font-mono-nums"
                  />
                </div>
                <div>
                  <label className="block mb-1 font-semibold">وقت إضافة أول منفذ</label>
                  <input
                    type="time"
                    value={form.firstOutletTargetTime}
                    onChange={(e) => setForm({ ...form, firstOutletTargetTime: e.target.value })}
                    className="w-full px-2.5 py-2 rounded-lg ringo-input font-mono-nums"
                  />
                </div>
                <div>
                  <label className="block mb-1 font-semibold">مهلة أول منفذ (دقيقة)</label>
                  <input
                    type="number"
                    min={0}
                    value={form.firstOutletGraceMinutes}
                    onChange={(e) => setForm({ ...form, firstOutletGraceMinutes: Number(e.target.value) })}
                    className="w-full px-2.5 py-2 rounded-lg ringo-input font-mono-nums"
                  />
                </div>
                <div>
                  <label className="block mb-1 font-semibold">انتهاء مدة أول منفذ</label>
                  <input
                    type="time"
                    value={form.firstOutletDeadlineTime}
                    onChange={(e) => setForm({ ...form, firstOutletDeadlineTime: e.target.value })}
                    className="w-full px-2.5 py-2 rounded-lg ringo-input font-mono-nums"
                  />
                </div>
              </div>
            </div>

            <div className="sm:col-span-2">
              <label className="block font-bold text-[#374151] dark:text-[#D1D5DB] mb-1">
                ملاحظات إدارية
              </label>
              <textarea
                rows={2}
                value={form.adminNotes}
                onChange={(e) => setForm({ ...form, adminNotes: e.target.value })}
                className="w-full px-3.5 py-2.5 rounded-xl ringo-input"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2 pt-3 border-t border-[#E5E7EB] dark:border-[#2A2F3A]">
            <button
              type="button"
              onClick={() => setShowCreate(false)}
              className="px-4 py-2 rounded-xl border border-[#E5E7EB] dark:border-white/[0.11] text-[#525866] dark:text-[#D1D5DB] cursor-pointer"
            >
              إلغاء
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={() => handleCreate(true)}
              className="px-4 py-2 rounded-xl border border-[#D97706] text-[#C81E1E] dark:text-[#F59E0B] font-semibold cursor-pointer disabled:opacity-50"
            >
              حفظ وإضافة مروج آخر
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={() => handleCreate(false)}
              className="px-5 py-2 rounded-xl ringo-btn-crimson font-bold cursor-pointer disabled:opacity-50"
            >
              {submitting ? 'جاري الحفظ...' : 'حفظ وإنشاء حساب المروج'}
            </button>
          </div>
        </div>
      </Modal>

      {/* World-Class Comprehensive Promoter Profile Modal */}
      <Modal
        open={selectedId !== null}
        onClose={() => setSelectedId(null)}
        title={pDetail ? `الملف الشامل للمروج — ${pDetail.fullName}` : 'جاري تحميل ملف المروج...'}
        maxWidth="max-w-5xl"
      >
        {!profile || !pDetail || !activeExt ? (
          <div className="py-12 flex justify-center">
            <Loader2 className="w-6 h-6 animate-spin text-[#D97706]" />
          </div>
        ) : (
          <div className="space-y-4 text-xs">
            {/* Top Promoter Identity Header (No Team / No Supervisor) */}
            <div className="p-4 rounded-2xl bg-[#F9FAFB] dark:bg-[#14171F] border border-[#E5E7EB] dark:border-[#2A2F3A] flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <span className="text-base font-display font-extrabold text-[#111318] dark:text-[#F3F4F6]">
                    {pDetail.fullName}
                  </span>
                  <StatusText
                    tone={pDetail.accountStatus === 'ACTIVE' ? 'success' : 'danger'}
                    label={pDetail.accountStatus === 'ACTIVE' ? 'نشط' : 'معطل'}
                  />
                </div>
                <div className="text-[#525866] dark:text-[#9CA3AF] flex flex-wrap items-center gap-2">
                  <span dir="ltr" className="font-mono-nums font-bold text-[#991B1B] dark:text-[#F59E0B]">
                    {pDetail.phone}
                  </span>
                  <span>·</span>
                  <span>{activeExt.hr.jobTitle}</span>
                  <span>·</span>
                  <span>نطاق العمل: {pDetail.areaName}</span>
                  <span>·</span>
                  <span>المطلوب يومياً: {pDetail.defaultTarget} منفذ</span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => handleToggleStatus(pDetail)}
                  className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-xl font-bold cursor-pointer ${
                    pDetail.accountStatus === 'ACTIVE'
                      ? 'bg-red-50 dark:bg-red-950/50 text-red-700 dark:text-red-400 border border-red-200 dark:border-red-800/50'
                      : 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-800/50'
                  }`}
                >
                  {pDetail.accountStatus === 'ACTIVE' ? (
                    <>
                      <UserX className="w-3.5 h-3.5" /> تعطيل الحساب
                    </>
                  ) : (
                    <>
                      <UserCheck className="w-3.5 h-3.5" /> تفعيل الحساب
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setResetModal('account')}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-[#E5E7EB] dark:border-white/[0.11] text-[#374151] dark:text-[#E5E7EB] font-semibold cursor-pointer"
                >
                  <KeyRound className="w-3.5 h-3.5" /> كلمة مرور الحساب
                </button>
                <button
                  type="button"
                  onClick={() => setResetModal('attendance')}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-[#E5E7EB] dark:border-white/[0.11] text-[#374151] dark:text-[#E5E7EB] font-semibold cursor-pointer"
                >
                  <ShieldAlert className="w-3.5 h-3.5" /> كلمة مرور الحضور
                </button>
              </div>
            </div>

            {/* 8 Organized Tabs */}
            <div className="flex flex-wrap gap-1.5 border-b border-[#E5E7EB] dark:border-[#2A2F3A] pb-2.5">
              {(
                [
                  ['hr_profile', 'السجل الوظيفي وبيئة العمل', Briefcase],
                  ['schedule_timing', 'الدوام ومهلة الحضور وأول منفذ', CalendarClock],
                  ['payroll', 'الرواتب والسحوبات', Wallet],
                  ['leaves', 'الإجازات والأذونات', Calendar],
                  ['attendance', 'سجل الحضور والانصراف بالتاريخ واليوم', Clock],
                  ['reports', 'إصدار تقارير المروج', BarChart3],
                  ['outlets_scans', 'المنافذ وعمليات المسح', Edit3],
                  ['security', 'الأجهزة وسجل التعديلات', ShieldAlert],
                ] as const
              ).map(([id, label, Icon]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setProfileTab(id)}
                  className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl font-bold cursor-pointer transition-all ${
                    profileTab === id
                      ? 'ringo-btn-crimson shadow-xs'
                      : 'bg-[#F9FAFB] dark:bg-[#14171F] border border-[#E5E7EB] dark:border-[#2A2F3A] text-[#525866] dark:text-[#9CA3AF] hover:text-[#111318] dark:hover:text-white'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{label}</span>
                </button>
              ))}
            </div>

            {/* TAB 1: السجل الوظيفي وبيئة العمل */}
            {profileTab === 'hr_profile' && (
              <div className="space-y-4">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div className="p-3.5 rounded-2xl bg-[#F9FAFB] dark:bg-[#14171F] border border-[#E5E7EB] dark:border-[#2A2F3A]">
                    <div className="text-[#525866]">المنافذ المضافة</div>
                    <div className="text-xl font-extrabold font-mono-nums mt-1">
                      {(profile.ownedOutlets as unknown[]).length}
                    </div>
                  </div>
                  <div className="p-3.5 rounded-2xl bg-[#F9FAFB] dark:bg-[#14171F] border border-[#E5E7EB] dark:border-[#2A2F3A]">
                    <div className="text-[#525866]">عمليات المسح الأولي</div>
                    <div className="text-xl font-extrabold font-mono-nums text-[#991B1B] dark:text-[#F59E0B] mt-1">
                      {(profile.initialScans as unknown[]).length}
                    </div>
                  </div>
                  <div className="p-3.5 rounded-2xl bg-[#F9FAFB] dark:bg-[#14171F] border border-[#E5E7EB] dark:border-[#2A2F3A]">
                    <div className="text-[#525866]">عمليات إعادة المسح</div>
                    <div className="text-xl font-extrabold font-mono-nums text-[#15803D] dark:text-[#4ADE80] mt-1">
                      {(profile.rescanVisits as unknown[]).length}
                    </div>
                  </div>
                  <div className="p-3.5 rounded-2xl bg-[#F9FAFB] dark:bg-[#14171F] border border-[#E5E7EB] dark:border-[#2A2F3A]">
                    <div className="text-[#525866]">الهدف اليومي الموحد</div>
                    <div className="text-xl font-extrabold font-mono-nums text-[#C81E1E] dark:text-[#FCA5A5] mt-1">
                      {editProfileForm.defaultTarget} منفذ
                    </div>
                  </div>
                </div>

                <div className="p-4 rounded-2xl bg-[#F9FAFB] dark:bg-[#14171F] border border-[#E5E7EB] dark:border-[#2A2F3A] space-y-3.5">
                  <h4 className="font-extrabold text-sm text-[#111318] dark:text-[#F3F4F6]">
                    بيانات السجل الوظيفي للمروج وبيئة عمله وأهدافه
                  </h4>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block mb-1 font-bold">اسم المروج الكامل *</label>
                      <input
                        type="text"
                        value={editProfileForm.fullName}
                        onChange={(e) => setEditProfileForm({ ...editProfileForm, fullName: e.target.value })}
                        className="w-full px-3 py-2 rounded-xl ringo-input"
                      />
                    </div>
                    <div>
                      <label className="block mb-1 font-bold">رقم الهاتف *</label>
                      <input
                        type="tel"
                        dir="ltr"
                        value={editProfileForm.phone}
                        onChange={(e) => setEditProfileForm({ ...editProfileForm, phone: e.target.value })}
                        className="w-full px-3 py-2 rounded-xl ringo-input text-left font-mono-nums"
                      />
                    </div>
                    <div>
                      <label className="block mb-1 font-bold">المسمى الوظيفي</label>
                      <input
                        type="text"
                        value={editProfileForm.jobTitle}
                        onChange={(e) => setEditProfileForm({ ...editProfileForm, jobTitle: e.target.value })}
                        className="w-full px-3 py-2 rounded-xl ringo-input"
                      />
                    </div>
                    <div>
                      <label className="block mb-1 font-bold">بيئة العمل الميدانية</label>
                      <input
                        type="text"
                        value={editProfileForm.workEnvironment}
                        onChange={(e) =>
                          setEditProfileForm({ ...editProfileForm, workEnvironment: e.target.value })
                        }
                        className="w-full px-3 py-2 rounded-xl ringo-input"
                      />
                    </div>
                    <div>
                      <label className="block mb-1 font-bold">نطاق العمل والمنطقة *</label>
                      <input
                        type="text"
                        value={editProfileForm.areaName}
                        onChange={(e) => setEditProfileForm({ ...editProfileForm, areaName: e.target.value })}
                        className="w-full px-3 py-2 rounded-xl ringo-input"
                      />
                    </div>
                    <div>
                      <label className="block mb-1 font-bold">نوع التعاقد الوظيفي</label>
                      <select
                        value={editProfileForm.contractType}
                        onChange={(e) =>
                          setEditProfileForm({ ...editProfileForm, contractType: e.target.value })
                        }
                        className="w-full px-3 py-2 rounded-xl ringo-input"
                      >
                        <option value="دوام كامل">دوام كامل</option>
                        <option value="تعاقد ميداني">تعاقد ميداني</option>
                        <option value="دوام جزئي">دوام جزئي</option>
                      </select>
                    </div>
                    <div>
                      <label className="block mb-1 font-bold">تاريخ المباشرة</label>
                      <input
                        type="date"
                        value={editProfileForm.joinDate}
                        onChange={(e) => setEditProfileForm({ ...editProfileForm, joinDate: e.target.value })}
                        className="w-full px-3 py-2 rounded-xl ringo-input font-mono-nums"
                      />
                    </div>
                    <div>
                      <label className="block mb-1 font-bold text-[#991B1B] dark:text-[#FCA5A5]">
                        عدد المنافذ المطلوبة يومياً (خانة موحدة) *
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={500}
                        value={editProfileForm.defaultTarget}
                        onChange={(e) =>
                          setEditProfileForm({ ...editProfileForm, defaultTarget: Number(e.target.value) })
                        }
                        className="w-full px-3 py-2 rounded-xl ringo-input font-mono-nums"
                      />
                    </div>
                    <div>
                      <label className="block mb-1 font-bold">الراتب الأساسي الشهري ({editProfileForm.currency})</label>
                      <input
                        type="number"
                        min={0}
                        value={editProfileForm.baseSalary}
                        onChange={(e) =>
                          setEditProfileForm({ ...editProfileForm, baseSalary: Number(e.target.value) })
                        }
                        className="w-full px-3 py-2 rounded-xl ringo-input font-mono-nums"
                      />
                    </div>
                    <div className="sm:col-span-3">
                      <label className="block mb-1 font-bold">ملاحظات السجل الوظيفي</label>
                      <textarea
                        rows={2}
                        value={editProfileForm.adminNotes}
                        onChange={(e) => setEditProfileForm({ ...editProfileForm, adminNotes: e.target.value })}
                        className="w-full px-3 py-2 rounded-xl ringo-input"
                      />
                    </div>
                  </div>
                  <div className="flex justify-end">
                    <button
                      type="button"
                      disabled={savingProfile}
                      onClick={() => handleSaveFullPromoterProfile(pDetail.id)}
                      className="px-5 py-2.5 rounded-xl ringo-btn-crimson font-bold cursor-pointer disabled:opacity-50"
                    >
                      {savingProfile ? 'جاري الحفظ...' : 'حفظ السجل الوظيفي وبيئة العمل'}
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* TAB 2: الدوام ومهلة الحضور وأول منفذ وتحرير جداول الدوام */}
            {profileTab === 'schedule_timing' && (
              <div className="space-y-4">
                <div className="p-4 rounded-2xl bg-[#FFFBEB]/80 dark:bg-[#14171F] border border-[#FDE68A] dark:border-[#D97706]/35 space-y-3.5">
                  <h4 className="font-extrabold text-sm text-[#111318] dark:text-[#F3F4F6]">
                    تحديد أوقات دوام المروج ومهلته وانصرافه وتوقيت إضافة أول منفذ ومهلته وانتهاء مدته
                  </h4>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block mb-1 font-bold">جدول الدوام المعتمد للمروج</label>
                      <select
                        value={editProfileForm.scheduleId}
                        onChange={(e) =>
                          setEditProfileForm({ ...editProfileForm, scheduleId: e.target.value })
                        }
                        className="w-full px-3 py-2 rounded-xl ringo-input"
                      >
                        {refData.schedules.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.name}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block mb-1 font-bold">وقت فتح بصمة الحضور</label>
                      <input
                        type="time"
                        value={editProfileForm.checkInOpenTime}
                        onChange={(e) =>
                          setEditProfileForm({ ...editProfileForm, checkInOpenTime: e.target.value })
                        }
                        className="w-full px-3 py-2 rounded-xl ringo-input font-mono-nums"
                      />
                    </div>
                    <div>
                      <label className="block mb-1 font-bold">وقت بداية دوام المروج</label>
                      <input
                        type="time"
                        value={editProfileForm.shiftStartTime}
                        onChange={(e) =>
                          setEditProfileForm({ ...editProfileForm, shiftStartTime: e.target.value })
                        }
                        className="w-full px-3 py-2 rounded-xl ringo-input font-mono-nums"
                      />
                    </div>
                    <div>
                      <label className="block mb-1 font-bold">مهلة الحضور (دقائق السماح)</label>
                      <input
                        type="number"
                        min={0}
                        value={editProfileForm.graceMinutes}
                        onChange={(e) =>
                          setEditProfileForm({ ...editProfileForm, graceMinutes: Number(e.target.value) })
                        }
                        className="w-full px-3 py-2 rounded-xl ringo-input font-mono-nums"
                      />
                    </div>
                    <div>
                      <label className="block mb-1 font-bold text-[#15803D] dark:text-[#4ADE80]">
                        وقت فتح بصمة الانصراف
                      </label>
                      <input
                        type="time"
                        value={editProfileForm.checkOutAvailableTime}
                        onChange={(e) =>
                          setEditProfileForm({
                            ...editProfileForm,
                            checkOutAvailableTime: e.target.value,
                          })
                        }
                        className="w-full px-3 py-2 rounded-xl ringo-input font-mono-nums"
                      />
                    </div>
                    <div>
                      <label className="block mb-1 font-bold text-[#991B1B] dark:text-[#FCA5A5]">
                        وقت إغلاق بصمة الانصراف
                      </label>
                      <input
                        type="time"
                        value={editProfileForm.checkOutCloseTime}
                        onChange={(e) =>
                          setEditProfileForm({ ...editProfileForm, checkOutCloseTime: e.target.value })
                        }
                        className="w-full px-3 py-2 rounded-xl ringo-input font-mono-nums"
                      />
                    </div>

                    {/* First Outlet Timings */}
                    <div>
                      <label className="block mb-1 font-extrabold text-[#B45309] dark:text-[#F59E0B]">
                        وقت إضافة أول منفذ
                      </label>
                      <input
                        type="time"
                        value={editProfileForm.firstOutletTargetTime}
                        onChange={(e) =>
                          setEditProfileForm({
                            ...editProfileForm,
                            firstOutletTargetTime: e.target.value,
                          })
                        }
                        className="w-full px-3 py-2 rounded-xl ringo-input font-mono-nums"
                      />
                    </div>
                    <div>
                      <label className="block mb-1 font-extrabold text-[#B45309] dark:text-[#F59E0B]">
                        مهلة إضافة أول منفذ (دقيقة)
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={editProfileForm.firstOutletGraceMinutes}
                        onChange={(e) =>
                          setEditProfileForm({
                            ...editProfileForm,
                            firstOutletGraceMinutes: Number(e.target.value),
                          })
                        }
                        className="w-full px-3 py-2 rounded-xl ringo-input font-mono-nums"
                      />
                    </div>
                    <div>
                      <label className="block mb-1 font-extrabold text-[#B45309] dark:text-[#F59E0B]">
                        انتهاء مدة إضافة أول منفذ
                      </label>
                      <input
                        type="time"
                        value={editProfileForm.firstOutletDeadlineTime}
                        onChange={(e) =>
                          setEditProfileForm({
                            ...editProfileForm,
                            firstOutletDeadlineTime: e.target.value,
                          })
                        }
                        className="w-full px-3 py-2 rounded-xl ringo-input font-mono-nums"
                      />
                    </div>
                  </div>

                  <div className="flex justify-end">
                    <button
                      type="button"
                      disabled={savingProfile}
                      onClick={() => handleSaveFullPromoterProfile(pDetail.id)}
                      className="px-5 py-2.5 rounded-xl ringo-btn-crimson font-bold cursor-pointer disabled:opacity-50"
                    >
                      {savingProfile ? 'جاري الحفظ...' : 'حفظ إعدادات الدوام وأوقات أول منفذ للمروج'}
                    </button>
                  </div>
                </div>

                {/* Direct Management of Work Schedules (Edit / Delete Schedules) */}
                <div className="p-4 rounded-2xl bg-[#F9FAFB] dark:bg-[#14171F] border border-[#E5E7EB] dark:border-[#2A2F3A] space-y-3">
                  <h4 className="font-extrabold text-sm text-[#111318] dark:text-[#F3F4F6]">
                    تحرير أو حذف جداول الدوام المعتمدة
                  </h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {schedulesList.map((s) => (
                      <div
                        key={String(s.id)}
                        className="p-3.5 rounded-xl bg-white dark:bg-[#1E222B] border border-[#E5E7EB] dark:border-[#2A2F3A] flex items-center justify-between gap-2"
                      >
                        <div>
                          <div className="font-bold text-[#111318] dark:text-[#F3F4F6]">
                            {String(s.name)}
                          </div>
                          <div className="text-[11px] font-mono-nums text-[#525866] dark:text-[#9CA3AF]">
                            الدوام: {String(s.shiftStartTime)} · مهلة: {String(s.graceMinutes)}د · الانصراف:{' '}
                            {String(s.checkOutAvailableTime)}
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setEditingScheduleModal({ ...s })}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#FFFBEB] dark:bg-[#D97706]/15 border border-[#FDE68A] text-[#B45309] dark:text-[#F59E0B] font-bold cursor-pointer"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                            <span>تحرير</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteScheduleInline(Number(s.id), String(s.name))}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#FEF2F2] dark:bg-[#991B1B]/15 border border-[#FECACA] text-[#991B1B] dark:text-[#FCA5A5] font-bold cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>حذف</span>
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* TAB 3: الرواتب والسحوبات والمستحقات */}
            {profileTab === 'payroll' && (() => {
              const fin = computeFinancialTotals(activeExt);
              return (
                <div className="space-y-4">
                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
                    <div className="p-3.5 rounded-2xl bg-[#F9FAFB] dark:bg-[#14171F] border border-[#E5E7EB] dark:border-[#2A2F3A]">
                      <div className="text-[11px] text-[#525866]">الراتب الأساسي</div>
                      <div className="text-base font-extrabold font-mono-nums mt-1">
                        {fin.base.toLocaleString()} {activeExt.hr.currency}
                      </div>
                    </div>
                    <div className="p-3.5 rounded-2xl bg-[#FFFBEB] dark:bg-[#D97706]/10 border border-[#FDE68A] dark:border-[#D97706]/35">
                      <div className="text-[11px] text-[#B45309] dark:text-[#F59E0B]">إجمالي السحوبات</div>
                      <div className="text-base font-extrabold font-mono-nums text-[#B45309] dark:text-[#F59E0B] mt-1">
                        {fin.withdrawals.toLocaleString()} {activeExt.hr.currency}
                      </div>
                    </div>
                    <div className="p-3.5 rounded-2xl bg-[#ECFDF5] dark:bg-[#15803D]/15 border border-[#BBF7D0] dark:border-[#15803D]/35">
                      <div className="text-[11px] text-[#15803D] dark:text-[#4ADE80]">المكافآت والحوافز</div>
                      <div className="text-base font-extrabold font-mono-nums text-[#15803D] dark:text-[#4ADE80] mt-1">
                        {fin.bonuses.toLocaleString()} {activeExt.hr.currency}
                      </div>
                    </div>
                    <div className="p-3.5 rounded-2xl bg-[#FEF2F2] dark:bg-[#991B1B]/15 border border-[#FECACA] dark:border-[#991B1B]/35">
                      <div className="text-[11px] text-[#991B1B] dark:text-[#FCA5A5]">الخصومات والجزاءات</div>
                      <div className="text-base font-extrabold font-mono-nums text-[#991B1B] dark:text-[#FCA5A5] mt-1">
                        {fin.deductions.toLocaleString()} {activeExt.hr.currency}
                      </div>
                    </div>
                    <div className="col-span-2 sm:col-span-1 p-3.5 rounded-2xl bg-gradient-to-l from-[#991B1B] to-[#7F1D1D] text-white">
                      <div className="text-[11px] text-[#FDE68A]">صافي المستحق للصرف</div>
                      <div className="text-base font-extrabold font-mono-nums mt-1">
                        {fin.netRemaining.toLocaleString()} {activeExt.hr.currency}
                      </div>
                    </div>
                  </div>

                  {/* Add Financial Transaction Form */}
                  <div className="p-4 rounded-2xl bg-[#F9FAFB] dark:bg-[#14171F] border border-[#E5E7EB] dark:border-[#2A2F3A] space-y-3">
                    <h4 className="font-extrabold text-sm text-[#111318] dark:text-[#F3F4F6]">
                      تسجيل سحب (سُلفة) أو مكافأة أو خصم أو صرف راتب للمروج
                    </h4>
                    <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
                      <select
                        value={finForm.type}
                        onChange={(e) =>
                          setFinForm({ ...finForm, type: e.target.value as FinancialEntry['type'] })
                        }
                        className="px-3 py-2.5 rounded-xl ringo-input font-bold"
                      >
                        <option value="WITHDRAWAL">سحب / سُلفة من الراتب</option>
                        <option value="BONUS">مكافأة / حافز أداء</option>
                        <option value="DEDUCTION">خصم إداري / جزاء</option>
                        <option value="SALARY_PAYOUT">صرف راتب مستحق</option>
                      </select>
                      <input
                        type="number"
                        min={1}
                        value={finForm.amount}
                        onChange={(e) => setFinForm({ ...finForm, amount: e.target.value })}
                        placeholder="المبلغ *"
                        className="px-3 py-2.5 rounded-xl ringo-input font-mono-nums"
                      />
                      <input
                        type="date"
                        value={finForm.date}
                        onChange={(e) => setFinForm({ ...finForm, date: e.target.value })}
                        className="px-3 py-2.5 rounded-xl ringo-input font-mono-nums"
                      />
                      <input
                        type="text"
                        value={finForm.note}
                        onChange={(e) => setFinForm({ ...finForm, note: e.target.value })}
                        placeholder="البيان / السبب..."
                        className="px-3 py-2.5 rounded-xl ringo-input"
                      />
                    </div>
                    <div className="flex justify-end">
                      <button
                        type="button"
                        onClick={() => handleAddFinancialEntry(pDetail.id)}
                        className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl ringo-btn-crimson font-bold cursor-pointer"
                      >
                        <Plus className="w-4 h-4" />
                        <span>إضافة القيد المالي</span>
                      </button>
                    </div>
                  </div>

                  {/* Financial Ledger Table */}
                  <div className="rounded-2xl border border-[#E5E7EB] dark:border-[#2A2F3A] overflow-hidden">
                    <div className="px-4 py-2.5 bg-[#F9FAFB] dark:bg-[#14171F] border-b border-[#E5E7EB] dark:border-[#2A2F3A] font-bold">
                      سجل الرواتب والسحوبات والمستحقات بالتاريخ واليوم ({activeExt.financials.length})
                    </div>
                    {activeExt.financials.length === 0 ? (
                      <div className="p-6 text-center text-[#525866]">
                        لا توجد سحوبات أو قيود مالية مسجلة لهذا المروج بعد.
                      </div>
                    ) : (
                      <div className="divide-y divide-[#F3F4F6] dark:divide-[#2A2F3A]">
                        {activeExt.financials.map((f) => (
                          <div
                            key={f.id}
                            className="p-3.5 flex flex-wrap items-center justify-between gap-2 hover:bg-[#F9FAFB] dark:hover:bg-white/[0.02]"
                          >
                            <div className="space-y-0.5">
                              <div className="flex items-center gap-2">
                                <StatusText
                                  tone={FINANCIAL_TYPE_LABELS[f.type].tone}
                                  label={FINANCIAL_TYPE_LABELS[f.type].label}
                                />
                                <span className="font-mono-nums font-bold text-[#111318] dark:text-white">
                                  {f.amount.toLocaleString()} {activeExt.hr.currency}
                                </span>
                              </div>
                              <div className="text-[11px] text-[#525866] dark:text-[#9CA3AF]">
                                {f.note}
                              </div>
                            </div>
                            <div className="flex items-center gap-3">
                              <span className="font-mono-nums text-[11px] text-[#525866]">
                                {f.date} ({getArabicDayName(f.date)})
                              </span>
                              <button
                                type="button"
                                onClick={() => handleDeleteFinancialEntry(pDetail.id, f.id)}
                                className="p-1.5 rounded-lg text-[#C81E1E] hover:bg-[#FEF2F2] cursor-pointer"
                                title="حذف القيد"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              );
            })()}

            {/* TAB 4: الإجازات والأذونات */}
            {profileTab === 'leaves' && (
              <div className="space-y-4">
                <div className="p-4 rounded-2xl bg-[#F9FAFB] dark:bg-[#14171F] border border-[#E5E7EB] dark:border-[#2A2F3A] space-y-3">
                  <h4 className="font-extrabold text-sm text-[#111318] dark:text-[#F3F4F6]">
                    تسجيل إجازة أو إذن للمروج
                  </h4>
                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
                    <div>
                      <label className="block mb-1 font-semibold">نوع الإجازة</label>
                      <select
                        value={leaveForm.leaveType}
                        onChange={(e) =>
                          setLeaveForm({
                            ...leaveForm,
                            leaveType: e.target.value as LeaveEntry['leaveType'],
                          })
                        }
                        className="w-full px-3 py-2 rounded-xl ringo-input"
                      >
                        <option value="ANNUAL">إجازة اعتيادية / سنوية</option>
                        <option value="SICK">إجازة مرضية</option>
                        <option value="EMERGENCY">إجازة طارئة بعذر</option>
                        <option value="UNPAID">إجازة بدون راتب</option>
                        <option value="MISSION">مهمة عمل ميدانية خاصة</option>
                      </select>
                    </div>
                    <div>
                      <label className="block mb-1 font-semibold">من تاريخ</label>
                      <input
                        type="date"
                        value={leaveForm.startDate}
                        onChange={(e) => setLeaveForm({ ...leaveForm, startDate: e.target.value })}
                        className="w-full px-3 py-2 rounded-xl ringo-input font-mono-nums"
                      />
                    </div>
                    <div>
                      <label className="block mb-1 font-semibold">إلى تاريخ</label>
                      <input
                        type="date"
                        value={leaveForm.endDate}
                        onChange={(e) => setLeaveForm({ ...leaveForm, endDate: e.target.value })}
                        className="w-full px-3 py-2 rounded-xl ringo-input font-mono-nums"
                      />
                    </div>
                    <div>
                      <label className="block mb-1 font-semibold">الحالة</label>
                      <select
                        value={leaveForm.status}
                        onChange={(e) =>
                          setLeaveForm({
                            ...leaveForm,
                            status: e.target.value as LeaveEntry['status'],
                          })
                        }
                        className="w-full px-3 py-2 rounded-xl ringo-input"
                      >
                        <option value="APPROVED">معتمدة</option>
                        <option value="PENDING">قيد المراجعة</option>
                        <option value="REJECTED">مرفوضة</option>
                      </select>
                    </div>
                    <div className="sm:col-span-3">
                      <input
                        type="text"
                        value={leaveForm.reason}
                        onChange={(e) => setLeaveForm({ ...leaveForm, reason: e.target.value })}
                        placeholder="سبب الإجازة أو الملاحظات الإدارية..."
                        className="w-full px-3 py-2 rounded-xl ringo-input"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => handleAddLeaveEntry(pDetail.id)}
                      className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl ringo-btn-crimson font-bold cursor-pointer"
                    >
                      <Plus className="w-4 h-4" />
                      <span>تسجيل الإجازة</span>
                    </button>
                  </div>
                </div>

                <div className="rounded-2xl border border-[#E5E7EB] dark:border-[#2A2F3A] overflow-hidden">
                  <div className="px-4 py-2.5 bg-[#F9FAFB] dark:bg-[#14171F] border-b border-[#E5E7EB] dark:border-[#2A2F3A] font-bold">
                    سجل إجازات المروج بالتاريخ واليوم ({activeExt.leaves.length})
                  </div>
                  {activeExt.leaves.length === 0 ? (
                    <div className="p-6 text-center text-[#525866]">
                      لا توجد إجازات مسجلة لهذا المروج حتى الآن.
                    </div>
                  ) : (
                    <div className="divide-y divide-[#F3F4F6] dark:divide-[#2A2F3A]">
                      {activeExt.leaves.map((lv) => (
                        <div
                          key={lv.id}
                          className="p-3.5 flex flex-wrap items-center justify-between gap-2"
                        >
                          <div className="space-y-0.5">
                            <div className="flex items-center gap-2">
                              <span className="font-bold text-[#111318] dark:text-white">
                                {LEAVE_TYPE_LABELS[lv.leaveType]}
                              </span>
                              <span className="px-2 py-0.5 rounded-lg bg-[#991B1B]/10 text-[#991B1B] dark:text-[#F59E0B] font-mono-nums font-bold">
                                {lv.daysCount} يوم
                              </span>
                              <StatusText
                                tone={
                                  lv.status === 'APPROVED'
                                    ? 'success'
                                    : lv.status === 'PENDING'
                                      ? 'warning'
                                      : 'danger'
                                }
                                label={
                                  lv.status === 'APPROVED'
                                    ? 'معتمدة'
                                    : lv.status === 'PENDING'
                                      ? 'قيد المراجعة'
                                      : 'مرفوضة'
                                }
                              />
                            </div>
                            <div className="text-[11px] text-[#525866] dark:text-[#9CA3AF]">
                              {lv.reason}
                            </div>
                          </div>
                          <div className="flex items-center gap-3">
                            <span className="font-mono-nums text-[11px] text-[#525866]">
                              من {lv.startDate} ({getArabicDayName(lv.startDate)}) إلى {lv.endDate} (
                              {getArabicDayName(lv.endDate)})
                            </span>
                            <button
                              type="button"
                              onClick={() => handleDeleteLeaveEntry(pDetail.id, lv.id)}
                              className="p-1.5 rounded-lg text-[#C81E1E] hover:bg-[#FEF2F2] cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* TAB 5: سجل الحضور والانصراف بالتاريخ واليوم وأول منفذ */}
            {profileTab === 'attendance' && (
              <div className="rounded-2xl border border-[#E5E7EB] dark:border-[#2A2F3A] overflow-hidden">
                <div className="px-4 py-2.5 bg-[#F9FAFB] dark:bg-[#14171F] border-b border-[#E5E7EB] dark:border-[#2A2F3A] flex flex-wrap items-center justify-between gap-2">
                  <span className="font-bold">
                    سجل الحضور والانصراف وأول منفذ بالتاريخ واليوم
                  </span>
                  <span className="text-[11px] font-mono-nums text-[#525866]">
                    بداية الدوام: {activeExt.hr.shiftStartTime} · مهلة أول منفذ:{' '}
                    {activeExt.hr.firstOutletTargetTime} (+{activeExt.hr.firstOutletGraceMinutes}د)
                  </span>
                </div>
                {(profile.attendance as Array<Record<string, unknown>>).length === 0 ? (
                  <p className="py-8 text-center text-[#525866]">لا توجد سجلات حضور وانصراف بعد</p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-right text-xs">
                      <thead className="bg-[#F9FAFB] dark:bg-[#14171F] text-[#525866] border-b border-[#E5E7EB] dark:border-[#2A2F3A]">
                        <tr>
                          <th className="py-2.5 px-3 font-bold">التاريخ واليوم</th>
                          <th className="py-2.5 px-3 font-bold">وقت الحضور</th>
                          <th className="py-2.5 px-3 font-bold">حالة الحضور</th>
                          <th className="py-2.5 px-3 font-bold">وقت الانصراف</th>
                          <th className="py-2.5 px-3 font-bold">إنجاز المنافذ</th>
                          <th className="py-2.5 px-3 font-bold">النتيجة</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#F3F4F6] dark:divide-[#2A2F3A]">
                        {(profile.attendance as Array<Record<string, unknown>>).map((a) => {
                          const wDate = String(a.workDate || '');
                          const checkInTime = a.checkInAt
                            ? new Date(String(a.checkInAt)).toLocaleTimeString('ar-YE', {
                                hour: '2-digit',
                                minute: '2-digit',
                              })
                            : '—';
                          const checkOutTime = a.checkOutAt
                            ? new Date(String(a.checkOutAt)).toLocaleTimeString('ar-YE', {
                                hour: '2-digit',
                                minute: '2-digit',
                              })
                            : '—';
                          return (
                            <tr key={String(a.id || wDate)}>
                              <td className="py-2.5 px-3 font-mono-nums font-bold">
                                {wDate} · <span className="font-sans text-[#991B1B] dark:text-[#F59E0B]">{getArabicDayName(wDate)}</span>
                              </td>
                              <td className="py-2.5 px-3 font-mono-nums">{checkInTime}</td>
                              <td className="py-2.5 px-3">
                                {ARABIC_LABELS.checkInStatus[String(a.checkInStatus)] ||
                                  String(a.checkInStatus)}
                              </td>
                              <td className="py-2.5 px-3 font-mono-nums">{checkOutTime}</td>
                              <td className="py-2.5 px-3 font-mono-nums font-bold">
                                {String(a.achievementCount ?? 0)} / {String(a.targetSnapshot ?? pDetail.defaultTarget)} منفذ (
                                {String(a.achievementPercentage ?? 0)}%)
                              </td>
                              <td className="py-2.5 px-3 font-bold">
                                {ARABIC_LABELS.attendanceResult[String(a.attendanceResult)] ||
                                  String(a.attendanceResult)}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}

            {/* TAB 6: إصدار تقارير المروج */}
            {profileTab === 'reports' && (
              <div className="space-y-4">
                <div className="p-4 rounded-2xl bg-[#F9FAFB] dark:bg-[#14171F] border border-[#E5E7EB] dark:border-[#2A2F3A] space-y-3">
                  <h4 className="font-extrabold text-sm text-[#111318] dark:text-[#F3F4F6]">
                    إصدار وتصدير تقارير الأداء الميداني للمروج «{pDetail.fullName}»
                  </h4>
                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5 items-end">
                    <div>
                      <label className="block mb-1 font-semibold">نوع التقرير</label>
                      <select
                        value={repType}
                        onChange={(e) =>
                          setRepType(e.target.value as 'COMPREHENSIVE' | 'INITIAL' | 'RESCAN')
                        }
                        className="w-full px-3 py-2 rounded-xl ringo-input"
                      >
                        <option value="COMPREHENSIVE">التقرير الشامل للمروج</option>
                        <option value="INITIAL">تقرير المسح الأولي فقط</option>
                        <option value="RESCAN">تقرير إعادة المسح فقط</option>
                      </select>
                    </div>
                    <div>
                      <label className="block mb-1 font-semibold">من تاريخ</label>
                      <input
                        type="date"
                        value={repFrom}
                        onChange={(e) => setRepFrom(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl ringo-input font-mono-nums"
                      />
                    </div>
                    <div>
                      <label className="block mb-1 font-semibold">إلى تاريخ</label>
                      <input
                        type="date"
                        value={repTo}
                        onChange={(e) => setRepTo(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl ringo-input font-mono-nums"
                      />
                    </div>
                    <button
                      type="button"
                      disabled={repLoading}
                      onClick={() => generatePromoterReport(pDetail.id)}
                      className="px-4 py-2.5 rounded-xl ringo-btn-crimson font-bold cursor-pointer"
                    >
                      {repLoading ? 'جاري التوليد...' : 'توليد تقرير المروج'}
                    </button>
                  </div>
                </div>

                {repLoading ? (
                  <div className="py-10 flex justify-center">
                    <Loader2 className="w-6 h-6 animate-spin text-[#D97706]" />
                  </div>
                ) : repData ? (
                  <ReportResultView report={repData} />
                ) : null}
              </div>
            )}

            {/* TAB 7: المنافذ وعمليات المسح */}
            {profileTab === 'outlets_scans' && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="p-3.5 rounded-2xl border border-[#E5E7EB] dark:border-[#2A2F3A] space-y-2">
                  <h5 className="font-extrabold text-[#111318] dark:text-white">
                    المنافذ المضافة بواسطة المروج ({(profile.ownedOutlets as unknown[]).length})
                  </h5>
                  <div className="divide-y divide-[#F3F4F6] dark:divide-[#2A2F3A] max-h-64 overflow-y-auto">
                    {(profile.ownedOutlets as Array<Record<string, unknown>>).length === 0 ? (
                      <p className="py-4 text-center text-[#525866]">لا توجد منافذ مسجلة</p>
                    ) : (
                      (profile.ownedOutlets as Array<Record<string, unknown>>).map((o) => (
                        <div key={String(o.id)} className="py-2 flex items-center justify-between">
                          <div>
                            <span className="font-semibold">{String(o.currentName)}</span>
                            <span className="text-[#9CA3AF] mx-1">·</span>
                            <span className="text-[#525866]">{String(o.currentAreaText)}</span>
                          </div>
                          <span className="font-mono-nums text-[#D97706]">{String(o.outletCode)}</span>
                        </div>
                      ))
                    )}
                  </div>
                </div>

                <div className="p-3.5 rounded-2xl border border-[#E5E7EB] dark:border-[#2A2F3A] space-y-2">
                  <h5 className="font-extrabold text-[#111318] dark:text-white">
                    آخر عمليات المسح الأولي وإعادة المسح
                  </h5>
                  <div className="divide-y divide-[#F3F4F6] dark:divide-[#2A2F3A] max-h-64 overflow-y-auto">
                    {[
                      ...((profile.initialScans as Array<Record<string, unknown>>) || []),
                      ...((profile.rescanVisits as Array<Record<string, unknown>>) || []),
                    ].length === 0 ? (
                      <p className="py-4 text-center text-[#525866]">لا توجد عمليات مسح مسجلة</p>
                    ) : (
                      [
                        ...((profile.initialScans as Array<Record<string, unknown>>) || []),
                        ...((profile.rescanVisits as Array<Record<string, unknown>>) || []),
                      ].map((v) => (
                        <div key={String(v.id)} className="py-2 flex items-center justify-between">
                          <div>
                            <span className="font-mono-nums font-bold">{String(v.visitCode)}</span>
                            <span className="text-[#9CA3AF] mx-1">·</span>
                            <span>{String(v.areaText)}</span>
                          </div>
                          <span className="font-mono-nums text-[#525866]">
                            {String(v.workDate)} ({getArabicDayName(String(v.workDate))})
                          </span>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* TAB 8: الأجهزة وسجل التعديلات */}
            {profileTab === 'security' && (
              <div className="space-y-4">
                <div className="flex items-center justify-between p-3.5 rounded-2xl bg-[#F9FAFB] dark:bg-[#14171F] border border-[#E5E7EB] dark:border-[#2A2F3A]">
                  <span>الأجهزة والجلسات النشطة ({(profile.activeSessions as unknown[]).length})</span>
                  <button
                    type="button"
                    onClick={() => handleRevokeSessions(pDetail.id)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-amber-300 text-amber-700 dark:text-amber-400 font-bold cursor-pointer"
                  >
                    <LogOut className="w-3.5 h-3.5" /> إلغاء جميع الجلسات
                  </button>
                </div>

                <div className="divide-y divide-[#F3F4F6] dark:divide-[#2A2F3A]">
                  {(profile.audits as Array<Record<string, unknown>>).map((a) => (
                    <div key={String(a.id)} className="py-2.5 flex items-center justify-between">
                      <div>
                        <span className="font-semibold">{String(a.action)}</span>
                        <span className="text-[#9CA3AF] mx-1.5">·</span>
                        <span>{String(a.actorName)}</span>
                      </div>
                      <span className="font-mono-nums text-[#525866]">
                        {new Date(String(a.createdAt)).toLocaleString('ar-YE')}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {resetModal && (
              <div className="p-4 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 space-y-2">
                <p className="font-semibold text-amber-800 dark:text-amber-300">
                  {resetModal === 'account'
                    ? 'إعادة تعيين كلمة مرور الحساب'
                    : 'إعادة تعيين كلمة مرور الحضور المستقلة'}
                </p>
                <div className="flex items-center gap-2">
                  <input
                    type="password"
                    value={newSecret}
                    onChange={(e) => setNewSecret(e.target.value)}
                    placeholder="أدخل كلمة المرور الجديدة..."
                    className="flex-1 px-3 py-2 rounded-lg border border-amber-300 dark:border-amber-700 bg-white dark:bg-neutral-950"
                  />
                  <button
                    type="button"
                    onClick={handleResetSecret}
                    className="px-4 py-2 rounded-lg bg-amber-600 text-white font-semibold cursor-pointer"
                  >
                    تأكيد الحفظ
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setResetModal(null);
                      setNewSecret('');
                    }}
                    className="px-3 py-2 rounded-lg text-slate-600 cursor-pointer"
                  >
                    إلغاء
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </Modal>

      {/* Inline Edit Schedule Modal from inside Promoter Timing tab */}
      <Modal
        open={editingScheduleModal !== null}
        onClose={() => setEditingScheduleModal(null)}
        title="تحرير جدول الدوام"
      >
        {editingScheduleModal && (
          <div className="space-y-3 text-xs">
            <div>
              <label className="block mb-1 font-bold">اسم الجدول</label>
              <input
                type="text"
                value={String(editingScheduleModal.name || '')}
                onChange={(e) =>
                  setEditingScheduleModal({ ...editingScheduleModal, name: e.target.value })
                }
                className="w-full px-3 py-2 rounded-xl ringo-input"
              />
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block mb-1 font-bold">بداية الدوام</label>
                <input
                  type="time"
                  value={String(editingScheduleModal.shiftStartTime || '08:00')}
                  onChange={(e) =>
                    setEditingScheduleModal({
                      ...editingScheduleModal,
                      shiftStartTime: e.target.value,
                    })
                  }
                  className="w-full px-3 py-2 rounded-xl ringo-input font-mono-nums"
                />
              </div>
              <div>
                <label className="block mb-1 font-bold">مهلة الحضور (دقيقة)</label>
                <input
                  type="number"
                  min={0}
                  value={Number(editingScheduleModal.graceMinutes ?? 30)}
                  onChange={(e) =>
                    setEditingScheduleModal({
                      ...editingScheduleModal,
                      graceMinutes: Number(e.target.value),
                    })
                  }
                  className="w-full px-3 py-2 rounded-xl ringo-input font-mono-nums"
                />
              </div>
              <div>
                <label className="block mb-1 font-bold">فتح الانصراف</label>
                <input
                  type="time"
                  value={String(editingScheduleModal.checkOutAvailableTime || '15:00')}
                  onChange={(e) =>
                    setEditingScheduleModal({
                      ...editingScheduleModal,
                      checkOutAvailableTime: e.target.value,
                    })
                  }
                  className="w-full px-3 py-2 rounded-xl ringo-input font-mono-nums"
                />
              </div>
              <div>
                <label className="block mb-1 font-bold">إغلاق الانصراف</label>
                <input
                  type="time"
                  value={String(editingScheduleModal.checkOutCloseTime || '16:00')}
                  onChange={(e) =>
                    setEditingScheduleModal({
                      ...editingScheduleModal,
                      checkOutCloseTime: e.target.value,
                    })
                  }
                  className="w-full px-3 py-2 rounded-xl ringo-input font-mono-nums"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingScheduleModal(null)}
                className="px-4 py-2 rounded-xl border border-[#E5E7EB] cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="button"
                onClick={handleSaveScheduleEditInline}
                className="px-5 py-2 rounded-xl ringo-btn-crimson font-bold cursor-pointer"
              >
                حفظ التعديلات
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
