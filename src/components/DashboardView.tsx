import { useMemo, useState } from 'react';
import {
  ArrowRight,
  BellRing,
  Check,
  CheckCircle2,
  ClipboardList,
  Clock,
  ExternalLink,
  Flame,
  Mail,
  Pencil,
  Plus,
  Table2,
  X,
} from 'lucide-react';
import type {
  ColumnMapping,
  MentorTab,
  RedmineIssue,
  SavedMediaUploadEntry,
  SpreadsheetMeta,
  TestSuiteDashboardSummary,
} from '../types/qa';
import { getCellByRole } from '../lib/columnMapping';

interface DashboardViewProps {
  issues: RedmineIssue[];
  isLoadingIssues: boolean;
  alertEmail: string;
  autoEmailEnabled: boolean;
  smtpConfigured: boolean;
  lastAlertSentAt: string | null;
  activeSpreadsheet: SpreadsheetMeta | null;
  activeTabTitle: string | null;
  sheetRows: string[][];
  columnMapping: ColumnMapping;
  onQuickUpdateIssue: (
    id: string,
    patch: { status?: 'pending' | 'complete'; percentage?: number }
  ) => Promise<void>;
  onUpdateAlertSettings: (patch: {
    alertEmail?: string;
    autoEmailEnabled?: boolean;
  }) => Promise<void>;
  onOpenRedmine: () => void;
  onOpenSheets: () => void;
  onOpenPendingAlert: () => void;
  savedMediaUploads?: SavedMediaUploadEntry[];
  savedStoryCaseCount?: number;
  savedSuggestionCount?: number;
  savedDevCaseCount?: number;
  onOpenSavedMedia?: (entry: SavedMediaUploadEntry) => void;
  onOpenMentorTab?: (tab: MentorTab) => void;
  testSuiteSummary?: TestSuiteDashboardSummary | null;
  onOpenTestSuites?: () => void;
}

