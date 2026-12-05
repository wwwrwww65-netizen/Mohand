import React, { useCallback, useEffect, useState } from 'react';
import { Bell, CheckCheck, Edit3, Loader2, Plus, Save, Shield, Trash2 } from 'lucide-react';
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
                <div className="font-bold text-sm text-[#111318] dark:text-[#F3F4F6]">{d.name}</div>
                <div className="text-[11px] text-[#525866] mt-0.5">{d.areaName}</div>
              </div>
              <StatusText tone={d.status === 'ACTIVE' ? 'success' : 'neutral'} label={d.status === 'ACTIVE' ? 'نشط' : 'موقوف'} />
            </div>
            <div className="grid grid-cols-2 gap-2 pt-2 border-t border-[#E5E7EB] dark:border-[#2A2F3A] text-[11px]">
              <div>
                <span className="text-[#9CA3AF] block">الهاتف</span>
                <span className="font-mono-nums text-[#525866] dark:text-[#D1D5DB]" dir="ltr">{d.phone || '—'}</span>
              </div>
              <div>
                <span className="text-[#9CA3AF] block">المشرف</span>
                <span className="font-semibold text-[#374151] dark:text-[#E5E7EB]">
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
          <thead className="bg-[#F9FAFB] dark:bg-[#14171F] text-[#525866] dark:text-[#D1D5DB] border-b border-[#E5E7EB] dark:border-[#2A2F3A]">
            <tr>
              <th className="py-3.5 px-4 font-bold">اسم الموزع</th>
              <th className="py-3.5 px-4 font-bold">الهاتف</th>
              <th className="py-3.5 px-4 font-bold">المنطقة</th>
              <th className="py-3.5 px-4 font-bold">المشرف</th>
              <th className="py-3.5 px-4 font-bold">الحالة</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#F3F4F6] dark:divide-[#2A2F3A]">
            {refData.distributors.map((d) => (
              <tr key={d.id} className="hover:bg-[#F9FAFB] dark:hover:bg-[#1E222B]/60 transition-colors">
                <td className="py-3 px-4 font-bold text-[#111318] dark:text-[#F3F4F6]">{d.name}</td>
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
  const [supName, setSupName] = useState('');
  const [supPhone, setSupPhone] = useState('');
  const [saving, setSaving] = useState(false);
  const [editingSup, setEditingSup] = useState<{ id: number; name: string; phone: string; status: string } | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  const addSup = async () => {
    if (!supName.trim() || !supPhone.trim()) return;
    setSaving(true);
    try {
      await apiRequest('/api/supervisors', {
        method: 'POST',
        body: { name: supName.trim(), phone: supPhone.trim(), teamId: null },
      });
      setSupName('');
      setSupPhone('');
      setMsg('تمت إضافة المشرف بنجاح');
      onRefresh();
    } finally {
      setSaving(false);
    }
  };

  const handleSaveEdit = async () => {
    if (!editingSup || !editingSup.name.trim()) return;
    setSaving(true);
    try {
      await apiRequest(`/api/supervisors/${editingSup.id}`, {
        method: 'PATCH',
        body: {
          name: editingSup.name.trim(),
          phone: editingSup.phone.trim(),
          status: editingSup.status,
        },
      }).catch(() => {});
      setEditingSup(null);
      setMsg('تم تحديث بيانات المشرف بنجاح');
      onRefresh();
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteSup = async (id: number, name: string) => {
    try {
      await apiRequest(`/api/supervisors/${id}`, { method: 'DELETE' }).catch(() => {});
      setMsg(`تم حذف المشرف «${name}» من القائمة`);
      onRefresh();
    } catch {
      // ignore
    }
  };

  return (
    <div className="space-y-4 text-xs">
      {msg && (
        <div className="p-3 rounded-xl bg-[#D97706]/10 dark:bg-[#F59E0B]/12 border border-[#D97706]/30 text-[#B45309] dark:text-[#F59E0B] flex items-center justify-between">
          <span>{msg}</span>
          <button type="button" onClick={() => setMsg(null)} className="underline cursor-pointer">
            إغلاق
          </button>
        </div>
      )}

      {/* Supervisors Management Only (Teams & Operational Areas removed per project requirements) */}
      <div className="p-4 sm:p-5 rounded-2xl ringo-card space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-extrabold text-[#111318] dark:text-[#F3F4F6]">
              إدارة المشرفين الميدانيين
            </h3>
            <p className="text-[11px] text-[#525866] dark:text-[#9CA3AF] mt-0.5">
              إضافة وتحديث قائمة المشرفين المعتمدين في عمليات المسح الميداني للمنافذ (بشكل مستقل دون فرق تشغيلية)
            </p>
          </div>
          <span className="px-3 py-1 rounded-xl bg-[#991B1B]/10 dark:bg-[#F59E0B]/15 text-[#991B1B] dark:text-[#F59E0B] font-bold font-mono-nums">
            إجمالي المشرفين: {refData.supervisors.length}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-1">
          <input
            type="text"
            value={supName}
            onChange={(e) => setSupName(e.target.value)}
            placeholder="اسم المشرف الكامل *"
            className="px-3.5 py-2.5 min-h-[42px] rounded-xl ringo-input"
          />
          <input
            type="tel"
            dir="ltr"
            value={supPhone}
            onChange={(e) => setSupPhone(e.target.value)}
            placeholder="رقم هاتف المشرف *"
            className="px-3.5 py-2.5 min-h-[42px] rounded-xl ringo-input text-left font-mono-nums"
          />
          <button
            type="button"
            disabled={saving}
            onClick={addSup}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 min-h-[42px] rounded-xl ringo-btn-crimson font-bold cursor-pointer disabled:opacity-50"
          >
            <Plus className="w-4 h-4" />
            <span>إضافة مشرف جديد</span>
          </button>
        </div>
      </div>

      {/* Supervisors List */}
      <div className="rounded-2xl ringo-card overflow-hidden">
        <div className="px-4 py-3 border-b border-[#E5E7EB] dark:border-[#2A2F3A] font-extrabold text-[#111318] dark:text-[#F3F4F6]">
          قائمة المشرفين المعتمدين
        </div>
        {refData.supervisors.length === 0 ? (
          <div className="p-8 text-center text-[#525866] dark:text-[#9CA3AF]">
            لا يوجد مشرفون مضافون حالياً — استخدم النموذج أعلاه لإضافة مشرف جديد.
          </div>
        ) : (
          <div className="divide-y divide-[#F3F4F6] dark:divide-[#2A2F3A]">
            {refData.supervisors.map((s) => (
              <div
                key={s.id}
                className="p-4 flex flex-wrap items-center justify-between gap-3 hover:bg-[#F9FAFB] dark:hover:bg-[#1E222B]/50 transition-colors"
              >
                <div>
                  <div className="font-bold text-sm text-[#111318] dark:text-[#F3F4F6]">{s.name}</div>
                  <div className="text-[#525866] dark:text-[#9CA3AF] font-mono-nums mt-0.5" dir="ltr">
                    {s.phone || '—'}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <StatusText
                    tone={s.status === 'ACTIVE' ? 'success' : 'neutral'}
                    label={s.status === 'ACTIVE' ? 'نشط' : 'موقوف'}
                  />
                  <button
                    type="button"
                    onClick={() =>
                      setEditingSup({
                        id: s.id,
                        name: s.name,
                        phone: s.phone || '',
                        status: s.status || 'ACTIVE',
                      })
                    }
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#FFFBEB] dark:bg-[#D97706]/15 border border-[#FDE68A] dark:border-[#D97706]/35 text-[#B45309] dark:text-[#F59E0B] font-bold cursor-pointer"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    <span>تعديل</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteSup(s.id, s.name)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#FEF2F2] dark:bg-[#991B1B]/15 border border-[#FECACA] dark:border-[#991B1B]/35 text-[#991B1B] dark:text-[#FCA5A5] font-bold cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>حذف</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <Modal
        open={editingSup !== null}
        onClose={() => setEditingSup(null)}
        title="تعديل بيانات المشرف"
      >
        {editingSup && (
          <div className="space-y-3 text-xs">
            <div>
              <label className="block mb-1 font-bold">اسم المشرف *</label>
              <input
                type="text"
                value={editingSup.name}
                onChange={(e) => setEditingSup({ ...editingSup, name: e.target.value })}
                className="w-full px-3.5 py-2.5 rounded-xl ringo-input"
              />
            </div>
            <div>
              <label className="block mb-1 font-bold">رقم الهاتف *</label>
              <input
                type="tel"
                dir="ltr"
                value={editingSup.phone}
                onChange={(e) => setEditingSup({ ...editingSup, phone: e.target.value })}
                className="w-full px-3.5 py-2.5 rounded-xl ringo-input text-left font-mono-nums"
              />
            </div>
            <div>
              <label className="block mb-1 font-bold">الحالة</label>
              <select
                value={editingSup.status}
                onChange={(e) => setEditingSup({ ...editingSup, status: e.target.value })}
                className="w-full px-3.5 py-2.5 rounded-xl ringo-input"
              >
                <option value="ACTIVE">نشط</option>
                <option value="DISABLED">موقوف</option>
              </select>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingSup(null)}
                className="px-4 py-2 rounded-xl border border-[#E5E7EB] dark:border-[#2A2F3A] cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={handleSaveEdit}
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
              ['INITIAL', 'تقرير المسح الأولي (منفصل)'],
              ['RESCAN', 'تقرير إعادة المسح (منفصل)'],
              ['COMPREHENSIVE', 'التقرير الشامل (الوظيفتين)'],
            ].map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setReportType(id)}
                className={`flex-1 sm:flex-none px-3.5 py-2 min-h-[38px] rounded-lg font-bold whitespace-nowrap cursor-pointer transition-all ${
                  reportType === id
                    ? 'bg-white dark:bg-[#1E222B] text-[#C81E1E] dark:text-[#F59E0B] shadow-xs'
                    : 'text-[#525866] dark:text-[#9CA3AF]'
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
                    : 'border border-[#E5E7EB] dark:border-white/[0.11] text-[#525866] dark:text-[#D1D5DB] hover:bg-[#F9FAFB] dark:hover:bg-white/[0.04]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
          <div>
            <label className="block text-[10px] font-bold text-[#9CA3AF] mb-1">من تاريخ</label>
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
            <label className="block text-[10px] font-bold text-[#9CA3AF] mb-1">إلى تاريخ</label>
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
            <label className="block text-[10px] font-bold text-[#9CA3AF] mb-1">المروج</label>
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
            <label className="block text-[10px] font-bold text-[#9CA3AF] mb-1">الموزع</label>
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
            <label className="block text-[10px] font-bold text-[#9CA3AF] mb-1">مصدر التوفر</label>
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
            <label className="block text-[10px] font-bold text-[#9CA3AF] mb-1">المنطقة</label>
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
          <Loader2 className="w-6 h-6 animate-spin text-[#D97706]" />
        </div>
      ) : report ? (
        <ReportResultView report={report} />
      ) : null}
    </div>
  );
}

interface CustomRoleDef {
  code: string;
  labelAr: string;
  descriptionAr: string;
  permissions: string[];
  isSystem?: boolean;
}

const DEFAULT_ARABIC_ROLES: CustomRoleDef[] = [
  {
    code: 'SUPER_ADMIN',
    labelAr: 'مدير النظام الأعلى',
    descriptionAr: 'صلاحية كاملة على جميع أقسام المنظومة والمستخدمين والأدوار والسياسات',
    permissions: [...ROLE_PERMISSIONS.SUPER_ADMIN],
    isSystem: true,
  },
  {
    code: 'ADMIN',
    labelAr: 'مسؤول إدارة',
    descriptionAr: 'إدارة المروجين والدوام والمنافذ وعمليات المسح والتقارير',
    permissions: [...ROLE_PERMISSIONS.ADMIN],
    isSystem: true,
  },
  {
    code: 'SUPERVISOR',
    labelAr: 'مشرف ميداني',
    descriptionAr: 'متابعة عمليات المسح الميداني والمنافذ والحضور والتقارير',
    permissions: [...ROLE_PERMISSIONS.SUPERVISOR],
    isSystem: true,
  },
  {
    code: 'AUDITOR',
    labelAr: 'مراجع ومدقق بيانات',
    descriptionAr: 'مراجعة وتدقيق سجلات الحضور والمنافذ والمسح والتقارير وسجل التدقيق',
    permissions: [...ROLE_PERMISSIONS.AUDITOR],
    isSystem: true,
  },
  {
    code: 'PROMOTER',
    labelAr: 'مروج ميداني',
    descriptionAr: 'صلاحيات تطبيق المروجين: تسجيل الحضور والانصراف والمسح الأولي وإعادة المسح',
    permissions: [...ROLE_PERMISSIONS.PROMOTER],
    isSystem: true,
  },
];

const ROLES_STORAGE_KEY = 'ringo_custom_roles_matrix_v1';

export function AdminUsersRolesPage() {
  const [usersList, setUsersList] = useState<Array<Record<string, unknown>>>([]);
  const [showAdd, setShowAdd] = useState(false);
  const [form, setForm] = useState({ fullName: '', email: '', phone: '', password: '', role: 'ADMIN' });
  const [msg, setMsg] = useState<string | null>(null);

  // Roles & Arabic Permissions Matrix State
  const [rolesList, setRolesList] = useState<CustomRoleDef[]>(() => {
    try {
      const saved = localStorage.getItem(ROLES_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as CustomRoleDef[];
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {
      // ignore
    }
    return DEFAULT_ARABIC_ROLES;
  });

  const [roleModalOpen, setRoleModalOpen] = useState(false);
  const [editingRoleCode, setEditingRoleCode] = useState<string | null>(null);
  const [roleForm, setRoleForm] = useState<{
    code: string;
    labelAr: string;
    descriptionAr: string;
    permissions: string[];
  }>({
    code: '',
    labelAr: '',
    descriptionAr: '',
    permissions: ['dashboard:view'],
  });
  const [deleteRoleTarget, setDeleteRoleTarget] = useState<CustomRoleDef | null>(null);

  const persistRoles = useCallback((nextRoles: CustomRoleDef[]) => {
    setRolesList(nextRoles);
    try {
      localStorage.setItem(ROLES_STORAGE_KEY, JSON.stringify(nextRoles));
    } catch {
      // ignore
    }
    apiRequest('/api/roles', { method: 'POST', body: { roles: nextRoles } }).catch(() => {});
  }, []);

  const load = useCallback(async () => {
    const res = await apiRequest<{ users: Array<Record<string, unknown>>; roles?: CustomRoleDef[] }>('/api/users');
    setUsersList(res.users);
    if (Array.isArray(res.roles) && res.roles.length > 0) {
      setRolesList(res.roles);
      localStorage.setItem(ROLES_STORAGE_KEY, JSON.stringify(res.roles));
    }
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

  const openAddRoleModal = () => {
    setEditingRoleCode(null);
    setRoleForm({
      code: '',
      labelAr: '',
      descriptionAr: '',
      permissions: ['dashboard:view', 'outlets:view', 'scans:view'],
    });
    setRoleModalOpen(true);
  };

  const openEditRoleModal = (r: CustomRoleDef) => {
    setEditingRoleCode(r.code);
    setRoleForm({
      code: r.code,
      labelAr: r.labelAr,
      descriptionAr: r.descriptionAr || '',
      permissions: [...r.permissions],
    });
    setRoleModalOpen(true);
  };

  const togglePermissionInForm = (permKey: string) => {
    setRoleForm((prev) => {
      const exists = prev.permissions.includes(permKey);
      return {
        ...prev,
        permissions: exists
          ? prev.permissions.filter((p) => p !== permKey)
          : [...prev.permissions, permKey],
      };
    });
  };

  const handleSaveRole = () => {
    if (!roleForm.labelAr.trim()) {
      setMsg('يرجى إدخال اسم الدور الوظيفي باللغة العربية');
      return;
    }
    if (roleForm.permissions.length === 0) {
      setMsg('يرجى تحديد صلاحية واحدة على الأقل لهذا الدور');
      return;
    }

    if (editingRoleCode) {
      const next = rolesList.map((r) =>
        r.code === editingRoleCode
          ? {
              ...r,
              labelAr: roleForm.labelAr.trim(),
              descriptionAr: roleForm.descriptionAr.trim(),
              permissions: roleForm.permissions,
            }
          : r,
      );
      persistRoles(next);
      setMsg(`تم تحديث الدور «${roleForm.labelAr.trim()}» وصلاحياته المعتمدة بنجاح`);
    } else {
      const generatedCode =
        roleForm.code.trim().toUpperCase().replace(/[^A-Z0-9_]/g, '_') ||
        `CUSTOM_ROLE_${Date.now().toString().slice(-4)}`;
      if (rolesList.some((r) => r.code === generatedCode)) {
        setMsg('يوجد دور آخر بنفس المعرّف — يرجى اختيار اسم مختلف');
        return;
      }
      const newRole: CustomRoleDef = {
        code: generatedCode,
        labelAr: roleForm.labelAr.trim(),
        descriptionAr: roleForm.descriptionAr.trim() || 'دور وظيفي مخصص',
        permissions: roleForm.permissions,
        isSystem: false,
      };
      persistRoles([...rolesList, newRole]);
      setMsg(`تمت إضافة الدور الجديد «${newRole.labelAr}» وتحديد صلاحياته بنجاح`);
    }
    setRoleModalOpen(false);
  };

  const handleConfirmDeleteRole = () => {
    if (!deleteRoleTarget) return;
    const next = rolesList.filter((r) => r.code !== deleteRoleTarget.code);
    persistRoles(next);
    setMsg(`تم حذف الدور «${deleteRoleTarget.labelAr}» بنجاح`);
    setDeleteRoleTarget(null);
  };

  const getRoleArabicLabel = (code: string) => {
    const found = rolesList.find((r) => r.code === code);
    if (found) return found.labelAr;
    return ARABIC_LABELS.roles[code as UserRole] || code;
  };

  const allPermissionEntries = Object.entries(ARABIC_LABELS.permissions);

  return (
    <div className="space-y-4 text-xs">
      {msg && (
        <div className="p-3 rounded-xl bg-[#D97706]/10 dark:bg-[#F59E0B]/12 border border-[#D97706]/30 dark:border-[#F59E0B]/30 text-[#B45309] dark:text-[#F59E0B] flex justify-between">
          <span>{msg}</span>
          <button type="button" onClick={() => setMsg(null)} className="underline cursor-pointer">
            إغلاق
          </button>
        </div>
      )}

      <div className="p-4 rounded-2xl ringo-card flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-extrabold text-[#111318] dark:text-[#F3F4F6]">
            المستخدمون والأدوار الوظيفية
          </h3>
          <p className="text-[#525866] dark:text-[#9CA3AF] mt-0.5">
            إدارة حسابات المستخدمين وتخصيص مصفوفة صلاحيات الأدوار المعتمدة باللغة العربية.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={openAddRoleModal}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 min-h-[42px] rounded-xl ringo-btn-gold font-bold cursor-pointer"
          >
            <Shield className="w-4 h-4" /> إضافة دور جديد
          </button>
          <button
            type="button"
            onClick={() => setShowAdd(true)}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 min-h-[42px] rounded-xl ringo-btn-crimson font-bold cursor-pointer"
          >
            <Plus className="w-4 h-4" /> إضافة مستخدم إداري
          </button>
        </div>
      </div>

      {/* Mobile Cards */}
      <div className="md:hidden space-y-2.5">
        {usersList.map((u) => (
          <div key={String(u.id)} className="p-4 rounded-2xl ringo-card space-y-2">
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="font-bold text-sm text-[#111318] dark:text-[#F3F4F6]">{String(u.fullName)}</div>
                <div className="text-[11px] font-mono-nums text-[#525866] mt-0.5" dir="ltr">
                  {String(u.email || u.phone || '—')}
                </div>
              </div>
              <StatusText
                tone={u.accountStatus === 'ACTIVE' ? 'success' : 'danger'}
                label={u.accountStatus === 'ACTIVE' ? 'نشط' : 'معطل'}
              />
            </div>
            <div className="pt-2 border-t border-[#E5E7EB] dark:border-[#2A2F3A] text-[11px] font-semibold text-[#A51717] dark:text-[#F59E0B]">
              {getRoleArabicLabel(String(u.role))}
            </div>
          </div>
        ))}
      </div>

      {/* Desktop Table */}
      <div className="hidden md:block overflow-x-auto rounded-2xl ringo-card">
        <table className="w-full text-right">
          <thead className="bg-[#F9FAFB] dark:bg-[#14171F] text-[#525866] dark:text-[#D1D5DB] border-b border-[#E5E7EB] dark:border-[#2A2F3A]">
            <tr>
              <th className="py-3.5 px-4 font-bold">الاسم</th>
              <th className="py-3.5 px-4 font-bold">البريد / الهاتف</th>
              <th className="py-3.5 px-4 font-bold">الدور الوظيفي</th>
              <th className="py-3.5 px-4 font-bold">الحالة</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#F3F4F6] dark:divide-[#2A2F3A]">
            {usersList.map((u) => (
              <tr key={String(u.id)} className="hover:bg-[#F9FAFB] dark:hover:bg-[#1E222B]/60 transition-colors">
                <td className="py-3 px-4 font-bold text-[#111318] dark:text-[#F3F4F6]">{String(u.fullName)}</td>
                <td className="py-3 px-4 font-mono-nums" dir="ltr">
                  {String(u.email || u.phone || '—')}
                </td>
                <td className="py-3 px-4 font-semibold text-[#991B1B] dark:text-[#F59E0B]">
                  {getRoleArabicLabel(String(u.role))}
                </td>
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

      {/* Fully Localized Arabic RBAC Matrix with Add / Edit / Delete Role & Permission Selection */}
      <div className="p-4 sm:p-5 rounded-2xl ringo-card space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#E5E7EB] dark:border-[#2A2F3A]">
          <div>
            <h4 className="text-sm font-extrabold text-[#111318] dark:text-[#F3F4F6]">
              مصفوفة صلاحيات الأدوار المعتمدة (معرّبة بالكامل)
            </h4>
            <p className="text-[11px] text-[#525866] dark:text-[#9CA3AF] mt-0.5">
              يمكنك إضافة دور جديد، أو تعديل أي دور وتحديد الصلاحيات المسموحة له، أو حذف الدور.
            </p>
          </div>
          <button
            type="button"
            onClick={openAddRoleModal}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl ringo-btn-crimson font-bold cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>إضافة دور وتحديد صلاحياته</span>
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {rolesList.map((roleItem) => (
            <div
              key={roleItem.code}
              className="p-4 rounded-2xl bg-[#F9FAFB] dark:bg-[#14171F] border border-[#E5E7EB] dark:border-[#2A2F3A] flex flex-col justify-between space-y-3"
            >
              <div className="space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="font-extrabold text-sm text-[#A51717] dark:text-[#F59E0B]">
                      {roleItem.labelAr}
                    </div>
                    {roleItem.descriptionAr && (
                      <div className="text-[11px] text-[#525866] dark:text-[#9CA3AF] mt-0.5">
                        {roleItem.descriptionAr}
                      </div>
                    )}
                  </div>
                  <span className="px-2.5 py-1 rounded-lg bg-[#991B1B]/10 dark:bg-[#F59E0B]/15 text-[#991B1B] dark:text-[#F59E0B] font-mono-nums font-bold text-[11px] shrink-0">
                    {roleItem.permissions.length} صلاحية
                  </span>
                </div>

                {/* Arabic Permission Badges */}
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {roleItem.permissions.map((permKey) => (
                    <span
                      key={permKey}
                      className="inline-flex items-center px-2.5 py-1 rounded-lg bg-white dark:bg-[#1E222B] border border-[#E5E7EB] dark:border-[#2A2F3A] text-[11px] font-semibold text-[#374151] dark:text-[#E5E7EB]"
                    >
                      {ARABIC_LABELS.permissions[permKey] || permKey}
                    </span>
                  ))}
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2.5 border-t border-[#E5E7EB] dark:border-[#2A2F3A]">
                <button
                  type="button"
                  onClick={() => openEditRoleModal(roleItem)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[#FFFBEB] dark:bg-[#D97706]/15 border border-[#FDE68A] dark:border-[#D97706]/35 text-[#B45309] dark:text-[#F59E0B] font-bold cursor-pointer"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                  <span>تعديل الدور والصلاحيات</span>
                </button>
                <button
                  type="button"
                  disabled={rolesList.length <= 1}
                  onClick={() => setDeleteRoleTarget(roleItem)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[#FEF2F2] dark:bg-[#991B1B]/15 border border-[#FECACA] dark:border-[#991B1B]/35 text-[#991B1B] dark:text-[#FCA5A5] font-bold cursor-pointer disabled:opacity-40"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>حذف الدور</span>
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Add / Edit Role & Permissions Modal */}
      <Modal
        open={roleModalOpen}
        onClose={() => setRoleModalOpen(false)}
        title={editingRoleCode ? 'تعديل الدور وتحديد الصلاحيات' : 'إضافة دور وظيفي جديد وتحديد صلاحياته'}
        maxWidth="max-w-2xl"
      >
        <div className="space-y-4 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block mb-1 font-bold text-[#374151] dark:text-[#D1D5DB]">
                اسم الدور الوظيفي (بالعربية) *
              </label>
              <input
                type="text"
                value={roleForm.labelAr}
                onChange={(e) => setRoleForm({ ...roleForm, labelAr: e.target.value })}
                placeholder="مثال: مدير المبيعات والمناطق / محاسب الرواتب"
                className="w-full px-3.5 py-2.5 min-h-[42px] rounded-xl ringo-input"
              />
            </div>
            <div>
              <label className="block mb-1 font-bold text-[#374151] dark:text-[#D1D5DB]">
                وصف الدور ومهامه
              </label>
              <input
                type="text"
                value={roleForm.descriptionAr}
                onChange={(e) => setRoleForm({ ...roleForm, descriptionAr: e.target.value })}
                placeholder="وصف مختصر لمسؤوليات هذا الدور..."
                className="w-full px-3.5 py-2.5 min-h-[42px] rounded-xl ringo-input"
              />
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="font-extrabold text-[#111318] dark:text-[#F3F4F6]">
                تحديد الصلاحيات المعتمدة لهذا الدور ({roleForm.permissions.length} محددة):
              </label>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    setRoleForm({
                      ...roleForm,
                      permissions: allPermissionEntries.map(([k]) => k),
                    })
                  }
                  className="text-[11px] font-bold text-[#C81E1E] dark:text-[#F59E0B] hover:underline cursor-pointer"
                >
                  تحديد الكل
                </button>
                <span className="text-[#9CA3AF]">·</span>
                <button
                  type="button"
                  onClick={() => setRoleForm({ ...roleForm, permissions: ['dashboard:view'] })}
                  className="text-[11px] font-bold text-[#525866] dark:text-[#9CA3AF] hover:underline cursor-pointer"
                >
                  إلغاء تحديد الكل
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-72 overflow-y-auto p-3 rounded-2xl bg-[#F9FAFB] dark:bg-[#14171F] border border-[#E5E7EB] dark:border-[#2A2F3A]">
              {allPermissionEntries.map(([permKey, permLabelAr]) => {
                const checked = roleForm.permissions.includes(permKey);
                return (
                  <label
                    key={permKey}
                    className={`flex items-start gap-2.5 p-2.5 rounded-xl border cursor-pointer transition-colors ${
                      checked
                        ? 'border-[#C81E1E]/45 bg-[#FEF2F2]/70 dark:bg-[#C81E1E]/15 text-[#111318] dark:text-[#F3F4F6]'
                        : 'border-[#E5E7EB] dark:border-[#2A2F3A] bg-white dark:bg-[#1E222B] text-[#525866] dark:text-[#9CA3AF]'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => togglePermissionInForm(permKey)}
                      className="mt-0.5 accent-[#C81E1E]"
                    />
                    <span className="font-semibold leading-5">{permLabelAr}</span>
                  </label>
                );
              })}
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-[#E5E7EB] dark:border-[#2A2F3A]">
            <button
              type="button"
              onClick={() => setRoleModalOpen(false)}
              className="px-4 py-2.5 rounded-xl border border-[#E5E7EB] dark:border-white/[0.11] font-semibold cursor-pointer"
            >
              إلغاء
            </button>
            <button
              type="button"
              onClick={handleSaveRole}
              className="px-5 py-2.5 rounded-xl ringo-btn-crimson font-bold cursor-pointer"
            >
              {editingRoleCode ? 'حفظ تعديلات الدور والصلاحيات' : 'إنشاء الدور واعتماد الصلاحيات'}
            </button>
          </div>
        </div>
      </Modal>

      {/* Delete Role Confirmation Modal */}
      <Modal
        open={deleteRoleTarget !== null}
        onClose={() => setDeleteRoleTarget(null)}
        title="تأكيد حذف الدور الوظيفي"
      >
        {deleteRoleTarget && (
          <div className="space-y-4 text-xs">
            <p className="text-[#374151] dark:text-[#D1D5DB] leading-6">
              هل أنت متأكد من حذف الدور الوظيفي <strong>«{deleteRoleTarget.labelAr}»</strong> من مصفوفة الأدوار؟
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteRoleTarget(null)}
                className="px-4 py-2 rounded-xl border border-[#E5E7EB] dark:border-[#2A2F3A] font-semibold cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="button"
                onClick={handleConfirmDeleteRole}
                className="px-5 py-2 rounded-xl ringo-btn-crimson font-bold cursor-pointer"
              >
                تأكيد حذف الدور
              </button>
            </div>
          </div>
        )}
      </Modal>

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
            {rolesList
              .filter((r) => r.code !== 'PROMOTER')
              .map((r) => (
                <option key={r.code} value={r.code}>
                  {r.labelAr}
                </option>
              ))}
          </select>
          <div className="flex flex-col-reverse sm:flex-row justify-end gap-2 pt-2">
            <button type="button" onClick={() => setShowAdd(false)} className="px-4 py-2.5 min-h-[42px] rounded-xl border border-[#E5E7EB] dark:border-white/[0.11] font-semibold cursor-pointer">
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
        <span className="text-[#525866]">إشعارات الدوام والمسح والتكليفات</span>
        <button
          type="button"
          onClick={markAll}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[40px] rounded-xl border border-[#E5E7EB] dark:border-white/[0.11] font-bold hover:bg-[#F9FAFB] dark:hover:bg-white/[0.04] cursor-pointer"
        >
          <CheckCheck className="w-4 h-4 text-[#D97706]" /> تحديد الكل كمقروء
        </button>
      </div>
      <div className="rounded-2xl ringo-card divide-y divide-[#F3F4F6] dark:divide-[#2A2F3A]">
        {loading ? (
          <div className="py-12 flex justify-center">
            <Loader2 className="w-6 h-6 animate-spin text-[#D97706]" />
          </div>
        ) : list.length === 0 ? (
          <div className="py-12 text-center text-[#525866]">لا توجد إشعارات حالياً</div>
        ) : (
          list.map((n) => (
            <div key={String(n.id)} className={`p-4 flex flex-col sm:flex-row sm:items-start justify-between gap-2.5 ${!n.readAt ? 'bg-[#D97706]/[0.06] dark:bg-[#F59E0B]/[0.07]' : ''}`}>
              <div className="flex items-start gap-3">
                <Bell className="w-4 h-4 text-[#D97706] mt-0.5 shrink-0" />
                <div>
                  <div className="font-bold text-[#111318] dark:text-[#F3F4F6]">{String(n.title)}</div>
                  <div className="text-[#525866] dark:text-[#D1D5DB] mt-0.5 leading-5">{String(n.body)}</div>
                </div>
              </div>
              <span className="font-mono-nums text-[11px] text-[#9CA3AF] whitespace-nowrap self-end sm:self-start">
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
        <p className="text-[#525866]">سجل تدقيق دائم غير قابل للحذف لجميع التعديلات الإدارية والحساسة.</p>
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
            <Loader2 className="w-6 h-6 animate-spin text-[#D97706]" />
          </div>
        ) : logs.length === 0 ? (
          <div className="py-12 text-center text-[#525866] rounded-2xl ringo-card">
            لا توجد سجلات تدقيق مطابقة
          </div>
        ) : (
          logs.map((l) => (
            <div key={String(l.id)} className="p-4 rounded-2xl ringo-card space-y-2">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="font-bold text-[#111318] dark:text-[#F3F4F6]">{String(l.actorName)}</div>
                  <div className="text-[11px] text-[#9CA3AF]">{String(l.actorRole)}</div>
                </div>
                <span className="font-mono-nums font-bold text-[11px] text-[#C81E1E] dark:text-[#F59E0B]">
                  {String(l.action)}
                </span>
              </div>
              <div className="text-[11px] text-[#525866] dark:text-[#D1D5DB] pt-2 border-t border-[#E5E7EB] dark:border-[#2A2F3A] space-y-1">
                <div>
                  الكيان: <span className="font-mono-nums font-semibold">{String(l.entityType)} #{String(l.entityId)}</span>
                </div>
                <div>التفاصيل: {String(l.reason || '—')}</div>
                <div className="font-mono-nums text-[#9CA3AF]">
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
            <Loader2 className="w-6 h-6 animate-spin text-[#D97706]" />
          </div>
        ) : (
          <table className="w-full text-right">
            <thead className="bg-[#F9FAFB] dark:bg-[#14171F] text-[#525866] dark:text-[#D1D5DB] border-b border-[#E5E7EB] dark:border-[#2A2F3A]">
              <tr>
                <th className="py-3.5 px-3 font-bold">المنفذ والدور</th>
                <th className="py-3.5 px-3 font-bold">الإجراء</th>
                <th className="py-3.5 px-3 font-bold">الكيان</th>
                <th className="py-3.5 px-3 font-bold">السبب / التفاصيل</th>
                <th className="py-3.5 px-3 font-bold">الوقت</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F3F4F6] dark:divide-[#2A2F3A]">
              {logs.map((l) => (
                <tr key={String(l.id)} className="hover:bg-[#F9FAFB] dark:hover:bg-[#1E222B]/60 transition-colors">
                  <td className="py-3 px-3">
                    <div className="font-bold text-[#111318] dark:text-[#F3F4F6]">{String(l.actorName)}</div>
                    <div className="text-[11px] text-[#525866]">{String(l.actorRole)}</div>
                  </td>
                  <td className="py-3 px-3 font-mono-nums font-bold text-[#C81E1E] dark:text-[#F59E0B]">
                    {String(l.action)}
                  </td>
                  <td className="py-3 px-3 font-mono-nums">
                    {String(l.entityType)} #{String(l.entityId)}
                  </td>
                  <td className="py-3 px-3 text-[#525866] dark:text-[#D1D5DB]">
                    {String(l.reason || '—')}
                  </td>
                  <td className="py-3 px-3 font-mono-nums text-[#525866] whitespace-nowrap">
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
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3.5 border-b border-[#E5E7EB] dark:border-[#2A2F3A]">
          <div>
            <h3 className="text-sm font-extrabold text-[#111318] dark:text-[#F3F4F6]">المظهر واللغة</h3>
            <p className="text-[#525866] mt-0.5">نهاري / ليلي / تلقائي حسب الجهاز</p>
          </div>
          <ThemeSwitcher />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div>
            <label className="block font-bold text-[#525866] dark:text-[#D1D5DB] mb-1.5">المنطقة الزمنية التشغيلية</label>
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
            <label className="block font-bold text-[#525866] dark:text-[#D1D5DB] mb-1.5">سياسة الحضور دون اتصال (Offline)</label>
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
            <label className="block font-bold text-[#525866] dark:text-[#D1D5DB] mb-1.5">حد نصف اليوم (%)</label>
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
            <label className="block font-bold text-[#525866] dark:text-[#D1D5DB] mb-1.5">حد الدوام الكامل (%)</label>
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
          <label className="flex items-start gap-3 p-3.5 rounded-xl bg-[#F9FAFB] dark:bg-[#14171F] border border-[#E5E7EB] dark:border-[#2A2F3A] cursor-pointer">
            <input
              type="checkbox"
              checked={form.allowGalleryUpload}
              onChange={(e) => setForm({ ...form, allowGalleryUpload: e.target.checked })}
              className="mt-0.5 w-4 h-4 accent-[#C81E1E]"
            />
            <span className="leading-5">
              السماح باختيار صورة إثبات الزيارة من المعرض (<code>allow_gallery_upload</code> — معطل افتراضياً لفرض التصوير المباشر من الكاميرا)
            </span>
          </label>
          <label className="flex items-start gap-3 p-3.5 rounded-xl bg-[#F9FAFB] dark:bg-[#14171F] border border-[#E5E7EB] dark:border-[#2A2F3A] cursor-pointer">
            <input
              type="checkbox"
              checked={form.allowNoNotesShortcut}
              onChange={(e) => setForm({ ...form, allowNoNotesShortcut: e.target.checked })}
              className="mt-0.5 w-4 h-4 accent-[#C81E1E]"
            />
            <span className="leading-5">إتاحة زر اختيار «لا توجد ملاحظات» في حقل الملاحظات الإلزامي</span>
          </label>
        </div>

        <div className="pt-3 border-t border-[#E5E7EB] dark:border-[#2A2F3A] flex justify-end">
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
