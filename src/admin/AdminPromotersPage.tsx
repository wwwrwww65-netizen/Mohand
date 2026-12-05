import React, { useCallback, useEffect, useState } from 'react';
import {
  FileSpreadsheet,
  KeyRound,
  Loader2,
  LogOut,
  Plus,
  Search,
  ShieldAlert,
  UserCheck,
  UserX,
} from 'lucide-react';
import { apiRequest } from '../lib/api.ts';
import { exportPromotersToExcel } from '../lib/export-utils.ts';
import { ARABIC_LABELS } from '../shared/business-rules.ts';
import { Modal, StatusText } from '../components/CommonUI.tsx';

interface PromoterRow {
  id: number;
  fullName: string;
  phone: string;
  areaName: string;
  teamId: number | null;
  supervisorId: number | null;
  scheduleId: number | null;
  teamName: string;
  supervisorName: string;
  scheduleName: string;
  defaultTarget: number;
  defaultRescanTarget?: number;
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
  teams: Array<{ id: number; name: string }>;
  supervisors: Array<{ id: number; name: string }>;
  schedules: Array<{ id: number; name: string }>;
}

export function AdminPromotersPage({ refData }: { refData: RefData }) {
  const [list, setList] = useState<PromoterRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [teamFilter, setTeamFilter] = useState('');
  const [showCreate, setShowCreate] = useState(false);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [profile, setProfile] = useState<Record<string, unknown> | null>(null);
  const [profileTab, setProfileTab] = useState<string>('overview');
  const [actionMsg, setActionMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Create form state
  const [form, setForm] = useState({
    fullName: '',
    phone: '',
    password: '',
    attendancePassword: '',
    teamId: '',
    supervisorId: '',
    scheduleId: '',
    areaName: 'صنعاء — حدة والستين',
    defaultTarget: 20,
    defaultRescanTarget: 20,
    status: 'ACTIVE',
    adminNotes: '',
  });
  const [submitting, setSubmitting] = useState(false);

  // Reset password modal inside profile
  const [resetModal, setResetModal] = useState<'account' | 'attendance' | null>(null);
  const [newSecret, setNewSecret] = useState('');
  const [editInitialTarget, setEditInitialTarget] = useState<number>(20);
  const [editRescanTarget, setEditRescanTarget] = useState<number>(20);
  const [savingTargets, setSavingTargets] = useState(false);

  const loadPromoters = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<{ promoters: PromoterRow[] }>('/api/promoters');
      setList(res.promoters);
    } catch (e) {
      setErrorMsg((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadPromoters();
  }, [loadPromoters]);

  const loadProfile = async (id: number) => {
    setSelectedId(id);
    setProfileTab('overview');
    setProfile(null);
    try {
      const res = await apiRequest<Record<string, unknown>>(`/api/promoters/${id}`);
      setProfile(res);
      const pd = res.promoter as PromoterRow | undefined;
      if (pd) {
        setEditInitialTarget(Number(pd.defaultTarget ?? 20));
        setEditRescanTarget(Number(pd.defaultRescanTarget ?? pd.defaultTarget ?? 20));
      }
    } catch (e) {
      setErrorMsg((e as Error).message);
    }
  };

  const handleSavePromoterTargets = async (promoterId: number) => {
    setSavingTargets(true);
    setErrorMsg(null);
    try {
      await apiRequest(`/api/promoters/${promoterId}`, {
        method: 'PATCH',
        body: {
          defaultTarget: Math.max(1, Number(editInitialTarget) || 1),
          defaultRescanTarget: Math.max(1, Number(editRescanTarget) || 1),
          reason: 'تحديد عدد المنافذ المستقل للمسح الأولي وإعادة المسح من ملف المروج',
        },
      });
      setActionMsg('تم تحديث عدد منافذ المسح الأولي وإعادة المسح للمروج بنجاح');
      await Promise.all([loadPromoters(), loadProfile(promoterId)]);
    } catch (e) {
      setErrorMsg((e as Error).message);
    } finally {
      setSavingTargets(false);
    }
  };

  const handleCreate = async (keepOpen: boolean) => {
    setSubmitting(true);
    setErrorMsg(null);
    try {
      await apiRequest('/api/promoters', {
        method: 'POST',
        body: {
          ...form,
          teamId: form.teamId ? Number(form.teamId) : null,
          supervisorId: form.supervisorId ? Number(form.supervisorId) : null,
          scheduleId: form.scheduleId ? Number(form.scheduleId) : refData.schedules[0]?.id ?? null,
          defaultTarget: Number(form.defaultTarget) || 20,
          defaultRescanTarget: Number(form.defaultRescanTarget) || 20,
        },
      });
      setActionMsg(`تم إنشاء حساب المروج «${form.fullName}» بنجاح`);
      setForm({
        fullName: '',
        phone: '',
        password: '',
        attendancePassword: '',
        teamId: '',
        supervisorId: '',
        scheduleId: '',
        areaName: 'صنعاء — حدة والستين',
        defaultTarget: 20,
        defaultRescanTarget: 20,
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

  const handleToggleStatus = async (p: PromoterRow) => {
    const next = p.accountStatus === 'ACTIVE' ? 'DISABLED' : 'ACTIVE';
    try {
      await apiRequest(`/api/promoters/${p.id}/status`, {
        method: 'PATCH',
        body: { status: next, reason: next === 'DISABLED' ? 'تعطيل من لوحة الإدارة' : 'إعادة تفعيل' },
      });
      setActionMsg(next === 'DISABLED' ? 'تم تعطيل الحساب وإنهاء جلساته' : 'تم تفعيل الحساب');
      await loadPromoters();
      if (selectedId === p.id) await loadProfile(p.id);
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
      await loadProfile(selectedId);
    } catch (e) {
      setErrorMsg((e as Error).message);
    }
  };

  const handleRevokeSessions = async (id: number) => {
    try {
      await apiRequest(`/api/promoters/${id}/revoke-sessions`, { method: 'POST', body: {} });
      setActionMsg('تم إلغاء جميع جلسات الأجهزة النشطة للمروج');
      await loadProfile(id);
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
    if (teamFilter && String(p.teamId || '') !== teamFilter) return false;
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

      {/* Toolbar */}
      <div className="p-3.5 sm:p-4 rounded-2xl ringo-card flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 flex-1">
          <div className="col-span-2 sm:flex-1 sm:max-w-xs relative">
            <Search className="w-4 h-4 text-[#9CA3AF] absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              placeholder="بحث بالاسم أو الهاتف أو المنطقة..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="ringo-input w-full pr-10 pl-3 py-2.5 min-h-[42px] text-xs rounded-xl"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="ringo-input px-3 py-2.5 min-h-[42px] text-xs rounded-xl"
          >
            <option value="">كل الحالات</option>
            <option value="ACTIVE">نشط</option>
            <option value="DISABLED">معطل</option>
          </select>
          <select
            value={teamFilter}
            onChange={(e) => setTeamFilter(e.target.value)}
            className="ringo-input px-3 py-2.5 min-h-[42px] text-xs rounded-xl"
          >
            <option value="">كل الفرق</option>
            {refData.teams.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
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
            إضافة مروج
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
                لا يوجد مروجون مطابقون — اضغط على «إضافة مروج» للبدء.
              </div>
            ) : (
              filtered.map((p) => (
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
                  <div className="text-[11px] text-[#525866] dark:text-[#9CA3AF]">
                    {p.teamName} · {p.supervisorName} · {p.areaName}
                  </div>
                  <div className="flex items-center justify-between pt-2.5 border-t border-[#F3F4F6] dark:border-[#2A2F3A]">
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
                        الإنجاز: <strong className="text-[#111318] dark:text-white">{p.todayPercentage}%</strong> · هدف أولي: {p.defaultTarget} · إعادة: {p.defaultRescanTarget ?? p.defaultTarget}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => loadProfile(p.id)}
                      className="px-4 py-2 min-h-[40px] rounded-xl bg-[#C81E1E]/10 dark:bg-[#F59E0B]/15 text-[#C81E1E] dark:text-[#F59E0B] font-bold cursor-pointer"
                    >
                      فتح الملف
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>

          {/* Desktop Table View (md+) */}
          <div className="hidden md:block overflow-x-auto rounded-2xl ringo-card">
            <table className="w-full text-right text-xs">
              <thead className="bg-[#F9FAFB] dark:bg-[#14171F] text-[#525866] dark:text-[#D1D5DB] border-b border-[#E5E7EB] dark:border-[#2A2F3A]">
                <tr>
                  <th className="py-3.5 px-4 font-bold">المروج</th>
                  <th className="py-3.5 px-4 font-bold">الفريق والمشرف</th>
                  <th className="py-3.5 px-4 font-bold">حالة الحساب</th>
                  <th className="py-3.5 px-4 font-bold">حالة الدوام اليوم</th>
                  <th className="py-3.5 px-4 font-bold">إنجاز اليوم</th>
                  <th className="py-3.5 px-4 font-bold">آخر نشاط</th>
                  <th className="py-3.5 px-4 font-bold">إجراءات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F3F4F6] dark:divide-[#2A2F3A]">
                {filtered.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-12 text-center text-[#525866] dark:text-[#9CA3AF]">
                      لا يوجد مروجون مطابقون — اضغط على «إضافة مروج» لإنشاء أول حساب مروج ميداني.
                    </td>
                  </tr>
                ) : (
                  filtered.map((p) => (
                    <tr key={p.id} className="hover:bg-[#F9FAFB] dark:hover:bg-[#1E222B]/60 transition-colors">
                      <td className="py-3 px-4">
                        <div className="font-bold text-[#111318] dark:text-[#F3F4F6]">{p.fullName}</div>
                        <div className="text-[11px] font-mono-nums text-[#525866] dark:text-[#9CA3AF]" dir="ltr">
                          {p.phone}
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="text-[#111318] dark:text-[#E5E7EB]">{p.teamName}</div>
                        <div className="text-[11px] text-[#525866] dark:text-[#9CA3AF]">
                          {p.supervisorName} · {p.areaName}
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <StatusText
                          tone={p.accountStatus === 'ACTIVE' ? 'success' : 'danger'}
                          label={p.accountStatus === 'ACTIVE' ? 'نشط' : 'معطل'}
                        />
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
                          {p.todayPercentage}%
                        </div>
                        <div className="text-[11px] text-[#525866] dark:text-[#9CA3AF]">
                          أولي: {p.defaultTarget} · إعادة: {p.defaultRescanTarget ?? p.defaultTarget}
                        </div>
                      </td>
                      <td className="py-3 px-4 font-mono-nums text-[#525866] dark:text-[#9CA3AF] whitespace-nowrap">
                        {p.lastLoginAt ? new Date(p.lastLoginAt).toLocaleDateString('ar-YE') : 'لم يسجل بعد'}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => loadProfile(p.id)}
                          className="text-[#C81E1E] dark:text-[#F59E0B] font-bold hover:underline cursor-pointer"
                        >
                          فتح الملف
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </>
      )}

      {/* Create Promoter Modal */}
      <Modal open={showCreate} onClose={() => setShowCreate(false)} title="إضافة مروج ميداني جديد">
        <div className="space-y-4 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-[#374151] dark:text-[#D1D5DB] mb-1">
                الاسم الكامل *
              </label>
              <input
                type="text"
                value={form.fullName}
                onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                placeholder="مثال: أحمد محمد الشمري"
                className="w-full px-3 py-2 rounded-lg border border-[#E5E7EB] dark:border-white/[0.11] bg-white dark:bg-neutral-950 text-[#111318] dark:text-[#F3F4F6]"
              />
            </div>
            <div>
              <label className="block font-medium text-[#374151] dark:text-[#D1D5DB] mb-1">
                رقم الهاتف الفريد *
              </label>
              <input
                type="tel"
                dir="ltr"
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                placeholder="777123456"
                className="w-full px-3 py-2 rounded-lg border border-[#E5E7EB] dark:border-white/[0.11] bg-white dark:bg-neutral-950 text-[#111318] dark:text-[#F3F4F6] text-left"
              />
            </div>
            <div>
              <label className="block font-medium text-[#374151] dark:text-[#D1D5DB] mb-1">
                كلمة مرور الحساب الأولية *
              </label>
              <input
                type="password"
                value={form.password}
                onChange={(e) => setForm({ ...form, password: e.target.value })}
                placeholder="6 أحرف فأكثر"
                className="w-full px-3 py-2 rounded-lg border border-[#E5E7EB] dark:border-white/[0.11] bg-white dark:bg-neutral-950 text-[#111318] dark:text-[#F3F4F6]"
              />
            </div>
            <div>
              <label className="block font-medium text-[#374151] dark:text-[#D1D5DB] mb-1">
                كلمة مرور الحضور المستقلة *
              </label>
              <input
                type="password"
                value={form.attendancePassword}
                onChange={(e) => setForm({ ...form, attendancePassword: e.target.value })}
                placeholder="منفصلة عن كلمة مرور الحساب (4+ أحرف)"
                className="w-full px-3 py-2 rounded-lg border border-[#E5E7EB] dark:border-white/[0.11] bg-white dark:bg-neutral-950 text-[#111318] dark:text-[#F3F4F6]"
              />
            </div>
            <div>
              <label className="block font-medium text-[#374151] dark:text-[#D1D5DB] mb-1">
                الفريق
              </label>
              <select
                value={form.teamId}
                onChange={(e) => setForm({ ...form, teamId: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-[#E5E7EB] dark:border-white/[0.11] bg-white dark:bg-neutral-950 text-[#111318] dark:text-[#F3F4F6]"
              >
                <option value="">اختر الفريق</option>
                {refData.teams.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-medium text-[#374151] dark:text-[#D1D5DB] mb-1">
                المشرف المباشر
              </label>
              <select
                value={form.supervisorId}
                onChange={(e) => setForm({ ...form, supervisorId: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-[#E5E7EB] dark:border-white/[0.11] bg-white dark:bg-neutral-950 text-[#111318] dark:text-[#F3F4F6]"
              >
                <option value="">اختر المشرف</option>
                {refData.supervisors.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-medium text-[#374151] dark:text-[#D1D5DB] mb-1">
                جدول الدوام
              </label>
              <select
                value={form.scheduleId}
                onChange={(e) => setForm({ ...form, scheduleId: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-[#E5E7EB] dark:border-white/[0.11] bg-white dark:bg-neutral-950 text-[#111318] dark:text-[#F3F4F6]"
              >
                {refData.schedules.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-medium text-[#374151] dark:text-[#D1D5DB] mb-1">
                هدف المسح الأولي الافتراضي *
              </label>
              <input
                type="number"
                min={1}
                max={200}
                value={form.defaultTarget}
                onChange={(e) => setForm({ ...form, defaultTarget: Number(e.target.value) })}
                className="w-full px-3 py-2 rounded-lg border border-[#E5E7EB] dark:border-white/[0.11] bg-white dark:bg-neutral-950 text-[#111318] dark:text-[#F3F4F6]"
              />
            </div>
            <div>
              <label className="block font-medium text-[#374151] dark:text-[#D1D5DB] mb-1">
                هدف إعادة المسح الافتراضي *
              </label>
              <input
                type="number"
                min={1}
                max={200}
                value={form.defaultRescanTarget}
                onChange={(e) => setForm({ ...form, defaultRescanTarget: Number(e.target.value) })}
                className="w-full px-3 py-2 rounded-lg border border-[#E5E7EB] dark:border-white/[0.11] bg-white dark:bg-neutral-950 text-[#111318] dark:text-[#F3F4F6]"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block font-medium text-[#374151] dark:text-[#D1D5DB] mb-1">
                المنطقة / نطاق العمل *
              </label>
              <input
                type="text"
                value={form.areaName}
                onChange={(e) => setForm({ ...form, areaName: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-[#E5E7EB] dark:border-white/[0.11] bg-white dark:bg-neutral-950 text-[#111318] dark:text-[#F3F4F6]"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block font-medium text-[#374151] dark:text-[#D1D5DB] mb-1">
                ملاحظات إدارية
              </label>
              <textarea
                rows={2}
                value={form.adminNotes}
                onChange={(e) => setForm({ ...form, adminNotes: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-[#E5E7EB] dark:border-white/[0.11] bg-white dark:bg-neutral-950 text-[#111318] dark:text-[#F3F4F6]"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2 pt-3 border-t border-[#E5E7EB] dark:border-[#2A2F3A]">
            <button
              type="button"
              onClick={() => setShowCreate(false)}
              className="px-4 py-2 rounded-lg border border-[#E5E7EB] dark:border-white/[0.11] text-[#525866] dark:text-[#D1D5DB] cursor-pointer"
            >
              إلغاء
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={() => handleCreate(true)}
              className="px-4 py-2 rounded-lg border border-[#D97706] text-[#C81E1E] dark:text-[#F59E0B] font-semibold cursor-pointer disabled:opacity-50"
            >
              حفظ وإضافة مروج آخر
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={() => handleCreate(false)}
              className="px-4 py-2 rounded-lg ringo-btn-crimson font-semibold cursor-pointer disabled:opacity-50"
            >
              {submitting ? 'جاري الحفظ...' : 'حفظ وإنشاء الحساب'}
            </button>
          </div>
        </div>
      </Modal>

      {/* 9-Tab Promoter Profile Modal */}
      <Modal
        open={selectedId !== null}
        onClose={() => setSelectedId(null)}
        title={pDetail ? `ملف المروج — ${pDetail.fullName}` : 'جاري تحميل ملف المروج...'}
        maxWidth="max-w-4xl"
      >
        {!profile || !pDetail ? (
          <div className="py-12 flex justify-center">
            <Loader2 className="w-6 h-6 animate-spin text-[#D97706]" />
          </div>
        ) : (
          <div className="space-y-4 text-xs">
            {/* Profile Action Bar */}
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#E5E7EB] dark:border-[#2A2F3A]">
              <div>
                <div className="text-sm font-bold text-[#111318] dark:text-[#F3F4F6]">
                  {pDetail.fullName}
                </div>
                <div className="text-[#525866] dark:text-[#9CA3AF]">
                  <span dir="ltr" className="font-mono-nums">{pDetail.phone}</span> · {pDetail.teamName} · {pDetail.supervisorName}
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => handleToggleStatus(pDetail)}
                  className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg font-medium cursor-pointer ${
                    pDetail.accountStatus === 'ACTIVE'
                      ? 'bg-red-50 dark:bg-red-950/50 text-red-700 dark:text-red-400'
                      : 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-400'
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
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#E5E7EB] dark:border-white/[0.11] text-[#374151] dark:text-[#E5E7EB] cursor-pointer"
                >
                  <KeyRound className="w-3.5 h-3.5" /> إعادة كلمة المرور
                </button>
                <button
                  type="button"
                  onClick={() => setResetModal('attendance')}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#E5E7EB] dark:border-white/[0.11] text-[#374151] dark:text-[#E5E7EB] cursor-pointer"
                >
                  <ShieldAlert className="w-3.5 h-3.5" /> كلمة مرور الحضور
                </button>
                <button
                  type="button"
                  onClick={() => handleRevokeSessions(pDetail.id)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-amber-300 dark:border-amber-800 text-amber-700 dark:text-amber-400 cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" /> إلغاء الجلسات
                </button>
              </div>
            </div>

            {/* 9 Tabs */}
            <div className="flex flex-wrap gap-1 border-b border-[#E5E7EB] dark:border-[#2A2F3A] pb-2">
              {[
                ['overview', 'نظرة عامة'],
                ['account', 'بيانات الحساب'],
                ['attendance', 'الحضور والانصراف'],
                ['outlets', 'المنافذ المملوكة'],
                ['initial', 'المسح الأولي'],
                ['rescan', 'إعادة المسح'],
                ['delegations', 'التكليفات'],
                ['sessions', 'الأجهزة النشطة'],
                ['audits', 'سجل التعديلات'],
              ].map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setProfileTab(id)}
                  className={`px-3 py-1.5 rounded-lg font-medium cursor-pointer transition-colors ${
                    profileTab === id
                      ? 'ringo-btn-crimson'
                      : 'text-[#525866] dark:text-[#9CA3AF] hover:bg-slate-100 dark:hover:bg-neutral-800'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {profileTab === 'overview' && (
              <div className="space-y-4">
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                  <div className="p-3 rounded-xl bg-[#F9FAFB] dark:bg-[#14171F] border border-[#E5E7EB] dark:border-[#2A2F3A]">
                    <div className="text-[#525866]">المنافذ المملوكة</div>
                    <div className="text-xl font-bold mt-1 tabular-nums">
                      {(profile.ownedOutlets as unknown[]).length}
                    </div>
                  </div>
                  <div className="p-3 rounded-xl bg-[#F9FAFB] dark:bg-[#14171F] border border-[#E5E7EB] dark:border-[#2A2F3A]">
                    <div className="text-[#525866]">عمليات المسح الأولي</div>
                    <div className="text-xl font-bold mt-1 tabular-nums text-[#991B1B] dark:text-[#F59E0B]">
                      {(profile.initialScans as unknown[]).length}
                    </div>
                  </div>
                  <div className="p-3 rounded-xl bg-[#F9FAFB] dark:bg-[#14171F] border border-[#E5E7EB] dark:border-[#2A2F3A]">
                    <div className="text-[#525866]">عمليات إعادة المسح</div>
                    <div className="text-xl font-bold mt-1 tabular-nums text-[#15803D] dark:text-[#4ADE80]">
                      {(profile.rescanVisits as unknown[]).length}
                    </div>
                  </div>
                  <div className="p-3 rounded-xl bg-[#F9FAFB] dark:bg-[#14171F] border border-[#E5E7EB] dark:border-[#2A2F3A]">
                    <div className="text-[#525866]">منافذ المسح الأولي</div>
                    <div className="text-xl font-bold mt-1 tabular-nums text-[#991B1B] dark:text-[#FCA5A5]">
                      {pDetail.defaultTarget}
                    </div>
                  </div>
                  <div className="p-3 rounded-xl bg-[#F9FAFB] dark:bg-[#14171F] border border-[#E5E7EB] dark:border-[#2A2F3A]">
                    <div className="text-[#525866]">منافذ إعادة المسح</div>
                    <div className="text-xl font-bold mt-1 tabular-nums text-[#15803D] dark:text-[#4ADE80]">
                      {pDetail.defaultRescanTarget ?? pDetail.defaultTarget}
                    </div>
                  </div>
                </div>

                {/* Quick Independent Outlet Count Editor per Function */}
                <div className="p-4 rounded-xl bg-[#FFFBEB]/70 dark:bg-[#14171F] border border-[#FDE68A] dark:border-[#D97706]/30 space-y-3">
                  <div className="font-bold text-[#111318] dark:text-[#F3F4F6]">
                    تحديد عدد المنافذ المطلوبة لكل وظيفة على حدة (المسح الأولي وإعادة المسح)
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
                    <div>
                      <label className="block mb-1 font-bold text-[#991B1B] dark:text-[#FCA5A5]">
                        عدد منافذ المسح الأولي
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={500}
                        value={editInitialTarget}
                        onChange={(e) => setEditInitialTarget(Number(e.target.value))}
                        className="w-full px-3 py-2 rounded-lg border border-[#E5E7EB] dark:border-white/[0.11] bg-white dark:bg-neutral-950 font-mono-nums"
                      />
                    </div>
                    <div>
                      <label className="block mb-1 font-bold text-[#15803D] dark:text-[#4ADE80]">
                        عدد منافذ إعادة المسح
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={500}
                        value={editRescanTarget}
                        onChange={(e) => setEditRescanTarget(Number(e.target.value))}
                        className="w-full px-3 py-2 rounded-lg border border-[#E5E7EB] dark:border-white/[0.11] bg-white dark:bg-neutral-950 font-mono-nums"
                      />
                    </div>
                    <button
                      type="button"
                      disabled={savingTargets}
                      onClick={() => handleSavePromoterTargets(pDetail.id)}
                      className="px-4 py-2.5 rounded-lg ringo-btn-crimson font-bold cursor-pointer disabled:opacity-50"
                    >
                      {savingTargets ? 'جاري الحفظ...' : 'حفظ عدد المنافذ'}
                    </button>
                  </div>
                </div>
              </div>
            )}

            {profileTab === 'account' && (
              <div className="grid grid-cols-2 gap-3 p-4 rounded-xl bg-[#F9FAFB] dark:bg-[#14171F] border border-[#E5E7EB] dark:border-[#2A2F3A]">
                <div><span className="text-[#525866]">الاسم:</span> {pDetail.fullName}</div>
                <div><span className="text-[#525866]">الهاتف:</span> <span dir="ltr">{pDetail.phone}</span></div>
                <div><span className="text-[#525866]">الفريق:</span> {pDetail.teamName}</div>
                <div><span className="text-[#525866]">المشرف:</span> {pDetail.supervisorName}</div>
                <div><span className="text-[#525866]">جدول الدوام:</span> {pDetail.scheduleName}</div>
                <div><span className="text-[#525866]">المنطقة:</span> {pDetail.areaName}</div>
                <div><span className="text-[#525866]">هدف المسح الأولي:</span> <strong className="font-mono-nums">{pDetail.defaultTarget}</strong></div>
                <div><span className="text-[#525866]">هدف إعادة المسح:</span> <strong className="font-mono-nums">{pDetail.defaultRescanTarget ?? pDetail.defaultTarget}</strong></div>
                <div className="col-span-2"><span className="text-[#525866]">ملاحظات إدارية:</span> {pDetail.adminNotes || '—'}</div>
              </div>
            )}

            {profileTab === 'attendance' && (
              <div className="divide-y divide-[#F3F4F6] dark:divide-[#2A2F3A]">
                {(profile.attendance as Array<Record<string, unknown>>).length === 0 ? (
                  <p className="py-6 text-center text-[#525866]">لا توجد سجلات حضور بعد</p>
                ) : (
                  (profile.attendance as Array<Record<string, unknown>>).map((a) => (
                    <div key={String(a.id)} className="py-2.5 flex items-center justify-between">
                      <span className="font-mono-nums font-semibold">{String(a.workDate)}</span>
                      <span>{ARABIC_LABELS.checkInStatus[String(a.checkInStatus)] || String(a.checkInStatus)}</span>
                      <span className="font-mono-nums">{String(a.achievementPercentage)}%</span>
                      <span className="font-semibold">{ARABIC_LABELS.attendanceResult[String(a.attendanceResult)] || String(a.attendanceResult)}</span>
                    </div>
                  ))
                )}
              </div>
            )}

            {profileTab === 'outlets' && (
              <div className="divide-y divide-[#F3F4F6] dark:divide-[#2A2F3A]">
                {(profile.ownedOutlets as Array<Record<string, unknown>>).length === 0 ? (
                  <p className="py-6 text-center text-[#525866]">لا توجد منافذ مسجلة باسم هذا المروج</p>
                ) : (
                  (profile.ownedOutlets as Array<Record<string, unknown>>).map((o) => (
                    <div key={String(o.id)} className="py-2.5 flex items-center justify-between">
                      <div>
                        <span className="font-semibold">{String(o.currentName)}</span>
                        <span className="text-[#9CA3AF] mx-1.5">·</span>
                        <span className="text-[#525866]">{String(o.currentAreaText)}</span>
                      </div>
                      <span className="font-mono-nums text-[#525866]">{String(o.outletCode)}</span>
                    </div>
                  ))
                )}
              </div>
            )}

            {(profileTab === 'initial' || profileTab === 'rescan') && (
              <div className="divide-y divide-[#F3F4F6] dark:divide-[#2A2F3A]">
                {((profileTab === 'initial' ? profile.initialScans : profile.rescanVisits) as Array<Record<string, unknown>>).length === 0 ? (
                  <p className="py-6 text-center text-[#525866]">لا توجد عمليات مسجلة</p>
                ) : (
                  ((profileTab === 'initial' ? profile.initialScans : profile.rescanVisits) as Array<Record<string, unknown>>).map((v) => (
                    <div key={String(v.id)} className="py-2.5 flex items-center justify-between">
                      <div>
                        <span className="font-mono-nums font-semibold">{String(v.visitCode)}</span>
                        <span className="text-[#9CA3AF] mx-1.5">·</span>
                        <span>{String(v.areaText)}</span>
                      </div>
                      <span className="font-mono-nums text-[#525866]">{String(v.workDate)}</span>
                    </div>
                  ))
                )}
              </div>
            )}

            {profileTab === 'delegations' && (
              <div className="divide-y divide-[#F3F4F6] dark:divide-[#2A2F3A]">
                {(profile.delegations as Array<Record<string, unknown>>).length === 0 ? (
                  <p className="py-6 text-center text-[#525866]">لا توجد تكليفات مسندة لهذا المروج</p>
                ) : (
                  (profile.delegations as Array<Record<string, unknown>>).map((d) => (
                    <div key={String(d.id)} className="py-2.5 flex items-center justify-between">
                      <div>
                        <span className="font-mono-nums font-semibold">{String(d.delegationCode)}</span>
                        <span className="text-[#9CA3AF] mx-1.5">·</span>
                        <span>{String(d.reason)}</span>
                      </div>
                      <span>{ARABIC_LABELS.delegationStatus[String(d.status)] || String(d.status)}</span>
                    </div>
                  ))
                )}
              </div>
            )}

            {profileTab === 'sessions' && (
              <div className="divide-y divide-[#F3F4F6] dark:divide-[#2A2F3A]">
                {(profile.activeSessions as Array<Record<string, unknown>>).length === 0 ? (
                  <p className="py-6 text-center text-[#525866]">لا توجد جلسات نشطة حالياً</p>
                ) : (
                  (profile.activeSessions as Array<Record<string, unknown>>).map((s) => (
                    <div key={String(s.id)} className="py-2.5 flex items-center justify-between">
                      <span>{String(s.deviceName)} ({String(s.platform)})</span>
                      <span className="font-mono-nums text-[#525866]">
                        {new Date(String(s.lastSeenAt)).toLocaleString('ar-YE')}
                      </span>
                    </div>
                  ))
                )}
              </div>
            )}

            {profileTab === 'audits' && (
              <div className="divide-y divide-[#F3F4F6] dark:divide-[#2A2F3A]">
                {(profile.audits as Array<Record<string, unknown>>).length === 0 ? (
                  <p className="py-6 text-center text-[#525866]">لا توجد تعديلات مسجلة</p>
                ) : (
                  (profile.audits as Array<Record<string, unknown>>).map((a) => (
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
                  ))
                )}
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
    </div>
  );
}
