import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bug,
  CheckCircle2,
  ExternalLink,
  Image as ImageIcon,
  Play,
  RefreshCw,
  Save,
  Table2,
  Trash2,
  Upload,
} from 'lucide-react';
import type {
  ExecutionCaseStatus,
  SuiteTestCase,
  TestRunCaseResult,
  TestRunRecord,
  TestSuiteRecord,
} from '../../types/qa';
import { computeRunSummary } from '../../lib/testSuitesStore';

interface RunnerTabProps {
  suites: TestSuiteRecord[];
  runs: TestRunRecord[];
  activeRunId: string | null;
  onSelectRun: (runId: string) => void;
  testerName: string;
  isViewingOtherUser: boolean;
  onStartNewRun: (
    suite: TestSuiteRecord,
    meta: { releaseTag: string; environment: string; testerName: string }
  ) => Promise<void>;
  onSaveRun: (run: TestRunRecord, markComplete?: boolean) => Promise<void>;
  onDeleteRun: (runId: string) => Promise<void>;
  onLogDefectFromFailure: (payload: {
    suite: TestSuiteRecord | null;
    run: TestRunRecord;
    testCase: SuiteTestCase | null;
    result: TestRunCaseResult;
  }) => void;
  onPushRunToGoogleSheet: (run: TestRunRecord, suite: TestSuiteRecord | null) => Promise<void>;
  onNotify: (tone: 'success' | 'error' | 'info', message: string) => void;
}

const STATUS_BUTTONS: Array<{
  value: ExecutionCaseStatus;
  label: string;
  activeClass: string;
}> = [
  { value: 'pass', label: 'Pass', activeClass: 'bg-[#10B981] text-white border-[#10B981]' },
  { value: 'fail', label: 'Fail', activeClass: 'bg-[#EF4444] text-white border-[#EF4444]' },
  { value: 'blocked', label: 'Blocked', activeClass: 'bg-[#F59E0B] text-white border-[#F59E0B]' },
  { value: 'skipped', label: 'Skipped', activeClass: 'bg-zinc-600 text-white border-zinc-600' },
  { value: 'not_run', label: 'Not Run', activeClass: 'bg-stone-200 text-[#18181B] border-stone-300' },
];

const MAX_SCREENSHOT_BYTES = 5 * 1024 * 1024;
const ALLOWED_IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'];

