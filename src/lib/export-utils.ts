import ExcelJS from 'exceljs';
import html2canvas from 'html2canvas-pro';
import { jsPDF } from 'jspdf';
import { ARABIC_LABELS } from '../shared/business-rules.ts';
import type { ProductSize, ReportSummary } from '../shared/types.ts';

const COLORS = {
  crimsonDark: 'FF8E1222',
  crimson: 'FFB91C2E',
  crimsonSoft: 'FFFEF2F2',
  gold: 'FFC69214',
  goldSoft: 'FFFDF6E3',
  emerald: 'FF0F7A52',
  emeraldSoft: 'FFECFDF5',
  charcoal: 'FF171214',
  slateMuted: 'FF57534E',
  zebra: 'FFFAF8F5',
  white: 'FFFFFFFF',
  border: 'FFE5DFD5',
  borderStrong: 'FFD6CBBF',
};

function triggerBlobDownload(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }, 1500);
}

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
  if (type === 'INITIAL') return 'تقرير المسح الأولي';
  if (type === 'RESCAN') return 'تقرير إعادة المسح';
  return 'التقرير الميداني الشامل';
}

/**
 * Generates a professionally styled, RTL, bordered, auto-filtered Excel (.xlsx) workbook
 * whose primary sheet matches the exact clean structured table shown in the Reports UI.
 */
