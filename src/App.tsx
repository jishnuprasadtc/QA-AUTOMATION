import { useCallback, useEffect, useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  RefreshCw,
  LogOut,
  AlertCircle,
  CheckCircle2,
  X,
  PanelLeft,
} from 'lucide-react';
import {
  clearAccessToken,
  getAccessToken,
  googleSignIn,
  initAuth,
  logout,
} from './lib/firebaseAuth';
import {
  fetchSheetValues,
  fetchSpreadsheetMeta,
  listRecentSpreadsheets,
  parseSpreadsheetId,
  WorkspaceAuthError,
  writeActualResultCell,
  writeSuggestionsToSheet,
  writeTestDataCell,
  writeUserStoryTestCasesToSheet,
} from './lib/googleWorkspace';
import {
  autoDetectColumnMapping,
  columnIndexToLetter,
  getCellByRole,
  inferNextTestIdPattern,
} from './lib/columnMapping';
import {
  requestExplainDevTestCase,
  requestFillTestData,
  requestMissingScenarios,
  requestPolishActualResult,
  requestRowReview,
  requestStoryPostSuggestion,
  requestUserStoryTestCases,
} from './lib/qaApi';
import type {
  ActualResultDraft,
  ColumnMapping,
  ColumnRole,
  CoverageAnalysisSummary,
  DevTestCaseExplanation,
  DriveSpreadsheet,
  FillTestDataDraft,
  MentorTab,
  QAReviewResult,
  SpreadsheetMeta,
  StagedStoryTestCase,
  StagedSuggestion,
  ToastNotice,
  WriteConfirmationPayload,
} from './types/qa';
import { AuthGate } from './components/AuthGate';
import { Sidebar } from './components/Sidebar';
import { TestCaseGrid } from './components/TestCaseGrid';
import { MentorPanel } from './components/MentorPanel';
import { WriteConfirmModal } from './components/WriteConfirmModal';
import { ActualResultModal } from './components/ActualResultModal';

const EMPTY_MAPPING: ColumnMapping = {
  testId: 0,
  description: 1,
  procedure: 2,
  testData: 3,
  expectedResult: 4,
  actualResult: 5,
  status: 6,
  newActual: 7,
  newStatus: 8,
  remark: 9,
};

