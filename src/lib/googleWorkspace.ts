import type {
  ColumnMapping,
  DriveSpreadsheet,
  SpreadsheetMeta,
  StagedStoryTestCase,
  StagedSuggestion,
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
    if (res.status === 403 && errorMessage.toLowerCase().includes('insufficient')) {
      throw new WorkspaceAuthError(
        'Missing Google Sheets permission. Please sign in again and grant spreadsheet access.',
        403
      );
    }
    throw new Error(errorMessage);
  }

  return res.json() as Promise<T>;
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
  const cleanedSearch = searchTerm.trim().replace(/'/g, "\\'");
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
 * Read values from a specific tab
 */
export async function fetchSheetValues(
  accessToken: string,
  spreadsheetId: string,
  sheetTitle: string
): Promise<string[][]> {
  const range = `${quoteSheetTitle(sheetTitle)}!A1:Z500`;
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
  tabTitle: string,
  headers: string[]
): Promise<{ sheetId: number; created: boolean; nextRowIndex: number }> {
  const meta = await fetchSpreadsheetMeta(accessToken, spreadsheetId);
  const existing = meta.sheets.find((s) => s.title === tabTitle);

  if (!existing) {
    const addRes = await googleFetch<{
      replies?: Array<{ addSheet?: { properties?: { sheetId: number } } }>;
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
                  gridProperties: { frozenRowCount: 1 },
                },
              },
            },
          ],
        }),
      }
    );

    const newSheetId = addRes.replies?.[0]?.addSheet?.properties?.sheetId;
    if (typeof newSheetId !== 'number') {
      throw new Error(`Failed to create tab "${tabTitle}".`);
    }

    const endCol = columnIndexToLetter(headers.length - 1);
    await googleFetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values/${encodeURIComponent(`${quoteSheetTitle(tabTitle)}!A1:${endCol}1`)}?valueInputOption=RAW`,
      accessToken,
      {
        method: 'PUT',
        body: JSON.stringify({ values: [headers] }),
      }
    );

    await googleFetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}:batchUpdate`,
      accessToken,
      {
        method: 'POST',
        body: JSON.stringify({
          requests: [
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
          ],
        }),
      }
    );

    return { sheetId: newSheetId, created: true, nextRowIndex: 2 };
  }

  const existingValues = await fetchSheetValues(accessToken, spreadsheetId, tabTitle);
  const nextRowIndex = Math.max(existingValues.length + 1, 2);

  // If the tab exists but is completely empty, write header row
  if (existingValues.length === 0) {
    const endCol = columnIndexToLetter(headers.length - 1);
    await googleFetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values/${encodeURIComponent(`${quoteSheetTitle(tabTitle)}!A1:${endCol}1`)}?valueInputOption=RAW`,
      accessToken,
      {
        method: 'PUT',
        body: JSON.stringify({ values: [headers] }),
      }
    );
  }

  return { sheetId: existing.sheetId, created: false, nextRowIndex };
}

/**
 * Write staged Missing Scenarios to AI_Suggestions tab with #C6EFCE green highlight, wrap, middle align, and auto-resize
 */
export async function writeSuggestionsToSheet(
  accessToken: string,
  spreadsheetId: string,
  suggestions: StagedSuggestion[]
): Promise<{ tabTitle: string; startRow: number; rowsWritten: number; createdTab: boolean }> {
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

  const { sheetId, created, nextRowIndex } = await ensureTabExists(
    accessToken,
    spreadsheetId,
    tabTitle,
    headers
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
  const range = `${quoteSheetTitle(tabTitle)}!A${nextRowIndex}:G${endRow}`;

  await googleFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values/${encodeURIComponent(range)}?valueInputOption=RAW`,
    accessToken,
    {
      method: 'PUT',
      body: JSON.stringify({ values: valuesToWrite }),
    }
  );

  // Highlight green #C6EFCE, wrap text, vertical middle align, and auto-resize columns 1-7
  await googleFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}:batchUpdate`,
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({
        requests: [
          {
            repeatCell: {
              range: {
                sheetId,
                startRowIndex: nextRowIndex - 1,
                endRowIndex: endRow,
                startColumnIndex: 0,
                endColumnIndex: 7,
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
                endIndex: 7,
              },
            },
          },
        ],
      }),
    }
  );

  return {
    tabTitle,
    startRow: nextRowIndex,
    rowsWritten: valuesToWrite.length,
    createdTab: created,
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
): Promise<{ a1Notation: string }> {
  const colLetter = columnIndexToLetter(colIndex);
  const a1Notation = `${colLetter}${rowIndex}`;
  const fullRange = `${quoteSheetTitle(sheetTitle)}!${a1Notation}`;

  await googleFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values/${encodeURIComponent(fullRange)}?valueInputOption=RAW`,
    accessToken,
    {
      method: 'PUT',
      body: JSON.stringify({ values: [[testDataValue]] }),
    }
  );

  await googleFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}:batchUpdate`,
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({
        requests: [
          {
            repeatCell: {
              range: {
                sheetId,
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
        ],
      }),
    }
  );

  return { a1Notation };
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
): Promise<{ actualA1: string; statusA1: string | null }> {
  const actualA1 = `${columnIndexToLetter(actualColIndex)}${rowIndex}`;
  const fullActualRange = `${quoteSheetTitle(sheetTitle)}!${actualA1}`;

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
          sheetId,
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
    const fullStatusRange = `${quoteSheetTitle(sheetTitle)}!${statusA1}`;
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
          sheetId,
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

  await googleFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}:batchUpdate`,
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({ requests: formatRequests }),
    }
  );

  return { actualA1, statusA1 };
}

