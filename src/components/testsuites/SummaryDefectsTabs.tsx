import { useEffect, useMemo, useState } from 'react';
import {
  Bug,
  Download,
  ExternalLink,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type {
  DefectRecord,
  DefectStatus,
  SuiteCasePriority,
  SuiteCaseSeverity,
  TestRunRecord,
  TestSuiteRecord,
} from '../../types/qa';
import { exportRowsToCsv } from '../../lib/exportUtils';

interface ReleaseSummaryTabProps {
  suites: TestSuiteRecord[];
  runs: TestRunRecord[];
  onOpenRun: (runId: string) => void;
  onDeleteRun: (runId: string) => Promise<void>;
  isViewingOtherUser: boolean;
}

export function ReleaseSummaryTab({
  suites,
  runs,
  onOpenRun,
  onDeleteRun,
  isViewingOtherUser,
}: ReleaseSummaryTabProps) {
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const exportReleaseCsv = () => {
    exportRowsToCsv(
      ['Suite', 'Release Tag', 'Environment', 'Tester', 'Status', 'Pass', 'Fail', 'Blocked', 'Skipped', 'Not Run', 'Pass Rate %', 'Sign-Off', 'Updated'],
      runs.map((r) => {
        const suite = suites.find((s) => s.id === r.suiteId);
        return [
          r.suiteName,
          r.releaseTag,
          r.environment,
          r.testerName,
          r.status,
          String(r.summaryPass),
          String(r.summaryFail),
          String(r.summaryBlocked),
          String(r.summarySkipped),
          String(r.summaryNotRun),
          String(r.passRate),
          suite?.signOffStatus || 'pending',
          r.updatedAt,
        ];
      }),
      'release_execution_summary'
    );
  };

  const totals = useMemo(() => {
    const completed = runs.filter((r) => r.status === 'completed').length;
    const totalPass = runs.reduce((acc, r) => acc + r.summaryPass, 0);
    const totalFail = runs.reduce((acc, r) => acc + r.summaryFail, 0);
    const totalBlocked = runs.reduce((acc, r) => acc + r.summaryBlocked, 0);
    const totalScored = totalPass + totalFail + totalBlocked;
    const weightedPassRate = totalScored > 0 ? Math.round((totalPass / totalScored) * 100) : null;
    const approvedSuites = suites.filter((s) => s.signOffStatus === 'approved').length;
    return { completed, weightedPassRate, totalScored, approvedSuites, totalFails: totalFail };
  }, [runs, suites]);

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white border border-stone-200 rounded-xl p-4 space-y-1">
          <p className="text-[11px] font-medium text-zinc-500">Total Runs</p>
          <p className="font-mono text-2xl font-semibold tabular-nums text-[#18181B]">{runs.length}</p>
          <p className="text-[11px] text-zinc-500">{totals.completed} completed</p>
        </div>
        <div className="bg-white border border-stone-200 rounded-xl p-4 space-y-1">
          <p className="text-[11px] font-medium text-zinc-500">Weighted Pass Rate</p>
          <p className="font-mono text-2xl font-semibold tabular-nums text-[#3730A3]">
            {totals.weightedPassRate !== null ? `${totals.weightedPassRate}%` : '—'}
          </p>
          <p className="text-[11px] text-zinc-500">{totals.totalScored} scored executions</p>
        </div>
        <div className="bg-white border border-stone-200 rounded-xl p-4 space-y-1">
          <p className="text-[11px] font-medium text-zinc-500">Failed Executions</p>
          <p className="font-mono text-2xl font-semibold tabular-nums text-[#DC2626]">{totals.totalFails}</p>
          <p className="text-[11px] text-zinc-500">Total recorded failures</p>
        </div>
        <div className="bg-white border border-stone-200 rounded-xl p-4 space-y-1">
          <p className="text-[11px] font-medium text-zinc-500">Suites Approved</p>
          <p className="font-mono text-2xl font-semibold tabular-nums text-[#059669]">
            {totals.approvedSuites}/{suites.length}
          </p>
          <p className="text-[11px] text-zinc-500">Senior QA signed off</p>
        </div>
      </div>

      <div className="bg-white border border-stone-200 rounded-xl divide-y divide-stone-200">
        <div className="p-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-display text-sm font-semibold text-[#18181B]">
              Release Execution Summary
            </h3>
            <p className="text-[11px] text-zinc-500">Click any run to inspect evidence or continue executing.</p>
          </div>
          {runs.length > 0 && (
            <button
              type="button"
              onClick={exportReleaseCsv}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[36px] text-xs font-medium text-zinc-700 bg-white border border-stone-200 hover:bg-stone-50 rounded-lg cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export Release CSV</span>
            </button>
          )}
        </div>

        {runs.length === 0 ? (
          <div className="p-8 text-center text-xs text-zinc-500">
            Complete your first test run to see release pass rates and sign-off status here.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[720px]">
              <thead>
                <tr className="border-b border-stone-200 text-[11px] font-semibold text-zinc-500 bg-[#FAFAF9]">
                  <th className="px-4 py-2.5">Suite &amp; Release</th>
                  <th className="px-3 py-2.5">Env / Tester</th>
                  <th className="px-3 py-2.5">Status</th>
                  <th className="px-3 py-2.5 text-right">Pass</th>
                  <th className="px-3 py-2.5 text-right">Fail</th>
                  <th className="px-3 py-2.5 text-right">Blk/Skp</th>
                  <th className="px-3 py-2.5 text-right">Pass Rate</th>
                  <th className="px-3 py-2.5">Sign-Off</th>
                  <th className="px-4 py-2.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100 text-xs">
                {runs.map((r) => {
                  const suite = suites.find((s) => s.id === r.suiteId);
                  const signOff = suite?.signOffStatus || 'pending';
                  return (
                    <tr key={r.id} className="hover:bg-stone-50/70">
                      <td className="px-4 py-3">
                        <button
                          type="button"
                          onClick={() => onOpenRun(r.id)}
                          className="font-semibold text-[#18181B] hover:text-[#3730A3] text-left cursor-pointer"
                        >
                          {r.suiteName}
                        </button>
                        <p className="text-[11px] font-mono text-zinc-500">{r.releaseTag || 'No tag'}</p>
                      </td>
                      <td className="px-3 py-3 text-[11px] text-zinc-600">
                        <div>{r.environment || 'Staging'}</div>
                        <div className="text-zinc-400">{r.testerName || 'QA'}</div>
                      </td>
                      <td className="px-3 py-3 text-[11px] font-medium">
                        <span className={r.status === 'completed' ? 'text-[#059669]' : 'text-[#D97706]'}>
                          {r.status === 'completed' ? 'Completed' : 'In Progress'}
                        </span>
                      </td>
                      <td className="px-3 py-3 text-right font-mono tabular-nums text-[#059669] font-semibold">
                        {r.summaryPass}
                      </td>
                      <td className="px-3 py-3 text-right font-mono tabular-nums text-[#DC2626] font-semibold">
                        {r.summaryFail}
                      </td>
                      <td className="px-3 py-3 text-right font-mono tabular-nums text-zinc-600">
                        {r.summaryBlocked}/{r.summarySkipped}
                      </td>
                      <td className="px-3 py-3 text-right font-mono tabular-nums font-bold text-[#3730A3]">
                        {r.summaryPass + r.summaryFail + r.summaryBlocked > 0 ? `${r.passRate}%` : '—'}
                      </td>
                      <td className="px-3 py-3 text-[11px] font-semibold">
                        <span
                          className={
                            signOff === 'approved'
                              ? 'text-[#059669]'
                              : signOff === 'changes_requested'
                              ? 'text-[#DC2626]'
                              : 'text-[#D97706]'
                          }
                        >
                          {signOff === 'approved'
                            ? 'Approved'
                            : signOff === 'changes_requested'
                            ? 'Changes Req.'
                            : 'Pending'}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => onOpenRun(r.id)}
                            className="text-[11px] font-semibold text-[#3730A3] hover:underline cursor-pointer"
                          >
                            Open
                          </button>
                          {!isViewingOtherUser && confirmDeleteId !== r.id && (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(r.id)}
                              aria-label="Delete run"
                              className="p-1 text-zinc-400 hover:text-[#DC2626] cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {!isViewingOtherUser && confirmDeleteId === r.id && (
                            <>
                              <button
                                type="button"
                                onClick={async () => {
                                  await onDeleteRun(r.id);
                                  setConfirmDeleteId(null);
                                }}
                                className="px-2 py-0.5 text-[11px] font-semibold text-white bg-[#DC2626] rounded cursor-pointer"
                              >
                                Yes
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="px-2 py-0.5 text-[11px] text-zinc-600 border border-stone-200 rounded cursor-pointer"
                              >
                                No
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

interface DefectsTabProps {
  defects: DefectRecord[];
  isViewingOtherUser: boolean;
  prefillDefect: Omit<DefectRecord, 'ownerId' | 'createdAt' | 'updatedAt'> | null;
  onClearPrefill: () => void;
  onSaveDefect: (defect: Omit<DefectRecord, 'ownerId' | 'createdAt' | 'updatedAt'>) => Promise<void>;
  onUpdateDefectStatus: (defectId: string, status: DefectStatus) => Promise<void>;
  onDeleteDefect: (defectId: string) => Promise<void>;
  onNotify: (tone: 'success' | 'error' | 'info', message: string) => void;
}

const EMPTY_DEFECT = (): Omit<DefectRecord, 'ownerId' | 'createdAt' | 'updatedAt'> => ({
  id: `bug-${Date.now()}`,
  suiteId: '',
  runId: '',
  testCaseId: '',
  title: '',
  severity: 'High',
  priority: 'P1',
  status: 'open',
  stepsToReproduce: '',
  expectedResult: '',
  actualResult: '',
  evidenceNote: '',
  evidenceUrl: '',
  redmineUrl: '',
});

export function DefectsTab({
  defects,
  isViewingOtherUser,
  prefillDefect,
  onClearPrefill,
  onSaveDefect,
  onUpdateDefectStatus,
  onDeleteDefect,
  onNotify,
}: DefectsTabProps) {
  const canEdit = !isViewingOtherUser;
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | DefectStatus>('all');
  const [severityFilter, setSeverityFilter] = useState<'all' | SuiteCaseSeverity>('all');
  const [formOpen, setFormOpen] = useState(Boolean(prefillDefect));
  const [draft, setDraft] = useState<Omit<DefectRecord, 'ownerId' | 'createdAt' | 'updatedAt'>>(
    prefillDefect || EMPTY_DEFECT()
  );
  const [saving, setSaving] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  useEffect(() => {
    if (prefillDefect) {
      setDraft({ ...prefillDefect });
      setFormOpen(true);
    }
  }, [prefillDefect]);

  const activeDraft = draft;
  const isFormVisible = formOpen && canEdit;

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return defects.filter((d) => {
      if (statusFilter !== 'all' && d.status !== statusFilter) return false;
      if (severityFilter !== 'all' && d.severity !== severityFilter) return false;
      if (!q) return true;
      return (
        d.title.toLowerCase().includes(q) ||
        d.testCaseId.toLowerCase().includes(q) ||
        d.actualResult.toLowerCase().includes(q) ||
        d.redmineUrl.toLowerCase().includes(q)
      );
    });
  }, [defects, search, statusFilter, severityFilter]);

  const handleOpenNew = () => {
    onClearPrefill();
    setDraft(EMPTY_DEFECT());
    setFormOpen(true);
  };

  const handleEdit = (defect: DefectRecord) => {
    onClearPrefill();
    setDraft({
      id: defect.id,
      suiteId: defect.suiteId,
      runId: defect.runId,
      testCaseId: defect.testCaseId,
      title: defect.title,
      severity: defect.severity,
      priority: defect.priority,
      status: defect.status,
      stepsToReproduce: defect.stepsToReproduce,
      expectedResult: defect.expectedResult,
      actualResult: defect.actualResult,
      evidenceNote: defect.evidenceNote,
      evidenceUrl: defect.evidenceUrl,
      redmineUrl: defect.redmineUrl,
    });
    setFormOpen(true);
  };

  const closeForm = () => {
    setFormOpen(false);
    onClearPrefill();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const target = activeDraft;
    if (!target.title.trim()) {
      onNotify('error', 'Defect title is required.');
      return;
    }
    if (target.redmineUrl.trim() && !/^https?:\/\//i.test(target.redmineUrl.trim())) {
      onNotify('error', 'Redmine URL must start with http:// or https://');
      return;
    }
    if (target.evidenceUrl.trim() && !/^https?:\/\//i.test(target.evidenceUrl.trim())) {
      onNotify('error', 'Evidence URL must start with http:// or https://');
      return;
    }
    setSaving(true);
    try {
      await onSaveDefect({
        ...target,
        title: target.title.trim(),
        redmineUrl: target.redmineUrl.trim(),
        evidenceUrl: target.evidenceUrl.trim(),
      });
      closeForm();
      onNotify('success', 'Defect saved to log.');
    } catch (err: any) {
      onNotify('error', err?.message || 'Could not save defect.');
    } finally {
      setSaving(false);
    }
  };

  const exportDefectsCsv = () => {
    exportRowsToCsv(
      ['Defect ID', 'Test Case ID', 'Title', 'Severity', 'Priority', 'Status', 'Steps to Reproduce', 'Expected', 'Actual', 'Evidence Note', 'Evidence URL', 'Redmine URL', 'Updated'],
      filtered.map((d) => [
        d.id,
        d.testCaseId,
        d.title,
        d.severity,
        d.priority,
        d.status,
        d.stepsToReproduce,
        d.expectedResult,
        d.actualResult,
        d.evidenceNote,
        d.evidenceUrl,
        d.redmineUrl,
        d.updatedAt,
      ]),
      'qa_defect_log'
    );
  };

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="bg-white border border-stone-200 rounded-xl p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 flex-1">
          <div className="relative flex-1 min-w-[200px] max-w-xs">
            <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search title, TC ID, Redmine..."
              className="w-full pl-8 pr-3 py-2 text-xs bg-[#FAFAF9] border border-stone-200 rounded-lg focus:outline-none focus:bg-white focus:border-[#3730A3]"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'all' | DefectStatus)}
            aria-label="Filter by defect status"
            className="px-2.5 py-2 text-xs bg-[#FAFAF9] border border-stone-200 rounded-lg"
          >
            <option value="all">All statuses</option>
            <option value="open">Open</option>
            <option value="in_progress">In Progress</option>
            <option value="resolved">Resolved</option>
            <option value="closed">Closed</option>
          </select>
          <select
            value={severityFilter}
            onChange={(e) => setSeverityFilter(e.target.value as 'all' | SuiteCaseSeverity)}
            aria-label="Filter by defect severity"
            className="px-2.5 py-2 text-xs bg-[#FAFAF9] border border-stone-200 rounded-lg"
          >
            <option value="all">All severities</option>
            <option value="Critical">Critical</option>
            <option value="High">High</option>
            <option value="Medium">Medium</option>
            <option value="Low">Low</option>
          </select>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {filtered.length > 0 && (
            <button
              type="button"
              onClick={exportDefectsCsv}
              className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[38px] text-xs font-medium text-zinc-700 bg-white border border-stone-200 hover:bg-stone-50 rounded-lg cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export CSV</span>
            </button>
          )}
          {canEdit && (
            <button
              type="button"
              onClick={handleOpenNew}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[38px] text-xs font-semibold text-white bg-[#DC2626] hover:bg-rose-700 rounded-lg cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Log Defect</span>
            </button>
          )}
        </div>
      </div>

      {/* Create / Edit Defect Form */}
      {isFormVisible && (
        <form
          onSubmit={handleSubmit}
          className="bg-white border border-rose-200 rounded-xl p-4 sm:p-5 space-y-3.5"
        >
          <div className="flex items-center justify-between">
            <h3 className="font-display text-sm font-semibold text-[#18181B] inline-flex items-center gap-2">
              <Bug className="w-4 h-4 text-[#DC2626]" />
              <span>Defect Report</span>
            </h3>
            <button
              type="button"
              onClick={closeForm}
              aria-label="Close defect form"
              className="p-1 text-zinc-400 hover:text-[#18181B] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <div className="sm:col-span-2 space-y-1">
              <label htmlFor="bug-title" className="text-xs font-medium text-zinc-700">
                Defect Title *
              </label>
              <input
                id="bug-title"
                required
                value={activeDraft.title}
                onChange={(e) => setDraft((p) => ({ ...p, title: e.target.value }))}
                placeholder="e.g., Login submits with blank password and throws 500"
                className="w-full px-3 py-2 text-xs bg-[#FAFAF9] border border-stone-200 rounded-lg focus:outline-none focus:bg-white focus:border-[#3730A3]"
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="bug-sev" className="text-xs font-medium text-zinc-700">
                Severity
              </label>
              <select
                id="bug-sev"
                value={activeDraft.severity}
                onChange={(e) =>
                  setDraft((p) => ({ ...p, severity: e.target.value as SuiteCaseSeverity }))
                }
                className="w-full px-3 py-2 text-xs bg-[#FAFAF9] border border-stone-200 rounded-lg"
              >
                <option value="Critical">Critical</option>
                <option value="High">High</option>
                <option value="Medium">Medium</option>
                <option value="Low">Low</option>
              </select>
            </div>
            <div className="space-y-1">
              <label htmlFor="bug-prio" className="text-xs font-medium text-zinc-700">
                Priority
              </label>
              <select
                id="bug-prio"
                value={activeDraft.priority}
                onChange={(e) =>
                  setDraft((p) => ({ ...p, priority: e.target.value as SuiteCasePriority }))
                }
                className="w-full px-3 py-2 text-xs bg-[#FAFAF9] border border-stone-200 rounded-lg"
              >
                <option value="P1">P1</option>
                <option value="P2">P2</option>
                <option value="P3">P3</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="space-y-1">
              <label htmlFor="bug-tcid" className="text-xs font-medium text-zinc-700">
                Linked Test Case ID
              </label>
              <input
                id="bug-tcid"
                value={activeDraft.testCaseId}
                onChange={(e) => setDraft((p) => ({ ...p, testCaseId: e.target.value }))}
                placeholder="AUTH-001"
                className="w-full px-3 py-2 text-xs font-mono bg-[#FAFAF9] border border-stone-200 rounded-lg"
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="bug-redmine" className="text-xs font-medium text-zinc-700">
                Redmine Issue URL (optional)
              </label>
              <input
                id="bug-redmine"
                type="url"
                value={activeDraft.redmineUrl}
                onChange={(e) => setDraft((p) => ({ ...p, redmineUrl: e.target.value }))}
                placeholder="https://redmine.company.com/issues/1234"
                className="w-full px-3 py-2 text-xs font-mono bg-[#FAFAF9] border border-stone-200 rounded-lg"
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="bug-ev-url" className="text-xs font-medium text-zinc-700">
                Evidence Screenshot URL
              </label>
              <input
                id="bug-ev-url"
                type="url"
                value={activeDraft.evidenceUrl}
                onChange={(e) => setDraft((p) => ({ ...p, evidenceUrl: e.target.value }))}
                placeholder="https://..."
                className="w-full px-3 py-2 text-xs font-mono bg-[#FAFAF9] border border-stone-200 rounded-lg"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label htmlFor="bug-steps" className="text-xs font-medium text-zinc-700">
                Steps to Reproduce
              </label>
              <textarea
                id="bug-steps"
                rows={3}
                value={activeDraft.stepsToReproduce}
                onChange={(e) => setDraft((p) => ({ ...p, stepsToReproduce: e.target.value }))}
                className="w-full px-3 py-2 text-xs bg-[#FAFAF9] border border-stone-200 rounded-lg"
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="bug-actual" className="text-xs font-medium text-zinc-700">
                Actual Result
              </label>
              <textarea
                id="bug-actual"
                rows={3}
                value={activeDraft.actualResult}
                onChange={(e) => setDraft((p) => ({ ...p, actualResult: e.target.value }))}
                className="w-full px-3 py-2 text-xs bg-[#FAFAF9] border border-stone-200 rounded-lg"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label htmlFor="bug-expected" className="text-xs font-medium text-zinc-700">
                Expected Result
              </label>
              <textarea
                id="bug-expected"
                rows={2}
                value={activeDraft.expectedResult}
                onChange={(e) => setDraft((p) => ({ ...p, expectedResult: e.target.value }))}
                className="w-full px-3 py-2 text-xs bg-[#FAFAF9] border border-stone-200 rounded-lg"
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="bug-ev-note" className="text-xs font-medium text-zinc-700">
                Evidence Note
              </label>
              <textarea
                id="bug-ev-note"
                rows={2}
                value={activeDraft.evidenceNote}
                onChange={(e) => setDraft((p) => ({ ...p, evidenceNote: e.target.value }))}
                className="w-full px-3 py-2 text-xs bg-[#FAFAF9] border border-stone-200 rounded-lg"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={closeForm}
              className="px-3.5 py-2 text-xs font-medium text-zinc-600 bg-white border border-stone-200 rounded-lg cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-xs font-semibold text-white bg-[#DC2626] hover:bg-rose-700 rounded-lg disabled:opacity-50 cursor-pointer"
            >
              {saving ? 'Saving...' : 'Save Defect'}
            </button>
          </div>
        </form>
      )}

      {/* Defect List */}
      <div className="bg-white border border-stone-200 rounded-xl divide-y divide-stone-100">
        {filtered.length === 0 ? (
          <div className="p-8 text-center text-xs text-zinc-500">
            No defects match your current filter. Failed cases in the Execution Runner can be logged here in one click.
          </div>
        ) : (
          filtered.map((bug) => (
            <div key={bug.id} className="p-4 space-y-2">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="space-y-1 min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2 text-[11px] text-zinc-500">
                    {bug.testCaseId && (
                      <>
                        <span className="font-mono font-semibold text-[#3730A3]">{bug.testCaseId}</span>
                        <span>·</span>
                      </>
                    )}
                    <span
                      className={`font-semibold ${
                        bug.severity === 'Critical' || bug.severity === 'High'
                          ? 'text-[#DC2626]'
                          : 'text-zinc-600'
                      }`}
                    >
                      {bug.severity}
                    </span>
                    <span>·</span>
                    <span className="font-mono">{bug.priority}</span>
                    {bug.redmineUrl && (
                      <>
                        <span>·</span>
                        <a
                          href={bug.redmineUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-[#3730A3] hover:underline font-medium"
                        >
                          <span>Redmine</span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      </>
                    )}
                    {bug.evidenceUrl && (
                      <>
                        <span>·</span>
                        <a
                          href={bug.evidenceUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-zinc-700 hover:underline"
                        >
                          <span>Evidence</span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      </>
                    )}
                  </div>
                  <p className="text-sm font-semibold text-[#18181B]">{bug.title}</p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <select
                    disabled={!canEdit}
                    value={bug.status}
                    aria-label={`Status for ${bug.title}`}
                    onChange={(e) => onUpdateDefectStatus(bug.id, e.target.value as DefectStatus)}
                    className="px-2 py-1 text-[11px] font-medium bg-[#FAFAF9] border border-stone-200 rounded-md"
                  >
                    <option value="open">Open</option>
                    <option value="in_progress">In Progress</option>
                    <option value="resolved">Resolved</option>
                    <option value="closed">Closed</option>
                  </select>
                  {canEdit && (
                    confirmDeleteId === bug.id ? (
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={async () => {
                            await onDeleteDefect(bug.id);
                            setConfirmDeleteId(null);
                          }}
                          className="px-2 py-1 text-[11px] font-semibold text-white bg-[#DC2626] rounded cursor-pointer"
                        >
                          Delete
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="px-2 py-1 text-[11px] text-zinc-600 border border-stone-200 rounded cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={() => handleEdit(bug)}
                          aria-label={`Edit defect ${bug.title}`}
                          className="p-1.5 text-zinc-400 hover:text-[#3730A3] cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(bug.id)}
                          aria-label={`Delete defect ${bug.title}`}
                          className="p-1.5 text-zinc-400 hover:text-[#DC2626] cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </>
                    )
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px] text-zinc-600">
                {bug.actualResult && (
                  <p>
                    <span className="font-semibold text-zinc-700">Actual: </span>
                    {bug.actualResult}
                  </p>
                )}
                {bug.expectedResult && (
                  <p>
                    <span className="font-semibold text-zinc-700">Expected: </span>
                    {bug.expectedResult}
                  </p>
                )}
                {bug.evidenceNote && (
                  <p className="sm:col-span-2">
                    <span className="font-semibold text-zinc-700">Evidence: </span>
                    {bug.evidenceNote}
                  </p>
                )}
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
