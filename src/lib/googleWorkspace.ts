import type {
  ColumnMapping,
  DriveSpreadsheet,
  SpreadsheetMeta,
  StagedStoryTestCase,
  StagedSuggestion,
  SuiteTestCase,
  TestRunRecord,
} from '../types/qa';
import { columnIndexToLetter } from './columnMapping';

export class WorkspaceAuthError extends Error {
  status: number;
  constructor(message: string, status = 401) {
    super(message);
    this.name = 'WorkspaceAuthError';
    this.status = status;
  }
}

function quoteSheetTitle(title: string): string {
  const escaped = title.replace(/'/g, "''");
  return `'${escaped}'`;
}

/**
 * Google Sheets tab names cannot contain : / \ ? * [ ] and must be <= 100 chars.
 */
export function sanitizeTabTitle(title: string, fallback = 'Test_Cases'): string {
  const cleaned = title
    .replace(/[:\\/?*[\]]+/g, '_')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 100)
    .trim();
  return cleaned || fallback;
}

/**
 * Find the 1-based index of the last row containing at least one non-empty cell.
 * Returns 0 if the tab has no non-empty cells.
 */
function getLastNonEmptyRow(rows: string[][]): number {
  for (let i = rows.length - 1; i >= 0; i--) {
    const row = rows[i];
    if (Array.isArray(row) && row.some((cell) => String(cell ?? '').trim().length > 0)) {
      return i + 1;
    }
  }
  return 0;
}

export function parseSpreadsheetId(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  const urlMatch = trimmed.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
  if (urlMatch?.[1]) {
    return urlMatch[1];
  }

  if (/^[a-zA-Z0-9-_]{20,}$/.test(trimmed)) {
    return trimmed;
  }

  return null;
}

async function googleFetch<T>(
  url: string,
  accessToken: string,
  init?: RequestInit
): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
      ...(init?.headers || {}),
    },
  });

  if (res.status === 401) {
    throw new WorkspaceAuthError(
      'Your Google session expired. Sign in again to continue syncing with Google Sheets.',
      401
    );
  }

  if (!res.ok) {
    let errorMessage = `Google API request failed (${res.status})`;
    try {
      const errBody = await res.json();
      if (errBody?.error?.message) {
        errorMessage = errBody.error.message;
      }
    } catch {
      // ignore JSON parse failure
    }
    const lower = errorMessage.toLowerCase();
    if (
      res.status === 403 &&
      (lower.includes('insufficient') || lower.includes('scope') || lower.includes('authentication'))
    ) {
      throw new WorkspaceAuthError(
        'Missing Google Sheets permission. Reconnect Google and grant spreadsheet edit access.',
        403
      );
    }
    if (res.status === 403 && lower.includes('permission')) {
      throw new Error(
        'You do not have edit permission on this Google Sheet. Switch destination to "New Google Sheet" to save your test cases, or request Editor access from the sheet owner.'
      );
    }
    throw new Error(errorMessage);
  }

  return res.json() as Promise<T>;
}

/**
 * Expand a tab's row/column grid dimensions before writing so Google Sheets never
 * rejects a save with HTTP 400 "Range exceeds grid limits".
 */
async function ensureGridCapacity(
  accessToken: string,
  spreadsheetId: string,
  sheetId: number,
  currentRows: number,
  currentCols: number,
  neededRows: number,
  neededCols: number
): Promise<void> {
  const requests: Array<Record<string, unknown>> = [];

  if (neededRows > currentRows) {
    requests.push({
      appendDimension: {
        sheetId,
        dimension: 'ROWS',
        length: neededRows - currentRows + 20,
      },
    });
  }

  if (neededCols > currentCols) {
    requests.push({
      appendDimension: {
        sheetId,
        dimension: 'COLUMNS',
        length: neededCols - currentCols + 2,
      },
    });
  }

  if (requests.length === 0) return;

  await googleFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}:batchUpdate`,
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({ requests }),
    }
  );
}

/**
 * Apply cosmetic formatting (green fill, text wrap, auto-resize) safely after values
 * have already been saved. Never masks a successful data write as a failure.
 */
async function tryApplySheetFormatting(
  accessToken: string,
  spreadsheetId: string,
  requests: Array<Record<string, unknown>>
): Promise<boolean> {
  if (requests.length === 0) return true;
  try {
    await googleFetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}:batchUpdate`,
      accessToken,
      {
        method: 'POST',
        body: JSON.stringify({ requests }),
      }
    );
    return true;
  } catch (err) {
    if (err instanceof WorkspaceAuthError) {
      throw err;
    }
    console.warn('[Google Sheets] Saved values successfully, but skipped formatting:', err);
    return false;
  }
}

/**
 * List recent Google Sheets from Google Drive (requires drive.metadata.readonly)
 */