export async function exportReportToExcel(report: ReportSummary): Promise<void> {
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
    'المروج المنفذ',
    'المالك الأصلي',
    'الملاحظات',
  ];

  const colCount = headers.length;
  const lastColLetter = 'R';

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
      text: `إجمالي الزيارات: ${report.totalVisitsCount} (أولي ${report.initialScansCount} · إعادة ${report.rescanVisitsCount})`,
      bg: COLORS.crimsonSoft,
      fg: COLORS.crimsonDark,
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
      range: 'P3:R3',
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
  const minWidths = [6, 15, 16, 13, 14, 24, 18, 15, 13, 20, 16, 18, 18, 18, 22, 18, 18, 28];
  ws.columns = headers.map((_, idx) => ({
    width: Math.min(36, Math.max(minWidths[idx] || 14, maxLengths[idx])),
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

  const summaryItems: Array<[string, number, string]> = [
    ['عدد المنافذ الفريدة (دون تكرار)', report.uniqueOutletsCount, 'منفذ تجاري فريد داخل الفترة'],
    ['عمليات المسح الأولي المعتمدة', report.initialScansCount, 'منافذ جديدة مضافة'],
    ['عمليات إعادة المسح المعتمدة', report.rescanVisitsCount, 'زيارات متابعة وتحديث'],
    ['إجمالي الزيارات المعتمدة', report.totalVisitsCount, 'أولي + إعادة مسح'],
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

  wsSum.columns = [{ width: 38 }, { width: 16 }, { width: 32 }];

  const buffer = await wb.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  triggerBlobDownload(blob, `RINGO_Report_${report.dateFrom}_${report.dateTo}.xlsx`);
}

/**
 * Generates a real, downloadable, multi-page RTL Arabic PDF document
 * with crisp Arabic font shaping, executive crimson/gold/emerald design,
 * KPI summary cards, and cleanly paginated visits table (no split rows).
 */
export async function exportReportToPdf(report: ReportSummary): Promise<void> {
  if (document.fonts && document.fonts.ready) {
    await document.fonts.ready;
  }

  const title = reportTypeLabel(report.reportType);
  const generatedStr = new Date(report.generatedAt).toLocaleString('ar-YE');
  const availPct =
    report.uniqueOutletsCount > 0
      ? Math.round((report.availableUniqueOutlets / report.uniqueOutletsCount) * 100)
      : 0;

  // Paginate records cleanly so no row is ever clipped between pages
  const FIRST_PAGE_ROWS = 9;
  const NEXT_PAGE_ROWS = 14;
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
  host.style.fontFamily = "'IBM Plex Sans Arabic', 'Alexandria', Arial, sans-serif";
  host.style.color = '#171214';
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
          ? `<tr><td colspan="10" style="padding:28px;text-align:center;color:#78716C;font-size:13px;">لا توجد عمليات مسح معتمدة ضمن الفترة والفلاتر المحددة</td></tr>`
          : chunk
              .map((r, i) => {
                globalRowIndex += 1;
                const isAvail = r.availabilityStatus === 'AVAILABLE';
                const sizesStr =
                  r.productSizes.length > 0
                    ? r.productSizes.map((s) => ARABIC_LABELS.sizes[s as ProductSize] || s).join(' · ')
                    : '—';
                const sourceStr = r.availabilitySource
                  ? ARABIC_LABELS.availabilitySource[r.availabilitySource] || r.availabilitySource
                  : '—';
                const rowBg = i % 2 === 1 ? '#FAF8F5' : '#FFFFFF';
                return `
                  <tr style="background:${rowBg};border-bottom:1px solid #EAE4DC;">
                    <td style="padding:8px 6px;text-align:center;font-weight:700;color:#78716C;">${globalRowIndex}</td>
                    <td style="padding:8px 7px;white-space:nowrap;">
                      <div style="font-weight:700;color:#171214;font-family:'IBM Plex Mono',monospace;font-size:11px;">${escapeHtml(r.visitCode)}</div>
                      <div style="font-size:10px;font-weight:700;color:${r.scanType === 'INITIAL' ? '#B91C2E' : '#0F7A52'};">
                        ${escapeHtml(ARABIC_LABELS.scanType[r.scanType] || r.scanType)}${r.isDelegated ? ' · تكليف' : ''}
                      </div>
                    </td>
                    <td style="padding:8px 7px;">
                      <div style="font-weight:700;color:#171214;">${escapeHtml(r.outletName)}</div>
                      <div style="font-size:10px;color:#57534E;">${escapeHtml(r.ownerName)} · <span dir="ltr">${escapeHtml(r.ownerPhone)}</span></div>
                    </td>
                    <td style="padding:8px 7px;text-align:center;">
                      <span style="display:inline-block;padding:2px 8px;border-radius:6px;font-size:10px;font-weight:700;background:${isAvail ? '#ECFDF5' : '#FEF2F2'};color:${isAvail ? '#0F7A52' : '#B91C2E'};border:1px solid ${isAvail ? '#A7F3D0' : '#FECACA'};">
                        ${isAvail ? 'متوفر' : 'غير متوفر'}
                      </span>
                    </td>
                    <td style="padding:8px 7px;font-size:11px;color:#292524;">${escapeHtml(sizesStr)}</td>
                    <td style="padding:8px 7px;font-size:11px;">
                      <div style="color:#171214;font-weight:600;">${escapeHtml(sourceStr)}</div>
                      <div style="font-size:10px;color:#57534E;">${escapeHtml(r.competitorName)}</div>
                    </td>
                    <td style="padding:8px 7px;font-size:11px;">
                      <div style="color:#171214;font-weight:600;">${escapeHtml(r.distributorName)}</div>
                      <div style="font-size:10px;color:#57534E;">${escapeHtml(r.supervisorName)}</div>
                    </td>
                    <td style="padding:8px 7px;font-size:11px;color:#292524;">${escapeHtml(r.areaText)}</td>
                    <td style="padding:8px 7px;font-size:11px;">
                      <div style="font-weight:600;color:#171214;">${escapeHtml(r.performedByName)}</div>
                      ${r.isDelegated ? `<div style="font-size:10px;color:#B47D09;">الأصلي: ${escapeHtml(r.originalOwnerName)}</div>` : ''}
                    </td>
                    <td style="padding:8px 6px;text-align:center;font-family:'IBM Plex Mono',monospace;font-size:11px;color:#57534E;white-space:nowrap;">${escapeHtml(r.workDate)}</td>
                  </tr>
                `;
              })
              .join('');

      const pageEl = document.createElement('div');
      pageEl.style.width = '1122px';
      pageEl.style.minHeight = '793px';
      pageEl.style.boxSizing = 'border-box';
      pageEl.style.padding = '26px 30px 22px 30px';
      pageEl.style.background = '#FFFFFF';
      pageEl.style.display = 'flex';
      pageEl.style.flexDirection = 'column';
      pageEl.style.justifyContent = 'space-between';

      pageEl.innerHTML = `
        <div>
          <!-- Top Brand Banner -->
          <div style="background:linear-gradient(135deg,#8E1222 0%,#5E0A16 100%);border-radius:16px;padding:${isFirst ? '18px 24px' : '12px 20px'};color:#FFFFFF;display:flex;align-items:center;justify-content:space-between;border-bottom:3px solid #D4A024;">
            <div>
              <div style="font-family:'Alexandria',sans-serif;font-size:${isFirst ? '21px' : '16px'};font-weight:800;letter-spacing:-0.01em;">
                RINGO Field Management — ${escapeHtml(title)}
              </div>
              <div style="font-size:12px;color:#F4D37A;margin-top:4px;font-weight:600;">
                الفترة: ${escapeHtml(report.dateFrom)} إلى ${escapeHtml(report.dateTo)}  ·  المروج: ${escapeHtml(report.promoterName || 'جميع المروجين')}
              </div>
            </div>
            <div style="text-align:left;font-size:11px;color:#E7E5E4;">
              <div style="font-weight:700;color:#FFFFFF;">تقرير ميداني معتمد</div>
              <div style="margin-top:2px;">تاريخ الاستخراج: ${escapeHtml(generatedStr)}</div>
            </div>
          </div>

          ${
            isFirst
              ? `
          <!-- Executive KPI Cards -->
          <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:12px;margin-top:16px;">
            <div style="padding:12px 14px;border-radius:12px;background:#FAF8F5;border:1px solid #E5DFD5;">
              <div style="font-size:11px;color:#57534E;font-weight:600;">المنافذ الفريدة (دون تكرار)</div>
              <div style="font-family:'Alexandria',sans-serif;font-size:24px;font-weight:800;color:#171214;margin-top:4px;">${report.uniqueOutletsCount}</div>
              <div style="height:3px;width:36px;background:#C69214;border-radius:99px;margin-top:6px;"></div>
            </div>
            <div style="padding:12px 14px;border-radius:12px;background:#FEF2F2;border:1px solid #FECDD3;">
              <div style="font-size:11px;color:#8E1222;font-weight:600;">إجمالي الزيارات المعتمدة</div>
              <div style="font-family:'Alexandria',sans-serif;font-size:24px;font-weight:800;color:#B91C2E;margin-top:4px;">${report.totalVisitsCount}</div>
              <div style="font-size:11px;color:#57534E;margin-top:4px;">أولي: ${report.initialScansCount} · إعادة: ${report.rescanVisitsCount}</div>
            </div>
            <div style="padding:12px 14px;border-radius:12px;background:#ECFDF5;border:1px solid #A7F3D0;">
              <div style="font-size:11px;color:#0F7A52;font-weight:600;">نسبة التوفر (آخر حالة)</div>
              <div style="font-family:'Alexandria',sans-serif;font-size:24px;font-weight:800;color:#0F7A52;margin-top:4px;">${availPct}% <span style="font-size:13px;font-weight:600;color:#57534E;">(${report.availableUniqueOutlets} / ${report.unavailableUniqueOutlets})</span></div>
              <div style="font-size:11px;color:#57534E;margin-top:4px;">متوفر مقابل غير متوفر</div>
            </div>
            <div style="padding:12px 14px;border-radius:12px;background:#FDF6E3;border:1px solid #F3DC9B;">
              <div style="font-size:11px;color:#8A6108;font-weight:600;">توزيع الأصناف والمصادر</div>
              <div style="font-size:12px;font-weight:700;color:#171214;margin-top:6px;">صغير: ${report.sizeSmallCount} · وسط: ${report.sizeMediumCount} · كبير: ${report.sizeLargeCount}</div>
              <div style="font-size:11px;color:#57534E;margin-top:4px;">موزع الشركة: ${report.companyDistributorCount} · أخرى: ${report.otherSourceCount}</div>
            </div>
          </div>
          `
              : ''
          }

          <!-- Structured Visits Table -->
          <div style="margin-top:16px;border:1px solid #E5DFD5;border-radius:12px;overflow:hidden;">
            <table style="width:100%;border-collapse:collapse;font-size:11.5px;text-align:right;">
              <thead>
                <tr style="background:#8E1222;color:#FFFFFF;border-bottom:2px solid #D4A024;">
                  <th style="padding:9px 6px;text-align:center;font-weight:700;width:30px;">#</th>
                  <th style="padding:9px 7px;font-weight:700;">العملية</th>
                  <th style="padding:9px 7px;font-weight:700;">المنفذ والمالك</th>
                  <th style="padding:9px 7px;text-align:center;font-weight:700;">التوفر</th>
                  <th style="padding:9px 7px;font-weight:700;">الأصناف</th>
                  <th style="padding:9px 7px;font-weight:700;">المصدر والمنافس</th>
                  <th style="padding:9px 7px;font-weight:700;">الموزع والمشرف</th>
                  <th style="padding:9px 7px;font-weight:700;">المنطقة</th>
                  <th style="padding:9px 7px;font-weight:700;">المروج المنفذ</th>
                  <th style="padding:9px 6px;text-align:center;font-weight:700;">التاريخ</th>
                </tr>
              </thead>
              <tbody>
                ${rowsHtml}
              </tbody>
            </table>
          </div>
        </div>

        <!-- Clean Page Footer -->
        <div style="margin-top:14px;padding-top:10px;border-top:1px solid #E5DFD5;display:flex;align-items:center;justify-content:space-between;font-size:11px;color:#78716C;">
          <span>منظومة RINGO لإدارة المروجين والمسح الميداني — تقرير رسمي مولّد آلياً دون تكرار</span>
          <span style="font-weight:700;color:#8E1222;">صفحة ${pageIdx + 1} من ${pages.length}</span>
        </div>
      `;

      host.innerHTML = '';
      host.appendChild(pageEl);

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

    const fileName = `RINGO_Report_${report.dateFrom}_${report.dateTo}.pdf`;
    const pdfBlob = pdf.output('blob');
    triggerBlobDownload(pdfBlob, fileName);
  } finally {
    document.body.removeChild(host);
  }
}

/**
 * Styled RTL Excel export for Admin Attendance table
 */
export async function exportAttendanceToExcel(
  workDate: string,
  records: Array<{
    promoterName: string;
    phone: string;
    teamName: string;
    supervisorName: string;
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
    'الفريق',
    'المشرف',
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

  ws.mergeCells('A1:O1');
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
  ws.autoFilter = 'A3:O3';

  records.forEach((r, idx) => {
    const row = ws.getRow(4 + idx);
    row.height = 24;
    const bg = idx % 2 === 1 ? COLORS.zebra : COLORS.white;
    const vals = [
      idx + 1,
      r.promoterName,
      r.phone,
      r.teamName,
      r.supervisorName,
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
      cell.font = { name: 'Arial', size: 10, bold: cIdx === 1 || cIdx === 12, color: { argb: COLORS.charcoal } };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: bg } };
      cell.alignment = { vertical: 'middle', horizontal: cIdx === 1 ? 'right' : 'center' };
      applyThinBorder(cell, COLORS.border);
    });
  });

  ws.columns = [6, 22, 15, 18, 18, 13, 14, 18, 10, 12, 12, 13, 11, 14, 16].map((width) => ({ width }));

  const buffer = await wb.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  triggerBlobDownload(blob, `RINGO_Attendance_${workDate}.xlsx`);
}

