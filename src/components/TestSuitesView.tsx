import { useCallback, useEffect, useState } from 'react';
import {
  BarChart3,
  Bug,
  ClipboardList,
  ExternalLink,
  PlayCircle,
  Users,
  X,
} from 'lucide-react';
import type {
  DefectRecord,
  DefectStatus,
  SpreadsheetMeta,
  SuiteSignOffStatus,
  SuiteTestCase,
  TestRunCaseResult,
  TestRunRecord,
  TestSuiteDashboardSummary,
  TestSuiteRecord,
} from '../types/qa';
import {
  loadAllUsersFromFirestore,
  type FirestoreUserTableRow,
} from '../lib/firestoreStore';
import {
  computeTestSuiteDashboardSummary,
  deleteDefectFromFirestore,
  deleteTestRunFromFirestore,
  deleteTestSuiteFromFirestore,
  loadDefectsFromFirestore,
  loadTestRunsFromFirestore,
  loadTestSuitesFromFirestore,
  saveDefectInFirestore,
  saveTestRunInFirestore,
  saveTestSuiteInFirestore,
  updateDefectStatusInFirestore,
  updateSuiteSeniorReviewInFirestore,
} from '../lib/testSuitesStore';
import { SuitesTab } from './testsuites/SuitesTab';
import { RunnerTab } from './testsuites/RunnerTab';
import { DefectsTab, ReleaseSummaryTab } from './testsuites/SummaryDefectsTabs';
import {
  GoogleSheetImportModal,
  type SheetImportConfirmOptions,
} from './testsuites/GoogleSheetImportModal';
import { getAccessToken, googleSignIn } from '../lib/firebaseAuth';
import {
  exportSuiteOrRunToGoogleSheet,
  WorkspaceAuthError,
} from '../lib/googleWorkspace';
import { buildRunResultsFromPreview } from '../lib/testCaseImport';

type SubTab = 'suites' | 'runner' | 'summary' | 'defects';

interface NoticeState {
  tone: 'success' | 'error' | 'info';
  message: string;
  link?: { label: string; url: string };
}

interface TestSuitesViewProps {
  firebaseUid: string | null;
  isAdminUser: boolean;
  userName: string;
  activeSpreadsheet?: SpreadsheetMeta | null;
  activeTabTitle?: string | null;
  activeSheetRows?: string[][];
  onSummaryChange?: (summary: TestSuiteDashboardSummary) => void;
}

