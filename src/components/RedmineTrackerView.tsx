import { useMemo, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Clock,
  ExternalLink,
  Link2,
  Loader2,
  Mail,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type { RedmineIssue, RedminePriority, RedmineStatus } from '../types/qa';

interface RedmineTrackerViewProps {
  issues: RedmineIssue[];
  isLoading: boolean;
  alertEmail: string;
  onAddIssue: (payload: {
    url: string;
    title: string;
    status: RedmineStatus;
    percentage: number;
    priority: RedminePriority;
    dueDate: string;
    notes: string;
  }) => Promise<void>;
  onUpdateIssue: (
    id: string,
    patch: Partial<{
      url: string;
      title: string;
      status: RedmineStatus;
      percentage: number;
      priority: RedminePriority;
      dueDate: string;
      notes: string;
    }>
  ) => Promise<void>;
  onDeleteIssue: (id: string) => Promise<void>;
  onOpenPendingAlert: () => void;
  onOpenDashboard: () => void;
}

const PERCENT_STEPS = [0, 25, 50, 75, 100];

function previewIssueId(url: string): string | null {
  const match = url.trim().match(/\/issues\/(\d+)/i);
  return match?.[1] ? `#${match[1]}` : null;
}

export function RedmineTrackerView({
  issues,
  isLoading,
  alertEmail,
  onAddIssue,
  onUpdateIssue,
  onDeleteIssue,
  onOpenPendingAlert,
  onOpenDashboard,
}: RedmineTrackerViewProps) {
  // New issue form state
  const [url, setUrl] = useState('');
  const [title, setTitle] = useState('');
  const [status, setStatus] = useState<RedmineStatus>('pending');
  const [percentage, setPercentage] = useState<number>(0);
  const [priority, setPriority] = useState<RedminePriority>('Medium');
  const [dueDate, setDueDate] = useState('');
  const [notes, setNotes] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Filter & search state
  const [filterStatus, setFilterStatus] = useState<'all' | RedmineStatus>('all');
  const [searchQuery, setSearchQuery] = useState('');

  // Inline edit state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState<{
    url: string;
    title: string;
    status: RedmineStatus;
    percentage: number;
    priority: RedminePriority;
    dueDate: string;
    notes: string;
  } | null>(null);
  const [busyIssueId, setBusyIssueId] = useState<string | null>(null);

  // Local slider preview state per issue so dragging stays smooth without spamming writes
  const [sliderDrafts, setSliderDrafts] = useState<Record<string, number>>({});

  const safeIssues = useMemo(
    () =>
      Array.isArray(issues)
        ? issues.filter((i): i is RedmineIssue => Boolean(i && typeof i === 'object'))
        : [],
    [issues]
  );

  const counts = useMemo(() => {
    const complete = safeIssues.filter((i) => i?.status === 'complete').length;
    const pending = safeIssues.length - complete;
    const avgPct =
      safeIssues.length > 0
        ? Math.round(safeIssues.reduce((sum, item) => sum + (item?.percentage ?? 0), 0) / safeIssues.length)
        : 0;
    return { total: safeIssues.length, complete, pending, avgPct };
  }, [safeIssues]);

  const filteredIssues = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return safeIssues.filter((item) => {
      if (filterStatus !== 'all' && item?.status !== filterStatus) return false;
      if (!q) return true;
      return (
        (item.issueKey || '').toLowerCase().includes(q) ||
        (item.title || '').toLowerCase().includes(q) ||
        (item.url || '').toLowerCase().includes(q) ||
        (item.notes || '').toLowerCase().includes(q)
      );
    });
  }, [safeIssues, filterStatus, searchQuery]);

  const detectedKey = previewIssueId(url);

  const handleStatusChange = (nextStatus: RedmineStatus) => {
    setStatus(nextStatus);
    if (nextStatus === 'complete') {
      setPercentage(100);
    } else if (percentage === 100) {
      setPercentage(50);
    }
  };

  const handlePercentageChange = (nextPct: number) => {
    const clamped = Math.max(0, Math.min(100, Math.round(nextPct || 0)));
    setPercentage(clamped);
    setStatus(clamped >= 100 ? 'complete' : 'pending');
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const trimmedUrl = url.trim();
    if (!trimmedUrl) {
      setFormError('Enter your assigned Redmine issue URL first.');
      return;
    }
    try {
      const parsed = new URL(trimmedUrl);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        setFormError('Redmine URL must start with http:// or https://.');
        return;
      }
    } catch {
      setFormError('Please enter a valid Redmine URL (e.g. https://redmine.linways.com/issues/12345).');
      return;
    }

    const normalizeUrl = (u: string) => u.trim().toLowerCase().replace(/\/+$/, '');
    const normalizedInput = normalizeUrl(trimmedUrl);
    if (safeIssues.some((item) => normalizeUrl(item.url || '') === normalizedInput)) {
      setFormError('This Redmine URL is already tracked in your list. Edit the existing issue instead of adding a duplicate.');
      return;
    }

    setIsSubmitting(true);
    try {
      await onAddIssue({
        url: trimmedUrl,
        title: title.trim() || (detectedKey ? `Redmine Issue ${detectedKey}` : 'Assigned Redmine Test Case'),
        status,
        percentage: status === 'complete' ? 100 : percentage,
        priority,
        dueDate,
        notes: notes.trim(),
      });
      setUrl('');
      setTitle('');
      setStatus('pending');
      setPercentage(0);
      setPriority('Medium');
      setDueDate('');
      setNotes('');
    } catch (err: any) {
      setFormError(err?.message || 'Could not save Redmine issue.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const startEditing = (item: RedmineIssue) => {
    setEditingId(item.id);
    setEditDraft({
      url: item.url,
      title: item.title,
      status: item.status,
      percentage: item.percentage,
      priority: item.priority,
      dueDate: item.dueDate,
      notes: item.notes,
    });
  };

  const commitEdit = async (id: string) => {
    if (!editDraft) return;
    setBusyIssueId(id);
    try {
      await onUpdateIssue(id, {
        ...editDraft,
        percentage: editDraft.status === 'complete' ? 100 : editDraft.percentage,
      });
      setEditingId(null);
      setEditDraft(null);
    } finally {
      setBusyIssueId(null);
    }
  };

  const commitQuickPatch = async (
    id: string,
    patch: Partial<{ status: RedmineStatus; percentage: number }>
  ) => {
    setBusyIssueId(id);
    try {
      await onUpdateIssue(id, patch);
    } finally {
      setBusyIssueId(null);
      setSliderDrafts((prev) => {
        const next = { ...prev };
        delete next[id];
        return next;
      });
    }
  };

  return (
    <div className="flex-1 overflow-y-auto bg-[#FAFAF9] p-4 sm:p-6 lg:p-8">
      <div className="max-w-6xl mx-auto space-y-5 sm:space-y-6">
        {/* Header Row */}
        <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-end justify-between gap-3 sm:gap-4">
          <div className="space-y-1">
            <p className="text-xs font-medium text-[#3730A3]">
              Company Assigned Testing Queue
            </p>
            <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#18181B]">
              Redmine Testing Tracker
            </h1>
            <p className="text-xs sm:text-sm text-zinc-600">
              Update assigned Redmine URLs, mark issues Complete or Pending, and set completion percentages to update your dashboard live.
            </p>
          </div>

          <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2 sm:gap-2.5">
            {counts.pending > 0 && (
              <button
                type="button"
                onClick={onOpenPendingAlert}
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 sm:py-2 min-h-[42px] sm:min-h-0 text-xs font-semibold text-white bg-[#F97316] rounded-lg hover:bg-[#EA580C] transition-colors cursor-pointer whitespace-nowrap"
              >
                <Mail className="w-3.5 h-3.5" />
                <span>Email Pending Alert ({counts.pending})</span>
              </button>
            )}
            <button
              type="button"
              onClick={onOpenDashboard}
              className="px-3.5 py-2.5 sm:py-2 min-h-[42px] sm:min-h-0 text-xs font-semibold text-[#3730A3] bg-white border border-stone-200 rounded-lg hover:bg-[#EEF2FF] transition-colors cursor-pointer whitespace-nowrap"
            >
              View Live Dashboard ({counts.avgPct}%)
            </button>
          </div>
        </div>

        {/* Live Summary Strip */}
        <div className="bg-white border border-stone-200 rounded-xl px-4 sm:px-5 py-3 sm:py-3.5 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 text-xs">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 sm:gap-4 font-mono tabular-nums">
            <span className="text-[#18181B] font-semibold">Total {counts.total}</span>
            <span className="text-stone-300">·</span>
            <span className="text-[#10B981] font-semibold">Complete {counts.complete}</span>
            <span className="text-stone-300">·</span>
            <span className="text-[#F59E0B] font-semibold">Pending {counts.pending}</span>
            <span className="text-stone-300">·</span>
            <span className="text-[#3730A3] font-semibold">Avg {counts.avgPct}%</span>
          </div>
          <div className="text-zinc-500 truncate max-w-full">
            Alert:{' '}
            <span className="font-mono text-[#18181B] font-medium">{alertEmail}</span>
          </div>
        </div>

        {/* Two-Column Split: Add Form (Left) + Assigned Issues List (Right) */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 sm:gap-6 items-start">
          {/* Add Assigned Redmine Issue Form */}
          <form
            onSubmit={(e) => void handleSubmit(e)}
            className="lg:col-span-4 bg-white border border-stone-200 rounded-xl p-4 sm:p-5 space-y-4"
          >
            <div className="space-y-0.5">
              <h2 className="font-display text-sm font-semibold text-[#18181B]">
                Add Assigned Redmine Issue
              </h2>
              <p className="text-xs text-zinc-500">
                Paste your Redmine ticket URL and initial testing progress.
              </p>
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between">
                <label htmlFor="rm-url" className="text-xs font-medium text-[#18181B]">
                  Redmine Issue URL
                </label>
                {detectedKey && (
                  <span className="font-mono text-[11px] font-semibold text-[#3730A3]">
                    Detected {detectedKey}
                  </span>
                )}
              </div>
              <div className="relative">
                <Link2 className="w-3.5 h-3.5 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="rm-url"
                  type="url"
                  required
                  value={url}
                  onChange={(e) => setUrl(e.target.value)}
                  placeholder="https://redmine.linways.com/issues/12345"
                  className="w-full pl-8 pr-3 py-2 text-xs font-mono bg-[#FAFAF9] border border-stone-200 rounded-lg text-[#18181B] placeholder:text-zinc-400 focus:outline-none focus:bg-white focus:border-[#3730A3]"
                />
              </div>
            </div>

            <div className="space-y-1">
              <label htmlFor="rm-title" className="block text-xs font-medium text-[#18181B]">
                Testing Case / Feature Title
              </label>
              <input
                id="rm-title"
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Fee receipt PDF download validation"
                className="w-full px-3 py-2 text-xs bg-[#FAFAF9] border border-stone-200 rounded-lg text-[#18181B] placeholder:text-zinc-400 focus:outline-none focus:bg-white focus:border-[#3730A3]"
              />
            </div>

            {/* Status Segmented Selector */}
            <div className="space-y-1.5">
              <span className="block text-xs font-medium text-[#18181B]">Testing Status</span>
              <div className="grid grid-cols-2 gap-1.5 p-1 bg-stone-100 rounded-lg">
                <button
                  type="button"
                  onClick={() => handleStatusChange('pending')}
                  className={`py-2.5 sm:py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                    status === 'pending'
                      ? 'bg-white text-[#F59E0B] shadow-xs'
                      : 'text-zinc-600 hover:text-[#18181B]'
                  }`}
                >
                  Pending
                </button>
                <button
                  type="button"
                  onClick={() => handleStatusChange('complete')}
                  className={`py-2.5 sm:py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                    status === 'complete'
                      ? 'bg-white text-[#10B981] shadow-xs'
                      : 'text-zinc-600 hover:text-[#18181B]'
                  }`}
                >
                  Complete
                </button>
              </div>
            </div>

            {/* Completion Percentage Slider + Quick Presets */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label htmlFor="rm-pct" className="text-xs font-medium text-[#18181B]">
                  Completion Percentage
                </label>
                <div className="flex items-center gap-1">
                  <input
                    id="rm-pct-num"
                    type="number"
                    min={0}
                    max={100}
                    value={percentage}
                    onChange={(e) => handlePercentageChange(Number(e.target.value))}
                    className="w-16 px-2 py-1 text-xs font-mono tabular-nums text-right bg-[#FAFAF9] border border-stone-200 rounded text-[#18181B] focus:outline-none focus:border-[#3730A3]"
                  />
                  <span className="text-xs font-mono text-zinc-500">%</span>
                </div>
              </div>
              <input
                id="rm-pct"
                type="range"
                min={0}
                max={100}
                step={5}
                value={percentage}
                onChange={(e) => handlePercentageChange(Number(e.target.value))}
                className="w-full h-2 accent-[#3730A3] cursor-pointer"
              />
              <div className="grid grid-cols-5 gap-1">
                {PERCENT_STEPS.map((val) => (
                  <button
                    key={val}
                    type="button"
                    onClick={() => handlePercentageChange(val)}
                    className={`py-2 sm:py-1 text-[11px] font-mono tabular-nums rounded border transition-colors cursor-pointer ${
                      percentage === val
                        ? 'bg-[#3730A3] text-white border-[#3730A3]'
                        : 'bg-[#FAFAF9] text-zinc-600 border-stone-200 hover:border-[#3730A3]/40'
                    }`}
                  >
                    {val}%
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div className="space-y-1 min-w-0">
                <label htmlFor="rm-priority" className="block text-xs font-medium text-[#18181B]">
                  Priority
                </label>
                <select
                  id="rm-priority"
                  value={priority}
                  onChange={(e) => setPriority(e.target.value as RedminePriority)}
                  className="w-full px-2.5 py-2 text-xs bg-[#FAFAF9] border border-stone-200 rounded-lg text-[#18181B] focus:outline-none focus:bg-white focus:border-[#3730A3]"
                >
                  <option value="High">High</option>
                  <option value="Medium">Medium</option>
                  <option value="Low">Low</option>
                </select>
              </div>
              <div className="space-y-1 min-w-0">
                <label htmlFor="rm-due" className="block text-xs font-medium text-[#18181B]">
                  Target Date
                </label>
                <input
                  id="rm-due"
                  type="date"
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                  className="w-full px-2.5 py-2 sm:py-1.5 text-xs font-mono bg-[#FAFAF9] border border-stone-200 rounded-lg text-[#18181B] focus:outline-none focus:bg-white focus:border-[#3730A3]"
                />
              </div>
            </div>

            <div className="space-y-1">
              <label htmlFor="rm-notes" className="block text-xs font-medium text-[#18181B]">
                Testing Notes <span className="text-zinc-400 font-normal">(optional)</span>
              </label>
              <textarea
                id="rm-notes"
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="e.g. Waiting for staging build fix on negative case..."
                className="w-full px-3 py-2 text-xs bg-[#FAFAF9] border border-stone-200 rounded-lg text-[#18181B] placeholder:text-zinc-400 focus:outline-none focus:bg-white focus:border-[#3730A3] leading-relaxed"
              />
            </div>

            {formError && (
              <div className="flex items-start gap-2 p-2.5 rounded-lg bg-[#EF4444]/10 border border-[#EF4444]/30 text-xs text-[#EF4444]">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{formError}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-[#3730A3] rounded-lg hover:bg-[#312E81] transition-colors cursor-pointer disabled:opacity-50"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Saving Issue...</span>
                </>
              ) : (
                <>
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Redmine Issue</span>
                </>
              )}
            </button>
          </form>

          {/* Assigned Redmine Issues List */}
          <div className="lg:col-span-8 bg-white border border-stone-200 rounded-xl overflow-hidden">
            {/* Search & Filter Toolbar */}
            <div className="p-3.5 sm:p-4 border-b border-stone-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-3">
              <div className="relative flex-1 min-w-0">
                <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search by #ID, title, URL, or notes..."
                  className="w-full pl-8 pr-3 py-2 sm:py-1.5 text-xs bg-[#FAFAF9] border border-stone-200 rounded-lg text-[#18181B] placeholder:text-zinc-400 focus:outline-none focus:bg-white focus:border-[#3730A3]"
                />
              </div>

              <div className="grid grid-cols-3 sm:flex items-center gap-1 p-1 bg-stone-100 rounded-lg w-full sm:w-auto shrink-0">
                {(
                  [
                    ['all', `All (${counts.total})`],
                    ['pending', `Pending (${counts.pending})`],
                    ['complete', `Done (${counts.complete})`],
                  ] as Array<['all' | RedmineStatus, string]>
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setFilterStatus(id)}
                    className={`px-2 sm:px-2.5 py-1.5 sm:py-1 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap text-center ${
                      filterStatus === id
                        ? 'bg-white text-[#3730A3] shadow-xs font-semibold'
                        : 'text-zinc-600 hover:text-[#18181B]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {isLoading && issues.length === 0 ? (
              <div className="p-5 space-y-3">
                {[0, 1, 2].map((i) => (
                  <div key={i} className="h-24 rounded-lg bg-stone-100 animate-pulse" />
                ))}
              </div>
            ) : filteredIssues.length === 0 ? (
              <div className="p-10 text-center space-y-2">
                <p className="text-sm font-medium text-[#18181B]">
                  {issues.length === 0
                    ? 'No Redmine issues tracked yet'
                    : 'No issues match your current filter'}
                </p>
                <p className="text-xs text-zinc-500">
                  {issues.length === 0
                    ? 'Add a Redmine issue URL using the form on the left to start tracking progress.'
                    : 'Clear the search bar or switch filter tabs to view all assigned issues.'}
                </p>
              </div>
            ) : (
              <div className="divide-y divide-stone-200">
                {filteredIssues.map((item) => {
                  const isEditing = editingId === item.id && editDraft !== null;
                  const isComplete = item?.status === 'complete';
                  const displayedPct = sliderDrafts[item.id] ?? item.percentage;
                  const isBusy = busyIssueId === item.id;

                  if (isEditing && editDraft) {
                    return (
                      <div key={item.id} className="p-4 bg-[#FAFAF9] space-y-3">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono text-xs font-semibold text-[#3730A3]">
                            Editing {item.issueKey}
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingId(null);
                              setEditDraft(null);
                            }}
                            className="p-1 text-zinc-400 hover:text-[#18181B] cursor-pointer"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          <input
                            type="url"
                            value={editDraft.url}
                            onChange={(e) => setEditDraft({ ...editDraft, url: e.target.value })}
                            placeholder="Redmine URL"
                            className="w-full px-2.5 py-1.5 text-xs font-mono bg-white border border-stone-200 rounded-md text-[#18181B]"
                          />
                          <input
                            type="text"
                            value={editDraft.title}
                            onChange={(e) => setEditDraft({ ...editDraft, title: e.target.value })}
                            placeholder="Issue title"
                            className="w-full px-2.5 py-1.5 text-xs bg-white border border-stone-200 rounded-md text-[#18181B]"
                          />
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                          <select
                            value={editDraft.status}
                            onChange={(e) => {
                              const nextSt = e.target.value as RedmineStatus;
                              setEditDraft({
                                ...editDraft,
                                status: nextSt,
                                percentage:
                                  nextSt === 'complete'
                                    ? 100
                                    : editDraft.percentage === 100
                                    ? 50
                                    : editDraft.percentage,
                              });
                            }}
                            className="px-2.5 py-1.5 text-xs bg-white border border-stone-200 rounded-md text-[#18181B]"
                          >
                            <option value="pending">Pending</option>
                            <option value="complete">Complete</option>
                          </select>
                          <select
                            value={editDraft.priority}
                            onChange={(e) =>
                              setEditDraft({
                                ...editDraft,
                                priority: e.target.value as RedminePriority,
                              })
                            }
                            className="px-2.5 py-1.5 text-xs bg-white border border-stone-200 rounded-md text-[#18181B]"
                          >
                            <option value="High">High Priority</option>
                            <option value="Medium">Medium Priority</option>
                            <option value="Low">Low Priority</option>
                          </select>
                          <input
                            type="date"
                            value={editDraft.dueDate}
                            onChange={(e) =>
                              setEditDraft({ ...editDraft, dueDate: e.target.value })
                            }
                            className="px-2.5 py-1.5 text-xs font-mono bg-white border border-stone-200 rounded-md text-[#18181B]"
                          />
                        </div>

                        <textarea
                          rows={2}
                          value={editDraft.notes}
                          onChange={(e) => setEditDraft({ ...editDraft, notes: e.target.value })}
                          placeholder="Testing notes"
                          className="w-full px-2.5 py-1.5 text-xs bg-white border border-stone-200 rounded-md text-[#18181B]"
                        />

                        <div className="flex items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingId(null);
                              setEditDraft(null);
                            }}
                            className="px-3 py-1.5 text-xs font-medium text-zinc-700 bg-white border border-stone-200 rounded-md cursor-pointer"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void commitEdit(item.id)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#3730A3] rounded-md hover:bg-[#312E81] cursor-pointer disabled:opacity-50"
                          >
                            <Check className="w-3.5 h-3.5" />
                            <span>Save Changes</span>
                          </button>
                        </div>
                      </div>
                    );
                  }

                  return (
                    <div key={item.id} className="p-4 space-y-3 hover:bg-[#FAFAF9]/60 transition-colors">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex items-center gap-2 text-xs text-zinc-500 flex-wrap">
                            <span className="font-mono font-semibold text-[#3730A3]">
                              {item.issueKey}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span
                              className={`inline-flex items-center gap-1 font-semibold ${
                                isComplete ? 'text-[#10B981]' : 'text-[#F59E0B]'
                              }`}
                            >
                              {isComplete ? (
                                <CheckCircle2 className="w-3.5 h-3.5" />
                              ) : (
                                <Clock className="w-3.5 h-3.5" />
                              )}
                              <span>{isComplete ? 'Complete' : 'Pending'}</span>
                            </span>
                            <span aria-hidden="true">·</span>
                            <span
                              className={
                                item.priority === 'High'
                                  ? 'text-[#EF4444] font-medium'
                                  : 'text-zinc-600'
                              }
                            >
                              {item.priority} Priority
                            </span>
                            {item.dueDate && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="font-mono tabular-nums">Due {item.dueDate}</span>
                              </>
                            )}
                          </div>

                          <h3 className="text-sm font-semibold text-[#18181B]">
                            {item.title}
                          </h3>

                          <a
                            href={item.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 text-xs font-mono text-[#3730A3] hover:underline break-all"
                          >
                            <span>{item.url}</span>
                            <ExternalLink className="w-3 h-3 shrink-0" />
                          </a>

                          {item.notes && (
                            <p className="text-xs text-zinc-600 leading-relaxed pt-0.5">
                              {item.notes}
                            </p>
                          )}
                        </div>

                        {/* Status & Edit/Delete Controls */}
                        <div className="flex items-center justify-between sm:justify-end gap-1.5 w-full sm:w-auto shrink-0 pt-1 sm:pt-0">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() =>
                              void commitQuickPatch(item.id, {
                                status: isComplete ? 'pending' : 'complete',
                                percentage: isComplete ? 50 : 100,
                              })
                            }
                            className={`flex-1 sm:flex-initial px-3 py-2 sm:py-1.5 min-h-[40px] sm:min-h-0 text-xs font-semibold rounded-lg border transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap ${
                              isComplete
                                ? 'text-zinc-700 bg-white border-stone-200 hover:bg-[#FAFAF9]'
                                : 'text-white bg-[#3730A3] border-[#3730A3] hover:bg-[#312E81]'
                            }`}
                          >
                            {isComplete ? 'Mark Pending' : 'Mark Complete'}
                          </button>

                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => startEditing(item)}
                              title="Edit URL or details"
                              aria-label={`Edit ${item.issueKey}`}
                              className="min-h-[40px] min-w-[40px] sm:min-h-0 sm:min-w-0 p-2 sm:p-1.5 inline-flex items-center justify-center text-zinc-500 hover:text-[#3730A3] rounded-md hover:bg-stone-100 cursor-pointer"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>

                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void onDeleteIssue(item.id)}
                              title="Delete issue"
                              aria-label={`Delete ${item.issueKey}`}
                              className="min-h-[40px] min-w-[40px] sm:min-h-0 sm:min-w-0 p-2 sm:p-1.5 inline-flex items-center justify-center text-zinc-400 hover:text-[#EF4444] rounded-md hover:bg-stone-100 cursor-pointer disabled:opacity-40"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      </div>

                      {/* Live Completion Percentage Slider Row */}
                      <div className="pt-2.5 border-t border-stone-100 flex flex-col sm:flex-row sm:items-center gap-2.5 sm:gap-3">
                        <div className="flex items-center gap-2.5 flex-1 min-w-0">
                          <span className="text-[11px] font-medium text-zinc-500 whitespace-nowrap">
                            Progress
                          </span>
                          <input
                            type="range"
                            min={0}
                            max={100}
                            step={5}
                            value={displayedPct}
                            aria-label={`Completion percentage for ${item.issueKey}`}
                            onChange={(e) =>
                              setSliderDrafts((prev) => ({
                                ...prev,
                                [item.id]: Number(e.target.value),
                              }))
                            }
                            onMouseUp={(e) =>
                              void commitQuickPatch(item.id, {
                                percentage: Number((e.target as HTMLInputElement).value),
                              })
                            }
                            onTouchEnd={(e) =>
                              void commitQuickPatch(item.id, {
                                percentage: Number((e.target as HTMLInputElement).value),
                              })
                            }
                            className="flex-1 min-w-0 h-2 accent-[#3730A3] cursor-pointer"
                          />
                          <span
                            className={`font-mono text-xs font-semibold tabular-nums w-10 text-right shrink-0 ${
                              displayedPct >= 100 ? 'text-[#10B981]' : 'text-[#F59E0B]'
                            }`}
                          >
                            {displayedPct}%
                          </span>
                        </div>
                        <div className="grid grid-cols-5 sm:flex items-center gap-1 w-full sm:w-auto">
                          {PERCENT_STEPS.map((pct) => (
                            <button
                              key={pct}
                              type="button"
                              disabled={isBusy}
                              onClick={() => void commitQuickPatch(item.id, { percentage: pct })}
                              className={`px-2 py-1.5 sm:py-0.5 text-[11px] font-mono tabular-nums rounded border transition-colors cursor-pointer disabled:opacity-40 text-center ${
                                item.percentage === pct
                                  ? 'bg-[#3730A3] text-white border-[#3730A3]'
                                  : 'bg-white text-zinc-600 border-stone-200 hover:border-[#3730A3]/50'
                              }`}
                            >
                              {pct}%
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
