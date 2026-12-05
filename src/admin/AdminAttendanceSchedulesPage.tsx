import React, { useCallback, useEffect, useState } from 'react';
import { Calendar, FileSpreadsheet, Loader2, Pencil, Plus, ShieldCheck, Trash2 } from 'lucide-react';
import { apiRequest } from '../lib/api.ts';
import { exportAttendanceToExcel } from '../lib/export-utils.ts';
import { ARABIC_LABELS } from '../shared/business-rules.ts';
import { Modal, StatusText } from '../components/CommonUI.tsx';

interface AttendanceRow {
  recordId: number | null;
  promoterId: number;
  promoterName: string;
  phone: string;
  areaName: string;
  teamName: string;
  supervisorName: string;
  workDate: string;
  shiftStartTime: string;
  checkOutAvailableTime: string;
  checkOutCloseTime?: string;
  checkInAt: string | null;
  checkInMethod: string | null;
  checkInStatus: string;
  checkOutAt: string | null;
  checkOutMethod: string | null;
  attendanceResult: string;
  dailyTaskMode?: 'INITIAL' | 'RESCAN' | null;
  targetSnapshot: number;
  rescanTargetSnapshot?: number;
  initialCount: number;
  rescanCount: number;
  achievementCount: number;
  achievementPercentage: number;
  offlineSubmitted: boolean;
  adminNote: string | null;
}

