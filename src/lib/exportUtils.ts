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
  headers: string[];
  rows: string[][];
  baseFilename: string;
}): void {
  const { title, subtitle, headers, rows, baseFilename } = options;
  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'pt',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const dateStr = new Date().toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });

  // Clean light header strip
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.setTextColor(15, 23, 42);
  doc.text(title, 36, 36);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(100, 116, 139);
  const metaLine = [subtitle, `${rows.length} test case${rows.length === 1 ? '' : 's'}`, `Exported ${dateStr}`]
    .filter(Boolean)
    .join('  ·  ');
  doc.text(metaLine, 36, 52);

  autoTable(doc, {
    startY: 64,
    head: [headers],
    body: rows,
    margin: { left: 36, right: 36, bottom: 36 },
    styles: {
      font: 'helvetica',
      fontSize: 8,
      cellPadding: 5,
      textColor: [30, 41, 59],
      lineColor: [226, 232, 240],
      lineWidth: 0.5,
      overflow: 'linebreak',
      valign: 'top',
    },
    headStyles: {
      fillColor: [15, 23, 42],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 8,
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252],
    },
    didDrawPage: (data) => {
      const pageHeight = doc.internal.pageSize.getHeight();
      doc.setFontSize(8);
      doc.setTextColor(148, 163, 184);
      doc.text(
        `QA AI Mentor  ·  Page ${data.pageNumber}`,
        pageWidth - 36,
        pageHeight - 18,
        { align: 'right' }
      );
    },
  });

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
    'CATEGORY',
    'PRIORITY',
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
    tc.category,
    tc.priority,
    tc.qa_mentor_tip,
  ]);
  exportRowsToCsv(headers, rows, baseFilename);
}

export function exportStoryCasesToPdf(
  cases: StagedStoryTestCase[],
  title = 'User Story Test Cases',
  subtitle?: string,
  baseFilename = 'user_story_test_cases'
): void {
  const headers = [
    'Test ID',
    'Section',
    'Description',
    'Procedure',
    'Test Data',
    'Expected Result',
    'Actual Result',
    'Category',
    'Priority',
  ];
  const rows = cases.map((tc) => [
    tc.test_id,
    tc.section,
    tc.description,
    tc.procedure,
    tc.test_data,
    tc.expected_result,
    tc.actual_result || '',
    tc.category,
    tc.priority,
  ]);
  exportRowsToPdf({
    title,
    subtitle,
    headers,
    rows,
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
