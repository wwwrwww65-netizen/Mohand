import React, { useCallback, useEffect, useState } from 'react';
import { ArrowRight, CalendarDays, ClipboardCheck, History, Loader2, RefreshCcw } from 'lucide-react';
import { apiRequest } from '../lib/api.ts';
import { useBackHandler } from '../lib/back-navigation.ts';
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

  useBackHandler(() => {
    if (selectedDay) {
      setSelectedDay(null);
      return true;
    }
    if (section !== 'MENU') {
      setSection('MENU');
      return true;
    }
    return false;
  }, section !== 'MENU' || selectedDay !== null);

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
        <Loader2 className="w-6 h-6 animate-spin text-[#D97706]" />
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
          className="p-5 rounded-2xl ringo-card hover:border-[#C81E1E]/45 dark:hover:border-[#F59E0B]/45 text-right cursor-pointer space-y-3 transition-all active:scale-[0.99]"
        >
          <div className="flex items-center justify-between">
            <div className="w-11 h-11 rounded-xl bg-[#C81E1E]/10 dark:bg-[#C81E1E]/20 flex items-center justify-center text-[#C81E1E] dark:text-[#F87171]">
              <ClipboardCheck className="w-5 h-5" />
            </div>
            <span className="text-3xl font-extrabold font-mono-nums text-[#C81E1E] dark:text-[#F59E0B]">
              {initialList.length}
            </span>
          </div>
          <div>
            <h3 className="text-base font-extrabold text-[#111318] dark:text-[#F3F4F6]">سجل المسح الأولي</h3>
            <p className="text-xs text-[#525866] mt-1">عرض الأيام والمنافذ الجديدة التي سجلتها لأول مرة</p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => {
            setSection('RESCAN');
            setSelectedDay(null);
          }}
          className="p-5 rounded-2xl ringo-card hover:border-[#D97706]/50 dark:hover:border-[#F59E0B]/45 text-right cursor-pointer space-y-3 transition-all active:scale-[0.99]"
        >
          <div className="flex items-center justify-between">
            <div className="w-11 h-11 rounded-xl bg-[#D97706]/12 dark:bg-[#F59E0B]/15 flex items-center justify-center text-[#B45309] dark:text-[#F59E0B]">
              <RefreshCcw className="w-5 h-5" />
            </div>
            <span className="text-3xl font-extrabold font-mono-nums text-[#B45309] dark:text-[#F59E0B]">
              {rescanList.length}
            </span>
          </div>
          <div>
            <h3 className="text-base font-extrabold text-[#111318] dark:text-[#F3F4F6]">سجل إعادة المسح</h3>
            <p className="text-xs text-[#525866] mt-1">عرض زيارات إعادة المسح بما فيها المنفذة بتكليف إداري</p>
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
          className="inline-flex items-center gap-1.5 min-h-[36px] px-2 font-bold text-[#C81E1E] dark:text-[#F59E0B] cursor-pointer"
        >
          <ArrowRight className="w-4 h-4" />
          {selectedDay ? 'قائمة الأيام' : 'سجل المسح'}
        </button>
        <span className="font-extrabold text-[#374151] dark:text-[#E5E7EB] truncate">
          {section === 'INITIAL' ? 'سجل المسح الأولي' : 'سجل إعادة المسح'}
          {selectedDay ? ` · ${selectedDay}` : ''}
        </span>
      </div>

      {!selectedDay ? (
        days.length === 0 ? (
          <div className="p-10 rounded-2xl ringo-card text-center text-[#525866]">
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
                  className="w-full p-4 rounded-2xl ringo-card hover:border-[#D97706]/50 flex items-center justify-between text-right cursor-pointer transition-all active:scale-[0.99]"
                >
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-[#D97706]/12 dark:bg-[#F59E0B]/15 flex items-center justify-center text-[#B45309] dark:text-[#F59E0B] shrink-0">
                      <CalendarDays className="w-5 h-5" />
                    </div>
                    <div>
                      <div className="font-mono-nums font-extrabold text-sm text-[#111318] dark:text-[#F3F4F6]">
                        {day}
                      </div>
                      <div className="text-[11px] text-[#525866] mt-0.5">
                        المعتمد: {approvedCount}
                        {delegatedCount > 0 ? ` · بتكليف إداري: ${delegatedCount}` : ''}
                      </div>
                    </div>
                  </div>
                  <span className="text-base font-extrabold font-mono-nums text-[#C81E1E] dark:text-[#F59E0B]">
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
                className="w-full p-4 rounded-2xl ringo-card hover:border-[#D97706]/50 text-right cursor-pointer flex items-center justify-between gap-3 transition-all active:scale-[0.99]"
              >
                <div className="min-w-0">
                  <div className="font-bold text-sm text-[#111318] dark:text-[#F3F4F6] truncate">
                    {String(snap.outletName || '—')}
                  </div>
                  <div className="text-[11px] text-[#525866] mt-0.5">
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
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 p-3.5 rounded-xl bg-[#F9FAFB] dark:bg-[#14171F] border border-[#E5E7EB] dark:border-[#2A2F3A]">
              <div>النوع: <strong>{ARABIC_LABELS.scanType[String(selectedVisit.scanType)]}</strong></div>
              <div>التاريخ: <strong className="font-mono-nums">{String(selectedVisit.workDate)}</strong></div>
              <div>
                المنفذ:{' '}
                <strong>
                  {String(
                    (selectedVisit.snapshotJson as Record<string, unknown>)?.outletName ||
                      selectedVisit.outletName ||
                      '—',
                  )}
                </strong>
              </div>
              <div>
                المالك / المسؤول:{' '}
                <strong>
                  {String(
                    (selectedVisit.snapshotJson as Record<string, unknown>)?.ownerName ||
                      selectedVisit.ownerName ||
                      '—',
                  )}
                </strong>
              </div>
              <div>
                رقم هاتف المالك / المسؤول:{' '}
                <strong className="font-mono-nums text-[#991B1B] dark:text-[#F59E0B]" dir="ltr">
                  {String(
                    (selectedVisit.snapshotJson as Record<string, unknown>)?.ownerPhone ||
                      selectedVisit.ownerPhone ||
                      '—',
                  )}
                </strong>
              </div>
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
              <div>المنافس: <strong>{String(selectedVisit.competitorName || '—')}</strong></div>
              <div>المنطقة: <strong>{String(selectedVisit.areaText || '—')}</strong></div>
              <div className="sm:col-span-2">الملاحظة: <strong>{String(selectedVisit.note || '—')}</strong></div>
            </div>

            <button
              type="button"
              onClick={() => openOutletTimeline(Number(selectedVisit.outletId))}
              className="w-full sm:w-auto min-h-[42px] px-4 rounded-xl border border-[#D97706]/35 dark:border-[#F59E0B]/30 bg-[#D97706]/[0.07] dark:bg-[#F59E0B]/[0.08] inline-flex items-center justify-center gap-1.5 text-[#A51717] dark:text-[#F59E0B] font-bold cursor-pointer"
            >
              <History className="w-4 h-4" /> عرض التسلسل الزمني الكامل لهذا المنفذ
            </button>

            {outletTimeline && (
              <div className="space-y-2 pt-2 border-t border-[#E5E7EB] dark:border-[#2A2F3A]">
                <h5 className="font-extrabold text-[#111318] dark:text-[#E5E7EB]">
                  التاريخ الدائم للمنفذ ({outletTimeline.length} زيارة)
                </h5>
                {outletTimeline.map((h) => (
                  <div
                    key={String(h.id)}
                    className="p-3 rounded-xl bg-[#F9FAFB] dark:bg-[#14171F] border border-[#E5E7EB] dark:border-[#2A2F3A] flex items-center justify-between gap-2"
                  >
                    <div>
                      <span className="font-mono-nums font-bold">{String(h.visitCode)}</span> ·{' '}
                      {ARABIC_LABELS.scanType[String(h.scanType)]} · {String(h.performedByName)}
                    </div>
                    <span className="font-mono-nums text-[#525866]">{String(h.workDate)}</span>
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
              ['INITIAL', 'تقرير المسح الأولي (منفصل)'],
              ['RESCAN', 'تقرير إعادة المسح (منفصل)'],
              ['COMPREHENSIVE', 'التقرير الشامل (الوظيفتين)'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setReportType(id)}
              className={`flex-1 py-2.5 px-3 min-h-[40px] rounded-lg font-bold whitespace-nowrap cursor-pointer transition-all ${
                reportType === id
                  ? 'bg-white dark:bg-[#1E222B] text-[#C81E1E] dark:text-[#F59E0B] shadow-xs'
                  : 'text-[#525866] dark:text-[#9CA3AF]'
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
                  : 'border border-[#E5E7EB] dark:border-white/[0.11] text-[#525866] dark:text-[#D1D5DB] hover:bg-[#F9FAFB] dark:hover:bg-white/[0.04]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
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
          <div className="col-span-2 sm:col-span-1">
            <label className="block text-[10px] font-bold text-[#9CA3AF] mb-1">المنطقة</label>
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
          <Loader2 className="w-6 h-6 animate-spin text-[#D97706]" />
        </div>
      ) : report ? (
        <ReportResultView report={report} />
      ) : null}
    </div>
  );
}
