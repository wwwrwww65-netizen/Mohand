import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  FileSpreadsheet,
  FileText,
  ImageOff,
  Loader2,
  Monitor,
  Moon,
  Search,
  Sun,
  X,
} from 'lucide-react';
import { motion } from 'motion/react';
import { useTheme, type ThemeMode } from '../context/ThemeContext.tsx';
import { fetchProtectedPhoto } from '../lib/api.ts';
import {
  copyTextToClipboard,
  exportReportToExcel,
  exportReportToPdf,
} from '../lib/export-utils.ts';
import { ARABIC_LABELS } from '../shared/business-rules.ts';
import type { ProductSize, ReportSummary } from '../shared/types.ts';

export function RingoLogo({
  size = 'md',
  inverted = false,
}: {
  size?: 'sm' | 'md' | 'lg';
  inverted?: boolean;
}) {
  const dim =
    size === 'sm' ? 'w-8 h-8 rounded-xl' : size === 'lg' ? 'w-11 h-11 rounded-2xl' : 'w-9 h-9 rounded-xl';
  const textSize = size === 'sm' ? 'text-base' : size === 'lg' ? 'text-2xl' : 'text-lg';
  return (
    <div className="inline-flex items-center gap-2.5 shrink-0 select-none">
      <div
        className={`${dim} relative flex items-center justify-center overflow-hidden border border-[#E5B84B]/45 shadow-sm shadow-[#B91C2E]/25`}
        style={{
          background: 'linear-gradient(145deg, #D92638 0%, #9E1224 58%, #5D0914 100%)',
        }}
      >
        <svg viewBox="0 0 36 36" className="w-5 h-5" fill="none" aria-hidden="true">
          <circle cx="18" cy="18" r="11" stroke="#F4D37A" strokeWidth="2.4" />
          <path
            d="M18 7A11 11 0 0 1 29 18"
            stroke="#34D399"
            strokeWidth="2.8"
            strokeLinecap="round"
          />
          <circle cx="18" cy="18" r="3.6" fill="#F4D37A" />
        </svg>
      </div>
      <div className="flex items-baseline gap-1 whitespace-nowrap">
        <span
          className={`${textSize} font-display font-extrabold tracking-tight ${
            inverted ? 'text-white' : 'text-[#141112] dark:text-[#F5F3EF]'
          }`}
        >
          RINGO
        </span>
      </div>
    </div>
  );
}