export function RunnerTab({
  suites,
  runs,
  activeRunId,
  onSelectRun,
  testerName,
  isViewingOtherUser,
  onStartNewRun,
  onSaveRun,
  onDeleteRun,
  onLogDefectFromFailure,
  onPushRunToGoogleSheet,
  onNotify,
}: RunnerTabProps) {
  const canEdit = !isViewingOtherUser;
  const activeRun = runs.find((r) => r.id === activeRunId) || runs[0] || null;

  const [draftResults, setDraftResults] = useState<TestRunCaseResult[]>([]);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [pushingSheet, setPushingSheet] = useState(false);
  const [confirmDeleteRunId, setConfirmDeleteRunId] = useState<string | null>(null);
  const [pendingSwitchRunId, setPendingSwitchRunId] = useState<string | null>(null);

  // Start new run form state
  const [startSuiteId, setStartSuiteId] = useState<string>('');
  const [startRelease, setStartRelease] = useState('');
  const [startEnv, setStartEnv] = useState('Staging');
  const [startTester, setStartTester] = useState(testerName);

  // Local preview cache for selected evidence screenshots (keeps Firestore slim under 1 MiB)
  const [localPreviews, setLocalPreviews] = useState<Record<string, { url: string; fileName: string; sizeKb: number }>>({});
  const previewUrlsRef = useRef<string[]>([]);

  useEffect(() => {
    return () => {
      previewUrlsRef.current.forEach((u) => URL.revokeObjectURL(u));
      previewUrlsRef.current = [];
    };
  }, []);

  useEffect(() => {
    if (!startTester && testerName) {
      setStartTester(testerName);
    }
  }, [testerName, startTester]);

  useEffect(() => {
    if (activeRun) {
      setDraftResults(activeRun.results.map((r) => ({ ...r })));
      setDirty(false);
      setPendingSwitchRunId(null);
    } else {
      setDraftResults([]);
      setDirty(false);
    }
  }, [activeRun?.id, activeRun?.updatedAt]);

  useEffect(() => {
    if (!startSuiteId && suites.length > 0) {
      setStartSuiteId(suites[0].id);
      setStartRelease(suites[0].releaseTag || 'v1.0.0');
      setStartEnv(suites[0].environment || 'Staging');
    }
  }, [suites, startSuiteId]);

  const linkedSuite = useMemo(
    () => (activeRun ? suites.find((s) => s.id === activeRun.suiteId) || null : null),
    [activeRun, suites]
  );

  const missingSuiteCases = useMemo(() => {
    if (!linkedSuite) return [];
    const existingIds = new Set(draftResults.map((r) => r.caseId));
    return linkedSuite.cases.filter((c) => !existingIds.has(c.id));
  }, [linkedSuite, draftResults]);

  const summary = useMemo(() => computeRunSummary(draftResults), [draftResults]);
  const totalCases = draftResults.length;
  const scoredCount = summary.summaryPass + summary.summaryFail + summary.summaryBlocked;
  const executedCount = scoredCount + summary.summarySkipped;

  const updateRowResult = (caseId: string, patch: Partial<TestRunCaseResult>) => {
    if (!canEdit) return;
    setDraftResults((prev) =>
      prev.map((row) =>
        row.caseId === caseId
          ? { ...row, ...patch, executedAt: new Date().toISOString() }
          : row
      )
    );
    setDirty(true);
  };

  const handleEvidenceFile = (caseId: string, file: File | undefined) => {
    if (!file) return;
    if (file.size === 0) {
      onNotify('error', 'Selected screenshot is empty (0 bytes).');
      return;
    }
    if (file.size > MAX_SCREENSHOT_BYTES) {
      onNotify('error', 'Screenshot must be 5 MB or smaller.');
      return;
    }
    if (!ALLOWED_IMAGE_TYPES.includes(file.type)) {
      onNotify('error', 'Only PNG, JPG, WebP, or GIF screenshots are supported.');
      return;
    }
    const previewUrl = URL.createObjectURL(file);
    previewUrlsRef.current.push(previewUrl);
    const sizeKb = Math.max(1, Math.round(file.size / 1024));
    setLocalPreviews((prev) => {
      const oldUrl = prev[caseId]?.url;
      if (oldUrl) {
        URL.revokeObjectURL(oldUrl);
        previewUrlsRef.current = previewUrlsRef.current.filter((u) => u !== oldUrl);
      }
      return {
        ...prev,
        [caseId]: { url: previewUrl, fileName: file.name, sizeKb },
      };
    });
    const current = draftResults.find((r) => r.caseId === caseId);
    const stamp = `Screenshot attached: ${file.name} (${sizeKb} KB)`;
    const nextNote = current?.evidenceNote?.includes(file.name)
      ? current.evidenceNote
      : [current?.evidenceNote, stamp].filter(Boolean).join(' | ');
    updateRowResult(caseId, { evidenceNote: nextNote.slice(0, 1000) });
    onNotify('info', 'Screenshot attached to evidence note for this session.');
  };

  const handleSyncMissingCases = () => {
    if (missingSuiteCases.length === 0) return;
    const room = Math.max(0, 150 - draftResults.length);
    if (room === 0) {
      onNotify('error', 'This run already has the maximum 150 test cases.');
      return;
    }
    const additions: TestRunCaseResult[] = missingSuiteCases.slice(0, room).map((tc) => ({
      caseId: tc.id,
      testId: tc.testId,
      status: 'not_run',
      actualResult: '',
      evidenceNote: '',
      evidenceUrl: '',
      defectId: '',
      executedAt: '',
    }));
    setDraftResults((prev) => [...prev, ...additions]);
    setDirty(true);
    onNotify('info', `Added ${additions.length} new suite case${additions.length === 1 ? '' : 's'}. Click Save Progress to keep them.`);
  };

  const handleStartSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const suite = suites.find((s) => s.id === startSuiteId);
    if (!suite) {
      onNotify('error', 'Select a test suite to run.');
      return;
    }
    if (suite.cases.length === 0) {
      onNotify('error', 'Add or import at least one test case before starting a run.');
      return;
    }
    setSaving(true);
    try {
      await onStartNewRun(suite, {
        releaseTag: startRelease.trim() || suite.releaseTag || 'v1.0.0',
        environment: startEnv.trim() || suite.environment || 'Staging',
        testerName: startTester.trim() || testerName || 'QA Tester',
      });
      onNotify('success', `Started execution run for "${suite.name}".`);
    } catch (err: any) {
      onNotify('error', err?.message || 'Could not start test run.');
    } finally {
      setSaving(false);
    }
  };

  const handleSave = async (complete = false) => {
    if (!activeRun) return;
    const badUrl = draftResults.find(
      (r) => r.evidenceUrl.trim() && !/^https?:\/\//i.test(r.evidenceUrl.trim())
    );
    if (badUrl) {
      onNotify(
        'error',
        `Invalid Evidence URL on ${badUrl.testId}. Start it with https:// or http:// (or clear it).`
      );
      return;
    }
    setSaving(true);
    try {
      await onSaveRun({ ...activeRun, results: draftResults }, complete);
      setDirty(false);
      onNotify('success', complete ? 'Run marked completed & summary saved.' : 'Run progress saved.');
    } catch (err: any) {
      onNotify('error', err?.message || 'Could not save test run.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Start Run / Switch Run Bar */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {canEdit && (
          <form
            onSubmit={handleStartSubmit}
            className="lg:col-span-7 bg-white border border-stone-200 rounded-xl p-4 space-y-3"
          >
            <h3 className="font-display text-sm font-semibold text-[#18181B]">Start New Test Run</h3>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div className="sm:col-span-3 space-y-1">
                <label htmlFor="run-suite-select" className="text-[11px] font-medium text-zinc-600">
                  Test Suite
                </label>
                <select
                  id="run-suite-select"
                  value={startSuiteId}
                  onChange={(e) => {
                    const next = suites.find((s) => s.id === e.target.value);
                    setStartSuiteId(e.target.value);
                    if (next) {
                      setStartRelease(next.releaseTag || '');
                      setStartEnv(next.environment || 'Staging');
                    }
                  }}
                  className="w-full px-3 py-2 text-xs bg-[#FAFAF9] border border-stone-200 rounded-lg focus:outline-none focus:bg-white focus:border-[#3730A3]"
                >
                  {suites.length === 0 && <option value="">No suites available</option>}
                  {suites.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({s.cases.length} cases)
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <label htmlFor="run-release" className="text-[11px] font-medium text-zinc-600">
                  Release Tag
                </label>
                <input
                  id="run-release"
                  value={startRelease}
                  onChange={(e) => setStartRelease(e.target.value)}
                  placeholder="v2.4.0"
                  className="w-full px-3 py-2 text-xs font-mono bg-[#FAFAF9] border border-stone-200 rounded-lg focus:outline-none focus:bg-white focus:border-[#3730A3]"
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="run-env" className="text-[11px] font-medium text-zinc-600">
                  Environment
                </label>
                <input
                  id="run-env"
                  value={startEnv}
                  onChange={(e) => setStartEnv(e.target.value)}
                  placeholder="Staging"
                  className="w-full px-3 py-2 text-xs bg-[#FAFAF9] border border-stone-200 rounded-lg focus:outline-none focus:bg-white focus:border-[#3730A3]"
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="run-tester" className="text-[11px] font-medium text-zinc-600">
                  Tester
                </label>
                <input
                  id="run-tester"
                  value={startTester}
                  onChange={(e) => setStartTester(e.target.value)}
                  placeholder="Your name"
                  className="w-full px-3 py-2 text-xs bg-[#FAFAF9] border border-stone-200 rounded-lg focus:outline-none focus:bg-white focus:border-[#3730A3]"
                />
              </div>
            </div>
            <div className="flex justify-end">
              <button
                type="submit"
                disabled={saving || suites.length === 0}
                className="inline-flex items-center gap-1.5 px-4 py-2 min-h-[38px] text-xs font-semibold text-white bg-[#3730A3] hover:bg-[#312E81] rounded-lg disabled:opacity-40 cursor-pointer"
              >
                <Play className="w-3.5 h-3.5" />
                <span>Start Execution</span>
              </button>
            </div>
          </form>
        )}

        <div
          className={`${
            canEdit ? 'lg:col-span-5' : 'lg:col-span-12'
          } bg-white border border-stone-200 rounded-xl p-4 space-y-2.5`}
        >
          <h3 className="font-display text-sm font-semibold text-[#18181B]">
            Saved Runs ({runs.length})
          </h3>
          {runs.length === 0 ? (
            <p className="text-xs text-zinc-500">No execution runs recorded yet.</p>
          ) : (
            <div className="space-y-1.5 max-h-[190px] overflow-y-auto">
              {runs.map((r) => {
                const selected = activeRun?.id === r.id;
                return (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => {
                      if (r.id === activeRun?.id) return;
                      if (dirty) {
                        setPendingSwitchRunId(r.id);
                      } else {
                        onSelectRun(r.id);
                      }
                    }}
                    className={`w-full text-left px-3 py-2 rounded-lg border transition-colors cursor-pointer ${
                      selected
                        ? 'border-[#3730A3]/40 bg-[#EEF2FF]/60'
                        : 'border-stone-200 hover:bg-stone-50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-[#18181B] truncate">{r.suiteName}</span>
                      <span className="font-mono font-semibold text-[#3730A3] tabular-nums shrink-0">
                        {r.summaryPass + r.summaryFail + r.summaryBlocked > 0 ? `${r.passRate}%` : '—'}
                      </span>
                    </div>
                    <div className="text-[11px] text-zinc-500 flex items-center gap-1.5 mt-0.5">
                      <span className="font-mono">{r.releaseTag || 'No tag'}</span>
                      <span>·</span>
                      <span>{r.environment || 'Staging'}</span>
                      <span>·</span>
                      <span className={r.status === 'completed' ? 'text-[#059669] font-medium' : 'text-[#D97706] font-medium'}>
                        {r.status === 'completed' ? 'Completed' : 'In Progress'}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
          {pendingSwitchRunId && (
            <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-[11px] text-amber-900 space-y-2">
              <p className="font-medium">You have unsaved execution changes on the current run.</p>
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    const id = pendingSwitchRunId;
                    setPendingSwitchRunId(null);
                    setDirty(false);
                    onSelectRun(id);
                  }}
                  className="px-2.5 py-1 font-semibold text-white bg-[#D97706] rounded cursor-pointer"
                >
                  Discard &amp; Switch
                </button>
                <button
                  type="button"
                  onClick={() => setPendingSwitchRunId(null)}
                  className="px-2.5 py-1 font-medium text-zinc-700 bg-white border border-stone-200 rounded cursor-pointer"
                >
                  Stay &amp; Save
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Active Run Execution Panel */}
      {activeRun && (
        <div className="bg-white border border-stone-200 rounded-xl divide-y divide-stone-200">
          {/* Live Summary Strip */}
          <div className="p-4 sm:p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <div className="flex flex-wrap items-center gap-2 text-[11px] text-zinc-500">
                  <span className="font-mono">{activeRun.releaseTag || 'No tag'}</span>
                  <span>·</span>
                  <span>{activeRun.environment || 'Staging'}</span>
                  <span>·</span>
                  <span>Tester: {activeRun.testerName || 'QA'}</span>
                  <span>·</span>
                  <span
                    className={`font-semibold ${
                      activeRun.status === 'completed' ? 'text-[#059669]' : 'text-[#D97706]'
                    }`}
                  >
                    {activeRun.status === 'completed' ? 'Completed' : 'In Progress'}
                  </span>
                </div>
                <h3 className="font-display text-lg font-bold text-[#18181B] mt-0.5">
                  {activeRun.suiteName}
                </h3>
              </div>

              {canEdit && (
                <div className="flex flex-wrap items-center gap-2">
                  {missingSuiteCases.length > 0 && activeRun.status !== 'completed' && (
                    <button
                      type="button"
                      onClick={handleSyncMissingCases}
                      className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[38px] text-xs font-medium text-[#3730A3] bg-[#EEF2FF] hover:bg-[#3730A3]/15 rounded-lg cursor-pointer"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>Sync +{missingSuiteCases.length} New</span>
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={pushingSheet}
                    onClick={async () => {
                      setPushingSheet(true);
                      try {
                        await onPushRunToGoogleSheet({ ...activeRun, results: draftResults }, linkedSuite);
                      } finally {
                        setPushingSheet(false);
                      }
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[38px] text-xs font-medium text-[#059669] bg-white border border-emerald-200 hover:bg-emerald-50 rounded-lg disabled:opacity-50 cursor-pointer"
                  >
                    <Table2 className="w-3.5 h-3.5" />
                    <span>{pushingSheet ? 'Pushing...' : 'To Sheets'}</span>
                  </button>
                  <button
                    type="button"
                    disabled={saving || !dirty}
                    onClick={() => handleSave(false)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[38px] text-xs font-medium text-zinc-700 bg-white border border-stone-200 hover:bg-stone-50 rounded-lg disabled:opacity-40 cursor-pointer"
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>{saving ? 'Saving...' : dirty ? 'Save Progress *' : 'Saved'}</span>
                  </button>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => handleSave(true)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[38px] text-xs font-semibold text-white bg-[#10B981] hover:bg-[#059669] rounded-lg disabled:opacity-50 cursor-pointer"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Complete Run</span>
                  </button>
                  {confirmDeleteRunId === activeRun.id ? (
                    <div className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        onClick={async () => {
                          await onDeleteRun(activeRun.id);
                          setConfirmDeleteRunId(null);
                        }}
                        className="px-2.5 py-2 min-h-[38px] text-xs font-semibold text-white bg-[#DC2626] rounded-lg cursor-pointer"
                      >
                        Delete
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteRunId(null)}
                        className="px-2.5 py-2 min-h-[38px] text-xs font-medium text-zinc-600 border border-stone-200 rounded-lg cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteRunId(activeRun.id)}
                      aria-label="Delete run"
                      className="p-2 min-h-[38px] text-zinc-400 hover:text-[#DC2626] border border-stone-200 rounded-lg cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              )}
            </div>

            {dirty && canEdit && (
              <div className="px-3 py-2 rounded-lg bg-amber-50 border border-amber-200 flex items-center justify-between gap-2 text-[11px] text-amber-900">
                <span>Unsaved changes — save progress before switching tabs or runs.</span>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => handleSave(false)}
                  className="px-2.5 py-1 font-semibold text-white bg-[#D97706] hover:bg-amber-700 rounded cursor-pointer shrink-0"
                >
                  Save Now
                </button>
              </div>
            )}

            {/* Pass Rate Bar & Counters */}
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono tabular-nums">
                <div className="flex flex-wrap items-center gap-3">
                  <span className="text-[#059669] font-semibold">Pass {summary.summaryPass}</span>
                  <span className="text-[#DC2626] font-semibold">Fail {summary.summaryFail}</span>
                  <span className="text-[#D97706] font-semibold">Blocked {summary.summaryBlocked}</span>
                  <span className="text-zinc-600">Skipped {summary.summarySkipped}</span>
                  <span className="text-zinc-400">Not Run {summary.summaryNotRun}</span>
                </div>
                <span className="font-bold text-[#3730A3]">
                  Pass Rate: {scoredCount > 0 ? `${summary.passRate}%` : '—'} ({scoredCount} scored · {executedCount}/{totalCases} executed)
                </span>
              </div>
              <div className="h-2.5 w-full bg-stone-100 rounded-full overflow-hidden flex">
                {totalCases > 0 && (
                  <>
                    <div
                      className="h-full bg-[#10B981] transition-all"
                      style={{ width: `${(summary.summaryPass / totalCases) * 100}%` }}
                    />
                    <div
                      className="h-full bg-[#EF4444] transition-all"
                      style={{ width: `${(summary.summaryFail / totalCases) * 100}%` }}
                    />
                    <div
                      className="h-full bg-[#F59E0B] transition-all"
                      style={{ width: `${(summary.summaryBlocked / totalCases) * 100}%` }}
                    />
                    <div
                      className="h-full bg-zinc-400 transition-all"
                      style={{ width: `${(summary.summarySkipped / totalCases) * 100}%` }}
                    />
                  </>
                )}
              </div>
            </div>
          </div>

          {/* Step-by-step Execution Rows */}
          <div className="divide-y divide-stone-100">
            {draftResults.map((res) => {
              const tc = linkedSuite?.cases.find((c) => c.id === res.caseId) || null;
              const preview = localPreviews[res.caseId];
              return (
                <div key={res.caseId} className="p-4 sm:p-5 space-y-3">
                  <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-3">
                    <div className="space-y-1 min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2 text-[11px] text-zinc-500">
                        <span className="font-mono font-semibold text-[#3730A3]">{res.testId}</span>
                        {tc && (
                          <>
                            <span>·</span>
                            <span className="font-mono">{tc.priority}</span>
                            <span>·</span>
                            <span>{tc.severity}</span>
                          </>
                        )}
                      </div>
                      <p className="text-sm font-semibold text-[#18181B]">
                        {tc?.title || `Test case ${res.testId}`}
                      </p>
                      {tc?.steps && (
                        <p className="text-xs text-zinc-600 whitespace-pre-line leading-relaxed">
                          {tc.steps}
                        </p>
                      )}
                      {tc?.expectedResult && (
                        <p className="text-xs text-zinc-700">
                          <span className="font-semibold">Expected: </span>
                          {tc.expectedResult}
                        </p>
                      )}
                    </div>

                    {/* Status Buttons */}
                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      {STATUS_BUTTONS.map((btn) => {
                        const active = res.status === btn.value;
                        return (
                          <button
                            key={btn.value}
                            type="button"
                            disabled={!canEdit}
                            onClick={() => updateRowResult(res.caseId, { status: btn.value })}
                            className={`px-2.5 py-1.5 min-h-[34px] text-[11px] font-semibold rounded-md border transition-colors cursor-pointer disabled:cursor-default ${
                              active
                                ? btn.activeClass
                                : 'bg-white text-zinc-600 border-stone-200 hover:bg-stone-50'
                            }`}
                          >
                            {btn.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Actual Result + Evidence + One-Click Log Defect */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
                    <div className="space-y-1">
                      <label
                        htmlFor={`actual-${res.caseId}`}
                        className="text-[11px] font-medium text-zinc-600"
                      >
                        Actual Result
                      </label>
                      <textarea
                        id={`actual-${res.caseId}`}
                        rows={2}
                        disabled={!canEdit}
                        value={res.actualResult}
                        onChange={(e) =>
                          updateRowResult(res.caseId, { actualResult: e.target.value })
                        }
                        placeholder="Record strictly what you observed during execution..."
                        className="w-full px-3 py-2 text-xs bg-[#FAFAF9] border border-stone-200 rounded-lg focus:outline-none focus:bg-white focus:border-[#3730A3] disabled:opacity-75"
                      />
                    </div>
                    <div className="space-y-1">
                      <label
                        htmlFor={`ev-note-${res.caseId}`}
                        className="text-[11px] font-medium text-zinc-600"
                      >
                        Evidence Note / Screenshot Link
                      </label>
                      <textarea
                        id={`ev-note-${res.caseId}`}
                        rows={1}
                        disabled={!canEdit}
                        value={res.evidenceNote}
                        onChange={(e) =>
                          updateRowResult(res.caseId, { evidenceNote: e.target.value })
                        }
                        placeholder="Observation, console error, trace note..."
                        className="w-full px-3 py-1.5 text-xs bg-[#FAFAF9] border border-stone-200 rounded-lg focus:outline-none focus:bg-white focus:border-[#3730A3] disabled:opacity-75"
                      />
                      <div className="flex flex-wrap items-center gap-2 pt-0.5">
                        <input
                          type="url"
                          disabled={!canEdit}
                          value={res.evidenceUrl}
                          onChange={(e) =>
                            updateRowResult(res.caseId, { evidenceUrl: e.target.value })
                          }
                          placeholder="https://... (screenshot or Loom link)"
                          className="flex-1 min-w-[160px] px-2.5 py-1.5 text-[11px] font-mono bg-[#FAFAF9] border border-stone-200 rounded-md focus:outline-none focus:bg-white focus:border-[#3730A3] disabled:opacity-75"
                        />
                        {res.evidenceUrl && /^https?:\/\//i.test(res.evidenceUrl) && (
                          <a
                            href={res.evidenceUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-[11px] text-[#3730A3] hover:underline"
                          >
                            <ExternalLink className="w-3 h-3" />
                            <span>Open</span>
                          </a>
                        )}
                        {canEdit && (
                          <label className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium text-zinc-700 bg-white border border-stone-200 hover:bg-stone-50 rounded-md cursor-pointer">
                            <Upload className="w-3 h-3" />
                            <span>Screenshot</span>
                            <input
                              type="file"
                              accept="image/png,image/jpeg,image/webp,image/gif"
                              className="hidden"
                              onChange={(e) => {
                                handleEvidenceFile(res.caseId, e.target.files?.[0]);
                                e.target.value = '';
                              }}
                            />
                          </label>
                        )}
                      </div>
                      {preview && (
                        <div className="mt-1.5 flex items-center gap-2 text-[11px] text-zinc-600">
                          <img
                            src={preview.url}
                            alt={preview.fileName}
                            className="w-12 h-9 object-cover rounded border border-stone-200"
                          />
                          <span className="inline-flex items-center gap-1 truncate">
                            <ImageIcon className="w-3 h-3 text-[#3730A3] shrink-0" />
                            <span className="truncate">{preview.fileName} ({preview.sizeKb} KB · session preview)</span>
                          </span>
                        </div>
                      )}
                    </div>
                  </div>

                  {res.status === 'fail' && canEdit && (
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <p className="text-[11px] text-[#DC2626] font-medium">
                        Failed case — capture a defect with Redmine link and reproduction steps.
                      </p>
                      <button
                        type="button"
                        onClick={() =>
                          onLogDefectFromFailure({
                            suite: linkedSuite,
                            run: { ...activeRun, results: draftResults },
                            testCase: tc,
                            result: res,
                          })
                        }
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#DC2626] hover:bg-rose-700 rounded-lg cursor-pointer"
                      >
                        <Bug className="w-3.5 h-3.5" />
                        <span>{res.defectId ? 'Open Defect Log' : 'Log Defect'}</span>
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
