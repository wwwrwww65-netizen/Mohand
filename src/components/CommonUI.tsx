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
        className={`${dim} relative flex items-center justify-center overflow-hidden bg-gradient-to-br from-[#B91C1C] to-[#7F1D1D] ring-1 ring-[#F59E0B]/50 shadow-sm shadow-[#991B1B]/30`}
      >
        <svg viewBox="0 0 36 36" className="w-5 h-5" fill="none" aria-hidden="true">
          <circle cx="18" cy="18" r="10.5" stroke="#FFFFFF" strokeWidth="2.5" strokeOpacity="0.94" />
          <path
            d="M18 7.5A10.5 10.5 0 0 1 28.5 18"
            stroke="#22C55E"
            strokeWidth="2.8"
            strokeLinecap="round"
          />
          <circle cx="18" cy="18" r="3.4" fill="#F59E0B" />
        </svg>
      </div>
      <div className="flex items-baseline gap-1 whitespace-nowrap">
        <span
          className={`${textSize} font-display font-extrabold tracking-tight ${
            inverted ? 'text-white' : 'text-[#111318] dark:text-[#F3F4F6]'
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
                ? 'bg-white dark:bg-[#1E222B] text-[#991B1B] dark:text-[#F59E0B] shadow-xs border border-[#E5E7EB] dark:border-[#2A2F3A]'
                : 'text-[#525866] dark:text-[#9CA3AF] hover:text-[#111318] dark:hover:text-[#F3F4F6] border border-transparent'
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
    success: 'text-[#15803D] dark:text-[#22C55E]',
    warning: 'text-[#B45309] dark:text-[#F59E0B]',
    danger: 'text-[#991B1B] dark:text-[#F87171]',
    info: 'text-[#991B1B] dark:text-[#F59E0B]',
    neutral: 'text-[#525866] dark:text-[#9CA3AF]',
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
        className={`${className} bg-[#F3F4F6] dark:bg-[#1E222B] flex items-center justify-center`}
      >
        <Loader2 className="w-5 h-5 animate-spin text-[#C81E1E] dark:text-[#F87171]" />
      </div>
    );
  }
  if (!src) {
    return (
      <div
        className={`${className} bg-[#F9FAFB] dark:bg-[#14171F] border border-[#E5E7EB] dark:border-[#2A2F3A] flex flex-col items-center justify-center gap-1.5 text-[#9CA3AF] dark:text-[#6B7280]`}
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
 * - Desktop (sm+): Centered studio modal dialog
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
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4 bg-[#111318]/60 backdrop-blur-sm no-print"
      onClick={onClose}
    >
      <motion.div
        initial={{ opacity: 0, y: 20, scale: 0.985 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
        className={`w-full ${maxWidth} max-h-[92vh] sm:max-h-[90vh] flex flex-col rounded-t-3xl sm:rounded-2xl bg-white dark:bg-[#171A21] border border-[#E5E7EB] dark:border-[#2A2F3A] shadow-2xl overflow-hidden`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="h-1 w-full ringo-brand-stripe" />
        <div className="sm:hidden flex justify-center pt-2.5 pb-1">
          <div className="w-10 h-1 rounded-full bg-[#D1D5DB] dark:bg-[#374151]" />
        </div>
        <div className="flex items-center justify-between px-4 sm:px-6 py-3.5 sm:py-4 border-b border-[#E5E7EB] dark:border-[#2A2F3A]">
          <h3 className="text-sm sm:text-base font-display font-bold text-[#111318] dark:text-[#F3F4F6] truncate">
            {title}
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="w-9 h-9 rounded-xl flex items-center justify-center text-[#525866] dark:text-[#9CA3AF] hover:text-[#C81E1E] dark:hover:text-[#F87171] hover:bg-[#F3F4F6] dark:hover:bg-[#1E222B] transition-colors cursor-pointer shrink-0"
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
            <h3 className="text-base sm:text-lg font-display font-extrabold text-[#111318] dark:text-[#F3F4F6]">
              {report.reportType === 'INITIAL'
                ? 'تقرير المسح الأولي'
                : report.reportType === 'RESCAN'
                  ? 'تقرير إعادة المسح'
                  : 'التقرير الميداني الشامل'}
            </h3>
            <p className="text-xs text-[#525866] dark:text-[#9CA3AF] mt-1 tabular-nums">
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
              className="col-span-2 sm:col-span-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[44px] rounded-xl text-xs font-bold border border-[#FDE68A] dark:border-[#D97706]/35 bg-[#FFFBEB] dark:bg-[#D97706]/15 text-[#B45309] dark:text-[#F59E0B] hover:bg-[#FEF3C7] dark:hover:bg-[#D97706]/25 transition-colors cursor-pointer whitespace-nowrap"
            >
              {copied ? (
                <Check className="w-4 h-4 text-[#15803D] dark:text-[#22C55E]" />
              ) : (
                <Copy className="w-4 h-4" />
              )}
              <span>{copied ? 'تم نسخ الملخص' : 'نسخ النص الجاهز'}</span>
            </button>
          </div>
        </div>

        {exportError && (
          <div className="p-3 rounded-xl bg-[#FEF2F2] dark:bg-[#C81E1E]/15 border border-[#FECACA] dark:border-[#C81E1E]/30 text-xs font-semibold text-[#C81E1E] dark:text-[#FCA5A5]">
            {exportError}
          </div>
        )}
      </div>

      {/* Executive KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="p-4 rounded-2xl ringo-card">
          <p className="text-[11px] font-semibold text-[#525866] dark:text-[#9CA3AF]">
            المنافذ الفريدة (دون تكرار)
          </p>
          <p className="text-2xl sm:text-3xl font-display font-extrabold text-[#111318] dark:text-[#F3F4F6] mt-1.5 tabular-nums">
            {report.uniqueOutletsCount}
          </p>
          <div className="h-1 w-10 mt-3 rounded-full bg-[#D97706]" />
        </div>

        <div className="p-4 rounded-2xl ringo-card">
          <p className="text-[11px] font-semibold text-[#525866] dark:text-[#9CA3AF]">
            إجمالي الزيارات المعتمدة
          </p>
          <p className="text-2xl sm:text-3xl font-display font-extrabold text-[#C81E1E] dark:text-[#F87171] mt-1.5 tabular-nums">
            {report.totalVisitsCount}
          </p>
          <p className="text-[11px] text-[#525866] dark:text-[#9CA3AF] mt-1.5 tabular-nums">
            أولي: {report.initialScansCount} · إعادة: {report.rescanVisitsCount}
          </p>
        </div>

        <div className="p-4 rounded-2xl ringo-card">
          <p className="text-[11px] font-semibold text-[#525866] dark:text-[#9CA3AF]">
            نسبة التوفر (آخر حالة)
          </p>
          <div className="flex items-baseline gap-2 mt-1.5 tabular-nums">
            <span className="text-2xl sm:text-3xl font-display font-extrabold text-[#15803D] dark:text-[#22C55E]">
              {availPct}%
            </span>
            <span className="text-xs font-semibold text-[#525866] dark:text-[#9CA3AF]">
              ({report.availableUniqueOutlets} / {report.unavailableUniqueOutlets})
            </span>
          </div>
          <div className="mt-2.5 h-1.5 w-full rounded-full bg-[#FEE2E2] dark:bg-[#C81E1E]/25 overflow-hidden">
            <div
              className="h-full rounded-full bg-[#15803D] dark:bg-[#22C55E] transition-all duration-300"
              style={{ width: `${availPct}%` }}
            />
          </div>
        </div>

        <div className="p-4 rounded-2xl ringo-card">
          <p className="text-[11px] font-semibold text-[#525866] dark:text-[#9CA3AF]">
            مصادر التوريد
          </p>
          <div className="flex items-baseline justify-between mt-2 text-xs tabular-nums">
            <span className="font-bold text-[#15803D] dark:text-[#22C55E]">
              موزع الشركة: {report.companyDistributorCount}
            </span>
            <span className="font-bold text-[#D97706] dark:text-[#F59E0B]">
              أخرى: {report.otherSourceCount}
            </span>
          </div>
          <div className="mt-2.5 h-1.5 w-full rounded-full bg-[#FEF3C7] dark:bg-[#D97706]/25 overflow-hidden">
            <div
              className="h-full rounded-full bg-[#15803D] dark:bg-[#22C55E]"
              style={{ width: `${report.companyDistributorCount + report.otherSourceCount > 0 ? companyPct : 0}%` }}
            />
          </div>
          <p className="text-[11px] text-[#525866] dark:text-[#9CA3AF] mt-1.5 tabular-nums">
            بتكليف إداري: {report.delegatedVisitsCount} زيارة
          </p>
        </div>
      </div>

      {/* Product Sizes Visual Breakdown */}
      <div className="p-4 sm:p-5 rounded-2xl ringo-card space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="text-xs sm:text-sm font-display font-bold text-[#111318] dark:text-[#F3F4F6]">
            توزيع الأصناف المتوفرة في المنافذ الفريدة
          </h4>
          <span className="text-[11px] text-[#525866] dark:text-[#9CA3AF]">
            يُحتسب وفق آخر عملية مسح معتمدة لكل منفذ دون تكرار
          </span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
          {[
            { label: 'الصنف الصغير', count: report.sizeSmallCount, bar: 'bg-[#15803D] dark:bg-[#22C55E]' },
            { label: 'الصنف الوسط', count: report.sizeMediumCount, bar: 'bg-[#D97706] dark:bg-[#F59E0B]' },
            { label: 'الصنف الكبير', count: report.sizeLargeCount, bar: 'bg-[#C81E1E] dark:bg-[#F87171]' },
          ].map((item) => (
            <div
              key={item.label}
              className="p-3 rounded-xl bg-[#F9FAFB] dark:bg-[#14171F] border border-[#E5E7EB] dark:border-[#2A2F3A] space-y-2"
            >
              <div className="flex items-center justify-between">
                <span className="font-semibold text-[#374151] dark:text-[#E5E7EB]">{item.label}</span>
                <span className="font-mono-nums font-bold text-[#111318] dark:text-[#F3F4F6]">
                  {item.count}
                </span>
              </div>
              <div className="h-1.5 rounded-full bg-[#E5E7EB] dark:bg-[#2A2F3A] overflow-hidden">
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
          className="w-full px-4 sm:px-5 py-3.5 flex items-center justify-between text-xs font-bold text-[#B45309] dark:text-[#F59E0B] hover:bg-[#F9FAFB] dark:hover:bg-[#1E222B]/60 transition-colors cursor-pointer"
        >
          <span className="inline-flex items-center gap-2">
            <FileText className="w-4 h-4" />
            <span>الملخص النصي الجاهز للمشاركة والنسخ</span>
          </span>
          {showCopyPreview ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
        </button>
        {showCopyPreview && (
          <div className="px-4 sm:px-5 pb-4 pt-2 border-t border-[#E5E7EB] dark:border-[#2A2F3A] bg-[#F9FAFB] dark:bg-[#14171F]">
            <pre className="text-xs leading-6 text-[#374151] dark:text-[#E5E7EB] whitespace-pre-wrap font-sans">
              {report.copyText}
            </pre>
          </div>
        )}
      </div>

      {/* Detailed Visits Section: Filter Bar + Mobile Cards + Desktop Table */}
      <div className="space-y-3">
        <div className="p-3.5 sm:p-4 rounded-2xl ringo-card flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-[#9CA3AF] absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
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
                      ? 'bg-white dark:bg-[#1E222B] text-[#C81E1E] dark:text-[#F87171] shadow-xs'
                      : 'text-[#525866] dark:text-[#9CA3AF]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            <span className="text-xs font-mono-nums text-[#525866] dark:text-[#9CA3AF] whitespace-nowrap">
              {filteredRecords.length} / {report.records.length} زيارة
            </span>
          </div>
        </div>

        {/* Mobile Cards View (< md) */}
        <div className="md:hidden space-y-3">
          {filteredRecords.length === 0 ? (
            <div className="p-8 rounded-2xl ringo-card text-center text-xs text-[#525866] dark:text-[#9CA3AF]">
              لا توجد عمليات مسح مطابقة ضمن الفلاتر المختارة
            </div>
          ) : (
            filteredRecords.map((r, idx) => (
              <div key={r.id} className="p-4 rounded-2xl ringo-card space-y-3 text-xs">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-display font-bold text-sm text-[#111318] dark:text-[#F3F4F6] truncate">
                      {idx + 1}. {r.outletName}
                    </div>
                    <div className="text-[11px] text-[#525866] dark:text-[#9CA3AF] mt-0.5">
                      {r.ownerName} · <span dir="ltr" className="font-mono-nums">{r.ownerPhone}</span>
                    </div>
                  </div>
                  <StatusText
                    tone={r.availabilityStatus === 'AVAILABLE' ? 'success' : 'danger'}
                    label={r.availabilityStatus === 'AVAILABLE' ? 'متوفر' : 'غير متوفر'}
                  />
                </div>

                <div className="grid grid-cols-2 gap-x-3 gap-y-2 pt-2.5 border-t border-[#F3F4F6] dark:border-[#2A2F3A] text-[11px]">
                  <div>
                    <span className="text-[#9CA3AF]">العملية: </span>
                    <span className="font-mono-nums font-semibold text-[#111318] dark:text-[#E5E7EB]">
                      {r.visitCode}
                    </span>
                  </div>
                  <div>
                    <span className="text-[#9CA3AF]">النوع: </span>
                    <span className="font-semibold text-[#C81E1E] dark:text-[#F87171]">
                      {ARABIC_LABELS.scanType[r.scanType]}
                    </span>
                  </div>
                  <div>
                    <span className="text-[#9CA3AF]">الأصناف: </span>
                    <span className="font-medium text-[#374151] dark:text-[#E5E7EB]">
                      {r.productSizes.length > 0
                        ? r.productSizes.map((s) => ARABIC_LABELS.sizes[s as ProductSize] || s).join(' · ')
                        : '—'}
                    </span>
                  </div>
                  <div>
                    <span className="text-[#9CA3AF]">المصدر: </span>
                    <span className="font-medium text-[#374151] dark:text-[#E5E7EB]">
                      {r.availabilitySource
                        ? ARABIC_LABELS.availabilitySource[r.availabilitySource]
                        : '—'}
                    </span>
                  </div>
                  <div>
                    <span className="text-[#9CA3AF]">المنافس: </span>
                    <span className="font-medium text-[#374151] dark:text-[#E5E7EB]">
                      {r.competitorName}
                    </span>
                  </div>
                  <div>
                    <span className="text-[#9CA3AF]">التاريخ: </span>
                    <span className="font-mono-nums text-[#525866] dark:text-[#9CA3AF]">
                      {r.workDate}
                    </span>
                  </div>
                  <div className="col-span-2">
                    <span className="text-[#9CA3AF]">المنطقة: </span>
                    <span className="font-medium text-[#374151] dark:text-[#E5E7EB]">{r.areaText}</span>
                  </div>
                  <div className="col-span-2 text-[#525866] dark:text-[#9CA3AF]">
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
            <thead className="bg-[#F9FAFB] dark:bg-[#14171F] text-[#525866] dark:text-[#9CA3AF] border-b border-[#E5E7EB] dark:border-[#2A2F3A]">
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
            <tbody className="divide-y divide-[#F3F4F6] dark:divide-[#2A2F3A]">
              {filteredRecords.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-12 text-center text-[#525866] dark:text-[#9CA3AF]">
                    لا توجد عمليات مسح معتمدة ضمن الفلاتر والفترة المحددة
                  </td>
                </tr>
              ) : (
                filteredRecords.map((r, idx) => (
                  <tr
                    key={r.id}
                    className="hover:bg-[#F9FAFB] dark:hover:bg-[#1E222B]/60 transition-colors"
                  >
                    <td className="py-3 px-3 text-center font-mono-nums text-[#9CA3AF]">
                      {idx + 1}
                    </td>
                    <td className="py-3 px-3.5 whitespace-nowrap">
                      <div className="font-mono-nums font-bold text-[#111318] dark:text-[#F3F4F6]">
                        {r.visitCode}
                      </div>
                      <div className="text-[11px] font-semibold text-[#C81E1E] dark:text-[#F87171]">
                        {ARABIC_LABELS.scanType[r.scanType]}
                        {r.isDelegated ? ' · بتكليف إداري' : ''}
                      </div>
                    </td>
                    <td className="py-3 px-3.5">
                      <div className="font-bold text-[#111318] dark:text-[#F3F4F6]">{r.outletName}</div>
                      <div className="text-[11px] text-[#525866] dark:text-[#9CA3AF]">
                        {r.ownerName} · <span dir="ltr" className="font-mono-nums">{r.ownerPhone}</span>
                      </div>
                    </td>
                    <td className="py-3 px-3.5">
                      <StatusText
                        tone={r.availabilityStatus === 'AVAILABLE' ? 'success' : 'danger'}
                        label={r.availabilityStatus === 'AVAILABLE' ? 'متوفر' : 'غير متوفر'}
                      />
                      {r.productSizes.length > 0 && (
                        <div className="text-[11px] text-[#525866] dark:text-[#9CA3AF] mt-0.5">
                          {r.productSizes
                            .map((s) => ARABIC_LABELS.sizes[s as ProductSize] || s)
                            .join(' · ')}
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-3.5">
                      <div className="font-medium text-[#111318] dark:text-[#E5E7EB]">
                        {r.availabilitySource
                          ? ARABIC_LABELS.availabilitySource[r.availabilitySource]
                          : '—'}
                      </div>
                      <div className="text-[11px] text-[#525866] dark:text-[#9CA3AF]">
                        المنافس: {r.competitorName}
                      </div>
                    </td>
                    <td className="py-3 px-3.5">
                      <div className="font-medium text-[#111318] dark:text-[#E5E7EB]">{r.distributorName}</div>
                      <div className="text-[11px] text-[#525866] dark:text-[#9CA3AF]">
                        {r.supervisorName}
                      </div>
                    </td>
                    <td className="py-3 px-3.5 text-[#374151] dark:text-[#D1D5DB]">{r.areaText}</td>
                    <td className="py-3 px-3.5">
                      <div className="font-medium text-[#111318] dark:text-[#E5E7EB]">{r.performedByName}</div>
                      {r.isDelegated && (
                        <div className="text-[11px] text-[#B45309] dark:text-[#F59E0B]">
                          المالك الأصلي: {r.originalOwnerName}
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-3.5 whitespace-nowrap font-mono-nums text-[#525866] dark:text-[#9CA3AF]">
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
