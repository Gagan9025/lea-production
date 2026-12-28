import * as XLSX from 'xlsx';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';

export interface ExportColumn {
  header: string;
  key: string;
  width?: number;
}

export interface ExportPayload {
  title: string;
  subtitle: string;
  fileName: string;
  columns: ExportColumn[];
  rows: Record<string, string | number>[];
  summaryPairs?: Array<{ label: string; value: string }>;
}

export function exportToExcel(payload: ExportPayload): void {
  const wb = XLSX.utils.book_new();

  // Sheet 1: Summary + Data Table
  const aoa: (string | number)[][] = [];
  aoa.push([payload.title]);
  aoa.push([payload.subtitle]);
  aoa.push([`Generated At: ${new Date().toLocaleString()}`]);
  aoa.push([]);

  if (payload.summaryPairs && payload.summaryPairs.length > 0) {
    aoa.push(['SUMMARY METRIC', 'VALUE']);
    for (const s of payload.summaryPairs) {
      aoa.push([s.label, s.value]);
    }
    aoa.push([]);
  }

  aoa.push(payload.columns.map((c) => c.header));
  for (const row of payload.rows) {
    aoa.push(payload.columns.map((c) => row[c.key] ?? ''));
  }

  const ws = XLSX.utils.aoa_to_sheet(aoa);
  ws['!cols'] = payload.columns.map((c) => ({ wch: c.width || Math.max(14, c.header.length + 4) }));

  XLSX.utils.book_append_sheet(wb, ws, 'Report');
  XLSX.writeFile(wb, `${payload.fileName}.xlsx`);
}

export function exportToPDF(payload: ExportPayload): void {
  const doc = new jsPDF({ orientation: payload.columns.length > 7 ? 'landscape' : 'portrait', unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();

  // Navy Enterprise Header Banner
  doc.setFillColor(11, 31, 58);
  doc.rect(0, 0, pageWidth, 68, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text('ADITYA BIRLA LIFESTYLE BRANDS', 32, 29);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(11);
  doc.text(payload.title, 32, 48);

  doc.setFontSize(8.5);
  doc.setTextColor(203, 213, 225);
  doc.text(`Generated: ${new Date().toLocaleString()}`, pageWidth - 32, 29, { align: 'right' });
  doc.text(payload.subtitle, pageWidth - 32, 48, { align: 'right' });

  let cursorY = 88;

  // Optional KPI Summary strip
  if (payload.summaryPairs && payload.summaryPairs.length > 0) {
    const count = Math.min(payload.summaryPairs.length, 4);
    const gap = 10;
    const cardW = (pageWidth - 64 - gap * (count - 1)) / count;
    payload.summaryPairs.slice(0, 4).forEach((item, idx) => {
      const x = 32 + idx * (cardW + gap);
      doc.setFillColor(244, 247, 251);
      doc.setDrawColor(226, 232, 240);
      doc.roundedRect(x, cursorY, cardW, 42, 4, 4, 'FD');

      doc.setTextColor(100, 116, 139);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.5);
      doc.text(item.label.toUpperCase(), x + 10, cursorY + 15);

      doc.setTextColor(11, 31, 58);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(12);
      doc.text(item.value, x + 10, cursorY + 32);
    });
    cursorY += 58;
  }

  autoTable(doc, {
    startY: cursorY,
    head: [payload.columns.map((c) => c.header)],
    body: payload.rows.map((r) => payload.columns.map((c) => String(r[c.key] ?? ''))),
    theme: 'grid',
    styles: {
      fontSize: 8,
      cellPadding: 5,
      textColor: [30, 41, 59],
      lineColor: [226, 232, 240],
      lineWidth: 0.5,
    },
    headStyles: {
      fillColor: [16, 42, 67],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 7.5,
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252],
    },
    margin: { left: 32, right: 32, bottom: 38 },
    didDrawPage: (data) => {
      const pageCount = doc.getNumberOfPages();
      doc.setFontSize(8);
      doc.setTextColor(148, 163, 184);
      doc.text(
        `Aditya Birla Lifestyle Brands  •  Hourly Production Management System  •  Page ${data.pageNumber} of ${pageCount}`,
        pageWidth / 2,
        doc.internal.pageSize.getHeight() - 16,
        { align: 'center' },
      );
    },
  });

  doc.save(`${payload.fileName}.pdf`);
}
