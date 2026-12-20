import * as XLSX from 'xlsx';
import type {
  ExecutionCaseStatus,
  SuiteCasePriority,
  SuiteCaseSeverity,
  SuiteTestCase,
  TestRunCaseResult,
} from '../types/qa';

export interface ParsedSheetExecutionRow {
  caseId: string;
  testId: string;
  status: ExecutionCaseStatus;
  actualResult: string;
  evidenceNote: string;
  evidenceUrl: string;
  redmineUrl: string;
}

export interface ParsedImportPreview {
  fileName: string;
  sheetName: string;
  headerRowNumber: number; // 1-based row number in the source sheet
  totalRowsFound: number;
  importedCases: SuiteTestCase[];
  parsedResults: ParsedSheetExecutionRow[];
  hasExecutionData: boolean;
  executedCount: number;
  passCount: number;
  failCount: number;
  blockedCount: number;
  skippedCount: number;
  duplicateTestIds: string[];
  skippedEmptyRows: number;
  detectedColumns: string[];
  warnings: string[];
}

const ALLOWED_EXTENSIONS = ['.csv', '.xlsx', '.xls'];
const MAX_IMPORT_BYTES = 5 * 1024 * 1024; // 5 MB
const MAX_IMPORT_CASES = 150;
const HEADER_SCAN_LIMIT = 10;

