import ExcelJS from 'exceljs';
import html2canvas from 'html2canvas-pro';
import { jsPDF } from 'jspdf';
import {
  ARABIC_LABELS,
  buildGoogleMapsLink,
  generateReportInsights,
} from '../shared/business-rules.ts';
import type { ProductSize, ReportSummary } from '../shared/types.ts';
import { saveBlobToDeviceOrWeb, shareBlobViaNativeOrWeb } from './native-device.ts';

const COLORS = {
  crimsonDark: 'FFA51717',
  crimson: 'FFC81E1E',
  crimsonSoft: 'FFFEF2F2',
  gold: 'FFD97706',
  goldSoft: 'FFFFFBEB',
  emerald: 'FF15803D',
  emeraldSoft: 'FFECFDF5',
  charcoal: 'FF111318',
  slateMuted: 'FF525866',
  zebra: 'FFF9FAFB',
  white: 'FFFFFFFF',
  border: 'FFE5E7EB',
  borderStrong: 'FFD1D5DB',
};

function applyThinBorder(cell: ExcelJS.Cell, color = COLORS.border) {
  cell.border = {
    top: { style: 'thin', color: { argb: color } },
    left: { style: 'thin', color: { argb: color } },
    bottom: { style: 'thin', color: { argb: color } },
    right: { style: 'thin', color: { argb: color } },
  };
}

