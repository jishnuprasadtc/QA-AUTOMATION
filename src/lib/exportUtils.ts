import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { StagedStoryTestCase, StagedSuggestion } from '../types/qa';

function sanitizeFilename(name: string): string {
  return (
    name
      .trim()
      .replace(/[^a-zA-Z0-9_-]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 60) || 'qa_test_cases'
  );
}

function escapeCsvCell(value: string): string {
  const str = String(value ?? '');
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function triggerFileDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function exportRowsToCsv(
  headers: string[],
  rows: string[][],
  baseFilename: string
): void {
  const lines = [
    headers.map(escapeCsvCell).join(','),
    ...rows.map((r) =>
      headers.map((_, idx) => escapeCsvCell(r[idx] ?? '')).join(',')
    ),
  ];
  // UTF-8 BOM ensures Excel/Google Sheets opens multi-line UTF-8 characters cleanly
  const csvContent = '\uFEFF' + lines.join('\r\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  triggerFileDownload(blob, `${sanitizeFilename(baseFilename)}.csv`);
}

export function exportRowsToPdf(options: {
  title: string;
  subtitle?: string;
  sharedSetup?: string;
  headers: string[];
  rows: string[][];
  columnWidths?: number[];
  baseFilename: string;
}): void {
  const { title, subtitle, sharedSetup, headers, rows, columnWidths, baseFilename } = options;
  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'pt',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const marginX = 32;
  const usableWidth = pageWidth - marginX * 2;
  const dateStr = new Date().toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });

  // Clean branded header
  doc.setFillColor(55, 48, 163);
  doc.rect(0, 0, pageWidth, 4, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.setTextColor(24, 24, 27);
  doc.text(title, marginX, 34);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(100, 116, 139);
  const metaLine = [subtitle, `${rows.length} test case${rows.length === 1 ? '' : 's'}`, `Exported ${dateStr}`]
    .filter(Boolean)
    .join('  ·  ');
  doc.text(metaLine, marginX, 49);

  let startY = 60;
  if (sharedSetup && sharedSetup.trim()) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(55, 48, 163);
    const setupLines = doc.splitTextToSize(sharedSetup.trim(), usableWidth - 20);
    const boxHeight = Math.min(110, 22 + setupLines.length * 10.5);
    doc.setFillColor(238, 242, 255);
    doc.setDrawColor(199, 210, 254);
    doc.roundedRect(marginX, startY, usableWidth, boxHeight, 4, 4, 'FD');
    doc.text('SHARED TEST SETUP & PRECONDITIONS', marginX + 10, startY + 13);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(39, 39, 42);
    doc.text(setupLines.slice(0, 8), marginX + 10, startY + 25);
    startY += boxHeight + 10;
  }

  const columnStyles: Record<number, { cellWidth: number; halign?: 'left' | 'center' }> = {};
  if (columnWidths && columnWidths.length === headers.length) {
    columnWidths.forEach((w, idx) => {
      columnStyles[idx] = { cellWidth: w };
    });
  }

  autoTable(doc, {
    startY,
    head: [headers],
    body: rows,
    margin: { left: marginX, right: marginX, top: 28, bottom: 32 },
    rowPageBreak: 'avoid',
    tableWidth: usableWidth,
    columnStyles,
    styles: {
      font: 'helvetica',
      fontSize: 7.2,
      cellPadding: 4.5,
      textColor: [30, 41, 59],
      lineColor: [226, 232, 240],
      lineWidth: 0.5,
      overflow: 'linebreak',
      valign: 'top',
    },
    headStyles: {
      fillColor: [30, 27, 75],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 7.2,
      cellPadding: 5,
      valign: 'middle',
      overflow: 'linebreak',
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252],
    },
    didDrawPage: (data) => {
      const pageHeight = doc.internal.pageSize.getHeight();
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.5);
      doc.setTextColor(148, 163, 184);
      doc.text(
        `QA AI Mentor  ·  Page ${data.pageNumber} of {total_pages_count_string}`,
        pageWidth - marginX,
        pageHeight - 16,
        { align: 'right' }
      );
    },
  });

  if (typeof (doc as any).putTotalPages === 'function') {
    (doc as any).putTotalPages('{total_pages_count_string}');
  }

  doc.save(`${sanitizeFilename(baseFilename)}.pdf`);
}