export async function listRecentSpreadsheets(
  accessToken: string,
  searchTerm = ''
): Promise<DriveSpreadsheet[]> {
  const clauses = [
    "mimeType='application/vnd.google-apps.spreadsheet'",
    'trashed=false',
  ];
  const cleanedSearch = searchTerm
    .trim()
    .replace(/\\/g, '\\\\')
    .replace(/'/g, "\\'");
  if (cleanedSearch) {
    clauses.push(`name contains '${cleanedSearch}'`);
  }

  const params = new URLSearchParams({
    q: clauses.join(' and '),
    orderBy: 'modifiedTime desc',
    pageSize: '25',
    fields: 'files(id,name,modifiedTime,webViewLink)',
    supportsAllDrives: 'true',
    includeItemsFromAllDrives: 'true',
  });

  const data = await googleFetch<{ files?: DriveSpreadsheet[] }>(
    `https://www.googleapis.com/drive/v3/files?${params.toString()}`,
    accessToken
  );

  return data.files || [];
}

/**
 * Fetch spreadsheet metadata and tab list (never assumes "Sheet1")
 */
export async function fetchSpreadsheetMeta(
  accessToken: string,
  spreadsheetId: string
): Promise<SpreadsheetMeta> {
  const fields =
    'spreadsheetId,spreadsheetUrl,properties.title,sheets(properties(sheetId,title,gridProperties(rowCount,columnCount)))';
  const data = await googleFetch<{
    spreadsheetId: string;
    spreadsheetUrl: string;
    properties?: { title?: string };
    sheets?: Array<{
      properties: {
        sheetId: number;
        title: string;
        gridProperties?: { rowCount?: number; columnCount?: number };
      };
    }>;
  }>(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}?fields=${encodeURIComponent(fields)}`,
    accessToken
  );

  return {
    spreadsheetId: data.spreadsheetId,
    title: data.properties?.title || 'Untitled Spreadsheet',
    spreadsheetUrl:
      data.spreadsheetUrl ||
      `https://docs.google.com/spreadsheets/d/${data.spreadsheetId}/edit`,
    sheets: (data.sheets || []).map((s) => ({
      sheetId: s.properties.sheetId,
      title: s.properties.title,
      rowCount: s.properties.gridProperties?.rowCount ?? 0,
      columnCount: s.properties.gridProperties?.columnCount ?? 0,
    })),
  };
}

/**
 * Read all populated values from a specific tab (no arbitrary 500-row / Z-col cap)
 */