function escapeHtml(text: string): string {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function reportTypeLabel(type: string): string {
  if (type === 'INITIAL') return 'تقرير المسح الأولي (منفصل)';
  if (type === 'RESCAN') return 'تقرير إعادة المسح (منفصل)';
  return 'التقرير الميداني الشامل';
}

function reportTypeFileSuffix(type: string): string {
  if (type === 'INITIAL') return 'InitialScan';
  if (type === 'RESCAN') return 'Rescan';
  return 'Comprehensive';
}

/**
 * Generates a professionally styled, RTL, bordered, auto-filtered Excel (.xlsx) workbook
 * whose primary sheet matches the exact clean structured table shown in the Reports UI.
 */
export async function buildReportExcelPayload(report: ReportSummary): Promise<{
  blob: Blob;
  fileName: string;
  mimeType: string;
  title: string;
}> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'RINGO Field Management';
  wb.created = new Date();

  const title = reportTypeLabel(report.reportType);
  const generatedStr = new Date(report.generatedAt).toLocaleString('ar-YE');

  // ================= SHEET 1: ORGANIZED TABLE (EXACTLY MATCHING REPORT VIEW) =================
  const ws = wb.addWorksheet('جدول الزيارات التفصيلي', {
    views: [{ rightToLeft: true, state: 'frozen', ySplit: 5 }],
    pageSetup: { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0 },
  });

  const headers = [
    '#',
    'رقم العملية',
    'نوع المسح',
    'تاريخ الزيارة',
    'كود المنفذ',
    'اسم المنفذ',
    'اسم المالك',
    'رقم الهاتف',
    'حالة التوفر',
    'الأصناف المتوفرة',
    'مصدر التوفر',
    'المنافس الأكثر كمية',
    'الموزع',
    'المشرف',
    'المنطقة',
    'رابط الموقع (خرائط جوجل)',
    'المروج المنفذ',
    'المالك الأصلي',
    'الملاحظات',
  ];

  const colCount = headers.length;
  const lastColLetter = 'S';

  // Row 1: Executive Crimson Banner
  ws.mergeCells(`A1:${lastColLetter}1`);
  const bannerCell = ws.getCell('A1');
  bannerCell.value = `منظومة RINGO للمسح الميداني — ${title}`;
  bannerCell.font = { name: 'Arial', size: 15, bold: true, color: { argb: COLORS.white } };
  bannerCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLORS.crimsonDark } };
  bannerCell.alignment = { vertical: 'middle', horizontal: 'center' };
  ws.getRow(1).height = 36;

  // Row 2: Burnished Gold Metadata Strip
  ws.mergeCells(`A2:${lastColLetter}2`);
  const metaCell = ws.getCell('A2');
  metaCell.value = `الفترة: ${report.dateFrom} إلى ${report.dateTo}   |   المروج: ${report.promoterName || 'جميع المروجين'}   |   تاريخ الاستخراج: ${generatedStr}`;
  metaCell.font = { name: 'Arial', size: 10, bold: true, color: { argb: COLORS.charcoal } };
  metaCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLORS.goldSoft } };
  metaCell.alignment = { vertical: 'middle', horizontal: 'center' };
  metaCell.border = {
    bottom: { style: 'medium', color: { argb: COLORS.gold } },
  };
  ws.getRow(2).height = 24;

  // Row 3: Inline Executive KPI Strip (Merged into 6 clean balanced blocks across 18 cols)
  const kpiBlocks: Array<{ range: string; text: string; bg: string; fg: string }> = [
    {
      range: 'A3:C3',
      text: `المنافذ الفريدة: ${report.uniqueOutletsCount}`,
      bg: COLORS.zebra,
      fg: COLORS.charcoal,
    },
    {
      range: 'D3:F3',
      text:
        report.reportType === 'INITIAL'
          ? `عمليات المسح الأولي المعتمدة: ${report.initialScansCount}`
          : report.reportType === 'RESCAN'
            ? `عمليات إعادة المسح المعتمدة: ${report.rescanVisitsCount}`
            : `إجمالي الزيارات: ${report.totalVisitsCount} (أولي ${report.initialScansCount} · إعادة ${report.rescanVisitsCount})`,
      bg: report.reportType === 'RESCAN' ? COLORS.emeraldSoft : COLORS.crimsonSoft,
      fg: report.reportType === 'RESCAN' ? COLORS.emerald : COLORS.crimsonDark,
    },
    {
      range: 'G3:I3',
      text: `متوفر: ${report.availableUniqueOutlets}`,
      bg: COLORS.emeraldSoft,
      fg: COLORS.emerald,
    },
    {
      range: 'J3:L3',
      text: `غير متوفر: ${report.unavailableUniqueOutlets}`,
      bg: COLORS.crimsonSoft,
      fg: COLORS.crimson,
    },
    {
      range: 'M3:O3',
      text: `الأصناف — صغير: ${report.sizeSmallCount} · وسط: ${report.sizeMediumCount} · كبير: ${report.sizeLargeCount}`,
      bg: COLORS.goldSoft,
      fg: COLORS.charcoal,
    },
    {
      range: 'P3:S3',
      text: `المصدر — موزع الشركة: ${report.companyDistributorCount} · جهة أخرى: ${report.otherSourceCount}`,
      bg: COLORS.zebra,
      fg: COLORS.charcoal,
    },
  ];
  ws.getRow(3).height = 26;
  for (const blk of kpiBlocks) {
    ws.mergeCells(blk.range);
    const startCell = blk.range.split(':')[0];
    const cell = ws.getCell(startCell);
    cell.value = blk.text;
    cell.font = { name: 'Arial', size: 10, bold: true, color: { argb: blk.fg } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: blk.bg } };
    cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
    applyThinBorder(cell, COLORS.borderStrong);
  }

  // Row 4: Clean Spacer
  ws.getRow(4).height = 8;

  // Row 5: Styled Table Header Row
  const headerRow = ws.getRow(5);
  headerRow.height = 30;
  headers.forEach((h, i) => {
    const cell = headerRow.getCell(i + 1);
    cell.value = h;
    cell.font = { name: 'Arial', size: 11, bold: true, color: { argb: COLORS.white } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLORS.crimsonDark } };
    cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
    cell.border = {
      top: { style: 'thin', color: { argb: COLORS.crimsonDark } },
      left: { style: 'thin', color: { argb: 'FFA82939' } },
      right: { style: 'thin', color: { argb: 'FFA82939' } },
      bottom: { style: 'medium', color: { argb: COLORS.gold } },
    };
  });

  // Enable Excel AutoFilter on Header Row
  ws.autoFilter = `A5:${lastColLetter}5`;

  // Populate Data Rows
  const maxLengths = headers.map((h) => h.length + 4);

  if (report.records.length === 0) {
    ws.mergeCells(`A6:${lastColLetter}6`);
    const emptyCell = ws.getCell('A6');
    emptyCell.value = 'لا توجد عمليات مسح معتمدة ضمن الفترة والفلاتر المختارة';
    emptyCell.font = { name: 'Arial', size: 11, italic: true, color: { argb: COLORS.slateMuted } };
    emptyCell.alignment = { vertical: 'middle', horizontal: 'center' };
    ws.getRow(6).height = 32;
  } else {
    report.records.forEach((r, idx) => {
      const isAvail = r.availabilityStatus === 'AVAILABLE';
      const sizesStr =
        r.productSizes.length > 0
          ? r.productSizes.map((s) => ARABIC_LABELS.sizes[s as ProductSize] || s).join(' · ')
          : '—';
      const sourceStr = r.availabilitySource
        ? ARABIC_LABELS.availabilitySource[r.availabilitySource] || r.availabilitySource
        : '—';
      const scanLabel =
        (ARABIC_LABELS.scanType[r.scanType] || r.scanType) +
        (r.isDelegated ? ` (تكليف ${r.delegationCode || ''})`.trim() : '');

      const mapsUrl = buildGoogleMapsLink(r.googleMapsUrl, r.latitude, r.longitude) || '—';
      const values = [
        idx + 1,
        r.visitCode,
        scanLabel,
        r.workDate,
        r.outletCode,
        r.outletName,
        r.ownerName,
        r.ownerPhone,
        isAvail ? 'متوفر' : 'غير متوفر',
        sizesStr,
        sourceStr,
        r.competitorName || '—',
        r.distributorName || '—',
        r.supervisorName || '—',
        r.areaText || '—',
        mapsUrl,
        r.performedByName || '—',
        r.originalOwnerName || '—',
        r.note || '—',
      ];

      const row = ws.getRow(6 + idx);
      row.height = 26;
      const isEven = idx % 2 === 1;
      const baseFill = isEven ? COLORS.zebra : COLORS.white;

      values.forEach((val, colIdx) => {
        const cell = row.getCell(colIdx + 1);
        cell.value = val;
        const len = String(val ?? '').length + 3;
        if (len > maxLengths[colIdx]) maxLengths[colIdx] = len;

        const isCenterCol = [0, 1, 2, 3, 4, 7, 8].includes(colIdx);
        cell.alignment = {
          vertical: 'middle',
          horizontal: isCenterCol ? 'center' : 'right',
          wrapText: true,
        };
        cell.font = {
          name: 'Arial',
          size: 10,
          bold: colIdx === 1 || colIdx === 5 || colIdx === 8,
          color: { argb: COLORS.charcoal },
        };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: baseFill } };
        applyThinBorder(cell, COLORS.border);

        // Color-code Availability cell
        if (colIdx === 8) {
          cell.font = {
            name: 'Arial',
            size: 10,
            bold: true,
            color: { argb: isAvail ? COLORS.emerald : COLORS.crimson },
          };
          cell.fill = {
            type: 'pattern',
            pattern: 'solid',
            fgColor: { argb: isAvail ? COLORS.emeraldSoft : COLORS.crimsonSoft },
          };
        }
        // Highlight Scan Type
        if (colIdx === 2) {
          cell.font = {
            name: 'Arial',
            size: 10,
            bold: true,
            color: { argb: r.scanType === 'INITIAL' ? COLORS.crimsonDark : COLORS.emerald },
          };
        }
      });
    });

    // Summary Totals Footer Row
    const footerRowNum = 6 + report.records.length;
    const footerRow = ws.getRow(footerRowNum);
    footerRow.height = 28;
    for (let c = 1; c <= colCount; c++) {
      const cell = footerRow.getCell(c);
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLORS.goldSoft } };
      cell.font = { name: 'Arial', size: 10, bold: true, color: { argb: COLORS.charcoal } };
      cell.alignment = { vertical: 'middle', horizontal: 'center' };
      cell.border = {
        top: { style: 'medium', color: { argb: COLORS.gold } },
        bottom: { style: 'medium', color: { argb: COLORS.crimsonDark } },
        left: { style: 'thin', color: { argb: COLORS.borderStrong } },
        right: { style: 'thin', color: { argb: COLORS.borderStrong } },
      };
    }
    footerRow.getCell(1).value = 'الإجمالي';
    footerRow.getCell(2).value = `${report.records.length} زيارة`;
    footerRow.getCell(6).value = `${report.uniqueOutletsCount} منفذ فريد`;
    footerRow.getCell(9).value = `متوفر ${report.availableUniqueOutlets} / غير متوفر ${report.unavailableUniqueOutlets}`;
  }

  // Auto-size columns cleanly with balanced min/max widths
  const minWidths = [6, 15, 16, 13, 14, 24, 18, 15, 13, 20, 16, 18, 18, 18, 22, 30, 18, 18, 28];
  ws.columns = headers.map((_, idx) => ({
    width: Math.min(38, Math.max(minWidths[idx] || 14, maxLengths[idx])),
  }));

  // ================= SHEET 2: EXECUTIVE STATISTICAL SUMMARY =================
  const wsSum = wb.addWorksheet('الملخص الإحصائي', {
    views: [{ rightToLeft: true }],
  });

  wsSum.mergeCells('A1:C1');
  const sBanner = wsSum.getCell('A1');
  sBanner.value = `الملخص الإحصائي — ${title}`;
  sBanner.font = { name: 'Arial', size: 14, bold: true, color: { argb: COLORS.white } };
  sBanner.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLORS.crimsonDark } };
  sBanner.alignment = { vertical: 'middle', horizontal: 'center' };
  wsSum.getRow(1).height = 34;

  wsSum.mergeCells('A2:C2');
  const sMeta = wsSum.getCell('A2');
  sMeta.value = `الفترة: ${report.dateFrom} إلى ${report.dateTo}  ·  المروج: ${report.promoterName || 'جميع المروجين'}`;
  sMeta.font = { name: 'Arial', size: 10, bold: true, color: { argb: COLORS.charcoal } };
  sMeta.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLORS.goldSoft } };
  sMeta.alignment = { vertical: 'middle', horizontal: 'center' };
  wsSum.getRow(2).height = 24;

  const availPct =
    report.uniqueOutletsCount > 0
      ? `${Math.round((report.availableUniqueOutlets / report.uniqueOutletsCount) * 100)}%`
      : '0%';
  const unavailPct =
    report.uniqueOutletsCount > 0
      ? `${Math.round((report.unavailableUniqueOutlets / report.uniqueOutletsCount) * 100)}%`
      : '0%';

  const sumHeaders = ['المؤشر الإحصائي', 'القيمة', 'ملاحظة / النسبة'];
  const sHeaderRow = wsSum.getRow(4);
  sHeaderRow.height = 28;
  sumHeaders.forEach((h, i) => {
    const cell = sHeaderRow.getCell(i + 1);
    cell.value = h;
    cell.font = { name: 'Arial', size: 11, bold: true, color: { argb: COLORS.white } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLORS.crimsonDark } };
    cell.alignment = { vertical: 'middle', horizontal: i === 0 ? 'right' : 'center' };
    cell.border = {
      bottom: { style: 'medium', color: { argb: COLORS.gold } },
      top: { style: 'thin', color: { argb: COLORS.crimsonDark } },
      left: { style: 'thin', color: { argb: 'FFA82939' } },
      right: { style: 'thin', color: { argb: 'FFA82939' } },
    };
  });

  const taskSummaryRows: Array<[string, number, string]> =
    report.reportType === 'INITIAL'
      ? [['عمليات المسح الأولي المعتمدة', report.initialScansCount, 'تقرير المسح الأولي (منفصل)']]
      : report.reportType === 'RESCAN'
        ? [['عمليات إعادة المسح المعتمدة', report.rescanVisitsCount, 'تقرير إعادة المسح (منفصل)']]
        : [
            ['عمليات المسح الأولي المعتمدة', report.initialScansCount, 'منافذ جديدة مضافة'],
            ['عمليات إعادة المسح المعتمدة', report.rescanVisitsCount, 'زيارات متابعة وتحديث'],
            ['إجمالي الزيارات المعتمدة', report.totalVisitsCount, 'أولي + إعادة مسح'],
          ];

  const summaryItems: Array<[string, number, string]> = [
    ['عدد المنافذ الفريدة (دون تكرار)', report.uniqueOutletsCount, 'منفذ تجاري فريد داخل الفترة'],
    ...taskSummaryRows,
    ['الزيارات المنفذة بتكليف إداري', report.delegatedVisitsCount, 'مع حفظ المالك الأصلي'],
    ['المنافذ المتوفرة (وفق آخر حالة)', report.availableUniqueOutlets, availPct],
    ['المنافذ غير المتوفرة (وفق آخر حالة)', report.unavailableUniqueOutlets, unavailPct],
    ['سجلات الصنف الصغير', report.sizeSmallCount, 'متوفر بالحجم الصغير'],
    ['سجلات الصنف الوسط', report.sizeMediumCount, 'متوفر بالحجم الوسط'],
    ['سجلات الصنف الكبير', report.sizeLargeCount, 'متوفر بالحجم الكبير'],
    ['التوفر عبر موزع الشركة', report.companyDistributorCount, 'توريد مباشر من الشركة'],
    ['التوفر عبر جهة أخرى', report.otherSourceCount, 'توريد خارجي / غير مباشر'],
  ];

  summaryItems.forEach(([label, val, note], idx) => {
    const row = wsSum.getRow(5 + idx);
    row.height = 24;
    const bg = idx % 2 === 1 ? COLORS.zebra : COLORS.white;
    [label, val, note].forEach((v, cIdx) => {
      const cell = row.getCell(cIdx + 1);
      cell.value = v;
      cell.font = {
        name: 'Arial',
        size: 10,
        bold: cIdx === 1 || idx === 0 || idx === 3,
        color: { argb: cIdx === 1 ? COLORS.crimsonDark : COLORS.charcoal },
      };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: bg } };
      cell.alignment = { vertical: 'middle', horizontal: cIdx === 0 ? 'right' : 'center' };
      applyThinBorder(cell, COLORS.border);
    });
  });

  // Append Executive Summary & Recommendations to Sheet 2
  const insights =
    report.executiveSummary && report.recommendations
      ? { executiveSummary: report.executiveSummary, recommendations: report.recommendations }
      : generateReportInsights(report);

  const summaryStartRow = 5 + summaryItems.length + 2;
  wsSum.mergeCells(`A${summaryStartRow}:C${summaryStartRow}`);
  const sumTitleCell = wsSum.getCell(`A${summaryStartRow}`);
  sumTitleCell.value = 'ملخص التقرير والتوصيات والحلول المقترحة';
  sumTitleCell.font = { name: 'Arial', size: 12, bold: true, color: { argb: COLORS.white } };
  sumTitleCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLORS.crimsonDark } };
  sumTitleCell.alignment = { vertical: 'middle', horizontal: 'right' };
  wsSum.getRow(summaryStartRow).height = 28;

  wsSum.mergeCells(`A${summaryStartRow + 1}:C${summaryStartRow + 1}`);
  const execCell = wsSum.getCell(`A${summaryStartRow + 1}`);
  execCell.value = insights.executiveSummary;
  execCell.font = { name: 'Arial', size: 10, bold: false, color: { argb: COLORS.charcoal } };
  execCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLORS.goldSoft } };
  execCell.alignment = { vertical: 'middle', horizontal: 'right', wrapText: true };
  applyThinBorder(execCell, COLORS.borderStrong);
  wsSum.getRow(summaryStartRow + 1).height = 46;

  insights.recommendations.forEach((rec, i) => {
    const rNum = summaryStartRow + 2 + i;
    wsSum.mergeCells(`A${rNum}:C${rNum}`);
    const rCell = wsSum.getCell(`A${rNum}`);
    rCell.value = `${i + 1}. ${rec}`;
    rCell.font = { name: 'Arial', size: 10, color: { argb: COLORS.charcoal } };
    rCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: i % 2 === 0 ? COLORS.white : COLORS.zebra } };
    rCell.alignment = { vertical: 'middle', horizontal: 'right', wrapText: true };
    applyThinBorder(rCell, COLORS.border);
    wsSum.getRow(rNum).height = 34;
  });

  wsSum.columns = [{ width: 42 }, { width: 18 }, { width: 38 }];

  const buffer = await wb.xlsx.writeBuffer();
  const mimeType = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  const blob = new Blob([buffer], { type: mimeType });
  const fileName = `RINGO_${reportTypeFileSuffix(report.reportType)}_${report.dateFrom}_${report.dateTo}.xlsx`;
  return {
    blob,
    fileName,
    mimeType,
    title: `${title} (${report.dateFrom} إلى ${report.dateTo})`,
  };
}

