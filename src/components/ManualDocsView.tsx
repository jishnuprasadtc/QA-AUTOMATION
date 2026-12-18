import { useEffect, useMemo, useState } from 'react';
import {
  Bookmark,
  BookmarkCheck,
  BookOpen,
  CheckCircle2,
  Download,
  ExternalLink,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  DEFAULT_MANUAL_DOCS,
  isValidSafeDocUrl,
  MANUAL_DOC_CATEGORIES,
  type ManualDocCategory,
  type ManualDocLevel,
  type ManualDocResource,
} from '../data/manualDocsData';
import { exportRowsToCsv } from '../lib/exportUtils';

const LS_DOCS_KEY = 'qa_mentor_manual_docs_v1';
const LS_READ_KEY = 'qa_mentor_manual_docs_read_v1';
const LS_SAVED_KEY = 'qa_mentor_manual_docs_saved_v1';
const LS_NOTES_KEY = 'qa_mentor_manual_docs_notes_v1';

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function ManualDocsView() {
  const [docs, setDocs] = useState<ManualDocResource[]>(() => {
    const stored = readJson<ManualDocResource[] | null>(LS_DOCS_KEY, null);
    return Array.isArray(stored) && stored.length > 0 ? stored : DEFAULT_MANUAL_DOCS;
  });
  const [readIds, setReadIds] = useState<string[]>(() =>
    readJson<string[]>(LS_READ_KEY, [])
  );
  const [savedIds, setSavedIds] = useState<string[]>(() =>
    readJson<string[]>(LS_SAVED_KEY, ['doc-smartbear-tc'])
  );
  const [notesById, setNotesById] = useState<Record<string, string>>(() =>
    readJson<Record<string, string>>(LS_NOTES_KEY, {})
  );

  const [categoryFilter, setCategoryFilter] = useState<
    'All' | 'Bookmarks' | ManualDocCategory
  >('All');
  const [levelFilter, setLevelFilter] = useState<'All' | ManualDocLevel>('All');
  const [searchQuery, setSearchQuery] = useState('');

  // Add / Edit form state
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [form, setForm] = useState({
    title: '',
    provider: '',
    url: '',
    category: 'Foundations' as ManualDocCategory,
    level: 'Beginner' as ManualDocLevel,
    description: '',
    skillsText: '',
    recommended: false,
  });

  // Notes editor state
  const [openNoteId, setOpenNoteId] = useState<string | null>(null);
  const [noteDraft, setNoteDraft] = useState('');
  const [confirmReset, setConfirmReset] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 2500);
  };

  useEffect(() => {
    try {
      localStorage.setItem(LS_DOCS_KEY, JSON.stringify(docs));
    } catch {
      // ignore storage errors
    }
  }, [docs]);

  useEffect(() => {
    try {
      localStorage.setItem(LS_READ_KEY, JSON.stringify(readIds));
    } catch {
      // ignore
    }
  }, [readIds]);

  useEffect(() => {
    try {
      localStorage.setItem(LS_SAVED_KEY, JSON.stringify(savedIds));
    } catch {
      // ignore
    }
  }, [savedIds]);

  useEffect(() => {
    try {
      localStorage.setItem(LS_NOTES_KEY, JSON.stringify(notesById));
    } catch {
      // ignore
    }
  }, [notesById]);

  const readSet = useMemo(() => new Set(readIds), [readIds]);
  const savedSet = useMemo(() => new Set(savedIds), [savedIds]);

  const toggleRead = (id: string) => {
    setReadIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const toggleSaved = (id: string) => {
    setSavedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const filteredDocs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return docs.filter((doc) => {
      if (categoryFilter === 'Bookmarks' && !savedSet.has(doc.id)) return false;
      if (
        categoryFilter !== 'All' &&
        categoryFilter !== 'Bookmarks' &&
        doc.category !== categoryFilter
      ) {
        return false;
      }
      if (levelFilter !== 'All' && doc.level !== levelFilter) return false;
      if (!q) return true;
      return (
        doc.title.toLowerCase().includes(q) ||
        doc.provider.toLowerCase().includes(q) ||
        doc.description.toLowerCase().includes(q) ||
        doc.skillsCovered.some((s) => s.toLowerCase().includes(q))
      );
    });
  }, [docs, categoryFilter, levelFilter, searchQuery, savedSet]);

  const readCount = docs.filter((d) => readSet.has(d.id)).length;
  const readPct = docs.length > 0 ? Math.round((readCount / docs.length) * 100) : 0;

  const missingDefaultDocs = useMemo(() => {
    const existingIds = new Set(docs.map((d) => d.id));
    return DEFAULT_MANUAL_DOCS.filter((d) => !existingIds.has(d.id));
  }, [docs]);

  const handleAddNewDefaultDocs = () => {
    if (missingDefaultDocs.length === 0) return;
    setDocs((prev) => {
      const existingIds = new Set(prev.map((d) => d.id));
      const toAdd = DEFAULT_MANUAL_DOCS.filter((d) => !existingIds.has(d.id));
      return [...prev, ...toAdd];
    });
    showToast(`Added ${missingDefaultDocs.length} new official QA guide(s).`);
  };

  const resetForm = () => {
    setEditingId(null);
    setFormError(null);
    setForm({
      title: '',
      provider: '',
      url: '',
      category: 'Foundations',
      level: 'Beginner',
      description: '',
      skillsText: '',
      recommended: false,
    });
    setShowForm(false);
  };

  const handleSaveDoc = () => {
    const title = form.title.trim();
    const url = form.url.trim();
    if (!title) {
      setFormError('Please enter a documentation title.');
      return;
    }
    if (!isValidSafeDocUrl(url)) {
      setFormError('Please enter a valid https:// or http:// documentation URL.');
      return;
    }
    const skills = form.skillsText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 8);

    if (editingId) {
      setDocs((prev) =>
        prev.map((d) =>
          d.id === editingId
            ? {
                ...d,
                title,
                provider: form.provider.trim() || 'Custom Reference',
                url,
                category: form.category,
                level: form.level,
                description: form.description.trim() || 'Manual testing reference resource.',
                skillsCovered: skills,
                recommended: form.recommended,
              }
            : d
        )
      );
      showToast(`Updated "${title}".`);
    } else {
      const created: ManualDocResource = {
        id: `doc-custom-${Date.now()}`,
        title,
        provider: form.provider.trim() || 'Custom Reference',
        url,
        category: form.category,
        level: form.level,
        description: form.description.trim() || 'Manual testing reference resource.',
        skillsCovered: skills,
        recommended: form.recommended,
        isCustom: true,
      };
      setDocs((prev) => [created, ...prev]);
      showToast(`Added "${title}" to Manual Docs.`);
    }
    resetForm();
  };

  const startEdit = (doc: ManualDocResource) => {
    setEditingId(doc.id);
    setFormError(null);
    setForm({
      title: doc.title,
      provider: doc.provider,
      url: doc.url,
      category: doc.category,
      level: doc.level,
      description: doc.description,
      skillsText: doc.skillsCovered.join(', '),
      recommended: Boolean(doc.recommended),
    });
    setShowForm(true);
  };

  const handleSaveNote = (id: string) => {
    setNotesById((prev) => ({ ...prev, [id]: noteDraft.trim() }));
    setOpenNoteId(null);
    setNoteDraft('');
    showToast('Saved study notes.');
  };

  const handleResetDefaults = () => {
    setDocs(DEFAULT_MANUAL_DOCS);
    setConfirmReset(false);
    showToast('Restored default Manual Docs library.');
  };

  const categoryTabs: Array<'All' | 'Bookmarks' | ManualDocCategory> = [
    'All',
    'Bookmarks',
    ...MANUAL_DOC_CATEGORIES,
  ];

  return (
    <div className="flex-1 overflow-y-auto bg-[#FAFAF9]">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-5 sm:py-7 space-y-5">
        {/* Header */}
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
          <div className="space-y-1 min-w-0">
            <p className="text-xs font-medium text-[#EA580C] flex items-center gap-1.5">
              <BookOpen className="w-3.5 h-3.5" />
              <span>Skill-Building Reference Library</span>
            </p>
            <h1 className="font-display text-xl sm:text-2xl font-bold text-[#18181B] tracking-tight">
              Manual Testing Docs
            </h1>
            <p className="text-xs sm:text-sm text-zinc-600 max-w-2xl">
              Official guides from SmartBear TestComplete, ISTQB, OWASP, Google web.dev, Google Testing Blog, ISO 25010, TestRail, MDN, W3C WCAG, Grafana k6, and Postman — plus your own links and study notes.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                if (showForm && !editingId) {
                  resetForm();
                } else {
                  setEditingId(null);
                  setFormError(null);
                  setShowForm(true);
                }
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#3730A3] hover:bg-[#312E81] rounded-md cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Doc Link</span>
            </button>
            <button
              type="button"
              onClick={() =>
                exportRowsToCsv(
                  ['Title', 'Provider', 'Category', 'Level', 'URL', 'Read', 'Notes'],
                  docs.map((d) => [
                    d.title,
                    d.provider,
                    d.category,
                    d.level,
                    d.url,
                    readSet.has(d.id) ? 'Yes' : 'No',
                    notesById[d.id] || '',
                  ]),
                  'manual-testing-docs-library'
                )
              }
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#3730A3] bg-[#EEF2FF] border border-[#3730A3]/20 rounded-md cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>CSV</span>
            </button>
            {confirmReset ? (
              <div className="inline-flex items-center gap-1.5 text-xs">
                <button
                  type="button"
                  onClick={handleResetDefaults}
                  className="px-2.5 py-1.5 bg-[#EF4444] text-white font-semibold rounded-md cursor-pointer"
                >
                  Confirm Reset
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmReset(false)}
                  className="px-2 py-1.5 bg-white border border-stone-200 rounded-md cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmReset(true)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs text-zinc-600 bg-white border border-stone-200 rounded-md hover:bg-stone-50 cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Reset</span>
              </button>
            )}
          </div>
        </div>

        {/* Study Progress Bar */}
        <div className="bg-white border border-stone-200 rounded-xl px-4 sm:px-5 py-3.5 flex flex-wrap items-center gap-4 text-xs">
          <div className="font-semibold text-[#18181B] shrink-0">
            Reading Progress:{' '}
            <span className="font-mono text-[#3730A3] tabular-nums">
              {readCount} / {docs.length} ({readPct}%)
            </span>
          </div>
          <div className="flex-1 min-w-[160px] h-2 bg-stone-100 rounded-full overflow-hidden">
            <div
              className="h-full bg-[#10B981] transition-all"
              style={{ width: `${readPct}%` }}
            />
          </div>
          <span className="font-mono text-zinc-500 tabular-nums shrink-0">
            Bookmarked: {savedSet.size}
          </span>
        </div>

        {toast && (
          <div
            role="status"
            className="px-3.5 py-2 rounded-lg bg-[#10B981]/10 border border-[#10B981]/30 text-xs font-medium text-[#065F46]"
          >
            {toast}
          </div>
        )}

        {missingDefaultDocs.length > 0 && (
          <div className="px-4 py-3 rounded-xl bg-[#EEF2FF] border border-[#3730A3]/20 flex flex-wrap items-center justify-between gap-3 text-xs">
            <p className="text-[#1E1B4B]">
              <strong>{missingDefaultDocs.length} new official guide(s)</strong> available (Google Core Web Vitals, OWASP API Top 10, Google Testing Blog, ISO 25010, Grafana k6).
            </p>
            <button
              type="button"
              onClick={handleAddNewDefaultDocs}
              className="min-h-[34px] inline-flex items-center gap-1.5 px-3 py-1.5 font-semibold text-white bg-[#3730A3] hover:bg-[#312E81] rounded-md whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Missing Guides</span>
            </button>
          </div>
        )}

        {/* Add / Edit Doc Form */}
        {showForm && (
          <section className="bg-white border border-stone-200 rounded-xl p-5 space-y-3 text-xs">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-sm font-semibold text-[#18181B]">
                {editingId ? 'Edit Documentation Link' : 'Add Manual Testing Doc / Link'}
              </h2>
              <button
                type="button"
                aria-label="Close form"
                onClick={resetForm}
                className="p-1 text-zinc-500 hover:text-[#18181B] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {formError && (
              <p role="alert" className="text-[#B91C1C] font-medium">
                {formError}
              </p>
            )}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <label className="sm:col-span-2 block space-y-1">
                <span className="font-medium text-zinc-700">Title *</span>
                <input
                  type="text"
                  placeholder="e.g., Internal QA Playbook"
                  value={form.title}
                  onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
                  className="w-full min-h-[38px] px-3 py-2 bg-[#FAFAF9] border border-stone-200 rounded-md"
                />
              </label>
              <label className="block space-y-1">
                <span className="font-medium text-zinc-700">Provider / Team</span>
                <input
                  type="text"
                  placeholder="e.g., SmartBear"
                  value={form.provider}
                  onChange={(e) => setForm((f) => ({ ...f, provider: e.target.value }))}
                  className="w-full min-h-[38px] px-3 py-2 bg-[#FAFAF9] border border-stone-200 rounded-md"
                />
              </label>
              <label className="block space-y-1">
                <span className="font-medium text-zinc-700">Level</span>
                <select
                  value={form.level}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, level: e.target.value as ManualDocLevel }))
                  }
                  className="w-full min-h-[38px] px-3 py-2 bg-[#FAFAF9] border border-stone-200 rounded-md"
                >
                  <option value="Beginner">Beginner</option>
                  <option value="Intermediate">Intermediate</option>
                  <option value="Advanced">Advanced</option>
                </select>
              </label>
              <label className="sm:col-span-2 block space-y-1">
                <span className="font-medium text-zinc-700">Documentation URL *</span>
                <input
                  type="url"
                  placeholder="https://support.smartbear.com/..."
                  value={form.url}
                  onChange={(e) => setForm((f) => ({ ...f, url: e.target.value }))}
                  className="w-full min-h-[38px] px-3 py-2 bg-[#FAFAF9] border border-stone-200 rounded-md font-mono text-[11px]"
                />
              </label>
              <label className="block space-y-1">
                <span className="font-medium text-zinc-700">Category</span>
                <select
                  value={form.category}
                  onChange={(e) =>
                    setForm((f) => ({
                      ...f,
                      category: e.target.value as ManualDocCategory,
                    }))
                  }
                  className="w-full min-h-[38px] px-3 py-2 bg-[#FAFAF9] border border-stone-200 rounded-md"
                >
                  {MANUAL_DOC_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block space-y-1">
                <span className="font-medium text-zinc-700">Skills (comma separated)</span>
                <input
                  type="text"
                  placeholder="BVA, API, Checklists"
                  value={form.skillsText}
                  onChange={(e) => setForm((f) => ({ ...f, skillsText: e.target.value }))}
                  className="w-full min-h-[38px] px-3 py-2 bg-[#FAFAF9] border border-stone-200 rounded-md"
                />
              </label>
              <label className="sm:col-span-2 lg:col-span-4 block space-y-1">
                <span className="font-medium text-zinc-700">Short description</span>
                <textarea
                  rows={2}
                  placeholder="What manual QA skills does this guide strengthen?"
                  value={form.description}
                  onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
                  className="w-full px-3 py-2 bg-[#FAFAF9] border border-stone-200 rounded-md"
                />
              </label>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="inline-flex items-center gap-2 cursor-pointer text-zinc-700">
                <input
                  type="checkbox"
                  checked={form.recommended}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, recommended: e.target.checked }))
                  }
                  className="accent-[#F97316]"
                />
                <span>Mark as Recommended reference</span>
              </label>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={resetForm}
                  className="px-3 py-1.5 border border-stone-200 bg-white rounded-md cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleSaveDoc}
                  className="px-3.5 py-1.5 font-semibold text-white bg-[#3730A3] hover:bg-[#312E81] rounded-md cursor-pointer"
                >
                  {editingId ? 'Save Changes' : 'Add Reference'}
                </button>
              </div>
            </div>
          </section>
        )}

        {/* Filters */}
        <div className="space-y-3">
          {/* Compact category dropdown on mobile */}
          <div className="sm:hidden">
            <label htmlFor="manual-docs-category" className="sr-only">
              Filter by category
            </label>
            <select
              id="manual-docs-category"
              value={categoryFilter}
              onChange={(e) =>
                setCategoryFilter(e.target.value as 'All' | 'Bookmarks' | ManualDocCategory)
              }
              className="w-full min-h-[40px] px-3 py-2 text-sm font-semibold text-[#18181B] bg-white border border-stone-200 rounded-lg"
            >
              {categoryTabs.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                  {cat === 'Bookmarks' && savedSet.size > 0 ? ` (${savedSet.size})` : ''}
                </option>
              ))}
            </select>
          </div>

          <nav
            aria-label="Documentation categories"
            className="hidden sm:flex items-center gap-1 overflow-x-auto border-b border-stone-200"
          >
            {categoryTabs.map((cat) => {
              const active = categoryFilter === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategoryFilter(cat)}
                  className={`px-3 py-2.5 text-xs font-semibold border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer -mb-px ${
                    active
                      ? 'border-[#3730A3] text-[#3730A3]'
                      : 'border-transparent text-zinc-600 hover:text-[#18181B] hover:border-stone-300'
                  }`}
                >
                  {cat}
                  {cat === 'Bookmarks' && savedSet.size > 0 ? ` (${savedSet.size})` : ''}
                </button>
              );
            })}
          </nav>

          <div className="flex flex-col sm:flex-row sm:items-center gap-2 text-xs">
            <div className="relative flex-1 min-w-0">
              <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search tool, topic, or skill (e.g., BVA, OWASP, TestComplete)..."
                className="w-full min-h-[38px] pl-9 pr-3 py-2 bg-white border border-stone-200 rounded-lg"
              />
            </div>
            <select
              aria-label="Filter by skill level"
              value={levelFilter}
              onChange={(e) => setLevelFilter(e.target.value as 'All' | ManualDocLevel)}
              className="min-h-[38px] px-3 py-2 bg-white border border-stone-200 rounded-lg font-medium text-zinc-700 sm:w-40"
            >
              <option value="All">All Levels</option>
              <option value="Beginner">Beginner</option>
              <option value="Intermediate">Intermediate</option>
              <option value="Advanced">Advanced</option>
            </select>
          </div>
        </div>

        {/* Documentation Cards Grid */}
        {filteredDocs.length === 0 ? (
          <div className="bg-white border border-stone-200 rounded-xl p-10 text-center text-xs text-zinc-500">
            No documentation links match your current filter. Try clearing the search or click{' '}
            <strong>Add Doc Link</strong> to save your own reference.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {filteredDocs.map((doc) => {
              const isRead = readSet.has(doc.id);
              const isSaved = savedSet.has(doc.id);
              const note = notesById[doc.id] || '';
              const isNoteOpen = openNoteId === doc.id;

              return (
                <article
                  key={doc.id}
                  className={`h-full bg-white border rounded-xl p-5 flex flex-col gap-3 transition-colors ${
                    doc.recommended
                      ? 'border-[#3730A3]/30'
                      : 'border-stone-200 hover:border-stone-300'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 space-y-1">
                      <p className="text-[11px] font-mono text-zinc-500">
                        <span className="text-[#3730A3] font-semibold">{doc.provider}</span>
                        {' · '}
                        {doc.level}
                        {doc.recommended && (
                          <>
                            {' · '}
                            <span className="text-[#EA580C] font-semibold">Core Pick</span>
                          </>
                        )}
                      </p>
                      <h2 className="font-display text-sm font-semibold text-[#18181B] leading-snug">
                        {doc.title}
                      </h2>
                    </div>

                    <div className="flex items-center gap-0.5 shrink-0">
                      <button
                        type="button"
                        aria-label={isSaved ? 'Remove bookmark' : 'Bookmark doc'}
                        onClick={() => toggleSaved(doc.id)}
                        className={`p-1.5 rounded cursor-pointer ${
                          isSaved
                            ? 'text-[#F97316]'
                            : 'text-zinc-400 hover:text-[#F97316]'
                        }`}
                      >
                        {isSaved ? (
                          <BookmarkCheck className="w-4 h-4" />
                        ) : (
                          <Bookmark className="w-4 h-4" />
                        )}
                      </button>
                      <button
                        type="button"
                        aria-label={`Edit ${doc.title}`}
                        onClick={() => startEdit(doc)}
                        className="p-1.5 text-zinc-400 hover:text-[#3730A3] cursor-pointer"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      {confirmDeleteId === doc.id ? (
                        <span className="inline-flex items-center gap-1 ml-1 text-[11px]">
                          <button
                            type="button"
                            onClick={() => {
                              setDocs((prev) => prev.filter((x) => x.id !== doc.id));
                              setConfirmDeleteId(null);
                              showToast(`Removed "${doc.title}".`);
                            }}
                            className="px-2 py-0.5 bg-[#EF4444] text-white font-semibold rounded cursor-pointer"
                          >
                            Delete
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="px-1.5 py-0.5 text-zinc-500 cursor-pointer"
                          >
                            Cancel
                          </button>
                        </span>
                      ) : (
                        <button
                          type="button"
                          aria-label={`Delete ${doc.title}`}
                          onClick={() => setConfirmDeleteId(doc.id)}
                          className="p-1.5 text-zinc-400 hover:text-[#EF4444] cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  <p className="text-xs text-zinc-600 leading-relaxed flex-1">
                    {doc.description}
                  </p>

                  {doc.skillsCovered.length > 0 && (
                    <p className="text-[11px] text-zinc-500 leading-relaxed">
                      <span className="font-medium text-zinc-700">Focus:</span>{' '}
                      {doc.skillsCovered.join(' · ')}
                    </p>
                  )}

                  {note && !isNoteOpen && (
                    <div className="p-2.5 rounded-lg bg-[#FFFBEB] border border-[#F59E0B]/25 text-[11px] text-[#78350F] leading-relaxed">
                      <strong>Study Note:</strong> {note}
                    </div>
                  )}

                  {isNoteOpen && (
                    <div className="space-y-2 text-xs pt-1">
                      <textarea
                        rows={2}
                        placeholder="Write key takeaways to remember..."
                        value={noteDraft}
                        onChange={(e) => setNoteDraft(e.target.value)}
                        className="w-full px-2.5 py-1.5 bg-[#FAFAF9] border border-stone-200 rounded-md"
                      />
                      <div className="flex justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => setOpenNoteId(null)}
                          className="min-h-[32px] px-2.5 py-1 border border-stone-200 rounded cursor-pointer"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          onClick={() => handleSaveNote(doc.id)}
                          className="min-h-[32px] px-2.5 py-1 bg-[#3730A3] text-white font-semibold rounded cursor-pointer"
                        >
                          Save Note
                        </button>
                      </div>
                    </div>
                  )}

                  <div className="mt-auto pt-3 border-t border-stone-100 flex items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-3 min-w-0">
                      <button
                        type="button"
                        onClick={() => toggleRead(doc.id)}
                        className={`inline-flex items-center gap-1 font-medium whitespace-nowrap cursor-pointer ${
                          isRead ? 'text-[#059669]' : 'text-zinc-500 hover:text-[#18181B]'
                        }`}
                      >
                        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                        <span>{isRead ? 'Read' : 'Mark Read'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setOpenNoteId(doc.id);
                          setNoteDraft(note);
                        }}
                        className="text-zinc-500 hover:text-[#3730A3] font-medium whitespace-nowrap cursor-pointer"
                      >
                        {note ? 'Edit Note' : 'Note'}
                      </button>
                    </div>

                    <a
                      href={doc.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="min-h-[32px] inline-flex items-center gap-1 px-3 py-1.5 font-semibold text-white bg-[#3730A3] hover:bg-[#312E81] rounded-md whitespace-nowrap shrink-0"
                    >
                      <span>Open Docs</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