export async function fetchSheetValues(
  accessToken: string,
  spreadsheetId: string,
  sheetTitle: string
): Promise<string[][]> {
  const range = quoteSheetTitle(sheetTitle);
  const data = await googleFetch<{ values?: string[][] }>(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values/${encodeURIComponent(range)}?majorDimension=ROWS`,
    accessToken
  );

  return (data.values || []).map((row) => row.map((cell) => String(cell ?? '')));
}

/**
 * RGB helpers matching the Apps Script colors:
 * Header amber: #FFF2CC -> (255, 242, 204)
 * AI green fill: #C6EFCE -> (198, 239, 206)
 */
const HEADER_AMBER_BG = { red: 255 / 255, green: 242 / 255, blue: 204 / 255 };
const AI_GREEN_BG = { red: 198 / 255, green: 239 / 255, blue: 206 / 255 };

async function ensureTabExists(
  accessToken: string,
  spreadsheetId: string,
  rawTabTitle: string,
  headers: string[],
  minRowsNeeded = 100
): Promise<{
  sheetId: number;
  tabTitle: string;
  spreadsheetUrl: string;
  created: boolean;
  nextRowIndex: number;
  rowCount: number;
  columnCount: number;
}> {
  const tabTitle = sanitizeTabTitle(rawTabTitle, 'Test_Cases');
  const meta = await fetchSpreadsheetMeta(accessToken, spreadsheetId);
  const existing = meta.sheets.find((s) => s.title === tabTitle);

  if (!existing) {
    const initialRows = Math.max(1000, minRowsNeeded + 50);
    const initialCols = Math.max(26, headers.length);
    const addRes = await googleFetch<{
      replies?: Array<{
        addSheet?: {
          properties?: {
            sheetId: number;
            title?: string;
            gridProperties?: { rowCount?: number; columnCount?: number };
          };
        };
      }>;
    }>(
      `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}:batchUpdate`,
      accessToken,
      {
        method: 'POST',
        body: JSON.stringify({
          requests: [
            {
              addSheet: {
                properties: {
                  title: tabTitle,
                  gridProperties: {
                    frozenRowCount: 1,
                    rowCount: initialRows,
                    columnCount: initialCols,
                  },
                },
              },
            },
          ],
        }),
      }
    );

    const addedProps = addRes.replies?.[0]?.addSheet?.properties;
    const newSheetId = addedProps?.sheetId;
    if (typeof newSheetId !== 'number') {
      throw new Error(`Failed to create tab "${tabTitle}".`);
    }
    const resolvedTitle = addedProps?.title || tabTitle;

    const endCol = columnIndexToLetter(headers.length - 1);
    await googleFetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values/${encodeURIComponent(`${quoteSheetTitle(resolvedTitle)}!A1:${endCol}1`)}?valueInputOption=RAW`,
      accessToken,
      {
        method: 'PUT',
        body: JSON.stringify({ values: [headers] }),
      }
    );

    await tryApplySheetFormatting(accessToken, spreadsheetId, [
      {
        repeatCell: {
          range: {
            sheetId: newSheetId,
            startRowIndex: 0,
            endRowIndex: 1,
            startColumnIndex: 0,
            endColumnIndex: headers.length,
          },
          cell: {
            userEnteredFormat: {
              backgroundColor: HEADER_AMBER_BG,
              textFormat: { bold: true },
              verticalAlignment: 'MIDDLE',
            },
          },
          fields: 'userEnteredFormat(backgroundColor,textFormat.bold,verticalAlignment)',
        },
      },
    ]);

    return {
      sheetId: newSheetId,
      tabTitle: resolvedTitle,
      spreadsheetUrl: meta.spreadsheetUrl,
      created: true,
      nextRowIndex: 2,
      rowCount: addedProps?.gridProperties?.rowCount ?? initialRows,
      columnCount: addedProps?.gridProperties?.columnCount ?? initialCols,
    };
  }

  const existingValues = await fetchSheetValues(accessToken, spreadsheetId, existing.title);
  const lastNonEmptyRow = getLastNonEmptyRow(existingValues);
  const nextRowIndex = Math.max(lastNonEmptyRow + 1, 2);

  let rowCount = existing.rowCount;
  let columnCount = existing.columnCount;

  // If the tab exists but is completely empty, write header row
  if (lastNonEmptyRow === 0) {
    if (rowCount < 2 || columnCount < headers.length) {
      await ensureGridCapacity(
        accessToken,
        spreadsheetId,
        existing.sheetId,
        rowCount,
        columnCount,
        Math.max(2, minRowsNeeded),
        headers.length
      );
      rowCount = Math.max(rowCount, minRowsNeeded + 20);
      columnCount = Math.max(columnCount, headers.length + 2);
    }

    const endCol = columnIndexToLetter(headers.length - 1);
    await googleFetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values/${encodeURIComponent(`${quoteSheetTitle(existing.title)}!A1:${endCol}1`)}?valueInputOption=RAW`,
      accessToken,
      {
        method: 'PUT',
        body: JSON.stringify({ values: [headers] }),
      }
    );

    await tryApplySheetFormatting(accessToken, spreadsheetId, [
      {
        repeatCell: {
          range: {
            sheetId: existing.sheetId,
            startRowIndex: 0,
            endRowIndex: 1,
            startColumnIndex: 0,
            endColumnIndex: headers.length,
          },
          cell: {
            userEnteredFormat: {
              backgroundColor: HEADER_AMBER_BG,
              textFormat: { bold: true },
              verticalAlignment: 'MIDDLE',
            },
          },
          fields: 'userEnteredFormat(backgroundColor,textFormat.bold,verticalAlignment)',
        },
      },
    ]);
  }

  return {
    sheetId: existing.sheetId,
    tabTitle: existing.title,
    spreadsheetUrl: meta.spreadsheetUrl,
    created: false,
    nextRowIndex,
    rowCount,
    columnCount,
  };
}

/**
 * Write staged Missing Scenarios to AI_Suggestions tab with #C6EFCE green highlight, wrap, middle align, and auto-resize
 */
export async function writeSuggestionsToSheet(
  accessToken: string,
  spreadsheetId: string,
  suggestions: StagedSuggestion[]
): Promise<{
  tabTitle: string;
  startRow: number;
  rowsWritten: number;
  createdTab: boolean;
  formattingApplied: boolean;
  spreadsheetUrl: string;
}> {
  if (suggestions.length === 0) {
    throw new Error('Select at least one missing scenario before saving.');
  }

  const tabTitle = 'AI_Suggestions';
  const headers = [
    'SUGGESTED ID',
    'SECTION',
    'TEST DESCRIPTION',
    'TEST PROCEDURE',
    'TEST DATA',
    'EXPECTED RESULT',
    'WHY THIS MATTERS (QA MENTOR TIP)',
  ];

  const {
    sheetId,
    tabTitle: resolvedTitle,
    spreadsheetUrl,
    created,
    nextRowIndex,
    rowCount,
    columnCount,
  } = await ensureTabExists(
    accessToken,
    spreadsheetId,
    tabTitle,
    headers,
    suggestions.length + 2
  );

  const valuesToWrite = suggestions.map((item, idx) => {
    const rowNum = nextRowIndex + idx;
    return [
      `AI_SUGG_${rowNum - 1}`,
      item.section || '',
      item.description || '',
      item.procedure || '',
      item.test_data || '',
      item.expected_result || '',
      item.qa_mentor_tip || '',
    ];
  });

  const endRow = nextRowIndex + valuesToWrite.length - 1;
  await ensureGridCapacity(
    accessToken,
    spreadsheetId,
    sheetId,
    rowCount,
    columnCount,
    endRow,
    headers.length
  );

  const range = `${quoteSheetTitle(resolvedTitle)}!A${nextRowIndex}:G${endRow}`;

  await googleFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values/${encodeURIComponent(range)}?valueInputOption=RAW`,
    accessToken,
    {
      method: 'PUT',
      body: JSON.stringify({ values: valuesToWrite }),
    }
  );

  // Highlight green #C6EFCE, wrap text, vertical middle align, and auto-resize columns 1-7
  const formattingApplied = await tryApplySheetFormatting(accessToken, spreadsheetId, [
    {
      repeatCell: {
        range: {
          sheetId,
          startRowIndex: nextRowIndex - 1,
          endRowIndex: endRow,
          startColumnIndex: 0,
          endColumnIndex: headers.length,
        },
        cell: {
          userEnteredFormat: {
            backgroundColor: AI_GREEN_BG,
            wrapStrategy: 'WRAP',
            verticalAlignment: 'MIDDLE',
          },
        },
        fields: 'userEnteredFormat(backgroundColor,wrapStrategy,verticalAlignment)',
      },
    },
    {
      autoResizeDimensions: {
        dimensions: {
          sheetId,
          dimension: 'COLUMNS',
          startIndex: 0,
          endIndex: headers.length,
        },
      },
    },
  ]);

  return {
    tabTitle: resolvedTitle,
    startRow: nextRowIndex,
    rowsWritten: valuesToWrite.length,
    createdTab: created,
    formattingApplied,
    spreadsheetUrl,
  };
}