export async function exportReportToExcel(
  report: ReportSummary
): Promise<{ saved: boolean; displayPath: string; isNative: boolean }> {
  const { blob, fileName, mimeType } = await buildReportExcelPayload(report);
  return saveBlobToDeviceOrWeb(blob, fileName, mimeType);
}

export async function shareReportAsExcel(
  report: ReportSummary,
  targetApp: 'whatsapp' | 'any' = 'any'
): Promise<{ shared: boolean; displayPath?: string }> {
  const { blob, fileName, mimeType, title } = await buildReportExcelPayload(report);
  return shareBlobViaNativeOrWeb(blob, fileName, mimeType, title, targetApp);
}

/**
 * Generates a real, downloadable, multi-page RTL Arabic PDF document
 * with crisp Arabic font shaping, executive crimson/gold/emerald design,
 * KPI summary cards, and cleanly paginated visits table (no split rows).
 */
export async function buildReportPdfPayload(report: ReportSummary): Promise<{
  blob: Blob;
  fileName: string;
  mimeType: string;
  title: string;
}> {
  if (document.fonts && document.fonts.ready) {
    await document.fonts.ready;
  }

  const title = reportTypeLabel(report.reportType);
  const generatedStr = new Date(report.generatedAt).toLocaleString('ar-YE');
  const availPct =
    report.uniqueOutletsCount > 0
      ? Math.round((report.availableUniqueOutlets / report.uniqueOutletsCount) * 100)
      : 0;

  const insights =
    report.executiveSummary && report.recommendations && report.recommendations.length > 0
      ? { executiveSummary: report.executiveSummary, recommendations: report.recommendations }
      : generateReportInsights(report);

  // Paginate records cleanly so no row or summary ever overlaps or clips between pages
  const FIRST_PAGE_ROWS = 5;
  const NEXT_PAGE_ROWS = 11;
  const pages: Array<typeof report.records> = [];

  if (report.records.length === 0) {
    pages.push([]);
  } else {
    pages.push(report.records.slice(0, FIRST_PAGE_ROWS));
    let cursor = FIRST_PAGE_ROWS;
    while (cursor < report.records.length) {
      pages.push(report.records.slice(cursor, cursor + NEXT_PAGE_ROWS));
      cursor += NEXT_PAGE_ROWS;
    }
  }

  const host = document.createElement('div');
  host.style.position = 'fixed';
  host.style.left = '-99999px';
  host.style.top = '0';
  host.style.width = '1122px';
  host.style.background = '#FFFFFF';
  host.style.direction = 'rtl';
  host.style.fontFamily = "'IBM Plex Sans Arabic', 'Cairo', Tahoma, Arial, sans-serif";
  host.style.letterSpacing = '0px';
  host.style.wordSpacing = '0px';
  host.style.lineHeight = '1.65';
  host.style.color = '#111318';
  host.style.zIndex = '-1';
  document.body.appendChild(host);

  try {
    const pdf = new jsPDF({
      orientation: 'landscape',
      unit: 'mm',
      format: 'a4',
      compress: true,
    });
    const pdfWidth = pdf.internal.pageSize.getWidth();
    const pdfHeight = pdf.internal.pageSize.getHeight();

    let globalRowIndex = 0;

    for (let pageIdx = 0; pageIdx < pages.length; pageIdx++) {
      const chunk = pages[pageIdx];
      const isFirst = pageIdx === 0;

      const rowsHtml =
        chunk.length === 0
          ? `<tr><td colspan="10" style="padding:26px;text-align:center;color:#525866;font-size:13px;line-height:1.7;">لا توجد عمليات مسح معتمدة ضمن الفترة والفلاتر المحددة</td></tr>`
          : chunk
              .map((r, i) => {
                globalRowIndex += 1;
                const isAvail = r.availabilityStatus === 'AVAILABLE';
                const sizesStr =
                  r.productSizes.length > 0
                    ? r.productSizes.map((s) => ARABIC_LABELS.sizes[s as ProductSize] || s).join(' / ')
                    : '—';
                const sourceStr = r.availabilitySource
                  ? ARABIC_LABELS.availabilitySource[r.availabilitySource] || r.availabilitySource
                  : '—';
                const rowBg = i % 2 === 1 ? '#F9FAFB' : '#FFFFFF';
                const cellBase =
                  'padding:8px 6px;vertical-align:top;line-height:1.55;letter-spacing:0px;word-break:break-word;overflow-wrap:anywhere;';
                return `
                  <tr style="background:${rowBg};border-bottom:1px solid #E5E7EB;">
                    <td style="${cellBase}text-align:center;font-weight:700;color:#6B7280;">${globalRowIndex}</td>
                    <td style="${cellBase}">
                      <div style="font-weight:700;color:#111318;font-size:10.5px;">${escapeHtml(r.visitCode)}</div>
                      <div style="font-size:9.5px;font-weight:700;margin-top:2px;color:${r.scanType === 'INITIAL' ? '#991B1B' : '#15803D'};">
                        ${escapeHtml(ARABIC_LABELS.scanType[r.scanType] || r.scanType)}${r.isDelegated ? ' (تكليف)' : ''}
                      </div>
                    </td>
                    <td style="${cellBase}">
                      <div style="font-weight:700;color:#111318;font-size:11px;">${escapeHtml(r.outletName)}</div>
                      <div style="font-size:9.5px;color:#525866;margin-top:2px;">${escapeHtml(r.ownerName)} — ${escapeHtml(r.ownerPhone)}</div>
                    </td>
                    <td style="${cellBase}text-align:center;">
                      <span style="display:inline-block;padding:2px 7px;border-radius:6px;font-size:9.5px;font-weight:700;background:${isAvail ? '#ECFDF5' : '#FEF2F2'};color:${isAvail ? '#15803D' : '#991B1B'};border:1px solid ${isAvail ? '#BBF7D0' : '#FECACA'};">
                        ${isAvail ? 'متوفر' : 'غير متوفر'}
                      </span>
                    </td>
                    <td style="${cellBase}font-size:10px;color:#374151;">${escapeHtml(sizesStr)}</td>
                    <td style="${cellBase}font-size:10px;">
                      <div style="color:#111318;font-weight:600;">${escapeHtml(sourceStr)}</div>
                      <div style="font-size:9.5px;color:#525866;margin-top:2px;">المنافس: ${escapeHtml(r.competitorName)}</div>
                    </td>
                    <td style="${cellBase}font-size:10px;">
                      <div style="color:#111318;font-weight:600;">${escapeHtml(r.distributorName)}</div>
                      <div style="font-size:9.5px;color:#525866;margin-top:2px;">${escapeHtml(r.supervisorName)}</div>
                    </td>
                    <td style="${cellBase}font-size:10px;color:#374151;">${escapeHtml(r.areaText)}</td>
                    <td style="${cellBase}font-size:10px;">
                      <div style="font-weight:600;color:#111318;">${escapeHtml(r.performedByName)}</div>
                      ${r.isDelegated ? `<div style="font-size:9.5px;color:#B45309;margin-top:2px;">الأصلي: ${escapeHtml(r.originalOwnerName)}</div>` : ''}
                    </td>
                    <td style="${cellBase}text-align:center;font-size:10px;color:#525866;">${escapeHtml(r.workDate)}</td>
                  </tr>
                `;
              })
              .join('');

      const recsHtml = insights.recommendations
        .slice(0, 4)
        .map(
          (rec, i) =>
            `<div style="font-size:10.5px;color:#1F2937;line-height:1.6;margin-top:4px;letter-spacing:0px;">
              <strong style="color:#15803D;">${i + 1}.</strong> ${escapeHtml(rec)}
            </div>`,
        )
        .join('');

      const pageEl = document.createElement('div');
      pageEl.style.width = '1122px';
      pageEl.style.minHeight = '793px';
      pageEl.style.boxSizing = 'border-box';
      pageEl.style.padding = '22px 26px 18px 26px';
      pageEl.style.background = '#FFFFFF';
      pageEl.style.display = 'flex';
      pageEl.style.flexDirection = 'column';
      pageEl.style.justifyContent = 'space-between';
      pageEl.style.letterSpacing = '0px';
      pageEl.style.lineHeight = '1.65';

      pageEl.innerHTML = `
        <div>
          <!-- Top Brand Banner (Royal Deep Red + Gold) -->
          <div style="background:linear-gradient(135deg,#8B0F1A 0%,#991B1B 60%,#7F1D1D 100%);border-radius:14px;padding:${isFirst ? '14px 20px' : '10px 18px'};color:#FFFFFF;display:flex;align-items:center;justify-content:space-between;border-bottom:4px solid #F59E0B;">
            <div style="display:flex;align-items:center;gap:12px;">
              <img src="/ringo_icon.png" alt="RINGO" style="width:${isFirst ? '64px' : '48px'};height:${isFirst ? '48px' : '38px'};object-fit:contain;filter:drop-shadow(0 2px 6px rgba(0,0,0,0.28));" />
              <div>
                <div style="font-family:'Cairo','IBM Plex Sans Arabic',sans-serif;font-size:${isFirst ? '18px' : '15px'};font-weight:800;letter-spacing:0px;line-height:1.4;">
                  منظومة RINGO للمسح الميداني — ${escapeHtml(title)}
                </div>
                <div style="font-size:11.5px;color:#FDE68A;margin-top:3px;font-weight:600;letter-spacing:0px;line-height:1.4;">
                  الفترة: ${escapeHtml(report.dateFrom)} إلى ${escapeHtml(report.dateTo)}  |  المروج: ${escapeHtml(report.promoterName || 'جميع المروجين')}
                </div>
              </div>
            </div>
            <div style="text-align:left;font-size:10.5px;color:#FEE2E2;line-height:1.55;">
              <div style="font-weight:700;color:#FFFFFF;">تقرير ميداني معتمد</div>
              <div>تاريخ الاستخراج: ${escapeHtml(generatedStr)}</div>
            </div>
          </div>

          ${
            isFirst
              ? `
          <!-- Executive KPI Cards -->
          <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:10px;margin-top:12px;">
            <div style="padding:10px 12px;border-radius:10px;background:#FFFBEB;border:1px solid #FDE68A;">
              <div style="font-size:10.5px;color:#92400E;font-weight:700;line-height:1.5;">المنافذ الفريدة (دون تكرار)</div>
              <div style="font-size:21px;font-weight:800;color:#111318;margin-top:2px;line-height:1.3;">${report.uniqueOutletsCount}</div>
              <div style="font-size:10px;color:#525866;margin-top:2px;">منفذ تجاري معتمد</div>
            </div>
            <div style="padding:10px 12px;border-radius:10px;background:${report.reportType === 'RESCAN' ? '#ECFDF5' : '#FEF2F2'};border:1px solid ${report.reportType === 'RESCAN' ? '#BBF7D0' : '#FECACA'};">
              <div style="font-size:10.5px;color:${report.reportType === 'RESCAN' ? '#15803D' : '#991B1B'};font-weight:700;line-height:1.5;">${
                report.reportType === 'INITIAL'
                  ? 'عمليات المسح الأولي المعتمدة'
                  : report.reportType === 'RESCAN'
                    ? 'عمليات إعادة المسح المعتمدة'
                    : 'إجمالي الزيارات المعتمدة'
              }</div>
              <div style="font-size:21px;font-weight:800;color:${report.reportType === 'RESCAN' ? '#15803D' : '#991B1B'};margin-top:2px;line-height:1.3;">${
                report.reportType === 'INITIAL'
                  ? report.initialScansCount
                  : report.reportType === 'RESCAN'
                    ? report.rescanVisitsCount
                    : report.totalVisitsCount
              }</div>
              <div style="font-size:10px;color:#525866;margin-top:2px;">${
                report.reportType === 'INITIAL'
                  ? 'تقرير منفصل لوظيفة المسح الأولي فقط'
                  : report.reportType === 'RESCAN'
                    ? 'تقرير منفصل لوظيفة إعادة المسح فقط'
                    : `أولي: ${report.initialScansCount} | إعادة مسح: ${report.rescanVisitsCount}`
              }</div>
            </div>
            <div style="padding:10px 12px;border-radius:10px;background:#ECFDF5;border:1px solid #BBF7D0;">
              <div style="font-size:10.5px;color:#15803D;font-weight:700;line-height:1.5;">نسبة التوفر (آخر حالة)</div>
              <div style="font-size:21px;font-weight:800;color:#15803D;margin-top:2px;line-height:1.3;">${availPct}%</div>
              <div style="font-size:10px;color:#525866;margin-top:2px;">متوفر: ${report.availableUniqueOutlets} | غير متوفر: ${report.unavailableUniqueOutlets}</div>
            </div>
            <div style="padding:10px 12px;border-radius:10px;background:#F9FAFB;border:1px solid #E5E7EB;">
              <div style="font-size:10.5px;color:#92400E;font-weight:700;line-height:1.5;">الأصناف ومصادر التوريد</div>
              <div style="font-size:11px;font-weight:700;color:#111318;margin-top:4px;line-height:1.45;">صغير: ${report.sizeSmallCount} | وسط: ${report.sizeMediumCount} | كبير: ${report.sizeLargeCount}</div>
              <div style="font-size:10px;color:#525866;margin-top:3px;line-height:1.45;">موزع الشركة: ${report.companyDistributorCount} | أخرى: ${report.otherSourceCount}</div>
            </div>
          </div>

          <!-- Report Summary & Recommendations Box -->
          <div style="margin-top:10px;padding:10px 14px;border-radius:10px;background:#FFFBEB;border:1px solid #F59E0B;">
            <div style="font-size:11.5px;font-weight:800;color:#991B1B;line-height:1.5;">ملخص التقرير والتوصيات والحلول المقترحة:</div>
            <div style="font-size:10.5px;color:#111318;line-height:1.65;margin-top:3px;letter-spacing:0px;">
              ${escapeHtml(insights.executiveSummary)}
            </div>
            <div style="margin-top:5px;padding-top:5px;border-top:1px dashed #F59E0B;">
              ${recsHtml}
            </div>
          </div>
          `
              : ''
          }

          <!-- Structured Visits Table with Fixed Column Widths (Zero Overlap) -->
          <div style="margin-top:12px;border:1px solid #E5E7EB;border-radius:10px;overflow:hidden;">
            <table style="width:100%;table-layout:fixed;border-collapse:collapse;font-size:10.5px;text-align:right;letter-spacing:0px;">
              <colgroup>
                <col style="width:3.5%;" />
                <col style="width:10.5%;" />
                <col style="width:16.5%;" />
                <col style="width:8%;" />
                <col style="width:9.5%;" />
                <col style="width:12.5%;" />
                <col style="width:12.5%;" />
                <col style="width:11%;" />
                <col style="width:9%;" />
                <col style="width:7%;" />
              </colgroup>
              <thead>
                <tr style="background:#8B0F1A;color:#FFFFFF;border-bottom:2px solid #F59E0B;">
                  <th style="padding:8px 4px;text-align:center;font-weight:700;">#</th>
                  <th style="padding:8px 6px;font-weight:700;">العملية</th>
                  <th style="padding:8px 6px;font-weight:700;">المنفذ والمالك</th>
                  <th style="padding:8px 6px;text-align:center;font-weight:700;">التوفر</th>
                  <th style="padding:8px 6px;font-weight:700;">الأصناف</th>
                  <th style="padding:8px 6px;font-weight:700;">المصدر والمنافس</th>
                  <th style="padding:8px 6px;font-weight:700;">الموزع والمشرف</th>
                  <th style="padding:8px 6px;font-weight:700;">المنطقة</th>
                  <th style="padding:8px 6px;font-weight:700;">المروج</th>
                  <th style="padding:8px 4px;text-align:center;font-weight:700;">التاريخ</th>
                </tr>
              </thead>
              <tbody>
                ${rowsHtml}
              </tbody>
            </table>
          </div>
        </div>

        <!-- Clean Page Footer -->
        <div style="margin-top:10px;padding-top:8px;border-top:1px solid #E5E7EB;display:flex;align-items:center;justify-content:space-between;font-size:10.5px;color:#525866;">
          <span>منظومة RINGO لإدارة المروجين والمسح الميداني — تقرير رسمي مولّد آلياً دون تكرار</span>
          <span style="font-weight:700;color:#991B1B;">صفحة ${pageIdx + 1} من ${pages.length}</span>
        </div>
      `;

      host.innerHTML = '';
      host.appendChild(pageEl);

      // Give logo img a brief moment if not cached
      await new Promise((r) => setTimeout(r, 60));

      const canvas = await html2canvas(pageEl, {
        scale: 2,
        backgroundColor: '#FFFFFF',
        useCORS: true,
        logging: false,
      });

      const imgData = canvas.toDataURL('image/png');
      if (pageIdx > 0) pdf.addPage();
      const renderHeight = Math.min(pdfHeight, (canvas.height * pdfWidth) / canvas.width);
      pdf.addImage(imgData, 'PNG', 0, 0, pdfWidth, renderHeight, undefined, 'FAST');
    }

    const fileName = `RINGO_${reportTypeFileSuffix(report.reportType)}_${report.dateFrom}_${report.dateTo}.pdf`;
    const pdfBlob = pdf.output('blob');
    return {
      blob: pdfBlob,
      fileName,
      mimeType: 'application/pdf',
      title: `${title} (${report.dateFrom} إلى ${report.dateTo})`,
    };
  } finally {
    document.body.removeChild(host);
  }
}

