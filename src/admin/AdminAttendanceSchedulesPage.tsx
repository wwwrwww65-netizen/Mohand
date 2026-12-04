import React, { useCallback, useEffect, useState } from 'react';
import { Calendar, FileSpreadsheet, Loader2, Plus, ShieldCheck } from 'lucide-react';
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
  checkInAt: string | null;
  checkInMethod: string | null;
  checkInStatus: string;
  checkOutAt: string | null;
  checkOutMethod: string | null;
  attendanceResult: string;
  targetSnapshot: number;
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
        <div className="p-3 rounded-xl bg-[#C69214]/10 dark:bg-[#E5B84B]/12 border border-[#C69214]/30 dark:border-[#E5B84B]/30 text-xs text-[#8A6106] dark:text-[#F4D37A] flex justify-between">
          <span>{msg}</span>
          <button type="button" onClick={() => setMsg(null)} className="underline cursor-pointer">
            إغلاق
          </button>
        </div>
      )}

      <div className="p-3.5 sm:p-4 rounded-2xl ringo-card flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 flex-1 min-w-[200px]">
          <Calendar className="w-4 h-4 text-[#C69214] shrink-0" />
          <label className="text-xs font-semibold text-stone-600 dark:text-stone-300 whitespace-nowrap">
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
          <Loader2 className="w-6 h-6 animate-spin text-[#C69214]" />
        </div>
      ) : (
        <>
          {/* Mobile Cards (< md) */}
          <div className="md:hidden space-y-3">
            {records.length === 0 ? (
              <div className="p-8 rounded-2xl ringo-card text-center text-xs text-stone-500">
                لا توجد سجلات حضور لهذا التاريخ
              </div>
            ) : (
              records.map((r) => (
                <div key={r.promoterId} className="p-4 rounded-2xl ringo-card space-y-3 text-xs">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-display font-bold text-sm text-[#141112] dark:text-[#F5F3EF] truncate">
                        {r.promoterName}
                      </div>
                      <div className="text-[11px] text-stone-500">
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
                  <div className="grid grid-cols-3 gap-2 p-2.5 rounded-xl bg-[#FAF9F7] dark:bg-white/[0.03] border border-stone-200/70 dark:border-white/[0.06] text-[11px] font-mono-nums text-center">
                    <div>
                      <div className="text-[10px] text-stone-400 font-sans">الحضور</div>
                      <div className="font-bold mt-0.5">
                        {r.checkInAt ? new Date(r.checkInAt).toLocaleTimeString('ar-YE') : '—'}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] text-stone-400 font-sans">الإنجاز</div>
                      <div className="font-bold text-[#B91C2E] dark:text-[#E5B84B] mt-0.5">
                        {r.achievementPercentage}%
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] text-stone-400 font-sans">المغادرة</div>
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
                      className="px-3.5 py-2 min-h-[38px] rounded-xl bg-[#B91C2E]/10 dark:bg-[#E5B84B]/15 text-[#B91C2E] dark:text-[#F4D37A] font-bold cursor-pointer"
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
              <thead className="bg-[#F4F1EB] dark:bg-white/[0.04] text-stone-600 dark:text-stone-300 border-b border-stone-200/80 dark:border-white/[0.08]">
                <tr>
                  <th className="py-3.5 px-3 font-bold">المروج</th>
                  <th className="py-3.5 px-3 font-bold">الحضور الفعلي</th>
                  <th className="py-3.5 px-3 font-bold">حالة الحضور</th>
                  <th className="py-3.5 px-3 font-bold">الإنجاز (أولي + إعادة)</th>
                  <th className="py-3.5 px-3 font-bold">النسبة</th>
                  <th className="py-3.5 px-3 font-bold">المغادرة</th>
                  <th className="py-3.5 px-3 font-bold">النتيجة</th>
                  <th className="py-3.5 px-3 font-bold">إجراء</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100 dark:divide-white/[0.06]">
                {records.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-10 text-center text-stone-500">
                      لا توجد سجلات حضور لهذا التاريخ
                    </td>
                  </tr>
                ) : (
                  records.map((r) => (
                    <tr key={r.promoterId} className="hover:bg-[#C69214]/[0.045] dark:hover:bg-white/[0.025]">
                      <td className="py-3 px-3">
                        <div className="font-bold text-[#141112] dark:text-[#F5F3EF]">
                          {r.promoterName}
                        </div>
                        <div className="text-[11px] text-stone-500">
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
                        {r.achievementCount} / {r.targetSnapshot}
                        <span className="text-stone-400 mr-1.5">
                          ({r.initialCount} + {r.rescanCount})
                        </span>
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
                          className="text-[#B91C2E] dark:text-[#E5B84B] font-bold hover:underline cursor-pointer"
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
            <div className="grid grid-cols-2 gap-3 p-4 rounded-xl bg-[#FAF8F4] dark:bg-white/[0.03] border border-stone-200/80 dark:border-white/[0.08]">
              <div>بداية الدوام: <strong className="font-mono-nums">{selected.shiftStartTime}</strong></div>
              <div>إتاحة المغادرة: <strong className="font-mono-nums">{selected.checkOutAvailableTime}</strong></div>
              <div>الحضور: <strong className="font-mono-nums">{selected.checkInAt ? new Date(selected.checkInAt).toLocaleTimeString('ar-YE') : 'لم يسجل'}</strong></div>
              <div>الوسيلة: <strong>{selected.checkInMethod || '—'}</strong></div>
              <div>الإنجاز: <strong className="font-mono-nums">{selected.achievementCount} من {selected.targetSnapshot} ({selected.achievementPercentage}%)</strong></div>
              <div>المغادرة: <strong className="font-mono-nums">{selected.checkOutAt ? new Date(selected.checkOutAt).toLocaleTimeString('ar-YE') : '—'}</strong></div>
              {selected.adminNote && (
                <div className="col-span-2 text-amber-700 dark:text-amber-400">
                  ملاحظة إدارية: {selected.adminNote}
                </div>
              )}
            </div>

            <div className="space-y-3 pt-2 border-t border-stone-200/80 dark:border-white/[0.08]">
              <h4 className="font-bold text-[#171214] dark:text-[#F6F3EE] flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-[#C69214]" />
                معالجة استثناء إداري موثّق (لا يمحو السجل الأصلي)
              </h4>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block mb-1 text-stone-600 dark:text-stone-300">حالة الحضور</label>
                  <select
                    value={adjStatus}
                    onChange={(e) => setAdjStatus(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-stone-200/90 dark:border-white/[0.11] bg-white dark:bg-neutral-950"
                  >
                    <option value="ON_TIME">حضور في الوقت (اعتماد)</option>
                    <option value="LATE_IN_GRACE">حضور متأخر ضمن المهلة</option>
                    <option value="ABSENT_AUTO">غياب</option>
                  </select>
                </div>
                <div>
                  <label className="block mb-1 text-stone-600 dark:text-stone-300">النتيجة المعتمدة</label>
                  <select
                    value={adjResult}
                    onChange={(e) => setAdjResult(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-stone-200/90 dark:border-white/[0.11] bg-white dark:bg-neutral-950"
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
                <label className="block mb-1 text-stone-600 dark:text-stone-300">
                  سبب التعديل الإداري (إلزامي لسجل التدقيق) *
                </label>
                <input
                  type="text"
                  value={adjReason}
                  onChange={(e) => setAdjReason(e.target.value)}
                  placeholder="مثال: مهمة ميدانية معتمدة / عطل تقني / اعتماد حضور أوفلاين"
                  className="w-full px-3 py-2 rounded-lg border border-stone-200/90 dark:border-white/[0.11] bg-white dark:bg-neutral-950"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setSelected(null)}
                  className="px-4 py-2 rounded-lg border border-stone-200/90 dark:border-white/[0.11] cursor-pointer"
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
  const [form, setForm] = useState({
    name: '',
    checkInOpenTime: '07:30',
    shiftStartTime: '08:00',
    graceMinutes: 30,
    checkOutAvailableTime: '15:00',
    defaultTarget: 20,
    checkInMethod: 'BIOMETRIC_OR_PASSWORD',
    checkOutMethod: 'BIOMETRIC_OR_PASSWORD',
  });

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

  const handleCreate = async () => {
    await apiRequest('/api/schedules', { method: 'POST', body: form });
    setShowModal(false);
    setForm({
      name: '',
      checkInOpenTime: '07:30',
      shiftStartTime: '08:00',
      graceMinutes: 30,
      checkOutAvailableTime: '15:00',
      defaultTarget: 20,
      checkInMethod: 'BIOMETRIC_OR_PASSWORD',
      checkOutMethod: 'BIOMETRIC_OR_PASSWORD',
    });
    await load();
    onRefreshRef();
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <p className="text-xs text-stone-500 dark:text-stone-400">
          إدارة جداول الدوام وأوقات فتح الحضور ومهل التأخير وأوقات إتاحة المغادرة
        </p>
        <button
          type="button"
          onClick={() => setShowModal(true)}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold ringo-btn-crimson cursor-pointer"
        >
          <Plus className="w-4 h-4" /> إنشاء جدول دوام
        </button>
      </div>

      {loading ? (
        <div className="py-12 flex justify-center">
          <Loader2 className="w-6 h-6 animate-spin text-[#C69214]" />
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {schedules.map((s) => (
            <div
              key={String(s.id)}
              className="p-5 rounded-2xl ringo-card space-y-3 text-xs"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-[#171214] dark:text-[#F6F3EE]">
                  {String(s.name)}
                </h3>
                <StatusText
                  tone={s.status === 'ACTIVE' ? 'success' : 'neutral'}
                  label={s.status === 'ACTIVE' ? 'نشط' : 'موقوف'}
                />
              </div>
              <div className="grid grid-cols-2 gap-2 text-stone-600 dark:text-stone-300 font-mono-nums">
                <div>فتح الحضور: {String(s.checkInOpenTime)}</div>
                <div>بداية الدوام: {String(s.shiftStartTime)}</div>
                <div>مهلة السماح: {String(s.graceMinutes)} دقيقة</div>
                <div>إتاحة المغادرة: {String(s.checkOutAvailableTime)}</div>
                <div>الهدف الافتراضي: {String(s.defaultTarget)} عملية</div>
                <div>المنطقة الزمنية: {String(s.timezone)}</div>
              </div>
            </div>
          ))}
        </div>
      )}

      <Modal open={showModal} onClose={() => setShowModal(false)} title="إنشاء جدول دوام جديد">
        <div className="space-y-3 text-xs">
          <div>
            <label className="block mb-1 font-medium">اسم الجدول *</label>
            <input
              type="text"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              placeholder="مثال: جدول الفترة المسائية"
              className="w-full px-3 py-2 rounded-lg border border-stone-200/90 dark:border-white/[0.11] bg-white dark:bg-neutral-950"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block mb-1 font-medium">وقت فتح الحضور</label>
              <input
                type="time"
                value={form.checkInOpenTime}
                onChange={(e) => setForm({ ...form, checkInOpenTime: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-stone-200/90 dark:border-white/[0.11] bg-white dark:bg-neutral-950"
              />
            </div>
            <div>
              <label className="block mb-1 font-medium">وقت بداية الدوام</label>
              <input
                type="time"
                value={form.shiftStartTime}
                onChange={(e) => setForm({ ...form, shiftStartTime: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-stone-200/90 dark:border-white/[0.11] bg-white dark:bg-neutral-950"
              />
            </div>
            <div>
              <label className="block mb-1 font-medium">مهلة السماح (دقائق)</label>
              <input
                type="number"
                value={form.graceMinutes}
                onChange={(e) => setForm({ ...form, graceMinutes: Number(e.target.value) })}
                className="w-full px-3 py-2 rounded-lg border border-stone-200/90 dark:border-white/[0.11] bg-white dark:bg-neutral-950"
              />
            </div>
            <div>
              <label className="block mb-1 font-medium">وقت السماح بالمغادرة</label>
              <input
                type="time"
                value={form.checkOutAvailableTime}
                onChange={(e) => setForm({ ...form, checkOutAvailableTime: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-stone-200/90 dark:border-white/[0.11] bg-white dark:bg-neutral-950"
              />
            </div>
            <div>
              <label className="block mb-1 font-medium">الهدف اليومي الافتراضي</label>
              <input
                type="number"
                value={form.defaultTarget}
                onChange={(e) => setForm({ ...form, defaultTarget: Number(e.target.value) })}
                className="w-full px-3 py-2 rounded-lg border border-stone-200/90 dark:border-white/[0.11] bg-white dark:bg-neutral-950"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-stone-200/80 dark:border-white/[0.08]">
            <button
              type="button"
              onClick={() => setShowModal(false)}
              className="px-4 py-2 rounded-lg border border-stone-200/90 dark:border-white/[0.11] cursor-pointer"
            >
              إلغاء
            </button>
            <button
              type="button"
              onClick={handleCreate}
              className="px-4 py-2 rounded-lg ringo-btn-crimson font-semibold cursor-pointer"
            >
              حفظ الجدول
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
  const [editing, setEditing] = useState<{ promoterId: number; name: string; target: number } | null>(null);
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
        updateDefault,
      },
    });
    setEditing(null);
    await load();
  };

  return (
    <div className="space-y-4">
      <div className="p-3.5 sm:p-4 rounded-2xl ringo-card flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="text-xs text-stone-600 dark:text-stone-300 leading-5">
          الهدف اليومي الإجمالي يشمل <strong>المسح الأولي + إعادة المسح</strong> المعتمدة معاً (أقل من 50% غياب · 50–99% نصف يوم · 100%+ دوام كامل)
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
          <Loader2 className="w-6 h-6 animate-spin text-[#C69214]" />
        </div>
      ) : (
        <>
          <div className="md:hidden space-y-3">
            {rows.map((r) => (
              <div key={String(r.promoterId)} className="p-4 rounded-2xl ringo-card space-y-3 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-display font-bold text-sm text-[#141112] dark:text-[#F5F3EF]">
                    {String(r.promoterName)}
                  </span>
                  <span className="font-mono-nums font-extrabold text-[#B91C2E] dark:text-[#E5B84B]">
                    {String(r.percentage)}%
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-2 p-2.5 rounded-xl bg-[#FAF9F7] dark:bg-white/[0.03] border border-stone-200/70 dark:border-white/[0.06] text-center font-mono-nums text-[11px]">
                  <div>
                    <div className="text-[10px] text-stone-400 font-sans">الهدف</div>
                    <div className="font-bold mt-0.5">{String(r.effectiveTarget)}</div>
                  </div>
                  <div>
                    <div className="text-[10px] text-stone-400 font-sans">أولي / إعادة</div>
                    <div className="font-bold mt-0.5">{String(r.initialCount)} / {String(r.rescanCount)}</div>
                  </div>
                  <div>
                    <div className="text-[10px] text-stone-400 font-sans">الإجمالي</div>
                    <div className="font-bold text-[#0F7A52] dark:text-[#34D399] mt-0.5">{String(r.totalAchievement)}</div>
                  </div>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-stone-500">
                    {ARABIC_LABELS.attendanceResult[String(r.expectedResult)] || String(r.expectedResult)}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setEditing({
                        promoterId: Number(r.promoterId),
                        name: String(r.promoterName),
                        target: Number(r.effectiveTarget),
                      })
                    }
                    className="px-3.5 py-2 min-h-[38px] rounded-xl bg-[#B91C2E]/10 dark:bg-[#E5B84B]/15 text-[#B91C2E] dark:text-[#F4D37A] font-bold cursor-pointer"
                  >
                    ضبط الهدف
                  </button>
                </div>
              </div>
            ))}
          </div>

          <div className="hidden md:block overflow-x-auto rounded-2xl ringo-card">
            <table className="w-full text-right text-xs">
              <thead className="bg-[#F4F1EB] dark:bg-white/[0.04] text-stone-600 dark:text-stone-300 border-b border-stone-200/80 dark:border-white/[0.08]">
                <tr>
                  <th className="py-3.5 px-4 font-bold">المروج</th>
                  <th className="py-3.5 px-4 font-bold">الهدف المطبق</th>
                  <th className="py-3.5 px-4 font-bold">مسح أولي</th>
                  <th className="py-3.5 px-4 font-bold">إعادة مسح</th>
                  <th className="py-3.5 px-4 font-bold">الإجمالي</th>
                  <th className="py-3.5 px-4 font-bold">نسبة الإنجاز</th>
                  <th className="py-3.5 px-4 font-bold">النتيجة المتوقعة</th>
                  <th className="py-3.5 px-4 font-bold">تعديل</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100 dark:divide-white/[0.06]">
                {rows.map((r) => (
                  <tr key={String(r.promoterId)} className="hover:bg-[#C69214]/[0.045] dark:hover:bg-white/[0.025]">
                    <td className="py-3 px-4 font-bold text-[#141112] dark:text-[#F5F3EF]">
                      {String(r.promoterName)}
                    </td>
                    <td className="py-3 px-4 font-mono-nums font-bold">{String(r.effectiveTarget)}</td>
                    <td className="py-3 px-4 font-mono-nums">{String(r.initialCount)}</td>
                    <td className="py-3 px-4 font-mono-nums">{String(r.rescanCount)}</td>
                    <td className="py-3 px-4 font-mono-nums font-semibold">{String(r.totalAchievement)}</td>
                    <td className="py-3 px-4 font-mono-nums font-bold text-[#B91C2E] dark:text-[#E5B84B]">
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
                          })
                        }
                        className="text-[#B91C2E] dark:text-[#E5B84B] font-bold hover:underline cursor-pointer"
                      >
                        ضبط الهدف
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      <Modal
        open={editing !== null}
        onClose={() => setEditing(null)}
        title={editing ? `تعديل الهدف اليومي — ${editing.name}` : ''}
      >
        {editing && (
          <div className="space-y-4 text-xs">
            <div>
              <label className="block mb-1 font-medium">الهدف اليومي الإجمالي (أولي + إعادة)</label>
              <input
                type="number"
                min={1}
                value={editing.target}
                onChange={(e) => setEditing({ ...editing, target: Number(e.target.value) })}
                className="w-full px-3 py-2 rounded-lg border border-stone-200/90 dark:border-white/[0.11] bg-white dark:bg-neutral-950"
              />
            </div>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={updateDefault}
                onChange={(e) => setUpdateDefault(e.target.checked)}
              />
              <span>تحديث الهدف الافتراضي الدائم للمروج أيضاً (دون التأثير على سجلات الأيام السابقة)</span>
            </label>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="px-4 py-2 rounded-lg border border-stone-200/90 dark:border-white/[0.11] cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="button"
                onClick={saveTarget}
                className="px-4 py-2 rounded-lg ringo-btn-crimson font-semibold cursor-pointer"
              >
                حفظ الهدف
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
