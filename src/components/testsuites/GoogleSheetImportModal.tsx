import { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ExternalLink,
  Link2,
  Loader2,
  RefreshCw,
  Search,
  Table2,
  X,
} from 'lucide-react';
import type { DriveSpreadsheet, SpreadsheetMeta, TestSuiteRecord } from '../../types/qa';
import { getAccessToken, googleSignIn } from '../../lib/firebaseAuth';
import {
  fetchSheetValues,
  fetchSpreadsheetMeta,
  listRecentSpreadsheets,
  parseSpreadsheetId,
  WorkspaceAuthError,
} from '../../lib/googleWorkspace';
import {
  parseTestCaseMatrix,
  type ParsedImportPreview,
} from '../../lib/testCaseImport';

export interface SheetImportConfirmOptions {
  preview: ParsedImportPreview;
  target: 'new_suite' | 'append' | 'replace';
  suiteName: string;
  module: string;
  releaseTag: string;
  environment: string;
  createExecutionRun: boolean;
  createDefectsForFailures: boolean;
  sourceUrl: string;
}

interface GoogleSheetImportModalProps {
  isOpen: boolean;
  onClose: () => void;
  activeSuite: TestSuiteRecord | null;
  activeSpreadsheet: SpreadsheetMeta | null;
  activeTabTitle: string | null;
  activeSheetRows: string[][];
  onConfirmImport: (options: SheetImportConfirmOptions) => Promise<void>;
}

