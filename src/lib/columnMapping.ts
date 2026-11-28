import type { ColumnMapping, ColumnRole } from '../types/qa';

export const COLUMN_ROLE_META: Array<{
  role: ColumnRole;
  label: string;
  shortLabel: string;
  defaultIndex: number;
  required?: boolean;
}> = [
  { role: 'testId', label: 'Test ID', shortLabel: 'ID', defaultIndex: 0, required: true },
  { role: 'description', label: 'Test Description', shortLabel: 'Description', defaultIndex: 1, required: true },
  { role: 'procedure', label: 'Test Procedure', shortLabel: 'Procedure', defaultIndex: 2, required: true },
  { role: 'testData', label: 'Test Data', shortLabel: 'Test Data', defaultIndex: 3, required: true },
  { role: 'expectedResult', label: 'Expected Result', shortLabel: 'Expected', defaultIndex: 4, required: true },
  { role: 'actualResult', label: 'Actual Result', shortLabel: 'Actual', defaultIndex: 5 },
  { role: 'status', label: 'Status', shortLabel: 'Status', defaultIndex: 6 },
  { role: 'newActual', label: 'New Actual', shortLabel: 'New Actual', defaultIndex: 7 },
  { role: 'newStatus', label: 'New Status', shortLabel: 'New Status', defaultIndex: 8 },
  { role: 'remark', label: 'Remark / Notes', shortLabel: 'Remark', defaultIndex: 9 },
];

const ROLE_PATTERNS: Record<ColumnRole, RegExp[]> = {
  testId: [/^test\s*id$/i, /^tc[\s_-]*id$/i, /^case[\s_-]*id$/i, /^suggested\s*id$/i, /\bid\b/i],
  description: [/^test\s*description$/i, /^description$/i, /^scenario$/i, /^test\s*case$/i, /^title$/i, /^summary$/i, /desc/i],
  procedure: [/^test\s*procedure$/i, /^procedure$/i, /^steps$/i, /^test\s*steps$/i, /^steps\s*to\s*reproduce$/i, /step/i],
  testData: [/^test\s*data$/i, /^sample\s*data$/i, /^input\s*data$/i, /\bdata\b/i, /\binput\b/i],
  expectedResult: [/^expected\s*result$/i, /^expected\s*outcome$/i, /^expected$/i, /expect/i],
  newActual: [/^new\s*actual/i, /^retest\s*actual/i],
  actualResult: [/^actual\s*result$/i, /^actual\s*outcome$/i, /^actual$/i],
  newStatus: [/^new\s*status/i, /^retest\s*status/i],
  status: [/^status$/i, /^result$/i, /^execution\s*status$/i, /^pass\/fail$/i],
  remark: [/^remark/i, /^comment/i, /^note/i, /mentor\s*tip/i, /why\s*this\s*matters/i],
};

export function columnIndexToLetter(index: number): string {
  let n = index;
  let result = '';
  while (n >= 0) {
    result = String.fromCharCode((n % 26) + 65) + result;
    n = Math.floor(n / 26) - 1;
  }
  return result;
}

export function autoDetectColumnMapping(headers: string[]): ColumnMapping {
  const mapping: ColumnMapping = {
    testId: null,
    description: null,
    procedure: null,
    testData: null,
    expectedResult: null,
    actualResult: null,
    status: null,
    newActual: null,
    newStatus: null,
    remark: null,
  };

  const usedIndices = new Set<number>();

  // Match more specific roles first (newActual before actualResult, newStatus before status)
  const detectionOrder: ColumnRole[] = [
    'testId',
    'testData',
    'expectedResult',
    'newActual',
    'actualResult',
    'newStatus',
    'status',
    'procedure',
    'description',
    'remark',
  ];

  for (const role of detectionOrder) {
    const patterns = ROLE_PATTERNS[role];
    let matchedIndex: number | null = null;

    for (const pattern of patterns) {
      const idx = headers.findIndex(
        (h, i) => !usedIndices.has(i) && pattern.test((h || '').trim())
      );
      if (idx !== -1) {
        matchedIndex = idx;
        break;
      }
    }

    if (matchedIndex !== null) {
      mapping[role] = matchedIndex;
      usedIndices.add(matchedIndex);
    }
  }

  // Fallback to default positions from the Apps Script if core columns weren't matched
  for (const meta of COLUMN_ROLE_META) {
    if (
      mapping[meta.role] === null &&
      meta.defaultIndex < Math.max(headers.length, 4) &&
      !usedIndices.has(meta.defaultIndex) &&
      meta.required
    ) {
      mapping[meta.role] = meta.defaultIndex;
      usedIndices.add(meta.defaultIndex);
    }
  }

  return mapping;
}

export function getCellByRole(
  row: string[],
  mapping: ColumnMapping,
  role: ColumnRole
): string {
  const idx = mapping[role];
  if (idx === null || idx < 0) return '';
  return row[idx] ?? '';
}

export function inferNextTestIdPattern(
  rows: string[][],
  testIdColIndex: number | null
): { prefix: string; nextNumber: number } {
  if (testIdColIndex === null || rows.length < 2) {
    return { prefix: 'TC_', nextNumber: 1 };
  }

  const prefixCounts = new Map<string, number[]>();
  for (let i = 1; i < rows.length; i++) {
    const raw = (rows[i]?.[testIdColIndex] || '').trim();
    const match = raw.match(/^([A-Za-z][A-Za-z0-9_-]*?[-_])(\d+)$/) || raw.match(/^([A-Za-z]+)(\d+)$/);
    if (match) {
      const prefix = match[1];
      const num = parseInt(match[2], 10);
      if (!Number.isNaN(num)) {
        const list = prefixCounts.get(prefix) || [];
        list.push(num);
        prefixCounts.set(prefix, list);
      }
    }
  }

  let bestPrefix = 'TC_';
  let bestNums: number[] = [];
  for (const [prefix, nums] of prefixCounts.entries()) {
    if (nums.length > bestNums.length) {
      bestPrefix = prefix;
      bestNums = nums;
    }
  }

  if (bestNums.length === 0) {
    return { prefix: 'TC_', nextNumber: Math.max(rows.length, 1) };
  }

  const maxNum = Math.max(...bestNums);
  return { prefix: bestPrefix, nextNumber: maxNum + 1 };
}
