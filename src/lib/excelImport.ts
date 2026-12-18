import * as XLSX from 'xlsx';
import type { SpreadsheetMeta } from '../types/qa';

export interface ParsedLocalExcelWorkbook {
  meta: SpreadsheetMeta;
  tabsData: Record<string, string[][]>;
}

export function isLocalExcelSpreadsheetId(spreadsheetId?: string | null): boolean {
  return Boolean(spreadsheetId && spreadsheetId.startsWith('local-excel:'));
}

export async function parseLocalExcelFile(file: File): Promise<ParsedLocalExcelWorkbook> {
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: 'array', cellDates: true });

  const sheetNames = workbook.SheetNames || [];
  if (sheetNames.length === 0) {
    throw new Error(`"${file.name}" does not contain any readable worksheet tabs.`);
  }

  const tabsData: Record<string, string[][]> = {};
  const sheets: SpreadsheetMeta['sheets'] = [];

  sheetNames.forEach((name, idx) => {
    const ws = workbook.Sheets[name];
    if (!ws) return;
    const rawRows = XLSX.utils.sheet_to_json<unknown[]>(ws, {
      header: 1,
      defval: '',
      blankrows: false,
    });

    const normalizedRows: string[][] = (rawRows || []).map((row) => {
      if (!Array.isArray(row)) return [];
      return row.map((cell) => {
        if (cell instanceof Date) {
          return cell.toISOString().slice(0, 10);
        }
        return String(cell ?? '');
      });
    });

    const maxCols = normalizedRows.reduce((acc, r) => Math.max(acc, r.length), 0);
    tabsData[name] = normalizedRows;
    sheets.push({
      sheetId: idx + 1,
      title: name,
      rowCount: normalizedRows.length,
      columnCount: Math.max(maxCols, 6),
    });
  });

  if (sheets.length === 0) {
    throw new Error(`"${file.name}" has no readable rows.`);
  }

  const meta: SpreadsheetMeta = {
    spreadsheetId: `local-excel:${Date.now()}:${file.name}`,
    title: file.name,
    spreadsheetUrl: '',
    sheets,
  };

  return { meta, tabsData };
}