export function TestSuitesView({
  firebaseUid,
  isAdminUser,
  userName,
  activeSpreadsheet = null,
  activeTabTitle = null,
  activeSheetRows = [],
  onSummaryChange,
}: TestSuitesViewProps) {
  const [subTab, setSubTab] = useState<SubTab>('suites');
  const [members, setMembers] = useState<FirestoreUserTableRow[]>([]);
  const [targetUid, setTargetUid] = useState<string>(firebaseUid || '');
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<NoticeState | null>(null);
  const [gsImportOpen, setGsImportOpen] = useState(false);

  const [suites, setSuites] = useState<TestSuiteRecord[]>([]);
  const [runs, setRuns] = useState<TestRunRecord[]>([]);
  const [defects, setDefects] = useState<DefectRecord[]>([]);
  const [selectedSuiteId, setSelectedSuiteId] = useState<string | null>(null);
  const [activeRunId, setActiveRunId] = useState<string | null>(null);
  const [prefillDefect, setPrefillDefect] = useState<Omit<DefectRecord, 'ownerId' | 'createdAt' | 'updatedAt'> | null>(null);
  const [pendingLinkTarget, setPendingLinkTarget] = useState<{ runId: string; caseId: string } | null>(null);

  useEffect(() => {
    if (firebaseUid && !targetUid) {
      setTargetUid(firebaseUid);
    }
  }, [firebaseUid, targetUid]);

  useEffect(() => {
    if (!isAdminUser || !firebaseUid) return;
    let active = true;
    loadAllUsersFromFirestore()
      .then((rows) => {
        if (active) setMembers(rows);
      })
      .catch(() => {
        // Non-fatal if member list cannot load
      });
    return () => {
      active = false;
    };
  }, [isAdminUser, firebaseUid]);

  const effectiveUid = targetUid || firebaseUid || '';
  const isViewingOtherUser = Boolean(firebaseUid && effectiveUid && effectiveUid !== firebaseUid);

  const pushNotice = useCallback(
    (
      tone: 'success' | 'error' | 'info',
      message: string,
      link?: { label: string; url: string }
    ) => {
      setNotice({ tone, message, link });
    },
    []
  );

  const refreshAll = useCallback(async (uidToLoad: string) => {
    if (!uidToLoad) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const [loadedSuites, loadedRuns, loadedDefects] = await Promise.all([
        loadTestSuitesFromFirestore(uidToLoad),
        loadTestRunsFromFirestore(uidToLoad),
        loadDefectsFromFirestore(uidToLoad),
      ]);
      setSuites(loadedSuites);
      setRuns(loadedRuns);
      setDefects(loadedDefects);
      setSelectedSuiteId((prev) =>
        prev && loadedSuites.some((s) => s.id === prev) ? prev : loadedSuites[0]?.id || null
      );
      setActiveRunId((prev) =>
        prev && loadedRuns.some((r) => r.id === prev) ? prev : loadedRuns[0]?.id || null
      );
      if (!firebaseUid || uidToLoad === firebaseUid) {
        onSummaryChange?.(
          computeTestSuiteDashboardSummary(loadedSuites, loadedRuns, loadedDefects)
        );
      }
    } catch (err: any) {
      let msg = 'Could not load test suites from cloud database.';
      if (typeof err?.message === 'string') {
        try {
          const parsed = JSON.parse(err.message);
          msg = parsed?.error || msg;
        } catch {
          msg = err.message;
        }
      }
      pushNotice('error', msg);
    } finally {
      setLoading(false);
    }
  }, [firebaseUid, onSummaryChange, pushNotice]);

  useEffect(() => {
    void refreshAll(effectiveUid);
  }, [effectiveUid, refreshAll]);

  const syncOwnerSummary = useCallback(
    (nextSuites: TestSuiteRecord[], nextRuns: TestRunRecord[], nextDefects: DefectRecord[]) => {
      if (!isViewingOtherUser) {
        onSummaryChange?.(
          computeTestSuiteDashboardSummary(nextSuites, nextRuns, nextDefects)
        );
      }
    },
    [isViewingOtherUser, onSummaryChange]
  );

  const handleSaveSuite = async (
    suite: Omit<TestSuiteRecord, 'ownerId' | 'createdAt' | 'updatedAt'>,
    options?: { resetSignOffOnEdit?: boolean }
  ) => {
    if (!effectiveUid) return;
    const saved = await saveTestSuiteInFirestore(effectiveUid, suite, options);
    const nextSuites = [saved, ...suites.filter((s) => s.id !== saved.id)];
    setSuites(nextSuites);
    setSelectedSuiteId(saved.id);
    syncOwnerSummary(nextSuites, runs, defects);
  };

  const handleDeleteSuite = async (suiteId: string) => {
    if (!effectiveUid) return;
    await deleteTestSuiteFromFirestore(effectiveUid, suiteId);
    const nextSuites = suites.filter((s) => s.id !== suiteId);
    setSuites(nextSuites);
    setSelectedSuiteId(nextSuites[0]?.id || null);
    syncOwnerSummary(nextSuites, runs, defects);
    pushNotice('success', 'Test suite deleted.');
  };

  const handleUpdateSeniorReview = async (
    suiteId: string,
    review: { signOffStatus: SuiteSignOffStatus; commentBody?: string; reviewerName: string }
  ) => {
    if (!effectiveUid) return;
    const target = suites.find((s) => s.id === suiteId);
    if (!target) return;
    const nextComments = review.commentBody
      ? [
          {
            id: `cmt-${Date.now()}`,
            author: review.reviewerName,
            body: review.commentBody,
            createdAt: new Date().toISOString(),
          },
          ...target.seniorComments,
        ]
      : target.seniorComments;

    const updated = await updateSuiteSeniorReviewInFirestore(effectiveUid, suiteId, {
      signOffStatus: review.signOffStatus,
      seniorComments: nextComments,
      reviewedBy: review.reviewerName,
    });
    const nextSuites = suites.map((s) => (s.id === updated.id ? updated : s));
    setSuites(nextSuites);
    syncOwnerSummary(nextSuites, runs, defects);
  };

  const handleStartNewRun = async (
    suite: TestSuiteRecord,
    meta: { releaseTag: string; environment: string; testerName: string }
  ) => {
    if (!effectiveUid) return;
    const newRunId = `run-${Date.now()}`;
    const saved = await saveTestRunInFirestore(effectiveUid, {
      id: newRunId,
      suiteId: suite.id,
      suiteName: suite.name,
      releaseTag: meta.releaseTag,
      environment: meta.environment,
      status: 'in_progress',
      testerName: meta.testerName,
      results: suite.cases.map((tc) => ({
        caseId: tc.id,
        testId: tc.testId,
        status: 'not_run',
        actualResult: '',
        evidenceNote: '',
        evidenceUrl: '',
        defectId: '',
        executedAt: '',
      })),
      startedAt: new Date().toISOString(),
      completedAt: '',
    });
    const nextRuns = [saved, ...runs];
    setRuns(nextRuns);
    setActiveRunId(saved.id);
    setSubTab('runner');
    syncOwnerSummary(suites, nextRuns, defects);
  };

  const handleStartRunFromSuiteButton = (suite: TestSuiteRecord) => {
    void handleStartNewRun(suite, {
      releaseTag: suite.releaseTag || 'v1.0.0',
      environment: suite.environment || 'Staging',
      testerName: userName || 'QA Tester',
    }).catch((err: any) => {
      pushNotice('error', err?.message || 'Could not start execution run.');
    });
  };

  const handleSaveRun = async (run: TestRunRecord, markComplete = false) => {
    if (!effectiveUid) return;
    const saved = await saveTestRunInFirestore(effectiveUid, {
      id: run.id,
      suiteId: run.suiteId,
      suiteName: run.suiteName,
      releaseTag: run.releaseTag,
      environment: run.environment,
      status: markComplete ? 'completed' : run.status,
      testerName: run.testerName,
      results: run.results,
      startedAt: run.startedAt,
      completedAt: markComplete ? new Date().toISOString() : run.completedAt,
    });
    const nextRuns = runs.map((r) => (r.id === saved.id ? saved : r));
    setRuns(nextRuns);
    syncOwnerSummary(suites, nextRuns, defects);
  };

  const handleDeleteRun = async (runId: string) => {
    if (!effectiveUid) return;
    await deleteTestRunFromFirestore(effectiveUid, runId);
    const nextRuns = runs.filter((r) => r.id !== runId);
    setRuns(nextRuns);
    setActiveRunId(nextRuns[0]?.id || null);
    syncOwnerSummary(suites, nextRuns, defects);
    pushNotice('success', 'Test run deleted.');
  };

  const handleLogDefectFromFailure = (payload: {
    suite: TestSuiteRecord | null;
    run: TestRunRecord;
    testCase: SuiteTestCase | null;
    result: TestRunCaseResult;
  }) => {
    const existingDefect = payload.result.defectId
      ? defects.find((d) => d.id === payload.result.defectId)
      : null;

    if (existingDefect) {
      setPrefillDefect(null);
      setSubTab('defects');
      return;
    }

    setPrefillDefect({
      id: `bug-${Date.now()}`,
      suiteId: payload.run.suiteId,
      runId: payload.run.id,
      testCaseId: payload.result.testId,
      title: payload.testCase
        ? `[${payload.result.testId}] ${payload.testCase.title}`.slice(0, 200)
        : `Failure in ${payload.result.testId}`,
      severity: payload.testCase?.severity || 'High',
      priority: payload.testCase?.priority || 'P1',
      status: 'open',
      stepsToReproduce: payload.testCase?.steps || '',
      expectedResult: payload.testCase?.expectedResult || '',
      actualResult: payload.result.actualResult || '',
      evidenceNote: payload.result.evidenceNote || '',
      evidenceUrl: payload.result.evidenceUrl || '',
      redmineUrl: '',
    });
    setPendingLinkTarget({ runId: payload.run.id, caseId: payload.result.caseId });
    setSubTab('defects');
  };

  const handleSaveDefect = async (
    defect: Omit<DefectRecord, 'ownerId' | 'createdAt' | 'updatedAt'>
  ) => {
    if (!effectiveUid) return;
    const saved = await saveDefectInFirestore(effectiveUid, defect);
    const nextDefects = [saved, ...defects.filter((d) => d.id !== saved.id)];
    setDefects(nextDefects);

    // Link saved defect ID back to the failed step in the originating run
    let nextRuns = runs;
    if (pendingLinkTarget && pendingLinkTarget.runId === saved.runId) {
      const targetRun = runs.find((r) => r.id === pendingLinkTarget.runId);
      if (targetRun) {
        const updatedRun = await saveTestRunInFirestore(effectiveUid, {
          id: targetRun.id,
          suiteId: targetRun.suiteId,
          suiteName: targetRun.suiteName,
          releaseTag: targetRun.releaseTag,
          environment: targetRun.environment,
          status: targetRun.status,
          testerName: targetRun.testerName,
          results: targetRun.results.map((r) =>
            r.caseId === pendingLinkTarget.caseId ? { ...r, defectId: saved.id } : r
          ),
          startedAt: targetRun.startedAt,
          completedAt: targetRun.completedAt,
        });
        nextRuns = runs.map((r) => (r.id === updatedRun.id ? updatedRun : r));
        setRuns(nextRuns);
      }
      setPendingLinkTarget(null);
    }

    syncOwnerSummary(suites, nextRuns, nextDefects);
  };

  const handleUpdateDefectStatus = async (defectId: string, status: DefectStatus) => {
    if (!effectiveUid) return;
    await updateDefectStatusInFirestore(effectiveUid, defectId, status);
    const nextDefects = defects.map((d) => (d.id === defectId ? { ...d, status } : d));
    setDefects(nextDefects);
    syncOwnerSummary(suites, runs, nextDefects);
  };

  const handleDeleteDefect = async (defectId: string) => {
    if (!effectiveUid) return;
    await deleteDefectFromFirestore(effectiveUid, defectId);
    const nextDefects = defects.filter((d) => d.id !== defectId);
    setDefects(nextDefects);
    syncOwnerSummary(suites, runs, nextDefects);
    pushNotice('success', 'Defect deleted.');
  };

  const ensureGoogleToken = async (): Promise<string> => {
    const existing = getAccessToken();
    if (existing) return existing;
    const result = await googleSignIn(false, true, false);
    if (!result.accessToken) {
      throw new Error('Google Sheets access was not granted. Click "To Sheets" again to connect.');
    }
    return result.accessToken;
  };

  const handleConfirmGoogleSheetImport = async (opts: SheetImportConfirmOptions) => {
    if (!effectiveUid) return;
    const activeSuite = suites.find((s) => s.id === selectedSuiteId) || null;
    const incomingCases = opts.preview.importedCases;
    const nowMs = Date.now();
    const MAX_CASES = 150;

    let suiteToSave: Omit<TestSuiteRecord, 'ownerId' | 'createdAt' | 'updatedAt'>;
    let addedCount = incomingCases.length;
    let droppedCount = 0;

    if (opts.target === 'new_suite' || !activeSuite) {
      const capped = incomingCases.slice(0, MAX_CASES);
      addedCount = capped.length;
      droppedCount = Math.max(0, incomingCases.length - capped.length);
      suiteToSave = {
        id: `suite-${nowMs}`,
        name: opts.suiteName.trim() || `${opts.preview.fileName} — ${opts.preview.sheetName}`,
        module: opts.module.trim() || opts.preview.sheetName || 'Imported Sheet',
        releaseTag: opts.releaseTag.trim() || 'v1.0.0',
        environment: opts.environment.trim() || 'Staging',
        description: `Imported from Google Sheet "${opts.preview.fileName}" (tab: ${opts.preview.sheetName}).`,
        cases: capped,
        signOffStatus: 'pending',
        seniorComments: [],
        reviewedBy: '',
        reviewedAt: '',
      };
    } else if (opts.target === 'replace') {
      const capped = incomingCases.slice(0, MAX_CASES);
      addedCount = capped.length;
      droppedCount = Math.max(0, incomingCases.length - capped.length);
      suiteToSave = {
        ...activeSuite,
        cases: capped,
      };
    } else {
      const remaining = Math.max(0, MAX_CASES - activeSuite.cases.length);
      const toAppend = incomingCases.slice(0, remaining);
      addedCount = toAppend.length;
      droppedCount = Math.max(0, incomingCases.length - toAppend.length);
      suiteToSave = {
        ...activeSuite,
        cases: [...activeSuite.cases, ...toAppend],
      };
    }

    const savedSuite = await saveTestSuiteInFirestore(effectiveUid, suiteToSave, {
      resetSignOffOnEdit: opts.target !== 'new_suite' && Boolean(activeSuite?.signOffStatus === 'approved'),
    });
    const nextSuites = [savedSuite, ...suites.filter((s) => s.id !== savedSuite.id)];
    setSuites(nextSuites);
    setSelectedSuiteId(savedSuite.id);

    const allowedCaseIds = new Set(savedSuite.cases.map((c) => c.id));
    const importedCaseIds = new Set(incomingCases.map((c) => c.id));
    const keptParsedRows = opts.preview.parsedResults.filter(
      (r) => importedCaseIds.has(r.caseId) && allowedCaseIds.has(r.caseId)
    );
    const caseById = new Map(savedSuite.cases.map((c) => [c.id, c]));

    let nextRuns = runs;
    let nextDefects = defects;
    let createdRun: TestRunRecord | null = null;
    let createdDefectCount = 0;

    // Optionally log Failed rows into the Defect Log first so we can link defectId onto the run
    const defectIdByCaseId = new Map<string, string>();
    const pendingRunId =
      opts.createExecutionRun && opts.preview.hasExecutionData ? `run-${nowMs}` : '';

    if (opts.createDefectsForFailures) {
      const failedRows = keptParsedRows.filter((r) => r.status === 'fail');
      const addedDefects: DefectRecord[] = [];
      for (let i = 0; i < failedRows.length; i++) {
        const row = failedRows[i];
        const tc = caseById.get(row.caseId);
        const savedDefect = await saveDefectInFirestore(effectiveUid, {
          id: `bug-${nowMs}-${i}`,
          suiteId: savedSuite.id,
          runId: pendingRunId,
          testCaseId: row.testId,
          title: tc ? `[${row.testId}] ${tc.title}`.slice(0, 200) : `Failure in ${row.testId}`,
          severity: tc?.severity || 'High',
          priority: tc?.priority || 'P1',
          status: 'open',
          stepsToReproduce: tc?.steps || '',
          expectedResult: tc?.expectedResult || '',
          actualResult: row.actualResult || '',
          evidenceNote: row.evidenceNote || '',
          evidenceUrl: row.evidenceUrl || '',
          redmineUrl: row.redmineUrl || '',
        });
        defectIdByCaseId.set(row.caseId, savedDefect.id);
        addedDefects.push(savedDefect);
      }
      if (addedDefects.length > 0) {
        createdDefectCount = addedDefects.length;
        nextDefects = [...addedDefects, ...defects];
        setDefects(nextDefects);
      }
    }

    if (pendingRunId) {
      const runResults = buildRunResultsFromPreview({
        ...opts.preview,
        parsedResults: keptParsedRows,
      }).map((r) => ({
        ...r,
        defectId: defectIdByCaseId.get(r.caseId) || '',
      }));
      const allExecuted =
        runResults.length > 0 && runResults.every((r) => r.status !== 'not_run');
      createdRun = await saveTestRunInFirestore(effectiveUid, {
        id: pendingRunId,
        suiteId: savedSuite.id,
        suiteName: savedSuite.name,
        releaseTag: opts.releaseTag.trim() || savedSuite.releaseTag || 'v1.0.0',
        environment: opts.environment.trim() || savedSuite.environment || 'Staging',
        status: allExecuted ? 'completed' : 'in_progress',
        testerName: userName || 'QA Tester',
        results: runResults,
        startedAt: new Date(nowMs).toISOString(),
        completedAt: allExecuted ? new Date(nowMs).toISOString() : '',
      });
      nextRuns = [createdRun, ...runs];
      setRuns(nextRuns);
      setActiveRunId(createdRun.id);
      setSubTab('runner');
    } else {
      setSubTab('suites');
    }

    syncOwnerSummary(nextSuites, nextRuns, nextDefects);

    const parts: string[] = [
      `Imported ${addedCount} case${addedCount === 1 ? '' : 's'} from "${opts.preview.sheetName}"`,
    ];
    if (droppedCount > 0) {
      parts.push(`(${droppedCount} skipped due to 150-case suite limit)`);
    }
    if (createdRun) {
      parts.push(`• Created execution run (${createdRun.summaryPass}P / ${createdRun.summaryFail}F / ${createdRun.summaryBlocked}B)`);
    }
    if (createdDefectCount > 0) {
      parts.push(`• Logged ${createdDefectCount} defect${createdDefectCount === 1 ? '' : 's'}`);
    }
    pushNotice(
      'success',
      parts.join(' '),
      opts.sourceUrl ? { label: 'Open source sheet', url: opts.sourceUrl } : undefined
    );
  };

  const handlePushSuiteToGoogleSheet = async (suite: TestSuiteRecord) => {
    try {
      const token = await ensureGoogleToken();
      const targetId = activeSpreadsheet?.spreadsheetId || undefined;
      const result = await exportSuiteOrRunToGoogleSheet(token, {
        targetSpreadsheetId: targetId,
        spreadsheetTitle: `${suite.name} — Test Suite`,
        tabTitle: `Suite_${suite.module || suite.name}`.slice(0, 40),
        cases: suite.cases,
      });
      pushNotice(
        'success',
        `Pushed ${result.rowsWritten} test cases to tab "${result.tabTitle}"${targetId ? ' in your open Google Sheet' : ' in a new Google Sheet'}.`,
        { label: 'Open in Google Sheets', url: result.spreadsheetUrl }
      );
    } catch (err: any) {
      if (err instanceof WorkspaceAuthError) {
        pushNotice('error', 'Google Sheets session expired. Click "To Sheets" again to reconnect.');
      } else {
        pushNotice('error', err?.message || 'Could not export suite to Google Sheets.');
      }
    }
  };

  const handlePushRunToGoogleSheet = async (run: TestRunRecord, suite: TestSuiteRecord | null) => {
    try {
      const token = await ensureGoogleToken();
      const targetId = activeSpreadsheet?.spreadsheetId || undefined;
      const result = await exportSuiteOrRunToGoogleSheet(token, {
        targetSpreadsheetId: targetId,
        spreadsheetTitle: `${run.suiteName} (${run.releaseTag}) — Execution Run`,
        tabTitle: `Run_${run.releaseTag || 'latest'}_${run.environment || 'QA'}`.slice(0, 40),
        cases: suite?.cases || [],
        run,
      });
      pushNotice(
        'success',
        `Pushed ${result.rowsWritten} run results to tab "${result.tabTitle}"${targetId ? ' in your open Google Sheet' : ' in a new Google Sheet'}.`,
        { label: 'Open in Google Sheets', url: result.spreadsheetUrl }
      );
    } catch (err: any) {
      if (err instanceof WorkspaceAuthError) {
        pushNotice('error', 'Google Sheets session expired. Click "To Sheets" again to reconnect.');
      } else {
        pushNotice('error', err?.message || 'Could not export execution run to Google Sheets.');
      }
    }
  };

  const activeSuiteForModal = suites.find((s) => s.id === selectedSuiteId) || null;

  const openDefectCount = defects.filter(
    (d) => d.status === 'open' || d.status === 'in_progress'
  ).length;

  const tabs: Array<{ id: SubTab; label: string; icon: typeof ClipboardList; count?: number }> = [
    { id: 'suites', label: 'Suites', icon: ClipboardList, count: suites.length },
    { id: 'runner', label: 'Execution Runner', icon: PlayCircle, count: runs.length },
    { id: 'summary', label: 'Release Summary', icon: BarChart3 },
    { id: 'defects', label: 'Defects', icon: Bug, count: openDefectCount },
  ];

  if (!firebaseUid) {
    return (
      <div className="flex-1 overflow-y-auto bg-[#FAFAF9] p-6">
        <div className="max-w-lg mx-auto bg-white border border-stone-200 rounded-xl p-8 text-center space-y-2">
          <h2 className="font-display text-lg font-bold text-[#18181B]">Sign in to use Test Suites</h2>
          <p className="text-xs text-zinc-600">
            Test suites, execution runs, Senior QA sign-offs, and defect logs are saved securely in your cloud account.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex-1 overflow-y-auto bg-[#FAFAF9] p-4 sm:p-6 lg:p-8">
      <div className="max-w-6xl mx-auto space-y-5">
        {/* Page Header */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div className="space-y-1">
            <p className="text-xs font-medium text-[#3730A3]">Built-in Execution Workflow</p>
            <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#18181B]">
              Test Suites &amp; Runs
            </h1>
            <p className="text-xs sm:text-sm text-zinc-600">
              Manage atomic test cases, run Pass/Fail/Blocked executions, link Redmine defects, and collect Senior QA sign-off.
            </p>
          </div>

          {isAdminUser && members.length > 0 && (
            <div className="flex items-center gap-2 shrink-0">
              <Users className="w-4 h-4 text-zinc-400" />
              <label htmlFor="suite-member-switch" className="sr-only">
                View member test suites
              </label>
              <select
                id="suite-member-switch"
                value={effectiveUid}
                onChange={(e) => setTargetUid(e.target.value)}
                className="px-3 py-2 min-h-[38px] text-xs font-medium bg-white border border-stone-200 rounded-lg text-[#18181B] focus:outline-none focus:border-[#3730A3]"
              >
                {members.map((m) => (
                  <option key={m.uid} value={m.uid}>
                    {m.displayName || m.email} {m.uid === firebaseUid ? '(You)' : ''}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        {isViewingOtherUser && (
          <div className="px-4 py-2.5 rounded-lg bg-[#EEF2FF] border border-[#3730A3]/20 text-xs text-[#3730A3] font-medium">
            Senior QA Review Mode: You can inspect runs/defects and approve or comment on this member&apos;s suites. Editing test cases and executions is restricted to the owner.
          </div>
        )}

        {notice && (
          <div
            role="status"
            className={`px-4 py-2.5 rounded-lg border text-xs flex items-center justify-between gap-2 ${
              notice.tone === 'error'
                ? 'bg-rose-50 border-rose-200 text-[#DC2626]'
                : notice.tone === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-[#047857]'
                : 'bg-sky-50 border-sky-200 text-sky-800'
            }`}
          >
            <div className="flex flex-wrap items-center gap-2">
              <span>{notice.message}</span>
              {notice.link && (
                <a
                  href={notice.link.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 font-semibold underline underline-offset-2 hover:opacity-80"
                >
                  {notice.link.label}
                  <ExternalLink className="w-3 h-3" />
                </a>
              )}
            </div>
            <button
              type="button"
              onClick={() => setNotice(null)}
              aria-label="Dismiss notification"
              className="p-0.5 opacity-70 hover:opacity-100 cursor-pointer shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Responsive Navigation Tabs */}
        <div className="sm:hidden">
          <label htmlFor="ts-mobile-tab" className="sr-only">
            Switch section
          </label>
          <select
            id="ts-mobile-tab"
            value={subTab}
            onChange={(e) => setSubTab(e.target.value as SubTab)}
            className="w-full px-3 py-2.5 min-h-[42px] text-xs font-semibold bg-white border border-stone-200 rounded-lg text-[#18181B]"
          >
            {tabs.map((t) => (
              <option key={t.id} value={t.id}>
                {t.label}
                {typeof t.count === 'number' ? ` (${t.count})` : ''}
              </option>
            ))}
          </select>
        </div>

        <div className="hidden sm:flex items-center gap-1 border-b border-stone-200">
          {tabs.map((t) => {
            const Icon = t.icon;
            const active = subTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setSubTab(t.id)}
                className={`inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold border-b-2 transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? 'border-[#3730A3] text-[#3730A3]'
                    : 'border-transparent text-zinc-500 hover:text-[#18181B]'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{t.label}</span>
                {typeof t.count === 'number' && (
                  <span className="font-mono text-[11px] text-zinc-400 tabular-nums">
                    {t.count}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {loading ? (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <div className="lg:col-span-4 h-72 bg-white border border-stone-200 rounded-xl animate-pulse" />
            <div className="lg:col-span-8 h-72 bg-white border border-stone-200 rounded-xl animate-pulse" />
          </div>
        ) : (
          <>
            {subTab === 'suites' && (
              <SuitesTab
                suites={suites}
                selectedSuiteId={selectedSuiteId}
                onSelectSuite={setSelectedSuiteId}
                isViewingOtherUser={isViewingOtherUser}
                isAdminUser={isAdminUser}
                reviewerName={userName || 'Senior QA'}
                onSaveSuite={handleSaveSuite}
                onDeleteSuite={handleDeleteSuite}
                onUpdateSeniorReview={handleUpdateSeniorReview}
                onStartRunForSuite={handleStartRunFromSuiteButton}
                onOpenGoogleSheetImport={() => setGsImportOpen(true)}
                onPushSuiteToGoogleSheet={handlePushSuiteToGoogleSheet}
                onNotify={pushNotice}
              />
            )}

            {subTab === 'runner' && (
              <RunnerTab
                suites={suites}
                runs={runs}
                activeRunId={activeRunId}
                onSelectRun={setActiveRunId}
                testerName={userName || 'QA Tester'}
                isViewingOtherUser={isViewingOtherUser}
                onStartNewRun={handleStartNewRun}
                onSaveRun={handleSaveRun}
                onDeleteRun={handleDeleteRun}
                onLogDefectFromFailure={handleLogDefectFromFailure}
                onPushRunToGoogleSheet={handlePushRunToGoogleSheet}
                onNotify={pushNotice}
              />
            )}

            {subTab === 'summary' && (
              <ReleaseSummaryTab
                suites={suites}
                runs={runs}
                onOpenRun={(runId) => {
                  setActiveRunId(runId);
                  setSubTab('runner');
                }}
                onDeleteRun={handleDeleteRun}
                isViewingOtherUser={isViewingOtherUser}
              />
            )}

            {subTab === 'defects' && (
              <DefectsTab
                defects={defects}
                isViewingOtherUser={isViewingOtherUser}
                prefillDefect={prefillDefect}
                onClearPrefill={() => {
                  setPrefillDefect(null);
                  setPendingLinkTarget(null);
                }}
                onSaveDefect={handleSaveDefect}
                onUpdateDefectStatus={handleUpdateDefectStatus}
                onDeleteDefect={handleDeleteDefect}
                onNotify={pushNotice}
              />
            )}
          </>
        )}
      </div>

      <GoogleSheetImportModal
        isOpen={gsImportOpen}
        onClose={() => setGsImportOpen(false)}
        activeSuite={activeSuiteForModal}
        activeSpreadsheet={activeSpreadsheet}
        activeTabTitle={activeTabTitle}
        activeSheetRows={activeSheetRows}
        onConfirmImport={handleConfirmGoogleSheetImport}
      />
    </div>
  );
}
