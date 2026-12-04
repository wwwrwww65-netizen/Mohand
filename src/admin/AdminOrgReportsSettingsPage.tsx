import React, { useCallback, useEffect, useState } from 'react';
import { Bell, CheckCheck, Loader2, Plus, Save } from 'lucide-react';
import { apiRequest } from '../lib/api.ts';
import { ARABIC_LABELS, ROLE_PERMISSIONS } from '../shared/business-rules.ts';
import type { ReportSummary, SystemPolicySettings, UserRole } from '../shared/types.ts';
import { Modal, ReportResultView, StatusText, ThemeSwitcher } from '../components/CommonUI.tsx';

interface RefData {
  teams: Array<{ id: number; name: string; areaName: string; status: string }>;
  supervisors: Array<{ id: number; name: string; phone: string; teamId: number | null; status: string }>;
  distributors: Array<{ id: number; name: string; phone: string | null; areaName: string; supervisorId: number | null; status: string }>;
  settings: SystemPolicySettings;
}

export function AdminDistributorsPage({
  refData,
  onRefresh,
}: {
  refData: RefData;
  onRefresh: () => void;
}) {
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [areaName, setAreaName] = useState('');
  const [supervisorId, setSupervisorId] = useState('');
  const [saving, setSaving] = useState(false);

  const handleAdd = async () => {
    if (!name.trim() || !areaName.trim()) return;
    setSaving(true);
    try {
      await apiRequest('/api/distributors', {
        method: 'POST',
        body: {
          name,
          phone,
          areaName,
          supervisorId: supervisorId ? Number(supervisorId) : null,
        },
      });
      setName('');
      setPhone('');
      setAreaName('');
      setSupervisorId('');
      onRefresh();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4 text-xs">
      <div className="p-4 rounded-2xl ringo-card grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
        <input
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="اسم الموزع *"
          className="px-3.5 py-2.5 min-h-[42px] rounded-xl ringo-input"
        />
        <input
          type="tel"
          dir="ltr"
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          placeholder="الهاتف (اختياري)"
          className="px-3.5 py-2.5 min-h-[42px] rounded-xl ringo-input text-left"
        />
        <input
          type="text"
          value={areaName}
          onChange={(e) => setAreaName(e.target.value)}
          placeholder="المنطقة / المربع *"
          className="px-3.5 py-2.5 min-h-[42px] rounded-xl ringo-input"
        />
        <select
          value={supervisorId}
          onChange={(e) => setSupervisorId(e.target.value)}
          className="px-3.5 py-2.5 min-h-[42px] rounded-xl ringo-input"
        >
          <option value="">المشرف المسؤول</option>
          {refData.supervisors.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
        <button
          type="button"
          disabled={saving}
          onClick={handleAdd}
          className="sm:col-span-2 lg:col-span-1 inline-flex items-center justify-center gap-1.5 px-4 py-2.5 min-h-[42px] rounded-xl ringo-btn-crimson font-bold cursor-pointer"
        >
          <Plus className="w-4 h-4" /> إضافة موزع
        </button>
      </div>

      {/* Mobile Cards */}
      <div className="md:hidden space-y-2.5">
        {refData.distributors.map((d) => (
          <div key={d.id} className="p-4 rounded-2xl ringo-card space-y-2.5">
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="font-bold text-sm text-[#171214] dark:text-[#F6F3EE]">{d.name}</div>
                <div className="text-[11px] text-stone-500 mt-0.5">{d.areaName}</div>
              </div>
              <StatusText tone={d.status === 'ACTIVE' ? 'success' : 'neutral'} label={d.status === 'ACTIVE' ? 'نشط' : 'موقوف'} />
            </div>
            <div className="grid grid-cols-2 gap-2 pt-2 border-t border-stone-200/70 dark:border-white/[0.06] text-[11px]">
              <div>
                <span className="text-stone-400 block">الهاتف</span>
                <span className="font-mono-nums text-stone-600 dark:text-stone-300" dir="ltr">{d.phone || '—'}</span>
              </div>
              <div>
                <span className="text-stone-400 block">المشرف</span>
                <span className="font-semibold text-stone-700 dark:text-stone-200">
                  {refData.supervisors.find((s) => s.id === d.supervisorId)?.name || '—'}
                </span>
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Desktop Table */}
      <div className="hidden md:block overflow-x-auto rounded-2xl ringo-card">
        <table className="w-full text-right">
          <thead className="bg-[#F5F2EC] dark:bg-white/[0.04] text-stone-600 dark:text-stone-300 border-b border-stone-200/80 dark:border-white/[0.08]">
            <tr>
              <th className="py-3.5 px-4 font-bold">اسم الموزع</th>
              <th className="py-3.5 px-4 font-bold">الهاتف</th>
              <th className="py-3.5 px-4 font-bold">المنطقة</th>
              <th className="py-3.5 px-4 font-bold">المشرف</th>
              <th className="py-3.5 px-4 font-bold">الحالة</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-stone-100 dark:divide-white/[0.06]">
            {refData.distributors.map((d) => (
              <tr key={d.id} className="hover:bg-[#C69214]/[0.04] dark:hover:bg-white/[0.025] transition-colors">
                <td className="py-3 px-4 font-bold text-[#171214] dark:text-[#F6F3EE]">{d.name}</td>
                <td className="py-3 px-4 font-mono-nums" dir="ltr">{d.phone || '—'}</td>
                <td className="py-3 px-4">{d.areaName}</td>
                <td className="py-3 px-4">
                  {refData.supervisors.find((s) => s.id === d.supervisorId)?.name || '—'}
                </td>
                <td className="py-3 px-4">
                  <StatusText tone={d.status === 'ACTIVE' ? 'success' : 'neutral'} label={d.status === 'ACTIVE' ? 'نشط' : 'موقوف'} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function AdminTeamsSupervisorsPage({
  refData,
  onRefresh,
}: {
  refData: RefData;
  onRefresh: () => void;
}) {
  const [teamName, setTeamName] = useState('');
  const [teamArea, setTeamArea] = useState('');
  const [supName, setSupName] = useState('');
  const [supPhone, setSupPhone] = useState('');
  const [supTeam, setSupTeam] = useState('');

  const addTeam = async () => {
    if (!teamName.trim() || !teamArea.trim()) return;
    await apiRequest('/api/teams', { method: 'POST', body: { name: teamName, areaName: teamArea } });
    setTeamName('');
    setTeamArea('');
    onRefresh();
  };

  const addSup = async () => {
    if (!supName.trim() || !supPhone.trim()) return;
    await apiRequest('/api/supervisors', {
      method: 'POST',
      body: { name: supName, phone: supPhone, teamId: supTeam ? Number(supTeam) : null },
    });
    setSupName('');
    setSupPhone('');
    setSupTeam('');
    onRefresh();
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 text-xs">
      {/* Teams */}
      <div className="space-y-3">
        <h3 className="text-sm font-extrabold text-[#171214] dark:text-[#F6F3EE]">الفرق والمناطق التشغيلية</h3>
        <div className="p-4 rounded-2xl ringo-card grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <input
            type="text"
            value={teamName}
            onChange={(e) => setTeamName(e.target.value)}
            placeholder="اسم الفريق *"
            className="px-3.5 py-2.5 min-h-[42px] rounded-xl ringo-input"
          />
          <input
            type="text"
            value={teamArea}
            onChange={(e) => setTeamArea(e.target.value)}
            placeholder="المنطقة التشغيلية *"
            className="px-3.5 py-2.5 min-h-[42px] rounded-xl ringo-input"
          />
          <button
            type="button"
            onClick={addTeam}
            className="px-4 py-2.5 min-h-[42px] rounded-xl ringo-btn-crimson font-bold cursor-pointer"
          >
            إضافة فريق
          </button>
        </div>
        <div className="rounded-2xl ringo-card divide-y divide-stone-100 dark:divide-white/[0.06]">
          {refData.teams.map((t) => (
            <div key={t.id} className="p-4 flex items-center justify-between gap-3">
              <div>
                <div className="font-bold text-sm text-[#171214] dark:text-[#F6F3EE]">{t.name}</div>
                <div className="text-stone-500 mt-0.5">{t.areaName}</div>
              </div>
              <StatusText tone="success" label="نشط" />
            </div>
          ))}
        </div>
      </div>

      {/* Supervisors */}
      <div className="space-y-3">
        <h3 className="text-sm font-extrabold text-[#171214] dark:text-[#F6F3EE]">المشرفون الميدانيون</h3>
        <div className="p-4 rounded-2xl ringo-card grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <input
            type="text"
            value={supName}
            onChange={(e) => setSupName(e.target.value)}
            placeholder="اسم المشرف *"
            className="px-3.5 py-2.5 min-h-[42px] rounded-xl ringo-input"
          />
          <input
            type="tel"
            dir="ltr"
            value={supPhone}
            onChange={(e) => setSupPhone(e.target.value)}
            placeholder="رقم الهاتف *"
            className="px-3.5 py-2.5 min-h-[42px] rounded-xl ringo-input text-left"
          />
          <select
            value={supTeam}
            onChange={(e) => setSupTeam(e.target.value)}
            className="px-3.5 py-2.5 min-h-[42px] rounded-xl ringo-input"
          >
            <option value="">الفريق المرتبط</option>
            {refData.teams.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={addSup}
            className="px-4 py-2.5 min-h-[42px] rounded-xl ringo-btn-crimson font-bold cursor-pointer"
          >
            إضافة مشرف
          </button>
        </div>
        <div className="rounded-2xl ringo-card divide-y divide-stone-100 dark:divide-white/[0.06]">
          {refData.supervisors.map((s) => (
            <div key={s.id} className="p-4 flex items-center justify-between gap-3">
              <div>
                <div className="font-bold text-sm text-[#171214] dark:text-[#F6F3EE]">{s.name}</div>
                <div className="text-stone-500 font-mono-nums mt-0.5" dir="ltr">
                  {s.phone}
                </div>
              </div>
              <span className="text-stone-500 font-semibold">
                {refData.teams.find((t) => t.id === s.teamId)?.name || '—'}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export function AdminReportsPage({ refData }: { refData: RefData }) {
  const today = new Date().toISOString().slice(0, 10);
  const [promotersList, setPromotersList] = useState<Array<{ id: number; fullName: string }>>([]);
  const [reportType, setReportType] = useState('COMPREHENSIVE');
  const [activePreset, setActivePreset] = useState<'daily' | 'weekly' | 'monthly' | 'custom'>('daily');
  const [dateFrom, setDateFrom] = useState(today);
  const [dateTo, setDateTo] = useState(today);
  const [promoterId, setPromoterId] = useState('');
  const [areaText, setAreaText] = useState('');
  const [availabilitySource, setAvailabilitySource] = useState('');
  const [distributorId, setDistributorId] = useState('');
  const [report, setReport] = useState<ReportSummary | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    apiRequest<{ promoters: Array<{ id: number; fullName: string }> }>('/api/promoters')
      .then((r) => setPromotersList(r.promoters))
      .catch(() => {});
  }, []);

  const generate = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<{ report: ReportSummary }>('/api/reports/preview', {
        method: 'POST',
        body: {
          reportType,
          dateFrom,
          dateTo,
          promoterId: promoterId ? Number(promoterId) : null,
          areaText: areaText || null,
          availabilitySource: availabilitySource || null,
          distributorId: distributorId ? Number(distributorId) : null,
        },
      });
      setReport(res.report);
    } finally {
      setLoading(false);
    }
  }, [reportType, dateFrom, dateTo, promoterId, areaText, availabilitySource, distributorId]);

  useEffect(() => {
    generate();
  }, [generate]);

  const setRangePreset = (preset: 'daily' | 'weekly' | 'monthly', days: number) => {
    const end = new Date();
    const start = new Date();
    start.setDate(end.getDate() - days);
    setActivePreset(preset);
    setDateFrom(start.toISOString().slice(0, 10));
    setDateTo(end.toISOString().slice(0, 10));
  };

  return (
    <div className="space-y-4">
      <div className="p-4 rounded-2xl ringo-card space-y-3.5 text-xs no-print">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="flex items-center gap-1 p-1 rounded-xl ringo-seg overflow-x-auto no-scrollbar">
            {[
              ['COMPREHENSIVE', 'التقرير الشامل'],
              ['INITIAL', 'المسح الأولي'],
              ['RESCAN', 'إعادة المسح'],
            ].map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setReportType(id)}
                className={`flex-1 sm:flex-none px-3.5 py-2 min-h-[38px] rounded-lg font-bold whitespace-nowrap cursor-pointer transition-all ${
                  reportType === id
                    ? 'bg-white dark:bg-[#22181B] text-[#B91C2E] dark:text-[#E5B84B] shadow-xs'
                    : 'text-stone-600 dark:text-stone-400'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-3 sm:flex items-center gap-1.5">
            {(
              [
                ['daily', 'يومي', 0],
                ['weekly', 'أسبوعي', 6],
                ['monthly', 'شهري', 29],
              ] as const
            ).map(([key, label, days]) => (
              <button
                key={key}
                type="button"
                onClick={() => setRangePreset(key, days)}
                className={`px-3.5 py-2 min-h-[38px] rounded-xl font-bold cursor-pointer transition-all ${
                  activePreset === key
                    ? 'ringo-btn-gold'
                    : 'border border-stone-200/90 dark:border-white/[0.11] text-stone-600 dark:text-stone-300 hover:bg-stone-50 dark:hover:bg-white/[0.04]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
          <div>
            <label className="block text-[10px] font-bold text-stone-400 mb-1">من تاريخ</label>
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => {
                setActivePreset('custom');
                setDateFrom(e.target.value);
              }}
              className="w-full px-3 py-2 min-h-[42px] rounded-xl ringo-input"
            />
          </div>
          <div>
            <label className="block text-[10px] font-bold text-stone-400 mb-1">إلى تاريخ</label>
            <input
              type="date"
              value={dateTo}
              onChange={(e) => {
                setActivePreset('custom');
                setDateTo(e.target.value);
              }}
              className="w-full px-3 py-2 min-h-[42px] rounded-xl ringo-input"
            />
          </div>
          <div>
            <label className="block text-[10px] font-bold text-stone-400 mb-1">المروج</label>
            <select
              value={promoterId}
              onChange={(e) => setPromoterId(e.target.value)}
              className="w-full px-3 py-2 min-h-[42px] rounded-xl ringo-input"
            >
              <option value="">جميع المروجين</option>
              {promotersList.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.fullName}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[10px] font-bold text-stone-400 mb-1">الموزع</label>
            <select
              value={distributorId}
              onChange={(e) => setDistributorId(e.target.value)}
              className="w-full px-3 py-2 min-h-[42px] rounded-xl ringo-input"
            >
              <option value="">كل الموزعين</option>
              {refData.distributors.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[10px] font-bold text-stone-400 mb-1">مصدر التوفر</label>
            <select
              value={availabilitySource}
              onChange={(e) => setAvailabilitySource(e.target.value)}
              className="w-full px-3 py-2 min-h-[42px] rounded-xl ringo-input"
            >
              <option value="">كل المصادر</option>
              <option value="COMPANY_DISTRIBUTOR">موزع الشركة</option>
              <option value="OTHER_SOURCE">جهة أخرى</option>
            </select>
          </div>
          <div>
            <label className="block text-[10px] font-bold text-stone-400 mb-1">المنطقة</label>
            <input
              type="text"
              value={areaText}
              onChange={(e) => setAreaText(e.target.value)}
              placeholder="تصفية بالمنطقة..."
              className="w-full px-3 py-2 min-h-[42px] rounded-xl ringo-input"
            />
          </div>
        </div>
      </div>

      {loading ? (
        <div className="py-16 flex justify-center rounded-2xl ringo-card">
          <Loader2 className="w-6 h-6 animate-spin text-[#C69214]" />
        </div>
      ) : report ? (
        <ReportResultView report={report} />
      ) : null}
    </div>
  );
}

export function AdminUsersRolesPage() {
  const [usersList, setUsersList] = useState<Array<Record<string, unknown>>>([]);
  const [showAdd, setShowAdd] = useState(false);
  const [form, setForm] = useState({ fullName: '', email: '', phone: '', password: '', role: 'ADMIN' });
  const [msg, setMsg] = useState<string | null>(null);

  const load = useCallback(async () => {
    const res = await apiRequest<{ users: Array<Record<string, unknown>> }>('/api/users');
    setUsersList(res.users);
  }, []);

  useEffect(() => {
    load().catch(() => {});
  }, [load]);

  const createAdmin = async () => {
    try {
      await apiRequest('/api/users', { method: 'POST', body: form });
      setMsg('تم إنشاء حساب المستخدم الإداري بنجاح');
      setShowAdd(false);
      setForm({ fullName: '', email: '', phone: '', password: '', role: 'ADMIN' });
      await load();
    } catch (e) {
      setMsg((e as Error).message);
    }
  };

  return (
    <div className="space-y-4 text-xs">
      {msg && (
        <div className="p-3 rounded-xl bg-[#C69214]/10 dark:bg-[#E5B84B]/12 border border-[#C69214]/30 dark:border-[#E5B84B]/30 text-[#8A6106] dark:text-[#F4D37A] flex justify-between">
          <span>{msg}</span>
          <button type="button" onClick={() => setMsg(null)} className="underline cursor-pointer">
            إغلاق
          </button>
        </div>
      )}

      <div className="p-4 rounded-2xl ringo-card flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <p className="text-stone-500 dark:text-stone-400">
          تُطبق جميع صلاحيات الأدوار (RBAC) على خادم API وقاعدة البيانات وليس في الواجهة فقط.
        </p>
        <button
          type="button"
          onClick={() => setShowAdd(true)}
          className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 min-h-[42px] rounded-xl ringo-btn-crimson font-bold cursor-pointer shrink-0"
        >
          <Plus className="w-4 h-4" /> إضافة مستخدم إداري
        </button>
      </div>

      {/* Mobile Cards */}
      <div className="md:hidden space-y-2.5">
        {usersList.map((u) => (
          <div key={String(u.id)} className="p-4 rounded-2xl ringo-card space-y-2">
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="font-bold text-sm text-[#171214] dark:text-[#F6F3EE]">{String(u.fullName)}</div>
                <div className="text-[11px] font-mono-nums text-stone-500 mt-0.5" dir="ltr">
                  {String(u.email || u.phone || '—')}
                </div>
              </div>
              <StatusText
                tone={u.accountStatus === 'ACTIVE' ? 'success' : 'danger'}
                label={u.accountStatus === 'ACTIVE' ? 'نشط' : 'معطل'}
              />
            </div>
            <div className="pt-2 border-t border-stone-200/70 dark:border-white/[0.06] text-[11px] font-semibold text-[#9E1224] dark:text-[#F4D37A]">
              {ARABIC_LABELS.roles[u.role as UserRole] || String(u.role)}
            </div>
          </div>
        ))}
      </div>

      {/* Desktop Table */}
      <div className="hidden md:block overflow-x-auto rounded-2xl ringo-card">
        <table className="w-full text-right">
          <thead className="bg-[#F5F2EC] dark:bg-white/[0.04] text-stone-600 dark:text-stone-300 border-b border-stone-200/80 dark:border-white/[0.08]">
            <tr>
              <th className="py-3.5 px-4 font-bold">الاسم</th>
              <th className="py-3.5 px-4 font-bold">البريد / الهاتف</th>
              <th className="py-3.5 px-4 font-bold">الدور الوظيفي</th>
              <th className="py-3.5 px-4 font-bold">الحالة</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-stone-100 dark:divide-white/[0.06]">
            {usersList.map((u) => (
              <tr key={String(u.id)} className="hover:bg-[#C69214]/[0.04] dark:hover:bg-white/[0.025] transition-colors">
                <td className="py-3 px-4 font-bold text-[#171214] dark:text-[#F6F3EE]">{String(u.fullName)}</td>
                <td className="py-3 px-4 font-mono-nums" dir="ltr">
                  {String(u.email || u.phone || '—')}
                </td>
                <td className="py-3 px-4">{ARABIC_LABELS.roles[u.role as UserRole] || String(u.role)}</td>
                <td className="py-3 px-4">
                  <StatusText
                    tone={u.accountStatus === 'ACTIVE' ? 'success' : 'danger'}
                    label={u.accountStatus === 'ACTIVE' ? 'نشط' : 'معطل'}
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* RBAC Matrix */}
      <div className="p-4 rounded-2xl ringo-card">
        <h4 className="font-extrabold text-[#171214] dark:text-[#F6F3EE] mb-3">مصفوفة صلاحيات الأدوار المعتمدة</h4>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {(Object.keys(ROLE_PERMISSIONS) as UserRole[]).map((role) => (
            <div key={role} className="p-3.5 rounded-xl bg-[#FAF8F4] dark:bg-white/[0.03] border border-stone-200/80 dark:border-white/[0.08]">
              <div className="font-bold text-[#9E1224] dark:text-[#F4D37A] mb-1.5">
                {ARABIC_LABELS.roles[role]} ({role})
              </div>
              <div className="text-[11px] text-stone-600 dark:text-stone-400 leading-5">
                {ROLE_PERMISSIONS[role].join(' · ')}
              </div>
            </div>
          ))}
        </div>
      </div>

      <Modal open={showAdd} onClose={() => setShowAdd(false)} title="إضافة مستخدم إداري">
        <div className="space-y-3">
          <input
            type="text"
            value={form.fullName}
            onChange={(e) => setForm({ ...form, fullName: e.target.value })}
            placeholder="الاسم الكامل *"
            className="w-full px-3.5 py-2.5 min-h-[42px] rounded-xl ringo-input"
          />
          <input
            type="email"
            dir="ltr"
            value={form.email}
            onChange={(e) => setForm({ ...form, email: e.target.value })}
            placeholder="البريد الإلكتروني"
            className="w-full px-3.5 py-2.5 min-h-[42px] rounded-xl ringo-input text-left"
          />
          <input
            type="tel"
            dir="ltr"
            value={form.phone}
            onChange={(e) => setForm({ ...form, phone: e.target.value })}
            placeholder="رقم الهاتف"
            className="w-full px-3.5 py-2.5 min-h-[42px] rounded-xl ringo-input text-left"
          />
          <input
            type="password"
            value={form.password}
            onChange={(e) => setForm({ ...form, password: e.target.value })}
            placeholder="كلمة المرور *"
            className="w-full px-3.5 py-2.5 min-h-[42px] rounded-xl ringo-input"
          />
          <select
            value={form.role}
            onChange={(e) => setForm({ ...form, role: e.target.value })}
            className="w-full px-3.5 py-2.5 min-h-[42px] rounded-xl ringo-input"
          >
            <option value="ADMIN">مسؤول إدارة (Admin)</option>
            <option value="SUPERVISOR">مشرف ميداني (Supervisor)</option>
            <option value="AUDITOR">مراجع ومدقق (Auditor)</option>
            <option value="SUPER_ADMIN">مدير النظام الأعلى (Super Admin)</option>
          </select>
          <div className="flex flex-col-reverse sm:flex-row justify-end gap-2 pt-2">
            <button type="button" onClick={() => setShowAdd(false)} className="px-4 py-2.5 min-h-[42px] rounded-xl border border-stone-200/90 dark:border-white/[0.11] font-semibold cursor-pointer">
              إلغاء
            </button>
            <button type="button" onClick={createAdmin} className="px-5 py-2.5 min-h-[42px] rounded-xl ringo-btn-crimson font-bold cursor-pointer">
              إنشاء الحساب
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

export function AdminNotificationsPage() {
  const [list, setList] = useState<Array<Record<string, unknown>>>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<{ notifications: Array<Record<string, unknown>> }>(
        '/api/notifications',
      );
      setList(res.notifications);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const markAll = async () => {
    await apiRequest('/api/notifications/read-all', { method: 'POST', body: {} });
    await load();
  };

  return (
    <div className="space-y-4 text-xs">
      <div className="flex flex-wrap justify-between items-center gap-2">
        <span className="text-stone-500">إشعارات الدوام والمسح والتكليفات</span>
        <button
          type="button"
          onClick={markAll}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[40px] rounded-xl border border-stone-200/90 dark:border-white/[0.11] font-bold hover:bg-stone-50 dark:hover:bg-white/[0.04] cursor-pointer"
        >
          <CheckCheck className="w-4 h-4 text-[#C69214]" /> تحديد الكل كمقروء
        </button>
      </div>
      <div className="rounded-2xl ringo-card divide-y divide-stone-100 dark:divide-white/[0.06]">
        {loading ? (
          <div className="py-12 flex justify-center">
            <Loader2 className="w-6 h-6 animate-spin text-[#C69214]" />
          </div>
        ) : list.length === 0 ? (
          <div className="py-12 text-center text-stone-500">لا توجد إشعارات حالياً</div>
        ) : (
          list.map((n) => (
            <div key={String(n.id)} className={`p-4 flex flex-col sm:flex-row sm:items-start justify-between gap-2.5 ${!n.readAt ? 'bg-[#C69214]/[0.06] dark:bg-[#E5B84B]/[0.07]' : ''}`}>
              <div className="flex items-start gap-3">
                <Bell className="w-4 h-4 text-[#C69214] mt-0.5 shrink-0" />
                <div>
                  <div className="font-bold text-[#171214] dark:text-[#F6F3EE]">{String(n.title)}</div>
                  <div className="text-stone-600 dark:text-stone-300 mt-0.5 leading-5">{String(n.body)}</div>
                </div>
              </div>
              <span className="font-mono-nums text-[11px] text-stone-400 whitespace-nowrap self-end sm:self-start">
                {new Date(String(n.createdAt)).toLocaleString('ar-YE')}
              </span>
            </div>
          ))
        )}
      </div>
    </div>
  );
}

export function AdminAuditLogsPage() {
  const [logs, setLogs] = useState<Array<Record<string, unknown>>>([]);
  const [entityType, setEntityType] = useState('');
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const q = entityType ? `?entityType=${entityType}` : '';
      const res = await apiRequest<{ logs: Array<Record<string, unknown>> }>(`/api/audit-logs${q}`);
      setLogs(res.logs);
    } finally {
      setLoading(false);
    }
  }, [entityType]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <div className="space-y-4 text-xs">
      <div className="p-4 rounded-2xl ringo-card flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <p className="text-stone-500">سجل تدقيق دائم غير قابل للحذف لجميع التعديلات الإدارية والحساسة.</p>
        <select
          value={entityType}
          onChange={(e) => setEntityType(e.target.value)}
          className="px-3.5 py-2.5 min-h-[42px] rounded-xl ringo-input sm:w-48"
        >
          <option value="">كل الكيانات</option>
          <option value="promoter">المروجون</option>
          <option value="attendance">الحضور والدوام</option>
          <option value="outlet">المنافذ</option>
          <option value="delegation">التكليفات</option>
          <option value="scan_visit">عمليات المسح</option>
          <option value="settings">الإعدادات</option>
        </select>
      </div>

      {/* Mobile Cards */}
      <div className="md:hidden space-y-2.5">
        {loading ? (
          <div className="py-12 flex justify-center rounded-2xl ringo-card">
            <Loader2 className="w-6 h-6 animate-spin text-[#C69214]" />
          </div>
        ) : logs.length === 0 ? (
          <div className="py-12 text-center text-stone-500 rounded-2xl ringo-card">
            لا توجد سجلات تدقيق مطابقة
          </div>
        ) : (
          logs.map((l) => (
            <div key={String(l.id)} className="p-4 rounded-2xl ringo-card space-y-2">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="font-bold text-[#171214] dark:text-[#F6F3EE]">{String(l.actorName)}</div>
                  <div className="text-[11px] text-stone-400">{String(l.actorRole)}</div>
                </div>
                <span className="font-mono-nums font-bold text-[11px] text-[#B91C2E] dark:text-[#E5B84B]">
                  {String(l.action)}
                </span>
              </div>
              <div className="text-[11px] text-stone-600 dark:text-stone-300 pt-2 border-t border-stone-200/70 dark:border-white/[0.06] space-y-1">
                <div>
                  الكيان: <span className="font-mono-nums font-semibold">{String(l.entityType)} #{String(l.entityId)}</span>
                </div>
                <div>التفاصيل: {String(l.reason || '—')}</div>
                <div className="font-mono-nums text-stone-400">
                  {new Date(String(l.createdAt)).toLocaleString('ar-YE')}
                </div>
              </div>
            </div>
          ))
        )}
      </div>

      {/* Desktop Table */}
      <div className="hidden md:block overflow-x-auto rounded-2xl ringo-card">
        {loading ? (
          <div className="py-12 flex justify-center">
            <Loader2 className="w-6 h-6 animate-spin text-[#C69214]" />
          </div>
        ) : (
          <table className="w-full text-right">
            <thead className="bg-[#F5F2EC] dark:bg-white/[0.04] text-stone-600 dark:text-stone-300 border-b border-stone-200/80 dark:border-white/[0.08]">
              <tr>
                <th className="py-3.5 px-3 font-bold">المنفذ والدور</th>
                <th className="py-3.5 px-3 font-bold">الإجراء</th>
                <th className="py-3.5 px-3 font-bold">الكيان</th>
                <th className="py-3.5 px-3 font-bold">السبب / التفاصيل</th>
                <th className="py-3.5 px-3 font-bold">الوقت</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100 dark:divide-white/[0.06]">
              {logs.map((l) => (
                <tr key={String(l.id)} className="hover:bg-[#C69214]/[0.04] dark:hover:bg-white/[0.025] transition-colors">
                  <td className="py-3 px-3">
                    <div className="font-bold text-[#171214] dark:text-[#F6F3EE]">{String(l.actorName)}</div>
                    <div className="text-[11px] text-stone-500">{String(l.actorRole)}</div>
                  </td>
                  <td className="py-3 px-3 font-mono-nums font-bold text-[#B91C2E] dark:text-[#E5B84B]">
                    {String(l.action)}
                  </td>
                  <td className="py-3 px-3 font-mono-nums">
                    {String(l.entityType)} #{String(l.entityId)}
                  </td>
                  <td className="py-3 px-3 text-stone-600 dark:text-stone-300">
                    {String(l.reason || '—')}
                  </td>
                  <td className="py-3 px-3 font-mono-nums text-stone-500 whitespace-nowrap">
                    {new Date(String(l.createdAt)).toLocaleString('ar-YE')}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}

export function AdminSettingsPage({
  refData,
  onRefresh,
}: {
  refData: RefData;
  onRefresh: () => void;
}) {
  const [form, setForm] = useState<SystemPolicySettings>(refData.settings);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  useEffect(() => {
    setForm(refData.settings);
  }, [refData.settings]);

  const handleSave = async () => {
    setSaving(true);
    setMsg(null);
    try {
      await apiRequest('/api/settings', { method: 'PATCH', body: form });
      setMsg('تم حفظ إعدادات وسياسات النظام وتوثيق التعديل في سجل التدقيق');
      onRefresh();
    } catch (e) {
      setMsg((e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-3xl space-y-5 text-xs">
      {msg && (
        <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 font-semibold">
          {msg}
        </div>
      )}

      <div className="p-4 sm:p-5 rounded-2xl ringo-card space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3.5 border-b border-stone-200/80 dark:border-white/[0.08]">
          <div>
            <h3 className="text-sm font-extrabold text-[#171214] dark:text-[#F6F3EE]">المظهر واللغة</h3>
            <p className="text-stone-500 mt-0.5">نهاري / ليلي / تلقائي حسب الجهاز</p>
          </div>
          <ThemeSwitcher />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div>
            <label className="block font-bold text-stone-600 dark:text-stone-300 mb-1.5">المنطقة الزمنية التشغيلية</label>
            <select
              value={form.timezone}
              onChange={(e) => setForm({ ...form, timezone: e.target.value })}
              className="w-full px-3.5 py-2.5 min-h-[42px] rounded-xl ringo-input"
            >
              <option value="Asia/Aden">Asia/Aden (توقيت اليمن — صنعاء UTC+3)</option>
              <option value="Asia/Riyadh">Asia/Riyadh (توقيت الرياض UTC+3)</option>
              <option value="Asia/Baghdad">Asia/Baghdad (توقيت بغداد UTC+3)</option>
              <option value="Africa/Cairo">Africa/Cairo (توقيت القاهرة UTC+2)</option>
              <option value="Asia/Dubai">Asia/Dubai (توقيت دبي UTC+4)</option>
              <option value="Asia/Amman">Asia/Amman (توقيت عمّان UTC+3)</option>
            </select>
          </div>
          <div>
            <label className="block font-bold text-stone-600 dark:text-stone-300 mb-1.5">سياسة الحضور دون اتصال (Offline)</label>
            <select
              value={form.offlineAttendancePolicy}
              onChange={(e) =>
                setForm({
                  ...form,
                  offlineAttendancePolicy: e.target.value as 'PENDING_VERIFICATION' | 'BLOCK_OFFLINE',
                })
              }
              className="w-full px-3.5 py-2.5 min-h-[42px] rounded-xl ringo-input"
            >
              <option value="PENDING_VERIFICATION">
                تسجيل كحدث «بانتظار تحقق الإدارة» (موصى به)
              </option>
              <option value="BLOCK_OFFLINE">منع الحضور دون اتصال بالخادم</option>
            </select>
          </div>
          <div>
            <label className="block font-bold text-stone-600 dark:text-stone-300 mb-1.5">حد نصف اليوم (%)</label>
            <input
              type="number"
              min={10}
              max={95}
              value={form.halfDayThreshold}
              onChange={(e) => setForm({ ...form, halfDayThreshold: Number(e.target.value) })}
              className="w-full px-3.5 py-2.5 min-h-[42px] rounded-xl ringo-input"
            />
          </div>
          <div>
            <label className="block font-bold text-stone-600 dark:text-stone-300 mb-1.5">حد الدوام الكامل (%)</label>
            <input
              type="number"
              min={50}
              max={150}
              value={form.fullDayThreshold}
              onChange={(e) => setForm({ ...form, fullDayThreshold: Number(e.target.value) })}
              className="w-full px-3.5 py-2.5 min-h-[42px] rounded-xl ringo-input"
            />
          </div>
        </div>

        <div className="space-y-2.5 pt-2">
          <label className="flex items-start gap-3 p-3.5 rounded-xl bg-[#FAF8F4] dark:bg-white/[0.03] border border-stone-200/80 dark:border-white/[0.08] cursor-pointer">
            <input
              type="checkbox"
              checked={form.allowGalleryUpload}
              onChange={(e) => setForm({ ...form, allowGalleryUpload: e.target.checked })}
              className="mt-0.5 w-4 h-4 accent-[#B91C2E]"
            />
            <span className="leading-5">
              السماح باختيار صورة إثبات الزيارة من المعرض (<code>allow_gallery_upload</code> — معطل افتراضياً لفرض التصوير المباشر من الكاميرا)
            </span>
          </label>
          <label className="flex items-start gap-3 p-3.5 rounded-xl bg-[#FAF8F4] dark:bg-white/[0.03] border border-stone-200/80 dark:border-white/[0.08] cursor-pointer">
            <input
              type="checkbox"
              checked={form.allowNoNotesShortcut}
              onChange={(e) => setForm({ ...form, allowNoNotesShortcut: e.target.checked })}
              className="mt-0.5 w-4 h-4 accent-[#B91C2E]"
            />
            <span className="leading-5">إتاحة زر اختيار «لا توجد ملاحظات» في حقل الملاحظات الإلزامي</span>
          </label>
        </div>

        <div className="pt-3 border-t border-stone-200/80 dark:border-white/[0.08] flex justify-end">
          <button
            type="button"
            disabled={saving}
            onClick={handleSave}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-5 py-2.5 min-h-[44px] rounded-xl ringo-btn-crimson font-bold cursor-pointer"
          >
            <Save className="w-4 h-4" />
            {saving ? 'جاري الحفظ...' : 'حفظ الإعدادات'}
          </button>
        </div>
      </div>
    </div>
  );
}