export function ThemeSwitcher({ compact = false }: { compact?: boolean }) {
  const { mode, setMode } = useTheme();
  const options: Array<{ id: ThemeMode; label: string; icon: React.ReactNode }> = [
    { id: 'light', label: 'نهاري', icon: <Sun className="w-3.5 h-3.5" /> },
    { id: 'dark', label: 'ليلي', icon: <Moon className="w-3.5 h-3.5" /> },
    { id: 'system', label: 'تلقائي', icon: <Monitor className="w-3.5 h-3.5" /> },
  ];

  return (
    <div
      className="inline-flex items-center gap-0.5 p-1 rounded-xl ringo-seg"
      role="group"
      aria-label="تغيير المظهر"
    >
      {options.map((o) => {
        const active = mode === o.id;
        return (
          <button
            key={o.id}
            type="button"
            onClick={() => setMode(o.id)}
            title={o.label}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-all duration-150 whitespace-nowrap shrink-0 cursor-pointer ${
              active
                ? 'bg-white dark:bg-[#231B1E] text-[#B91C2E] dark:text-[#E5B84B] shadow-xs border border-stone-200/80 dark:border-[#E5B84B]/25'
                : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-100 border border-transparent'
            }`}
          >
            {o.icon}
            {!compact && <span>{o.label}</span>}
          </button>
        );
      })}
    </div>
  );
}

export function StatusText({
  tone,
  label,
}: {
  tone: 'success' | 'warning' | 'danger' | 'info' | 'neutral';
  label: string;
}) {
  const colorMap = {
    success: 'text-[#0F7A52] dark:text-[#34D399]',
    warning: 'text-[#B47D09] dark:text-[#E5B84B]',
    danger: 'text-[#B91C2E] dark:text-[#FB7185]',
    info: 'text-[#9E1224] dark:text-[#F4D37A]',
    neutral: 'text-stone-600 dark:text-stone-400',
  };
  return <span className={`text-xs font-bold whitespace-nowrap ${colorMap[tone]}`}>{label}</span>;
}

export function ProtectedVisitPhoto({
  photoId,
  alt = 'صورة إثبات الزيارة',
  className = 'w-full h-48 object-cover rounded-xl',
}: {
  photoId: number | null | undefined;
  alt?: string;
  className?: string;
}) {
  const [src, setSrc] = useState<string | null>(null);
  const [loading, setLoading] = useState(Boolean(photoId));

  useEffect(() => {
    let active = true;
    if (!photoId) {
      setLoading(false);
      setSrc(null);
      return;
    }
    setLoading(true);
    fetchProtectedPhoto(photoId).then((data) => {
      if (active) {
        setSrc(data);
        setLoading(false);
      }
    });
    return () => {
      active = false;
    };
  }, [photoId]);

  if (loading) {
    return (
      <div
        className={`${className} bg-stone-100 dark:bg-white/[0.04] flex items-center justify-center`}
      >
        <Loader2 className="w-5 h-5 animate-spin text-[#C69214]" />
      </div>
    );
  }
  if (!src) {
    return (
      <div
        className={`${className} bg-stone-100 dark:bg-white/[0.04] border border-stone-200 dark:border-white/[0.08] flex flex-col items-center justify-center gap-1.5 text-stone-400 dark:text-stone-500`}
      >
        <ImageOff className="w-6 h-6" />
        <span className="text-xs">لا توجد صورة مرفقة</span>
      </div>
    );
  }
  return <img src={src} alt={alt} referrerPolicy="no-referrer" className={className} />;
}

/**
 * Modern Dual-Form Modal:
 * - Mobile (< sm): Native bottom sheet sliding smoothly from bottom with grab handle
 * - Desktop (sm+): Centered architectural modal dialog
 */
export function Modal({
  open,
  onClose,
  title,
  maxWidth = 'max-w-2xl',
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  maxWidth?: string;
  children: React.ReactNode;
}) {
  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4 bg-[#0B0608]/65 backdrop-blur-md no-print"
      onClick={onClose}
    >
      <motion.div
        initial={{ opacity: 0, y: 24, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
        className={`w-full ${maxWidth} max-h-[92vh] sm:max-h-[90vh] flex flex-col rounded-t-3xl sm:rounded-3xl ringo-card overflow-hidden`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="h-[2px] w-full bg-gradient-to-l from-[#B91C2E] via-[#D4A024] to-[#0F7A52]" />
        <div className="sm:hidden flex justify-center pt-2.5 pb-1">
          <div className="w-10 h-1.5 rounded-full bg-stone-300 dark:bg-white/20" />
        </div>
        <div className="flex items-center justify-between px-4 sm:px-6 py-3.5 sm:py-4 border-b border-stone-200/80 dark:border-white/[0.08]">
          <h3 className="text-sm sm:text-base font-display font-bold text-[#141112] dark:text-[#F5F3EF] truncate">
            {title}
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="w-10 h-10 rounded-xl flex items-center justify-center text-stone-500 hover:text-[#B91C2E] dark:hover:text-[#E5B84B] hover:bg-stone-100 dark:hover:bg-white/[0.06] transition-colors cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
        <div className="p-4 sm:p-6 overflow-y-auto pb-safe">{children}</div>
      </motion.div>
    </div>
  );
}

export function ReportResultView({ report }: { report: ReportSummary }) {
  const [copied, setCopied] = useState(false);
  const [excelLoading, setExcelLoading] = useState(false);
  const [excelDone, setExcelDone] = useState(false);
  const [pdfLoading, setPdfLoading] = useState(false);
  const [pdfDone, setPdfDone] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const [showCopyPreview, setShowCopyPreview] = useState(false);

  // Interactive table filters
  const [tableSearch, setTableSearch] = useState('');
  const [availFilter, setAvailFilter] = useState<'ALL' | 'AVAILABLE' | 'UNAVAILABLE'>('ALL');

  const filteredRecords = useMemo(() => {
    const q = tableSearch.trim().toLowerCase();
    return report.records.filter((r) => {
      if (availFilter !== 'ALL' && r.availabilityStatus !== availFilter) return false;
      if (!q) return true;
      return (
        r.outletName.toLowerCase().includes(q) ||
        r.ownerName.toLowerCase().includes(q) ||
        r.ownerPhone.toLowerCase().includes(q) ||
        r.visitCode.toLowerCase().includes(q) ||
        r.areaText.toLowerCase().includes(q) ||
        r.performedByName.toLowerCase().includes(q) ||
        r.competitorName.toLowerCase().includes(q)
      );
    });
  }, [report.records, tableSearch, availFilter]);

  const handleCopy = async () => {
    const ok = await copyTextToClipboard(report.copyText);
    if (ok) {
      setCopied(true);
      setTimeout(() => setCopied(false), 2200);
    }
  };

  const handleExportExcel = async () => {
    setExcelLoading(true);
    setExportError(null);
    try {
      await exportReportToExcel(report);
      setExcelDone(true);
      setTimeout(() => setExcelDone(false), 2400);
    } catch (err) {
      setExportError(`تعذر تصدير ملف Excel: ${(err as Error).message}`);
    } finally {
      setExcelLoading(false);
    }
  };

  const handleExportPdf = async () => {
    setPdfLoading(true);
    setExportError(null);
    try {
      await exportReportToPdf(report);
      setPdfDone(true);
      setTimeout(() => setPdfDone(false), 2400);
    } catch (err) {
      setExportError(`تعذر تصدير ملف PDF: ${(err as Error).message}`);
    } finally {
      setPdfLoading(false);
    }
  };

  const availPct =
    report.uniqueOutletsCount > 0
      ? Math.round((report.availableUniqueOutlets / report.uniqueOutletsCount) * 100)
      : 0;
  const maxSizeCount = Math.max(1, report.sizeSmallCount, report.sizeMediumCount, report.sizeLargeCount);
  const totalSources = Math.max(1, report.companyDistributorCount + report.otherSourceCount);
  const companyPct = Math.round((report.companyDistributorCount / totalSources) * 100);

  return (
    <div className="space-y-5">
      {/* Executive Header & Real Export Controls */}
      <div className="p-4 sm:p-5 rounded-2xl ringo-card space-y-4 no-print">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="min-w-0">
            <h3 className="text-base sm:text-lg font-display font-extrabold text-[#141112] dark:text-[#F5F3EF]">
              {report.reportType === 'INITIAL'
                ? 'تقرير المسح الأولي'
                : report.reportType === 'RESCAN'
                  ? 'تقرير إعادة المسح'
                  : 'التقرير الميداني الشامل'}
            </h3>
            <p className="text-xs text-stone-500 dark:text-stone-400 mt-1 tabular-nums">
              الفترة: {report.dateFrom} إلى {report.dateTo}
              {report.promoterName ? ` · المروج: ${report.promoterName}` : ' · جميع المروجين'}
            </p>
          </div>

          <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={excelLoading}
              onClick={handleExportExcel}
              className="ringo-btn-emerald inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[44px] rounded-xl text-xs font-bold cursor-pointer whitespace-nowrap disabled:opacity-60"
            >
              {excelLoading ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : excelDone ? (
                <Check className="w-4 h-4" />
              ) : (
                <FileSpreadsheet className="w-4 h-4" />
              )}
              <span>{excelLoading ? 'جاري التجهيز...' : excelDone ? 'تم تنزيل Excel' : 'تصدير Excel'}</span>
            </button>

            <button
              type="button"
              disabled={pdfLoading}
              onClick={handleExportPdf}
              className="ringo-btn-crimson inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[44px] rounded-xl text-xs font-bold cursor-pointer whitespace-nowrap disabled:opacity-60"
            >
              {pdfLoading ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : pdfDone ? (
                <Check className="w-4 h-4" />
              ) : (
                <Download className="w-4 h-4" />
              )}
              <span>{pdfLoading ? 'جاري الإنشاء...' : pdfDone ? 'تم تنزيل PDF' : 'تصدير PDF'}</span>
            </button>

            <button
              type="button"
              onClick={handleCopy}
              className="col-span-2 sm:col-span-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[44px] rounded-xl text-xs font-bold border border-[#C69214]/45 bg-[#C69214]/10 text-[#8A6108] dark:text-[#F4D37A] hover:bg-[#C69214]/18 transition-colors cursor-pointer whitespace-nowrap"
            >
              {copied ? (
                <Check className="w-4 h-4 text-[#0F7A52] dark:text-[#34D399]" />
              ) : (
                <Copy className="w-4 h-4" />
              )}
              <span>{copied ? 'تم نسخ الملخص' : 'نسخ النص الجاهز'}</span>
            </button>
          </div>
        </div>

        {exportError && (
          <div className="p-3 rounded-xl bg-[#B91C2E]/10 dark:bg-[#B91C2E]/20 border border-[#B91C2E]/30 text-xs font-semibold text-[#9E1224] dark:text-[#FDA4AF]">
            {exportError}
          </div>
        )}
      </div>

      {/* Executive KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="p-4 rounded-2xl ringo-card">
          <p className="text-[11px] font-semibold text-stone-500 dark:text-stone-400">
            المنافذ الفريدة (دون تكرار)
          </p>
          <p className="text-2xl sm:text-3xl font-display font-extrabold text-[#141112] dark:text-[#F5F3EF] mt-1.5 tabular-nums">
            {report.uniqueOutletsCount}
          </p>
          <div className="h-1 w-10 mt-3 rounded-full bg-[#C69214]" />
        </div>

        <div className="p-4 rounded-2xl ringo-card">
          <p className="text-[11px] font-semibold text-stone-500 dark:text-stone-400">
            إجمالي الزيارات المعتمدة
          </p>
          <p className="text-2xl sm:text-3xl font-display font-extrabold text-[#B91C2E] dark:text-[#FB7185] mt-1.5 tabular-nums">
            {report.totalVisitsCount}
          </p>
          <p className="text-[11px] text-stone-500 dark:text-stone-400 mt-1.5 tabular-nums">
            أولي: {report.initialScansCount} · إعادة: {report.rescanVisitsCount}
          </p>
        </div>

        <div className="p-4 rounded-2xl ringo-card">
          <p className="text-[11px] font-semibold text-stone-500 dark:text-stone-400">
            نسبة التوفر (آخر حالة)
          </p>
          <div className="flex items-baseline gap-2 mt-1.5 tabular-nums">
            <span className="text-2xl sm:text-3xl font-display font-extrabold text-[#0F7A52] dark:text-[#34D399]">
              {availPct}%
            </span>
            <span className="text-xs font-semibold text-stone-500 dark:text-stone-400">
              ({report.availableUniqueOutlets} / {report.unavailableUniqueOutlets})
            </span>
          </div>
          <div className="mt-2.5 h-1.5 w-full rounded-full bg-[#B91C2E]/20 overflow-hidden">
            <div
              className="h-full rounded-full bg-[#0F7A52] dark:bg-[#10B981] transition-all duration-300"
              style={{ width: `${availPct}%` }}
            />
          </div>
        </div>

        <div className="p-4 rounded-2xl ringo-card">
          <p className="text-[11px] font-semibold text-stone-500 dark:text-stone-400">
            مصادر التوريد
          </p>
          <div className="flex items-baseline justify-between mt-2 text-xs tabular-nums">
            <span className="font-bold text-[#0F7A52] dark:text-[#34D399]">
              موزع الشركة: {report.companyDistributorCount}
            </span>
            <span className="font-bold text-[#C69214] dark:text-[#E5B84B]">
              أخرى: {report.otherSourceCount}
            </span>
          </div>
          <div className="mt-2.5 h-1.5 w-full rounded-full bg-[#C69214]/25 overflow-hidden">
            <div
              className="h-full rounded-full bg-[#0F7A52] dark:bg-[#10B981]"
              style={{ width: `${report.companyDistributorCount + report.otherSourceCount > 0 ? companyPct : 0}%` }}
            />
          </div>
          <p className="text-[11px] text-stone-500 dark:text-stone-400 mt-1.5 tabular-nums">
            بتكليف إداري: {report.delegatedVisitsCount} زيارة
          </p>
        </div>
      </div>

      {/* Product Sizes Visual Breakdown */}
      <div className="p-4 sm:p-5 rounded-2xl ringo-card space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="text-xs sm:text-sm font-display font-bold text-[#141112] dark:text-[#F5F3EF]">
            توزيع الأصناف المتوفرة في المنافذ الفريدة
          </h4>
          <span className="text-[11px] text-stone-500 dark:text-stone-400">
            يُحتسب وفق آخر عملية مسح معتمدة لكل منفذ دون تكرار
          </span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
          {[
            { label: 'الصنف الصغير', count: report.sizeSmallCount, bar: 'bg-[#0F7A52] dark:bg-[#10B981]' },
            { label: 'الصنف الوسط', count: report.sizeMediumCount, bar: 'bg-[#C69214] dark:bg-[#E5B84B]' },
            { label: 'الصنف الكبير', count: report.sizeLargeCount, bar: 'bg-[#B91C2E] dark:bg-[#FB7185]' },
          ].map((item) => (
            <div
              key={item.label}
              className="p-3 rounded-xl bg-[#FAF9F7] dark:bg-white/[0.03] border border-stone-200/70 dark:border-white/[0.06] space-y-2"
            >
              <div className="flex items-center justify-between">
                <span className="font-semibold text-stone-700 dark:text-stone-200">{item.label}</span>
                <span className="font-mono-nums font-bold text-[#141112] dark:text-white">
                  {item.count}
                </span>
              </div>
              <div className="h-1.5 rounded-full bg-stone-200/80 dark:bg-white/[0.08] overflow-hidden">
                <div
                  className={`h-full rounded-full ${item.bar}`}
                  style={{ width: `${Math.round((item.count / maxSizeCount) * 100)}%` }}
                />
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Collapsible Copy-Ready Summary Text */}
      <div className="rounded-2xl ringo-card overflow-hidden">
        <button
          type="button"
          onClick={() => setShowCopyPreview((v) => !v)}
          className="w-full px-4 sm:px-5 py-3.5 flex items-center justify-between text-xs font-bold text-[#8A6108] dark:text-[#E5B84B] hover:bg-[#FAF8F4] dark:hover:bg-white/[0.02] transition-colors cursor-pointer"
        >
          <span className="inline-flex items-center gap-2">
            <FileText className="w-4 h-4" />
            <span>الملخص النصي الجاهز للمشاركة والنسخ</span>
          </span>
          {showCopyPreview ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
        </button>
        {showCopyPreview && (
          <div className="px-4 sm:px-5 pb-4 pt-2 border-t border-stone-200/70 dark:border-white/[0.06] bg-[#FAF9F7] dark:bg-white/[0.02]">
            <pre className="text-xs leading-6 text-stone-800 dark:text-stone-200 whitespace-pre-wrap font-sans">
              {report.copyText}
            </pre>
          </div>
        )}
      </div>

      {/* Detailed Visits Section: Filter Bar + Mobile Cards + Desktop Table */}
      <div className="space-y-3">
        <div className="p-3.5 sm:p-4 rounded-2xl ringo-card flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-stone-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={tableSearch}
              onChange={(e) => setTableSearch(e.target.value)}
              placeholder="ابحث داخل الجدول (المنفذ، المالك، المنطقة، المنافس، الكود)..."
              className="ringo-input w-full pr-10 pl-3.5 py-2.5 min-h-[42px] rounded-xl text-xs"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between sm:justify-end gap-2.5">
            <div className="inline-flex items-center gap-1 p-1 rounded-xl ringo-seg">
              {(
                [
                  ['ALL', 'الكل'],
                  ['AVAILABLE', 'متوفر'],
                  ['UNAVAILABLE', 'غير متوفر'],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setAvailFilter(id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
                    availFilter === id
                      ? 'bg-white dark:bg-[#231B1E] text-[#B91C2E] dark:text-[#E5B84B] shadow-xs'
                      : 'text-stone-600 dark:text-stone-400'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            <span className="text-xs font-mono-nums text-stone-500 dark:text-stone-400 whitespace-nowrap">
              {filteredRecords.length} / {report.records.length} زيارة
            </span>
          </div>
        </div>

        {/* Mobile Cards View (< md) */}
        <div className="md:hidden space-y-3">
          {filteredRecords.length === 0 ? (
            <div className="p-8 rounded-2xl ringo-card text-center text-xs text-stone-500 dark:text-stone-400">
              لا توجد عمليات مسح مطابقة ضمن الفلاتر المختارة
            </div>
          ) : (
            filteredRecords.map((r, idx) => (
              <div key={r.id} className="p-4 rounded-2xl ringo-card space-y-3 text-xs">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-display font-bold text-sm text-[#141112] dark:text-[#F5F3EF] truncate">
                      {idx + 1}. {r.outletName}
                    </div>
                    <div className="text-[11px] text-stone-500 dark:text-stone-400 mt-0.5">
                      {r.ownerName} · <span dir="ltr" className="font-mono-nums">{r.ownerPhone}</span>
                    </div>
                  </div>
                  <StatusText
                    tone={r.availabilityStatus === 'AVAILABLE' ? 'success' : 'danger'}
                    label={r.availabilityStatus === 'AVAILABLE' ? 'متوفر' : 'غير متوفر'}
                  />
                </div>

                <div className="grid grid-cols-2 gap-x-3 gap-y-2 pt-2.5 border-t border-stone-100 dark:border-white/[0.06] text-[11px]">
                  <div>
                    <span className="text-stone-400">العملية: </span>
                    <span className="font-mono-nums font-semibold text-[#141112] dark:text-stone-200">
                      {r.visitCode}
                    </span>
                  </div>
                  <div>
                    <span className="text-stone-400">النوع: </span>
                    <span className="font-semibold text-[#B91C2E] dark:text-[#E5B84B]">
                      {ARABIC_LABELS.scanType[r.scanType]}
                    </span>
                  </div>
                  <div>
                    <span className="text-stone-400">الأصناف: </span>
                    <span className="font-medium text-stone-700 dark:text-stone-200">
                      {r.productSizes.length > 0
                        ? r.productSizes.map((s) => ARABIC_LABELS.sizes[s as ProductSize] || s).join(' · ')
                        : '—'}
                    </span>
                  </div>
                  <div>
                    <span className="text-stone-400">المصدر: </span>
                    <span className="font-medium text-stone-700 dark:text-stone-200">
                      {r.availabilitySource
                        ? ARABIC_LABELS.availabilitySource[r.availabilitySource]
                        : '—'}
                    </span>
                  </div>
                  <div>
                    <span className="text-stone-400">المنافس: </span>
                    <span className="font-medium text-stone-700 dark:text-stone-200">
                      {r.competitorName}
                    </span>
                  </div>
                  <div>
                    <span className="text-stone-400">التاريخ: </span>
                    <span className="font-mono-nums text-stone-600 dark:text-stone-300">
                      {r.workDate}
                    </span>
                  </div>
                  <div className="col-span-2">
                    <span className="text-stone-400">المنطقة: </span>
                    <span className="font-medium text-stone-700 dark:text-stone-200">{r.areaText}</span>
                  </div>
                  <div className="col-span-2 text-stone-500 dark:text-stone-400">
                    الموزع: {r.distributorName} · المشرف: {r.supervisorName} · المروج: {r.performedByName}
                  </div>
                </div>
              </div>
            ))
          )}
        </div>

        {/* Desktop High-Density Table (md+) */}
        <div className="hidden md:block overflow-x-auto rounded-2xl ringo-card">
          <table className="w-full text-right text-xs">
            <thead className="bg-[#F4F1EB] dark:bg-white/[0.04] text-stone-600 dark:text-stone-300 border-b border-stone-200/80 dark:border-white/[0.08]">
              <tr>
                <th className="py-3.5 px-3 font-bold text-center w-10">#</th>
                <th className="py-3.5 px-3.5 font-bold whitespace-nowrap">العملية</th>
                <th className="py-3.5 px-3.5 font-bold whitespace-nowrap">المنفذ والمالك</th>
                <th className="py-3.5 px-3.5 font-bold whitespace-nowrap">التوفر والأصناف</th>
                <th className="py-3.5 px-3.5 font-bold whitespace-nowrap">المصدر والمنافس</th>
                <th className="py-3.5 px-3.5 font-bold whitespace-nowrap">الموزع والمشرف</th>
                <th className="py-3.5 px-3.5 font-bold whitespace-nowrap">المنطقة</th>
                <th className="py-3.5 px-3.5 font-bold whitespace-nowrap">المروج المنفذ</th>
                <th className="py-3.5 px-3.5 font-bold whitespace-nowrap">التاريخ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100 dark:divide-white/[0.06]">
              {filteredRecords.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-12 text-center text-stone-500 dark:text-stone-400">
                    لا توجد عمليات مسح معتمدة ضمن الفلاتر والفترة المحددة
                  </td>
                </tr>
              ) : (
                filteredRecords.map((r, idx) => (
                  <tr
                    key={r.id}
                    className="hover:bg-[#C69214]/[0.045] dark:hover:bg-white/[0.025] transition-colors"
                  >
                    <td className="py-3 px-3 text-center font-mono-nums text-stone-400">
                      {idx + 1}
                    </td>
                    <td className="py-3 px-3.5 whitespace-nowrap">
                      <div className="font-mono-nums font-bold text-[#141112] dark:text-[#F5F3EF]">
                        {r.visitCode}
                      </div>
                      <div className="text-[11px] font-semibold text-[#B91C2E] dark:text-[#E5B84B]">
                        {ARABIC_LABELS.scanType[r.scanType]}
                        {r.isDelegated ? ' · بتكليف إداري' : ''}
                      </div>
                    </td>
                    <td className="py-3 px-3.5">
                      <div className="font-bold text-[#141112] dark:text-[#F5F3EF]">{r.outletName}</div>
                      <div className="text-[11px] text-stone-500 dark:text-stone-400">
                        {r.ownerName} · <span dir="ltr" className="font-mono-nums">{r.ownerPhone}</span>
                      </div>
                    </td>
                    <td className="py-3 px-3.5">
                      <StatusText
                        tone={r.availabilityStatus === 'AVAILABLE' ? 'success' : 'danger'}
                        label={r.availabilityStatus === 'AVAILABLE' ? 'متوفر' : 'غير متوفر'}
                      />
                      {r.productSizes.length > 0 && (
                        <div className="text-[11px] text-stone-500 dark:text-stone-400 mt-0.5">
                          {r.productSizes
                            .map((s) => ARABIC_LABELS.sizes[s as ProductSize] || s)
                            .join(' · ')}
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-3.5">
                      <div className="font-medium text-stone-800 dark:text-stone-200">
                        {r.availabilitySource
                          ? ARABIC_LABELS.availabilitySource[r.availabilitySource]
                          : '—'}
                      </div>
                      <div className="text-[11px] text-stone-500 dark:text-stone-400">
                        المنافس: {r.competitorName}
                      </div>
                    </td>
                    <td className="py-3 px-3.5">
                      <div className="font-medium text-stone-800 dark:text-stone-200">{r.distributorName}</div>
                      <div className="text-[11px] text-stone-500 dark:text-stone-400">
                        {r.supervisorName}
                      </div>
                    </td>
                    <td className="py-3 px-3.5 text-stone-700 dark:text-stone-300">{r.areaText}</td>
                    <td className="py-3 px-3.5">
                      <div className="font-medium text-stone-800 dark:text-stone-200">{r.performedByName}</div>
                      {r.isDelegated && (
                        <div className="text-[11px] text-[#B47D09] dark:text-[#E5B84B]">
                          المالك الأصلي: {r.originalOwnerName}
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-3.5 whitespace-nowrap font-mono-nums text-stone-600 dark:text-stone-400">
                      {r.workDate}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