export function GoogleSheetImportModal({
  isOpen,
  onClose,
  activeSuite,
  activeSpreadsheet,
  activeTabTitle,
  activeSheetRows,
  onConfirmImport,
}: GoogleSheetImportModalProps) {
  const [sourceMode, setSourceMode] = useState<'active' | 'drive' | 'url'>('active');
  const [needsGoogleAuth, setNeedsGoogleAuth] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [loadingList, setLoadingList] = useState(false);
  const [loadingMeta, setLoadingMeta] = useState(false);
  const [loadingTab, setLoadingTab] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [driveSearch, setDriveSearch] = useState('');
  const [recentSheets, setRecentSheets] = useState<DriveSpreadsheet[]>([]);
  const [urlInput, setUrlInput] = useState('');
  const [selectedMeta, setSelectedMeta] = useState<SpreadsheetMeta | null>(null);
  const [selectedTab, setSelectedTab] = useState('');
  const [preview, setPreview] = useState<ParsedImportPreview | null>(null);

  // Import destination settings
  const [targetMode, setTargetMode] = useState<'new_suite' | 'append' | 'replace'>(
    activeSuite ? 'append' : 'new_suite'
  );
  const [suiteName, setSuiteName] = useState('');
  const [moduleName, setModuleName] = useState('');
  const [releaseTag, setReleaseTag] = useState('v1.0.0');
  const [environment, setEnvironment] = useState('Staging');
  const [createExecutionRun, setCreateExecutionRun] = useState(true);
  const [createDefectsForFailures, setCreateDefectsForFailures] = useState(true);

  const hasOpenActiveSheet = Boolean(
    activeSpreadsheet && activeTabTitle && activeSheetRows.length >= 2
  );

  useEffect(() => {
    if (!isOpen) return;
    setError(null);
    setPreview(null);
    setSelectedMeta(null);
    setSelectedTab('');
    setTargetMode(activeSuite ? 'append' : 'new_suite');
    if (hasOpenActiveSheet && activeSpreadsheet && activeTabTitle) {
      setSourceMode('active');
      try {
        const parsed = parseTestCaseMatrix(
          activeSheetRows,
          activeSpreadsheet.title,
          activeTabTitle
        );
        setPreview(parsed);
        setSuiteName(`${activeSpreadsheet.title} — ${activeTabTitle}`.slice(0, 120));
        setModuleName(activeTabTitle.slice(0, 80));
        setCreateExecutionRun(parsed.hasExecutionData);
        setCreateDefectsForFailures(parsed.failCount > 0);
      } catch (err: any) {
        setError(err?.message || 'Could not parse the currently open sheet tab.');
      }
    } else {
      setSourceMode('drive');
      setNeedsGoogleAuth(!getAccessToken());
    }
  }, [isOpen, hasOpenActiveSheet, activeSpreadsheet, activeTabTitle, activeSheetRows, activeSuite]);

  const loadDriveList = useCallback(async (searchText = '') => {
    const token = getAccessToken();
    if (!token) {
      setNeedsGoogleAuth(true);
      return;
    }
    setLoadingList(true);
    setError(null);
    try {
      const files = await listRecentSpreadsheets(token, searchText);
      setRecentSheets(files);
      setNeedsGoogleAuth(false);
    } catch (err: any) {
      if (err instanceof WorkspaceAuthError) {
        setNeedsGoogleAuth(true);
        setError(err.message);
      } else {
        setError(err?.message || 'Could not list your Google Sheets.');
      }
    } finally {
      setLoadingList(false);
    }
  }, []);

  useEffect(() => {
    if (isOpen && sourceMode === 'drive' && !needsGoogleAuth && recentSheets.length === 0) {
      void loadDriveList('');
    }
  }, [isOpen, sourceMode, needsGoogleAuth, recentSheets.length, loadDriveList]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !saving) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, saving, onClose]);

  const handleConnectGoogle = async () => {
    setConnecting(true);
    setError(null);
    try {
      const result = await googleSignIn(false, true, false);
      if (!result.accessToken) {
        setError('Google sign-in completed, but spreadsheet access was not granted.');
        return;
      }
      setNeedsGoogleAuth(false);
      if (sourceMode === 'drive') {
        void loadDriveList(driveSearch);
      }
    } catch (err: any) {
      setError(err?.message || 'Could not connect Google Sheets.');
    } finally {
      setConnecting(false);
    }
  };

  const inspectTab = async (meta: SpreadsheetMeta, tabName: string) => {
    const token = getAccessToken();
    if (!token) {
      setNeedsGoogleAuth(true);
      return;
    }
    setLoadingTab(true);
    setError(null);
    setPreview(null);
    setSelectedTab(tabName);
    try {
      const values = await fetchSheetValues(token, meta.spreadsheetId, tabName);
      const parsed = parseTestCaseMatrix(values, meta.title, tabName);
      setPreview(parsed);
      setSuiteName(`${meta.title} — ${tabName}`.slice(0, 120));
      setModuleName(tabName.slice(0, 80));
      setCreateExecutionRun(parsed.hasExecutionData);
      setCreateDefectsForFailures(parsed.failCount > 0);
    } catch (err: any) {
      if (err instanceof WorkspaceAuthError) {
        setNeedsGoogleAuth(true);
      }
      setError(err?.message || 'Could not read or parse the selected tab.');
    } finally {
      setLoadingTab(false);
    }
  };

  const handleSelectSpreadsheetId = async (spreadsheetId: string) => {
    const token = getAccessToken();
    if (!token) {
      setNeedsGoogleAuth(true);
      return;
    }
    setLoadingMeta(true);
    setError(null);
    setPreview(null);
    try {
      const meta = await fetchSpreadsheetMeta(token, spreadsheetId);
      setSelectedMeta(meta);
      if (meta.sheets.length > 0) {
        await inspectTab(meta, meta.sheets[0].title);
      } else {
        setError('This spreadsheet has no worksheet tabs.');
      }
    } catch (err: any) {
      if (err instanceof WorkspaceAuthError) {
        setNeedsGoogleAuth(true);
      }
      setError(err?.message || 'Could not open that Google Sheet.');
    } finally {
      setLoadingMeta(false);
    }
  };

  const handleLoadFromUrl = async (e: React.FormEvent) => {
    e.preventDefault();
    const id = parseSpreadsheetId(urlInput);
    if (!id) {
      setError('Paste a valid Google Sheets URL or spreadsheet ID.');
      return;
    }
    await handleSelectSpreadsheetId(id);
  };

  const handleConfirm = async () => {
    if (!preview) return;
    if (targetMode === 'new_suite' && !suiteName.trim()) {
      setError('Enter a name for the new test suite.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const sourceUrl =
        sourceMode === 'active'
          ? activeSpreadsheet?.spreadsheetUrl || ''
          : selectedMeta?.spreadsheetUrl || '';
      await onConfirmImport({
        preview,
        target: targetMode,
        suiteName: suiteName.trim(),
        module: moduleName.trim(),
        releaseTag: releaseTag.trim(),
        environment: environment.trim(),
        createExecutionRun: preview.hasExecutionData && createExecutionRun,
        createDefectsForFailures:
          preview.hasExecutionData && createExecutionRun && preview.failCount > 0 && createDefectsForFailures,
        sourceUrl,
      });
      onClose();
    } catch (err: any) {
      setError(err?.message || 'Import failed. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-zinc-950/45 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="gs-import-title"
    >
      <div className="bg-white border border-stone-200 rounded-xl shadow-2xl w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-stone-200 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <Table2 className="w-4 h-4 text-[#059669] shrink-0" />
            <div className="min-w-0">
              <h2 id="gs-import-title" className="font-display text-sm font-bold text-[#18181B]">
                Import Google Sheet into Test Suites &amp; Runs
              </h2>
              <p className="text-[11px] text-zinc-500">
                Pulls test cases plus any already-updated Status, Actual Result, Evidence, and Redmine links.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            aria-label="Close Google Sheets import dialog"
            className="p-1.5 text-zinc-400 hover:text-[#18181B] rounded-md cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {/* Source Selector Tabs */}
          <div className="flex flex-wrap items-center gap-2">
            {hasOpenActiveSheet && (
              <button
                type="button"
                onClick={() => {
                  setSourceMode('active');
                  setError(null);
                  if (activeSpreadsheet && activeTabTitle) {
                    try {
                      const parsed = parseTestCaseMatrix(
                        activeSheetRows,
                        activeSpreadsheet.title,
                        activeTabTitle
                      );
                      setPreview(parsed);
                      setSuiteName(`${activeSpreadsheet.title} — ${activeTabTitle}`.slice(0, 120));
                      setModuleName(activeTabTitle.slice(0, 80));
                      setCreateExecutionRun(parsed.hasExecutionData);
                      setCreateDefectsForFailures(parsed.failCount > 0);
                    } catch (err: any) {
                      setPreview(null);
                      setError(err?.message || 'Could not parse active sheet.');
                    }
                  }
                }}
                className={`px-3 py-1.5 min-h-[34px] text-xs font-semibold rounded-lg border cursor-pointer ${
                  sourceMode === 'active'
                    ? 'bg-[#EEF2FF] text-[#3730A3] border-[#3730A3]/30'
                    : 'bg-white text-zinc-600 border-stone-200 hover:bg-stone-50'
                }`}
              >
                Open Sheet ({activeTabTitle})
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setSourceMode('drive');
                setError(null);
                setNeedsGoogleAuth(!getAccessToken());
              }}
              className={`px-3 py-1.5 min-h-[34px] text-xs font-semibold rounded-lg border cursor-pointer ${
                sourceMode === 'drive'
                  ? 'bg-[#EEF2FF] text-[#3730A3] border-[#3730A3]/30'
                  : 'bg-white text-zinc-600 border-stone-200 hover:bg-stone-50'
              }`}
            >
              Browse Google Drive
            </button>
            <button
              type="button"
              onClick={() => {
                setSourceMode('url');
                setError(null);
                setNeedsGoogleAuth(!getAccessToken());
              }}
              className={`px-3 py-1.5 min-h-[34px] text-xs font-semibold rounded-lg border cursor-pointer ${
                sourceMode === 'url'
                  ? 'bg-[#EEF2FF] text-[#3730A3] border-[#3730A3]/30'
                  : 'bg-white text-zinc-600 border-stone-200 hover:bg-stone-50'
              }`}
            >
              Paste Sheet URL
            </button>
          </div>

          {error && (
            <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-[#DC2626] flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {/* Google Connect Prompt (when reading Drive or URL without active token) */}
          {sourceMode !== 'active' && needsGoogleAuth && (
            <div className="p-4 rounded-lg bg-[#FAFAF9] border border-stone-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-0.5">
                <p className="text-xs font-semibold text-[#18181B]">Connect Google Sheets</p>
                <p className="text-[11px] text-zinc-600">
                  Grant access to list and read your spreadsheets so your updated test cases can be imported directly.
                </p>
              </div>
              <button
                type="button"
                disabled={connecting}
                onClick={handleConnectGoogle}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 min-h-[38px] text-xs font-semibold text-white bg-[#3730A3] hover:bg-[#312E81] rounded-lg disabled:opacity-50 cursor-pointer shrink-0"
              >
                {connecting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Link2 className="w-3.5 h-3.5" />}
                <span>{connecting ? 'Connecting...' : 'Connect Google Sheets'}</span>
              </button>
            </div>
          )}

          {/* Drive Browser */}
          {sourceMode === 'drive' && !needsGoogleAuth && (
            <div className="space-y-2.5">
              <div className="flex items-center gap-2">
                <div className="relative flex-1">
                  <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    value={driveSearch}
                    onChange={(e) => setDriveSearch(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        void loadDriveList(driveSearch);
                      }
                    }}
                    placeholder="Search spreadsheets by name..."
                    className="w-full pl-8 pr-3 py-2 text-xs bg-[#FAFAF9] border border-stone-200 rounded-lg focus:outline-none focus:bg-white focus:border-[#3730A3]"
                  />
                </div>
                <button
                  type="button"
                  disabled={loadingList}
                  onClick={() => void loadDriveList(driveSearch)}
                  className="inline-flex items-center gap-1 px-3 py-2 min-h-[36px] text-xs font-medium text-zinc-700 bg-white border border-stone-200 hover:bg-stone-50 rounded-lg cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${loadingList ? 'animate-spin' : ''}`} />
                  <span>Refresh</span>
                </button>
              </div>

              {loadingList ? (
                <div className="p-6 text-center text-xs text-zinc-500">
                  <Loader2 className="w-4 h-4 animate-spin inline mr-2" />
                  Loading your Google Sheets...
                </div>
              ) : recentSheets.length === 0 ? (
                <p className="text-xs text-zinc-500 p-3 bg-[#FAFAF9] rounded-lg border border-stone-200">
                  No matching spreadsheets found. Try another search term or paste a Sheet URL.
                </p>
              ) : (
                <div className="border border-stone-200 rounded-lg divide-y divide-stone-100 max-h-44 overflow-y-auto">
                  {recentSheets.map((file) => {
                    const isSelected = selectedMeta?.spreadsheetId === file.id;
                    return (
                      <button
                        key={file.id}
                        type="button"
                        onClick={() => void handleSelectSpreadsheetId(file.id)}
                        className={`w-full text-left px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs transition-colors cursor-pointer ${
                          isSelected ? 'bg-[#EEF2FF]/70' : 'hover:bg-stone-50'
                        }`}
                      >
                        <span className="font-medium text-[#18181B] truncate">{file.name}</span>
                        <span className="text-[11px] font-mono text-zinc-400 shrink-0">
                          {new Date(file.modifiedTime).toLocaleDateString()}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* URL Paste */}
          {sourceMode === 'url' && !needsGoogleAuth && (
            <form onSubmit={handleLoadFromUrl} className="flex flex-col sm:flex-row gap-2">
              <input
                value={urlInput}
                onChange={(e) => setUrlInput(e.target.value)}
                placeholder="https://docs.google.com/spreadsheets/d/..."
                className="flex-1 px-3 py-2 text-xs font-mono bg-[#FAFAF9] border border-stone-200 rounded-lg focus:outline-none focus:bg-white focus:border-[#3730A3]"
              />
              <button
                type="submit"
                disabled={loadingMeta}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 min-h-[38px] text-xs font-semibold text-white bg-[#3730A3] hover:bg-[#312E81] rounded-lg disabled:opacity-50 cursor-pointer shrink-0"
              >
                {loadingMeta && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>Load Sheet</span>
              </button>
            </form>
          )}

          {/* Tab Picker (for Drive / URL spreadsheets) */}
          {sourceMode !== 'active' && selectedMeta && (
            <div className="p-3 rounded-lg bg-[#FAFAF9] border border-stone-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="min-w-0 flex items-center gap-2">
                <span className="text-xs font-semibold text-[#18181B] truncate">
                  {selectedMeta.title}
                </span>
                <a
                  href={selectedMeta.spreadsheetUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[#3730A3] hover:underline shrink-0"
                  title="Open in Google Sheets"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <label htmlFor="gs-tab-select" className="text-[11px] font-medium text-zinc-600">
                  Tab
                </label>
                <select
                  id="gs-tab-select"
                  value={selectedTab}
                  disabled={loadingTab}
                  onChange={(e) => void inspectTab(selectedMeta, e.target.value)}
                  className="px-2.5 py-1.5 text-xs bg-white border border-stone-200 rounded-md"
                >
                  {selectedMeta.sheets.map((sh) => (
                    <option key={sh.sheetId} value={sh.title}>
                      {sh.title}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}

          {(loadingMeta || loadingTab) && (
            <div className="p-4 text-center text-xs text-zinc-500">
              <Loader2 className="w-4 h-4 animate-spin inline mr-2" />
              Reading worksheet rows...
            </div>
          )}

          {/* Parsed Import Preview */}
          {preview && !loadingTab && (
            <div className="p-4 rounded-xl bg-[#EEF2FF]/50 border border-[#3730A3]/20 space-y-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-semibold text-[#18181B]">
                  <CheckCircle2 className="w-4 h-4 text-[#10B981] shrink-0" />
                  <span>
                    Ready to import {preview.importedCases.length} test cases from &quot;{preview.sheetName}&quot;
                  </span>
                </div>
                <span className="text-[11px] font-mono text-zinc-500">
                  Header row #{preview.headerRowNumber} · Skipped empty: {preview.skippedEmptyRows}
                </span>
              </div>

              <p className="text-[11px] text-zinc-700">
                <span className="font-semibold">Matched columns:</span>{' '}
                {preview.detectedColumns.join(' · ')}
              </p>

              {preview.hasExecutionData && (
                <div className="p-2.5 rounded-lg bg-white border border-stone-200 flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono tabular-nums">
                  <span className="font-sans font-semibold text-[#18181B]">
                    Existing work detected ({preview.executedCount} rows):
                  </span>
                  <div className="flex flex-wrap items-center gap-2.5">
                    <span className="text-[#059669] font-semibold">Pass {preview.passCount}</span>
                    <span className="text-[#DC2626] font-semibold">Fail {preview.failCount}</span>
                    <span className="text-[#D97706] font-semibold">Blocked {preview.blockedCount}</span>
                    <span className="text-zinc-600">Skipped {preview.skippedCount}</span>
                  </div>
                </div>
              )}

              {preview.warnings.map((w, i) => (
                <p key={i} className="text-[11px] text-[#B45309] font-medium">
                  Note: {w}
                </p>
              ))}

              {/* Import Destination */}
              <div className="pt-2 border-t border-[#3730A3]/15 space-y-3">
                <div className="flex flex-wrap items-center gap-4 text-xs">
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="radio"
                      name="gs-target"
                      checked={targetMode === 'new_suite'}
                      onChange={() => setTargetMode('new_suite')}
                    />
                    <span className="font-medium">Create new suite</span>
                  </label>
                  {activeSuite && (
                    <>
                      <label className="inline-flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="radio"
                          name="gs-target"
                          checked={targetMode === 'append'}
                          onChange={() => setTargetMode('append')}
                        />
                        <span>Append to &quot;{activeSuite.name}&quot;</span>
                      </label>
                      <label className="inline-flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="radio"
                          name="gs-target"
                          checked={targetMode === 'replace'}
                          onChange={() => setTargetMode('replace')}
                        />
                        <span>Replace cases in &quot;{activeSuite.name}&quot;</span>
                      </label>
                    </>
                  )}
                </div>

                {targetMode === 'new_suite' && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div className="sm:col-span-2 space-y-1">
                      <label htmlFor="gs-suite-name" className="text-[11px] font-medium text-zinc-700">
                        New Suite Name *
                      </label>
                      <input
                        id="gs-suite-name"
                        value={suiteName}
                        onChange={(e) => setSuiteName(e.target.value)}
                        className="w-full px-3 py-1.5 text-xs bg-white border border-stone-200 rounded-lg"
                      />
                    </div>
                    <div className="space-y-1">
                      <label htmlFor="gs-module" className="text-[11px] font-medium text-zinc-700">
                        Module
                      </label>
                      <input
                        id="gs-module"
                        value={moduleName}
                        onChange={(e) => setModuleName(e.target.value)}
                        className="w-full px-3 py-1.5 text-xs bg-white border border-stone-200 rounded-lg"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div className="space-y-1">
                        <label htmlFor="gs-release" className="text-[11px] font-medium text-zinc-700">
                          Release Tag
                        </label>
                        <input
                          id="gs-release"
                          value={releaseTag}
                          onChange={(e) => setReleaseTag(e.target.value)}
                          className="w-full px-2.5 py-1.5 text-xs font-mono bg-white border border-stone-200 rounded-lg"
                        />
                      </div>
                      <div className="space-y-1">
                        <label htmlFor="gs-env" className="text-[11px] font-medium text-zinc-700">
                          Environment
                        </label>
                        <input
                          id="gs-env"
                          value={environment}
                          onChange={(e) => setEnvironment(e.target.value)}
                          className="w-full px-2.5 py-1.5 text-xs bg-white border border-stone-200 rounded-lg"
                        />
                      </div>
                    </div>
                  </div>
                )}

                {preview.hasExecutionData && (
                  <div className="space-y-1.5 text-xs">
                    <label className="inline-flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={createExecutionRun}
                        onChange={(e) => setCreateExecutionRun(e.target.checked)}
                      />
                      <span>
                        Also create an Execution Run with the Status &amp; Actual Results already in this sheet
                      </span>
                    </label>
                    {createExecutionRun && preview.failCount > 0 && (
                      <label className="flex items-center gap-2 cursor-pointer pl-5 text-zinc-700">
                        <input
                          type="checkbox"
                          checked={createDefectsForFailures}
                          onChange={(e) => setCreateDefectsForFailures(e.target.checked)}
                        />
                        <span>
                          Also log {preview.failCount} Failed row{preview.failCount === 1 ? '' : 's'} into the Defect Log
                        </span>
                      </label>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-stone-200 bg-[#FAFAF9] flex items-center justify-end gap-2 shrink-0">
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            className="px-4 py-2 min-h-[38px] text-xs font-medium text-zinc-700 bg-white border border-stone-200 rounded-lg hover:bg-stone-50 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={saving || !preview}
            onClick={handleConfirm}
            className="inline-flex items-center gap-1.5 px-4 py-2 min-h-[38px] text-xs font-semibold text-white bg-[#059669] hover:bg-[#047857] rounded-lg disabled:opacity-40 cursor-pointer"
          >
            {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            <span>
              {saving
                ? 'Importing...'
                : preview
                ? `Import ${preview.importedCases.length} Cases`
                : 'Import'}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}
