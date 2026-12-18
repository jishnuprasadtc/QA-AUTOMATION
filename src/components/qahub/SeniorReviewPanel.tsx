import { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  Megaphone,
  MessageSquarePlus,
  Pencil,
  Pin,
  PinOff,
  Plus,
  Search,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import type {
  SeniorSuggestion,
  SeniorSuggestionCategory,
  SeniorSuggestionPriority,
  SeniorSuggestionStatus,
  SeniorUpdate,
  SeniorUpdateType,
} from '../../data/qaStandardsData';
import {
  loadAllUsersFromFirestore,
  loadQaHubFromFirestore,
  updateQaHubSeniorReviewInFirestore,
  type FirestoreUserTableRow,
} from '../../lib/firestoreStore';
import { exportRowsToCsv } from '../../lib/exportUtils';

const SUGGESTION_CATEGORIES: SeniorSuggestionCategory[] = [
  'Coverage Gap',
  'Boundary / BVA',
  'Steps Clarity',
  'Expected Result',
  'Negative Case',
  'Automation / Locator',
  'UI / Responsive',
  'Security',
];

const UPDATE_TYPES: SeniorUpdateType[] = [
  'New Guideline',
  'Test Case Update',
  'Release Note',
  'Blocker / Alert',
];

const STATUS_STYLES: Record<SeniorSuggestionStatus, string> = {
  Open: 'text-[#B45309]',
  'In Progress': 'text-[#3730A3]',
  Resolved: 'text-[#059669]',
};

const UPDATE_TYPE_STYLES: Record<SeniorUpdateType, string> = {
  'New Guideline': 'text-[#3730A3]',
  'Test Case Update': 'text-[#C2410C]',
  'Release Note': 'text-[#059669]',
  'Blocker / Alert': 'text-[#B91C1C]',
};

interface SeniorReviewPanelProps {
  firebaseUid: string | null;
  isAdmin: boolean;
  currentUserName: string;
  suggestions: SeniorSuggestion[];
  updates: SeniorUpdate[];
  onChangeSuggestions: (next: SeniorSuggestion[]) => void;
  onChangeUpdates: (next: SeniorUpdate[]) => void;
  onNotify: (msg: string) => void;
}

export function SeniorReviewPanel({
  firebaseUid,
  isAdmin,
  currentUserName,
  suggestions,
  updates,
  onChangeSuggestions,
  onChangeUpdates,
  onNotify,
}: SeniorReviewPanelProps) {
  // Admin team-member review switcher (lets verified Admin post suggestions/updates onto a member's QA Hub)
  const [members, setMembers] = useState<FirestoreUserTableRow[]>([]);
  const [targetUid, setTargetUid] = useState<string>(firebaseUid || '');
  const [remoteLoading, setRemoteLoading] = useState(false);
  const [remoteError, setRemoteError] = useState<string | null>(null);
  const [remoteNoHubYet, setRemoteNoHubYet] = useState(false);
  const [remoteSuggestions, setRemoteSuggestions] = useState<SeniorSuggestion[]>([]);
  const [remoteUpdates, setRemoteUpdates] = useState<SeniorUpdate[]>([]);

  const isReviewingOther = Boolean(isAdmin && firebaseUid && targetUid && targetUid !== firebaseUid);
  const activeSuggestions = isReviewingOther ? remoteSuggestions : suggestions;
  const activeUpdates = isReviewingOther ? remoteUpdates : updates;

  // Suggestion form state
  const [showSugForm, setShowSugForm] = useState(false);
  const [editingSugId, setEditingSugId] = useState<string | null>(null);
  const [sugForm, setSugForm] = useState<{
    testCaseRef: string;
    reviewerName: string;
    category: SeniorSuggestionCategory;
    priority: SeniorSuggestionPriority;
    suggestion: string;
    status: SeniorSuggestionStatus;
    resolutionNote: string;
  }>({
    testCaseRef: '',
    reviewerName: currentUserName || 'Senior QA Lead',
    category: 'Coverage Gap',
    priority: 'High',
    suggestion: '',
    status: 'Open',
    resolutionNote: '',
  });
  const [sugError, setSugError] = useState<string | null>(null);

  // Filters
  const [statusFilter, setStatusFilter] = useState<'All' | SeniorSuggestionStatus>('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [replyOpenId, setReplyOpenId] = useState<string | null>(null);
  const [replyDraft, setReplyDraft] = useState('');

  // Updates form state
  const [showUpdForm, setShowUpdForm] = useState(false);
  const [editingUpdId, setEditingUpdId] = useState<string | null>(null);
  const [updForm, setUpdForm] = useState<{
    title: string;
    type: SeniorUpdateType;
    body: string;
    author: string;
    pinned: boolean;
  }>({
    title: '',
    type: 'New Guideline',
    body: '',
    author: currentUserName || 'Senior QA Lead',
    pinned: false,
  });
  const [updError, setUpdError] = useState<string | null>(null);

  const [confirmDeleteKey, setConfirmDeleteKey] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  useEffect(() => {
    if (!targetUid && firebaseUid) setTargetUid(firebaseUid);
  }, [firebaseUid, targetUid]);

  useEffect(() => {
    if (!isAdmin || !firebaseUid) return;
    let cancelled = false;
    loadAllUsersFromFirestore()
      .then((list) => {
        if (!cancelled) setMembers(list);
      })
      .catch(() => {
        // Silent — owner hub still works seamlessly
      });
    return () => {
      cancelled = true;
    };
  }, [isAdmin, firebaseUid]);

  useEffect(() => {
    if (!isReviewingOther) {
      setRemoteError(null);
      setRemoteNoHubYet(false);
      return;
    }
    let cancelled = false;
    setRemoteLoading(true);
    setRemoteError(null);
    setRemoteNoHubYet(false);
    loadQaHubFromFirestore(targetUid)
      .then((data) => {
        if (cancelled) return;
        if (!data) {
          setRemoteNoHubYet(true);
          setRemoteSuggestions([]);
          setRemoteUpdates([]);
        } else {
          setRemoteSuggestions(data.seniorSuggestions);
          setRemoteUpdates(data.seniorUpdates);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setRemoteError(
            err instanceof Error ? err.message : 'Unable to load member QA Hub.'
          );
        }
      })
      .finally(() => {
        if (!cancelled) setRemoteLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [isReviewingOther, targetUid]);

  const commitReviewData = async (
    nextSuggestions: SeniorSuggestion[],
    nextUpdates: SeniorUpdate[],
    notice: string
  ) => {
    if (isReviewingOther) {
      if (remoteNoHubYet) {
        setRemoteError(
          'This member has not opened their QA Hub yet to initialize their cloud document.'
        );
        return;
      }
      try {
        await updateQaHubSeniorReviewInFirestore(targetUid, nextSuggestions, nextUpdates);
        setRemoteSuggestions(nextSuggestions);
        setRemoteUpdates(nextUpdates);
        onNotify(notice);
      } catch {
        setRemoteError('Could not save Senior QA review update to this member’s cloud hub.');
      }
      return;
    }
    onChangeSuggestions(nextSuggestions);
    onChangeUpdates(nextUpdates);
    onNotify(notice);
  };

  const resetSugForm = () => {
    setEditingSugId(null);
    setSugError(null);
    setSugForm({
      testCaseRef: '',
      reviewerName: currentUserName || 'Senior QA Lead',
      category: 'Coverage Gap',
      priority: 'High',
      suggestion: '',
      status: 'Open',
      resolutionNote: '',
    });
    setShowSugForm(false);
  };

  const handleSaveSuggestion = async () => {
    const ref = sugForm.testCaseRef.trim();
    const text = sugForm.suggestion.trim();
    if (!ref) {
      setSugError('Please enter a Test Case ID or module reference (e.g., REG-TC-002).');
      return;
    }
    if (!text) {
      setSugError('Please write the Senior QA suggestion.');
      return;
    }
    setSugError(null);
    const now = new Date().toISOString();

    if (editingSugId) {
      const next = activeSuggestions.map((s) =>
        s.id === editingSugId
          ? {
              ...s,
              testCaseRef: ref,
              reviewerName: sugForm.reviewerName.trim() || 'Senior QA Lead',
              category: sugForm.category,
              priority: sugForm.priority,
              suggestion: text,
              status: sugForm.status,
              resolutionNote: sugForm.resolutionNote.trim(),
              updatedAt: now,
            }
          : s
      );
      await commitReviewData(next, activeUpdates, `Updated suggestion for ${ref}.`);
    } else {
      const created: SeniorSuggestion = {
        id: `sug-${Date.now()}`,
        testCaseRef: ref,
        reviewerName: sugForm.reviewerName.trim() || 'Senior QA Lead',
        category: sugForm.category,
        priority: sugForm.priority,
        suggestion: text,
        status: sugForm.status,
        resolutionNote: sugForm.resolutionNote.trim(),
        createdAt: now,
        updatedAt: now,
      };
      await commitReviewData([created, ...activeSuggestions], activeUpdates, `Added suggestion for ${ref}.`);
    }
    resetSugForm();
  };

  const startEditSuggestion = (item: SeniorSuggestion) => {
    setEditingSugId(item.id);
    setSugError(null);
    setSugForm({
      testCaseRef: item.testCaseRef,
      reviewerName: item.reviewerName,
      category: item.category,
      priority: item.priority,
      suggestion: item.suggestion,
      status: item.status,
      resolutionNote: item.resolutionNote,
    });
    setShowSugForm(true);
  };

  const handleStatusChange = async (id: string, status: SeniorSuggestionStatus, note?: string) => {
    const now = new Date().toISOString();
    const next = activeSuggestions.map((s) =>
      s.id === id
        ? {
            ...s,
            status,
            resolutionNote: note !== undefined ? note : s.resolutionNote,
            updatedAt: now,
          }
        : s
    );
    await commitReviewData(next, activeUpdates, `Marked suggestion as ${status}.`);
    setReplyOpenId(null);
    setReplyDraft('');
  };

  const handleDeleteSuggestion = async (id: string) => {
    const next = activeSuggestions.filter((s) => s.id !== id);
    await commitReviewData(next, activeUpdates, 'Removed suggestion.');
    setConfirmDeleteKey(null);
  };

  const resetUpdForm = () => {
    setEditingUpdId(null);
    setUpdError(null);
    setUpdForm({
      title: '',
      type: 'New Guideline',
      body: '',
      author: currentUserName || 'Senior QA Lead',
      pinned: false,
    });
    setShowUpdForm(false);
  };

  const handleSaveUpdate = async () => {
    const title = updForm.title.trim();
    const body = updForm.body.trim();
    if (!title) {
      setUpdError('Please enter a title for the update.');
      return;
    }
    if (!body) {
      setUpdError('Please enter the update details.');
      return;
    }
    setUpdError(null);
    const now = new Date().toISOString();

    if (editingUpdId) {
      const next = activeUpdates.map((u) =>
        u.id === editingUpdId
          ? {
              ...u,
              title,
              type: updForm.type,
              body,
              author: updForm.author.trim() || 'Senior QA Lead',
              pinned: updForm.pinned,
              updatedAt: now,
            }
          : u
      );
      await commitReviewData(activeSuggestions, next, 'Updated QA announcement.');
    } else {
      const created: SeniorUpdate = {
        id: `upd-${Date.now()}`,
        title,
        type: updForm.type,
        body,
        author: updForm.author.trim() || 'Senior QA Lead',
        pinned: updForm.pinned,
        createdAt: now,
        updatedAt: now,
      };
      await commitReviewData(activeSuggestions, [created, ...activeUpdates], 'Posted new Senior QA update.');
    }
    resetUpdForm();
  };

  const startEditUpdate = (u: SeniorUpdate) => {
    setEditingUpdId(u.id);
    setUpdError(null);
    setUpdForm({
      title: u.title,
      type: u.type,
      body: u.body,
      author: u.author,
      pinned: u.pinned,
    });
    setShowUpdForm(true);
  };

  const handleTogglePin = async (id: string) => {
    const now = new Date().toISOString();
    const next = activeUpdates.map((u) =>
      u.id === id ? { ...u, pinned: !u.pinned, updatedAt: now } : u
    );
    await commitReviewData(activeSuggestions, next, 'Updated pinned status.');
  };

  const handleDeleteUpdate = async (id: string) => {
    const next = activeUpdates.filter((u) => u.id !== id);
    await commitReviewData(activeSuggestions, next, 'Deleted QA update.');
    setConfirmDeleteKey(null);
  };

  const filteredSuggestions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return activeSuggestions.filter((s) => {
      if (statusFilter !== 'All' && s.status !== statusFilter) return false;
      if (!q) return true;
      return (
        s.testCaseRef.toLowerCase().includes(q) ||
        s.suggestion.toLowerCase().includes(q) ||
        s.category.toLowerCase().includes(q) ||
        s.reviewerName.toLowerCase().includes(q)
      );
    });
  }, [activeSuggestions, statusFilter, searchQuery]);

  const sortedUpdates = useMemo(
    () =>
      [...activeUpdates].sort((a, b) => {
        if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
        return Date.parse(b.updatedAt) - Date.parse(a.updatedAt);
      }),
    [activeUpdates]
  );

  const openCount = activeSuggestions.filter((s) => s.status === 'Open').length;
  const inProgressCount = activeSuggestions.filter((s) => s.status === 'In Progress').length;
  const resolvedCount = activeSuggestions.filter((s) => s.status === 'Resolved').length;

  const copyMarkdown = () => {
    const lines = [
      '## Senior QA Review Suggestions',
      ...activeSuggestions.map(
        (s) =>
          `- [${s.status}] **${s.testCaseRef}** (${s.category} · ${s.priority}) — ${s.suggestion}${
            s.resolutionNote ? `\n  - *Response:* ${s.resolutionNote}` : ''
          }`
      ),
      '',
      '## Senior QA Updates',
      ...sortedUpdates.map((u) => `- **${u.title}** (${u.type}): ${u.body}`),
    ];
    navigator.clipboard.writeText(lines.join('\n')).catch(() => {});
    setCopiedKey('md');
    setTimeout(() => setCopiedKey(null), 1600);
  };

  return (
    <div className="space-y-6">
      {/* Admin Member Switcher */}
      {isAdmin && firebaseUid && members.length > 0 && (
        <div className="bg-[#EEF2FF] border border-[#3730A3]/20 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2 text-[#3730A3] font-semibold">
            <Users className="w-4 h-4 shrink-0" />
            <span>Senior QA Reviewer Mode — View or post suggestions on a team member&apos;s hub:</span>
          </div>
          <select
            aria-label="Select QA hub member to review"
            value={targetUid}
            onChange={(e) => setTargetUid(e.target.value)}
            className="px-3 py-1.5 bg-white border border-[#3730A3]/25 rounded-md font-medium text-[#18181B]"
          >
            <option value={firebaseUid}>My QA Hub ({currentUserName})</option>
            {members
              .filter((m) => m.uid !== firebaseUid)
              .map((m) => (
                <option key={m.uid} value={m.uid}>
                  {m.displayName} ({m.email})
                </option>
              ))}
          </select>
        </div>
      )}

      {remoteError && (
        <div role="alert" className="p-3 rounded-lg bg-[#FEE2E2] border border-[#EF4444]/30 text-xs text-[#991B1B]">
          {remoteError}
        </div>
      )}

      {remoteLoading && (
        <div className="p-4 rounded-xl bg-white border border-stone-200 text-xs text-zinc-500">
          Loading member&apos;s Senior QA review log...
        </div>
      )}

      {remoteNoHubYet && (
        <div className="p-4 rounded-xl bg-[#FFFBEB] border border-[#F59E0B]/30 text-xs text-[#92400E]">
          This member hasn&apos;t saved anything in their QA Hub yet. Once they open the QA Hub tab while signed in, you&apos;ll be able to leave suggestions and post updates directly on their board.
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left: Test Case Suggestions */}
        <section className="lg:col-span-7 bg-white border border-stone-200 rounded-xl overflow-hidden">
          <div className="px-4 sm:px-5 py-4 border-b border-stone-200 flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="font-display text-sm sm:text-base font-semibold text-[#18181B]">
                Senior QA Suggestions on Test Cases
              </h2>
              <p className="text-xs text-zinc-500 mt-0.5">
                Log review feedback linked to specific test case IDs, track status, and reply with fixes.
              </p>
              <div className="flex flex-wrap gap-3 mt-2 text-[11px] font-mono tabular-nums">
                <span className="text-[#92400E]">Open: {openCount}</span>
                <span className="text-[#3730A3]">In Progress: {inProgressCount}</span>
                <span className="text-[#065F46]">Resolved: {resolvedCount}</span>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={copyMarkdown}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-[#3730A3] bg-[#EEF2FF] rounded-md cursor-pointer"
              >
                {copiedKey === 'md' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedKey === 'md' ? 'Copied' : 'Markdown'}</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  exportRowsToCsv(
                    ['Test Case ID', 'Reviewer', 'Category', 'Priority', 'Status', 'Suggestion', 'Response', 'Updated'],
                    activeSuggestions.map((s) => [
                      s.testCaseRef,
                      s.reviewerName,
                      s.category,
                      s.priority,
                      s.status,
                      s.suggestion,
                      s.resolutionNote,
                      s.updatedAt,
                    ]),
                    'senior-qa-suggestions'
                  )
                }
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-zinc-700 border border-stone-200 rounded-md hover:bg-stone-50 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>CSV</span>
              </button>
              <button
                type="button"
                disabled={remoteNoHubYet}
                onClick={() => {
                  if (showSugForm && !editingSugId) {
                    resetSugForm();
                  } else {
                    setEditingSugId(null);
                    setSugError(null);
                    setSugForm({
                      testCaseRef: '',
                      reviewerName: currentUserName || 'Senior QA Lead',
                      category: 'Coverage Gap',
                      priority: 'High',
                      suggestion: '',
                      status: 'Open',
                      resolutionNote: '',
                    });
                    setShowSugForm(true);
                  }
                }}
                className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-white bg-[#3730A3] hover:bg-[#312E81] rounded-md disabled:opacity-40 cursor-pointer"
              >
                <MessageSquarePlus className="w-3.5 h-3.5" />
                <span>Add Suggestion</span>
              </button>
            </div>
          </div>

          {/* Add / Edit Suggestion Form */}
          {showSugForm && (
            <div className="p-4 sm:p-5 bg-[#FAFAF9] border-b border-stone-200 space-y-3 text-xs">
              <div className="flex items-center justify-between">
                <p className="font-semibold text-[#18181B]">
                  {editingSugId ? 'Edit Senior QA Suggestion' : 'New Test Case Suggestion'}
                </p>
                <button
                  type="button"
                  onClick={resetSugForm}
                  aria-label="Close suggestion form"
                  className="p-1 text-zinc-500 hover:text-[#18181B] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              {sugError && (
                <p role="alert" className="text-[#B91C1C] font-medium">
                  {sugError}
                </p>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <input
                  type="text"
                  maxLength={80}
                  placeholder="Test Case ID / Ref (e.g., REG-TC-002)"
                  value={sugForm.testCaseRef}
                  onChange={(e) => setSugForm((f) => ({ ...f, testCaseRef: e.target.value }))}
                  className="px-3 py-2 bg-white border border-stone-200 rounded-md"
                />
                <input
                  type="text"
                  maxLength={80}
                  placeholder="Reviewer Name"
                  value={sugForm.reviewerName}
                  onChange={(e) => setSugForm((f) => ({ ...f, reviewerName: e.target.value }))}
                  className="px-3 py-2 bg-white border border-stone-200 rounded-md"
                />
                <select
                  value={sugForm.category}
                  onChange={(e) =>
                    setSugForm((f) => ({
                      ...f,
                      category: e.target.value as SeniorSuggestionCategory,
                    }))
                  }
                  className="px-3 py-2 bg-white border border-stone-200 rounded-md"
                >
                  {SUGGESTION_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
                <div className="grid grid-cols-2 gap-2">
                  <select
                    value={sugForm.priority}
                    onChange={(e) =>
                      setSugForm((f) => ({
                        ...f,
                        priority: e.target.value as SeniorSuggestionPriority,
                      }))
                    }
                    className="px-2.5 py-2 bg-white border border-stone-200 rounded-md"
                  >
                    <option value="High">High</option>
                    <option value="Medium">Medium</option>
                    <option value="Low">Low</option>
                  </select>
                  <select
                    value={sugForm.status}
                    onChange={(e) =>
                      setSugForm((f) => ({
                        ...f,
                        status: e.target.value as SeniorSuggestionStatus,
                      }))
                    }
                    className="px-2.5 py-2 bg-white border border-stone-200 rounded-md"
                  >
                    <option value="Open">Open</option>
                    <option value="In Progress">In Progress</option>
                    <option value="Resolved">Resolved</option>
                  </select>
                </div>
                <textarea
                  rows={3}
                  maxLength={2000}
                  placeholder="Describe what should be improved or added in this test case..."
                  value={sugForm.suggestion}
                  onChange={(e) => setSugForm((f) => ({ ...f, suggestion: e.target.value }))}
                  className="sm:col-span-2 px-3 py-2 bg-white border border-stone-200 rounded-md"
                />
                <input
                  type="text"
                  maxLength={1500}
                  placeholder="Optional tester reply / update note"
                  value={sugForm.resolutionNote}
                  onChange={(e) => setSugForm((f) => ({ ...f, resolutionNote: e.target.value }))}
                  className="sm:col-span-2 px-3 py-2 bg-white border border-stone-200 rounded-md"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={resetSugForm}
                  className="px-3 py-1.5 text-zinc-600 border border-stone-200 rounded-md bg-white cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleSaveSuggestion}
                  className="px-3.5 py-1.5 font-semibold text-white bg-[#3730A3] hover:bg-[#312E81] rounded-md cursor-pointer"
                >
                  {editingSugId ? 'Save Changes' : 'Post Suggestion'}
                </button>
              </div>
            </div>
          )}

          {/* Filter Bar */}
          <div className="px-4 sm:px-5 py-3 border-b border-stone-100 flex flex-wrap items-center gap-2 text-xs">
            <div className="relative flex-1 min-w-[180px]">
              <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search test case ID, note, or category..."
                className="w-full pl-8 pr-3 py-1.5 bg-[#FAFAF9] border border-stone-200 rounded-md"
              />
            </div>
            {(['All', 'Open', 'In Progress', 'Resolved'] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`px-2.5 py-1 rounded-md font-medium cursor-pointer border ${
                  statusFilter === st
                    ? 'bg-[#3730A3] text-white border-[#3730A3]'
                    : 'bg-white text-zinc-600 border-stone-200 hover:bg-stone-50'
                }`}
              >
                {st}
              </button>
            ))}
          </div>

          {/* Suggestions List */}
          <div className="divide-y divide-stone-100">
            {filteredSuggestions.length === 0 ? (
              <div className="p-8 text-center text-xs text-zinc-500">
                No suggestions match this filter yet. Click <strong>Add Suggestion</strong> to record Senior QA feedback.
              </div>
            ) : (
              filteredSuggestions.map((item) => (
                <article key={item.id} className="p-4 sm:p-5 space-y-2.5 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono font-semibold text-[#3730A3]">{item.testCaseRef}</span>
                      <span className="text-zinc-400">·</span>
                      <span className="font-medium text-zinc-700">{item.category}</span>
                      <span className="text-zinc-400">·</span>
                      <span
                        className={`font-mono text-[11px] font-semibold ${
                          item.priority === 'High'
                            ? 'text-[#DC2626]'
                            : item.priority === 'Medium'
                            ? 'text-[#D97706]'
                            : 'text-zinc-500'
                        }`}
                      >
                        {item.priority}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className={`font-mono text-[11px] font-semibold ${STATUS_STYLES[item.status]}`}>
                        {item.status}
                      </span>
                      <button
                        type="button"
                        aria-label={`Edit suggestion ${item.testCaseRef}`}
                        onClick={() => startEditSuggestion(item)}
                        className="p-1 text-zinc-400 hover:text-[#3730A3] cursor-pointer"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      {confirmDeleteKey === `sug:${item.id}` ? (
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => handleDeleteSuggestion(item.id)}
                            className="px-2 py-0.5 bg-[#EF4444] text-white rounded text-[11px] font-semibold cursor-pointer"
                          >
                            Delete
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteKey(null)}
                            className="px-1.5 py-0.5 text-zinc-500 cursor-pointer"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          aria-label={`Delete suggestion ${item.testCaseRef}`}
                          onClick={() => setConfirmDeleteKey(`sug:${item.id}`)}
                          className="p-1 text-zinc-400 hover:text-[#EF4444] cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  <p className="text-[#18181B] leading-relaxed">{item.suggestion}</p>

                  {item.resolutionNote && (
                    <div className="p-2.5 rounded-lg bg-[#10B981]/[0.06] border border-[#10B981]/20 text-[#065F46]">
                      <strong>Update / Reply:</strong> {item.resolutionNote}
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px] text-zinc-500">
                    <span>
                      By <strong>{item.reviewerName}</strong> · Updated{' '}
                      {new Date(item.updatedAt).toLocaleDateString()}
                    </span>
                    <div className="flex flex-wrap items-center gap-2">
                      {item.status !== 'In Progress' && (
                        <button
                          type="button"
                          onClick={() => handleStatusChange(item.id, 'In Progress')}
                          className="text-[#3730A3] hover:underline font-medium cursor-pointer"
                        >
                          Start
                        </button>
                      )}
                      {item.status !== 'Resolved' && (
                        <button
                          type="button"
                          onClick={() => {
                            setReplyOpenId(item.id);
                            setReplyDraft(item.resolutionNote);
                          }}
                          className="text-[#059669] hover:underline font-semibold cursor-pointer"
                        >
                          Resolve with note
                        </button>
                      )}
                      {item.status === 'Resolved' && (
                        <button
                          type="button"
                          onClick={() => handleStatusChange(item.id, 'Open')}
                          className="text-[#B45309] hover:underline font-medium cursor-pointer"
                        >
                          Reopen
                        </button>
                      )}
                    </div>
                  </div>

                  {replyOpenId === item.id && (
                    <div className="p-3 rounded-lg bg-[#FAFAF9] border border-stone-200 flex flex-col sm:flex-row gap-2">
                      <input
                        type="text"
                        maxLength={1500}
                        placeholder="Add short note describing how you updated the test case..."
                        value={replyDraft}
                        onChange={(e) => setReplyDraft(e.target.value)}
                        className="flex-1 px-2.5 py-1.5 bg-white border border-stone-200 rounded-md"
                      />
                      <div className="flex gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleStatusChange(item.id, 'Resolved', replyDraft.trim())}
                          className="px-3 py-1.5 bg-[#10B981] text-white rounded-md font-semibold cursor-pointer"
                        >
                          Mark Resolved
                        </button>
                        <button
                          type="button"
                          onClick={() => setReplyOpenId(null)}
                          className="px-2.5 py-1.5 border border-stone-200 bg-white rounded-md cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  )}
                </article>
              ))
            )}
          </div>
        </section>

        {/* Right: Senior QA Updates & Announcements Board */}
        <section className="lg:col-span-5 bg-white border border-stone-200 rounded-xl overflow-hidden">
          <div className="px-4 sm:px-5 py-4 border-b border-stone-200 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-sm sm:text-base font-semibold text-[#18181B] flex items-center gap-1.5">
                <Megaphone className="w-4 h-4 text-[#F97316]" />
                <span>Senior QA Updates Board</span>
              </h2>
              <p className="text-xs text-zinc-500 mt-0.5">
                Publish new rules, checklist changes, and release alerts.
              </p>
            </div>
            <button
              type="button"
              disabled={remoteNoHubYet}
              onClick={() => {
                if (showUpdForm && !editingUpdId) {
                  resetUpdForm();
                } else {
                  setEditingUpdId(null);
                  setUpdError(null);
                  setUpdForm({
                    title: '',
                    type: 'New Guideline',
                    body: '',
                    author: currentUserName || 'Senior QA Lead',
                    pinned: false,
                  });
                  setShowUpdForm(true);
                }
              }}
              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-white bg-[#F97316] hover:bg-[#EA580C] rounded-md disabled:opacity-40 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Update</span>
            </button>
          </div>

          {showUpdForm && (
            <div className="p-4 bg-[#FFF7ED] border-b border-[#F97316]/20 space-y-2.5 text-xs">
              <div className="flex items-center justify-between">
                <p className="font-semibold text-[#9A3412]">
                  {editingUpdId ? 'Edit Update' : 'Post New QA Update'}
                </p>
                <button
                  type="button"
                  onClick={resetUpdForm}
                  aria-label="Close update form"
                  className="p-1 text-zinc-500 hover:text-[#18181B] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              {updError && (
                <p role="alert" className="text-[#B91C1C] font-medium">
                  {updError}
                </p>
              )}
              <input
                type="text"
                maxLength={160}
                placeholder="Update title"
                value={updForm.title}
                onChange={(e) => setUpdForm((u) => ({ ...u, title: e.target.value }))}
                className="w-full px-3 py-2 bg-white border border-stone-200 rounded-md"
              />
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={updForm.type}
                  onChange={(e) =>
                    setUpdForm((u) => ({ ...u, type: e.target.value as SeniorUpdateType }))
                  }
                  className="px-2.5 py-2 bg-white border border-stone-200 rounded-md"
                >
                  {UPDATE_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  maxLength={80}
                  placeholder="Author"
                  value={updForm.author}
                  onChange={(e) => setUpdForm((u) => ({ ...u, author: e.target.value }))}
                  className="px-2.5 py-2 bg-white border border-stone-200 rounded-md"
                />
              </div>
              <textarea
                rows={3}
                maxLength={3000}
                placeholder="Details of the new guideline, test case change, or blocker..."
                value={updForm.body}
                onChange={(e) => setUpdForm((u) => ({ ...u, body: e.target.value }))}
                className="w-full px-3 py-2 bg-white border border-stone-200 rounded-md"
              />
              <label className="inline-flex items-center gap-2 text-zinc-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={updForm.pinned}
                  onChange={(e) => setUpdForm((u) => ({ ...u, pinned: e.target.checked }))}
                  className="accent-[#F97316]"
                />
                <span>Pin to top of updates board</span>
              </label>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={resetUpdForm}
                  className="px-3 py-1.5 bg-white border border-stone-200 rounded-md cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleSaveUpdate}
                  className="px-3.5 py-1.5 font-semibold text-white bg-[#F97316] hover:bg-[#EA580C] rounded-md cursor-pointer"
                >
                  {editingUpdId ? 'Save Update' : 'Publish Update'}
                </button>
              </div>
            </div>
          )}

          <div className="divide-y divide-stone-100">
            {sortedUpdates.length === 0 ? (
              <div className="p-8 text-center text-xs text-zinc-500">
                No updates posted yet. Click <strong>Add Update</strong> to share changes.
              </div>
            ) : (
              sortedUpdates.map((upd) => (
                <article
                  key={upd.id}
                  className={`p-4 space-y-2 text-xs ${upd.pinned ? 'bg-[#FFF7ED]/50' : ''}`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5 font-mono text-[10px] font-semibold">
                        <span className={UPDATE_TYPE_STYLES[upd.type]}>
                          {upd.type}
                        </span>
                        {upd.pinned && (
                          <>
                            <span className="text-zinc-300">·</span>
                            <span className="text-[#C2410C]">PINNED</span>
                          </>
                        )}
                      </div>
                      <h3 className="font-semibold text-[#18181B] leading-snug">{upd.title}</h3>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        aria-label={upd.pinned ? 'Unpin update' : 'Pin update'}
                        onClick={() => handleTogglePin(upd.id)}
                        className="p-1 text-zinc-400 hover:text-[#F97316] cursor-pointer"
                      >
                        {upd.pinned ? <PinOff className="w-3.5 h-3.5" /> : <Pin className="w-3.5 h-3.5" />}
                      </button>
                      <button
                        type="button"
                        aria-label={`Edit update ${upd.title}`}
                        onClick={() => startEditUpdate(upd)}
                        className="p-1 text-zinc-400 hover:text-[#3730A3] cursor-pointer"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      {confirmDeleteKey === `upd:${upd.id}` ? (
                        <span className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => handleDeleteUpdate(upd.id)}
                            className="px-2 py-0.5 bg-[#EF4444] text-white rounded text-[10px] font-semibold cursor-pointer"
                          >
                            Delete
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteKey(null)}
                            className="px-1 py-0.5 text-zinc-500 text-[10px] cursor-pointer"
                          >
                            Cancel
                          </button>
                        </span>
                      ) : (
                        <button
                          type="button"
                          aria-label={`Delete update ${upd.title}`}
                          onClick={() => setConfirmDeleteKey(`upd:${upd.id}`)}
                          className="p-1 text-zinc-400 hover:text-[#EF4444] cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                  <p className="text-zinc-700 leading-relaxed whitespace-pre-line">{upd.body}</p>
                  <p className="text-[11px] text-zinc-400">
                    {upd.author} · {new Date(upd.updatedAt).toLocaleDateString()}
                  </p>
                </article>
              ))
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