export function AdminAttendancePage() {
  const [workDate, setWorkDate] = useState('');
  const [records, setRecords] = useState<AttendanceRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<AttendanceRow | null>(null);
  const [adjStatus, setAdjStatus] = useState('ON_TIME');
  const [adjResult, setAdjResult] = useState('EXCUSED_LEAVE');
  const [adjReason, setAdjReason] = useState('');
  const [msg, setMsg] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const q = workDate ? `?workDate=${workDate}` : '';
      const res = await apiRequest<{ workDate: string; records: AttendanceRow[] }>(
        `/api/attendance${q}`,
      );
      setWorkDate(res.workDate);
      setRecords(res.records);
    } catch (e) {
      setMsg((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [workDate]);

  useEffect(() => {
    load();
  }, [load]);

  const submitAdjustment = async () => {
    if (!selected) return;
    try {
      await apiRequest('/api/attendance/admin-adjustment', {
        method: 'POST',
        body: {
          promoterId: selected.promoterId,
          workDate: selected.workDate,
          checkInStatus: adjStatus,
          attendanceResult: adjResult,
          reason: adjReason,
        },
      });
      setMsg('تم حفظ المعالجة الإدارية الاستثنائية وتوثيقها في سجل التدقيق');
      setSelected(null);
      setAdjReason('');
      await load();
    } catch (e) {
      setMsg((e as Error).message);
    }
  };

  return (
    <div className="space-y-4">
      {msg && (
        <div className="p-3 rounded-xl bg-[#D97706]/10 dark:bg-[#F59E0B]/12 border border-[#D97706]/30 dark:border-[#F59E0B]/30 text-xs text-[#B45309] dark:text-[#F59E0B] flex justify-between">
          <span>{msg}</span>
          <button type="button" onClick={() => setMsg(null)} className="underline cursor-pointer">
            إغلاق
          </button>
        </div>
      )}

      <div className="p-3.5 sm:p-4 rounded-2xl ringo-card flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 flex-1 min-w-[200px]">
          <Calendar className="w-4 h-4 text-[#D97706] shrink-0" />
          <label className="text-xs font-semibold text-[#525866] dark:text-[#D1D5DB] whitespace-nowrap">
            تاريخ الدوام:
          </label>
          <input
            type="date"
            value={workDate}
            onChange={(e) => setWorkDate(e.target.value)}
            className="ringo-input px-3 py-2 min-h-[40px] text-xs rounded-xl flex-1 sm:flex-none"
          />
        </div>
        <button
          type="button"
          onClick={() => {
            exportAttendanceToExcel(workDate, records).catch((e) => setMsg((e as Error).message));
          }}
          className="ringo-btn-emerald inline-flex items-center justify-center gap-1.5 px-4 py-2.5 min-h-[42px] rounded-xl text-xs font-bold cursor-pointer w-full sm:w-auto"
        >
          <FileSpreadsheet className="w-4 h-4" />
          تصدير Excel منسّق
        </button>
      </div>

      {loading ? (
        <div className="py-12 flex justify-center rounded-2xl ringo-card">
          <Loader2 className="w-6 h-6 animate-spin text-[#D97706]" />
        </div>
      ) : (
        <>
          {/* Mobile Cards (< md) */}
          <div className="md:hidden space-y-3">
            {records.length === 0 ? (
              <div className="p-8 rounded-2xl ringo-card text-center text-xs text-[#525866]">
                لا توجد سجلات حضور لهذا التاريخ
              </div>
            ) : (
              records.map((r) => (
                <div key={r.promoterId} className="p-4 rounded-2xl ringo-card space-y-3 text-xs">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-display font-bold text-sm text-[#111318] dark:text-[#F3F4F6] truncate">
                        {r.promoterName}
                      </div>
                      <div className="text-[11px] text-[#525866]">
                        {r.teamName} · {r.supervisorName}
                      </div>
                    </div>
                    <StatusText
                      tone={
                        r.attendanceResult === 'FULL_DAY'
                          ? 'success'
                          : r.attendanceResult === 'HALF_DAY'
                            ? 'warning'
                            : r.attendanceResult === 'ABSENT'
                              ? 'danger'
                              : 'info'
                      }
                      label={ARABIC_LABELS.attendanceResult[r.attendanceResult] || r.attendanceResult}
                    />
                  </div>
                  <div className="grid grid-cols-3 gap-2 p-2.5 rounded-xl bg-[#F9FAFB] dark:bg-[#14171F] border border-[#E5E7EB] dark:border-[#2A2F3A] text-[11px] font-mono-nums text-center">
                    <div>
                      <div className="text-[10px] text-[#9CA3AF] font-sans">الحضور</div>
                      <div className="font-bold mt-0.5">
                        {r.checkInAt ? new Date(r.checkInAt).toLocaleTimeString('ar-YE') : '—'}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] text-[#9CA3AF] font-sans">
                        {r.dailyTaskMode === 'INITIAL'
                          ? 'مهمة: مسح أولي'
                          : r.dailyTaskMode === 'RESCAN'
                            ? 'مهمة: إعادة مسح'
                            : 'أولي / إعادة'}
                      </div>
                      <div className="font-bold text-[#991B1B] dark:text-[#F59E0B] mt-0.5">
                        {r.dailyTaskMode === 'INITIAL'
                          ? `${r.initialCount}/${r.targetSnapshot}`
                          : r.dailyTaskMode === 'RESCAN'
                            ? `${r.rescanCount}/${r.rescanTargetSnapshot ?? r.targetSnapshot}`
                            : `${r.initialCount}/${r.targetSnapshot} · ${r.rescanCount}/${r.rescanTargetSnapshot ?? r.targetSnapshot}`}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] text-[#9CA3AF] font-sans">المغادرة</div>
                      <div className="font-bold mt-0.5">
                        {r.checkOutAt ? new Date(r.checkOutAt).toLocaleTimeString('ar-YE') : '—'}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center justify-between pt-1">
                    <StatusText
                      tone={
                        r.checkInStatus === 'ON_TIME'
                          ? 'success'
                          : r.checkInStatus === 'LATE_IN_GRACE' || r.checkInStatus === 'PENDING_VERIFICATION'
                            ? 'warning'
                            : r.checkInStatus === 'ABSENT_AUTO'
                              ? 'danger'
                              : 'neutral'
                      }
                      label={ARABIC_LABELS.checkInStatus[r.checkInStatus] || r.checkInStatus}
                    />
                    <button
                      type="button"
                      onClick={() => {
                        setSelected(r);
                        setAdjStatus(r.checkInStatus === 'PENDING_VERIFICATION' ? 'ON_TIME' : r.checkInStatus);
                        setAdjResult(r.attendanceResult === 'PENDING' ? 'EXCUSED_LEAVE' : r.attendanceResult);
                      }}
                      className="px-3.5 py-2 min-h-[38px] rounded-xl bg-[#C81E1E]/10 dark:bg-[#F59E0B]/15 text-[#C81E1E] dark:text-[#F59E0B] font-bold cursor-pointer"
                    >
                      تفاصيل / استثناء
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>

          {/* Desktop Table (md+) */}
          <div className="hidden md:block overflow-x-auto rounded-2xl ringo-card">
            <table className="w-full text-right text-xs">
              <thead className="bg-[#F9FAFB] dark:bg-[#14171F] text-[#525866] dark:text-[#D1D5DB] border-b border-[#E5E7EB] dark:border-[#2A2F3A]">
                <tr>
                  <th className="py-3.5 px-3 font-bold">المروج</th>
                  <th className="py-3.5 px-3 font-bold">الحضور الفعلي</th>
                  <th className="py-3.5 px-3 font-bold">حالة الحضور</th>
                  <th className="py-3.5 px-3 font-bold">المسح الأولي / إعادة المسح (مستقلان)</th>
                  <th className="py-3.5 px-3 font-bold">النسبة</th>
                  <th className="py-3.5 px-3 font-bold">المغادرة</th>
                  <th className="py-3.5 px-3 font-bold">النتيجة</th>
                  <th className="py-3.5 px-3 font-bold">إجراء</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F3F4F6] dark:divide-[#2A2F3A]">
                {records.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-10 text-center text-[#525866]">
                      لا توجد سجلات حضور لهذا التاريخ
                    </td>
                  </tr>
                ) : (
                  records.map((r) => (
                    <tr key={r.promoterId} className="hover:bg-[#F9FAFB] dark:hover:bg-[#1E222B]/60">
                      <td className="py-3 px-3">
                        <div className="font-bold text-[#111318] dark:text-[#F3F4F6]">
                          {r.promoterName}
                        </div>
                        <div className="text-[11px] text-[#525866]">
                          {r.teamName} · {r.supervisorName}
                        </div>
                      </td>
                      <td className="py-3 px-3 font-mono-nums">
                        {r.checkInAt ? new Date(r.checkInAt).toLocaleTimeString('ar-YE') : '—'}
                        {r.offlineSubmitted && (
                          <div className="text-[10px] text-amber-600">مسجل دون اتصال</div>
                        )}
                      </td>
                      <td className="py-3 px-3">
                        <StatusText
                          tone={
                            r.checkInStatus === 'ON_TIME'
                              ? 'success'
                              : r.checkInStatus === 'LATE_IN_GRACE' || r.checkInStatus === 'PENDING_VERIFICATION'
                                ? 'warning'
                                : r.checkInStatus === 'ABSENT_AUTO'
                                  ? 'danger'
                                  : 'neutral'
                          }
                          label={ARABIC_LABELS.checkInStatus[r.checkInStatus] || r.checkInStatus}
                        />
                      </td>
                      <td className="py-3 px-3 font-mono-nums">
                        <div className="flex flex-col gap-0.5 text-[11px]">
                          {r.dailyTaskMode && (
                            <span
                              className={`font-sans font-bold text-[10px] ${
                                r.dailyTaskMode === 'INITIAL'
                                  ? 'text-[#991B1B] dark:text-[#F87171]'
                                  : 'text-[#15803D] dark:text-[#4ADE80]'
                              }`}
                            >
                              مهمة اليوم: {r.dailyTaskMode === 'INITIAL' ? 'مسح أولي فقط' : 'إعادة مسح فقط'}
                            </span>
                          )}
                          <span>
                            أولي: <strong className="text-[#991B1B] dark:text-[#F59E0B]">{r.initialCount}/{r.targetSnapshot}</strong>
                          </span>
                          <span>
                            إعادة: <strong className="text-[#15803D] dark:text-[#4ADE80]">{r.rescanCount}/{r.rescanTargetSnapshot ?? r.targetSnapshot}</strong>
                          </span>
                        </div>
                      </td>
                      <td className="py-3 px-3 font-mono-nums font-bold">{r.achievementPercentage}%</td>
                      <td className="py-3 px-3 font-mono-nums">
                        {r.checkOutAt ? new Date(r.checkOutAt).toLocaleTimeString('ar-YE') : '—'}
                      </td>
                      <td className="py-3 px-3">
                        <StatusText
                          tone={
                            r.attendanceResult === 'FULL_DAY'
                              ? 'success'
                              : r.attendanceResult === 'HALF_DAY'
                                ? 'warning'
                                : r.attendanceResult === 'ABSENT'
                                  ? 'danger'
                                  : 'info'
                          }
                          label={ARABIC_LABELS.attendanceResult[r.attendanceResult] || r.attendanceResult}
                        />
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => {
                            setSelected(r);
                            setAdjStatus(r.checkInStatus === 'PENDING_VERIFICATION' ? 'ON_TIME' : r.checkInStatus);
                            setAdjResult(r.attendanceResult === 'PENDING' ? 'EXCUSED_LEAVE' : r.attendanceResult);
                          }}
                          className="text-[#C81E1E] dark:text-[#F59E0B] font-bold hover:underline cursor-pointer"
                        >
                          تفاصيل / استثناء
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

      <Modal
        open={selected !== null}
        onClose={() => setSelected(null)}
        title={selected ? `تفاصيل دوام ${selected.promoterName} — ${selected.workDate}` : ''}
      >
        {selected && (
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-2 gap-3 p-4 rounded-xl bg-[#F9FAFB] dark:bg-[#14171F] border border-[#E5E7EB] dark:border-[#2A2F3A]">
              <div>بداية الدوام: <strong className="font-mono-nums">{selected.shiftStartTime}</strong></div>
              <div>
                بصمة المغادرة:{' '}
                <strong className="font-mono-nums">
                  {selected.checkOutAvailableTime} - {selected.checkOutCloseTime || '16:00'}
                </strong>
              </div>
              <div>الحضور: <strong className="font-mono-nums">{selected.checkInAt ? new Date(selected.checkInAt).toLocaleTimeString('ar-YE') : 'لم يسجل'}</strong></div>
              <div>الوسيلة: <strong>{selected.checkInMethod || '—'}</strong></div>
              <div>
                المسح الأولي:{' '}
                <strong className="font-mono-nums text-[#991B1B] dark:text-[#F59E0B]">
                  {selected.initialCount} / {selected.targetSnapshot}
                </strong>
              </div>
              <div>
                إعادة المسح:{' '}
                <strong className="font-mono-nums text-[#15803D] dark:text-[#4ADE80]">
                  {selected.rescanCount} / {selected.rescanTargetSnapshot ?? selected.targetSnapshot}
                </strong>
              </div>
              <div>نسبة الأداء المعتمدة: <strong className="font-mono-nums">{selected.achievementPercentage}%</strong></div>
              <div>المغادرة: <strong className="font-mono-nums">{selected.checkOutAt ? new Date(selected.checkOutAt).toLocaleTimeString('ar-YE') : '—'}</strong></div>
              {selected.adminNote && (
                <div className="col-span-2 text-amber-700 dark:text-amber-400">
                  ملاحظة إدارية: {selected.adminNote}
                </div>
              )}
            </div>

            <div className="space-y-3 pt-2 border-t border-[#E5E7EB] dark:border-[#2A2F3A]">
              <h4 className="font-bold text-[#111318] dark:text-[#F3F4F6] flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-[#D97706]" />
                معالجة استثناء إداري موثّق (لا يمحو السجل الأصلي)
              </h4>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block mb-1 text-[#525866] dark:text-[#D1D5DB]">حالة الحضور</label>
                  <select
                    value={adjStatus}
                    onChange={(e) => setAdjStatus(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-[#E5E7EB] dark:border-white/[0.11] bg-white dark:bg-neutral-950"
                  >
                    <option value="ON_TIME">حضور في الوقت (اعتماد)</option>
                    <option value="LATE_IN_GRACE">حضور متأخر ضمن المهلة</option>
                    <option value="ABSENT_AUTO">غياب</option>
                  </select>
                </div>
                <div>
                  <label className="block mb-1 text-[#525866] dark:text-[#D1D5DB]">النتيجة المعتمدة</label>
                  <select
                    value={adjResult}
                    onChange={(e) => setAdjResult(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-[#E5E7EB] dark:border-white/[0.11] bg-white dark:bg-neutral-950"
                  >
                    <option value="FULL_DAY">دوام كامل</option>
                    <option value="HALF_DAY">نصف يوم</option>
                    <option value="ABSENT">غياب</option>
                    <option value="EXCUSED_LEAVE">إجازة معتمدة</option>
                    <option value="FIELD_MISSION">مهمة ميدانية</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block mb-1 text-[#525866] dark:text-[#D1D5DB]">
                  سبب التعديل الإداري (إلزامي لسجل التدقيق) *
                </label>
                <input
                  type="text"
                  value={adjReason}
                  onChange={(e) => setAdjReason(e.target.value)}
                  placeholder="مثال: مهمة ميدانية معتمدة / عطل تقني / اعتماد حضور أوفلاين"
                  className="w-full px-3 py-2 rounded-lg border border-[#E5E7EB] dark:border-white/[0.11] bg-white dark:bg-neutral-950"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setSelected(null)}
                  className="px-4 py-2 rounded-lg border border-[#E5E7EB] dark:border-white/[0.11] cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="button"
                  onClick={submitAdjustment}
                  className="px-4 py-2 rounded-lg ringo-btn-crimson font-semibold cursor-pointer"
                >
                  اعتماد وتوثيق الاستثناء
                </button>
              </div>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}

export function AdminSchedulesPage({ onRefreshRef }: { onRefreshRef: () => void }) {
  const [schedules, setSchedules] = useState<Array<Record<string, unknown>>>([]);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<{ id: number; name: string } | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const defaultForm = {
    name: '',
    checkInOpenTime: '07:30',
    shiftStartTime: '08:00',
    graceMinutes: 30,
    checkOutAvailableTime: '15:00',
    checkOutCloseTime: '16:00',
    defaultTarget: 20,
    defaultRescanTarget: 20,
    checkInMethod: 'BIOMETRIC_OR_PASSWORD',
    checkOutMethod: 'BIOMETRIC_OR_PASSWORD',
  };
  const [form, setForm] = useState(defaultForm);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<{ schedules: Array<Record<string, unknown>> }>('/api/schedules');
      setSchedules(res.schedules);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const openCreateModal = () => {
    setEditingId(null);
    setForm(defaultForm);
    setShowModal(true);
  };

  const openEditModal = (s: Record<string, unknown>) => {
    setEditingId(Number(s.id));
    setForm({
      name: String(s.name || ''),
      checkInOpenTime: String(s.checkInOpenTime || '07:30'),
      shiftStartTime: String(s.shiftStartTime || '08:00'),
      graceMinutes: Number(s.graceMinutes ?? 30),
      checkOutAvailableTime: String(s.checkOutAvailableTime || '15:00'),
      checkOutCloseTime: String(
        s.checkOutCloseTime || (s.checkOutAvailableTime === '00:00' ? '23:59' : '16:00'),
      ),
      defaultTarget: Number(s.defaultTarget ?? 20),
      defaultRescanTarget: Number(s.defaultRescanTarget ?? s.defaultTarget ?? 20),
      checkInMethod: String(s.checkInMethod || 'BIOMETRIC_OR_PASSWORD'),
      checkOutMethod: String(s.checkOutMethod || 'BIOMETRIC_OR_PASSWORD'),
    });
    setShowModal(true);
  };

  const handleSave = async () => {
    setSaving(true);
    setFeedback(null);
    try {
      if (editingId) {
        await apiRequest(`/api/schedules/${editingId}`, { method: 'PATCH', body: form });
        setFeedback('تم تحديث جدول الدوام وأوقات بصمة المغادرة وأهداف المنافذ بنجاح');
      } else {
        await apiRequest('/api/schedules', { method: 'POST', body: form });
        setFeedback('تم إنشاء جدول الدوام الجديد بنجاح');
      }
      setShowModal(false);
      setEditingId(null);
      setForm(defaultForm);
      await load();
      onRefreshRef();
    } catch (e) {
      setFeedback((e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    setFeedback(null);
    try {
      await apiRequest(`/api/schedules/${deleteTarget.id}`, { method: 'DELETE' });
      setFeedback(`تم حذف جدول الدوام «${deleteTarget.name}» بنجاح`);
      setDeleteTarget(null);
      await load();
      onRefreshRef();
    } catch (e) {
      setFeedback((e as Error).message);
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-4">
      {feedback && (
        <div className="p-3 rounded-xl bg-[#ECFDF5] dark:bg-[#15803D]/15 border border-[#BBF7D0] dark:border-[#15803D]/30 text-xs text-[#15803D] dark:text-[#4ADE80] flex items-center justify-between gap-2">
          <span className="font-semibold">{feedback}</span>
          <button type="button" onClick={() => setFeedback(null)} className="underline cursor-pointer">
            إغلاق
          </button>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-[#525866] dark:text-[#9CA3AF] leading-5">
          إدارة جداول الدوام، وأوقات فتح وإغلاق بصمة المغادرة (مع شرط 50%)، وعدد المنافذ المطلوب لكل وظيفة (المسح الأولي وإعادة المسح) كلاً على حدة
        </p>
        <button
          type="button"
          onClick={openCreateModal}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold ringo-btn-crimson cursor-pointer"
        >
          <Plus className="w-4 h-4" /> إنشاء جدول دوام
        </button>
      </div>

      {loading ? (
        <div className="py-12 flex justify-center">
          <Loader2 className="w-6 h-6 animate-spin text-[#D97706]" />
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {schedules.map((s) => (
            <div
              key={String(s.id)}
              className="p-5 rounded-2xl ringo-card space-y-3.5 text-xs"
            >
              <div className="flex items-start justify-between gap-2">
                <h3 className="text-sm font-bold text-[#111318] dark:text-[#F3F4F6]">
                  {String(s.name)}
                </h3>
                <StatusText
                  tone={s.status === 'ACTIVE' ? 'success' : 'neutral'}
                  label={s.status === 'ACTIVE' ? 'نشط' : 'موقوف'}
                />
              </div>
              <div className="grid grid-cols-2 gap-2.5 text-[#525866] dark:text-[#D1D5DB] font-mono-nums">
                <div>فتح الحضور: <strong className="text-[#111318] dark:text-[#F3F4F6]">{String(s.checkInOpenTime)}</strong></div>
                <div>بداية الدوام: <strong className="text-[#111318] dark:text-[#F3F4F6]">{String(s.shiftStartTime)}</strong></div>
                <div>مهلة السماح: <strong className="text-[#111318] dark:text-[#F3F4F6]">{String(s.graceMinutes)} دقيقة</strong></div>
                <div>المنطقة الزمنية: <strong className="text-[#111318] dark:text-[#F3F4F6]">{String(s.timezone)}</strong></div>
                <div className="p-2 rounded-xl bg-[#ECFDF5] dark:bg-[#15803D]/15 border border-[#BBF7D0] dark:border-[#15803D]/30 text-[#15803D] dark:text-[#4ADE80]">
                  فتح بصمة المغادرة: <strong>{String(s.checkOutAvailableTime)}</strong>
                </div>
                <div className="p-2 rounded-xl bg-[#FEF2F2] dark:bg-[#991B1B]/15 border border-[#FECACA] dark:border-[#991B1B]/30 text-[#991B1B] dark:text-[#FCA5A5]">
                  إغلاق بصمة المغادرة:{' '}
                  <strong>
                    {String(s.checkOutCloseTime || (s.checkOutAvailableTime === '00:00' ? '23:59' : '16:00'))}
                  </strong>
                </div>
                <div className="p-2 rounded-xl bg-[#991B1B]/[0.06] dark:bg-[#991B1B]/15 border border-[#991B1B]/20 text-[#991B1B] dark:text-[#FCA5A5]">
                  منافذ المسح الأولي: <strong>{String(s.defaultTarget)} منفذ</strong>
                </div>
                <div className="p-2 rounded-xl bg-[#15803D]/[0.06] dark:bg-[#15803D]/15 border border-[#15803D]/20 text-[#15803D] dark:text-[#4ADE80]">
                  منافذ إعادة المسح: <strong>{String(s.defaultRescanTarget ?? s.defaultTarget)} منفذ</strong>
                </div>
              </div>
              <div className="pt-2 border-t border-[#E5E7EB] dark:border-[#2A2F3A] flex flex-wrap items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => openEditModal(s)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#FFFBEB] dark:bg-[#D97706]/15 border border-[#FDE68A] dark:border-[#D97706]/30 text-[#B45309] dark:text-[#F59E0B] font-bold cursor-pointer hover:bg-[#FEF3C7] transition-colors"
                >
                  <Pencil className="w-3.5 h-3.5" />
                  <span>تعديل الجدول</span>
                </button>
                <button
                  type="button"
                  disabled={schedules.length <= 1}
                  onClick={() => setDeleteTarget({ id: Number(s.id), name: String(s.name) })}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#FEF2F2] dark:bg-[#991B1B]/15 border border-[#FECACA] dark:border-[#991B1B]/35 text-[#991B1B] dark:text-[#FCA5A5] font-bold cursor-pointer hover:bg-[#FEE2E2] transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>حذف</span>
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      <Modal
        open={deleteTarget !== null}
        onClose={() => {
          if (!deleting) setDeleteTarget(null);
        }}
        title="تأكيد حذف جدول الدوام"
      >
        {deleteTarget && (
          <div className="space-y-4 text-xs">
            <p className="text-[#374151] dark:text-[#D1D5DB] leading-6">
              هل أنت متأكد من حذف جدول الدوام <strong>«{deleteTarget.name}»</strong>؟
              <br />
              سيتم تحويل أي مروج مرتبط بهذا الجدول تلقائياً إلى جدول دوام نشط آخر دون فقدان أي بيانات.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setDeleteTarget(null)}
                className="px-4 py-2 rounded-xl border border-[#E5E7EB] dark:border-[#2A2F3A] font-semibold cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={handleConfirmDelete}
                className="ringo-btn-crimson px-5 py-2 rounded-xl font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {deleting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Trash2 className="w-3.5 h-3.5" />}
                <span>تأكيد الحذف</span>
              </button>
            </div>
          </div>
        )}
      </Modal>

      <Modal
        open={showModal}
        onClose={() => {
          setShowModal(false);
          setEditingId(null);
        }}
        title={editingId ? 'تعديل جدول الدوام وبصمة المغادرة والأهداف' : 'إنشاء جدول دوام جديد'}
      >
        <div className="space-y-3.5 text-xs">
          <div>
            <label className="block mb-1 font-medium">اسم الجدول *</label>
            <input
              type="text"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              placeholder="مثال: جدول الفترة الصباحية"
              className="w-full px-3 py-2 rounded-lg border border-[#E5E7EB] dark:border-white/[0.11] bg-white dark:bg-neutral-950"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block mb-1 font-medium">وقت فتح بصمة الحضور</label>
              <input
                type="time"
                value={form.checkInOpenTime}
                onChange={(e) => setForm({ ...form, checkInOpenTime: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-[#E5E7EB] dark:border-white/[0.11] bg-white dark:bg-neutral-950"
              />
            </div>
            <div>
              <label className="block mb-1 font-medium">وقت بداية الدوام</label>
              <input
                type="time"
                value={form.shiftStartTime}
                onChange={(e) => setForm({ ...form, shiftStartTime: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-[#E5E7EB] dark:border-white/[0.11] bg-white dark:bg-neutral-950"
              />
            </div>
            <div className="col-span-2">
              <label className="block mb-1 font-medium">مهلة السماح للتأخير (دقائق)</label>
              <input
                type="number"
                min={0}
                value={form.graceMinutes}
                onChange={(e) => setForm({ ...form, graceMinutes: Number(e.target.value) })}
                className="w-full px-3 py-2 rounded-lg border border-[#E5E7EB] dark:border-white/[0.11] bg-white dark:bg-neutral-950"
              />
            </div>
            <div>
              <label className="block mb-1 font-bold text-[#15803D] dark:text-[#4ADE80]">
                وقت فتح بصمة المغادرة *
              </label>
              <input
                type="time"
                value={form.checkOutAvailableTime}
                onChange={(e) => setForm({ ...form, checkOutAvailableTime: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-[#BBF7D0] dark:border-[#15803D]/40 bg-white dark:bg-neutral-950"
              />
            </div>
            <div>
              <label className="block mb-1 font-bold text-[#991B1B] dark:text-[#FCA5A5]">
                وقت إغلاق بصمة المغادرة *
              </label>
              <input
                type="time"
                value={form.checkOutCloseTime}
                onChange={(e) => setForm({ ...form, checkOutCloseTime: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-[#FECACA] dark:border-[#991B1B]/40 bg-white dark:bg-neutral-950"
              />
            </div>
            <div>
              <label className="block mb-1 font-bold text-[#991B1B] dark:text-[#FCA5A5]">
                عدد منافذ المسح الأولي (مستقل) *
              </label>
              <input
                type="number"
                min={1}
                value={form.defaultTarget}
                onChange={(e) => setForm({ ...form, defaultTarget: Number(e.target.value) })}
                className="w-full px-3 py-2 rounded-lg border border-[#E5E7EB] dark:border-white/[0.11] bg-white dark:bg-neutral-950"
              />
            </div>
            <div>
              <label className="block mb-1 font-bold text-[#15803D] dark:text-[#4ADE80]">
                عدد منافذ إعادة المسح (مستقل) *
              </label>
              <input
                type="number"
                min={1}
                value={form.defaultRescanTarget}
                onChange={(e) => setForm({ ...form, defaultRescanTarget: Number(e.target.value) })}
                className="w-full px-3 py-2 rounded-lg border border-[#E5E7EB] dark:border-white/[0.11] bg-white dark:bg-neutral-950"
              />
            </div>
          </div>
          <p className="text-[11px] text-[#525866] dark:text-[#9CA3AF] p-2.5 rounded-xl bg-[#FFFBEB] dark:bg-[#D97706]/12 border border-[#FDE68A] dark:border-[#D97706]/30">
            ملاحظة: لا تُفتح بصمة المغادرة في وقتها المحدد إلا عند بلوغ المروج 50% على الأقل من عدد المنافذ المطلوب، وتُغلق تلقائياً عند وقت الإغلاق المحدد.
          </p>
          <div className="flex justify-end gap-2 pt-3 border-t border-[#E5E7EB] dark:border-[#2A2F3A]">
            <button
              type="button"
              onClick={() => {
                setShowModal(false);
                setEditingId(null);
              }}
              className="px-4 py-2 rounded-lg border border-[#E5E7EB] dark:border-white/[0.11] cursor-pointer"
            >
              إلغاء
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={handleSave}
              className="px-4 py-2 rounded-lg ringo-btn-crimson font-semibold cursor-pointer disabled:opacity-50"
            >
              {saving ? 'جاري الحفظ...' : editingId ? 'حفظ التعديلات' : 'حفظ الجدول'}
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

export function AdminTargetsPage() {
  const [workDate, setWorkDate] = useState('');
  const [rows, setRows] = useState<Array<Record<string, unknown>>>([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState<{
    promoterId: number;
    name: string;
    target: number;
    rescanTarget: number;
  } | null>(null);
  const [updateDefault, setUpdateDefault] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const q = workDate ? `?workDate=${workDate}` : '';
      const res = await apiRequest<{ workDate: string; targets: Array<Record<string, unknown>> }>(
        `/api/targets${q}`,
      );
      setWorkDate(res.workDate);
      setRows(res.targets);
    } finally {
      setLoading(false);
    }
  }, [workDate]);

  useEffect(() => {
    load();
  }, [load]);

  const saveTarget = async () => {
    if (!editing) return;
    await apiRequest('/api/targets', {
      method: 'POST',
      body: {
        promoterId: editing.promoterId,
        workDate,
        targetCount: editing.target,
        rescanTargetCount: editing.rescanTarget,
        updateDefault,
      },
    });
    setEditing(null);
    await load();
  };

  return (
    <div className="space-y-4">
      <div className="p-3.5 sm:p-4 rounded-2xl ringo-card flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="text-xs text-[#525866] dark:text-[#D1D5DB] leading-5">
          لكل مروج هدفان يوميان مستقلان تماماً (دون دمج): <strong>هدف المسح الأولي</strong> و<strong>هدف إعادة المسح</strong>، بحيث يغطي كل مسار يومه الميداني كهدف رئيسي منفرد.
        </div>
        <input
          type="date"
          value={workDate}
          onChange={(e) => setWorkDate(e.target.value)}
          className="ringo-input px-3 py-2 min-h-[40px] text-xs rounded-xl shrink-0"
        />
      </div>

      {loading ? (
        <div className="py-12 flex justify-center rounded-2xl ringo-card">
          <Loader2 className="w-6 h-6 animate-spin text-[#D97706]" />
        </div>
      ) : (
        <>
          <div className="md:hidden space-y-3">
            {rows.map((r) => {
              const effRescan = Number(r.effectiveRescanTarget ?? r.effectiveTarget);
              return (
                <div key={String(r.promoterId)} className="p-4 rounded-2xl ringo-card space-y-3 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-display font-bold text-sm text-[#111318] dark:text-[#F3F4F6]">
                      {String(r.promoterName)}
                    </span>
                    <span className="font-mono-nums font-extrabold text-[#991B1B] dark:text-[#F59E0B]">
                      {String(r.percentage)}%
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-center font-mono-nums text-[11px]">
                    <div className="p-2.5 rounded-xl bg-[#991B1B]/[0.06] dark:bg-[#991B1B]/15 border border-[#991B1B]/20">
                      <div className="text-[10px] text-[#991B1B] dark:text-[#FCA5A5] font-sans font-bold">
                        المسح الأولي
                      </div>
                      <div className="font-extrabold mt-0.5 text-sm text-[#111318] dark:text-white">
                        {String(r.initialCount)} / {String(r.effectiveTarget)}
                      </div>
                      <div className="text-[10px] text-[#525866] dark:text-[#D1D5DB]">
                        ({String(r.initialPercentage ?? 0)}%)
                      </div>
                    </div>
                    <div className="p-2.5 rounded-xl bg-[#15803D]/[0.06] dark:bg-[#15803D]/15 border border-[#15803D]/20">
                      <div className="text-[10px] text-[#15803D] dark:text-[#4ADE80] font-sans font-bold">
                        إعادة المسح
                      </div>
                      <div className="font-extrabold mt-0.5 text-sm text-[#111318] dark:text-white">
                        {String(r.rescanCount)} / {effRescan}
                      </div>
                      <div className="text-[10px] text-[#525866] dark:text-[#D1D5DB]">
                        ({String(r.rescanPercentage ?? 0)}%)
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-[#525866]">
                      {ARABIC_LABELS.attendanceResult[String(r.expectedResult)] || String(r.expectedResult)}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setEditing({
                          promoterId: Number(r.promoterId),
                          name: String(r.promoterName),
                          target: Number(r.effectiveTarget),
                          rescanTarget: effRescan,
                        })
                      }
                      className="px-3.5 py-2 min-h-[38px] rounded-xl bg-[#991B1B]/10 dark:bg-[#F59E0B]/15 text-[#991B1B] dark:text-[#F59E0B] font-bold cursor-pointer"
                    >
                      ضبط الأهداف
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="hidden md:block overflow-x-auto rounded-2xl ringo-card">
            <table className="w-full text-right text-xs">
              <thead className="bg-[#F9FAFB] dark:bg-[#14171F] text-[#525866] dark:text-[#D1D5DB] border-b border-[#E5E7EB] dark:border-[#2A2F3A]">
                <tr>
                  <th className="py-3.5 px-4 font-bold">المروج</th>
                  <th className="py-3.5 px-4 font-bold">هدف المسح الأولي</th>
                  <th className="py-3.5 px-4 font-bold">إنجاز المسح الأولي</th>
                  <th className="py-3.5 px-4 font-bold">هدف إعادة المسح</th>
                  <th className="py-3.5 px-4 font-bold">إنجاز إعادة المسح</th>
                  <th className="py-3.5 px-4 font-bold">النسبة المعتمدة</th>
                  <th className="py-3.5 px-4 font-bold">النتيجة المتوقعة</th>
                  <th className="py-3.5 px-4 font-bold">تعديل</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F3F4F6] dark:divide-[#2A2F3A]">
                {rows.map((r) => {
                  const effRescan = Number(r.effectiveRescanTarget ?? r.effectiveTarget);
                  return (
                    <tr key={String(r.promoterId)} className="hover:bg-[#F9FAFB] dark:hover:bg-[#1E222B]/60">
                      <td className="py-3 px-4 font-bold text-[#111318] dark:text-[#F3F4F6]">
                        {String(r.promoterName)}
                      </td>
                      <td className="py-3 px-4 font-mono-nums font-bold text-[#991B1B] dark:text-[#FCA5A5]">
                        {String(r.effectiveTarget)}
                      </td>
                      <td className="py-3 px-4 font-mono-nums">
                        <strong>{String(r.initialCount)}</strong>{' '}
                        <span className="text-[#525866] dark:text-[#9CA3AF]">({String(r.initialPercentage ?? 0)}%)</span>
                      </td>
                      <td className="py-3 px-4 font-mono-nums font-bold text-[#15803D] dark:text-[#4ADE80]">
                        {effRescan}
                      </td>
                      <td className="py-3 px-4 font-mono-nums">
                        <strong>{String(r.rescanCount)}</strong>{' '}
                        <span className="text-[#525866] dark:text-[#9CA3AF]">({String(r.rescanPercentage ?? 0)}%)</span>
                      </td>
                      <td className="py-3 px-4 font-mono-nums font-bold text-[#D97706] dark:text-[#F59E0B]">
                        {String(r.percentage)}%
                      </td>
                      <td className="py-3 px-4">
                        {ARABIC_LABELS.attendanceResult[String(r.expectedResult)] || String(r.expectedResult)}
                      </td>
                      <td className="py-3 px-4">
                        <button
                          type="button"
                          onClick={() =>
                            setEditing({
                              promoterId: Number(r.promoterId),
                              name: String(r.promoterName),
                              target: Number(r.effectiveTarget),
                              rescanTarget: effRescan,
                            })
                          }
                          className="text-[#991B1B] dark:text-[#F59E0B] font-bold hover:underline cursor-pointer"
                        >
                          ضبط الأهداف
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}

      <Modal
        open={editing !== null}
        onClose={() => setEditing(null)}
        title={editing ? `تعديل الأهداف اليومية المستقلة — ${editing.name}` : ''}
      >
        {editing && (
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block mb-1 font-bold text-[#991B1B] dark:text-[#FCA5A5]">
                  هدف المسح الأولي (مستقل)
                </label>
                <input
                  type="number"
                  min={1}
                  value={editing.target}
                  onChange={(e) => setEditing({ ...editing, target: Number(e.target.value) })}
                  className="w-full px-3 py-2 rounded-lg border border-[#E5E7EB] dark:border-white/[0.11] bg-white dark:bg-neutral-950"
                />
              </div>
              <div>
                <label className="block mb-1 font-bold text-[#15803D] dark:text-[#4ADE80]">
                  هدف إعادة المسح (مستقل)
                </label>
                <input
                  type="number"
                  min={1}
                  value={editing.rescanTarget}
                  onChange={(e) => setEditing({ ...editing, rescanTarget: Number(e.target.value) })}
                  className="w-full px-3 py-2 rounded-lg border border-[#E5E7EB] dark:border-white/[0.11] bg-white dark:bg-neutral-950"
                />
              </div>
            </div>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={updateDefault}
                onChange={(e) => setUpdateDefault(e.target.checked)}
              />
              <span>تحديث الأهداف الافتراضية الدائمة للمروج أيضاً (دون التأثير على سجلات الأيام السابقة)</span>
            </label>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="px-4 py-2 rounded-lg border border-[#E5E7EB] dark:border-white/[0.11] cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="button"
                onClick={saveTarget}
                className="px-4 py-2 rounded-lg ringo-btn-crimson font-semibold cursor-pointer"
              >
                حفظ الأهداف
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