export default function App() {
  // Auth state
  const [needsAuth, setNeedsAuth] = useState(true);
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [reauthPrompt, setReauthPrompt] = useState<string | null>(null);

  // Workspace layout state
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [mentorTab, setMentorTab] = useState<MentorTab>('review');
  const [isMentorExpanded, setIsMentorExpanded] = useState(false);
  const [isMentorMinimized, setIsMentorMinimized] = useState(false);

  // Recent spreadsheets & active sheet state
  const [recentSheets, setRecentSheets] = useState<DriveSpreadsheet[]>([]);
  const [recentSearch, setRecentSearch] = useState('');
  const [isLoadingRecent, setIsLoadingRecent] = useState(false);
  const [urlError, setUrlError] = useState<string | null>(null);

  const [activeSpreadsheet, setActiveSpreadsheet] = useState<SpreadsheetMeta | null>(null);
  const [activeTabTitle, setActiveTabTitle] = useState<string | null>(null);
  const [sheetRows, setSheetRows] = useState<string[][]>([]);
  const [isLoadingSheet, setIsLoadingSheet] = useState(false);
  const [columnMapping, setColumnMapping] = useState<ColumnMapping>(EMPTY_MAPPING);

  // Grid interaction state
  const [selectedRows, setSelectedRows] = useState<Set<number>>(new Set());
  const [activeRowIndex, setActiveRowIndex] = useState<number | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [syncedGreenCells, setSyncedGreenCells] = useState<Set<string>>(new Set());

  // Feature 1: Senior QA Review
  const [reviewResult, setReviewResult] = useState<QAReviewResult | null>(null);
  const [isReviewLoading, setIsReviewLoading] = useState(false);
  const [reviewError, setReviewError] = useState<string | null>(null);

  // Feature 2: Missing Scenarios Staging
  const [stagedSuggestions, setStagedSuggestions] = useState<StagedSuggestion[]>([]);
  const [suggestCoverageSummary, setSuggestCoverageSummary] =
    useState<CoverageAnalysisSummary | null>(null);
  const [isSuggestLoading, setIsSuggestLoading] = useState(false);
  const [suggestError, setSuggestError] = useState<string | null>(null);

  // Feature 3: Fill Test Data
  const [fillDraft, setFillDraft] = useState<FillTestDataDraft | null>(null);
  const [isFillLoading, setIsFillLoading] = useState(false);
  const [fillError, setFillError] = useState<string | null>(null);

  // Feature 4: Create Test Cases from User Story
  const [storyCases, setStoryCases] = useState<StagedStoryTestCase[]>([]);
  const [isStoryLoading, setIsStoryLoading] = useState(false);
  const [storyError, setStoryError] = useState<string | null>(null);
  const [isStorySuggesting, setIsStorySuggesting] = useState(false);
  const [storySuggestionNote, setStorySuggestionNote] = useState<string | null>(null);

  // Feature 5: Actual Result Editor Modal
  const [actualResultDraft, setActualResultDraft] = useState<ActualResultDraft | null>(null);

  // Feature 6: Developer Test Case & Description Explainer
  const [devExplanation, setDevExplanation] = useState<DevTestCaseExplanation | null>(null);
  const [isDevLoading, setIsDevLoading] = useState(false);
  const [devError, setDevError] = useState<string | null>(null);

  // Write confirmation modal & toasts
  const [writeConfirm, setWriteConfirm] = useState<WriteConfirmationPayload | null>(null);
  const [toasts, setToasts] = useState<ToastNotice[]>([]);

  const pushToast = useCallback((tone: ToastNotice['tone'], title: string, detail?: string) => {
    const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev, { id, tone, title, detail }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  const handleWorkspaceError = useCallback(
    (err: unknown, fallbackMessage: string) => {
      if (err instanceof WorkspaceAuthError) {
        clearAccessToken();
        setReauthPrompt(err.message);
        return;
      }
      const message = err instanceof Error ? err.message : fallbackMessage;
      pushToast('error', fallbackMessage, message);
    },
    [pushToast]
  );

  // Load recent spreadsheets from Drive
  const loadRecent = useCallback(
    async (query = '') => {
      const token = getAccessToken();
      if (!token) {
        setNeedsAuth(true);
        return;
      }
      setIsLoadingRecent(true);
      try {
        const files = await listRecentSpreadsheets(token, query);
        setRecentSheets(files);
      } catch (err) {
        handleWorkspaceError(err, 'Could not load recent Google Sheets');
      } finally {
        setIsLoadingRecent(false);
      }
    },
    [handleWorkspaceError]
  );

  // Initialize Firebase Auth listener
  useEffect(() => {
    const unsubscribe = initAuth(
      (authedUser) => {
        setUser(authedUser);
        setNeedsAuth(false);
        setReauthPrompt(null);
        setAuthReady(true);
      },
      () => {
        setNeedsAuth(true);
        setAuthReady(true);
      }
    );
    return unsubscribe;
  }, []);

  // Debounced recent sheet search when authenticated
  useEffect(() => {
    if (needsAuth || !getAccessToken()) return;
    const handle = setTimeout(() => {
      void loadRecent(recentSearch);
    }, 220);
    return () => clearTimeout(handle);
  }, [needsAuth, recentSearch, loadRecent]);

  // Sign in handler (defaults login_hint to jishnu@linways.com when useLoginHint=true)
  const handleSignIn = async (useLoginHint = true) => {
    setIsSigningIn(true);
    setAuthError(null);
    try {
      const result = await googleSignIn(useLoginHint);
      setUser(result.user);
      setNeedsAuth(false);
      setReauthPrompt(null);
      await loadRecent('');
    } catch (err: any) {
      const code = err?.code || '';
      if (code === 'auth/popup-closed-by-user') {
        setAuthError('Sign-in popup was closed before completing authentication.');
      } else {
        setAuthError(err?.message || 'Google sign-in failed. Please try again.');
      }
    } finally {
      setIsSigningIn(false);
    }
  };

  const handleSignOut = async () => {
    await logout();
    setUser(null);
    setNeedsAuth(true);
    setActiveSpreadsheet(null);
    setActiveTabTitle(null);
    setSheetRows([]);
    setRecentSheets([]);
    setSelectedRows(new Set());
    setActiveRowIndex(null);
    setReviewResult(null);
    setStagedSuggestions([]);
    setSuggestCoverageSummary(null);
    setStoryCases([]);
    setFillDraft(null);
  };

  // Load a specific tab inside a spreadsheet
  const loadTabData = useCallback(
    async (spreadsheetId: string, tabTitle: string) => {
      const token = getAccessToken();
      if (!token) {
        setReauthPrompt('Your Google session expired. Sign in again to read this sheet.');
        return;
      }
      setIsLoadingSheet(true);
      setActiveTabTitle(tabTitle);
      setSelectedRows(new Set());
      setActiveRowIndex(null);
      setFillDraft(null);
      try {
        const values = await fetchSheetValues(token, spreadsheetId, tabTitle);
        setSheetRows(values);
        setColumnMapping(autoDetectColumnMapping(values[0] || []));
      } catch (err) {
        handleWorkspaceError(err, `Failed to load tab "${tabTitle}"`);
      } finally {
        setIsLoadingSheet(false);
      }
    },
    [handleWorkspaceError]
  );

  // Open spreadsheet by URL or ID
  const handleOpenSpreadsheet = useCallback(
    async (idOrUrl: string) => {
      setUrlError(null);
      const parsedId = parseSpreadsheetId(idOrUrl);
      if (!parsedId) {
        setUrlError('Enter a valid Google Sheets URL or Spreadsheet ID.');
        return;
      }
      const token = getAccessToken();
      if (!token) {
        setReauthPrompt('Sign in with Google to open this spreadsheet.');
        return;
      }

      setIsLoadingSheet(true);
      try {
        const meta = await fetchSpreadsheetMeta(token, parsedId);
        setActiveSpreadsheet(meta);
        const firstTab = meta.sheets[0]?.title || null;
        if (firstTab) {
          await loadTabData(meta.spreadsheetId, firstTab);
        } else {
          setActiveTabTitle(null);
          setSheetRows([]);
        }
      } catch (err: any) {
        setIsLoadingSheet(false);
        if (err instanceof WorkspaceAuthError) {
          handleWorkspaceError(err, 'Session expired');
        } else {
          setUrlError(err?.message || 'Could not open spreadsheet. Check sharing permissions.');
        }
      }
    },
    [loadTabData, handleWorkspaceError]
  );

  const handleRefreshActiveTab = async () => {
    if (!activeSpreadsheet || !activeTabTitle) return;
    const token = getAccessToken();
    if (!token) {
      setReauthPrompt('Sign in again to refresh this spreadsheet.');
      return;
    }
    try {
      const meta = await fetchSpreadsheetMeta(token, activeSpreadsheet.spreadsheetId);
      setActiveSpreadsheet(meta);
      const tabStillExists = meta.sheets.some((s) => s.title === activeTabTitle);
      const targetTab = tabStillExists ? activeTabTitle : meta.sheets[0]?.title;
      if (targetTab) {
        await loadTabData(meta.spreadsheetId, targetTab);
      }
    } catch (err) {
      handleWorkspaceError(err, 'Could not refresh spreadsheet');
    }
  };

  // Row selection helpers
  const handleToggleRowSelect = (rowIndex: number) => {
    setSelectedRows((prev) => {
      const next = new Set(prev);
      if (next.has(rowIndex)) {
        next.delete(rowIndex);
      } else {
        next.add(rowIndex);
      }
      return next;
    });
  };

  const handleToggleSelectAllVisible = (visibleIndices: number[]) => {
    setSelectedRows((prev) => {
      const allSelected =
        visibleIndices.length > 0 && visibleIndices.every((idx) => prev.has(idx));
      const next = new Set(prev);
      if (allSelected) {
        visibleIndices.forEach((idx) => next.delete(idx));
      } else {
        visibleIndices.forEach((idx) => next.add(idx));
      }
      return next;
    });
  };

  // Column mapping controls
  const handleUpdateColumnMapping = (role: ColumnRole, colIndex: number | null) => {
    setColumnMapping((prev) => ({ ...prev, [role]: colIndex }));
  };

  const handleResetColumnMapping = () => {
    setColumnMapping(autoDetectColumnMapping(sheetRows[0] || []));
    pushToast('info', 'Column mapping reset to auto-detected headers');
  };

  const inferredPattern = useMemo(
    () => inferNextTestIdPattern(sheetRows, columnMapping.testId),
    [sheetRows, columnMapping.testId]
  );

  // ================= FEATURE 1: REVIEW SELECTED ROWS =================
  const handleRunReview = async () => {
    setMentorTab('review');
    setIsMentorMinimized(false);
    if (selectedRows.size === 0) return;

    setIsReviewLoading(true);
    setReviewError(null);
    try {
      const sortedIndices = Array.from(selectedRows).sort((a, b) => a - b);
      const rowsPayload = sortedIndices.map((rowNumber) => ({
        rowNumber,
        values: sheetRows[rowNumber - 1] || [],
      }));
      const result = await requestRowReview({
        headers: sheetRows[0] || [],
        rows: rowsPayload,
      });
      setReviewResult(result);
    } catch (err: any) {
      setReviewError(err?.message || 'Failed to review selected rows.');
    } finally {
      setIsReviewLoading(false);
    }
  };

  // ================= FEATURE 2: SUGGEST MISSING SCENARIOS (STAGING) =================
  const handleRunSuggest = async () => {
    if (!activeTabTitle || sheetRows.length === 0) return;
    setMentorTab('suggestions');
    setIsMentorMinimized(false);
    setIsSuggestLoading(true);
    setSuggestError(null);
    try {
      const { suggestions, coverageSummary } = await requestMissingScenarios({
        sheetTitle: activeTabTitle,
        rows: sheetRows.slice(0, 80),
      });
      setStagedSuggestions(suggestions);
      setSuggestCoverageSummary(coverageSummary);
      setIsMentorExpanded(true);
    } catch (err: any) {
      setSuggestError(err?.message || 'Failed to generate missing scenarios.');
    } finally {
      setIsSuggestLoading(false);
    }
  };

  const handleCommitSuggestions = () => {
    if (!activeSpreadsheet) return;
    const toWrite = stagedSuggestions.filter((s) => s.selected);
    if (toWrite.length === 0) return;

    const tabExists = activeSpreadsheet.sheets.some((s) => s.title === 'AI_Suggestions');

    setWriteConfirm({
      title: 'Write Missing Scenarios to AI_Suggestions?',
      description: tabExists
        ? `This will append ${toWrite.length} staged scenario${toWrite.length === 1 ? '' : 's'} to the existing "AI_Suggestions" tab.`
        : `This will create a new "AI_Suggestions" tab with a frozen amber header row (#FFF2CC) and write ${toWrite.length} staged scenario${toWrite.length === 1 ? '' : 's'}.`,
      spreadsheetTitle: activeSpreadsheet.title,
      targetTab: 'AI_Suggestions',
      targetSummary: `${toWrite.length} new row${toWrite.length === 1 ? '' : 's'} (Cols A–G)`,
      formattingSummary: 'Green fill (#C6EFCE) · Text wrap · Auto-resize columns',
      previewItems: toWrite.map((s) => `[${s.section || 'General'}] ${s.description}`),
      confirmLabel: `Write ${toWrite.length} Row${toWrite.length === 1 ? '' : 's'}`,
      onConfirm: async () => {
        const token = getAccessToken();
        if (!token) {
          setReauthPrompt('Your Google session expired. Sign in again to save your staged suggestions.');
          throw new Error('Google session expired. Please sign in again.');
        }
        const res = await writeSuggestionsToSheet(
          token,
          activeSpreadsheet.spreadsheetId,
          toWrite
        );
        // Refresh spreadsheet metadata and switch to AI_Suggestions so the tester sees the green rows
        const updatedMeta = await fetchSpreadsheetMeta(token, activeSpreadsheet.spreadsheetId);
        setActiveSpreadsheet(updatedMeta);
        await loadTabData(activeSpreadsheet.spreadsheetId, res.tabTitle);

        setSyncedGreenCells((prev) => {
          const next = new Set(prev);
          for (let r = res.startRow; r < res.startRow + res.rowsWritten; r++) {
            next.add(`${res.tabTitle}!ROW:${r}`);
          }
          return next;
        });

        pushToast(
          'success',
          `Added ${res.rowsWritten} scenarios to AI_Suggestions`,
          `Formatted in green (#C6EFCE) starting at Row ${res.startRow}.`
        );
      },
    });
  };

  // ================= FEATURE 3: FILL TEST DATA FOR SELECTED ROW =================
  const handleRunFillTestData = async () => {
    if (activeRowIndex === null || activeRowIndex < 2 || !activeTabTitle) return;
    setMentorTab('testdata');
    setIsMentorMinimized(false);
    setIsFillLoading(true);
    setFillError(null);

    const rowValues = sheetRows[activeRowIndex - 1] || [];
    const targetColIndex = columnMapping.testData ?? 3;
    const targetA1 = `${columnIndexToLetter(targetColIndex)}${activeRowIndex}`;

    const testId = getCellByRole(rowValues, columnMapping, 'testId');
    const description = getCellByRole(rowValues, columnMapping, 'description');
    const procedure = getCellByRole(rowValues, columnMapping, 'procedure');
    const currentTestData = rowValues[targetColIndex] ?? '';
    const expectedResult = getCellByRole(rowValues, columnMapping, 'expectedResult');

    try {
      const res = await requestFillTestData({
        testId,
        description,
        procedure,
        currentTestData,
        expectedResult,
      });
      setFillDraft({
        rowIndex: activeRowIndex,
        testId,
        description,
        procedure,
        expectedResult,
        currentTestData,
        generatedTestData: res.test_data,
        rationale: res.rationale,
        targetColIndex,
        targetA1,
      });
    } catch (err: any) {
      setFillError(err?.message || 'Failed to generate test data for this row.');
    } finally {
      setIsFillLoading(false);
    }
  };

  const handleCommitFillTestData = () => {
    if (!activeSpreadsheet || !activeTabTitle || !fillDraft) return;
    const activeTabMeta = activeSpreadsheet.sheets.find((s) => s.title === activeTabTitle);
    if (!activeTabMeta) return;

    setWriteConfirm({
      title: `Write Test Data to Cell ${fillDraft.targetA1}?`,
      description: `This will update cell ${fillDraft.targetA1} on tab "${activeTabTitle}" with the edited Test Data and highlight the cell in green.`,
      spreadsheetTitle: activeSpreadsheet.title,
      targetTab: activeTabTitle,
      targetSummary: `Cell ${fillDraft.targetA1} (Row ${fillDraft.rowIndex})`,
      formattingSummary: 'Green fill (#C6EFCE) · Text wrap',
      previewItems: fillDraft.generatedTestData
        .split('\n')
        .filter(Boolean)
        .slice(0, 6),
      confirmLabel: `Update ${fillDraft.targetA1}`,
      onConfirm: async () => {
        const token = getAccessToken();
        if (!token) {
          setReauthPrompt('Your Google session expired. Sign in again to write test data.');
          throw new Error('Google session expired. Please sign in again.');
        }

        await writeTestDataCell(
          token,
          activeSpreadsheet.spreadsheetId,
          activeTabMeta.sheetId,
          activeTabTitle,
          fillDraft.rowIndex,
          fillDraft.targetColIndex,
          fillDraft.generatedTestData
        );

        // Optimistically update local grid row and mark cell green
        setSheetRows((prev) =>
          prev.map((row, idx) => {
            if (idx !== fillDraft.rowIndex - 1) return row;
            const copy = [...row];
            while (copy.length <= fillDraft.targetColIndex) copy.push('');
            copy[fillDraft.targetColIndex] = fillDraft.generatedTestData;
            return copy;
          })
        );
        setSyncedGreenCells((prev) => {
          const next = new Set(prev);
          next.add(`${activeTabTitle}!${fillDraft.targetA1}`);
          return next;
        });

        pushToast(
          'success',
          `Updated ${activeTabTitle}!${fillDraft.targetA1}`,
          'Test Data written and highlighted in green (#C6EFCE).'
        );
      },
    });
  };

  // ================= FEATURE 4: CREATE TEST CASES FROM USER STORY =================
  const handleGenerateFromStory = async (params: {
    userStory: string;
    acceptanceCriteria: string;
    moduleName: string;
    idPrefix: string;
    startNumber: number;
    coverageAreas: string[];
    countMode: 'auto' | 'custom';
    count?: number;
  }) => {
    setIsStoryLoading(true);
    setStoryError(null);
    setStorySuggestionNote(null);
    try {
      const cases = await requestUserStoryTestCases({
        ...params,
        existingHeaders: sheetRows[0] || [],
      });
      setStoryCases(cases);
      setIsMentorExpanded(true);
      pushToast(
        'info',
        `Generated ${cases.length} test case${cases.length === 1 ? '' : 's'}`,
        'Review, give suggestions, export CSV/PDF, or save to Google Sheets.'
      );
    } catch (err: any) {
      setStoryError(err?.message || 'Failed to generate test cases from user story.');
    } finally {
      setIsStoryLoading(false);
    }
  };

  const handleApplyStorySuggestion = async (params: {
    userStory: string;
    acceptanceCriteria: string;
    moduleName: string;
    idPrefix: string;
    userSuggestion: string;
    mode: 'append' | 'refine';
  }) => {
    if (storyCases.length === 0) return;
    setIsStorySuggesting(true);
    setStoryError(null);
    try {
      const nextNum = inferredPattern.nextNumber + storyCases.length;
      const result = await requestStoryPostSuggestion({
        userStory: params.userStory,
        acceptanceCriteria: params.acceptanceCriteria,
        moduleName: params.moduleName,
        idPrefix: params.idPrefix,
        nextNumber: nextNum,
        existingCases: storyCases,
        userSuggestion: params.userSuggestion,
        mode: params.mode,
      });

      if (params.mode === 'refine') {
        setStoryCases(result.testCases);
        setStorySuggestionNote(
          result.summary || `Refined suite to ${result.testCases.length} test cases.`
        );
      } else {
        setStoryCases((prev) => [...prev, ...result.testCases]);
        setStorySuggestionNote(
          result.summary ||
            `Added ${result.testCases.length} suggested test case${result.testCases.length === 1 ? '' : 's'}.`
        );
      }
    } catch (err: any) {
      setStoryError(err?.message || 'Could not apply suggestion to test cases.');
    } finally {
      setIsStorySuggesting(false);
    }
  };

  const handleCommitStoryCases = (
    destination: 'active' | 'new_tab',
    customTabTitle: string
  ) => {
    if (!activeSpreadsheet) return;
    const toWrite = storyCases.filter((tc) => tc.selected);
    if (toWrite.length === 0) return;

    const targetTabName =
      destination === 'active'
        ? activeTabTitle || ''
        : customTabTitle.trim() || 'User_Story_Test_Cases';

    if (!targetTabName) return;

    const activeTabMeta = activeSpreadsheet.sheets.find((s) => s.title === activeTabTitle);
    const customTabExists = activeSpreadsheet.sheets.some((s) => s.title === targetTabName);

    setWriteConfirm({
      title: `Save ${toWrite.length} User Story Test Cases?`,
      description:
        destination === 'active'
          ? `This will append ${toWrite.length} test cases into "${targetTabName}" mapped to your active column layout.`
          : customTabExists
          ? `This will append ${toWrite.length} test cases into the existing tab "${targetTabName}".`
          : `This will create a new tab "${targetTabName}" with a frozen amber header row (#FFF2CC) and write ${toWrite.length} test cases.`,
      spreadsheetTitle: activeSpreadsheet.title,
      targetTab: targetTabName,
      targetSummary: `${toWrite.length} new row${toWrite.length === 1 ? '' : 's'}`,
      formattingSummary: 'Green fill (#C6EFCE) · Text wrap · Auto-resize',
      previewItems: toWrite.map((tc) => `${tc.test_id} — ${tc.description}`),
      confirmLabel: `Save ${toWrite.length} Test Case${toWrite.length === 1 ? '' : 's'}`,
      onConfirm: async () => {
        const token = getAccessToken();
        if (!token) {
          setReauthPrompt('Your Google session expired. Sign in again to save your test cases.');
          throw new Error('Google session expired. Please sign in again.');
        }

        const res = await writeUserStoryTestCasesToSheet(
          token,
          activeSpreadsheet.spreadsheetId,
          toWrite,
          destination === 'active' && activeTabMeta
            ? {
                mode: 'active',
                sheetId: activeTabMeta.sheetId,
                sheetTitle: activeTabMeta.title,
                existingRowCount: sheetRows.length,
                totalColumns: (sheetRows[0] || []).length,
                mapping: columnMapping,
              }
            : {
                mode: 'new_tab',
                tabTitle: targetTabName,
              }
        );

        const updatedMeta = await fetchSpreadsheetMeta(token, activeSpreadsheet.spreadsheetId);
        setActiveSpreadsheet(updatedMeta);
        await loadTabData(activeSpreadsheet.spreadsheetId, res.tabTitle);

        setSyncedGreenCells((prev) => {
          const next = new Set(prev);
          for (let r = res.startRow; r < res.startRow + res.rowsWritten; r++) {
            next.add(`${res.tabTitle}!ROW:${r}`);
          }
          return next;
        });

        pushToast(
          'success',
          `Saved ${res.rowsWritten} test cases to "${res.tabTitle}"`,
          `Written starting at Row ${res.startRow} with green (#C6EFCE) formatting.`
        );
      },
    });
  };

  // ================= FEATURE 5: ENTER / CORRECT ACTUAL RESULT =================
  const handleOpenActualResultEditor = (rowIndex: number) => {
    if (rowIndex < 2 || !activeTabTitle) return;
    const rowValues = sheetRows[rowIndex - 1] || [];
    const targetColIndex = columnMapping.actualResult ?? 5;
    const targetA1 = `${columnIndexToLetter(targetColIndex)}${rowIndex}`;
    const statusColIndex = columnMapping.status;
    const statusA1 =
      statusColIndex !== null ? `${columnIndexToLetter(statusColIndex)}${rowIndex}` : null;
    const currentActualResult = rowValues[targetColIndex] ?? '';
    const currentStatus =
      statusColIndex !== null ? (rowValues[statusColIndex] ?? '').trim() : '';

    setActualResultDraft({
      rowIndex,
      testId: getCellByRole(rowValues, columnMapping, 'testId'),
      description: getCellByRole(rowValues, columnMapping, 'description'),
      expectedResult: getCellByRole(rowValues, columnMapping, 'expectedResult'),
      currentActualResult,
      editedActualResult: currentActualResult,
      targetColIndex,
      targetA1,
      statusColIndex,
      statusA1,
      currentStatus,
      editedStatus: currentStatus || 'Pass',
      updateStatusToo: false,
      correctionNote: null,
    });
  };

  const handlePolishActualResultModal = async () => {
    if (!actualResultDraft) return;
    const res = await requestPolishActualResult({
      testId: actualResultDraft.testId,
      description: actualResultDraft.description,
      expectedResult: actualResultDraft.expectedResult,
      rawActualResult: actualResultDraft.editedActualResult,
    });

    setActualResultDraft((prev) =>
      prev
        ? {
            ...prev,
            editedActualResult: res.correctedActualResult || prev.editedActualResult,
            editedStatus: res.suggestedStatus || prev.editedStatus,
            updateStatusToo: prev.statusColIndex !== null,
            correctionNote: res.note
              ? `${res.note} (Suggested status: ${res.suggestedStatus})`
              : `Suggested status: ${res.suggestedStatus}`,
          }
        : null
    );
  };

  const handleCommitActualResult = () => {
    if (!activeSpreadsheet || !activeTabTitle || !actualResultDraft) return;
    const activeTabMeta = activeSpreadsheet.sheets.find((s) => s.title === activeTabTitle);
    if (!activeTabMeta) return;

    const draftSnapshot = actualResultDraft;
    const statusPayload =
      draftSnapshot.updateStatusToo && draftSnapshot.statusColIndex !== null
        ? { colIndex: draftSnapshot.statusColIndex, value: draftSnapshot.editedStatus }
        : null;

    setWriteConfirm({
      title: `Save Actual Result to ${draftSnapshot.targetA1}?`,
      description: statusPayload && draftSnapshot.statusA1
        ? `This will update Actual Result (${draftSnapshot.targetA1}) and Status (${draftSnapshot.statusA1} → ${statusPayload.value}) on tab "${activeTabTitle}".`
        : `This will update Actual Result in cell ${draftSnapshot.targetA1} on tab "${activeTabTitle}".`,
      spreadsheetTitle: activeSpreadsheet.title,
      targetTab: activeTabTitle,
      targetSummary: statusPayload && draftSnapshot.statusA1
        ? `Cells ${draftSnapshot.targetA1} & ${draftSnapshot.statusA1}`
        : `Cell ${draftSnapshot.targetA1}`,
      formattingSummary: 'Green fill (#C6EFCE) · Text wrap',
      previewItems: [
        `Actual Result: ${draftSnapshot.editedActualResult || '(cleared)'}`,
        ...(statusPayload ? [`Status: ${statusPayload.value}`] : []),
      ],
      confirmLabel: `Save ${draftSnapshot.targetA1}`,
      onConfirm: async () => {
        const token = getAccessToken();
        if (!token) {
          setReauthPrompt('Your Google session expired. Sign in again to save Actual Result.');
          throw new Error('Google session expired. Please sign in again.');
        }

        await writeActualResultCell(
          token,
          activeSpreadsheet.spreadsheetId,
          activeTabMeta.sheetId,
          activeTabTitle,
          draftSnapshot.rowIndex,
          draftSnapshot.targetColIndex,
          draftSnapshot.editedActualResult,
          statusPayload
        );

        setSheetRows((prev) =>
          prev.map((row, idx) => {
            if (idx !== draftSnapshot.rowIndex - 1) return row;
            const copy = [...row];
            const maxIdx = Math.max(
              draftSnapshot.targetColIndex,
              statusPayload ? statusPayload.colIndex : 0
            );
            while (copy.length <= maxIdx) copy.push('');
            copy[draftSnapshot.targetColIndex] = draftSnapshot.editedActualResult;
            if (statusPayload) {
              copy[statusPayload.colIndex] = statusPayload.value;
            }
            return copy;
          })
        );

        setSyncedGreenCells((prev) => {
          const next = new Set(prev);
          next.add(`${activeTabTitle}!${draftSnapshot.targetA1}`);
          if (statusPayload && draftSnapshot.statusA1) {
            next.add(`${activeTabTitle}!${draftSnapshot.statusA1}`);
          }
          return next;
        });

        setActualResultDraft(null);
        pushToast(
          'success',
          `Saved Actual Result to ${activeTabTitle}!${draftSnapshot.targetA1}`,
          statusPayload ? `Status updated to "${statusPayload.value}".` : undefined
        );
      },
    });
  };

  const handlePolishStagedActualResult = async (
    source: 'story' | 'dev',
    tc: StagedStoryTestCase
  ) => {
    try {
      const res = await requestPolishActualResult({
        testId: tc.test_id,
        description: tc.description,
        expectedResult: tc.expected_result,
        rawActualResult: tc.actual_result,
      });

      if (source === 'story') {
        setStoryCases((prev) =>
          prev.map((item) =>
            item.localId === tc.localId
              ? { ...item, actual_result: res.correctedActualResult }
              : item
          )
        );
      } else {
        setDevExplanation((prev) =>
          prev
            ? {
                ...prev,
                testCases: prev.testCases.map((item) =>
                  item.localId === tc.localId
                    ? { ...item, actual_result: res.correctedActualResult }
                    : item
                ),
              }
            : null
        );
      }

      pushToast(
        'info',
        `Corrected Actual Result for ${tc.test_id}`,
        res.note ? `${res.note} (Suggested: ${res.suggestedStatus})` : undefined
      );
    } catch (err: any) {
      pushToast('error', 'Could not correct Actual Result', err?.message);
    }
  };

  // ================= FEATURE 6: DEVELOPER TEST CASE & DESCRIPTION EXPLAINER =================
  const handleExplainDevTestCase = async (params: {
    devTestCase: string;
    devDescription: string;
    moduleName: string;
    idPrefix: string;
    startNumber: number;
  }) => {
    setIsDevLoading(true);
    setDevError(null);
    try {
      const result = await requestExplainDevTestCase({
        ...params,
        existingHeaders: sheetRows[0] || [],
      });
      setDevExplanation(result);
      setIsMentorExpanded(true);
    } catch (err: any) {
      setDevError(err?.message || 'Failed to explain developer test case.');
    } finally {
      setIsDevLoading(false);
    }
  };

  const handleCommitDevCases = (
    destination: 'active' | 'new_tab',
    customTabTitle: string
  ) => {
    if (!activeSpreadsheet || !devExplanation) return;
    const toWrite = devExplanation.testCases.filter((tc) => tc.selected);
    if (toWrite.length === 0) return;

    const targetTabName =
      destination === 'active'
        ? activeTabTitle || ''
        : customTabTitle.trim() || 'Dev_Handoff_Test_Cases';

    if (!targetTabName) return;

    const activeTabMeta = activeSpreadsheet.sheets.find((s) => s.title === activeTabTitle);
    const customTabExists = activeSpreadsheet.sheets.some((s) => s.title === targetTabName);

    setWriteConfirm({
      title: `Save ${toWrite.length} Developer Handoff Test Case${toWrite.length === 1 ? '' : 's'}?`,
      description:
        destination === 'active'
          ? `This will append ${toWrite.length} structured test case${toWrite.length === 1 ? '' : 's'} into "${targetTabName}" mapped to your active columns.`
          : customTabExists
          ? `This will append ${toWrite.length} test case${toWrite.length === 1 ? '' : 's'} into "${targetTabName}".`
          : `This will create a new tab "${targetTabName}" with a frozen amber header (#FFF2CC) and write ${toWrite.length} test case${toWrite.length === 1 ? '' : 's'}.`,
      spreadsheetTitle: activeSpreadsheet.title,
      targetTab: targetTabName,
      targetSummary: `${toWrite.length} new row${toWrite.length === 1 ? '' : 's'}`,
      formattingSummary: 'Green fill (#C6EFCE) · Text wrap · Auto-resize',
      previewItems: toWrite.map((tc) => `${tc.test_id} — ${tc.description}`),
      confirmLabel: `Save ${toWrite.length} Test Case${toWrite.length === 1 ? '' : 's'}`,
      onConfirm: async () => {
        const token = getAccessToken();
        if (!token) {
          setReauthPrompt('Your Google session expired. Sign in again to save test cases.');
          throw new Error('Google session expired. Please sign in again.');
        }

        const res = await writeUserStoryTestCasesToSheet(
          token,
          activeSpreadsheet.spreadsheetId,
          toWrite,
          destination === 'active' && activeTabMeta
            ? {
                mode: 'active',
                sheetId: activeTabMeta.sheetId,
                sheetTitle: activeTabMeta.title,
                existingRowCount: sheetRows.length,
                totalColumns: (sheetRows[0] || []).length,
                mapping: columnMapping,
              }
            : {
                mode: 'new_tab',
                tabTitle: targetTabName,
              }
        );

        const updatedMeta = await fetchSpreadsheetMeta(token, activeSpreadsheet.spreadsheetId);
        setActiveSpreadsheet(updatedMeta);
        await loadTabData(activeSpreadsheet.spreadsheetId, res.tabTitle);

        setSyncedGreenCells((prev) => {
          const next = new Set(prev);
          for (let r = res.startRow; r < res.startRow + res.rowsWritten; r++) {
            next.add(`${res.tabTitle}!ROW:${r}`);
          }
          return next;
        });

        pushToast(
          'success',
          `Saved ${res.rowsWritten} dev handoff test cases to "${res.tabTitle}"`,
          `Written starting at Row ${res.startRow} with green (#C6EFCE) formatting.`
        );
      },
    });
  };

  if (!authReady) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="text-sm text-slate-500">Initializing QA AI Mentor...</div>
      </div>
    );
  }

  if (needsAuth) {
    return (
      <AuthGate
        onSignIn={handleSignIn}
        isSigningIn={isSigningIn}
        error={authError}
      />
    );
  }

  return (
    <div className="h-screen flex flex-col bg-slate-50 text-slate-900 overflow-hidden">
      {/* Top Bar Contract: 3 clean zones */}
      <header className="h-14 shrink-0 bg-white border-b border-slate-200 px-4 flex items-center justify-between gap-6">
        {/* Zone 1: Brand + Breadcrumb */}
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={() => setSidebarOpen((v) => !v)}
            title={sidebarOpen ? 'Hide sidebar' : 'Show sidebar'}
            className="p-1.5 text-slate-500 hover:text-slate-900 rounded-md hover:bg-slate-100 transition-colors cursor-pointer shrink-0"
          >
            <PanelLeft className="w-4 h-4" />
          </button>

          <span className="font-display text-sm font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
            QA AI Mentor
          </span>

          {activeSpreadsheet && (
            <>
              <span className="text-slate-300 shrink-0">/</span>
              <span className="text-xs font-medium text-slate-700 truncate max-w-[200px]">
                {activeSpreadsheet.title}
              </span>
            </>
          )}

          {activeTabTitle && (
            <>
              <span className="text-slate-300 shrink-0">/</span>
              <span className="text-xs font-mono text-slate-500 truncate max-w-[150px]">
                {activeTabTitle}
              </span>
            </>
          )}
        </div>

        {/* Zone 2: Clean single-line workflow links (5 links) */}
        <nav className="hidden lg:flex items-center gap-5 text-xs font-medium text-slate-600">
          {(
            [
              ['review', 'Review Rows'],
              ['story', 'User Story'],
              ['devhandoff', 'Dev Handoff'],
              ['suggestions', 'Missing Scenarios'],
              ['testdata', 'Fill Test Data'],
            ] as Array<[MentorTab, string]>
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => {
                setMentorTab(id);
                setIsMentorMinimized(false);
              }}
              className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                mentorTab === id && !isMentorMinimized
                  ? 'border-slate-900 text-slate-900 font-semibold'
                  : 'border-transparent hover:text-slate-900'
              }`}
            >
              {label}
            </button>
          ))}
        </nav>

        {/* Zone 3: Refresh + User session */}
        <div className="flex items-center gap-3 shrink-0">
          {activeSpreadsheet && (
            <button
              type="button"
              onClick={handleRefreshActiveTab}
              disabled={isLoadingSheet}
              title="Refresh active tab from Google Sheets"
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 transition-colors cursor-pointer disabled:opacity-40 whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isLoadingSheet ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">Sync Sheet</span>
            </button>
          )}

          <div className="hidden md:block text-right">
            <div className="text-xs font-medium text-slate-800 max-w-[170px] truncate">
              {user?.email || user?.displayName}
            </div>
          </div>

          <button
            type="button"
            onClick={handleSignOut}
            title="Sign out"
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Sign Out</span>
          </button>
        </div>
      </header>

      {/* Non-destructive Re-Auth Banner (preserves unsaved staged edits on token expiry) */}
      {reauthPrompt && (
        <div className="px-4 py-2.5 bg-amber-50 border-b border-amber-200 flex items-center justify-between gap-4 text-xs text-amber-950 shrink-0">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-amber-700 shrink-0" />
            <span>{reauthPrompt} Your staged edits are preserved.</span>
          </div>
          <button
            type="button"
            onClick={() => handleSignIn(true)}
            disabled={isSigningIn}
            className="px-3 py-1 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 cursor-pointer whitespace-nowrap shrink-0"
          >
            {isSigningIn ? 'Reconnecting...' : 'Reconnect Google'}
          </button>
        </div>
      )}

      {/* Main 3-Pane Workspace */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        {sidebarOpen && (
          <Sidebar
            recentSheets={recentSheets}
            isLoadingRecent={isLoadingRecent}
            recentSearch={recentSearch}
            onRecentSearchChange={setRecentSearch}
            onRefreshRecent={() => void loadRecent(recentSearch)}
            onOpenSpreadsheetId={(id) => void handleOpenSpreadsheet(id)}
            activeSpreadsheet={activeSpreadsheet}
            activeTabTitle={activeTabTitle}
            onSelectTab={(tab) => {
              if (activeSpreadsheet) {
                void loadTabData(activeSpreadsheet.spreadsheetId, tab);
              }
            }}
            headers={sheetRows[0] || []}
            columnMapping={columnMapping}
            onUpdateColumnMapping={handleUpdateColumnMapping}
            onResetColumnMapping={handleResetColumnMapping}
            urlError={urlError}
          />
        )}

        <TestCaseGrid
          sheetTitle={activeTabTitle}
          rows={sheetRows}
          isLoading={isLoadingSheet}
          columnMapping={columnMapping}
          selectedRows={selectedRows}
          activeRowIndex={activeRowIndex}
          syncedGreenCells={syncedGreenCells}
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          statusFilter={statusFilter}
          onStatusFilterChange={setStatusFilter}
          onToggleRowSelect={handleToggleRowSelect}
          onToggleSelectAllVisible={handleToggleSelectAllVisible}
          onSetActiveRow={(idx) => setActiveRowIndex(idx)}
          onTriggerReview={() => void handleRunReview()}
          onTriggerFillTestData={() => void handleRunFillTestData()}
          onEditActualResult={(rowIdx) => handleOpenActualResultEditor(rowIdx)}
          onTriggerSuggest={() => void handleRunSuggest()}
          onOpenUserStory={() => {
            setMentorTab('story');
            setIsMentorMinimized(false);
          }}
          isBusyAction={
            isReviewLoading || isSuggestLoading || isFillLoading || isStoryLoading || isDevLoading
          }
        />

        <MentorPanel
          activeTab={mentorTab}
          onTabChange={setMentorTab}
          isExpanded={isMentorExpanded}
          onToggleExpand={() => setIsMentorExpanded((v) => !v)}
          isMinimized={isMentorMinimized}
          onToggleMinimize={() => setIsMentorMinimized((v) => !v)}
          activeSheetTitle={activeTabTitle}
          selectedRowCount={selectedRows.size}
          activeRowIndex={activeRowIndex}
          reviewResult={reviewResult}
          isReviewLoading={isReviewLoading}
          reviewError={reviewError}
          onRunReview={() => void handleRunReview()}
          stagedSuggestions={stagedSuggestions}
          suggestCoverageSummary={suggestCoverageSummary}
          existingRowCount={Math.max(0, sheetRows.length - 1)}
          isSuggestLoading={isSuggestLoading}
          suggestError={suggestError}
          onRunSuggest={() => void handleRunSuggest()}
          onUpdateSuggestion={(localId, patch) =>
            setStagedSuggestions((prev) =>
              prev.map((item) => (item.localId === localId ? { ...item, ...patch } : item))
            )
          }
          onRemoveSuggestion={(localId) =>
            setStagedSuggestions((prev) => prev.filter((item) => item.localId !== localId))
          }
          onAddBlankSuggestion={() =>
            setStagedSuggestions((prev) => [
              ...prev,
              {
                localId: `sugg-custom-${Date.now()}`,
                selected: true,
                case_type: 'negative',
                section: '',
                description: 'Verify that ',
                procedure: '1. ',
                test_data: '',
                expected_result: '',
                qa_mentor_tip: '',
              },
            ])
          }
          onCommitSuggestions={handleCommitSuggestions}
          fillDraft={fillDraft}
          isFillLoading={isFillLoading}
          fillError={fillError}
          onRunFillTestData={() => void handleRunFillTestData()}
          onUpdateFillDraftText={(text) =>
            setFillDraft((prev) => (prev ? { ...prev, generatedTestData: text } : null))
          }
          onCommitFillTestData={handleCommitFillTestData}
          storyCases={storyCases}
          isStoryLoading={isStoryLoading}
          storyError={storyError}
          isStorySuggesting={isStorySuggesting}
          storySuggestionNote={storySuggestionNote}
          defaultIdPrefix={inferredPattern.prefix}
          defaultStartNumber={inferredPattern.nextNumber}
          onGenerateFromStory={(params) => void handleGenerateFromStory(params)}
          onApplyStorySuggestion={(params) => void handleApplyStorySuggestion(params)}
          onUpdateStoryCase={(localId, patch) =>
            setStoryCases((prev) =>
              prev.map((item) => (item.localId === localId ? { ...item, ...patch } : item))
            )
          }
          onRemoveStoryCase={(localId) =>
            setStoryCases((prev) => prev.filter((item) => item.localId !== localId))
          }
          onAddBlankStoryCase={() =>
            setStoryCases((prev) => [
              ...prev,
              {
                localId: `story-custom-${Date.now()}`,
                selected: true,
                test_id: `${inferredPattern.prefix}${String(inferredPattern.nextNumber + prev.length).padStart(3, '0')}`,
                section: '',
                description: 'Verify that ',
                procedure: '1. ',
                test_data: '',
                expected_result: '',
                actual_result: '',
                category: 'Basic Functionality',
                priority: 'Medium',
                qa_mentor_tip: '',
              },
            ])
          }
          onCommitStoryCases={handleCommitStoryCases}
          onPolishStagedActualResult={handlePolishStagedActualResult}
          devExplanation={devExplanation}
          isDevLoading={isDevLoading}
          devError={devError}
          onExplainDevTestCase={(params) => void handleExplainDevTestCase(params)}
          onUpdateDevCase={(localId, patch) =>
            setDevExplanation((prev) =>
              prev
                ? {
                    ...prev,
                    testCases: prev.testCases.map((item) =>
                      item.localId === localId ? { ...item, ...patch } : item
                    ),
                  }
                : null
            )
          }
          onRemoveDevCase={(localId) =>
            setDevExplanation((prev) =>
              prev
                ? {
                    ...prev,
                    testCases: prev.testCases.filter((item) => item.localId !== localId),
                  }
                : null
            )
          }
          onAddBlankDevCase={() =>
            setDevExplanation((prev) =>
              prev
                ? {
                    ...prev,
                    testCases: [
                      ...prev.testCases,
                      {
                        localId: `dev-custom-${Date.now()}`,
                        selected: true,
                        test_id: `${inferredPattern.prefix}${String(inferredPattern.nextNumber + prev.testCases.length).padStart(3, '0')}`,
                        section: '',
                        description: 'Verify that ',
                        procedure: '1. ',
                        test_data: '',
                        expected_result: '',
                        actual_result: '',
                        category: 'Basic Functionality',
                        priority: 'Medium',
                        qa_mentor_tip: '',
                      },
                    ],
                  }
                : null
            )
          }
          onCommitDevCases={handleCommitDevCases}
        />
      </div>

      {/* Actual Result Entry & AI Correction Modal */}
      <ActualResultModal
        draft={actualResultDraft}
        sheetTitle={activeTabTitle}
        onChange={(patch) =>
          setActualResultDraft((prev) => (prev ? { ...prev, ...patch } : null))
        }
        onPolishWithAI={handlePolishActualResultModal}
        onSaveToSheet={handleCommitActualResult}
        onClose={() => setActualResultDraft(null)}
      />

      {/* Mandatory Write Confirmation Modal */}
      <WriteConfirmModal
        payload={writeConfirm}
        onClose={() => setWriteConfirm(null)}
      />

      {/* Toast Notifications */}
      {toasts.length > 0 && (
        <div
          aria-live="polite"
          className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 max-w-sm"
        >
          {toasts.map((t) => (
            <div
              key={t.id}
              className={`px-4 py-3 rounded-lg border shadow-md bg-white flex items-start gap-2.5 text-xs ${
                t.tone === 'error'
                  ? 'border-red-200 text-red-900'
                  : t.tone === 'success'
                  ? 'border-emerald-200 text-slate-900'
                  : 'border-slate-200 text-slate-800'
              }`}
            >
              {t.tone === 'error' ? (
                <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
              ) : (
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              )}
              <div className="flex-1 min-w-0">
                <p className="font-medium">{t.title}</p>
                {t.detail && <p className="text-slate-600 mt-0.5">{t.detail}</p>}
              </div>
              <button
                type="button"
                onClick={() => setToasts((prev) => prev.filter((item) => item.id !== t.id))}
                aria-label="Dismiss notification"
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