/**
 * Write User Story or Dev Handoff generated test cases either to the Active Tab (using column mapping)
 * or to a dedicated new/existing tab with frozen amber header + green AI row highlight.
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
): Promise<{ tabTitle: string; startRow: number; rowsWritten: number; createdTab: boolean }> {
  if (options.mode === 'new_tab') {
    const cleanTabTitle = options.tabTitle.trim() || 'User_Story_Test_Cases';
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

    const { sheetId, created, nextRowIndex } = await ensureTabExists(
      accessToken,
      spreadsheetId,
      cleanTabTitle,
      headers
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
    const range = `${quoteSheetTitle(cleanTabTitle)}!A${nextRowIndex}:J${endRow}`;

    await googleFetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values/${encodeURIComponent(range)}?valueInputOption=RAW`,
      accessToken,
      {
        method: 'PUT',
        body: JSON.stringify({ values: rows }),
      }
    );

    await googleFetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}:batchUpdate`,
      accessToken,
      {
        method: 'POST',
        body: JSON.stringify({
          requests: [
            {
              repeatCell: {
                range: {
                  sheetId,
                  startRowIndex: nextRowIndex - 1,
                  endRowIndex: endRow,
                  startColumnIndex: 0,
                  endColumnIndex: 10,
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
                  endIndex: 10,
                },
              },
            },
          ],
        }),
      }
    );

    return {
      tabTitle: cleanTabTitle,
      startRow: nextRowIndex,
      rowsWritten: rows.length,
      createdTab: created,
    };
  }

  // Append directly to the Active Tab respecting the active ColumnMapping
  const { sheetId, sheetTitle, existingRowCount, totalColumns, mapping } = options;
  const maxMappedIdx = Math.max(
    totalColumns - 1,
    ...[
      mapping.testId,
      mapping.description,
      mapping.procedure,
      mapping.testData,
      mapping.expectedResult,
      mapping.actualResult,
      mapping.status,
      mapping.remark,
    ].filter((v): v is number => v !== null),
    5
  );
  const colCount = maxMappedIdx + 1;
  const startRow = Math.max(existingRowCount + 1, 2);

  const mappedRows = testCases.map((tc) => {
    const row = Array<string>(colCount).fill('');
    if (mapping.testId !== null) row[mapping.testId] = tc.test_id;
    if (mapping.description !== null) {
      row[mapping.description] = tc.section
        ? `[${tc.section}] ${tc.description}`
        : tc.description;
    }
    if (mapping.procedure !== null) row[mapping.procedure] = tc.procedure;
    if (mapping.testData !== null) row[mapping.testData] = tc.test_data;
    if (mapping.expectedResult !== null) row[mapping.expectedResult] = tc.expected_result;
    if (mapping.actualResult !== null) row[mapping.actualResult] = tc.actual_result || '';
    if (mapping.status !== null) row[mapping.status] = 'Untested';
    if (mapping.remark !== null) {
      row[mapping.remark] = `${tc.category} · ${tc.priority} Priority${tc.qa_mentor_tip ? ` — ${tc.qa_mentor_tip}` : ''}`;
    }
    return row;
  });

  const endRow = startRow + mappedRows.length - 1;
  const endColLetter = columnIndexToLetter(colCount - 1);
  const range = `${quoteSheetTitle(sheetTitle)}!A${startRow}:${endColLetter}${endRow}`;

  await googleFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values/${encodeURIComponent(range)}?valueInputOption=RAW`,
    accessToken,
    {
      method: 'PUT',
      body: JSON.stringify({ values: mappedRows }),
    }
  );

  await googleFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}:batchUpdate`,
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({
        requests: [
          {
            repeatCell: {
              range: {
                sheetId,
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
          },
        ],
      }),
    }
  );

  return {
    tabTitle: sheetTitle,
    startRow,
    rowsWritten: mappedRows.length,
    createdTab: false,
  };
}
