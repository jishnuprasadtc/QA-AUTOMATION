import { useEffect, useRef, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  MessageSquarePlus,
  Pencil,
  Play,
  Plus,
  RotateCcw,
  Table2,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type {
  SuiteCasePriority,
  SuiteCaseSeverity,
  SuiteSignOffStatus,
  SuiteTestCase,
  TestSuiteRecord,
} from '../../types/qa';
import { COVERAGE_MATRIX_10 } from '../../data/qaStandardsData';
import { exportRowsToCsv } from '../../lib/exportUtils';
import {
  exportSuiteCasesToXlsx,
  parseTestCaseFile,
  type ParsedImportPreview,
} from '../../lib/testCaseImport';

interface SuitesTabProps {
  suites: TestSuiteRecord[];
  selectedSuiteId: string | null;
  onSelectSuite: (id: string) => void;
  isViewingOtherUser: boolean;
  isAdminUser: boolean;
  reviewerName: string;
  onSaveSuite: (
    suite: Omit<TestSuiteRecord, 'ownerId' | 'createdAt' | 'updatedAt'>,
    options?: { resetSignOffOnEdit?: boolean }
  ) => Promise<void>;
  onDeleteSuite: (suiteId: string) => Promise<void>;
  onUpdateSeniorReview: (
    suiteId: string,
    review: { signOffStatus: SuiteSignOffStatus; commentBody?: string; reviewerName: string }
  ) => Promise<void>;
  onStartRunForSuite: (suite: TestSuiteRecord) => void;
  onOpenGoogleSheetImport: () => void;
  onPushSuiteToGoogleSheet: (suite: TestSuiteRecord) => Promise<void>;
  onNotify: (tone: 'success' | 'error' | 'info', message: string) => void;
}

const EMPTY_CASE_FORM = (): SuiteTestCase => ({
  id: `tc-${Date.now()}`,
  testId: '',
  title: '',
  preconditions: '',
  steps: '',
  testData: '',
  expectedResult: '',
  priority: 'P2',
  severity: 'Medium',
  category: COVERAGE_MATRIX_10[0]?.category || 'Positive (Happy Path)',
});

function formatShortDate(iso: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

function signOffMeta(status: SuiteSignOffStatus): { label: string; className: string } {
  if (status === 'approved') return { label: 'Approved', className: 'text-[#059669]' };
  if (status === 'changes_requested') return { label: 'Changes Requested', className: 'text-[#DC2626]' };
  return { label: 'Pending Review', className: 'text-[#D97706]' };
}

export function SuitesTab({
  suites,
  selectedSuiteId,
  onSelectSuite,
  isViewingOtherUser,
  isAdminUser,
  reviewerName,
  onSaveSuite,
  onDeleteSuite,
  onUpdateSeniorReview,
  onStartRunForSuite,
  onOpenGoogleSheetImport,
  onPushSuiteToGoogleSheet,
  onNotify,
}: SuitesTabProps) {
  const canEditSuite = !isViewingOtherUser;
  const canSeniorReview = isAdminUser;

  const activeSuite = suites.find((s) => s.id === selectedSuiteId) || suites[0] || null;
  const [creatingSuite, setCreatingSuite] = useState(false);
  const [editingSuiteMeta, setEditingSuiteMeta] = useState(false);
  const [suiteDraft, setSuiteDraft] = useState({
    name: '',
    module: '',
    releaseTag: '',
    environment: 'Staging',
    description: '',
  });
  const [saving, setSaving] = useState(false);
  const [pushingSheet, setPushingSheet] = useState(false);
  const [confirmDeleteSuiteId, setConfirmDeleteSuiteId] = useState<string | null>(null);

  // Case editor state
  const [caseEditorOpen, setCaseEditorOpen] = useState(false);
  const [editingCaseIndex, setEditingCaseIndex] = useState<number | null>(null);
  const [caseDraft, setCaseDraft] = useState<SuiteTestCase>(EMPTY_CASE_FORM);
  const [confirmDeleteCaseId, setConfirmDeleteCaseId] = useState<string | null>(null);

  // Import state
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [importPreview, setImportPreview] = useState<ParsedImportPreview | null>(null);
  const [importMode, setImportMode] = useState<'append' | 'replace'>('append');

  // Senior QA review state
  const [commentDraft, setCommentDraft] = useState('');

  // Clear stale forms/confirmations whenever active suite changes or is deleted
  useEffect(() => {
    setEditingSuiteMeta(false);
    setCaseEditorOpen(false);
    setConfirmDeleteSuiteId(null);
    setConfirmDeleteCaseId(null);
    setImportPreview(null);
    setCommentDraft('');
  }, [activeSuite?.id]);

  const openCreateSuite = () => {
    setEditingSuiteMeta(false);
    setSuiteDraft({
      name: '',
      module: '',
      releaseTag: 'v1.0.0',
      environment: 'Staging',
      description: '',
    });
    setCreatingSuite(true);
  };

  const openEditSuiteMeta = (suite: TestSuiteRecord) => {
    setCreatingSuite(false);
    setSuiteDraft({
      name: suite.name,
      module: suite.module,
      releaseTag: suite.releaseTag,
      environment: suite.environment,
      description: suite.description,
    });
    setEditingSuiteMeta(true);
  };

  const handleSaveSuiteMeta = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!suiteDraft.name.trim()) {
      onNotify('error', 'Suite name is required.');
      return;
    }
    setSaving(true);
    try {
      if (creatingSuite) {
        const newId = `suite-${Date.now()}`;
        await onSaveSuite({
          id: newId,
          name: suiteDraft.name.trim(),
          module: suiteDraft.module.trim(),
          releaseTag: suiteDraft.releaseTag.trim(),
          environment: suiteDraft.environment.trim(),
          description: suiteDraft.description.trim(),
          cases: [],
          signOffStatus: 'pending',
          seniorComments: [],
          reviewedBy: '',
          reviewedAt: '',
        });
        onSelectSuite(newId);
        setCreatingSuite(false);
        onNotify('success', 'Test suite created.');
      } else if (activeSuite) {
        await onSaveSuite({
          ...activeSuite,
          name: suiteDraft.name.trim(),
          module: suiteDraft.module.trim(),
          releaseTag: suiteDraft.releaseTag.trim(),
          environment: suiteDraft.environment.trim(),
          description: suiteDraft.description.trim(),
        });
        setEditingSuiteMeta(false);
        onNotify('success', 'Suite details updated.');
      }
    } catch (err: any) {
      onNotify('error', err?.message || 'Could not save test suite.');
    } finally {
      setSaving(false);
    }
  };

  const openAddCase = () => {
    if (!activeSuite) return;
    const nextNum = String(activeSuite.cases.length + 1).padStart(3, '0');
    const prefix =
      activeSuite.module
        .replace(/[^a-zA-Z0-9]/g, '')
        .toUpperCase()
        .slice(0, 5) || 'TC';
    setEditingCaseIndex(null);
    setCaseDraft({
      ...EMPTY_CASE_FORM(),
      testId: `${prefix}-${nextNum}`,
    });
    setCaseEditorOpen(true);
  };

  const openEditCase = (tc: SuiteTestCase, index: number) => {
    setEditingCaseIndex(index);
    setCaseDraft({ ...tc });
    setCaseEditorOpen(true);
  };

  const handleSaveCase = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeSuite) return;
    if (!caseDraft.title.trim()) {
      onNotify('error', 'Test case title is required.');
      return;
    }
    const nextCases = [...activeSuite.cases];
    const finalTestId = caseDraft.testId.trim() || `TC-${String(nextCases.length + 1).padStart(3, '0')}`;
    const duplicate = activeSuite.cases.some(
      (c, i) => i !== editingCaseIndex && c.testId.trim().toUpperCase() === finalTestId.toUpperCase()
    );
    if (duplicate) {
      onNotify('error', `Test Case ID "${finalTestId}" already exists in this suite. Use a unique ID.`);
      return;
    }
    const cleanCase: SuiteTestCase = {
      ...caseDraft,
      testId: finalTestId,
      title: caseDraft.title.trim(),
      preconditions: caseDraft.preconditions.trim(),
      steps: caseDraft.steps.trim(),
      testData: caseDraft.testData.trim(),
      expectedResult: caseDraft.expectedResult.trim(),
    };
    if (editingCaseIndex !== null) {
      nextCases[editingCaseIndex] = cleanCase;
    } else {
      if (nextCases.length >= 150) {
        onNotify('error', 'This suite reached the 150 test case limit. Create another suite to add more.');
        return;
      }
      nextCases.push(cleanCase);
    }
    setSaving(true);
    try {
      await onSaveSuite({ ...activeSuite, cases: nextCases });
      setCaseEditorOpen(false);
      onNotify(
        'success',
        activeSuite.signOffStatus === 'approved'
          ? 'Test case saved. Consider resubmitting for Senior QA review.'
          : editingCaseIndex !== null
          ? 'Test case updated.'
          : 'Test case added.'
      );
    } catch (err: any) {
      onNotify('error', err?.message || 'Could not save test case.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteCase = async (caseId: string) => {
    if (!activeSuite) return;
    setSaving(true);
    try {
      await onSaveSuite({
        ...activeSuite,
        cases: activeSuite.cases.filter((c) => c.id !== caseId),
      });
      setConfirmDeleteCaseId(null);
      onNotify('success', 'Test case removed.');
    } catch (err: any) {
      onNotify('error', err?.message || 'Could not remove test case.');
    } finally {
      setSaving(false);
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const preview = await parseTestCaseFile(file);
      setImportPreview(preview);
      setImportMode(activeSuite && activeSuite.cases.length > 0 ? 'append' : 'replace');
    } catch (err: any) {
      onNotify('error', err?.message || 'Failed to parse file.');
    }
  };

  const handleConfirmImport = async () => {
    if (!activeSuite || !importPreview) return;
    const rawMerged =
      importMode === 'replace'
        ? importPreview.importedCases
        : [...activeSuite.cases, ...importPreview.importedCases];
    const merged = rawMerged.slice(0, 150);
    const actualAdded =
      importMode === 'replace'
        ? merged.length
        : Math.max(0, merged.length - activeSuite.cases.length);
    const droppedCount = Math.max(0, rawMerged.length - 150);

    setSaving(true);
    try {
      await onSaveSuite({ ...activeSuite, cases: merged });
      setImportPreview(null);
      if (droppedCount > 0) {
        onNotify(
          'info',
          `Imported ${actualAdded} test cases (${droppedCount} skipped due to the 150-case suite limit).`
        );
      } else {
        onNotify(
          'success',
          `Imported ${actualAdded} test cases from ${importPreview.fileName}.`
        );
      }
    } catch (err: any) {
      onNotify('error', err?.message || 'Could not save imported test cases.');
    } finally {
      setSaving(false);
    }
  };

  const handleExportCsv = () => {
    if (!activeSuite) return;
    exportRowsToCsv(
      ['Test ID', 'Title', 'Category', 'Priority', 'Severity', 'Preconditions', 'Test Steps', 'Test Data', 'Expected Result'],
      activeSuite.cases.map((c) => [
        c.testId,
        c.title,
        c.category,
        c.priority,
        c.severity,
        c.preconditions,
        c.steps,
        c.testData,
        c.expectedResult,
      ]),
      `${activeSuite.name}_cases`
    );
  };

  const handleSubmitSeniorReview = async (statusOverride?: SuiteSignOffStatus) => {
    if (!activeSuite) return;
    const statusToSave = statusOverride ?? activeSuite.signOffStatus;
    setSaving(true);
    try {
      await onUpdateSeniorReview(activeSuite.id, {
        signOffStatus: statusToSave,
        commentBody: commentDraft.trim() || undefined,
        reviewerName: reviewerName || 'Senior QA',
      });
      setCommentDraft('');
      onNotify('success', 'Senior QA review saved.');
    } catch (err: any) {
      onNotify('error', err?.message || 'Could not update Senior QA review.');
    } finally {
      setSaving(false);
    }
  };

  const handleResubmitForReview = async () => {
    if (!activeSuite) return;
    setSaving(true);
    try {
      await onSaveSuite(activeSuite, { resetSignOffOnEdit: true });
      onNotify('success', 'Suite resubmitted for Senior QA review.');
    } catch (err: any) {
      onNotify('error', err?.message || 'Could not resubmit suite.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
      {/* Left Suite List */}
      <div className="lg:col-span-4 bg-white border border-stone-200 rounded-xl divide-y divide-stone-200">
        <div className="p-4 flex items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-sm font-semibold text-[#18181B]">
              Test Suites ({suites.length})
            </h2>
            <p className="text-[11px] text-zinc-500">Cloud-synced manual suites</p>
          </div>
          {canEditSuite && (
            <button
              type="button"
              onClick={openCreateSuite}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[36px] text-xs font-semibold text-white bg-[#3730A3] hover:bg-[#312E81] rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>New Suite</span>
            </button>
          )}
        </div>

        {suites.length === 0 ? (
          <div className="p-6 text-center space-y-2">
            <p className="text-xs font-medium text-[#18181B]">No test suites yet</p>
            <p className="text-[11px] text-zinc-500 leading-relaxed">
              {canEditSuite
                ? 'Create a suite to add atomic test cases or import an existing CSV/Excel sheet.'
                : 'This member has not created any test suites yet.'}
            </p>
          </div>
        ) : (
          <div className="divide-y divide-stone-100 max-h-[520px] overflow-y-auto">
            {suites.map((suite) => {
              const selected = activeSuite?.id === suite.id;
              const so = signOffMeta(suite.signOffStatus);
              return (
                <button
                  key={suite.id}
                  type="button"
                  onClick={() => {
                    onSelectSuite(suite.id);
                    setEditingSuiteMeta(false);
                    setCaseEditorOpen(false);
                    setConfirmDeleteSuiteId(null);
                  }}
                  className={`w-full text-left p-4 transition-colors cursor-pointer ${
                    selected ? 'bg-[#EEF2FF]/65' : 'hover:bg-stone-50'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-xs font-semibold text-[#18181B] line-clamp-1">{suite.name}</p>
                    <span className="font-mono text-[11px] text-zinc-500 tabular-nums shrink-0">
                      {suite.cases.length} TC
                    </span>
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-zinc-500">
                    {suite.module && <span>{suite.module}</span>}
                    {suite.module && suite.releaseTag && <span aria-hidden="true">·</span>}
                    {suite.releaseTag && <span className="font-mono">{suite.releaseTag}</span>}
                    <span aria-hidden="true">·</span>
                    <span className={`font-semibold ${so.className}`}>{so.label}</span>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Right Active Suite Workspace */}
      <div className="lg:col-span-8 space-y-4">
        {/* Create / Edit Suite Form */}
        {(creatingSuite || editingSuiteMeta) && canEditSuite && (
          <form
            onSubmit={handleSaveSuiteMeta}
            className="bg-white border border-stone-200 rounded-xl p-4 sm:p-5 space-y-4"
          >
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-display text-sm font-semibold text-[#18181B]">
                {creatingSuite ? 'Create Test Suite' : 'Edit Suite Details'}
              </h3>
              <button
                type="button"
                onClick={() => {
                  setCreatingSuite(false);
                  setEditingSuiteMeta(false);
                }}
                aria-label="Close suite form"
                className="p-1.5 text-zinc-400 hover:text-[#18181B] rounded-md cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="sm:col-span-2 space-y-1">
                <label htmlFor="suite-name" className="text-xs font-medium text-zinc-700">
                  Suite Name *
                </label>
                <input
                  id="suite-name"
                  required
                  value={suiteDraft.name}
                  onChange={(e) => setSuiteDraft((p) => ({ ...p, name: e.target.value }))}
                  placeholder="e.g., Auth & Checkout Regression"
                  className="w-full px-3 py-2 text-xs bg-[#FAFAF9] border border-stone-200 rounded-lg focus:outline-none focus:bg-white focus:border-[#3730A3]"
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="suite-module" className="text-xs font-medium text-zinc-700">
                  Module / Feature
                </label>
                <input
                  id="suite-module"
                  value={suiteDraft.module}
                  onChange={(e) => setSuiteDraft((p) => ({ ...p, module: e.target.value }))}
                  placeholder="e.g., Checkout"
                  className="w-full px-3 py-2 text-xs bg-[#FAFAF9] border border-stone-200 rounded-lg focus:outline-none focus:bg-white focus:border-[#3730A3]"
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="suite-release" className="text-xs font-medium text-zinc-700">
                  Release / Sprint Tag
                </label>
                <input
                  id="suite-release"
                  value={suiteDraft.releaseTag}
                  onChange={(e) => setSuiteDraft((p) => ({ ...p, releaseTag: e.target.value }))}
                  placeholder="e.g., v2.4.0"
                  className="w-full px-3 py-2 text-xs font-mono bg-[#FAFAF9] border border-stone-200 rounded-lg focus:outline-none focus:bg-white focus:border-[#3730A3]"
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="suite-env" className="text-xs font-medium text-zinc-700">
                  Target Environment
                </label>
                <input
                  id="suite-env"
                  value={suiteDraft.environment}
                  onChange={(e) => setSuiteDraft((p) => ({ ...p, environment: e.target.value }))}
                  placeholder="e.g., Staging / Production"
                  className="w-full px-3 py-2 text-xs bg-[#FAFAF9] border border-stone-200 rounded-lg focus:outline-none focus:bg-white focus:border-[#3730A3]"
                />
              </div>
              <div className="sm:col-span-2 space-y-1">
                <label htmlFor="suite-desc" className="text-xs font-medium text-zinc-700">
                  Scope / Notes
                </label>
                <textarea
                  id="suite-desc"
                  rows={2}
                  value={suiteDraft.description}
                  onChange={(e) => setSuiteDraft((p) => ({ ...p, description: e.target.value }))}
                  placeholder="Describe what flows, roles, and boundary conditions this suite covers."
                  className="w-full px-3 py-2 text-xs bg-[#FAFAF9] border border-stone-200 rounded-lg focus:outline-none focus:bg-white focus:border-[#3730A3]"
                />
              </div>
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setCreatingSuite(false);
                  setEditingSuiteMeta(false);
                }}
                className="px-3.5 py-2 text-xs font-medium text-zinc-600 bg-white border border-stone-200 rounded-lg hover:bg-stone-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 text-xs font-semibold text-white bg-[#3730A3] hover:bg-[#312E81] rounded-lg disabled:opacity-50 cursor-pointer"
              >
                {saving ? 'Saving...' : creatingSuite ? 'Create Suite' : 'Save Changes'}
              </button>
            </div>
          </form>
        )}

        {/* Active Suite Detail */}
        {!activeSuite ? (
          !creatingSuite && (
            <div className="bg-white border border-dashed border-stone-300 rounded-xl p-10 text-center space-y-3">
              <FileSpreadsheet className="w-7 h-7 text-zinc-400 mx-auto" />
              <p className="text-sm font-semibold text-[#18181B]">Select or create a test suite</p>
              <p className="text-xs text-zinc-500 max-w-md mx-auto">
                Build structured atomic test cases, import existing CSV or Excel spreadsheets, run live executions, and collect Senior QA sign-off.
              </p>
              {canEditSuite && (
                <div className="flex flex-wrap items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={openCreateSuite}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#3730A3] hover:bg-[#312E81] rounded-lg cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Create First Suite</span>
                  </button>
                  <button
                    type="button"
                    onClick={onOpenGoogleSheetImport}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-[#059669] bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 rounded-lg cursor-pointer"
                  >
                    <Table2 className="w-3.5 h-3.5" />
                    <span>Import Google Sheet</span>
                  </button>
                </div>
              )}
            </div>
          )
        ) : (
          <>
            {/* Suite Header Card */}
            <div className="bg-white border border-stone-200 rounded-xl p-4 sm:p-5 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-500">
                    {activeSuite.module && <span className="font-medium text-zinc-700">{activeSuite.module}</span>}
                    {activeSuite.module && <span aria-hidden="true">·</span>}
                    <span className="font-mono">{activeSuite.releaseTag || 'No tag'}</span>
                    <span aria-hidden="true">·</span>
                    <span>{activeSuite.environment || 'Any env'}</span>
                    <span aria-hidden="true">·</span>
                    <span className={`font-semibold ${signOffMeta(activeSuite.signOffStatus).className}`}>
                      {signOffMeta(activeSuite.signOffStatus).label}
                    </span>
                  </div>
                  <h3 className="font-display text-lg font-bold text-[#18181B] break-words">
                    {activeSuite.name}
                  </h3>
                  {activeSuite.description && (
                    <p className="text-xs text-zinc-600 leading-relaxed">{activeSuite.description}</p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {canEditSuite && (
                    <button
                      type="button"
                      disabled={activeSuite.cases.length === 0}
                      onClick={() => onStartRunForSuite(activeSuite)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[38px] text-xs font-semibold text-white bg-[#10B981] hover:bg-[#059669] rounded-lg disabled:opacity-40 cursor-pointer whitespace-nowrap"
                    >
                      <Play className="w-3.5 h-3.5" />
                      <span>Run Suite</span>
                    </button>
                  )}
                  {canEditSuite && (
                    <button
                      type="button"
                      onClick={() => openEditSuiteMeta(activeSuite)}
                      aria-label="Edit suite metadata"
                      className="inline-flex items-center gap-1 px-2.5 py-2 min-h-[38px] text-xs font-medium text-zinc-700 bg-white border border-stone-200 hover:bg-stone-50 rounded-lg cursor-pointer"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                      <span>Edit</span>
                    </button>
                  )}
                  {canEditSuite && confirmDeleteSuiteId !== activeSuite.id && (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteSuiteId(activeSuite.id)}
                      aria-label="Delete suite"
                      className="inline-flex items-center gap-1 px-2.5 py-2 min-h-[38px] text-xs font-medium text-[#DC2626] bg-white border border-stone-200 hover:bg-rose-50 rounded-lg cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                  {canEditSuite && confirmDeleteSuiteId === activeSuite.id && (
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={async () => {
                          await onDeleteSuite(activeSuite.id);
                          setConfirmDeleteSuiteId(null);
                        }}
                        className="px-2.5 py-2 min-h-[38px] text-xs font-semibold text-white bg-[#DC2626] hover:bg-rose-700 rounded-lg cursor-pointer"
                      >
                        Confirm Delete
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteSuiteId(null)}
                        className="px-2.5 py-2 min-h-[38px] text-xs font-medium text-zinc-600 bg-white border border-stone-200 rounded-lg hover:bg-stone-50 cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  )}
                </div>
              </div>

              {/* Action Toolbar: Add Case, Import CSV/Excel, Export CSV/XLSX */}
              <div className="pt-3 border-t border-stone-100 flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  {canEditSuite && (
                    <>
                      <button
                        type="button"
                        onClick={openAddCase}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[36px] text-xs font-semibold text-[#3730A3] bg-[#EEF2FF] hover:bg-[#3730A3]/15 rounded-lg cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Add Test Case</span>
                      </button>
                      <button
                        type="button"
                        onClick={onOpenGoogleSheetImport}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[36px] text-xs font-semibold text-[#059669] bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 rounded-lg cursor-pointer"
                      >
                        <Table2 className="w-3.5 h-3.5" />
                        <span>Import Google Sheet</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[36px] text-xs font-medium text-zinc-700 bg-white border border-stone-200 hover:bg-stone-50 rounded-lg cursor-pointer"
                      >
                        <Upload className="w-3.5 h-3.5" />
                        <span>CSV / Excel</span>
                      </button>
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept=".csv,.xlsx,.xls"
                        onChange={handleFileChange}
                        className="hidden"
                      />
                    </>
                  )}
                  {canEditSuite && activeSuite.signOffStatus === 'changes_requested' && (
                    <button
                      type="button"
                      disabled={saving}
                      onClick={handleResubmitForReview}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[36px] text-xs font-medium text-[#D97706] bg-amber-50 border border-amber-200 hover:bg-amber-100 rounded-lg cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>Resubmit for Review</span>
                    </button>
                  )}
                </div>

                {activeSuite.cases.length > 0 && (
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={pushingSheet}
                      onClick={async () => {
                        setPushingSheet(true);
                        try {
                          await onPushSuiteToGoogleSheet(activeSuite);
                        } finally {
                          setPushingSheet(false);
                        }
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 min-h-[36px] text-xs font-medium text-[#059669] bg-white border border-emerald-200 hover:bg-emerald-50 rounded-lg disabled:opacity-50 cursor-pointer"
                    >
                      <Table2 className="w-3.5 h-3.5" />
                      <span>{pushingSheet ? 'Pushing...' : 'To Sheets'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleExportCsv}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 min-h-[36px] text-xs font-medium text-zinc-600 bg-white border border-stone-200 hover:bg-stone-50 rounded-lg cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>CSV</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => exportSuiteCasesToXlsx(activeSuite.name, activeSuite.cases)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 min-h-[36px] text-xs font-medium text-zinc-600 bg-white border border-stone-200 hover:bg-stone-50 rounded-lg cursor-pointer"
                    >
                      <FileSpreadsheet className="w-3.5 h-3.5" />
                      <span>Excel</span>
                    </button>
                  </div>
                )}
              </div>

              {/* CSV/Excel Import Preview Banner */}
              {importPreview && (
                <div className="p-4 rounded-lg bg-[#EEF2FF]/60 border border-[#3730A3]/25 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="space-y-0.5">
                      <p className="text-xs font-semibold text-[#18181B]">
                        Import Preview: {importPreview.fileName} ({importPreview.importedCases.length} test cases)
                      </p>
                      <p className="text-[11px] text-zinc-600">
                        Sheet: {importPreview.sheetName} · Skipped empty rows: {importPreview.skippedEmptyRows}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setImportPreview(null)}
                      aria-label="Cancel import"
                      className="p-1 text-zinc-500 hover:text-[#18181B] cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  <p className="text-[11px] text-zinc-700">
                    <span className="font-semibold">Matched columns:</span>{' '}
                    {importPreview.detectedColumns.join(' · ')}
                  </p>
                  {importPreview.warnings.map((w, i) => (
                    <p key={i} className="text-[11px] text-[#B45309] font-medium">
                      Note: {w}
                    </p>
                  ))}

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <div className="flex items-center gap-3 text-xs">
                      <label className="inline-flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="radio"
                          name="import-mode"
                          checked={importMode === 'append'}
                          onChange={() => setImportMode('append')}
                        />
                        <span>Append to suite</span>
                      </label>
                      <label className="inline-flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="radio"
                          name="import-mode"
                          checked={importMode === 'replace'}
                          onChange={() => setImportMode('replace')}
                        />
                        <span>Replace existing cases</span>
                      </label>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setImportPreview(null)}
                        className="px-3 py-1.5 text-xs font-medium text-zinc-600 bg-white border border-stone-200 rounded-lg cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        disabled={saving}
                        onClick={handleConfirmImport}
                        className="px-3.5 py-1.5 text-xs font-semibold text-white bg-[#3730A3] hover:bg-[#312E81] rounded-lg disabled:opacity-50 cursor-pointer"
                      >
                        {saving ? 'Importing...' : `Import ${importPreview.importedCases.length} Cases`}
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Atomic Test Case Editor */}
            {caseEditorOpen && canEditSuite && (
              <form
                onSubmit={handleSaveCase}
                className="bg-white border border-[#3730A3]/30 rounded-xl p-4 sm:p-5 space-y-3.5"
              >
                <div className="flex items-center justify-between">
                  <h4 className="font-display text-sm font-semibold text-[#18181B]">
                    {editingCaseIndex !== null ? 'Edit Test Case' : 'Add Atomic Test Case'}
                  </h4>
                  <button
                    type="button"
                    onClick={() => setCaseEditorOpen(false)}
                    aria-label="Close test case editor"
                    className="p-1 text-zinc-400 hover:text-[#18181B] cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="space-y-1">
                    <label htmlFor="tc-id" className="text-xs font-medium text-zinc-700">
                      Test Case ID
                    </label>
                    <input
                      id="tc-id"
                      value={caseDraft.testId}
                      onChange={(e) => setCaseDraft((p) => ({ ...p, testId: e.target.value }))}
                      placeholder="AUTH-001"
                      className="w-full px-3 py-2 text-xs font-mono bg-[#FAFAF9] border border-stone-200 rounded-lg focus:outline-none focus:bg-white focus:border-[#3730A3]"
                    />
                  </div>
                  <div className="space-y-1">
                    <label htmlFor="tc-prio" className="text-xs font-medium text-zinc-700">
                      Priority
                    </label>
                    <select
                      id="tc-prio"
                      value={caseDraft.priority}
                      onChange={(e) =>
                        setCaseDraft((p) => ({ ...p, priority: e.target.value as SuiteCasePriority }))
                      }
                      className="w-full px-3 py-2 text-xs bg-[#FAFAF9] border border-stone-200 rounded-lg focus:outline-none focus:bg-white focus:border-[#3730A3]"
                    >
                      <option value="P1">P1 (Urgent)</option>
                      <option value="P2">P2 (Standard)</option>
                      <option value="P3">P3 (Low)</option>
                    </select>
                  </div>
                  <div className="space-y-1">
                    <label htmlFor="tc-sev" className="text-xs font-medium text-zinc-700">
                      Severity
                    </label>
                    <select
                      id="tc-sev"
                      value={caseDraft.severity}
                      onChange={(e) =>
                        setCaseDraft((p) => ({ ...p, severity: e.target.value as SuiteCaseSeverity }))
                      }
                      className="w-full px-3 py-2 text-xs bg-[#FAFAF9] border border-stone-200 rounded-lg focus:outline-none focus:bg-white focus:border-[#3730A3]"
                    >
                      <option value="Critical">Critical</option>
                      <option value="High">High</option>
                      <option value="Medium">Medium</option>
                      <option value="Low">Low</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="sm:col-span-2 space-y-1">
                    <label htmlFor="tc-title" className="text-xs font-medium text-zinc-700">
                      Test Title *
                    </label>
                    <input
                      id="tc-title"
                      required
                      value={caseDraft.title}
                      onChange={(e) => setCaseDraft((p) => ({ ...p, title: e.target.value }))}
                      placeholder="Verify login fails with valid email and empty password"
                      className="w-full px-3 py-2 text-xs bg-[#FAFAF9] border border-stone-200 rounded-lg focus:outline-none focus:bg-white focus:border-[#3730A3]"
                    />
                  </div>
                  <div className="space-y-1">
                    <label htmlFor="tc-cat" className="text-xs font-medium text-zinc-700">
                      Coverage Category
                    </label>
                    <select
                      id="tc-cat"
                      value={caseDraft.category}
                      onChange={(e) => setCaseDraft((p) => ({ ...p, category: e.target.value }))}
                      className="w-full px-3 py-2 text-xs bg-[#FAFAF9] border border-stone-200 rounded-lg focus:outline-none focus:bg-white focus:border-[#3730A3]"
                    >
                      {COVERAGE_MATRIX_10.map((cat) => (
                        <option key={cat.id} value={cat.category}>
                          {cat.category}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label htmlFor="tc-pre" className="text-xs font-medium text-zinc-700">
                      Preconditions
                    </label>
                    <textarea
                      id="tc-pre"
                      rows={2}
                      value={caseDraft.preconditions}
                      onChange={(e) => setCaseDraft((p) => ({ ...p, preconditions: e.target.value }))}
                      placeholder="Registered user exists; user is signed out."
                      className="w-full px-3 py-2 text-xs bg-[#FAFAF9] border border-stone-200 rounded-lg focus:outline-none focus:bg-white focus:border-[#3730A3]"
                    />
                  </div>
                  <div className="space-y-1">
                    <label htmlFor="tc-data" className="text-xs font-medium text-zinc-700">
                      Concrete Test Data
                    </label>
                    <textarea
                      id="tc-data"
                      rows={2}
                      value={caseDraft.testData}
                      onChange={(e) => setCaseDraft((p) => ({ ...p, testData: e.target.value }))}
                      placeholder="Email: qa.user@example.com | Password: (empty)"
                      className="w-full px-3 py-2 text-xs font-mono bg-[#FAFAF9] border border-stone-200 rounded-lg focus:outline-none focus:bg-white focus:border-[#3730A3]"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label htmlFor="tc-steps" className="text-xs font-medium text-zinc-700">
                      Test Steps (one action per line)
                    </label>
                    <textarea
                      id="tc-steps"
                      rows={3}
                      value={caseDraft.steps}
                      onChange={(e) => setCaseDraft((p) => ({ ...p, steps: e.target.value }))}
                      placeholder={'1. Open /login\n2. Enter email\n3. Leave password blank\n4. Click Sign In'}
                      className="w-full px-3 py-2 text-xs bg-[#FAFAF9] border border-stone-200 rounded-lg focus:outline-none focus:bg-white focus:border-[#3730A3]"
                    />
                  </div>
                  <div className="space-y-1">
                    <label htmlFor="tc-expected" className="text-xs font-medium text-zinc-700">
                      Expected Result
                    </label>
                    <textarea
                      id="tc-expected"
                      rows={3}
                      value={caseDraft.expectedResult}
                      onChange={(e) => setCaseDraft((p) => ({ ...p, expectedResult: e.target.value }))}
                      placeholder="Inline error 'Password is required' appears; URL remains /login; email input is preserved."
                      className="w-full px-3 py-2 text-xs bg-[#FAFAF9] border border-stone-200 rounded-lg focus:outline-none focus:bg-white focus:border-[#3730A3]"
                    />
                  </div>
                </div>

                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setCaseEditorOpen(false)}
                    className="px-3.5 py-2 text-xs font-medium text-zinc-600 bg-white border border-stone-200 rounded-lg cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={saving}
                    className="px-4 py-2 text-xs font-semibold text-white bg-[#3730A3] hover:bg-[#312E81] rounded-lg disabled:opacity-50 cursor-pointer"
                  >
                    {saving ? 'Saving...' : editingCaseIndex !== null ? 'Update Case' : 'Add Case'}
                  </button>
                </div>
              </form>
            )}

            {/* Test Cases Table / List */}
            <div className="bg-white border border-stone-200 rounded-xl divide-y divide-stone-200">
              <div className="px-4 py-3 flex items-center justify-between">
                <h4 className="font-display text-xs font-semibold text-[#18181B]">
                  Test Cases ({activeSuite.cases.length})
                </h4>
                <span className="text-[11px] font-mono text-zinc-400">Max 150 per suite</span>
              </div>
              {activeSuite.cases.length === 0 ? (
                <div className="p-8 text-center space-y-2">
                  <p className="text-xs font-medium text-[#18181B]">No test cases in this suite yet</p>
                  <p className="text-[11px] text-zinc-500">
                    Click &quot;Add Test Case&quot; or import an existing CSV / Excel file to populate this suite.
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-stone-100">
                  {activeSuite.cases.map((tc, idx) => (
                    <div key={tc.id} className="p-4 space-y-2 hover:bg-stone-50/60 transition-colors">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="space-y-1 min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2 text-[11px] text-zinc-500">
                            <span className="font-mono font-semibold text-[#3730A3]">{tc.testId}</span>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono font-medium text-zinc-700">{tc.priority}</span>
                            <span aria-hidden="true">·</span>
                            <span
                              className={
                                tc.severity === 'Critical' || tc.severity === 'High'
                                  ? 'text-[#DC2626] font-medium'
                                  : 'text-zinc-600'
                              }
                            >
                              {tc.severity}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span className="truncate">{tc.category}</span>
                          </div>
                          <p className="text-xs font-semibold text-[#18181B]">{tc.title}</p>
                        </div>

                        {canEditSuite && (
                          <div className="flex items-center gap-1 shrink-0">
                            {confirmDeleteCaseId === tc.id ? (
                              <>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteCase(tc.id)}
                                  className="px-2 py-1 text-[11px] font-semibold text-white bg-[#DC2626] rounded cursor-pointer"
                                >
                                  Delete
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteCaseId(null)}
                                  className="px-2 py-1 text-[11px] font-medium text-zinc-600 border border-stone-200 rounded cursor-pointer"
                                >
                                  Cancel
                                </button>
                              </>
                            ) : (
                              <>
                                <button
                                  type="button"
                                  onClick={() => openEditCase(tc, idx)}
                                  aria-label={`Edit ${tc.testId}`}
                                  className="p-1.5 text-zinc-400 hover:text-[#3730A3] rounded cursor-pointer"
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteCaseId(tc.id)}
                                  aria-label={`Delete ${tc.testId}`}
                                  className="p-1.5 text-zinc-400 hover:text-[#DC2626] rounded cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </>
                            )}
                          </div>
                        )}
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-[11px] text-zinc-600">
                        {tc.steps && (
                          <div>
                            <span className="font-semibold text-zinc-700">Steps: </span>
                            <span className="whitespace-pre-line">{tc.steps}</span>
                          </div>
                        )}
                        {tc.expectedResult && (
                          <div>
                            <span className="font-semibold text-zinc-700">Expected: </span>
                            <span>{tc.expectedResult}</span>
                          </div>
                        )}
                        {tc.testData && (
                          <div>
                            <span className="font-semibold text-zinc-700">Test Data: </span>
                            <span className="font-mono">{tc.testData}</span>
                          </div>
                        )}
                        {tc.preconditions && (
                          <div>
                            <span className="font-semibold text-zinc-700">Preconditions: </span>
                            <span>{tc.preconditions}</span>
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Senior QA Sign-Off & Review Comments */}
            <div className="bg-white border border-stone-200 rounded-xl p-4 sm:p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="space-y-0.5">
                  <h4 className="font-display text-sm font-semibold text-[#18181B]">
                    Senior QA Sign-Off &amp; Review Comments
                  </h4>
                  <p className="text-[11px] text-zinc-500">
                    Status:{' '}
                    <span className={`font-semibold ${signOffMeta(activeSuite.signOffStatus).className}`}>
                      {signOffMeta(activeSuite.signOffStatus).label}
                    </span>
                    {activeSuite.reviewedBy && (
                      <>
                        {' · '}Reviewed by <span className="text-zinc-700">{activeSuite.reviewedBy}</span>
                        {activeSuite.reviewedAt ? ` on ${formatShortDate(activeSuite.reviewedAt)}` : ''}
                      </>
                    )}
                  </p>
                </div>
                {canSeniorReview && (
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => handleSubmitSeniorReview('approved')}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[36px] text-xs font-semibold text-white bg-[#10B981] hover:bg-[#059669] rounded-lg disabled:opacity-50 cursor-pointer"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>Approve Suite</span>
                    </button>
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => handleSubmitSeniorReview('changes_requested')}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[36px] text-xs font-semibold text-[#DC2626] bg-rose-50 border border-rose-200 hover:bg-rose-100 rounded-lg disabled:opacity-50 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                      <span>Request Changes</span>
                    </button>
                  </div>
                )}
              </div>

              {canSeniorReview && (
                <div className="space-y-2">
                  <label htmlFor="senior-suite-comment" className="text-xs font-medium text-zinc-700">
                    Add Senior QA Review Comment
                  </label>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <textarea
                      id="senior-suite-comment"
                      rows={2}
                      value={commentDraft}
                      onChange={(e) => setCommentDraft(e.target.value)}
                      placeholder="Flag missing boundary/negative cases, state persistence checks, or release blockers..."
                      className="flex-1 px-3 py-2 text-xs bg-[#FAFAF9] border border-stone-200 rounded-lg focus:outline-none focus:bg-white focus:border-[#3730A3]"
                    />
                    <button
                      type="button"
                      disabled={saving || !commentDraft.trim()}
                      onClick={() => handleSubmitSeniorReview(activeSuite.signOffStatus)}
                      className="inline-flex items-center justify-center gap-1.5 px-4 py-2 min-h-[38px] text-xs font-semibold text-white bg-[#3730A3] hover:bg-[#312E81] rounded-lg disabled:opacity-40 cursor-pointer shrink-0 self-end"
                    >
                      <MessageSquarePlus className="w-3.5 h-3.5" />
                      <span>Post Comment</span>
                    </button>
                  </div>
                </div>
              )}

              {activeSuite.seniorComments.length === 0 ? (
                <p className="text-xs text-zinc-500 italic">No Senior QA review comments yet.</p>
              ) : (
                <div className="divide-y divide-stone-100 border border-stone-200 rounded-lg bg-[#FAFAF9]">
                  {activeSuite.seniorComments.map((cmt) => (
                    <div key={cmt.id} className="p-3 space-y-1">
                      <div className="flex items-center justify-between gap-2 text-[11px] text-zinc-500">
                        <span className="font-semibold text-[#18181B]">{cmt.author}</span>
                        <span className="font-mono tabular-nums">{formatShortDate(cmt.createdAt)}</span>
                      </div>
                      <p className="text-xs text-zinc-700 leading-relaxed whitespace-pre-line">{cmt.body}</p>
                    </div>
                  ))}
                </div>
              )}
              {!canSeniorReview && (
                <p className="text-[11px] text-zinc-500 flex items-center gap-1.5">
                  <Check className="w-3.5 h-3.5 text-zinc-400" />
                  Only verified Senior QA Admins can approve suites or post review comments.
                </p>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