export async function exportReportToPdf(
  report: ReportSummary
): Promise<{ saved: boolean; displayPath: string; isNative: boolean }> {
  const { blob, fileName, mimeType } = await buildReportPdfPayload(report);
  return saveBlobToDeviceOrWeb(blob, fileName, mimeType);
}

export async function shareReportAsPdf(
  report: ReportSummary,
  targetApp: 'whatsapp' | 'any' = 'any'
): Promise<{ shared: boolean; displayPath?: string }> {
  const { blob, fileName, mimeType, title } = await buildReportPdfPayload(report);
  return shareBlobViaNativeOrWeb(blob, fileName, mimeType, title, targetApp);
}

/**
 * Styled RTL Excel export for Admin Attendance table
 */
export async function exportAttendanceToExcel(
  workDate: string,
  records: Array<{
    promoterName: string;
    phone: string;
    shiftStartTime: string;
    checkInAt: string | null;
    checkInStatus: string;
    targetSnapshot: number;
    initialCount: number;
    rescanCount: number;
    achievementCount: number;
    achievementPercentage: number;
    checkOutAt: string | null;
    attendanceResult: string;
  }>,
): Promise<void> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet(`دوام ${workDate}`, {
    views: [{ rightToLeft: true, state: 'frozen', ySplit: 3 }],
  });

  const headers = [
    '#',
    'المروج',
    'الهاتف',
    'بداية الدوام',
    'وقت الحضور',
    'حالة الحضور',
    'الهدف',
    'المسح الأولي',
    'إعادة المسح',
    'إجمالي الإنجاز',
    'النسبة %',
    'وقت المغادرة',
    'النتيجة النهائية',
  ];

  ws.mergeCells('A1:M1');
  const titleCell = ws.getCell('A1');
  titleCell.value = `منظومة RINGO — سجل الحضور والانصراف بتاريخ ${workDate}`;
  titleCell.font = { name: 'Arial', size: 14, bold: true, color: { argb: COLORS.white } };
  titleCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLORS.crimsonDark } };
  titleCell.alignment = { vertical: 'middle', horizontal: 'center' };
  ws.getRow(1).height = 34;

  ws.getRow(2).height = 8;

  const hRow = ws.getRow(3);
  hRow.height = 28;
  headers.forEach((h, i) => {
    const cell = hRow.getCell(i + 1);
    cell.value = h;
    cell.font = { name: 'Arial', size: 11, bold: true, color: { argb: COLORS.white } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLORS.crimsonDark } };
    cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
    cell.border = { bottom: { style: 'medium', color: { argb: COLORS.gold } } };
  });
  ws.autoFilter = 'A3:M3';

  records.forEach((r, idx) => {
    const row = ws.getRow(4 + idx);
    row.height = 24;
    const bg = idx % 2 === 1 ? COLORS.zebra : COLORS.white;
    const vals = [
      idx + 1,
      r.promoterName,
      r.phone,
      r.shiftStartTime,
      r.checkInAt ? new Date(r.checkInAt).toLocaleTimeString('ar-YE') : '—',
      ARABIC_LABELS.checkInStatus[r.checkInStatus] || r.checkInStatus,
      r.targetSnapshot,
      r.initialCount,
      r.rescanCount,
      r.achievementCount,
      `${r.achievementPercentage}%`,
      r.checkOutAt ? new Date(r.checkOutAt).toLocaleTimeString('ar-YE') : '—',
      ARABIC_LABELS.attendanceResult[r.attendanceResult] || r.attendanceResult,
    ];
    vals.forEach((v, cIdx) => {
      const cell = row.getCell(cIdx + 1);
      cell.value = v;
      cell.font = { name: 'Arial', size: 10, bold: cIdx === 1 || cIdx === 10, color: { argb: COLORS.charcoal } };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: bg } };
      cell.alignment = { vertical: 'middle', horizontal: cIdx === 1 ? 'right' : 'center' };
      applyThinBorder(cell, COLORS.border);
    });
  });

  ws.columns = [6, 22, 15, 13, 14, 18, 10, 12, 12, 13, 11, 14, 16].map((width) => ({ width }));

  const buffer = await wb.xlsx.writeBuffer();
  const mimeType = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  const blob = new Blob([buffer], { type: mimeType });
  await saveBlobToDeviceOrWeb(blob, `RINGO_Attendance_${workDate}.xlsx`, mimeType);
}

