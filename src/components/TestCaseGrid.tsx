import { useMemo, useRef } from 'react';
import {
  Search,
  Sparkles,
  Database,
  FilePlus2,
  ClipboardCheck,
  Table2,
  Upload,
  X,
  Download,
  FileText,
  Pencil,
  Bot,
} from 'lucide-react';
import type { ColumnMapping, ColumnRole, StagedStoryTestCase } from '../types/qa';
import { COLUMN_ROLE_META, columnIndexToLetter, getCellByRole } from '../lib/columnMapping';
import {
  exportRowsToCsv,
  exportRowsToPdf,
  exportStoryCasesToCsv,
  exportStoryCasesToPdf,
} from '../lib/exportUtils';

interface TestCaseGridProps {
  sheetTitle: string | null;
  rows: string[][];
  isLoading: boolean;
  columnMapping: ColumnMapping;
  selectedRows: Set<number>; // 1-based sheet row indices (>= 2)
  activeRowIndex: number | null; // 1-based sheet row index (>= 2)
  syncedGreenCells: Set<string>; // e.g. "Sheet1!D14" or "Sheet1!ROW:14"
  searchQuery: string;
  onSearchChange: (q: string) => void;
  statusFilter: string;
  onStatusFilterChange: (s: string) => void;
  onToggleRowSelect: (rowIndex: number) => void;
  onToggleSelectAllVisible: (rowIndices: number[]) => void;
  onSetActiveRow: (rowIndex: number) => void;
  onTriggerReview: () => void;
  onTriggerFillTestData: () => void;
  onEditActualResult: (rowIndex: number) => void;
  onTriggerSuggest: () => void;
  onOpenUserStory: () => void;
  onAskAgentAboutSheet?: () => void;
  onAskAgentAboutGeneratedCase?: (tc: StagedStoryTestCase) => void;
  onOpenSheetsSidebar?: () => void;
  onUploadExcelFile?: (file: File) => void;
  generatedStoryCases?: StagedStoryTestCase[];
  isBusyAction: boolean;
}

const STATUS_FILTERS = ['All', 'Pass', 'Fail', 'Blocked', 'Untested'];

function getStatusTextClass(raw: string): string {
  const s = raw.trim().toLowerCase();
  if (!s) return 'text-zinc-400';
  if (s.includes('pass') || s === 'ok' || s === 'done' || s.includes('verif')) {
    return 'text-[#10B981] font-semibold';
  }
  if (s.includes('fail') || s.includes('bug') || s.includes('error')) {
    return 'text-[#EF4444] font-semibold';
  }
  if (
    s.includes('block') ||
    s.includes('hold') ||
    s.includes('warn') ||
    s.includes('flak') ||
    s.includes('pend')
  ) {
    return 'text-[#F59E0B] font-semibold';
  }
  return 'text-zinc-600';
}