export function exportStoryCasesToCsv(
  cases: StagedStoryTestCase[],
  baseFilename = 'user_story_test_cases'
): void {
  const headers = [
    'TEST ID',
    'SECTION',
    'TEST DESCRIPTION',
    'TEST PROCEDURE',
    'TEST DATA',
    'EXPECTED RESULT',
    'ACTUAL RESULT',
    'CATEGORIES',
    'RULE REFS',
    'PRIORITY',
    'EXECUTION MODE',
    'QA MENTOR NOTE',
  ];
  const rows = cases.map((tc) => [
    tc.test_id,
    tc.section,
    tc.description,
    tc.procedure,
    tc.test_data,
    tc.expected_result,
    tc.actual_result || '',
    tc.categories && tc.categories.length > 0 ? tc.categories.join(', ') : tc.category,
    tc.rule_refs && tc.rule_refs.length > 0 ? tc.rule_refs.join(', ') : '',
    tc.priority,
    tc.execution_mode === 'automatable' ? 'Automatable' : 'Manual',
    tc.qa_mentor_tip,
  ]);
  exportRowsToCsv(headers, rows, baseFilename);
}

export function exportStoryCasesToPdf(
  cases: StagedStoryTestCase[],
  title = 'User Story Test Cases',
  subtitle?: string,
  baseFilename = 'user_story_test_cases',
  sharedSetup?: string
): void {
  const headers = [
    'ID / Rules',
    'Section',
    'Description',
    'Procedure',
    'Test Data',
    'Expected Result',
    'Actual',
    'Categories',
    'Priority / Mode',
  ];
  // Total = 777.89 pt (A4 landscape 841.89 - 64 margins)
  const columnWidths = [48, 66, 108, 134, 92, 140, 48, 84, 57];
  const rows = cases.map((tc) => [
    tc.rule_refs && tc.rule_refs.length > 0
      ? `${tc.test_id}\n[${tc.rule_refs.join(', ')}]`
      : tc.test_id,
    tc.section,
    tc.description,
    tc.procedure,
    tc.test_data,
    tc.expected_result,
    tc.actual_result || '',
    tc.categories && tc.categories.length > 0 ? tc.categories.join(', ') : tc.category,
    `${tc.priority}\n${tc.execution_mode === 'automatable' ? 'Auto' : 'Manual'}`,
  ]);
  exportRowsToPdf({
    title,
    subtitle,
    sharedSetup,
    headers,
    rows,
    columnWidths,
    baseFilename,
  });
}

export function exportSuggestionsToCsv(
  suggestions: StagedSuggestion[],
  baseFilename = 'ai_suggestions'
): void {
  const headers = [
    'SUGGESTED ID',
    'SECTION',
    'TEST DESCRIPTION',
    'TEST PROCEDURE',
    'TEST DATA',
    'EXPECTED RESULT',
    'WHY THIS MATTERS (QA MENTOR TIP)',
  ];
  const rows = suggestions.map((s, idx) => [
    `AI_SUGG_${idx + 1}`,
    s.section,
    s.description,
    s.procedure,
    s.test_data,
    s.expected_result,
    s.qa_mentor_tip,
  ]);
  exportRowsToCsv(headers, rows, baseFilename);
}

export function exportSuggestionsToPdf(
  suggestions: StagedSuggestion[],
  title = 'AI Missing Scenario Suggestions',
  subtitle?: string,
  baseFilename = 'ai_suggestions'
): void {
  const headers = [
    'ID',
    'Section',
    'Description',
    'Procedure',
    'Test Data',
    'Expected Result',
    'QA Mentor Tip',
  ];
  const rows = suggestions.map((s, idx) => [
    `AI_SUGG_${idx + 1}`,
    s.section,
    s.description,
    s.procedure,
    s.test_data,
    s.expected_result,
    s.qa_mentor_tip,
  ]);
  exportRowsToPdf({
    title,
    subtitle,
    headers,
    rows,
    baseFilename,
  });
}
