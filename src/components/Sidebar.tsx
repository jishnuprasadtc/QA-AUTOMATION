import { useRef, useState, type FormEvent } from 'react';
import {
  FileSpreadsheet,
  Search,
  Link2,
  ExternalLink,
  RefreshCw,
  ChevronDown,
  ChevronRight,
  SlidersHorizontal,
  RotateCcw,
  Upload,
  X,
} from 'lucide-react';
import type {
  ColumnMapping,
  ColumnRole,
  DriveSpreadsheet,
  SpreadsheetMeta,
} from '../types/qa';
import { COLUMN_ROLE_META, columnIndexToLetter } from '../lib/columnMapping';

interface SidebarProps {
  recentSheets: DriveSpreadsheet[];
  isLoadingRecent: boolean;
  recentSearch: string;
  onRecentSearchChange: (q: string) => void;
  onRefreshRecent: () => void;
  onOpenSpreadsheetId: (idOrUrl: string) => void;
  activeSpreadsheet: SpreadsheetMeta | null;
  activeTabTitle: string | null;
  onSelectTab: (tabTitle: string) => void;
  headers: string[];
  columnMapping: ColumnMapping;
  onUpdateColumnMapping: (role: ColumnRole, colIndex: number | null) => void;
  onResetColumnMapping: () => void;
  urlError: string | null;
  hasGoogleSheetsAccess?: boolean;
  onConnectGoogleSheets?: () => void;
  isConnectingGoogle?: boolean;
  onUploadExcelFile?: (file: File) => void;
  onCloseMobile?: () => void;
}