export function TestCaseGrid({
  sheetTitle,
  rows,
  isLoading,
  columnMapping,
  selectedRows,
  activeRowIndex,
  syncedGreenCells,
  searchQuery,
  onSearchChange,
  statusFilter,
  onStatusFilterChange,
  onToggleRowSelect,
  onToggleSelectAllVisible,
  onSetActiveRow,
  onTriggerReview,
  onTriggerFillTestData,
  onEditActualResult,
  onTriggerSuggest,
  onOpenUserStory,
  onAskAgentAboutSheet,
  onAskAgentAboutGeneratedCase,
  onOpenSheetsSidebar,
  onUploadExcelFile,
  generatedStoryCases = [],
  isBusyAction,
}: TestCaseGridProps) {
  const excelUploadRef = useRef<HTMLInputElement | null>(null);
  const headers = rows[0] || [];
  const dataRows = useMemo(
    () =>
      rows.slice(1).map((values, idx) => ({
        rowIndex: idx + 2, // 1-based Google Sheets row number
        values,
      })),
    [rows]
  );

  const actualResultColIndex = columnMapping.actualResult ?? 5;

  const colCount = useMemo(() => {
    let max = Math.max(headers.length, actualResultColIndex + 1);
    for (const r of dataRows) {
      if (r.values.length > max) max = r.values.length;
    }
    return Math.min(Math.max(max, 6), 14);
  }, [headers, dataRows, actualResultColIndex]);

  const roleByColIndex = useMemo(() => {
    const map = new Map<number, string>();
    for (const meta of COLUMN_ROLE_META) {
      const idx = columnMapping[meta.role as ColumnRole];
      if (idx !== null && !map.has(idx)) {
        map.set(idx, meta.shortLabel);
      }
    }
    return map;
  }, [columnMapping]);

  const visibleRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return dataRows.filter(({ values }) => {
      if (statusFilter !== 'All') {
        const statusVal = getCellByRole(values, columnMapping, 'status').trim().toLowerCase();
        if (statusFilter === 'Untested') {
          if (statusVal && !statusVal.includes('untest') && !statusVal.includes('not run') && !statusVal.includes('pending')) {
            return false;
          }
        } else if (!statusVal.includes(statusFilter.toLowerCase())) {
          return false;
        }
      }
      if (!q) return true;
      return values.some((cell) => cell.toLowerCase().includes(q));
    });
  }, [dataRows, searchQuery, statusFilter, columnMapping]);

  const visibleIndices = useMemo(() => visibleRows.map((r) => r.rowIndex), [visibleRows]);
  const allVisibleSelected =
    visibleIndices.length > 0 && visibleIndices.every((idx) => selectedRows.has(idx));

  // Loading skeleton state
  if (isLoading) {
    return (
      <div className="flex-1 flex flex-col bg-white min-w-0 overflow-hidden">
        <div className="px-5 py-3 border-b border-slate-200 flex items-center justify-between gap-4">
          <div className="h-8 w-64 bg-slate-100 rounded-md animate-pulse" />
          <div className="h-8 w-80 bg-slate-100 rounded-md animate-pulse" />
        </div>
        <div className="flex-1 overflow-auto p-5 space-y-2">
          {Array.from({ length: 12 }).map((_, idx) => (
            <div
              key={idx}
              className="h-10 w-full bg-slate-100/80 rounded animate-pulse"
            />
          ))}
        </div>
      </div>
    );
  }

  // Empty state: no sheet selected — show generated test cases table if available, otherwise a calm non-blocking start screen
  if (!sheetTitle) {
    if (generatedStoryCases.length > 0) {
      return (
        <div className="flex-1 flex flex-col bg-white min-w-0 overflow-hidden">
          <div className="px-4 py-3 border-b border-stone-200 bg-white flex flex-wrap items-center justify-between gap-2 shrink-0">
            <div className="min-w-0">
              <h2 className="font-display text-sm font-semibold text-[#18181B] truncate">
                Generated Test Cases ({generatedStoryCases.length})
              </h2>
              <p className="text-[11px] text-zinc-500">
                Saved automatically in your workspace · Export CSV/PDF or save to Google Sheets from the Story panel
              </p>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => exportStoryCasesToCsv(generatedStoryCases, 'generated_test_cases')}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-zinc-700 bg-white border border-stone-200 rounded-md hover:bg-[#FAFAF9] cursor-pointer whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5 text-zinc-500" />
                <span>CSV</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  exportStoryCasesToPdf(
                    generatedStoryCases,
                    'Generated QA Test Cases',
                    'QA AI Mentor',
                    'generated_test_cases'
                  )
                }
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-zinc-700 bg-white border border-stone-200 rounded-md hover:bg-[#FAFAF9] cursor-pointer whitespace-nowrap"
              >
                <FileText className="w-3.5 h-3.5 text-zinc-500" />
                <span>PDF</span>
              </button>
              <button
                type="button"
                onClick={onOpenUserStory}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-[#3730A3] bg-[#EEF2FF] border border-[#3730A3]/20 rounded-md hover:bg-[#3730A3]/15 cursor-pointer whitespace-nowrap"
              >
                <FilePlus2 className="w-3.5 h-3.5" />
                <span>Story Panel</span>
              </button>
            </div>
          </div>

          <div className="flex-1 overflow-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead className="sticky top-0 z-10 bg-[#FAFAF9] border-b border-stone-200">
                <tr>
                  <th className="px-3 py-2.5 border-r border-stone-200 font-display font-semibold text-zinc-700 w-24">
                    Test ID
                  </th>
                  <th className="px-3 py-2.5 border-r border-stone-200 font-display font-semibold text-zinc-700 min-w-[180px]">
                    Description
                  </th>
                  <th className="px-3 py-2.5 border-r border-stone-200 font-display font-semibold text-zinc-700 min-w-[200px]">
                    Procedure
                  </th>
                  <th className="px-3 py-2.5 border-r border-stone-200 font-display font-semibold text-zinc-700 min-w-[150px]">
                    Test Data
                  </th>
                  <th className="px-3 py-2.5 border-r border-stone-200 font-display font-semibold text-zinc-700 min-w-[180px]">
                    Expected Result
                  </th>
                  <th className="px-3 py-2.5 border-r border-stone-200 font-display font-semibold text-zinc-700 w-24">
                    Priority
                  </th>
                  {onAskAgentAboutGeneratedCase && (
                    <th className="px-3 py-2.5 font-display font-semibold text-zinc-700 w-24">
                      AI Help
                    </th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-200 bg-white">
                {generatedStoryCases.map((tc) => (
                  <tr key={tc.localId} className="hover:bg-[#FAFAF9]">
                    <td className="px-3 py-2.5 border-r border-stone-200 align-top font-mono text-[11px] font-medium text-[#3730A3] whitespace-nowrap">
                      {tc.test_id || '—'}
                    </td>
                    <td className="px-3 py-2.5 border-r border-stone-200 align-top text-[#18181B] whitespace-pre-wrap break-words leading-relaxed">
                      {tc.description}
                    </td>
                    <td className="px-3 py-2.5 border-r border-stone-200 align-top text-zinc-700 whitespace-pre-wrap break-words leading-relaxed">
                      {tc.procedure}
                    </td>
                    <td className="px-3 py-2.5 border-r border-stone-200 align-top text-zinc-700 whitespace-pre-wrap break-words leading-relaxed">
                      {tc.test_data || '—'}
                    </td>
                    <td className="px-3 py-2.5 border-r border-stone-200 align-top text-zinc-700 whitespace-pre-wrap break-words leading-relaxed">
                      {tc.expected_result}
                    </td>
                    <td className="px-3 py-2.5 border-r border-stone-200 align-top font-medium text-zinc-700 whitespace-nowrap">
                      {tc.priority || 'Medium'}
                    </td>
                    {onAskAgentAboutGeneratedCase && (
                      <td className="px-3 py-2.5 align-top whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => onAskAgentAboutGeneratedCase(tc)}
                          title={`Ask AI a doubt about ${tc.test_id || 'this test case'}`}
                          className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-[#3730A3] bg-[#EEF2FF] border border-[#3730A3]/20 rounded hover:bg-[#3730A3]/15 cursor-pointer"
                        >
                          <Bot className="w-3 h-3 text-[#F97316]" />
                          <span>Ask AI</span>
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      );
    }

    return (
      <div className="flex-1 flex items-center justify-center bg-[#FAFAF9] p-5 sm:p-8 min-w-0">
        <div className="max-w-md text-center space-y-4">
          <div className="w-12 h-12 mx-auto rounded-xl bg-white border border-stone-200 flex items-center justify-center text-[#3730A3]">
            <Table2 className="w-5 h-5" />
          </div>
          <div className="space-y-1.5">
            <h2 className="font-display text-lg font-semibold text-[#18181B]">
              Ready to generate or review test cases
            </h2>
            <p className="text-sm text-zinc-600 leading-relaxed">
              Generate executable test cases from a user story, PDF, or Excel file in the right panel, or upload an Excel/CSV test sheet directly into this grid.
            </p>
          </div>
          <div className="flex flex-col sm:flex-row items-center justify-center gap-2.5 pt-1">
            <button
              type="button"
              onClick={onOpenUserStory}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-2.5 sm:py-2 min-h-[42px] sm:min-h-0 text-xs font-semibold text-white bg-[#3730A3] rounded-lg hover:bg-[#312E81] transition-colors cursor-pointer"
            >
              <FilePlus2 className="w-3.5 h-3.5" />
              <span>Story / PDF / Excel</span>
            </button>
            {onUploadExcelFile && (
              <>
                <input
                  ref={excelUploadRef}
                  type="file"
                  accept=".xlsx,.xls,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel,text/csv"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) {
                      onUploadExcelFile(file);
                    }
                    e.target.value = '';
                  }}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => excelUploadRef.current?.click()}
                  className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-2.5 sm:py-2 min-h-[42px] sm:min-h-0 text-xs font-semibold text-[#3730A3] bg-[#EEF2FF] border border-[#3730A3]/20 rounded-lg hover:bg-[#3730A3]/15 transition-colors cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>Upload Excel / CSV</span>
                </button>
              </>
            )}
            {onOpenSheetsSidebar && (
              <button
                type="button"
                onClick={onOpenSheetsSidebar}
                className="lg:hidden w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[42px] text-xs font-semibold text-zinc-700 bg-white border border-stone-200 rounded-lg hover:bg-stone-50 transition-colors cursor-pointer"
              >
                <Table2 className="w-3.5 h-3.5" />
                <span>Browse Sheets</span>
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  const targetTestDataCol = columnMapping.testData ?? 3;
  const activeRowTargetA1 =
    activeRowIndex !== null
      ? `${columnIndexToLetter(targetTestDataCol)}${activeRowIndex}`
      : null;
  const activeRowActualA1 =
    activeRowIndex !== null
      ? `${columnIndexToLetter(actualResultColIndex)}${activeRowIndex}`
      : null;

  return (
    <div className="flex-1 flex flex-col bg-white min-w-0 overflow-hidden">
      {/* Action & Filter Toolbar */}
      <div className="px-3 sm:px-4 py-2.5 sm:py-3 border-b border-stone-200 bg-white space-y-2.5 shrink-0">
        {/* Primary QA Mentor Actions Row */}
        <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center justify-between gap-2.5 sm:gap-3">
          <div className="flex items-center gap-2 overflow-x-auto pb-0.5 sm:pb-0 sm:flex-wrap">
            <button
              type="button"
              onClick={onTriggerReview}
              disabled={selectedRows.size === 0 || isBusyAction}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#3730A3] rounded-md hover:bg-[#312E81] transition-colors cursor-pointer disabled:opacity-40 whitespace-nowrap shrink-0"
            >
              <ClipboardCheck className="w-3.5 h-3.5" />
              <span>
                Review Selected{selectedRows.size > 0 ? ` (${selectedRows.size})` : ''}
              </span>
            </button>

            <button
              type="button"
              onClick={onTriggerFillTestData}
              disabled={activeRowIndex === null || isBusyAction}
              title={
                activeRowTargetA1
                  ? `Generate Test Data for cell ${activeRowTargetA1}`
                  : 'Click a test case row first'
              }
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#18181B] bg-white border border-stone-200 rounded-md hover:bg-[#FAFAF9] transition-colors cursor-pointer disabled:opacity-40 whitespace-nowrap shrink-0"
            >
              <Database className="w-3.5 h-3.5 text-[#3730A3]" />
              <span>
                Fill Test Data{activeRowTargetA1 ? ` (${activeRowTargetA1})` : ''}
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                if (activeRowIndex !== null) {
                  onEditActualResult(activeRowIndex);
                }
              }}
              disabled={activeRowIndex === null || isBusyAction}
              title={
                activeRowActualA1
                  ? `Enter or correct Actual Result in cell ${activeRowActualA1}`
                  : 'Click a test case row first'
              }
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#18181B] bg-white border border-stone-200 rounded-md hover:bg-[#FAFAF9] transition-colors cursor-pointer disabled:opacity-40 whitespace-nowrap shrink-0"
            >
              <Pencil className="w-3.5 h-3.5 text-zinc-500" />
              <span>
                Actual Result{activeRowActualA1 ? ` (${activeRowActualA1})` : ''}
              </span>
            </button>

            <button
              type="button"
              onClick={onTriggerSuggest}
              disabled={rows.length === 0 || isBusyAction}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#18181B] bg-white border border-stone-200 rounded-md hover:bg-[#FAFAF9] transition-colors cursor-pointer disabled:opacity-40 whitespace-nowrap shrink-0"
            >
              <Sparkles className="w-3.5 h-3.5 text-[#F97316]" />
              <span>Suggest Missing</span>
            </button>

            <button
              type="button"
              onClick={onOpenUserStory}
              disabled={isBusyAction}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#3730A3] bg-[#EEF2FF] border border-[#3730A3]/20 rounded-md hover:bg-[#3730A3]/15 transition-colors cursor-pointer disabled:opacity-40 whitespace-nowrap shrink-0"
            >
              <FilePlus2 className="w-3.5 h-3.5" />
              <span>From User Story</span>
            </button>

            {onAskAgentAboutSheet && (
              <button
                type="button"
                onClick={onAskAgentAboutSheet}
                disabled={rows.length === 0 || isBusyAction}
                title={
                  selectedRows.size > 0
                    ? `Ask AI a doubt about your ${selectedRows.size} selected sheet row(s)`
                    : activeRowIndex !== null
                    ? `Ask AI a doubt about Row ${activeRowIndex} in your sheet`
                    : 'Ask AI a doubt about your imported sheet'
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#18181B] bg-white border border-[#F97316]/40 rounded-md hover:border-[#F97316] hover:text-[#3730A3] transition-colors cursor-pointer disabled:opacity-40 whitespace-nowrap shrink-0"
              >
                <Bot className="w-3.5 h-3.5 text-[#F97316]" />
                <span>
                  {selectedRows.size > 0
                    ? `Ask AI (${selectedRows.size} row${selectedRows.size === 1 ? '' : 's'})`
                    : activeRowIndex !== null
                    ? `Ask AI (Row ${activeRowIndex})`
                    : 'Ask AI Doubt'}
                </span>
              </button>
            )}
          </div>

          {/* Unboxed metadata counter + Export CSV/PDF */}
          <div className="flex items-center gap-3 flex-wrap">
            <div className="text-xs text-slate-500 font-mono tabular-nums whitespace-nowrap">
              <span>{visibleRows.length} shown</span>
              <span className="mx-1.5" aria-hidden="true">·</span>
              <span>{dataRows.length} rows</span>
              {selectedRows.size > 0 && (
                <>
                  <span className="mx-1.5" aria-hidden="true">·</span>
                  <span className="text-slate-900 font-medium">
                    {selectedRows.size} selected
                  </span>
                </>
              )}
            </div>

            {visibleRows.length > 0 && (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    const exportSource =
                      selectedRows.size > 0
                        ? visibleRows.filter((r) => selectedRows.has(r.rowIndex))
                        : visibleRows;
                    const exportHeaders = Array.from({ length: colCount }, (_, i) =>
                      headers[i]?.trim() || `Column ${columnIndexToLetter(i)}`
                    );
                    exportRowsToCsv(
                      exportHeaders,
                      exportSource.map((r) => r.values),
                      `${sheetTitle || 'test_cases'}`
                    );
                  }}
                  title={
                    selectedRows.size > 0
                      ? `Export ${selectedRows.size} selected rows as CSV`
                      : `Export ${visibleRows.length} visible rows as CSV`
                  }
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Download className="w-3.5 h-3.5 text-slate-500" />
                  <span>CSV</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const exportSource =
                      selectedRows.size > 0
                        ? visibleRows.filter((r) => selectedRows.has(r.rowIndex))
                        : visibleRows;
                    const exportHeaders = Array.from({ length: colCount }, (_, i) =>
                      headers[i]?.trim() || `Column ${columnIndexToLetter(i)}`
                    );
                    exportRowsToPdf({
                      title: sheetTitle || 'QA Test Cases',
                      subtitle:
                        selectedRows.size > 0
                          ? `Selected rows from ${sheetTitle}`
                          : `Sheet tab: ${sheetTitle}`,
                      headers: exportHeaders,
                      rows: exportSource.map((r) =>
                        exportHeaders.map((_, idx) => r.values[idx] ?? '')
                      ),
                      baseFilename: `${sheetTitle || 'test_cases'}`,
                    });
                  }}
                  title={
                    selectedRows.size > 0
                      ? `Export ${selectedRows.size} selected rows as PDF`
                      : `Export ${visibleRows.length} visible rows as PDF`
                  }
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  <FileText className="w-3.5 h-3.5 text-slate-500" />
                  <span>PDF</span>
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Search & Status Segmented Controls Row */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="relative w-full sm:w-72">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Search Test ID, steps, test data..."
              className="w-full pl-8 pr-7 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-md text-slate-900 placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-slate-400"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => onSearchChange('')}
                aria-label="Clear search"
                className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div
            className="flex items-center gap-0.5 p-0.5 bg-slate-100 rounded-md overflow-x-auto max-w-full"
            role="group"
            aria-label="Filter by status"
          >
            {STATUS_FILTERS.map((status) => {
              const active = statusFilter === status;
              return (
                <button
                  key={status}
                  type="button"
                  onClick={() => onStatusFilterChange(status)}
                  className={`px-2.5 py-1.5 sm:py-1 text-xs font-medium rounded transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {status}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Empty Tab State */}
      {dataRows.length === 0 ? (
        <div className="flex-1 flex items-center justify-center p-8 bg-slate-50/50">
          <div className="max-w-sm text-center space-y-3">
            <p className="font-display text-sm font-semibold text-slate-900">
              Tab "{sheetTitle}" has no test case rows yet
            </p>
            <p className="text-xs text-slate-600 leading-relaxed">
              Generate a complete set of test cases from a user story and write them directly into this tab.
            </p>
            <button
              type="button"
              onClick={onOpenUserStory}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 transition-colors cursor-pointer"
            >
              <FilePlus2 className="w-3.5 h-3.5" />
              <span>Create Test Cases from User Story</span>
            </button>
          </div>
        </div>
      ) : (
        /* High-Density Spreadsheet Table */
        <div className="flex-1 overflow-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead className="sticky top-0 z-10 bg-slate-50 border-b border-slate-200">
              <tr>
                <th className="w-10 px-3 py-2.5 border-r border-slate-200 text-center">
                  <input
                    type="checkbox"
                    checked={allVisibleSelected}
                    onChange={() => onToggleSelectAllVisible(visibleIndices)}
                    aria-label="Select all visible rows"
                    className="rounded border-slate-300 text-slate-900 focus:ring-slate-900 cursor-pointer"
                  />
                </th>
                <th className="w-12 px-2.5 py-2.5 border-r border-slate-200 text-right font-mono text-[11px] font-medium text-slate-400">
                  Row
                </th>
                {Array.from({ length: colCount }, (_, colIdx) => {
                  const letter = columnIndexToLetter(colIdx);
                  const headerText =
                    headers[colIdx]?.trim() ||
                    (colIdx === actualResultColIndex ? 'Actual Result' : `Column ${letter}`);
                  const mappedRole =
                    roleByColIndex.get(colIdx) ||
                    (colIdx === actualResultColIndex ? 'Actual' : undefined);
                  const isWideCol =
                    colIdx === columnMapping.description ||
                    colIdx === columnMapping.procedure ||
                    colIdx === columnMapping.testData ||
                    colIdx === columnMapping.expectedResult ||
                    colIdx === actualResultColIndex;

                  return (
                    <th
                      key={colIdx}
                      className={`px-3 py-2.5 border-r border-slate-200 font-medium text-slate-700 align-bottom ${
                        isWideCol ? 'min-w-[165px] sm:min-w-[210px]' : 'min-w-[100px] sm:min-w-[110px]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate font-display text-xs font-semibold text-slate-800">
                          {headerText}
                        </span>
                        <span className="font-mono text-[10px] text-slate-400 shrink-0">
                          {letter}
                        </span>
                      </div>
                      {mappedRole && (
                        <div className="text-[10px] text-[#3730A3] font-normal mt-0.5 truncate">
                          Mapped: {mappedRole}
                        </div>
                      )}
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-200 bg-white">
              {visibleRows.length === 0 ? (
                <tr>
                  <td
                    colSpan={colCount + 2}
                    className="px-6 py-12 text-center text-xs text-zinc-500"
                  >
                    No test case rows match the current search or status filter.
                  </td>
                </tr>
              ) : (
                visibleRows.map(({ rowIndex, values }) => {
                  const isChecked = selectedRows.has(rowIndex);
                  const isActive = activeRowIndex === rowIndex;
                  const isRowGreen = syncedGreenCells.has(`${sheetTitle}!ROW:${rowIndex}`);

                  return (
                    <tr
                      key={rowIndex}
                      onClick={() => onSetActiveRow(rowIndex)}
                      className={`group transition-colors cursor-pointer ${
                        isActive
                          ? 'bg-[#EEF2FF]/80'
                          : isChecked
                          ? 'bg-[#EEF2FF]/45'
                          : 'hover:bg-[#FAFAF9]'
                      }`}
                    >
                      <td
                        className="px-3 py-2.5 border-r border-slate-200 text-center align-top"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={() => onToggleRowSelect(rowIndex)}
                          aria-label={`Select row ${rowIndex}`}
                          className="rounded border-slate-300 text-slate-900 focus:ring-slate-900 cursor-pointer mt-0.5"
                        />
                      </td>
                      <td className="px-2.5 py-2.5 border-r border-slate-200 text-right align-top font-mono text-[11px] text-slate-400 tabular-nums">
                        {rowIndex}
                      </td>
                      {Array.from({ length: colCount }, (_, colIdx) => {
                        const cellValue = values[colIdx] ?? '';
                        const cellKey = `${sheetTitle}!${columnIndexToLetter(colIdx)}${rowIndex}`;
                        const isCellGreen = isRowGreen || syncedGreenCells.has(cellKey);
                        const isIdCol = colIdx === columnMapping.testId;
                        const isStatusCol =
                          colIdx === columnMapping.status || colIdx === columnMapping.newStatus;
                        const isActualCol = colIdx === actualResultColIndex;

                        return (
                          <td
                            key={colIdx}
                            className={`px-3 py-2.5 border-r border-slate-200 align-top max-w-[300px] ${
                              isCellGreen ? 'bg-[#C6EFCE]/80' : ''
                            }`}
                          >
                            {isActualCol ? (
                              <div className="flex items-start justify-between gap-2">
                                <div className="whitespace-pre-wrap break-words leading-relaxed text-slate-700 flex-1 min-w-0">
                                  {cellValue || (
                                    <span className="text-slate-400 italic">Not recorded</span>
                                  )}
                                </div>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onSetActiveRow(rowIndex);
                                    onEditActualResult(rowIndex);
                                  }}
                                  title={`Enter or correct Actual Result (${columnIndexToLetter(colIdx)}${rowIndex})`}
                                  className="inline-flex items-center gap-1 px-1.5 py-0.5 text-[11px] font-medium text-slate-500 hover:text-slate-900 bg-white/90 border border-slate-200 rounded opacity-80 group-hover:opacity-100 transition-opacity cursor-pointer shrink-0"
                                >
                                  <Pencil className="w-3 h-3" />
                                  <span>{cellValue ? 'Edit' : 'Add'}</span>
                                </button>
                              </div>
                            ) : (
                              <div
                                className={`whitespace-pre-wrap break-words leading-relaxed ${
                                  isIdCol
                                    ? 'font-mono text-[11px] font-medium text-slate-900 tabular-nums'
                                    : isStatusCol
                                    ? getStatusTextClass(cellValue)
                                    : 'text-slate-700'
                                }`}
                              >
                                {cellValue || <span className="text-slate-300">—</span>}
                              </div>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
