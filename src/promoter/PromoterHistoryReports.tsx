import React, { useCallback, useEffect, useState } from 'react';
import { ArrowRight, CalendarDays, ClipboardCheck, History, Loader2, RefreshCcw } from 'lucide-react';
import { apiRequest } from '../lib/api.ts';
import { ARABIC_LABELS } from '../shared/business-rules.ts';
import type { ProductSize, ReportSummary } from '../shared/types.ts';
import { Modal, ProtectedVisitPhoto, ReportResultView, StatusText } from '../components/CommonUI.tsx';

export function PromoterScanHistoryView() {
  const [section, setSection] = useState<'MENU' | 'INITIAL' | 'RESCAN'>('MENU');
  const [visits, setVisits] = useState<Array<Record<string, unknown>>>([]);
  const [selectedDay, setSelectedDay] = useState<string | null>(null);
  const [selectedVisit, setSelectedVisit] = useState<Record<string, unknown> | null>(null);
  const [outletTimeline, setOutletTimeline] = useState<Array<Record<string, unknown>> | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<{ visits: Array<Record<string, unknown>> }>('/api/scans');
      setVisits(res.visits);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const openOutletTimeline = async (outletId: number) => {
    try {
      const res = await apiRequest<{ history: Array<Record<string, unknown>> }>(
        `/api/outlets/${outletId}`,
      );
      setOutletTimeline(res.history);
    } catch {
      setOutletTimeline([]);
    }
  };

  const initialList = visits.filter((v) => v.scanType === 'INITIAL');
  const rescanList = visits.filter((v) => v.scanType === 'RESCAN');

  if (loading) {
    return (
      <div className="py-12 flex justify-center">
        <Loader2 className="w-6 h-6 animate-spin text-[#C69214]" />
      </div>
    );
  }

  if (section === 'MENU') {
    return (
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
        <button
          type="button"
          onClick={() => {
            setSection('INITIAL');
            setSelectedDay(null);
          }}
          className="p-5 rounded-2xl ringo-card hover:border-[#B91C2E]/45 dark:hover:border-[#E5B84B]/45 text-right cursor-pointer space-y-3 transition-all active:scale-[0.99]"
        >
          <div className="flex items-center justify-between">
            <div className="w-11 h-11 rounded-xl bg-[#B91C2E]/10 dark:bg-[#B91C2E]/20 flex items-center justify-center text-[#B91C2E] dark:text-[#F48A95]">
              <ClipboardCheck className="w-5 h-5" />
            </div>
            <span className="text-3xl font-extrabold font-mono-nums text-[#B91C2E] dark:text-[#E5B84B]">
              {initialList.length}
            </span>
          </div>
          <div>
            <h3 className="text-base font-extrabold text-[#171214] dark:text-[#F6F3EE]">سجل المسح الأولي</h3>
            <p className="text-xs text-stone-500 mt-1">عرض الأيام والمنافذ الجديدة التي سجلتها لأول مرة</p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => {
            setSection('RESCAN');
            setSelectedDay(null);
          }}
          className="p-5 rounded-2xl ringo-card hover:border-[#C69214]/50 dark:hover:border-[#E5B84B]/45 text-right cursor-pointer space-y-3 transition-all active:scale-[0.99]"
        >
          <div className="flex items-center justify-between">
            <div className="w-11 h-11 rounded-xl bg-[#C69214]/12 dark:bg-[#E5B84B]/15 flex items-center justify-center text-[#9A6F0A] dark:text-[#E5B84B]">
              <RefreshCcw className="w-5 h-5" />
            </div>
            <span className="text-3xl font-extrabold font-mono-nums text-[#9A6F0A] dark:text-[#E5B84B]">
              {rescanList.length}
            </span>
          </div>
          <div>
            <h3 className="text-base font-extrabold text-[#171214] dark:text-[#F6F3EE]">سجل إعادة المسح</h3>
            <p className="text-xs text-stone-500 mt-1">عرض زيارات إعادة المسح بما فيها المنفذة بتكليف إداري</p>
          </div>
        </button>
      </div>
    );
  }

  const currentList = section === 'INITIAL' ? initialList : rescanList;
  const grouped = new Map<string, Array<Record<string, unknown>>>();
  for (const v of currentList) {
    const day = String(v.workDate);
    const arr = grouped.get(day) || [];
    arr.push(v);
    grouped.set(day, arr);
  }
  const days = Array.from(grouped.entries()).sort((a, b) => b[0].localeCompare(a[0]));

  return (
    <div className="space-y-4 text-xs">
      <div className="flex items-center justify-between gap-2 p-3 rounded-2xl ringo-card">
        <button
          type="button"
          onClick={() => (selectedDay ? setSelectedDay(null) : setSection('MENU'))}
          className="inline-flex items-center gap-1.5 min-h-[36px] px-2 font-bold text-[#B91C2E] dark:text-[#E5B84B] cursor-pointer"
        >
          <ArrowRight className="w-4 h-4" />
          {selectedDay ? 'قائمة الأيام' : 'سجل المسح'}
        </button>
        <span className="font-extrabold text-stone-700 dark:text-stone-200 truncate">
          {section === 'INITIAL' ? 'سجل المسح الأولي' : 'سجل إعادة المسح'}
          {selectedDay ? ` · ${selectedDay}` : ''}
        </span>
      </div>

      {!selectedDay ? (
        days.length === 0 ? (
          <div className="p-10 rounded-2xl ringo-card text-center text-stone-500">
            لا توجد عمليات مسجلة في هذا القسم حتى الآن
          </div>
        ) : (
          <div className="space-y-2.5">
            {days.map(([day, items]) => {
              const delegatedCount = items.filter((i) => Boolean(i.isDelegated)).length;
              const approvedCount = items.filter((i) => i.approvalStatus === 'APPROVED').length;
              return (
                <button
                  key={day}
                  type="button"
                  onClick={() => setSelectedDay(day)}
                  className="w-full p-4 rounded-2xl ringo-card hover:border-[#C69214]/50 flex items-center justify-between text-right cursor-pointer transition-all active:scale-[0.99]"
                >
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-[#C69214]/12 dark:bg-[#E5B84B]/15 flex items-center justify-center text-[#9A6F0A] dark:text-[#E5B84B] shrink-0">
                      <CalendarDays className="w-5 h-5" />
                    </div>
                    <div>
                      <div className="font-mono-nums font-extrabold text-sm text-[#171214] dark:text-[#F6F3EE]">
                        {day}
                      </div>
                      <div className="text-[11px] text-stone-500 mt-0.5">
                        المعتمد: {approvedCount}
                        {delegatedCount > 0 ? ` · بتكليف إداري: ${delegatedCount}` : ''}
                      </div>
                    </div>
                  </div>
                  <span className="text-base font-extrabold font-mono-nums text-[#B91C2E] dark:text-[#E5B84B]">
                    {items.length} عملية
                  </span>
                </button>
              );
            })}
          </div>
        )
      ) : (
        <div className="space-y-2.5">
          {(grouped.get(selectedDay) || []).map((v) => {
            const snap = (v.snapshotJson || {}) as Record<string, unknown>;
            return (
              <button
                key={String(v.id)}
                type="button"
                onClick={() => setSelectedVisit(v)}
                className="w-full p-4 rounded-2xl ringo-card hover:border-[#C69214]/50 text-right cursor-pointer flex items-center justify-between gap-3 transition-all active:scale-[0.99]"
              >
                <div className="min-w-0">
                  <div className="font-bold text-sm text-[#171214] dark:text-[#F6F3EE] truncate">
                    {String(snap.outletName || '—')}
                  </div>
                  <div className="text-[11px] text-stone-500 mt-0.5">
                    <span className="font-mono-nums">{String(v.visitCode)}</span> · {String(v.areaText)}
                    {Boolean(v.isDelegated) && (
                      <span className="text-amber-600 dark:text-amber-400 font-semibold mr-1">
                        · بتكليف إداري (المالك الأصلي: {String(v.originalOwnerName)})
                      </span>
                    )}
                  </div>
                </div>
                <StatusText
                  tone={v.approvalStatus === 'APPROVED' ? 'success' : 'warning'}
                  label={ARABIC_LABELS.approvalStatus[String(v.approvalStatus)] || String(v.approvalStatus)}
                />
              </button>
            );
          })}
        </div>
      )}

      {/* Visit Detail Modal (Read-only per Section 18.5) */}
      <Modal
        open={selectedVisit !== null}
        onClose={() => {
          setSelectedVisit(null);
          setOutletTimeline(null);
        }}
        title={selectedVisit ? `تفاصيل العملية ${String(selectedVisit.visitCode)}` : ''}
      >
        {selectedVisit && (
          <div className="space-y-4 text-xs">
            <ProtectedVisitPhoto
              photoId={selectedVisit.photoId as number | null}
              className="w-full h-56 object-cover rounded-xl"
            />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 p-3.5 rounded-xl bg-[#FAF8F4] dark:bg-white/[0.03] border border-stone-200/80 dark:border-white/[0.08]">
              <div>النوع: <strong>{ARABIC_LABELS.scanType[String(selectedVisit.scanType)]}</strong></div>
              <div>التاريخ: <strong className="font-mono-nums">{String(selectedVisit.workDate)}</strong></div>
              <div>المنفذ: <strong>{String((selectedVisit.snapshotJson as Record<string, unknown>)?.outletName || '—')}</strong></div>
              <div>المالك: <strong>{String((selectedVisit.snapshotJson as Record<string, unknown>)?.ownerName || '—')}</strong></div>
              <div>التوفر: <strong>{selectedVisit.availabilityStatus === 'AVAILABLE' ? 'متوفر' : 'غير متوفر'}</strong></div>
              <div>
                الأصناف:{' '}
                <strong>
                  {Array.isArray(selectedVisit.productSizes) && selectedVisit.productSizes.length > 0
                    ? (selectedVisit.productSizes as ProductSize[])
                        .map((s) => ARABIC_LABELS.sizes[s])
                        .join(' · ')
                    : '—'}
                </strong>
              </div>
              <div>المنافس: <strong>{String(selectedVisit.competitorName)}</strong></div>
              <div>المنطقة: <strong>{String(selectedVisit.areaText)}</strong></div>
              <div>المنفّذ: <strong>{String(selectedVisit.performedByName)}</strong></div>
              <div>المالك الأصلي: <strong>{String(selectedVisit.originalOwnerName)}</strong></div>
              <div className="sm:col-span-2">الملاحظة: <strong>{String(selectedVisit.note)}</strong></div>
            </div>

            <button
              type="button"
              onClick={() => openOutletTimeline(Number(selectedVisit.outletId))}
              className="w-full sm:w-auto min-h-[42px] px-4 rounded-xl border border-[#C69214]/35 dark:border-[#E5B84B]/30 bg-[#C69214]/[0.07] dark:bg-[#E5B84B]/[0.08] inline-flex items-center justify-center gap-1.5 text-[#9E1224] dark:text-[#F4D37A] font-bold cursor-pointer"
            >
              <History className="w-4 h-4" /> عرض التسلسل الزمني الكامل لهذا المنفذ
            </button>

            {outletTimeline && (
              <div className="space-y-2 pt-2 border-t border-stone-200/80 dark:border-white/[0.08]">
                <h5 className="font-extrabold text-stone-800 dark:text-stone-200">
                  التاريخ الدائم للمنفذ ({outletTimeline.length} زيارة)
                </h5>
                {outletTimeline.map((h) => (
                  <div
                    key={String(h.id)}
                    className="p-3 rounded-xl bg-[#FAF8F4] dark:bg-white/[0.03] border border-stone-200/80 dark:border-white/[0.08] flex items-center justify-between gap-2"
                  >
                    <div>
                      <span className="font-mono-nums font-bold">{String(h.visitCode)}</span> ·{' '}
                      {ARABIC_LABELS.scanType[String(h.scanType)]} · {String(h.performedByName)}
                    </div>
                    <span className="font-mono-nums text-stone-500">{String(h.workDate)}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}

export function PromoterReportsView() {
  const today = new Date().toISOString().slice(0, 10);
  const [reportType, setReportType] = useState<'COMPREHENSIVE' | 'INITIAL' | 'RESCAN'>('COMPREHENSIVE');
  const [activePreset, setActivePreset] = useState<'daily' | 'weekly' | 'monthly' | 'custom'>('daily');
  const [dateFrom, setDateFrom] = useState(today);
  const [dateTo, setDateTo] = useState(today);
  const [areaText, setAreaText] = useState('');
  const [report, setReport] = useState<ReportSummary | null>(null);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<{ report: ReportSummary }>('/api/reports/preview', {
        method: 'POST',
        body: {
          reportType,
          dateFrom,
          dateTo,
          areaText: areaText || null,
        },
      });
      setReport(res.report);
    } finally {
      setLoading(false);
    }
  }, [reportType, dateFrom, dateTo, areaText]);

  useEffect(() => {
    load();
  }, [load]);

  const setPreset = (preset: 'daily' | 'weekly' | 'monthly', days: number) => {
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
        <div className="flex items-center gap-1 p-1 rounded-xl ringo-seg overflow-x-auto no-scrollbar">
          {(
            [
              ['COMPREHENSIVE', 'التقرير الشامل'],
              ['INITIAL', 'المسح الأولي'],
              ['RESCAN', 'إعادة المسح'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setReportType(id)}
              className={`flex-1 py-2.5 px-3 min-h-[40px] rounded-lg font-bold whitespace-nowrap cursor-pointer transition-all ${
                reportType === id
                  ? 'bg-white dark:bg-[#22181B] text-[#B91C2E] dark:text-[#E5B84B] shadow-xs'
                  : 'text-stone-600 dark:text-stone-400'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-3 gap-1.5">
          {(
            [
              ['daily', 'تقرير يومي', 0],
              ['weekly', 'تقرير أسبوعي', 6],
              ['monthly', 'تقرير شهري', 29],
            ] as const
          ).map(([key, label, days]) => (
            <button
              key={key}
              type="button"
              onClick={() => setPreset(key, days)}
              className={`py-2 px-3 min-h-[40px] rounded-xl font-bold cursor-pointer transition-all ${
                activePreset === key
                  ? 'ringo-btn-gold'
                  : 'border border-stone-200/90 dark:border-white/[0.11] text-stone-600 dark:text-stone-300 hover:bg-stone-50 dark:hover:bg-white/[0.04]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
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
          <div className="col-span-2 sm:col-span-1">
            <label className="block text-[10px] font-bold text-stone-400 mb-1">المنطقة</label>
            <input
              type="text"
              value={areaText}
              onChange={(e) => setAreaText(e.target.value)}
              placeholder="تصفية بالمنطقة (اختياري)..."
              className="w-full px-3 py-2 min-h-[42px] rounded-xl ringo-input"
            />
          </div>
        </div>
      </div>

      {loading ? (
        <div className="py-12 flex justify-center rounded-2xl ringo-card">
          <Loader2 className="w-6 h-6 animate-spin text-[#C69214]" />
        </div>
      ) : report ? (
        <ReportResultView report={report} />
      ) : null}
    </div>
  );
}