/**
 * Write generated Test Data to a single cell and highlight it green (#C6EFCE) with text wrapping
 */
export async function writeTestDataCell(
  accessToken: string,
  spreadsheetId: string,
  sheetId: number,
  sheetTitle: string,
  rowIndex: number, // 1-based
  colIndex: number, // 0-based
  testDataValue: string
): Promise<{ a1Notation: string; formattingApplied: boolean }> {
  const meta = await fetchSpreadsheetMeta(accessToken, spreadsheetId);
  const tabMeta =
    meta.sheets.find((s) => s.sheetId === sheetId) ||
    meta.sheets.find((s) => s.title === sheetTitle);
  const resolvedSheetId = tabMeta?.sheetId ?? sheetId;
  const resolvedTitle = tabMeta?.title ?? sheetTitle;

  if (tabMeta) {
    await ensureGridCapacity(
      accessToken,
      spreadsheetId,
      resolvedSheetId,
      tabMeta.rowCount,
      tabMeta.columnCount,
      rowIndex,
      colIndex + 1
    );
  }

  const colLetter = columnIndexToLetter(colIndex);
  const a1Notation = `${colLetter}${rowIndex}`;
  const fullRange = `${quoteSheetTitle(resolvedTitle)}!${a1Notation}`;

  await googleFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values/${encodeURIComponent(fullRange)}?valueInputOption=RAW`,
    accessToken,
    {
      method: 'PUT',
      body: JSON.stringify({ values: [[testDataValue]] }),
    }
  );

  const formattingApplied = await tryApplySheetFormatting(accessToken, spreadsheetId, [
    {
      repeatCell: {
        range: {
          sheetId: resolvedSheetId,
          startRowIndex: rowIndex - 1,
          endRowIndex: rowIndex,
          startColumnIndex: colIndex,
          endColumnIndex: colIndex + 1,
        },
        cell: {
          userEnteredFormat: {
            backgroundColor: AI_GREEN_BG,
            wrapStrategy: 'WRAP',
          },
        },
        fields: 'userEnteredFormat(backgroundColor,wrapStrategy)',
      },
    },
  ]);

  return { a1Notation, formattingApplied };
}

/**
 * Write or correct Actual Result (and optionally Status) for a specific row in Google Sheets
 */
export async function writeActualResultCell(
  accessToken: string,
  spreadsheetId: string,
  sheetId: number,
  sheetTitle: string,
  rowIndex: number,
  actualColIndex: number,
  actualResultValue: string,
  statusUpdate?: { colIndex: number; value: string } | null
): Promise<{ actualA1: string; statusA1: string | null; formattingApplied: boolean }> {
  const meta = await fetchSpreadsheetMeta(accessToken, spreadsheetId);
  const tabMeta =
    meta.sheets.find((s) => s.sheetId === sheetId) ||
    meta.sheets.find((s) => s.title === sheetTitle);
  const resolvedSheetId = tabMeta?.sheetId ?? sheetId;
  const resolvedTitle = tabMeta?.title ?? sheetTitle;

  const neededCols = Math.max(
    actualColIndex + 1,
    statusUpdate && statusUpdate.colIndex >= 0 ? statusUpdate.colIndex + 1 : 0
  );

  if (tabMeta) {
    await ensureGridCapacity(
      accessToken,
      spreadsheetId,
      resolvedSheetId,
      tabMeta.rowCount,
      tabMeta.columnCount,
      rowIndex,
      neededCols
    );
  }

  const actualA1 = `${columnIndexToLetter(actualColIndex)}${rowIndex}`;
  const fullActualRange = `${quoteSheetTitle(resolvedTitle)}!${actualA1}`;

  await googleFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values/${encodeURIComponent(fullActualRange)}?valueInputOption=RAW`,
    accessToken,
    {
      method: 'PUT',
      body: JSON.stringify({ values: [[actualResultValue]] }),
    }
  );

  const formatRequests: Array<Record<string, unknown>> = [
    {
      repeatCell: {
        range: {
          sheetId: resolvedSheetId,
          startRowIndex: rowIndex - 1,
          endRowIndex: rowIndex,
          startColumnIndex: actualColIndex,
          endColumnIndex: actualColIndex + 1,
        },
        cell: {
          userEnteredFormat: {
            backgroundColor: AI_GREEN_BG,
            wrapStrategy: 'WRAP',
          },
        },
        fields: 'userEnteredFormat(backgroundColor,wrapStrategy)',
      },
    },
  ];

  let statusA1: string | null = null;
  if (statusUpdate && statusUpdate.colIndex >= 0) {
    statusA1 = `${columnIndexToLetter(statusUpdate.colIndex)}${rowIndex}`;
    const fullStatusRange = `${quoteSheetTitle(resolvedTitle)}!${statusA1}`;
    await googleFetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values/${encodeURIComponent(fullStatusRange)}?valueInputOption=RAW`,
      accessToken,
      {
        method: 'PUT',
        body: JSON.stringify({ values: [[statusUpdate.value]] }),
      }
    );
    formatRequests.push({
      repeatCell: {
        range: {
          sheetId: resolvedSheetId,
          startRowIndex: rowIndex - 1,
          endRowIndex: rowIndex,
          startColumnIndex: statusUpdate.colIndex,
          endColumnIndex: statusUpdate.colIndex + 1,
        },
        cell: {
          userEnteredFormat: {
            backgroundColor: AI_GREEN_BG,
          },
        },
        fields: 'userEnteredFormat(backgroundColor)',
      },
    });
  }

  const formattingApplied = await tryApplySheetFormatting(
    accessToken,
    spreadsheetId,
    formatRequests
  );

  return { actualA1, statusA1, formattingApplied };
}

/**
 * Write User Story, Dev Handoff, or Media QA generated test cases either to the Active Tab
 * (using live row count, auto-grid expansion, and column mapping) or to a dedicated new/existing tab.
 */
export async function writeUserStoryTestCasesToSheet(
  accessToken: string,
  spreadsheetId: string,
  testCases: StagedStoryTestCase[],
  options:
    | {
        mode: 'active';
        sheetId: number;
        sheetTitle: string;
        existingRowCount: number;
        totalColumns: number;
        mapping: ColumnMapping;
      }
    | {
        mode: 'new_tab';
        tabTitle: string;
      }
): Promise<{
  tabTitle: string;
  startRow: number;
  rowsWritten: number;
  createdTab: boolean;
  formattingApplied: boolean;
  spreadsheetUrl: string;
}> {
  if (testCases.length === 0) {
    throw new Error('Select at least one test case before saving to Google Sheets.');
  }

  if (options.mode === 'new_tab') {
    const cleanTabTitle = sanitizeTabTitle(options.tabTitle, 'User_Story_Test_Cases');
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

    const {
      sheetId,
      tabTitle: resolvedTitle,
      spreadsheetUrl,
      created,
      nextRowIndex,
      rowCount,
      columnCount,
    } = await ensureTabExists(
      accessToken,
      spreadsheetId,
      cleanTabTitle,
      headers,
      testCases.length + 2
    );

    const rows = testCases.map((tc) => [
      tc.test_id || '',
      tc.section || '',
      tc.description || '',
      tc.procedure || '',
      tc.test_data || '',
      tc.expected_result || '',
      tc.actual_result || '',
      tc.category || '',
      tc.priority || '',
      tc.qa_mentor_tip || '',
    ]);

    const endRow = nextRowIndex + rows.length - 1;
    await ensureGridCapacity(
      accessToken,
      spreadsheetId,
      sheetId,
      rowCount,
      columnCount,
      endRow,
      headers.length
    );

    const range = `${quoteSheetTitle(resolvedTitle)}!A${nextRowIndex}:J${endRow}`;

    await googleFetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values/${encodeURIComponent(range)}?valueInputOption=RAW`,
      accessToken,
      {
        method: 'PUT',
        body: JSON.stringify({ values: rows }),
      }
    );

    const formattingApplied = await tryApplySheetFormatting(accessToken, spreadsheetId, [
      {
        repeatCell: {
          range: {
            sheetId,
            startRowIndex: nextRowIndex - 1,
            endRowIndex: endRow,
            startColumnIndex: 0,
            endColumnIndex: headers.length,
          },
          cell: {
            userEnteredFormat: {
              backgroundColor: AI_GREEN_BG,
              wrapStrategy: 'WRAP',
              verticalAlignment: 'MIDDLE',
            },
          },
          fields: 'userEnteredFormat(backgroundColor,wrapStrategy,verticalAlignment)',
        },
      },
      {
        autoResizeDimensions: {
          dimensions: {
            sheetId,
            dimension: 'COLUMNS',
            startIndex: 0,
            endIndex: headers.length,
          },
        },
      },
    ]);

    return {
      tabTitle: resolvedTitle,
      startRow: nextRowIndex,
      rowsWritten: rows.length,
      createdTab: created,
      formattingApplied,
      spreadsheetUrl,
    };
  }

  // Append directly to the Active Tab using LIVE spreadsheet metadata & values so we never
  // overwrite existing rows or hit grid dimension limits.
  const { sheetId, sheetTitle, totalColumns, mapping } = options;
  const meta = await fetchSpreadsheetMeta(accessToken, spreadsheetId);
  const liveTab =
    meta.sheets.find((s) => s.sheetId === sheetId) ||
    meta.sheets.find((s) => s.title === sheetTitle);

  if (!liveTab) {
    throw new Error(
      `Tab "${sheetTitle}" no longer exists in this spreadsheet. Refresh the sheet or choose "Custom Tab" / "New Google Sheet".`
    );
  }

  const liveValues = await fetchSheetValues(accessToken, spreadsheetId, liveTab.title);
  const liveLastRow = getLastNonEmptyRow(liveValues);

  // Guard against an all-null mapping so we never write blank rows
  const hasAnyMappedCol = [
    mapping.testId,
    mapping.description,
    mapping.procedure,
    mapping.testData,
    mapping.expectedResult,
    mapping.actualResult,
    mapping.status,
    mapping.remark,
  ].some((v) => v !== null);

  const effectiveMapping: ColumnMapping = hasAnyMappedCol
    ? mapping
    : {
        testId: 0,
        description: 1,
        procedure: 2,
        testData: 3,
        expectedResult: 4,
        actualResult: 5,
        status: 6,
        newActual: null,
        newStatus: null,
        remark: 7,
      };

  const maxMappedIdx = Math.max(
    (liveValues[0] || []).length - 1,
    totalColumns - 1,
    ...[
      effectiveMapping.testId,
      effectiveMapping.description,
      effectiveMapping.procedure,
      effectiveMapping.testData,
      effectiveMapping.expectedResult,
      effectiveMapping.actualResult,
      effectiveMapping.status,
      effectiveMapping.remark,
    ].filter((v): v is number => v !== null),
    5
  );
  const colCount = maxMappedIdx + 1;
  const startRow = Math.max(liveLastRow + 1, 2);

  const mappedRows = testCases.map((tc) => {
    const row = Array<string>(colCount).fill('');
    if (effectiveMapping.testId !== null) row[effectiveMapping.testId] = tc.test_id || '';
    if (effectiveMapping.description !== null) {
      row[effectiveMapping.description] = tc.section
        ? `[${tc.section}] ${tc.description || ''}`
        : tc.description || '';
    }
    if (effectiveMapping.procedure !== null) row[effectiveMapping.procedure] = tc.procedure || '';
    if (effectiveMapping.testData !== null) row[effectiveMapping.testData] = tc.test_data || '';
    if (effectiveMapping.expectedResult !== null) {
      row[effectiveMapping.expectedResult] = tc.expected_result || '';
    }
    if (effectiveMapping.actualResult !== null) {
      row[effectiveMapping.actualResult] = tc.actual_result || '';
    }
    if (effectiveMapping.status !== null) row[effectiveMapping.status] = 'Untested';
    if (effectiveMapping.remark !== null) {
      row[effectiveMapping.remark] = `${tc.category || 'Functional'} · ${tc.priority || 'Medium'} Priority${tc.qa_mentor_tip ? ` — ${tc.qa_mentor_tip}` : ''}`;
    }
    return row;
  });

  const endRow = startRow + mappedRows.length - 1;
  const endColLetter = columnIndexToLetter(colCount - 1);

  await ensureGridCapacity(
    accessToken,
    spreadsheetId,
    liveTab.sheetId,
    liveTab.rowCount,
    liveTab.columnCount,
    endRow,
    colCount
  );

  // If the active tab is completely empty, populate Row 1 headers first so saved test cases have labels
  const formatRequests: Array<Record<string, unknown>> = [];
  if (liveLastRow === 0) {
    const headerRow = Array<string>(colCount).fill('');
    if (effectiveMapping.testId !== null) headerRow[effectiveMapping.testId] = 'TEST ID';
    if (effectiveMapping.description !== null) headerRow[effectiveMapping.description] = 'TEST DESCRIPTION';
    if (effectiveMapping.procedure !== null) headerRow[effectiveMapping.procedure] = 'TEST PROCEDURE';
    if (effectiveMapping.testData !== null) headerRow[effectiveMapping.testData] = 'TEST DATA';
    if (effectiveMapping.expectedResult !== null) headerRow[effectiveMapping.expectedResult] = 'EXPECTED RESULT';
    if (effectiveMapping.actualResult !== null) headerRow[effectiveMapping.actualResult] = 'ACTUAL RESULT';
    if (effectiveMapping.status !== null) headerRow[effectiveMapping.status] = 'STATUS';
    if (effectiveMapping.remark !== null) headerRow[effectiveMapping.remark] = 'REMARKS / QA NOTE';

    await googleFetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values/${encodeURIComponent(`${quoteSheetTitle(liveTab.title)}!A1:${endColLetter}1`)}?valueInputOption=RAW`,
      accessToken,
      {
        method: 'PUT',
        body: JSON.stringify({ values: [headerRow] }),
      }
    );

    formatRequests.push({
      repeatCell: {
        range: {
          sheetId: liveTab.sheetId,
          startRowIndex: 0,
          endRowIndex: 1,
          startColumnIndex: 0,
          endColumnIndex: colCount,
        },
        cell: {
          userEnteredFormat: {
            backgroundColor: HEADER_AMBER_BG,
            textFormat: { bold: true },
            verticalAlignment: 'MIDDLE',
          },
        },
        fields: 'userEnteredFormat(backgroundColor,textFormat.bold,verticalAlignment)',
      },
    });
  }

  const range = `${quoteSheetTitle(liveTab.title)}!A${startRow}:${endColLetter}${endRow}`;

  await googleFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values/${encodeURIComponent(range)}?valueInputOption=RAW`,
    accessToken,
    {
      method: 'PUT',
      body: JSON.stringify({ values: mappedRows }),
    }
  );

  formatRequests.push({
    repeatCell: {
      range: {
        sheetId: liveTab.sheetId,
        startRowIndex: startRow - 1,
        endRowIndex: endRow,
        startColumnIndex: 0,
        endColumnIndex: colCount,
      },
      cell: {
        userEnteredFormat: {
          backgroundColor: AI_GREEN_BG,
          wrapStrategy: 'WRAP',
          verticalAlignment: 'MIDDLE',
        },
      },
      fields: 'userEnteredFormat(backgroundColor,wrapStrategy,verticalAlignment)',
    },
  });

  const formattingApplied = await tryApplySheetFormatting(
    accessToken,
    spreadsheetId,
    formatRequests
  );

  return {
    tabTitle: liveTab.title,
    startRow,
    rowsWritten: mappedRows.length,
    createdTab: false,
    formattingApplied,
    spreadsheetUrl: meta.spreadsheetUrl,
  };
}

