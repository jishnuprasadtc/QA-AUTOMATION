import * as XLSX from 'xlsx';
import type {
  SuiteCasePriority,
  SuiteCaseSeverity,
  SuiteTestCase,
} from '../types/qa';

export interface ParsedImportPreview {
  fileName: string;
  sheetName: string;
  totalRowsFound: number;
  importedCases: SuiteTestCase[];
  skippedEmptyRows: number;
  detectedColumns: string[];
  warnings: string[];
}

const ALLOWED_EXTENSIONS = ['.csv', '.xlsx', '.xls'];
const MAX_IMPORT_BYTES = 5 * 1024 * 1024; // 5 MB
const MAX_IMPORT_CASES = 150;

function normalizeHeader(raw: string): string {
  return raw.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

function findColumnIndex(headers: string[], patterns: string[]): number {
  const normalized = headers.map(normalizeHeader);
  for (const pat of patterns) {
    const exact = normalized.findIndex((h) => h === pat);
    if (exact !== -1) return exact;
  }
  for (const pat of patterns) {
    const partial = normalized.findIndex((h) => h.includes(pat));
    if (partial !== -1) return partial;
  }
  return -1;
}

function parsePriority(raw: string): SuiteCasePriority {
  const v = raw.trim().toLowerCase();
  if (v === 'p1' || v === 'high' || v === 'urgent' || v === 'critical' || v === '1') return 'P1';
  if (v === 'p3' || v === 'low' || v === 'minor' || v === '3') return 'P3';
  return 'P2';
}

function parseSeverity(raw: string): SuiteCaseSeverity {
  const v = raw.trim().toLowerCase();
  if (v.includes('crit') || v.includes('block')) return 'Critical';
  if (v.includes('high') || v.includes('maj')) return 'High';
  if (v.includes('low') || v.includes('min') || v.includes('triv')) return 'Low';
  return 'Medium';
}

export async function parseTestCaseFile(file: File): Promise<ParsedImportPreview> {
  if (!file) {
    throw new Error('No file selected.');
  }
  if (file.size === 0) {
    throw new Error('The selected file is empty (0 bytes).');
  }
  if (file.size > MAX_IMPORT_BYTES) {
    throw new Error('File exceeds the 5 MB import limit.');
  }

  const lowerName = file.name.toLowerCase();
  if (!ALLOWED_EXTENSIONS.some((ext) => lowerName.endsWith(ext))) {
    throw new Error('Unsupported file type. Upload a .csv, .xlsx, or .xls file.');
  }

  const buffer = await file.arrayBuffer();
  let workbook: XLSX.WorkBook;
  try {
    workbook = XLSX.read(buffer, { type: 'array' });
  } catch {
    throw new Error('Could not read file. Verify it is a valid, uncorrupted CSV or Excel workbook.');
  }

  const sheetName = workbook.SheetNames[0];
  if (!sheetName) {
    throw new Error('The workbook contains no worksheets.');
  }

  const sheet = workbook.Sheets[sheetName];
  const rawMatrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
    header: 1,
    defval: '',
    blankrows: false,
  });

  if (!rawMatrix || rawMatrix.length < 2) {
    throw new Error('File needs a header row plus at least one test case row.');
  }

  const headers = (rawMatrix[0] || []).map((cell) => String(cell ?? '').trim());
  if (headers.every((h) => !h)) {
    throw new Error('The first row must contain column headers (e.g., Test ID, Title, Steps, Expected Result).');
  }

  const colId = findColumnIndex(headers, ['test id', 'tc id', 'id', 'case id', 'key']);
  const colTitle = findColumnIndex(headers, [
    'test title',
    'title',
    'test description',
    'description',
    'scenario',
    'test case',
    'summary',
    'name',
  ]);
  const colPre = findColumnIndex(headers, ['preconditions', 'precondition', 'prerequisite', 'setup']);
  const colSteps = findColumnIndex(headers, [
    'test steps',
    'steps',
    'test procedure',
    'procedure',
    'actions',
    'step',
  ]);
  const colData = findColumnIndex(headers, ['test data', 'data', 'input', 'inputs', 'payload']);
  const colExpected = findColumnIndex(headers, [
    'expected result',
    'expected',
    'expected outcome',
    'assertion',
  ]);
  const colPriority = findColumnIndex(headers, ['priority', 'prio', 'p level']);
  const colSeverity = findColumnIndex(headers, ['severity', 'impact']);
  const colCategory = findColumnIndex(headers, ['category', 'type', 'section', 'module', 'group']);

  const detectedColumns: string[] = [];
  if (colId !== -1) detectedColumns.push(`ID → ${headers[colId]}`);
  if (colTitle !== -1) detectedColumns.push(`Title → ${headers[colTitle]}`);
  if (colPre !== -1) detectedColumns.push(`Preconditions → ${headers[colPre]}`);
  if (colSteps !== -1) detectedColumns.push(`Steps → ${headers[colSteps]}`);
  if (colData !== -1) detectedColumns.push(`Test Data → ${headers[colData]}`);
  if (colExpected !== -1) detectedColumns.push(`Expected → ${headers[colExpected]}`);
  if (colPriority !== -1) detectedColumns.push(`Priority → ${headers[colPriority]}`);
  if (colSeverity !== -1) detectedColumns.push(`Severity → ${headers[colSeverity]}`);
  if (colCategory !== -1) detectedColumns.push(`Category → ${headers[colCategory]}`);

  const warnings: string[] = [];
  if (colTitle === -1 && colSteps === -1) {
    throw new Error(
      'Could not find a Title/Description or Steps column. Include headers like "Test ID", "Title", "Steps", "Expected Result".'
    );
  }
  if (colExpected === -1) {
    warnings.push('No "Expected Result" column detected; imported rows will leave Expected Result blank for review.');
  }

  const dataRows = rawMatrix.slice(1);
  let skippedEmptyRows = 0;
  const importedCases: SuiteTestCase[] = [];

  for (let i = 0; i < dataRows.length; i++) {
    const row = Array.isArray(dataRows[i]) ? dataRows[i] : [];
    const cell = (idx: number) => (idx >= 0 ? String(row[idx] ?? '').trim() : '');

    const rawTitle = cell(colTitle);
    const rawSteps = cell(colSteps);
    const rawExpected = cell(colExpected);
    if (!rawTitle && !rawSteps && !rawExpected) {
      skippedEmptyRows++;
      continue;
    }

    if (importedCases.length >= MAX_IMPORT_CASES) {
      warnings.push(`Reached the ${MAX_IMPORT_CASES}-case suite limit. Extra rows were skipped.`);
      break;
    }

    const idx = importedCases.length + 1;
    const rawId = cell(colId);
    importedCases.push({
      id: `imp-${Date.now()}-${idx}`,
      testId: (rawId || `TC-${String(idx).padStart(3, '0')}`).slice(0, 40),
      title: (rawTitle || rawSteps.split('\n')[0] || `Imported Case ${idx}`).slice(0, 240),
      preconditions: cell(colPre).slice(0, 800),
      steps: rawSteps.slice(0, 2500),
      testData: cell(colData).slice(0, 800),
      expectedResult: rawExpected.slice(0, 1500),
      priority: parsePriority(cell(colPriority)),
      severity: parseSeverity(cell(colSeverity)),
      category: (cell(colCategory) || 'Positive (Happy Path)').slice(0, 80),
    });
  }

  if (importedCases.length === 0) {
    throw new Error('No non-empty test case rows found in the uploaded file.');
  }

  return {
    fileName: file.name,
    sheetName,
    totalRowsFound: dataRows.length,
    importedCases,
    skippedEmptyRows,
    detectedColumns,
    warnings,
  };
}

export function exportSuiteCasesToXlsx(suiteName: string, cases: SuiteTestCase[]): void {
  const rows = cases.map((c) => ({
    'Test ID': c.testId,
    Title: c.title,
    Category: c.category,
    Priority: c.priority,
    Severity: c.severity,
    Preconditions: c.preconditions,
    'Test Steps': c.steps,
    'Test Data': c.testData,
    'Expected Result': c.expectedResult,
  }));
  const ws = XLSX.utils.json_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Test Cases');
  const safeName =
    suiteName
      .trim()
      .replace(/[^a-zA-Z0-9_-]+/g, '_')
      .slice(0, 50) || 'test_suite';
  XLSX.writeFile(wb, `${safeName}.xlsx`);
}