function formatShortDate(iso: string): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export function Sidebar({
  recentSheets,
  isLoadingRecent,
  recentSearch,
  onRecentSearchChange,
  onRefreshRecent,
  onOpenSpreadsheetId,
  activeSpreadsheet,
  activeTabTitle,
  onSelectTab,
  headers,
  columnMapping,
  onUpdateColumnMapping,
  onResetColumnMapping,
  urlError,
  hasGoogleSheetsAccess = true,
  onConnectGoogleSheets,
  isConnectingGoogle = false,
  onUploadExcelFile,
  onCloseMobile,
}: SidebarProps) {
  const [urlInput, setUrlInput] = useState('');
  const [showMapping, setShowMapping] = useState(false);
  const excelInputRef = useRef<HTMLInputElement | null>(null);

  const handleUrlSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!urlInput.trim()) return;
    onOpenSpreadsheetId(urlInput);
  };

  const columnCount = Math.max(headers.length, 10);

  return (
    <aside className="fixed inset-y-0 left-0 z-40 w-[86vw] max-w-[300px] shadow-xl lg:static lg:z-auto lg:w-[272px] lg:max-w-none lg:shadow-none shrink-0 bg-white border-r border-stone-200 flex flex-col h-full overflow-hidden">
      {/* Mobile Drawer Header */}
      <div className="lg:hidden px-4 py-3 border-b border-stone-200 flex items-center justify-between gap-2 bg-[#FAFAF9] shrink-0">
        <span className="font-display text-sm font-semibold text-[#18181B]">
          Google Sheets
        </span>
        {onCloseMobile && (
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Close sheets drawer"
            className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center text-zinc-500 hover:text-[#18181B] rounded-md hover:bg-stone-200/70 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* Open by URL / ID */}
      <div className="p-4 border-b border-stone-200 space-y-2.5">
        <label
          htmlFor="sheet-url-input"
          className="block text-xs font-semibold text-[#18181B] font-display"
        >
          Open by Google Sheets URL or ID
        </label>
        <form onSubmit={handleUrlSubmit} className="flex items-center gap-1.5">
          <div className="relative flex-1 min-w-0">
            <Link2 className="w-3.5 h-3.5 text-zinc-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              id="sheet-url-input"
              type="text"
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
              placeholder="Sheet URL or ID..."
              className="w-full pl-8 pr-2.5 py-1.5 text-xs bg-[#FAFAF9] border border-stone-200 rounded-md text-[#18181B] placeholder:text-zinc-400 focus:outline-none focus:bg-white focus:border-[#3730A3] transition-colors"
            />
          </div>
          <button
            type="submit"
            disabled={!urlInput.trim()}
            className="px-2.5 py-1.5 text-xs font-semibold text-white bg-[#3730A3] rounded-md hover:bg-[#312E81] transition-colors cursor-pointer disabled:opacity-40 whitespace-nowrap shrink-0"
          >
            Open
          </button>
        </form>
        {urlError && <p className="text-xs text-[#EF4444]">{urlError}</p>}

        {onUploadExcelFile && (
          <div className="pt-2 border-t border-stone-100">
            <input
              ref={excelInputRef}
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
              onClick={() => excelInputRef.current?.click()}
              className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#3730A3] bg-[#EEF2FF] border border-[#3730A3]/20 rounded-md hover:bg-[#3730A3]/15 transition-colors cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Upload Excel / CSV Sheet</span>
            </button>
          </div>
        )}
      </div>

      {/* Scrollable middle: Active Tabs + Column Mapping + Recent Sheets */}
      <div className="flex-1 overflow-y-auto divide-y divide-stone-200">
        {/* Active Spreadsheet Tabs */}
        {activeSpreadsheet && (
          <div className="p-4 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[#18181B] font-display">
                Sheet Tabs ({activeSpreadsheet.sheets.length})
              </span>
              {activeSpreadsheet.spreadsheetUrl && (
                <a
                  href={activeSpreadsheet.spreadsheetUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  title="Open in Google Sheets"
                  className="inline-flex items-center gap-1 text-xs text-zinc-500 hover:text-[#3730A3] transition-colors"
                >
                  <span>Open</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              )}
            </div>
            <div className="space-y-0.5">
              {activeSpreadsheet.sheets.map((tab) => {
                const isActive = tab.title === activeTabTitle;
                return (
                  <button
                    key={tab.sheetId}
                    type="button"
                    onClick={() => onSelectTab(tab.title)}
                    className={`w-full text-left px-2.5 py-2 rounded-md text-xs transition-colors flex items-center justify-between gap-2 cursor-pointer ${
                      isActive
                        ? 'bg-[#3730A3] text-white font-medium'
                        : 'text-zinc-700 hover:bg-stone-100'
                    }`}
                  >
                    <span className="truncate">{tab.title}</span>
                    <span
                      className={`font-mono text-[11px] tabular-nums shrink-0 ${
                        isActive ? 'text-indigo-200' : 'text-zinc-400'
                      }`}
                    >
                      {tab.rowCount}r
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Column Mapping Section */}
        {activeSpreadsheet && (
          <div className="p-4 space-y-2.5">
            <button
              type="button"
              onClick={() => setShowMapping((v) => !v)}
              className="w-full flex items-center justify-between text-xs font-semibold text-slate-700 font-display hover:text-slate-900 cursor-pointer"
            >
              <span className="inline-flex items-center gap-1.5">
                <SlidersHorizontal className="w-3.5 h-3.5 text-slate-500" />
                <span>Column Mapping</span>
              </span>
              {showMapping ? (
                <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
              ) : (
                <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
              )}
            </button>

            {!showMapping && (
              <p className="text-[11px] text-slate-500 leading-relaxed">
                Auto-detected:{' '}
                <span className="font-mono text-slate-700">
                  ID {columnMapping.testId !== null ? columnIndexToLetter(columnMapping.testId) : '—'}
                </span>{' '}
                ·{' '}
                <span className="font-mono text-slate-700">
                  Data {columnMapping.testData !== null ? columnIndexToLetter(columnMapping.testData) : '—'}
                </span>{' '}
                ·{' '}
                <span className="font-mono text-slate-700">
                  Status {columnMapping.status !== null ? columnIndexToLetter(columnMapping.status) : '—'}
                </span>
              </p>
            )}

            {showMapping && (
              <div className="space-y-2.5 pt-1">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] text-slate-500">
                    Override auto-detected fields
                  </span>
                  <button
                    type="button"
                    onClick={onResetColumnMapping}
                    className="inline-flex items-center gap-1 text-[11px] text-slate-600 hover:text-slate-900 cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>Auto</span>
                  </button>
                </div>

                <div className="space-y-2">
                  {COLUMN_ROLE_META.map((meta) => {
                    const currentVal = columnMapping[meta.role];
                    return (
                      <div key={meta.role} className="flex items-center justify-between gap-2">
                        <label
                          htmlFor={`map-${meta.role}`}
                          className="text-xs text-slate-600 truncate"
                        >
                          {meta.shortLabel}
                        </label>
                        <select
                          id={`map-${meta.role}`}
                          value={currentVal === null ? '' : String(currentVal)}
                          onChange={(e) => {
                            const val = e.target.value;
                            onUpdateColumnMapping(
                              meta.role,
                              val === '' ? null : Number(val)
                            );
                          }}
                          className="w-32 text-xs font-mono bg-slate-50 border border-slate-200 rounded px-2 py-1 text-slate-800 focus:outline-none focus:border-slate-400"
                        >
                          <option value="">Unmapped</option>
                          {Array.from({ length: columnCount }, (_, idx) => {
                            const letter = columnIndexToLetter(idx);
                            const headerLabel = headers[idx]?.trim();
                            return (
                              <option key={idx} value={String(idx)}>
                                {letter}
                                {headerLabel ? ` · ${headerLabel.slice(0, 14)}` : ''}
                              </option>
                            );
                          })}
                        </select>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Recent Google Sheets */}
        <div className="p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-700 font-display">
              Recent Google Sheets
            </span>
            <button
              type="button"
              onClick={onRefreshRecent}
              disabled={isLoadingRecent}
              title="Refresh recent spreadsheets"
              className="p-1 text-slate-400 hover:text-slate-700 rounded transition-colors cursor-pointer disabled:opacity-40"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${isLoadingRecent ? 'animate-spin' : ''}`}
              />
            </button>
          </div>

          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={recentSearch}
              onChange={(e) => onRecentSearchChange(e.target.value)}
              placeholder="Filter spreadsheets..."
              className="w-full pl-8 pr-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-md text-slate-900 placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-slate-400"
            />
          </div>

          {!hasGoogleSheetsAccess && onConnectGoogleSheets ? (
            <div className="p-3 rounded-lg bg-[#FAFAF9] border border-stone-200 space-y-2.5">
              <p className="text-xs text-zinc-600 leading-relaxed">
                Connect your Google account to browse recent spreadsheets and sync test cases.
              </p>
              <button
                type="button"
                onClick={onConnectGoogleSheets}
                disabled={isConnectingGoogle}
                className="w-full px-3 py-2 text-xs font-semibold text-white bg-[#3730A3] rounded-md hover:bg-[#312E81] transition-colors cursor-pointer disabled:opacity-60"
              >
                {isConnectingGoogle ? 'Connecting...' : 'Connect Google Sheets'}
              </button>
            </div>
          ) : isLoadingRecent ? (
            <div className="space-y-2 pt-1">
              {[0, 1, 2, 3, 4].map((i) => (
                <div
                  key={i}
                  className="h-10 rounded-md bg-slate-100 animate-pulse"
                />
              ))}
            </div>
          ) : recentSheets.length === 0 ? (
            <p className="text-xs text-slate-500 py-3">
              No spreadsheets found. Paste a Google Sheets URL above to open any sheet directly.
            </p>
          ) : (
            <div className="space-y-0.5">
              {recentSheets.map((file) => {
                const isSelected = activeSpreadsheet?.spreadsheetId === file.id;
                return (
                  <button
                    key={file.id}
                    type="button"
                    onClick={() => onOpenSpreadsheetId(file.id)}
                    className={`w-full text-left px-2.5 py-2 rounded-md transition-colors cursor-pointer group ${
                      isSelected
                        ? 'bg-[#EEF2FF] text-[#3730A3] border border-[#3730A3]/25'
                        : 'hover:bg-[#FAFAF9] text-[#18181B] border border-transparent'
                    }`}
                  >
                    <div className="flex items-start gap-2">
                      <FileSpreadsheet
                        className={`w-3.5 h-3.5 mt-0.5 shrink-0 ${
                          isSelected ? 'text-[#3730A3]' : 'text-zinc-400 group-hover:text-zinc-600'
                        }`}
                      />
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-medium truncate">{file.name}</p>
                        <p className="text-[11px] text-zinc-500 tabular-nums">
                          Updated {formatShortDate(file.modifiedTime)}
                        </p>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </aside>
  );
}