/**
 * Create a brand-new Google Sheet in the user's Google Drive and write staged test cases
 * with frozen amber header (#FFF2CC), green AI rows (#C6EFCE), text wrap, and auto-resized columns.
 */
export async function createSpreadsheetWithTestCases(
  accessToken: string,
  spreadsheetTitle: string,
  tabTitle: string,
  testCases: StagedStoryTestCase[]
): Promise<{
  spreadsheetId: string;
  spreadsheetUrl: string;
  spreadsheetTitle: string;
  tabTitle: string;
  startRow: number;
  rowsWritten: number;
  formattingApplied: boolean;
}> {
  if (testCases.length === 0) {
    throw new Error('Select at least one test case before creating a Google Sheet.');
  }

  const cleanSpreadsheetTitle = spreadsheetTitle.trim() || 'QA AI Mentor Test Cases';
  const cleanTabTitle = sanitizeTabTitle(tabTitle, 'Test_Cases');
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

  const created = await googleFetch<{
    spreadsheetId: string;
    spreadsheetUrl?: string;
    properties?: { title?: string };
    sheets?: Array<{ properties?: { sheetId?: number; title?: string } }>;
  }>('https://sheets.googleapis.com/v4/spreadsheets', accessToken, {
    method: 'POST',
    body: JSON.stringify({
      properties: {
        title: cleanSpreadsheetTitle,
      },
      sheets: [
        {
          properties: {
            title: cleanTabTitle,
            gridProperties: {
              frozenRowCount: 1,
              rowCount: Math.max(1000, testCases.length + 50),
              columnCount: Math.max(26, headers.length),
            },
          },
        },
      ],
    }),
  });

  const spreadsheetId = created.spreadsheetId;
  const sheetId = created.sheets?.[0]?.properties?.sheetId ?? 0;
  const resolvedTabTitle = created.sheets?.[0]?.properties?.title || cleanTabTitle;
  const spreadsheetUrl =
    created.spreadsheetUrl ||
    `https://docs.google.com/spreadsheets/d/${spreadsheetId}/edit`;

  const dataRows = testCases.map((tc) => [
    tc.test_id || '',
    tc.section || '',
    tc.description || '',
    tc.procedure || '',
    tc.test_data || '',
    tc.expected_result || '',
    tc.actual_result || '',
    tc.category || '',
    tc.priority || '',
    tc.qa_mentor_tip || '',
  ]);

  const allValues = [headers, ...dataRows];
  const endRow = allValues.length;
  const range = `${quoteSheetTitle(resolvedTabTitle)}!A1:J${endRow}`;

  await googleFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values/${encodeURIComponent(range)}?valueInputOption=RAW`,
    accessToken,
    {
      method: 'PUT',
      body: JSON.stringify({ values: allValues }),
    }
  );

  const formatRequests: Array<Record<string, unknown>> = [
    {
      repeatCell: {
        range: {
          sheetId,
          startRowIndex: 0,
          endRowIndex: 1,
          startColumnIndex: 0,
          endColumnIndex: headers.length,
        },
        cell: {
          userEnteredFormat: {
            backgroundColor: HEADER_AMBER_BG,
            textFormat: { bold: true },
            verticalAlignment: 'MIDDLE',
          },
        },
        fields: 'userEnteredFormat(backgroundColor,textFormat.bold,verticalAlignment)',
      },
    },
  ];

  if (dataRows.length > 0) {
    formatRequests.push({
      repeatCell: {
        range: {
          sheetId,
          startRowIndex: 1,
          endRowIndex: endRow,
          startColumnIndex: 0,
          endColumnIndex: headers.length,
        },
        cell: {
          userEnteredFormat: {
            backgroundColor: AI_GREEN_BG,
            wrapStrategy: 'WRAP',
            verticalAlignment: 'MIDDLE',
          },
        },
        fields: 'userEnteredFormat(backgroundColor,wrapStrategy,verticalAlignment)',
      },
    });
  }

  formatRequests.push({
    autoResizeDimensions: {
      dimensions: {
        sheetId,
        dimension: 'COLUMNS',
        startIndex: 0,
        endIndex: headers.length,
      },
    },
  });

  const formattingApplied = await tryApplySheetFormatting(
    accessToken,
    spreadsheetId,
    formatRequests
  );

  return {
    spreadsheetId,
    spreadsheetUrl,
    spreadsheetTitle: created.properties?.title || cleanSpreadsheetTitle,
    tabTitle: resolvedTabTitle,
    startRow: 2,
    rowsWritten: dataRows.length,
    formattingApplied,
  };
}

/**
 * Push a built-in Test Suite (atomic test cases) to a new tab in an existing Google Sheet,
 * or create a brand-new Google Sheet if targetSpreadsheetId is omitted.
 */
export async function exportSuiteOrRunToGoogleSheet(
  accessToken: string,
  options: {
    targetSpreadsheetId?: string;
    spreadsheetTitle: string;
    tabTitle: string;
    cases: SuiteTestCase[];
    run?: TestRunRecord | null;
  }
): Promise<{
  spreadsheetId: string;
  spreadsheetUrl: string;
  tabTitle: string;
  rowsWritten: number;
}> {
  const { targetSpreadsheetId, spreadsheetTitle, tabTitle, cases, run } = options;
  if (cases.length === 0 && !run) {
    throw new Error('Add at least one test case before exporting to Google Sheets.');
  }

  const headers = run
    ? [
        'TEST ID',
        'TITLE',
        'CATEGORY',
        'PRIORITY',
        'SEVERITY',
        'STATUS',
        'ACTUAL RESULT',
        'EXPECTED RESULT',
        'EVIDENCE NOTE',
        'EVIDENCE URL',
        'DEFECT ID',
        'EXECUTED AT',
      ]
    : [
        'TEST ID',
        'TITLE',
        'CATEGORY',
        'PRIORITY',
        'SEVERITY',
        'PRECONDITIONS',
        'TEST STEPS',
        'TEST DATA',
        'EXPECTED RESULT',
      ];

  const rows: string[][] = run
    ? run.results.map((r) => {
        const tc = cases.find((c) => c.id === r.caseId);
        return [
          r.testId || '',
          tc?.title || '',
          tc?.category || '',
          tc?.priority || '',
          tc?.severity || '',
          r.status.toUpperCase(),
          r.actualResult || '',
          tc?.expectedResult || '',
          r.evidenceNote || '',
          r.evidenceUrl || '',
          r.defectId || '',
          r.executedAt || '',
        ];
      })
    : cases.map((c) => [
        c.testId || '',
        c.title || '',
        c.category || '',
        c.priority || '',
        c.severity || '',
        c.preconditions || '',
        c.steps || '',
        c.testData || '',
        c.expectedResult || '',
      ]);

  const cleanTab = sanitizeTabTitle(tabTitle, run ? 'Run_Results' : 'Test_Suite');
  let spreadsheetId = targetSpreadsheetId?.trim() || '';
  let spreadsheetUrl = '';
  let sheetId = 0;
  let resolvedTab = cleanTab;

  const endColLetter = columnIndexToLetter(headers.length - 1);
  const allValues = [headers, ...rows];

  if (spreadsheetId) {
    const ensured = await ensureTabExists(
      accessToken,
      spreadsheetId,
      cleanTab,
      headers,
      allValues.length + 10
    );
    sheetId = ensured.sheetId;
    resolvedTab = ensured.tabTitle;
    spreadsheetUrl = ensured.spreadsheetUrl;

    await ensureGridCapacity(
      accessToken,
      spreadsheetId,
      sheetId,
      ensured.rowCount,
      ensured.columnCount,
      allValues.length + 2,
      headers.length
    );

    if (!ensured.created) {
      const clearRange = `${quoteSheetTitle(resolvedTab)}!A1:${endColLetter}${Math.max(ensured.rowCount, allValues.length)}`;
      await googleFetch(
        `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values/${encodeURIComponent(clearRange)}:clear`,
        accessToken,
        { method: 'POST', body: JSON.stringify({}) }
      );
    }
  } else {
    const created = await googleFetch<{
      spreadsheetId: string;
      spreadsheetUrl?: string;
      sheets?: Array<{ properties?: { sheetId?: number; title?: string } }>;
    }>('https://sheets.googleapis.com/v4/spreadsheets', accessToken, {
      method: 'POST',
      body: JSON.stringify({
        properties: { title: spreadsheetTitle.trim() || 'QA Test Suite Export' },
        sheets: [
          {
            properties: {
              title: cleanTab,
              gridProperties: {
                frozenRowCount: 1,
                rowCount: Math.max(100, allValues.length + 30),
                columnCount: Math.max(headers.length + 2, 14),
              },
            },
          },
        ],
      }),
    });
    spreadsheetId = created.spreadsheetId;
    sheetId = created.sheets?.[0]?.properties?.sheetId ?? 0;
    resolvedTab = created.sheets?.[0]?.properties?.title || cleanTab;
    spreadsheetUrl =
      created.spreadsheetUrl ||
      `https://docs.google.com/spreadsheets/d/${spreadsheetId}/edit`;
  }

  const range = `${quoteSheetTitle(resolvedTab)}!A1:${endColLetter}${allValues.length}`;

  await googleFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values/${encodeURIComponent(range)}?valueInputOption=RAW`,
    accessToken,
    {
      method: 'PUT',
      body: JSON.stringify({ values: allValues }),
    }
  );

  await tryApplySheetFormatting(accessToken, spreadsheetId, [
    {
      repeatCell: {
        range: {
          sheetId,
          startRowIndex: 0,
          endRowIndex: 1,
          startColumnIndex: 0,
          endColumnIndex: headers.length,
        },
        cell: {
          userEnteredFormat: {
            backgroundColor: HEADER_AMBER_BG,
            textFormat: { bold: true },
            verticalAlignment: 'MIDDLE',
          },
        },
        fields: 'userEnteredFormat(backgroundColor,textFormat.bold,verticalAlignment)',
      },
    },
    {
      autoResizeDimensions: {
        dimensions: {
          sheetId,
          dimension: 'COLUMNS',
          startIndex: 0,
          endIndex: headers.length,
        },
      },
    },
  ]);

  return {
    spreadsheetId,
    spreadsheetUrl,
    tabTitle: resolvedTab,
    rowsWritten: rows.length,
  };
}