function normalizeHeader(raw: string): string {
  return raw.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

function findColumnIndex(
  headers: string[],
  patterns: string[],
  excludePatterns: string[] = []
): number {
  const normalized = headers.map(normalizeHeader);
  const isExcluded = (h: string) =>
    excludePatterns.some((ex) => h === ex || h.includes(ex));

  for (const pat of patterns) {
    const exact = normalized.findIndex((h) => h === pat && !isExcluded(h));
    if (exact !== -1) return exact;
  }
  for (const pat of patterns) {
    const partial = normalized.findIndex((h) => h && h.includes(pat) && !isExcluded(h));
    if (partial !== -1) return partial;
  }
  return -1;
}

function parsePriority(raw: string): SuiteCasePriority {
  const v = raw.trim().toLowerCase();
  if (v === 'p1' || v === 'high' || v === 'urgent' || v === 'critical' || v === '1' || v === 'blocker') {
    return 'P1';
  }
  if (v === 'p3' || v === 'low' || v === 'minor' || v === '3' || v === 'trivial') {
    return 'P3';
  }
  return 'P2';
}

function parseSeverity(raw: string): SuiteCaseSeverity {
  const v = raw.trim().toLowerCase();
  if (v.includes('crit') || v.includes('block') || v === 's1') return 'Critical';
  if (v.includes('high') || v.includes('maj') || v === 's2') return 'High';
  if (v.includes('low') || v.includes('min') || v.includes('triv') || v === 's4') return 'Low';
  return 'Medium';
}

function parseExecutionStatus(raw: string): ExecutionCaseStatus {
  const v = raw.trim().toLowerCase();
  if (!v) return 'not_run';
  if (v === 'pass' || v === 'passed' || v === 'ok' || v === 'verified' || v === 'done' || v === 'fixed & verified') {
    return 'pass';
  }
  if (v === 'fail' || v === 'failed' || v === 'bug' || v === 'error' || v === 'defect' || v === 'reopen' || v === 'reopened') {
    return 'fail';
  }
  if (v === 'blocked' || v === 'block' || v === 'hold' || v === 'on hold' || v === 'cannot test') {
    return 'blocked';
  }
  if (v === 'skip' || v === 'skipped' || v === 'n/a' || v === 'na' || v === 'deferred' || v === 'not applicable') {
    return 'skipped';
  }
  if (v.includes('pass')) return 'pass';
  if (v.includes('fail')) return 'fail';
  if (v.includes('block')) return 'blocked';
  if (v.includes('skip')) return 'skipped';
  return 'not_run';
}

function extractHttpUrl(raw: string): string {
  const match = raw.trim().match(/https?:\/\/[^\s,;"')]+/i);
  return match ? match[0].slice(0, 1000) : '';
}

const HEADER_KEYWORDS = [
  'test id',
  'tc id',
  'case id',
  'test title',
  'test description',
  'description',
  'scenario',
  'test steps',
  'test procedure',
  'procedure',
  'expected result',
  'expected',
  'actual result',
  'status',
  'result',
];

function detectHeaderRowIndex(matrix: unknown[][]): number {
  const scanCount = Math.min(matrix.length, HEADER_SCAN_LIMIT);
  let bestIdx = 0;
  let bestScore = -1;
  for (let r = 0; r < scanCount; r++) {
    const row = Array.isArray(matrix[r]) ? matrix[r] : [];
    const normalizedCells = row.map((c) => normalizeHeader(String(c ?? ''))).filter(Boolean);
    if (normalizedCells.length === 0) continue;
    let score = 0;
    for (const kw of HEADER_KEYWORDS) {
      if (normalizedCells.some((cell) => cell === kw)) score += 3;
      else if (normalizedCells.some((cell) => cell.includes(kw))) score += 1;
    }
    if (score > bestScore) {
      bestScore = score;
      bestIdx = r;
    }
  }
  return bestIdx;
}

/**
 * Shared matrix parser for BOTH CSV/Excel file uploads AND live Google Sheets tabs.
 * Extracts atomic test cases AND any already-updated execution statuses / actual results / Redmine links.
 */
export function parseTestCaseMatrix(
  rawMatrix: unknown[][],
  sourceName: string,
  sheetName: string
): ParsedImportPreview {
  if (!Array.isArray(rawMatrix) || rawMatrix.length < 2) {
    throw new Error('Source needs a header row plus at least one test case row.');
  }

  const headerIdx = detectHeaderRowIndex(rawMatrix);
  const headers = (Array.isArray(rawMatrix[headerIdx]) ? rawMatrix[headerIdx] : []).map((cell) =>
    String(cell ?? '').trim()
  );
  if (headers.every((h) => !h)) {
    throw new Error(
      'Could not find column headers (e.g., Test ID, Title/Description, Steps/Procedure, Expected Result).'
    );
  }

  const colId = findColumnIndex(
    headers,
    ['test id', 'tc id', 'case id', 'test case id', 'id', 'key'],
    ['bug id', 'defect id', 'issue id', 'user id', 'module id', 'redmine id', 'jira id']
  );
  const colTitle = findColumnIndex(
    headers,
    [
      'test title',
      'test description',
      'title',
      'description',
      'scenario',
      'test scenario',
      'test case',
      'summary',
      'name',
    ],
    ['defect', 'bug']
  );
  const colPre = findColumnIndex(headers, [
    'preconditions',
    'precondition',
    'prerequisite',
    'pre requisite',
    'setup',
  ]);
  const colSteps = findColumnIndex(headers, [
    'test steps',
    'test procedure',
    'steps',
    'procedure',
    'actions',
    'step',
  ]);
  const colData = findColumnIndex(
    headers,
    ['test data', 'input data', 'inputs', 'payload', 'data', 'input'],
    ['date', 'updated', 'executed', 'created']
  );
  const colExpected = findColumnIndex(headers, [
    'expected result',
    'expected outcome',
    'expected results',
    'expected',
    'assertion',
  ]);
  const colPriority = findColumnIndex(headers, ['priority', 'prio', 'p level']);
  const colSeverity = findColumnIndex(headers, ['severity', 'impact']);
  const colCategory = findColumnIndex(headers, [
    'category',
    'test type',
    'section',
    'module',
    'feature',
    'group',
    'type',
  ]);
  const colStatus = findColumnIndex(
    headers,
    ['new status', 'execution status', 'test status', 'status', 'result', 'pass fail'],
    ['expected', 'actual', 'sign off']
  );
  const colActual = findColumnIndex(headers, [
    'new actual',
    'actual result',
    'actual results',
    'actual outcome',
    'actual',
    'observed',
  ]);
  const colEvidence = findColumnIndex(headers, [
    'evidence',
    'screenshot',
    'proof',
    'remark',
    'remarks',
    'qa mentor note',
    'comment',
    'comments',
    'notes',
    'note',
  ]);
  const colBugLink = findColumnIndex(headers, [
    'redmine url',
    'redmine link',
    'redmine',
    'bug link',
    'bug url',
    'defect link',
    'bug id',
    'defect id',
  ]);

  const detectedColumns: string[] = [];
  if (colId !== -1) detectedColumns.push(`ID → ${headers[colId]}`);
  if (colTitle !== -1) detectedColumns.push(`Title → ${headers[colTitle]}`);
  if (colPre !== -1) detectedColumns.push(`Preconditions → ${headers[colPre]}`);
  if (colSteps !== -1) detectedColumns.push(`Steps → ${headers[colSteps]}`);
  if (colData !== -1) detectedColumns.push(`Test Data → ${headers[colData]}`);
  if (colExpected !== -1) detectedColumns.push(`Expected → ${headers[colExpected]}`);
  if (colStatus !== -1) detectedColumns.push(`Status → ${headers[colStatus]}`);
  if (colActual !== -1) detectedColumns.push(`Actual → ${headers[colActual]}`);
  if (colPriority !== -1) detectedColumns.push(`Priority → ${headers[colPriority]}`);
  if (colSeverity !== -1) detectedColumns.push(`Severity → ${headers[colSeverity]}`);
  if (colCategory !== -1) detectedColumns.push(`Category → ${headers[colCategory]}`);
  if (colEvidence !== -1) detectedColumns.push(`Evidence/Notes → ${headers[colEvidence]}`);
  if (colBugLink !== -1) detectedColumns.push(`Bug/Redmine → ${headers[colBugLink]}`);

  const warnings: string[] = [];
  if (headerIdx > 0) {
    warnings.push(`Auto-detected header row on row ${headerIdx + 1} (skipped ${headerIdx} banner row${headerIdx === 1 ? '' : 's'}).`);
  }
  if (colTitle === -1 && colSteps === -1) {
    throw new Error(
      'Could not find a Title/Description or Steps/Procedure column. Include headers like "Test ID", "Description", "Procedure", "Expected Result".'
    );
  }
  if (colExpected === -1) {
    warnings.push('No "Expected Result" column detected; imported rows will leave Expected Result blank for review.');
  }

  const dataRows = rawMatrix.slice(headerIdx + 1);
  let skippedEmptyRows = 0;
  const importedCases: SuiteTestCase[] = [];
  const parsedResults: ParsedSheetExecutionRow[] = [];
  const seenIds = new Set<string>();
  const duplicateIds = new Set<string>();
  const batchStamp = Date.now();

  let executedCount = 0;
  let passCount = 0;
  let failCount = 0;
  let blockedCount = 0;
  let skippedCount = 0;

  for (let i = 0; i < dataRows.length; i++) {
    const row = Array.isArray(dataRows[i]) ? dataRows[i] : [];
    const cell = (idx: number) => (idx >= 0 ? String(row[idx] ?? '').trim() : '');

    const rawTitle = cell(colTitle);
    const rawSteps = cell(colSteps);
    const rawExpected = cell(colExpected);
    const rawId = cell(colId);
    const rawActual = cell(colActual);
    const rawStatus = cell(colStatus);

    if (!rawTitle && !rawSteps && !rawExpected && !rawActual && !rawStatus) {
      skippedEmptyRows++;
      continue;
    }

    if (importedCases.length >= MAX_IMPORT_CASES) {
      warnings.push(
        `Reached the ${MAX_IMPORT_CASES}-case suite limit. Extra rows were skipped (import into a second suite to keep everything).`
      );
      break;
    }

    const idx = importedCases.length + 1;
    const finalTestId = (rawId || `TC-${String(idx).padStart(3, '0')}`).slice(0, 40);
    const upperId = finalTestId.toUpperCase();
    if (seenIds.has(upperId)) {
      duplicateIds.add(finalTestId);
    }
    seenIds.add(upperId);

    const caseId = `imp-${batchStamp}-${idx}`;
    importedCases.push({
      id: caseId,
      testId: finalTestId,
      title: (rawTitle || rawSteps.split('\n')[0] || `Imported Case ${idx}`).slice(0, 240),
      preconditions: cell(colPre).slice(0, 800),
      steps: rawSteps.slice(0, 2500),
      testData: cell(colData).slice(0, 800),
      expectedResult: rawExpected.slice(0, 1500),
      priority: parsePriority(cell(colPriority)),
      severity: parseSeverity(cell(colSeverity)),
      category: (cell(colCategory) || 'Positive (Happy Path)').slice(0, 80),
    });

    const parsedStatus = parseExecutionStatus(rawStatus);
    const rawEvidence = cell(colEvidence);
    const rawBug = cell(colBugLink);
    const evidenceUrl = extractHttpUrl(rawEvidence);
    const redmineUrl = extractHttpUrl(rawBug);
    const evidenceNote = [
      rawEvidence,
      rawBug && !redmineUrl ? `Ref: ${rawBug}` : '',
    ]
      .filter(Boolean)
      .join(' | ')
      .slice(0, 1000);

    if (parsedStatus === 'pass') passCount++;
    else if (parsedStatus === 'fail') failCount++;
    else if (parsedStatus === 'blocked') blockedCount++;
    else if (parsedStatus === 'skipped') skippedCount++;

    if (parsedStatus !== 'not_run' || rawActual) {
      executedCount++;
    }

    parsedResults.push({
      caseId,
      testId: finalTestId,
      status: parsedStatus,
      actualResult: rawActual.slice(0, 1500),
      evidenceNote,
      evidenceUrl,
      redmineUrl,
    });
  }

  if (importedCases.length === 0) {
    throw new Error('No non-empty test case rows found below the header row.');
  }

  if (duplicateIds.size > 0) {
    warnings.push(
      `Duplicate Test ID${duplicateIds.size === 1 ? '' : 's'} detected: ${Array.from(duplicateIds).slice(0, 5).join(', ')}${duplicateIds.size > 5 ? '...' : ''}.`
    );
  }

  return {
    fileName: sourceName,
    sheetName,
    headerRowNumber: headerIdx + 1,
    totalRowsFound: dataRows.length,
    importedCases,
    parsedResults,
    hasExecutionData: executedCount > 0,
    executedCount,
    passCount,
    failCount,
    blockedCount,
    skippedCount,
    duplicateTestIds: Array.from(duplicateIds),
    skippedEmptyRows,
    detectedColumns,
    warnings,
  };
}

export function buildRunResultsFromPreview(preview: ParsedImportPreview): TestRunCaseResult[] {
  const nowIso = new Date().toISOString();
  return preview.parsedResults.map((row) => ({
    caseId: row.caseId,
    testId: row.testId,
    status: row.status,
    actualResult: row.actualResult,
    evidenceNote: row.evidenceNote,
    evidenceUrl: row.evidenceUrl,
    defectId: '',
    executedAt: row.status !== 'not_run' || row.actualResult ? nowIso : '',
  }));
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

  return parseTestCaseMatrix(rawMatrix, file.name, sheetName);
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