/**
 * Styled RTL Excel export for Promoters list
 */
export async function exportPromotersToExcel(
  promoters: Array<{
    fullName: string;
    phone: string;
    teamName: string;
    supervisorName: string;
    areaName: string;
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
    'الفريق',
    'المشرف',
    'المنطقة',
    'الهدف اليومي',
    'حالة الحساب',
    'حالة الدوام اليوم',
    'نسبة الإنجاز',
  ];

  ws.mergeCells('A1:J1');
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
  ws.autoFilter = 'A3:J3';

  promoters.forEach((p, idx) => {
    const row = ws.getRow(4 + idx);
    row.height = 24;
    const bg = idx % 2 === 1 ? COLORS.zebra : COLORS.white;
    const vals = [
      idx + 1,
      p.fullName,
      p.phone,
      p.teamName,
      p.supervisorName,
      p.areaName,
      p.defaultTarget,
      p.accountStatus === 'ACTIVE' ? 'نشط' : 'معطل',
      ARABIC_LABELS.checkInStatus[p.todayStatus] || p.todayStatus,
      `${p.todayPercentage}%`,
    ];
    vals.forEach((v, cIdx) => {
      const cell = row.getCell(cIdx + 1);
      cell.value = v;
      cell.font = { name: 'Arial', size: 10, bold: cIdx === 1 || cIdx === 9, color: { argb: COLORS.charcoal } };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: bg } };
      cell.alignment = { vertical: 'middle', horizontal: cIdx === 1 || cIdx === 5 ? 'right' : 'center' };
      applyThinBorder(cell, COLORS.border);
    });
  });

  ws.columns = [6, 24, 15, 20, 20, 24, 14, 13, 20, 14].map((width) => ({ width }));

  const buffer = await wb.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  triggerBlobDownload(blob, 'RINGO_Promoters.xlsx');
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