function formatRelativeTime(iso: string | null): string {
  if (!iso) return 'Not sent yet';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Not sent yet';
  return d.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function DashboardView({
  issues,
  isLoadingIssues,
  alertEmail,
  autoEmailEnabled,
  smtpConfigured,
  lastAlertSentAt,
  activeSpreadsheet,
  activeTabTitle,
  sheetRows,
  columnMapping,
  onQuickUpdateIssue,
  onUpdateAlertSettings,
  onOpenRedmine,
  onOpenSheets,
  onOpenPendingAlert,
  savedMediaUploads = [],
  savedStoryCaseCount = 0,
  savedSuggestionCount = 0,
  savedDevCaseCount = 0,
  onOpenSavedMedia,
  onOpenMentorTab,
  testSuiteSummary = null,
  onOpenTestSuites,
}: DashboardViewProps) {
  const [editingEmail, setEditingEmail] = useState(false);
  const [draftEmail, setDraftEmail] = useState(alertEmail);
  const [savingSettings, setSavingSettings] = useState(false);
  const [emailError, setEmailError] = useState<string | null>(null);
  const safeIssues = useMemo(
    () =>
      Array.isArray(issues)
        ? issues.filter((i): i is RedmineIssue => Boolean(i && typeof i === 'object'))
        : [],
    [issues]
  );

  const stats = useMemo(() => {
    const total = safeIssues.length;
    const completed = safeIssues.filter((i) => i?.status === 'complete').length;
    const pendingList = safeIssues.filter((i) => i?.status === 'pending');
    const pending = pendingList.length;
    const avgPercentage =
      total > 0
        ? Math.round(safeIssues.reduce((acc, item) => acc + (item?.percentage ?? 0), 0) / total)
        : 0;
    const completeShare = total > 0 ? Math.round((completed / total) * 100) : 0;
    const pendingShare = total > 0 ? 100 - completeShare : 0;
    const highPriorityPending = pendingList.filter((i) => i?.priority === 'High').length;
    return {
      total,
      completed,
      pending,
      pendingList,
      avgPercentage,
      completeShare,
      pendingShare,
      highPriorityPending,
    };
  }, [safeIssues]);

  const sheetStats = useMemo(() => {
    if (sheetRows.length <= 1) {
      return { total: 0, pass: 0, fail: 0, warn: 0, untested: 0 };
    }
    let pass = 0;
    let fail = 0;
    let warn = 0;
    let untested = 0;
    const dataRows = sheetRows.slice(1);
    for (const row of dataRows) {
      const s = getCellByRole(row, columnMapping, 'status').trim().toLowerCase();
      if (!s || s.includes('untest') || s.includes('not run')) {
        untested++;
      } else if (s.includes('pass') || s === 'ok' || s === 'done' || s.includes('verif')) {
        pass++;
      } else if (s.includes('fail') || s.includes('bug') || s.includes('error')) {
        fail++;
      } else if (s.includes('block') || s.includes('flak') || s.includes('warn') || s.includes('pend')) {
        warn++;
      } else {
        untested++;
      }
    }
    return { total: dataRows.length, pass, fail, warn, untested };
  }, [sheetRows, columnMapping]);

  const mentorGuidanceText = useMemo(() => {
    if (stats.total === 0) {
      return 'Add your assigned Redmine testing links to begin tracking live completion percentages and automatic pending alerts.';
    }
    if (stats.pending === 0) {
      return `All ${stats.completed} assigned Redmine testing issues are marked Complete. Great discipline—keep your regression sheet synced before release.`;
    }
    if (stats.highPriorityPending > 0) {
      return `Focus first on your ${stats.highPriorityPending} High-priority pending Redmine ${
        stats.highPriorityPending === 1 ? 'ticket' : 'tickets'
      }. Update progress percentages as you finish each test scenario so your dashboard stays accurate.`;
    }
    return `You have ${stats.pending} pending Redmine testing ${
      stats.pending === 1 ? 'case' : 'cases'
    } averaging ${stats.avgPercentage}% completion. Close out tickets near 75%+ first to build momentum.`;
  }, [stats]);

  if (isLoadingIssues && issues.length === 0) {
    return (
      <div className="flex-1 overflow-y-auto bg-[#FAFAF9] p-4 sm:p-6 lg:p-8">
        <div className="max-w-6xl mx-auto space-y-5 sm:space-y-6">
          <div className="h-9 w-52 bg-stone-200/70 rounded-lg animate-pulse" />
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="h-24 sm:h-28 bg-white border border-stone-200 rounded-xl animate-pulse" />
            ))}
          </div>
          <div className="h-64 bg-white border border-stone-200 rounded-xl animate-pulse" />
        </div>
      </div>
    );
  }

  return (
    <div className="flex-1 overflow-y-auto bg-[#FAFAF9] p-4 sm:p-6 lg:p-8">
      <div className="max-w-6xl mx-auto space-y-5 sm:space-y-6">
        {/* Page Header */}
        <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-end justify-between gap-3 sm:gap-4">
          <div className="space-y-1">
            <p className="text-xs font-medium text-[#3730A3]">
              Live QA Progress Overview
            </p>
            <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#18181B]">
              Testing Dashboard
            </h1>
            <p className="text-xs sm:text-sm text-zinc-600">
              Counts and progress update live from your assigned Redmine issues and active test suites.
            </p>
          </div>

          <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2 sm:gap-2.5">
            {stats.pending > 0 && (
              <button
                type="button"
                onClick={onOpenPendingAlert}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 sm:py-2 min-h-[42px] sm:min-h-0 text-xs font-semibold text-white bg-[#F97316] rounded-lg hover:bg-[#EA580C] transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <Mail className="w-3.5 h-3.5" />
                <span>Send Pending Mail ({stats.pending})</span>
              </button>
            )}
            <button
              type="button"
              onClick={onOpenRedmine}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 sm:py-2 min-h-[42px] sm:min-h-0 text-xs font-semibold text-white bg-[#3730A3] rounded-lg hover:bg-[#312E81] transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Manage Redmine Issues</span>
            </button>
          </div>
        </div>

        {/* 2x2 Mobile / 4-Column Desktop Dynamic KPI Summary Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          <div className="bg-white border border-stone-200 rounded-xl p-3.5 sm:p-5 space-y-1.5 sm:space-y-2">
            <div className="text-[11px] sm:text-xs font-medium text-zinc-500">Total Assigned</div>
            <div className="font-mono text-2xl sm:text-3xl font-semibold tabular-nums text-[#18181B]">
              {stats.total}
            </div>
            <div className="text-[11px] sm:text-xs text-zinc-500 truncate">
              Redmine testing queue
            </div>
          </div>

          <div className="bg-white border border-stone-200 rounded-xl p-3.5 sm:p-5 space-y-1.5 sm:space-y-2">
            <div className="flex items-center justify-between gap-1">
              <span className="text-[11px] sm:text-xs font-medium text-zinc-500">Completed</span>
              <CheckCircle2 className="w-4 h-4 text-[#10B981] shrink-0" />
            </div>
            <div className="font-mono text-2xl sm:text-3xl font-semibold tabular-nums text-[#10B981]">
              {stats.completed}
            </div>
            <div className="text-[11px] sm:text-xs text-zinc-500 font-mono tabular-nums truncate">
              {stats.completeShare}% of assigned
            </div>
          </div>

          <div className="bg-white border border-stone-200 rounded-xl p-3.5 sm:p-5 space-y-1.5 sm:space-y-2">
            <div className="flex items-center justify-between gap-1">
              <span className="text-[11px] sm:text-xs font-medium text-zinc-500">Pending</span>
              <Clock className="w-4 h-4 text-[#F59E0B] shrink-0" />
            </div>
            <div className="font-mono text-2xl sm:text-3xl font-semibold tabular-nums text-[#F59E0B]">
              {stats.pending}
            </div>
            <div className="text-[11px] sm:text-xs text-zinc-500 truncate">
              {stats.pending > 0 ? (
                <span className="font-mono text-[#3730A3] font-medium">
                  {stats.pendingList
                    .slice(0, 3)
                    .map((i) => i.issueKey)
                    .join(', ')}
                  {stats.pending > 3 ? ` +${stats.pending - 3}` : ''}
                </span>
              ) : (
                'Zero blockers'
              )}
            </div>
          </div>

          <div className="bg-white border border-stone-200 rounded-xl p-3.5 sm:p-5 space-y-2">
            <div className="flex items-center justify-between gap-1">
              <span className="text-[11px] sm:text-xs font-medium text-zinc-500 truncate">Completion</span>
              <span className="font-mono text-[11px] sm:text-xs font-semibold tabular-nums text-[#3730A3] shrink-0">
                {stats.avgPercentage}%
              </span>
            </div>
            <div className="font-mono text-2xl sm:text-3xl font-semibold tabular-nums text-[#3730A3]">
              {stats.avgPercentage}%
            </div>
            <div className="h-2 w-full bg-stone-100 rounded-full overflow-hidden">
              <div
                className="h-full bg-[#3730A3] rounded-full transition-all duration-300"
                style={{ width: `${stats.avgPercentage}%` }}
              />
            </div>
          </div>
        </div>

        {/* Main 2-Column Content Split */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left 8 Columns: Status Breakdown + Active Redmine Progress Table */}
          <div className="lg:col-span-8 bg-white border border-stone-200 rounded-xl divide-y divide-stone-200">
            {/* Dynamic Status Ratio Bar */}
            <div className="p-4 sm:p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="font-display text-sm font-semibold text-[#18181B]">
                    Redmine Issue Status Breakdown
                  </h2>
                  <p className="text-xs text-zinc-500 mt-0.5">
                    Real-time split between completed and pending Redmine assignments
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2 sm:gap-3 text-xs font-mono tabular-nums">
                  <span className="text-[#10B981] font-medium">
                    Complete {stats.completed} ({stats.completeShare}%)
                  </span>
                  <span className="text-stone-300">·</span>
                  <span className="text-[#F59E0B] font-medium">
                    Pending {stats.pending} ({stats.pendingShare}%)
                  </span>
                </div>
              </div>

              <div className="h-3 w-full bg-stone-100 rounded-full overflow-hidden flex">
                {stats.total > 0 ? (
                  <>
                    <div
                      className="h-full bg-[#10B981] transition-all duration-300"
                      style={{ width: `${stats.completeShare}%` }}
                      title={`Complete: ${stats.completed}`}
                    />
                    <div
                      className="h-full bg-[#F59E0B] transition-all duration-300"
                      style={{ width: `${stats.pendingShare}%` }}
                      title={`Pending: ${stats.pending}`}
                    />
                  </>
                ) : (
                  <div className="h-full w-full bg-stone-200/70" />
                )}
              </div>
            </div>

            {/* Live Redmine Issue Progress List */}
            <div className="p-4 sm:p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-display text-sm font-semibold text-[#18181B]">
                  Assigned Redmine Progress ({issues.length})
                </h3>
                <button
                  type="button"
                  onClick={onOpenRedmine}
                  className="inline-flex items-center gap-1 text-xs font-medium text-[#3730A3] hover:text-[#312E81] cursor-pointer whitespace-nowrap"
                >
                  <span>Update URLs & %</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>

              {issues.length === 0 ? (
                <div className="px-4 py-8 sm:py-10 text-center space-y-3 border border-dashed border-stone-200 rounded-lg bg-[#FAFAF9]">
                  <p className="text-sm font-medium text-[#18181B]">
                    No Redmine issues added yet
                  </p>
                  <p className="text-xs text-zinc-600 max-w-md mx-auto leading-relaxed">
                    Add the Redmine URLs assigned by your company along with status (Complete or Pending) and completion percentage to power this live dashboard.
                  </p>
                  <button
                    type="button"
                    onClick={onOpenRedmine}
                    className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 sm:py-2 min-h-[42px] sm:min-h-0 text-xs font-semibold text-white bg-[#3730A3] rounded-lg hover:bg-[#312E81] transition-colors cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add First Redmine Issue</span>
                  </button>
                </div>
              ) : (
                <div className="divide-y divide-stone-100">
                  {safeIssues.map((item) => {
                    const isComplete = item?.status === 'complete';
                    return (
                      <div
                        key={item.id}
                        className="py-3.5 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div className="min-w-0 flex-1 space-y-1.5">
                          <div className="flex items-center gap-2 text-xs text-zinc-500 flex-wrap">
                            <span className="font-mono font-semibold text-[#3730A3]">
                              {item.issueKey}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span
                              className={`font-semibold ${
                                isComplete ? 'text-[#10B981]' : 'text-[#F59E0B]'
                              }`}
                            >
                              {isComplete ? 'Complete' : 'Pending'}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span>{item.priority} Priority</span>
                            {item.dueDate && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="font-mono tabular-nums">Due {item.dueDate}</span>
                              </>
                            )}
                          </div>

                          <div className="flex items-center gap-2 min-w-0">
                            <p className="text-sm font-medium text-[#18181B] truncate">
                              {item.title}
                            </p>
                            <a
                              href={item.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              title={`Open ${item.url}`}
                              className="inline-flex items-center justify-center p-1 text-[#3730A3] hover:underline shrink-0"
                            >
                              <ExternalLink className="w-3.5 h-3.5" />
                            </a>
                          </div>

                          <div className="flex items-center gap-3 max-w-md">
                            <div className="flex-1 h-1.5 bg-stone-100 rounded-full overflow-hidden">
                              <div
                                className={`h-full rounded-full transition-all duration-300 ${
                                  isComplete ? 'bg-[#10B981]' : 'bg-[#F59E0B]'
                                }`}
                                style={{ width: `${item.percentage}%` }}
                              />
                            </div>
                            <span className="font-mono text-xs tabular-nums text-zinc-600 w-9 text-right">
                              {item.percentage}%
                            </span>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() =>
                              void onQuickUpdateIssue(item.id, {
                                status: isComplete ? 'pending' : 'complete',
                                percentage: isComplete ? 50 : 100,
                              })
                            }
                            className={`w-full sm:w-auto inline-flex items-center justify-center px-3 py-2 sm:py-1.5 min-h-[40px] sm:min-h-0 text-xs font-medium rounded-lg border transition-colors cursor-pointer whitespace-nowrap ${
                              isComplete
                                ? 'text-zinc-700 bg-white border-stone-200 hover:bg-[#FAFAF9]'
                                : 'text-white bg-[#3730A3] border-[#3730A3] hover:bg-[#312E81]'
                            }`}
                          >
                            {isComplete ? 'Reopen Pending' : 'Mark Complete'}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Right 4 Columns: Warm Coral Mentor Guidance + Pending Alert + Linked Sheet Summary */}
          <div className="lg:col-span-4 space-y-4 sm:space-y-5">
            {/* Warm Coral Mentor Tip & Streak Card */}
            <div className="bg-white border border-stone-200 rounded-xl p-4 sm:p-5 space-y-3.5">
              <div className="flex items-center justify-between gap-2">
                <div className="inline-flex items-center gap-2 text-xs font-semibold text-[#F97316]">
                  <Flame className="w-4 h-4" />
                  <span>QA Mentor Guidance</span>
                </div>
                <span className="font-mono text-xs font-semibold tabular-nums text-[#F97316]">
                  {stats.completed} Done
                </span>
              </div>

              <p className="text-sm text-[#18181B] leading-relaxed">
                {mentorGuidanceText}
              </p>

              <div className="pt-3 border-t border-stone-100 space-y-2.5">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="text-zinc-500 shrink-0">Alert Email</span>
                    {!editingEmail && (
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="font-mono text-[#18181B] font-medium truncate">
                          {alertEmail}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setDraftEmail(alertEmail);
                            setEmailError(null);
                            setEditingEmail(true);
                          }}
                          title="Edit alert email"
                          aria-label="Edit alert email"
                          className="p-1 text-zinc-400 hover:text-[#3730A3] rounded cursor-pointer shrink-0"
                        >
                          <Pencil className="w-3 h-3" />
                        </button>
                      </div>
                    )}
                  </div>

                  {editingEmail && (
                    <form
                      onSubmit={async (e) => {
                        e.preventDefault();
                        const cleaned = draftEmail.trim();
                        if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(cleaned)) {
                          setEmailError('Enter a valid email address.');
                          return;
                        }
                        setSavingSettings(true);
                        setEmailError(null);
                        try {
                          await onUpdateAlertSettings({ alertEmail: cleaned });
                          setEditingEmail(false);
                        } catch (err: any) {
                          setEmailError(err?.message || 'Could not update email.');
                        } finally {
                          setSavingSettings(false);
                        }
                      }}
                      className="space-y-1.5"
                    >
                      <div className="flex items-center gap-1.5">
                        <input
                          type="email"
                          value={draftEmail}
                          onChange={(e) => {
                            setDraftEmail(e.target.value);
                            if (emailError) setEmailError(null);
                          }}
                          disabled={savingSettings}
                          className="flex-1 min-w-0 px-2.5 py-1.5 text-xs font-mono bg-[#FAFAF9] border border-stone-200 rounded-md text-[#18181B] focus:outline-none focus:bg-white focus:border-[#3730A3]"
                          placeholder="tcjishnuprasad@gmail.com"
                        />
                        <button
                          type="submit"
                          disabled={savingSettings}
                          aria-label="Save alert email"
                          className="p-1.5 text-white bg-[#3730A3] rounded-md hover:bg-[#312E81] disabled:opacity-50 cursor-pointer shrink-0"
                        >
                          <Check className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingEmail(false);
                            setEmailError(null);
                          }}
                          aria-label="Cancel editing alert email"
                          className="p-1.5 text-zinc-500 hover:text-[#18181B] rounded-md cursor-pointer shrink-0"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      {emailError && <p className="text-[11px] text-[#EF4444]">{emailError}</p>}
                    </form>
                  )}
                </div>

                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="text-zinc-500 shrink-0">Auto-Mail on Pending</span>
                  <button
                    type="button"
                    disabled={savingSettings}
                    onClick={async () => {
                      setSavingSettings(true);
                      try {
                        await onUpdateAlertSettings({ autoEmailEnabled: !autoEmailEnabled });
                      } finally {
                        setSavingSettings(false);
                      }
                    }}
                    className={`px-2 py-0.5 rounded font-mono text-[11px] font-semibold border transition-colors cursor-pointer ${
                      autoEmailEnabled
                        ? 'bg-[#10B981]/10 border-[#10B981]/30 text-[#10B981]'
                        : 'bg-stone-100 border-stone-200 text-zinc-500'
                    }`}
                  >
                    {autoEmailEnabled ? 'ON' : 'OFF'}
                  </button>
                </div>

                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="text-zinc-500 shrink-0">Delivery Mode</span>
                  <span className="text-[11px] font-medium text-right text-zinc-700">
                    {!autoEmailEnabled
                      ? 'Manual only'
                      : smtpConfigured
                      ? 'Automatic SMTP active'
                      : 'Needs SMTP secrets · Gmail ready'}
                  </span>
                </div>

                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="text-zinc-500 shrink-0">Last Alert Sent</span>
                  <span className="font-mono text-zinc-600 tabular-nums text-right">
                    {formatRelativeTime(lastAlertSentAt)}
                  </span>
                </div>

                {stats.pending > 0 ? (
                  <button
                    type="button"
                    onClick={onOpenPendingAlert}
                    className="w-full mt-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 sm:py-2 min-h-[42px] sm:min-h-0 text-xs font-semibold text-white bg-[#F97316] rounded-lg hover:bg-[#EA580C] transition-colors cursor-pointer"
                  >
                    <BellRing className="w-3.5 h-3.5" />
                    <span>Review & Email Pending Alert</span>
                  </button>
                ) : (
                  <p className="text-xs text-[#10B981] font-medium">
                    No pending Redmine alerts right now.
                  </p>
                )}
              </div>
            </div>

            {/* Built-in Test Suites & Release Readiness Card */}
            {onOpenTestSuites && (
              <div className="bg-white border border-stone-200 rounded-xl p-5 space-y-3.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="inline-flex items-center gap-2 text-xs font-semibold text-[#3730A3]">
                    <ClipboardList className="w-4 h-4" />
                    <span>Test Suites &amp; Runs</span>
                  </div>
                  <button
                    type="button"
                    onClick={onOpenTestSuites}
                    className="text-xs font-medium text-[#3730A3] hover:underline cursor-pointer"
                  >
                    Open Runner
                  </button>
                </div>

                {testSuiteSummary && (testSuiteSummary.suiteCount > 0 || testSuiteSummary.openDefectCount > 0) ? (
                  <div className="space-y-3">
                    <div className="grid grid-cols-2 gap-2.5 text-xs">
                      <div className="p-2.5 rounded-lg bg-[#FAFAF9] border border-stone-200">
                        <div className="text-zinc-500">Latest Pass Rate</div>
                        <div className="font-mono text-lg font-semibold tabular-nums text-[#10B981] mt-0.5">
                          {testSuiteSummary.latestPassRate !== null
                            ? `${testSuiteSummary.latestPassRate}%`
                            : '—'}
                        </div>
                      </div>
                      <div className="p-2.5 rounded-lg bg-[#FAFAF9] border border-stone-200">
                        <div className="text-zinc-500">Open Defects</div>
                        <div className="font-mono text-lg font-semibold tabular-nums text-[#DC2626] mt-0.5">
                          {testSuiteSummary.openDefectCount}
                        </div>
                      </div>
                      <div className="p-2.5 rounded-lg bg-[#FAFAF9] border border-stone-200">
                        <div className="text-zinc-500">Suites / Runs</div>
                        <div className="font-mono text-lg font-semibold tabular-nums text-[#18181B] mt-0.5">
                          {testSuiteSummary.suiteCount} / {testSuiteSummary.runCount}
                        </div>
                      </div>
                      <div className="p-2.5 rounded-lg bg-[#FAFAF9] border border-stone-200">
                        <div className="text-zinc-500">Pending Sign-Off</div>
                        <div className="font-mono text-lg font-semibold tabular-nums text-[#D97706] mt-0.5">
                          {testSuiteSummary.pendingSignOffCount}
                        </div>
                      </div>
                    </div>
                    {testSuiteSummary.latestRunName && (
                      <p className="text-[11px] text-zinc-500 truncate">
                        Latest run: <span className="text-zinc-700 font-medium">{testSuiteSummary.latestRunName}</span>
                      </p>
                    )}
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    <p className="text-xs text-zinc-600 leading-relaxed">
                      Create built-in test suites, import CSV or Excel cases, execute Pass/Fail/Blocked runs, and track defects with Redmine links.
                    </p>
                    <button
                      type="button"
                      onClick={onOpenTestSuites}
                      className="w-full px-3.5 py-2 text-xs font-semibold text-white bg-[#3730A3] rounded-lg hover:bg-[#312E81] transition-colors cursor-pointer"
                    >
                      Open Test Suites &amp; Runner
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* Linked Google Sheet QA Summary */}
            <div className="bg-white border border-stone-200 rounded-xl p-5 space-y-3.5">
              <div className="flex items-center justify-between gap-2">
                <div className="inline-flex items-center gap-2 text-xs font-semibold text-[#3730A3]">
                  <Table2 className="w-4 h-4" />
                  <span>Active Test Sheet</span>
                </div>
                <button
                  type="button"
                  onClick={onOpenSheets}
                  className="text-xs font-medium text-[#3730A3] hover:underline cursor-pointer"
                >
                  Open Workbench
                </button>
              </div>

              {activeSpreadsheet && activeTabTitle ? (
                <div className="space-y-3">
                  <div className="text-xs text-zinc-600">
                    <span className="font-medium text-[#18181B]">{activeSpreadsheet.title}</span>
                    <span className="mx-1.5 text-stone-300">/</span>
                    <span className="font-mono">{activeTabTitle}</span>
                  </div>
                  <div className="grid grid-cols-2 gap-2.5 text-xs">
                    <div className="p-2.5 rounded-lg bg-[#FAFAF9] border border-stone-200">
                      <div className="text-zinc-500">Pass / Verified</div>
                      <div className="font-mono text-lg font-semibold tabular-nums text-[#10B981] mt-0.5">
                        {sheetStats.pass}
                      </div>
                    </div>
                    <div className="p-2.5 rounded-lg bg-[#FAFAF9] border border-stone-200">
                      <div className="text-zinc-500">Fail / Bug</div>
                      <div className="font-mono text-lg font-semibold tabular-nums text-[#EF4444] mt-0.5">
                        {sheetStats.fail}
                      </div>
                    </div>
                    <div className="p-2.5 rounded-lg bg-[#FAFAF9] border border-stone-200">
                      <div className="text-zinc-500">Warning / Blocked</div>
                      <div className="font-mono text-lg font-semibold tabular-nums text-[#F59E0B] mt-0.5">
                        {sheetStats.warn}
                      </div>
                    </div>
                    <div className="p-2.5 rounded-lg bg-[#FAFAF9] border border-stone-200">
                      <div className="text-zinc-500">Untested</div>
                      <div className="font-mono text-lg font-semibold tabular-nums text-[#18181B] mt-0.5">
                        {sheetStats.untested}
                      </div>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="space-y-2.5">
                  <p className="text-xs text-zinc-600 leading-relaxed">
                    Open a Google Sheet in the Sheets QA workbench to see live Pass, Fail, and Warning test result totals here.
                  </p>
                  <button
                    type="button"
                    onClick={onOpenSheets}
                    className="w-full px-3.5 py-2 text-xs font-medium text-[#3730A3] bg-[#EEF2FF] rounded-lg hover:bg-[#3730A3]/15 transition-colors cursor-pointer"
                  >
                    Open Google Sheets QA
                  </button>
                </div>
              )}
            </div>

            {/* Saved Uploads & QA Work (persisted per account across logout & login) */}
            {(savedMediaUploads.length > 0 ||
              savedStoryCaseCount > 0 ||
              savedSuggestionCount > 0 ||
              savedDevCaseCount > 0) && (
              <div className="bg-white border border-stone-200 rounded-xl p-5 space-y-3.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-display text-xs font-semibold text-[#3730A3]">
                    Saved Uploads & QA Work
                  </span>
                  <span className="text-[11px] font-mono text-zinc-500">
                    Synced to account
                  </span>
                </div>

                {savedMediaUploads.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="text-[11px] font-medium text-zinc-500">
                      Uploaded Media ({savedMediaUploads.length})
                    </div>
                    <div className="divide-y divide-stone-100 border border-stone-200 rounded-lg bg-[#FAFAF9]">
                      {savedMediaUploads.slice(0, 3).map((entry) => (
                        <div
                          key={entry.id}
                          className="px-3 py-2 flex items-center justify-between gap-2 text-xs"
                        >
                          <div className="min-w-0 flex-1">
                            <p className="font-medium text-[#18181B] truncate">
                              {entry.moduleName || 'Uploaded Media QA'}
                            </p>
                            <p className="text-[11px] text-zinc-500 truncate">
                              {entry.files.map((f) => f.name).join(', ') ||
                                `${entry.result.testCases.length} test cases`}
                            </p>
                          </div>
                          {onOpenSavedMedia && (
                            <button
                              type="button"
                              onClick={() => onOpenSavedMedia(entry)}
                              className="px-2.5 py-1 text-[11px] font-semibold text-[#3730A3] bg-white border border-stone-200 rounded-md hover:bg-[#EEF2FF] cursor-pointer shrink-0"
                            >
                              Resume
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-3 gap-2 text-center">
                  <button
                    type="button"
                    onClick={() => onOpenMentorTab?.('story')}
                    className="p-2 rounded-lg bg-[#FAFAF9] border border-stone-200 hover:border-[#3730A3]/40 transition-colors cursor-pointer"
                  >
                    <div className="font-mono text-base font-semibold tabular-nums text-[#18181B]">
                      {savedStoryCaseCount}
                    </div>
                    <div className="text-[10px] text-zinc-500 truncate">Story Cases</div>
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenMentorTab?.('suggestions')}
                    className="p-2 rounded-lg bg-[#FAFAF9] border border-stone-200 hover:border-[#3730A3]/40 transition-colors cursor-pointer"
                  >
                    <div className="font-mono text-base font-semibold tabular-nums text-[#18181B]">
                      {savedSuggestionCount}
                    </div>
                    <div className="text-[10px] text-zinc-500 truncate">Suggestions</div>
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenMentorTab?.('devhandoff')}
                    className="p-2 rounded-lg bg-[#FAFAF9] border border-stone-200 hover:border-[#3730A3]/40 transition-colors cursor-pointer"
                  >
                    <div className="font-mono text-base font-semibold tabular-nums text-[#18181B]">
                      {savedDevCaseCount}
                    </div>
                    <div className="text-[10px] text-zinc-500 truncate">Dev Cases</div>
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