/**
 * Styled RTL Excel export for Promoters list
 */
export async function exportPromotersToExcel(
  promoters: Array<{
    fullName: string;
    phone: string;
    areaName: string;
    scheduleName?: string;
    defaultTarget: number;
    accountStatus: string;
    todayStatus: string;
    todayPercentage: number;
  }>,
): Promise<void> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('قائمة المروجين', {
    views: [{ rightToLeft: true, state: 'frozen', ySplit: 3 }],
  });

  const headers = [
    '#',
    'الاسم الكامل',
    'رقم الهاتف',
    'نطاق العمل',
    'جدول الدوام',
    'الهدف اليومي',
    'حالة الحساب',
    'حالة الدوام اليوم',
    'نسبة الإنجاز',
  ];

  ws.mergeCells('A1:I1');
  const titleCell = ws.getCell('A1');
  titleCell.value = 'منظومة RINGO — قائمة المروجين الميدانيين';
  titleCell.font = { name: 'Arial', size: 14, bold: true, color: { argb: COLORS.white } };
  titleCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLORS.crimsonDark } };
  titleCell.alignment = { vertical: 'middle', horizontal: 'center' };
  ws.getRow(1).height = 34;
  ws.getRow(2).height = 8;

  const hRow = ws.getRow(3);
  hRow.height = 28;
  headers.forEach((h, i) => {
    const cell = hRow.getCell(i + 1);
    cell.value = h;
    cell.font = { name: 'Arial', size: 11, bold: true, color: { argb: COLORS.white } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLORS.crimsonDark } };
    cell.alignment = { vertical: 'middle', horizontal: 'center' };
    cell.border = { bottom: { style: 'medium', color: { argb: COLORS.gold } } };
  });
  ws.autoFilter = 'A3:I3';

  promoters.forEach((p, idx) => {
    const row = ws.getRow(4 + idx);
    row.height = 24;
    const bg = idx % 2 === 1 ? COLORS.zebra : COLORS.white;
    const vals = [
      idx + 1,
      p.fullName,
      p.phone,
      p.areaName,
      p.scheduleName || 'جدول الدوام الرسمي',
      p.defaultTarget,
      p.accountStatus === 'ACTIVE' ? 'نشط' : 'معطل',
      ARABIC_LABELS.checkInStatus[p.todayStatus] || p.todayStatus,
      `${p.todayPercentage}%`,
    ];
    vals.forEach((v, cIdx) => {
      const cell = row.getCell(cIdx + 1);
      cell.value = v;
      cell.font = { name: 'Arial', size: 10, bold: cIdx === 1 || cIdx === 8, color: { argb: COLORS.charcoal } };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: bg } };
      cell.alignment = { vertical: 'middle', horizontal: cIdx === 1 || cIdx === 3 ? 'right' : 'center' };
      applyThinBorder(cell, COLORS.border);
    });
  });

  ws.columns = [6, 24, 15, 24, 22, 14, 13, 20, 14].map((width) => ({ width }));

  const buffer = await wb.xlsx.writeBuffer();
  const mimeType = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  const blob = new Blob([buffer], { type: mimeType });
  await saveBlobToDeviceOrWeb(blob, 'RINGO_Promoters.xlsx', mimeType);
}

export async function copyTextToClipboard(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  }
}
