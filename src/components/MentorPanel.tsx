import { useEffect, useRef, useState } from 'react';
import {
  ClipboardCheck,
  FilePlus2,
  FileSpreadsheet,
  Sparkles,
  Database,
  Loader2,
  Copy,
  Check,
  Trash2,
  Plus,
  Maximize2,
  Minimize2,
  Send,
  AlertCircle,
  Download,
  FileText,
  MessageSquarePlus,
  Wand2,
  Code2,
  PanelRightClose,
  PanelRightOpen,
  Upload,
  Video,
  BookOpen,
  Bot,
  X,
} from 'lucide-react';
import type {
  CategoryCoverageItem,
  CoverageAnalysisSummary,
  DevTestCaseExplanation,
  FillTestDataDraft,
  MediaQAAnalysisResult,
  MentorTab,
  QAAgentMessage,
  QAAgentScope,
  QAAgentWorkspaceContext,
  QAReviewResult,
  SavedMediaUploadEntry,
  StagedStoryTestCase,
  StagedSuggestion,
  StoryRequirementAnalysis,
  TraceabilityReport,
  UniquenessReport,
} from '../types/qa';
import {
  exportStoryCasesToCsv,
  exportStoryCasesToPdf,
  exportSuggestionsToCsv,
  exportSuggestionsToPdf,
} from '../lib/exportUtils';
import { MediaAutomationTab } from './MediaAutomationTab';
import { PlaywrightDocsTab } from './PlaywrightDocsTab';
import { QAAgentTab } from './QAAgentTab';

interface MentorPanelProps {
  activeTab: MentorTab;
  onTabChange: (tab: MentorTab) => void;
  isExpanded: boolean;
  onToggleExpand: () => void;
  isMinimized: boolean;
  onToggleMinimize: () => void;
  onOpenSidebar?: () => void;
  activeSheetTitle: string | null;
  selectedRowCount: number;
  activeRowIndex: number | null;
  // Review state
  reviewResult: QAReviewResult | null;
  isReviewLoading: boolean;
  reviewError: string | null;
  onRunReview: () => void;
  // Suggestions staging state
  stagedSuggestions: StagedSuggestion[];
  suggestCoverageSummary: CoverageAnalysisSummary | null;
  existingRowCount: number;
  isSuggestLoading: boolean;
  suggestError: string | null;
  onRunSuggest: () => void;
  onUpdateSuggestion: (localId: string, patch: Partial<StagedSuggestion>) => void;
  onRemoveSuggestion: (localId: string) => void;
  onAddBlankSuggestion: () => void;
  onToggleAllSuggestions: (selected: boolean) => void;
  onCommitSuggestions: () => void;
  // Fill Test Data state
  fillDraft: FillTestDataDraft | null;
  isFillLoading: boolean;
  fillError: string | null;
  onRunFillTestData: () => void;
  onUpdateFillDraftText: (text: string) => void;
  onCommitFillTestData: () => void;
  // User Story test case generation state
  storyCases: StagedStoryTestCase[];
  storyAnalysis?: StoryRequirementAnalysis | null;
  storyTraceability?: TraceabilityReport | null;
  storyUniqueness?: UniquenessReport | null;
  isStoryLoading: boolean;
  storyError: string | null;
  isStorySuggesting: boolean;
  storySuggestionNote: string | null;
  defaultIdPrefix: string;
  defaultStartNumber: number;
  onGenerateFromStory: (params: {
    userStory: string;
    acceptanceCriteria: string;
    regressionScope?: string;
    moduleName: string;
    idPrefix: string;
    startNumber: number;
    coverageAreas: string[];
    countMode: 'auto' | 'custom';
    count?: number;
    files?: File[];
  }) => void;
  onApplyStorySuggestion: (params: {
    userStory: string;
    acceptanceCriteria: string;
    moduleName: string;
    idPrefix: string;
    userSuggestion: string;
    mode: 'append' | 'refine';
  }) => void;
  onUpdateStoryCase: (localId: string, patch: Partial<StagedStoryTestCase>) => void;
  onRemoveStoryCase: (localId: string) => void;
  onAddBlankStoryCase: () => void;
  onToggleAllStoryCases: (selected: boolean) => void;
  onCommitStoryCases: (
    destination: 'active' | 'new_tab' | 'new_sheet',
    customTabTitle: string,
    newSpreadsheetTitle?: string
  ) => void;
  onPolishStagedActualResult: (
    source: 'story' | 'dev' | 'media',
    tc: StagedStoryTestCase
  ) => Promise<void>;
  // Developer Handoff (Explain Dev Test Case & Description) state
  devExplanation: DevTestCaseExplanation | null;
  isDevLoading: boolean;
  devError: string | null;
  onExplainDevTestCase: (params: {
    devTestCase: string;
    devDescription: string;
    moduleName: string;
    idPrefix: string;
    startNumber: number;
  }) => void;
  onUpdateDevCase: (localId: string, patch: Partial<StagedStoryTestCase>) => void;
  onRemoveDevCase: (localId: string) => void;
  onAddBlankDevCase: () => void;
  onToggleAllDevCases: (selected: boolean) => void;
  onCommitDevCases: (
    destination: 'active' | 'new_tab' | 'new_sheet',
    customTabTitle: string,
    newSpreadsheetTitle?: string
  ) => void;
  // Media QA & Playwright Automation state
  mediaResult: MediaQAAnalysisResult | null;
  isMediaLoading: boolean;
  mediaError: string | null;
  isRegeneratingSpec: boolean;
  savedSpecPath: string | null;
  onAnalyzeMedia: (params: {
    files: File[];
    moduleName: string;
    targetUrl: string;
    notes: string;
    idPrefix: string;
    startNumber: number;
  }) => void;
  onUpdateMediaCase: (localId: string, patch: Partial<StagedStoryTestCase>) => void;
  onRemoveMediaCase: (localId: string) => void;
  onAddBlankMediaCase: () => void;
  onToggleAllMediaCases: (selected: boolean) => void;
  onCommitMediaCases: (
    destination: 'active' | 'new_tab' | 'new_sheet',
    customTabTitle: string,
    newSpreadsheetTitle?: string
  ) => void;
  onUpdatePlaywrightSpec: (code: string, fileName?: string) => void;
  onRegeneratePlaywright: (params: { moduleName: string; targetUrl: string }) => void;
  onSavePlaywrightSpec: (fileName: string, code: string) => Promise<void>;
  uploadedMediaHistory?: SavedMediaUploadEntry[];
  activeMediaUploadId?: string | null;
  onSelectSavedUpload?: (entry: SavedMediaUploadEntry) => void;
  onDeleteSavedUpload?: (id: string) => void;
  // Interactive Playwright & QA AI Agent state
  agentMessages: QAAgentMessage[];
  onAgentMessagesChange: (updater: (prev: QAAgentMessage[]) => QAAgentMessage[]) => void;
  agentWorkspaceContext: QAAgentWorkspaceContext;
  agentPrefill?: { text: string; scope?: QAAgentScope; autoSend?: boolean; nonce: number } | null;
  onConsumeAgentPrefill?: () => void;
  onAskAgentFromDocs?: (prompt: string, docTitle?: string, docUrl?: string) => void;
  onAskAgentAboutCase?: (prompt: string, scope?: QAAgentScope, autoSend?: boolean) => void;
}

const CORE_COVERAGE_DEFAULTS = [
  'Functional Testing',
  'UI Testing',
  'Positive Testing',
  'Negative Testing',
  'Validation Testing',
  'Boundary Value Testing',
  'Edge Case Testing',
  'Security Testing',
  'Regression Testing',
  'Integration Testing',
  'Compatibility Testing',
  'Error Handling Testing',
];

const COVERAGE_OPTIONS = [
  ...CORE_COVERAGE_DEFAULTS,
  'Data & Audit Testing',
  'Accessibility (WCAG 2.2 AA)',
  'Performance (Core Web Vitals)',
  'Localization & Timezones',
];

const COVERAGE_KEYWORDS: Array<{ category: string; pattern: RegExp }> = [
  { category: 'Functional Testing', pattern: /functional|workflow|basic|lifecycle|approve|submit|end[- ]to[- ]end/i },
  { category: 'UI Testing', pattern: /\bui\b|layout|slider|scroll|modal|button|tab|loading|empty state|responsive|visibility|scan next|focus/i },
  { category: 'Positive Testing', pattern: /positive|happy path|valid|success/i },
  { category: 'Negative Testing', pattern: /negative|invalid|reject|denied|forbidden|unauthor|disabled|cancelled|expired|tamper|third scan/i },
  { category: 'Validation Testing', pattern: /validation|format|required|decimal|negative number|whole number|remark limit|character/i },
  { category: 'Boundary Value Testing', pattern: /boundary|bva|limit|min|max|zero|exact|grace|1000|1001|threshold/i },
  { category: 'Edge Case Testing', pattern: /edge|race|concurren|stale|double|duplicate|multi[- ]tab|two[- ]tab|unusual|timezone|leak/i },
  { category: 'Security Testing', pattern: /security|rbac|role|permission|idor|bola|token|encrypt|sign|scope|revok|xss|sql|audit|kibana/i },
  { category: 'Regression Testing', pattern: /regression|existing|unchanged|other settings|meal qr|legacy|backward|unaffected/i },
  { category: 'Integration Testing', pattern: /integration|camera|scanner|upload|mobile app|api|database|db|webhook|kibana|third[- ]party/i },
  { category: 'Compatibility Testing', pattern: /compat|browser|chrome|safari|firefox|ios|android|mobile|device|viewport/i },
  { category: 'Error Handling Testing', pattern: /error handling|network|offline|timeout|500|server error|permission denied|camera denial|recover|retry/i },
];

function computeLiveCoverageReport(cases: StagedStoryTestCase[]): CategoryCoverageItem[] {
  const counts = new Map<string, number>();
  for (const cat of CORE_COVERAGE_DEFAULTS) counts.set(cat, 0);

  for (const tc of cases) {
    const matched = new Set<string>();
    const rawCats = (tc.categories || []).map((c) => c.toLowerCase());
    const primary = (tc.category || '').toLowerCase();
    const text = `${tc.section} ${tc.description} ${tc.expected_result} ${primary} ${rawCats.join(' ')}`;

    for (const std of CORE_COVERAGE_DEFAULTS) {
      const stdLower = std.toLowerCase();
      const root = stdLower.replace(' testing', '');
      if (rawCats.some((c) => c.includes(root) || stdLower.includes(c)) || primary.includes(root)) {
        matched.add(std);
      }
    }
    if (matched.size === 0) {
      for (const rule of COVERAGE_KEYWORDS) {
        if (rule.pattern.test(text)) matched.add(rule.category);
      }
    }
    for (const m of matched) {
      counts.set(m, (counts.get(m) || 0) + 1);
    }
  }

  return CORE_COVERAGE_DEFAULTS.map((category) => {
    const count = counts.get(category) || 0;
    return {
      category,
      count,
      status: count >= 2 ? 'covered' : count === 1 ? 'partial' : 'missing',
    };
  });
}

function SeverityLabel({ severity }: { severity: string }) {
  const s = severity.toLowerCase();
  if (s === 'high') {
    return <span className="text-[11px] font-semibold text-[#EF4444]">High severity</span>;
  }
  if (s === 'medium') {
    return <span className="text-[11px] font-semibold text-[#F59E0B]">Medium severity</span>;
  }
  return <span className="text-[11px] font-medium text-zinc-500">Low severity</span>;
}

function ScoreCell({ label, value }: { label: string; value: number }) {
  const clamped = Math.max(0, Math.min(10, Math.round(value || 0)));
  const color =
    clamped >= 8
      ? 'text-[#10B981]'
      : clamped >= 5
      ? 'text-[#F59E0B]'
      : 'text-[#EF4444]';

  return (
    <div className="px-3.5 py-3 bg-[#FAFAF9] border border-stone-200 rounded-lg">
      <div className="text-[11px] text-zinc-500">{label}</div>
      <div className={`mt-1 font-mono text-xl font-semibold tabular-nums ${color}`}>
        {clamped}
        <span className="text-xs font-normal text-zinc-400">/10</span>
      </div>
    </div>
  );
}

export function MentorPanel({
  activeTab,
  onTabChange,
  isExpanded,
  onToggleExpand,
  isMinimized,
  onToggleMinimize,
  onOpenSidebar,
  activeSheetTitle,
  selectedRowCount,
  activeRowIndex,
  reviewResult,
  isReviewLoading,
  reviewError,
  onRunReview,
  stagedSuggestions,
  suggestCoverageSummary,
  existingRowCount,
  isSuggestLoading,
  suggestError,
  onRunSuggest,
  onUpdateSuggestion,
  onRemoveSuggestion,
  onAddBlankSuggestion,
  onToggleAllSuggestions,
  onCommitSuggestions,
  fillDraft,
  isFillLoading,
  fillError,
  onRunFillTestData,
  onUpdateFillDraftText,
  onCommitFillTestData,
  storyCases,
  storyAnalysis = null,
  storyTraceability = null,
  storyUniqueness = null,
  isStoryLoading,
  storyError,
  isStorySuggesting,
  storySuggestionNote,
  defaultIdPrefix,
  defaultStartNumber,
  onGenerateFromStory,
  onApplyStorySuggestion,
  onUpdateStoryCase,
  onRemoveStoryCase,
  onAddBlankStoryCase,
  onToggleAllStoryCases,
  onCommitStoryCases,
  onPolishStagedActualResult,
  devExplanation,
  isDevLoading,
  devError,
  onExplainDevTestCase,
  onUpdateDevCase,
  onRemoveDevCase,
  onAddBlankDevCase,
  onToggleAllDevCases,
  onCommitDevCases,
  mediaResult,
  isMediaLoading,
  mediaError,
  isRegeneratingSpec,
  savedSpecPath,
  onAnalyzeMedia,
  onUpdateMediaCase,
  onRemoveMediaCase,
  onAddBlankMediaCase,
  onToggleAllMediaCases,
  onCommitMediaCases,
  onUpdatePlaywrightSpec,
  onRegeneratePlaywright,
  onSavePlaywrightSpec,
  uploadedMediaHistory = [],
  activeMediaUploadId = null,
  onSelectSavedUpload,
  onDeleteSavedUpload,
  agentMessages,
  onAgentMessagesChange,
  agentWorkspaceContext,
  agentPrefill = null,
  onConsumeAgentPrefill,
  onAskAgentFromDocs,
  onAskAgentAboutCase,
}: MentorPanelProps) {
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [polishingLocalId, setPolishingLocalId] = useState<string | null>(null);

  // User Story Form local state
  const storyFileInputRef = useRef<HTMLInputElement | null>(null);
  const [storyFiles, setStoryFiles] = useState<File[]>([]);
  const [storyFileNotice, setStoryFileNotice] = useState<string | null>(null);
  const [userStory, setUserStory] = useState('');
  const [acceptanceCriteria, setAcceptanceCriteria] = useState('');
  const [regressionScope, setRegressionScope] = useState('');
  const [moduleName, setModuleName] = useState('');
  const [idPrefixOverride, setIdPrefixOverride] = useState<string | null>(null);
  const [startNumOverride, setStartNumOverride] = useState<number | null>(null);
  const [coverageAreas, setCoverageAreas] = useState<string[]>([
    ...CORE_COVERAGE_DEFAULTS,
  ]);
  const [countMode, setCountMode] = useState<'auto' | 'custom'>('auto');
  const [customCount, setCustomCount] = useState(10);
  const [postSuggestionInput, setPostSuggestionInput] = useState('');
  const [storyDestination, setStoryDestination] = useState<'active' | 'new_tab' | 'new_sheet'>('active');
  const [newTabTitle, setNewTabTitle] = useState('User_Story_Test_Cases');
  const [newStorySheetTitle, setNewStorySheetTitle] = useState('');

  const addStoryDocuments = (incoming: FileList | File[]) => {
    setStoryFileNotice(null);
    const list = Array.from(incoming);
    if (list.length === 0) return;

    const accepted: File[] = [];
    const errors: string[] = [];
    const maxBytes = 25 * 1024 * 1024;

    for (const file of list) {
      if (storyFiles.length + accepted.length >= 5) {
        errors.push('Maximum 5 PDF/Excel files can be attached at once.');
        break;
      }
      const lower = file.name.toLowerCase();
      const mime = (file.type || '').toLowerCase();
      const isValid =
        lower.endsWith('.pdf') ||
        lower.endsWith('.xlsx') ||
        lower.endsWith('.xls') ||
        lower.endsWith('.csv') ||
        mime === 'application/pdf' ||
        mime === 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' ||
        mime === 'application/vnd.ms-excel' ||
        mime === 'text/csv';

      if (!isValid) {
        errors.push(`"${file.name}" skipped (upload PDF, XLSX, XLS, or CSV).`);
        continue;
      }
      if (file.size > maxBytes) {
        errors.push(`"${file.name}" exceeds the 25 MB limit.`);
        continue;
      }
      accepted.push(file);
    }

    if (accepted.length > 0) {
      setStoryFiles((prev) => [...prev, ...accepted]);
    }
    if (errors.length > 0) {
      setStoryFileNotice(errors.join(' '));
    }
  };

  // Developer Handoff local state
  const [devTestCaseInput, setDevTestCaseInput] = useState('');
  const [devDescriptionInput, setDevDescriptionInput] = useState('');
  const [devModuleName, setDevModuleName] = useState('');
  const [devDestination, setDevDestination] = useState<'active' | 'new_tab' | 'new_sheet'>('active');
  const [devTabTitle, setDevTabTitle] = useState('Dev_Handoff_Test_Cases');
  const [newDevSheetTitle, setNewDevSheetTitle] = useState('');

  const effectiveStoryDestination: 'active' | 'new_tab' | 'new_sheet' = activeSheetTitle
    ? storyDestination
    : 'new_sheet';
  const effectiveDevDestination: 'active' | 'new_tab' | 'new_sheet' = activeSheetTitle
    ? devDestination
    : 'new_sheet';

  // Missing Scenarios filter state
  const [suggestionTypeFilter, setSuggestionTypeFilter] = useState<'all' | 'negative' | 'positive'>('all');

  // Sync inferred ID prefix & start number when switching active spreadsheet tabs
  useEffect(() => {
    setIdPrefixOverride(null);
    setStartNumOverride(null);
  }, [activeSheetTitle]);

  const effectivePrefix = idPrefixOverride ?? defaultIdPrefix;
  const effectiveStartNum = startNumOverride ?? defaultStartNumber;

  const selectedSuggestionCount = stagedSuggestions.filter((s) => s.selected).length;
  const stagedNegativeCount = stagedSuggestions.filter((s) => s.case_type === 'negative').length;
  const stagedPositiveCount = stagedSuggestions.filter((s) => s.case_type === 'positive').length;
  const filteredSuggestions = stagedSuggestions.filter((s) =>
    suggestionTypeFilter === 'all' ? true : s.case_type === suggestionTypeFilter
  );

  // Coverage stats math (live updates as scenarios are selected, deselected, added, or reclassified)
  const hasCoverageData = stagedSuggestions.length > 0 || suggestCoverageSummary !== null;
  const baseCoveragePct = suggestCoverageSummary
    ? Math.max(0, Math.min(100, Math.round(suggestCoverageSummary.estimatedCoveragePercent)))
    : stagedSuggestions.length > 0
    ? Math.round((existingRowCount / Math.max(1, existingRowCount + stagedSuggestions.length)) * 100)
    : 0;
  const addedCoveragePct =
    hasCoverageData && stagedSuggestions.length > 0
      ? Math.round(((100 - baseCoveragePct) * selectedSuggestionCount) / stagedSuggestions.length)
      : 0;
  const projectedCoveragePct = hasCoverageData
    ? Math.min(100, baseCoveragePct + addedCoveragePct)
    : 0;
  const coverageStatusLabel = !hasCoverageData
    ? 'Pending analysis'
    : projectedCoveragePct >= 80
    ? 'Strong'
    : projectedCoveragePct >= 50
    ? 'Moderate'
    : 'Needs coverage';
  const coverageStatusColor = !hasCoverageData
    ? 'text-zinc-500'
    : projectedCoveragePct >= 80
    ? 'text-[#10B981]'
    : projectedCoveragePct >= 50
    ? 'text-[#F59E0B]'
    : 'text-[#EF4444]';

  const existingNegCount = suggestCoverageSummary?.existingNegativeCount ?? 0;
  const existingPosCount = suggestCoverageSummary?.existingPositiveCount ?? 0;
  const totalNegCount = existingNegCount + stagedNegativeCount;
  const totalPosCount = existingPosCount + stagedPositiveCount;
  const totalCombinedCases = totalNegCount + totalPosCount;
  const negSharePct =
    totalCombinedCases > 0 ? Math.round((totalNegCount / totalCombinedCases) * 100) : 0;
  const posSharePct = totalCombinedCases > 0 ? 100 - negSharePct : 0;

  const selectedStoryCount = storyCases.filter((c) => c.selected).length;
  const liveCoverageReport = computeLiveCoverageReport(storyCases);
  const coveredDimCount = liveCoverageReport.filter((c) => c.count > 0).length;
  const missingDims = liveCoverageReport.filter((c) => c.count === 0).map((c) => c.category);
  const automatableCount = storyCases.filter((c) => c.execution_mode === 'automatable').length;
  const manualCount = storyCases.length - automatableCount;

  // Live traceability recomputation from Stage 1 BR-XX & REG-XX lists + current storyCases
  const liveTraceability: TraceabilityReport | null = (() => {
    const rules = storyAnalysis?.businessRules || [];
    const regItems = storyAnalysis?.regressionItems || [];
    if (rules.length === 0 && regItems.length === 0) return storyTraceability;
    const refsPresent = new Set<string>();
    for (const tc of storyCases) {
      for (const r of tc.rule_refs || []) {
        const clean = String(r || '').trim().toUpperCase();
        if (clean) refsPresent.add(clean);
      }
    }
    const uncoveredRuleIds = rules
      .filter((r) => !refsPresent.has(r.id.toUpperCase()))
      .map((r) => r.id.toUpperCase());
    const uncoveredRegressionIds = regItems
      .filter((r) => !refsPresent.has(r.id.toUpperCase()))
      .map((r) => r.id.toUpperCase());
    return {
      totalRules: rules.length,
      coveredRules: rules.length - uncoveredRuleIds.length,
      uncoveredRuleIds,
      totalRegressionItems: regItems.length,
      coveredRegressionItems: regItems.length - uncoveredRegressionIds.length,
      uncoveredRegressionIds,
    };
  })();
  const missingRuleIds = liveTraceability?.uncoveredRuleIds || [];
  const missingRegIds = liveTraceability?.uncoveredRegressionIds || [];
  const devCases = devExplanation?.testCases || [];
  const selectedDevCount = devCases.filter((c) => c.selected).length;

  const handleCopyRewrite = (id: string, text: string) => {
    navigator.clipboard.writeText(text).catch(() => {});
    setCopiedId(id);
    setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1800);
  };

  const handleInlinePolishActual = async (
    source: 'story' | 'dev',
    tc: StagedStoryTestCase
  ) => {
    if (!tc.actual_result.trim()) return;
    setPolishingLocalId(tc.localId);
    try {
      await onPolishStagedActualResult(source, tc);
    } finally {
      setPolishingLocalId((prev) => (prev === tc.localId ? null : prev));
    }
  };

  const toggleCoverage = (area: string) => {
    setCoverageAreas((prev) =>
      prev.includes(area) ? prev.filter((a) => a !== area) : [...prev, area]
    );
  };

  const tabs: Array<{ id: MentorTab; label: string; icon: typeof ClipboardCheck; count?: number }> = [
    { id: 'agent', label: 'AI Agent', icon: Bot, count: agentMessages.length || undefined },
    { id: 'review', label: 'Review', icon: ClipboardCheck },
    { id: 'story', label: 'Story', icon: FilePlus2, count: storyCases.length || undefined },
    {
      id: 'media',
      label: 'Media & E2E',
      icon: Video,
      count: mediaResult?.testCases.length || undefined,
    },
    { id: 'pwdocs', label: 'PW Docs', icon: BookOpen },
    { id: 'devhandoff', label: 'Dev Notes', icon: Code2, count: devCases.length || undefined },
    {
      id: 'suggestions',
      label: 'Missing',
      icon: Sparkles,
      count: stagedSuggestions.length || undefined,
    },
    { id: 'testdata', label: 'Data', icon: Database },
  ];

  if (isMinimized) {
    return (
      <section
        aria-label="QA AI Mentor Panel"
        className="hidden lg:flex w-12 shrink-0 bg-white border-l border-stone-200 flex-col items-center py-3 gap-1.5 h-full overflow-hidden transition-[width] duration-200"
      >
        <button
          type="button"
          onClick={onToggleMinimize}
          title="Restore QA AI Mentor panel"
          aria-label="Restore QA AI Mentor panel"
          className="p-2 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-md transition-colors cursor-pointer"
        >
          <PanelRightOpen className="w-4 h-4" />
        </button>

        <div className="w-6 h-px bg-slate-200 my-1" />

        <div className="flex flex-col items-center gap-1">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  onTabChange(tab.id);
                  onToggleMinimize();
                }}
                title={`Open ${tab.label}`}
                aria-label={`Open ${tab.label}`}
                className={`relative p-2 rounded-md transition-colors cursor-pointer ${
                  active
                    ? 'bg-slate-100 text-slate-900'
                    : 'text-slate-500 hover:text-slate-900 hover:bg-slate-100'
                }`}
              >
                <Icon className="w-4 h-4" />
                {tab.count !== undefined && (
                  <span className="absolute -top-0.5 -right-0.5 min-w-[14px] h-[14px] px-0.5 rounded bg-[#3730A3] text-white font-mono text-[9px] font-semibold leading-[14px] text-center tabular-nums">
                    {tab.count}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </section>
    );
  }

  return (
    <section
      aria-label="QA AI Mentor Panel"
      className={`fixed inset-x-0 top-12 bottom-[54px] md:top-14 md:bottom-0 z-30 w-full lg:static lg:inset-auto lg:z-auto ${
        isExpanded ? 'lg:w-[720px]' : 'lg:w-[460px]'
      } shrink-0 bg-white lg:border-l border-stone-200 flex flex-col lg:h-full overflow-hidden transition-[width] duration-200`}
    >
      {/* Panel Header + Full Wrapped Navigation (all 7 tools visible, zero horizontal scrollbar) */}
      <div className="px-3 sm:px-4 pt-2.5 pb-2.5 border-b border-stone-200 space-y-2 bg-[#FAFAF9] shrink-0">
        <div className="flex items-center justify-between gap-2">
          <span className="font-display text-xs font-semibold text-[#18181B] tracking-tight">
            QA AI Mentor Tools
          </span>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={onToggleExpand}
              title={isExpanded ? 'Compact panel width' : 'Expand staging panel'}
              aria-label={isExpanded ? 'Compact panel width' : 'Expand staging panel'}
              className="hidden lg:inline-flex p-1.5 text-zinc-500 hover:text-[#18181B] rounded-md hover:bg-stone-200/70 transition-colors cursor-pointer shrink-0"
            >
              {isExpanded ? (
                <Minimize2 className="w-3.5 h-3.5" />
              ) : (
                <Maximize2 className="w-3.5 h-3.5" />
              )}
            </button>

            <button
              type="button"
              onClick={onToggleMinimize}
              title="Minimize panel"
              aria-label="Minimize QA AI Mentor panel"
              className="min-h-[36px] min-w-[36px] lg:min-h-0 lg:min-w-0 p-1.5 inline-flex items-center justify-center text-zinc-500 hover:text-[#18181B] rounded-md hover:bg-stone-200/70 transition-colors cursor-pointer shrink-0"
            >
              <PanelRightClose className="w-4 h-4 lg:w-3.5 lg:h-3.5" />
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1 p-1 bg-stone-200/70 rounded-lg">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => onTabChange(tab.id)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-white text-[#3730A3] shadow-xs font-semibold'
                    : 'text-zinc-600 hover:text-[#18181B] hover:bg-white/60'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span>{tab.label}</span>
                {tab.count !== undefined && (
                  <span className="font-mono text-[10px] text-[#F97316] font-semibold tabular-nums">
                    {tab.count}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Panel Content */}
      <div className="flex-1 overflow-y-auto p-4 sm:p-5">
        {/* ================= TAB 0: INTERACTIVE PLAYWRIGHT & QA AI AGENT ================= */}
        {activeTab === 'agent' && (
          <QAAgentTab
            messages={agentMessages}
            onMessagesChange={onAgentMessagesChange}
            workspaceContext={agentWorkspaceContext}
            prefillPrompt={agentPrefill}
            onConsumePrefill={onConsumeAgentPrefill}
          />
        )}

        {/* ================= TAB 1: SENIOR QA REVIEW ================= */}
        {activeTab === 'review' && (
          <div className="space-y-6">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="font-display text-base font-semibold text-slate-900">
                  Senior QA Row Review
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  {selectedRowCount > 0
                    ? `${selectedRowCount} row${selectedRowCount === 1 ? '' : 's'} selected in ${activeSheetTitle || 'sheet'}`
                    : 'Check one or more test case rows in the grid to review.'}
                </p>
              </div>
              <button
                type="button"
                onClick={onRunReview}
                disabled={selectedRowCount === 0 || isReviewLoading}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#3730A3] rounded-md hover:bg-[#312E81] transition-colors cursor-pointer disabled:opacity-40 whitespace-nowrap shrink-0"
              >
                {isReviewLoading ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Reviewing...</span>
                  </>
                ) : (
                  <span>Run Review</span>
                )}
              </button>
            </div>

            {reviewError && (
              <div className="flex items-start gap-2 p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
                <span>{reviewError}</span>
              </div>
            )}

            {isReviewLoading && (
              <div className="space-y-3 py-4">
                <div className="grid grid-cols-3 gap-3">
                  {[0, 1, 2].map((i) => (
                    <div key={i} className="h-16 bg-slate-100 rounded-lg animate-pulse" />
                  ))}
                </div>
                <div className="h-24 bg-slate-100 rounded-lg animate-pulse" />
                <div className="h-32 bg-slate-100 rounded-lg animate-pulse" />
              </div>
            )}

            {!isReviewLoading && !reviewResult && !reviewError && (
              <div className="border border-slate-200 rounded-lg p-5 bg-slate-50/70 space-y-2">
                <p className="text-xs font-medium text-slate-800">
                  How Senior QA Review works
                </p>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Check rows in the test case table and click <strong className="font-medium text-slate-900">Review Selected</strong>. You will receive 10-point scores for Clarity, Readability, and Senior QA Quality, specific copy-paste or logic gaps, rewritten improvements, and practical mentoring tips.
                </p>
              </div>
            )}

            {!isReviewLoading && reviewResult && (
              <div className="space-y-6">
                {/* Scores */}
                <div className="grid grid-cols-3 gap-3">
                  <ScoreCell label="Clarity" value={reviewResult.scores.clarity} />
                  <ScoreCell label="Readability" value={reviewResult.scores.readability} />
                  <ScoreCell label="Senior QA Quality" value={reviewResult.scores.seniorQuality} />
                </div>

                {/* Summary */}
                <div className="space-y-1.5">
                  <h3 className="font-display text-xs font-semibold text-slate-900">
                    Executive Summary
                  </h3>
                  <p className="text-xs text-slate-700 leading-relaxed">
                    {reviewResult.summary}
                  </p>
                </div>

                {/* Bugs & Gaps */}
                <div className="space-y-2.5">
                  <h3 className="font-display text-xs font-semibold text-slate-900">
                    Bugs & Quality Gaps ({reviewResult.issues.length})
                  </h3>
                  {reviewResult.issues.length === 0 ? (
                    <p className="text-xs text-emerald-700">
                      No major gaps detected in the selected rows.
                    </p>
                  ) : (
                    <div className="divide-y divide-slate-200 border border-slate-200 rounded-lg bg-white">
                      {reviewResult.issues.map((issue, i) => (
                        <div key={i} className="p-3.5 space-y-1">
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <span className="font-mono font-medium text-slate-900">
                              {issue.rowRef} · {issue.category}
                            </span>
                            <SeverityLabel severity={issue.severity} />
                          </div>
                          <p className="text-xs text-slate-600 leading-relaxed">
                            {issue.detail}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Rewritten Improvements */}
                {reviewResult.rewrites.length > 0 && (
                  <div className="space-y-2.5">
                    <h3 className="font-display text-xs font-semibold text-slate-900">
                      Concrete Rewritten Improvements ({reviewResult.rewrites.length})
                    </h3>
                    <div className="space-y-3">
                      {reviewResult.rewrites.map((rw, i) => {
                        const copyText = `Test ID: ${rw.testId}\nDescription: ${rw.improvedDescription}\nProcedure:\n${rw.improvedProcedure}\nTest Data:\n${rw.improvedTestData}\nExpected Result: ${rw.improvedExpectedResult}`;
                        const key = `rw-${i}`;
                        return (
                          <div
                            key={key}
                            className="border border-slate-200 rounded-lg p-4 space-y-2.5 bg-white"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-mono text-xs font-semibold text-slate-900">
                                {rw.testId}
                              </span>
                              <button
                                type="button"
                                onClick={() => handleCopyRewrite(key, copyText)}
                                className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
                              >
                                {copiedId === key ? (
                                  <>
                                    <Check className="w-3 h-3 text-emerald-600" />
                                    <span className="text-emerald-700">Copied</span>
                                  </>
                                ) : (
                                  <>
                                    <Copy className="w-3 h-3" />
                                    <span>Copy rewrite</span>
                                  </>
                                )}
                              </button>
                            </div>
                            <p className="text-[11px] text-slate-500">{rw.originalSummary}</p>
                            <div className="space-y-2 pt-1 text-xs">
                              <div>
                                <span className="font-medium text-slate-700">Description: </span>
                                <span className="text-slate-800">{rw.improvedDescription}</span>
                              </div>
                              <div>
                                <div className="font-medium text-slate-700">Procedure:</div>
                                <div className="whitespace-pre-wrap text-slate-700 mt-0.5 pl-2 border-l border-slate-200">
                                  {rw.improvedProcedure}
                                </div>
                              </div>
                              <div>
                                <div className="font-medium text-slate-700">Test Data:</div>
                                <div className="whitespace-pre-wrap font-mono text-[11px] text-slate-800 bg-slate-50 p-2 rounded mt-0.5">
                                  {rw.improvedTestData}
                                </div>
                              </div>
                              <div>
                                <span className="font-medium text-slate-700">Expected Result: </span>
                                <span className="text-slate-800">{rw.improvedExpectedResult}</span>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Senior QA Mentor Tips (Warm Coral #F97316 coaching accent) */}
                {reviewResult.mentorTips.length > 0 && (
                  <div className="space-y-2">
                    <h3 className="font-display text-xs font-semibold text-[#18181B]">
                      Senior QA Learning Tips
                    </h3>
                    <ul className="space-y-2 border border-[#F97316]/30 bg-[#FFF7ED] rounded-lg p-4">
                      {reviewResult.mentorTips.map((tip, i) => (
                        <li key={i} className="text-xs text-[#18181B] leading-relaxed flex gap-2">
                          <span className="font-mono text-[#F97316] font-semibold shrink-0">
                            0{i + 1}.
                          </span>
                          <span>{tip}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* ================= TAB 2: CREATE TEST CASES FROM USER STORY ================= */}
        {activeTab === 'story' && (
          <div className="space-y-5">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900">
                Create Test Cases from Story, PDF or Excel
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Paste a user story or upload requirement PDF / Excel files to draft, edit, export, or sync executable test cases.
              </p>
            </div>

            {/* User Story & Document Input Form */}
            <div className="space-y-3 border border-slate-200 rounded-lg p-4 bg-slate-50/60">
              {/* Upload Requirement PDF / Excel */}
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-medium text-slate-700">
                    Upload PDF or Excel / CSV <span className="text-slate-400 font-normal">(optional)</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => storyFileInputRef.current?.click()}
                    disabled={isStoryLoading}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-semibold text-[#3730A3] bg-[#EEF2FF] border border-[#3730A3]/20 rounded-md hover:bg-[#3730A3]/15 transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>Upload PDF / Excel</span>
                  </button>
                  <input
                    ref={storyFileInputRef}
                    type="file"
                    multiple
                    accept=".pdf,.xlsx,.xls,.csv,application/pdf,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel,text/csv"
                    onChange={(e) => {
                      if (e.target.files?.length) {
                        addStoryDocuments(e.target.files);
                      }
                      e.target.value = '';
                    }}
                    className="hidden"
                  />
                </div>

                {storyFileNotice && (
                  <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded px-2.5 py-1.5">
                    {storyFileNotice}
                  </p>
                )}

                {storyFiles.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {storyFiles.map((file, idx) => {
                      const isPdf = file.name.toLowerCase().endsWith('.pdf');
                      return (
                        <div
                          key={`${file.name}-${idx}`}
                          className="inline-flex items-center gap-1.5 max-w-full px-2.5 py-1 bg-white border border-stone-200 rounded-md text-[11px] text-[#18181B]"
                        >
                          {isPdf ? (
                            <FileText className="w-3.5 h-3.5 text-[#EF4444] shrink-0" />
                          ) : (
                            <FileSpreadsheet className="w-3.5 h-3.5 text-[#10B981] shrink-0" />
                          )}
                          <span className="truncate max-w-[180px] font-medium">{file.name}</span>
                          <span className="font-mono text-[10px] text-zinc-400 shrink-0">
                            {file.size < 1024 * 1024
                              ? `${Math.max(1, Math.round(file.size / 1024))} KB`
                              : `${(file.size / (1024 * 1024)).toFixed(1)} MB`}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              setStoryFiles((prev) => prev.filter((_, i) => i !== idx))
                            }
                            aria-label={`Remove ${file.name}`}
                            className="text-zinc-400 hover:text-[#EF4444] cursor-pointer shrink-0"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="space-y-1">
                <label htmlFor="story-input" className="block text-xs font-medium text-slate-700">
                  User Story {storyFiles.length > 0 && <span className="text-slate-400 font-normal">(optional when files attached)</span>}
                </label>
                <textarea
                  id="story-input"
                  rows={4}
                  value={userStory}
                  onChange={(e) => setUserStory(e.target.value)}
                  placeholder="As a faculty coordinator, I want to publish semester exam timetables with clash detection so that students and invigilators never get double-booked..."
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-md text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-slate-400 leading-relaxed"
                />
              </div>

              <div className="space-y-1">
                <label htmlFor="ac-input" className="block text-xs font-medium text-slate-700">
                  Acceptance Criteria & Business Rules (Optional)
                </label>
                <textarea
                  id="ac-input"
                  rows={3}
                  value={acceptanceCriteria}
                  onChange={(e) => setAcceptanceCriteria(e.target.value)}
                  placeholder="- Only Admin or Exam Controller can publish&#10;- Prevent overlapping room or batch schedules&#10;- Send notification upon publishing"
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-md text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-slate-400 leading-relaxed"
                />
              </div>

              <div className="space-y-1">
                <label htmlFor="regression-scope-input" className="block text-xs font-medium text-slate-700">
                  Existing Features to Protect / Regression Scope <span className="text-slate-400 font-normal">(Optional)</span>
                </label>
                <input
                  id="regression-scope-input"
                  type="text"
                  value={regressionScope}
                  onChange={(e) => setRegressionScope(e.target.value)}
                  placeholder="e.g. Meal QR, other Hostel Admit Settings, My Requests list for non-enabled hostels"
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-md text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-slate-400"
                />
              </div>

              <div
                className={`grid grid-cols-1 ${
                  isExpanded ? 'sm:grid-cols-3' : 'sm:grid-cols-2'
                } gap-2.5`}
              >
                <div className={`space-y-1 ${isExpanded ? '' : 'sm:col-span-2'}`}>
                  <label htmlFor="story-module" className="block text-[11px] font-medium text-slate-600">
                    Module / Section
                  </label>
                  <input
                    id="story-module"
                    type="text"
                    value={moduleName}
                    onChange={(e) => setModuleName(e.target.value)}
                    placeholder="e.g. Exam Timetable"
                    className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-md text-slate-900 focus:outline-none focus:border-slate-400"
                  />
                </div>
                <div className="space-y-1">
                  <label htmlFor="story-prefix" className="block text-[11px] font-medium text-slate-600">
                    ID Prefix · Start #
                  </label>
                  <div className="flex gap-1.5">
                    <input
                      id="story-prefix"
                      type="text"
                      value={effectivePrefix}
                      onChange={(e) => setIdPrefixOverride(e.target.value)}
                      className="w-3/5 px-2.5 py-1.5 text-xs font-mono bg-white border border-slate-200 rounded-md text-slate-900 focus:outline-none focus:border-slate-400"
                    />
                    <input
                      type="number"
                      min={1}
                      value={effectiveStartNum}
                      onChange={(e) => setStartNumOverride(Math.max(1, Number(e.target.value) || 1))}
                      aria-label="Starting Test ID number"
                      className="w-2/5 px-2 py-1.5 text-xs font-mono tabular-nums bg-white border border-slate-200 rounded-md text-slate-900 focus:outline-none"
                    />
                  </div>
                </div>
                <div className="space-y-1">
                  <label htmlFor="story-count-mode" className="block text-[11px] font-medium text-slate-600">
                    Test Case Count
                  </label>
                  <div className="flex gap-1.5">
                    <select
                      id="story-count-mode"
                      value={countMode}
                      onChange={(e) => setCountMode(e.target.value as 'auto' | 'custom')}
                      className={`${
                        countMode === 'custom' ? 'w-3/5' : 'w-full'
                      } px-2 py-1.5 text-xs bg-white border border-slate-200 rounded-md text-slate-900 focus:outline-none focus:border-slate-400`}
                    >
                      <option value="auto">Auto (Smart)</option>
                      <option value="custom">Custom count</option>
                    </select>
                    {countMode === 'custom' && (
                      <input
                        type="number"
                        min={1}
                        max={60}
                        value={customCount}
                        onChange={(e) =>
                          setCustomCount(Math.min(60, Math.max(1, Number(e.target.value) || 1)))
                        }
                        aria-label="Custom number of test cases"
                        className="w-2/5 px-2 py-1.5 text-xs font-mono tabular-nums bg-white border border-slate-200 rounded-md text-slate-900 focus:outline-none focus:border-slate-400"
                      />
                    )}
                  </div>
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] font-medium text-slate-600">
                    Coverage Focus{' '}
                    <span className="font-mono text-zinc-400 tabular-nums">
                      ({coverageAreas.length}/{COVERAGE_OPTIONS.length})
                    </span>
                  </span>
                  <div className="flex items-center gap-2.5 text-[11px] font-medium">
                    <button
                      type="button"
                      onClick={() => setCoverageAreas([...CORE_COVERAGE_DEFAULTS])}
                      className="text-zinc-500 hover:text-[#3730A3] cursor-pointer"
                    >
                      12 Core
                    </button>
                    <button
                      type="button"
                      onClick={() => setCoverageAreas([...COVERAGE_OPTIONS])}
                      className="text-[#3730A3] hover:underline cursor-pointer"
                    >
                      Select All
                    </button>
                    <button
                      type="button"
                      onClick={() => setCoverageAreas([])}
                      className="text-zinc-500 hover:text-[#DC2626] cursor-pointer"
                    >
                      Clear
                    </button>
                  </div>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {COVERAGE_OPTIONS.map((area) => {
                    const checked = coverageAreas.includes(area);
                    return (
                      <button
                        key={area}
                        type="button"
                        onClick={() => toggleCoverage(area)}
                        className={`min-h-[30px] px-2.5 py-1 text-[11px] font-medium rounded-md border transition-colors cursor-pointer whitespace-nowrap ${
                          checked
                            ? 'bg-[#3730A3] text-white border-[#3730A3]'
                            : 'bg-white text-zinc-600 border-stone-200 hover:border-[#3730A3]/40'
                        }`}
                      >
                        {area}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="pt-1 flex items-center justify-between gap-2">
                <span className="text-[11px] text-zinc-500">
                  {countMode === 'auto'
                    ? 'Count adapts automatically to requirement complexity'
                    : `Generating exactly ${customCount} test case${customCount === 1 ? '' : 's'}`}
                </span>
                <button
                  type="button"
                  disabled={
                    (!userStory.trim() && !acceptanceCriteria.trim() && storyFiles.length === 0) ||
                    isStoryLoading
                  }
                  onClick={() =>
                    onGenerateFromStory({
                      userStory,
                      acceptanceCriteria,
                      regressionScope: regressionScope.trim() || undefined,
                      moduleName,
                      idPrefix: effectivePrefix,
                      startNumber: effectiveStartNum,
                      coverageAreas,
                      countMode,
                      count: countMode === 'custom' ? customCount : undefined,
                      files: storyFiles.length > 0 ? storyFiles : undefined,
                    })
                  }
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#3730A3] rounded-md hover:bg-[#312E81] transition-colors cursor-pointer disabled:opacity-40 whitespace-nowrap shrink-0"
                >
                  {isStoryLoading ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>Generating Test Cases...</span>
                    </>
                  ) : (
                    <>
                      <FilePlus2 className="w-3.5 h-3.5" />
                      <span>
                        {storyFiles.length > 0
                          ? `Generate from ${storyFiles.length} File${storyFiles.length === 1 ? '' : 's'}`
                          : 'Generate Test Cases'}
                      </span>
                    </>
                  )}
                </button>
              </div>
            </div>

            {storyError && (
              <div className="flex items-start gap-2 p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
                <span>{storyError}</span>
              </div>
            )}

            {/* Staged User Story Test Cases */}
            {storyCases.length > 0 && (
              <div className="space-y-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200">
                  <div className="flex items-center gap-2.5 text-xs text-slate-600">
                    <span className="font-mono tabular-nums">
                      {selectedStoryCount} of {storyCases.length} selected
                    </span>
                      <button
                        type="button"
                        onClick={() =>
                          onToggleAllStoryCases(selectedStoryCount < storyCases.length)
                        }
                        className="text-[11px] font-medium text-[#3730A3] hover:text-[#312E81] cursor-pointer whitespace-nowrap"
                      >
                        {selectedStoryCount < storyCases.length ? 'Select all' : 'Deselect all'}
                      </button>
                    </div>
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <button
                        type="button"
                        onClick={() => {
                          const chosen = storyCases.filter((c) => c.selected);
                          const list = chosen.length > 0 ? chosen : storyCases;
                          exportStoryCasesToCsv(list, moduleName || 'user_story_test_cases');
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-zinc-700 bg-white border border-stone-200 rounded-md hover:bg-[#FAFAF9] cursor-pointer whitespace-nowrap"
                      >
                        <Download className="w-3.5 h-3.5 text-zinc-500" />
                        <span>Export CSV</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const chosen = storyCases.filter((c) => c.selected);
                          const list = chosen.length > 0 ? chosen : storyCases;
                          exportStoryCasesToPdf(
                            list,
                            moduleName ? `${moduleName} — Test Cases` : 'User Story Test Cases',
                            activeSheetTitle ? `Linked sheet: ${activeSheetTitle}` : 'QA AI Mentor',
                            moduleName || 'user_story_test_cases',
                            storyAnalysis?.sharedSetup
                          );
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-zinc-700 bg-white border border-stone-200 rounded-md hover:bg-[#FAFAF9] cursor-pointer whitespace-nowrap"
                      >
                        <FileText className="w-3.5 h-3.5 text-zinc-500" />
                        <span>Export PDF</span>
                      </button>
                      <button
                        type="button"
                        onClick={onAddBlankStoryCase}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-zinc-700 bg-white border border-stone-200 rounded-md hover:bg-[#FAFAF9] cursor-pointer whitespace-nowrap"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Add row</span>
                      </button>
                    </div>
                  </div>

                  {/* Shared Setup & 12-Category Coverage Scorecard */}
                  <div className="p-3 bg-white border border-stone-200 rounded-lg space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-semibold text-[#18181B]">
                          12-Category Coverage Scorecard
                        </span>
                        <span className="font-mono text-[11px] font-semibold text-[#3730A3] tabular-nums">
                          {coveredDimCount}/12 covered
                        </span>
                      </div>
                      <span className="font-mono text-[11px] text-zinc-500 tabular-nums">
                        {automatableCount} auto · {manualCount} manual
                      </span>
                    </div>

                    {/* 3-Metric Quality Gate Bar */}
                    <div className="grid grid-cols-3 gap-1.5 pb-1.5 border-b border-stone-100">
                      <div
                        className={`px-2 py-1.5 rounded border text-[11px] ${
                          liveTraceability && liveTraceability.totalRules > 0
                            ? liveTraceability.uncoveredRuleIds.length === 0
                              ? 'bg-emerald-50/70 border-emerald-200 text-emerald-900'
                              : 'bg-amber-50/70 border-amber-200 text-amber-900'
                            : 'bg-slate-50 border-slate-200 text-slate-700'
                        }`}
                      >
                        <div className="text-[10px] opacity-75">Business Rules</div>
                        <div className="font-mono font-semibold tabular-nums">
                          {liveTraceability && liveTraceability.totalRules > 0
                            ? `${liveTraceability.coveredRules}/${liveTraceability.totalRules} covered`
                            : 'Auto-tracked'}
                        </div>
                      </div>
                      <div
                        className={`px-2 py-1.5 rounded border text-[11px] ${
                          liveTraceability && liveTraceability.totalRegressionItems > 0
                            ? liveTraceability.uncoveredRegressionIds.length === 0
                              ? 'bg-emerald-50/70 border-emerald-200 text-emerald-900'
                              : 'bg-rose-50/70 border-rose-200 text-rose-900'
                            : 'bg-slate-50 border-slate-200 text-slate-700'
                        }`}
                      >
                        <div className="text-[10px] opacity-75">Regression</div>
                        <div className="font-mono font-semibold tabular-nums">
                          {liveTraceability && liveTraceability.totalRegressionItems > 0
                            ? `${liveTraceability.coveredRegressionItems}/${liveTraceability.totalRegressionItems} covered`
                            : `${liveCoverageReport.find((c) => c.category === 'Regression Testing')?.count || 0} cases`}
                        </div>
                      </div>
                      <div className="px-2 py-1.5 rounded border text-[11px] bg-emerald-50/70 border-emerald-200 text-emerald-900">
                        <div className="text-[10px] opacity-75">Uniqueness</div>
                        <div className="font-mono font-semibold tabular-nums">
                          {storyUniqueness && storyUniqueness.mergedDuplicates > 0
                            ? `100% (${storyUniqueness.mergedDuplicates} merged)`
                            : '100% unique'}
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                      {liveCoverageReport.map((item) => (
                        <div
                          key={item.category}
                          className={`px-2 py-1 rounded border text-[11px] flex items-center justify-between gap-1.5 ${
                            item.status === 'covered'
                              ? 'bg-emerald-50/70 border-emerald-200 text-emerald-900'
                              : item.status === 'partial'
                              ? 'bg-amber-50/70 border-amber-200 text-amber-900'
                              : 'bg-rose-50/70 border-rose-200 text-rose-800'
                          }`}
                        >
                          <span className="truncate">{item.category.replace(' Testing', '')}</span>
                          <span className="font-mono font-semibold tabular-nums shrink-0">
                            {item.count}
                          </span>
                        </div>
                      ))}
                    </div>

                    {(missingDims.length > 0 || missingRuleIds.length > 0 || missingRegIds.length > 0) && (
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-stone-100">
                        <span className="text-[11px] text-rose-700">
                          {[
                            missingRuleIds.length > 0 ? `Rules: ${missingRuleIds.join(', ')}` : '',
                            missingRegIds.length > 0 ? `Regression: ${missingRegIds.join(', ')}` : '',
                            missingDims.length > 0
                              ? `Categories: ${missingDims.map((d) => d.replace(' Testing', '')).join(', ')}`
                              : '',
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                        </span>
                        <button
                          type="button"
                          disabled={isStorySuggesting}
                          onClick={() => {
                            const missingRuleDetails = (storyAnalysis?.businessRules || [])
                              .filter((r) => missingRuleIds.includes(r.id.toUpperCase()))
                              .map((r) => `${r.id}: ${r.rule}`);
                            const missingRegDetails = (storyAnalysis?.regressionItems || [])
                              .filter((r) => missingRegIds.includes(r.id.toUpperCase()))
                              .map((r) => `${r.id}: ${r.feature} (${r.risk})`);
                            const promptParts = [
                              missingRuleDetails.length > 0
                                ? `Uncovered Business Rules (tag exact rule_refs): ${missingRuleDetails.join('; ')}.`
                                : '',
                              missingRegDetails.length > 0
                                ? `Uncovered Regression Targets (tag exact rule_refs): ${missingRegDetails.join('; ')}.`
                                : '',
                              missingDims.length > 0
                                ? `Missing QA testing categories: ${missingDims.join(', ')}.`
                                : '',
                            ].filter(Boolean);
                            onApplyStorySuggestion({
                              userStory,
                              acceptanceCriteria,
                              moduleName,
                              idPrefix: effectivePrefix,
                              userSuggestion: `Fill ONLY the missing unique atomic test cases without duplicating existing ones. ${promptParts.join(' ')}`,
                              mode: 'append',
                            });
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-white bg-[#3730A3] rounded hover:bg-[#312E81] disabled:opacity-40 cursor-pointer whitespace-nowrap"
                        >
                          <Sparkles className="w-3 h-3" />
                          <span>Fill Missing Areas</span>
                        </button>
                      </div>
                    )}

                    {storyAnalysis?.sharedSetup && (
                      <div className="pt-2 border-t border-stone-100 space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-semibold text-[#3730A3]">
                            Shared Test Setup &amp; Preconditions
                          </span>
                          <button
                            type="button"
                            onClick={() => handleCopyRewrite('shared-setup', storyAnalysis.sharedSetup)}
                            className="inline-flex items-center gap-1 text-[11px] text-zinc-500 hover:text-[#18181B] cursor-pointer"
                          >
                            {copiedId === 'shared-setup' ? (
                              <>
                                <Check className="w-3 h-3 text-emerald-600" />
                                <span>Copied</span>
                              </>
                            ) : (
                              <>
                                <Copy className="w-3 h-3" />
                                <span>Copy Setup</span>
                              </>
                            )}
                          </button>
                        </div>
                        <p className="text-[11px] text-zinc-700 leading-relaxed whitespace-pre-wrap bg-[#FAFAF9] border border-stone-200/80 rounded p-2">
                          {storyAnalysis.sharedSetup}
                        </p>
                      </div>
                    )}
                  </div>

                  {/* Post-Generation Suggestions & Refinement Panel */}
                  <div className="p-3.5 bg-[#FAFAF9] border border-stone-200 rounded-lg space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#18181B] font-display">
                        <MessageSquarePlus className="w-3.5 h-3.5 text-[#F97316]" />
                        <span>Give Suggestions or Add Missing Cases</span>
                      </span>
                      <span className="text-[11px] text-zinc-500">
                        Post-generation refinement
                      </span>
                    </div>

                    <textarea
                      rows={2}
                      value={postSuggestionInput}
                      onChange={(e) => setPostSuggestionInput(e.target.value)}
                      placeholder="Suggest improvements or extra scenarios (e.g. add mobile UI responsiveness checks, split invalid date errors, or leave blank to let AI suggest missing cases)..."
                      className="w-full px-2.5 py-2 text-xs bg-white border border-stone-200 rounded-md text-[#18181B] placeholder:text-zinc-400 focus:outline-none focus:border-[#3730A3] leading-relaxed"
                    />

                    <div className="flex flex-wrap items-center justify-end gap-2">
                      <button
                        type="button"
                        disabled={isStorySuggesting || !postSuggestionInput.trim()}
                        onClick={() => {
                          onApplyStorySuggestion({
                            userStory,
                            acceptanceCriteria,
                            moduleName,
                            idPrefix: effectivePrefix,
                            userSuggestion: postSuggestionInput,
                            mode: 'refine',
                          });
                          setPostSuggestionInput('');
                        }}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-zinc-700 bg-white border border-stone-200 rounded-md hover:bg-[#FAFAF9] transition-colors cursor-pointer disabled:opacity-40 whitespace-nowrap"
                      >
                        {isStorySuggesting ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Wand2 className="w-3.5 h-3.5 text-zinc-600" />
                        )}
                        <span>Refine Existing</span>
                      </button>

                      <button
                        type="button"
                        disabled={isStorySuggesting}
                        onClick={() => {
                          onApplyStorySuggestion({
                            userStory,
                            acceptanceCriteria,
                            moduleName,
                            idPrefix: effectivePrefix,
                            userSuggestion: postSuggestionInput,
                            mode: 'append',
                          });
                          setPostSuggestionInput('');
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#F97316] rounded-md hover:bg-[#EA580C] transition-colors cursor-pointer disabled:opacity-40 whitespace-nowrap"
                      >
                        {isStorySuggesting ? (
                          <>
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            <span>Applying...</span>
                          </>
                        ) : (
                          <>
                            <Sparkles className="w-3.5 h-3.5" />
                            <span>
                              {postSuggestionInput.trim()
                                ? 'Add Cases from Suggestion'
                                : 'AI Suggest More Cases'}
                            </span>
                          </>
                        )}
                      </button>
                    </div>

                    {storySuggestionNote && (
                      <p className="text-[11px] text-[#18181B] bg-[#FFF7ED] border border-[#F97316]/30 rounded px-2.5 py-1.5 leading-relaxed">
                        {storySuggestionNote}
                      </p>
                    )}
                  </div>

                  {/* Write Destination Selector */}
                  <div className="p-3 bg-[#FAFAF9] border border-stone-200 rounded-lg space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-1 p-0.5 bg-stone-200/80 rounded-md flex-wrap">
                        <button
                          type="button"
                          onClick={() => setStoryDestination('active')}
                          disabled={!activeSheetTitle}
                          title={
                            activeSheetTitle
                              ? `Append to ${activeSheetTitle}`
                              : 'Select a Google Sheet from the sidebar to append to an existing tab'
                          }
                          className={`px-2.5 py-1 text-xs font-medium rounded transition-colors cursor-pointer disabled:opacity-40 whitespace-nowrap ${
                            effectiveStoryDestination === 'active'
                              ? 'bg-white text-[#3730A3] shadow-xs font-semibold'
                              : 'text-zinc-600 hover:text-[#18181B]'
                          }`}
                        >
                          Append to {activeSheetTitle || 'Active Tab'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setStoryDestination('new_tab')}
                          disabled={!activeSheetTitle}
                          title={
                            activeSheetTitle
                              ? 'Create or append to a custom tab in the open spreadsheet'
                              : 'Select a Google Sheet first, or use Create New Sheet'
                          }
                          className={`px-2.5 py-1 text-xs font-medium rounded transition-colors cursor-pointer disabled:opacity-40 whitespace-nowrap ${
                            effectiveStoryDestination === 'new_tab'
                              ? 'bg-white text-[#3730A3] shadow-xs font-semibold'
                              : 'text-zinc-600 hover:text-[#18181B]'
                          }`}
                        >
                          Custom Tab
                        </button>
                        <button
                          type="button"
                          onClick={() => setStoryDestination('new_sheet')}
                          className={`px-2.5 py-1 text-xs font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
                            effectiveStoryDestination === 'new_sheet'
                              ? 'bg-white text-[#3730A3] shadow-xs font-semibold'
                              : 'text-zinc-600 hover:text-[#18181B]'
                          }`}
                        >
                          New Google Sheet
                        </button>
                      </div>

                      <button
                        type="button"
                        disabled={selectedStoryCount === 0}
                        onClick={() =>
                          onCommitStoryCases(
                            effectiveStoryDestination,
                            newTabTitle,
                            newStorySheetTitle.trim() ||
                              (moduleName.trim()
                                ? `${moduleName.trim()} — Test Cases`
                                : 'User Story Test Cases')
                          )
                        }
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#3730A3] rounded-md hover:bg-[#312E81] transition-colors cursor-pointer disabled:opacity-40 whitespace-nowrap shrink-0"
                      >
                        <Send className="w-3.5 h-3.5" />
                        <span>
                          {effectiveStoryDestination === 'new_sheet'
                            ? `Create Sheet & Save ${selectedStoryCount}`
                            : `Save ${selectedStoryCount} to Sheet`}
                        </span>
                      </button>
                    </div>

                  {effectiveStoryDestination === 'new_sheet' && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <div className="flex items-center gap-2">
                        <label
                          htmlFor="story-new-sheet-title"
                          className="text-xs text-slate-600 whitespace-nowrap"
                        >
                          Sheet name:
                        </label>
                        <input
                          id="story-new-sheet-title"
                          type="text"
                          value={newStorySheetTitle}
                          onChange={(e) => setNewStorySheetTitle(e.target.value)}
                          placeholder={
                            moduleName.trim()
                              ? `${moduleName.trim()} — Test Cases`
                              : 'User Story Test Cases'
                          }
                          className="flex-1 min-w-0 px-2.5 py-1 text-xs bg-white border border-slate-200 rounded text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-slate-400"
                        />
                      </div>
                      <div className="flex items-center gap-2">
                        <label
                          htmlFor="custom-tab-name"
                          className="text-xs text-slate-600 whitespace-nowrap"
                        >
                          Tab name:
                        </label>
                        <input
                          id="custom-tab-name"
                          type="text"
                          value={newTabTitle}
                          onChange={(e) => setNewTabTitle(e.target.value)}
                          className="flex-1 min-w-0 px-2.5 py-1 text-xs font-mono bg-white border border-slate-200 rounded text-slate-900 focus:outline-none focus:border-slate-400"
                        />
                      </div>
                    </div>
                  )}

                  {effectiveStoryDestination === 'new_tab' && (
                    <div className="flex items-center gap-2">
                      <label htmlFor="custom-tab-name" className="text-xs text-slate-600 whitespace-nowrap">
                        Tab name:
                      </label>
                      <input
                        id="custom-tab-name"
                        type="text"
                        value={newTabTitle}
                        onChange={(e) => setNewTabTitle(e.target.value)}
                        className="flex-1 px-2.5 py-1 text-xs font-mono bg-white border border-slate-200 rounded text-slate-900 focus:outline-none focus:border-slate-400"
                      />
                    </div>
                  )}

                  {!activeSheetTitle && (
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-200/80 text-[11px] text-slate-600">
                      <span>
                        No existing spreadsheet selected — saving will create a new Google Sheet in your Drive and open it here.
                      </span>
                      {onOpenSidebar && (
                        <button
                          type="button"
                          onClick={onOpenSidebar}
                          className="text-emerald-700 hover:text-emerald-900 font-medium cursor-pointer whitespace-nowrap"
                        >
                          Or pick an existing sheet
                        </button>
                      )}
                    </div>
                  )}
                </div>

                {/* Editable Staged Rows */}
                <div className="space-y-3">
                  {storyCases.map((tc) => (
                    <div
                      key={tc.localId}
                      className={`border rounded-lg p-3.5 space-y-2.5 transition-colors ${
                        tc.selected
                          ? 'border-slate-200 bg-white'
                          : 'border-slate-200/70 bg-slate-50/70 opacity-65'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <input
                            type="checkbox"
                            checked={tc.selected}
                            onChange={(e) =>
                              onUpdateStoryCase(tc.localId, { selected: e.target.checked })
                            }
                            className="rounded border-slate-300 text-slate-900 cursor-pointer"
                          />
                          <input
                            type="text"
                            value={tc.test_id}
                            onChange={(e) =>
                              onUpdateStoryCase(tc.localId, { test_id: e.target.value })
                            }
                            aria-label="Test ID"
                            className="w-24 px-2 py-1 text-xs font-mono font-semibold bg-slate-50 border border-slate-200 rounded text-slate-900"
                          />
                          <span className="text-[11px] text-slate-500 truncate">
                            {tc.categories && tc.categories.length > 0
                              ? tc.categories.map((c) => c.replace(' Testing', '')).join(' · ')
                              : tc.category}{' '}
                            · {tc.priority} · {tc.execution_mode === 'automatable' ? 'Auto' : 'Manual'}
                            {tc.rule_refs && tc.rule_refs.length > 0 && (
                              <span className="ml-1.5 font-mono text-[10px] font-semibold text-[#3730A3]">
                                [{tc.rule_refs.join(', ')}]
                              </span>
                            )}
                          </span>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          {onAskAgentAboutCase && (
                            <button
                              type="button"
                              onClick={() =>
                                onAskAgentAboutCase(
                                  `I have a doubt about generated test case ${tc.test_id || 'this case'} ("${tc.description}"): please explain the steps, test data, expected result, and suggest improvements.`,
                                  'generated',
                                  false
                                )
                              }
                              title={`Ask AI a doubt about ${tc.test_id || 'this test case'}`}
                              className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold text-[#3730A3] bg-[#EEF2FF] border border-[#3730A3]/20 rounded hover:bg-[#3730A3]/15 cursor-pointer"
                            >
                              <Bot className="w-3 h-3 text-[#F97316]" />
                              <span>Ask AI</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => onRemoveStoryCase(tc.localId)}
                            title="Remove test case"
                            className="p-1 text-slate-400 hover:text-red-600 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 gap-2 text-xs">
                        <input
                          type="text"
                          value={tc.description}
                          onChange={(e) =>
                            onUpdateStoryCase(tc.localId, { description: e.target.value })
                          }
                          placeholder="Verify that ..."
                          className="w-full px-2.5 py-1.5 text-xs font-medium bg-white border border-slate-200 rounded text-slate-900"
                        />
                        <textarea
                          rows={3}
                          value={tc.procedure}
                          onChange={(e) =>
                            onUpdateStoryCase(tc.localId, { procedure: e.target.value })
                          }
                          placeholder="1. Step one..."
                          className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded text-slate-700 leading-relaxed"
                        />
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          <textarea
                            rows={2}
                            value={tc.test_data}
                            onChange={(e) =>
                              onUpdateStoryCase(tc.localId, { test_data: e.target.value })
                            }
                            placeholder="Test Data"
                            className="w-full px-2.5 py-1.5 text-xs font-mono bg-slate-50 border border-slate-200 rounded text-slate-800"
                          />
                          <textarea
                            rows={2}
                            value={tc.expected_result}
                            onChange={(e) =>
                              onUpdateStoryCase(tc.localId, { expected_result: e.target.value })
                            }
                            placeholder="Expected Result (what it should perform, e.g. System should...)"
                            className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded text-slate-800"
                          />
                        </div>
                        <div className="space-y-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[11px] font-medium text-slate-600">
                              Actual Result (what it currently performs)
                            </span>
                            <button
                              type="button"
                              disabled={!tc.actual_result.trim() || polishingLocalId === tc.localId}
                              onClick={() => void handleInlinePolishActual('story', tc)}
                              className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700 hover:text-emerald-900 cursor-pointer disabled:opacity-40"
                            >
                              {polishingLocalId === tc.localId ? (
                                <>
                                  <Loader2 className="w-3 h-3 animate-spin" />
                                  <span>Correcting...</span>
                                </>
                              ) : (
                                <>
                                  <Wand2 className="w-3 h-3" />
                                  <span>Correct with AI</span>
                                </>
                              )}
                            </button>
                          </div>
                          <textarea
                            rows={2}
                            value={tc.actual_result}
                            onChange={(e) =>
                              onUpdateStoryCase(tc.localId, { actual_result: e.target.value })
                            }
                            placeholder="Enter what the system currently performs when executed..."
                            className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded text-slate-800 placeholder:text-slate-400"
                          />
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* ================= TAB 2A: MEDIA QA (SCREENSHOT & VIDEO) + PLAYWRIGHT JS ================= */}
        {activeTab === 'media' && (
          <MediaAutomationTab
            activeSheetTitle={activeSheetTitle}
            defaultIdPrefix={effectivePrefix}
            defaultStartNumber={effectiveStartNum}
            mediaResult={mediaResult}
            isMediaLoading={isMediaLoading}
            mediaError={mediaError}
            isRegeneratingSpec={isRegeneratingSpec}
            savedSpecPath={savedSpecPath}
            onAnalyzeMedia={onAnalyzeMedia}
            onUpdateMediaCase={onUpdateMediaCase}
            onRemoveMediaCase={onRemoveMediaCase}
            onAddBlankMediaCase={onAddBlankMediaCase}
            onToggleAllMediaCases={onToggleAllMediaCases}
            onCommitMediaCases={onCommitMediaCases}
            onPolishMediaActualResult={(tc) => onPolishStagedActualResult('media', tc)}
            onUpdatePlaywrightSpec={onUpdatePlaywrightSpec}
            onRegeneratePlaywright={onRegeneratePlaywright}
            onSavePlaywrightSpec={onSavePlaywrightSpec}
            uploadedMediaHistory={uploadedMediaHistory}
            activeMediaUploadId={activeMediaUploadId}
            onSelectSavedUpload={onSelectSavedUpload}
            onDeleteSavedUpload={onDeleteSavedUpload}
            onOpenPlaywrightDocs={() => onTabChange('pwdocs')}
            onOpenSidebar={onOpenSidebar}
            onAskAgentAboutCase={
              onAskAgentAboutCase
                ? (prompt) => onAskAgentAboutCase(prompt, 'generated', false)
                : undefined
            }
          />
        )}

        {/* ================= TAB 2A-2: PLAYWRIGHT OFFICIAL DOCS & EMBEDDED AI AGENT ================= */}
        {activeTab === 'pwdocs' && (
          <PlaywrightDocsTab
            agentMessages={agentMessages}
            onAgentMessagesChange={onAgentMessagesChange}
            agentWorkspaceContext={agentWorkspaceContext}
            agentPrefill={agentPrefill}
            onConsumeAgentPrefill={onConsumeAgentPrefill}
          />
        )}

        {/* ================= TAB 2B: DEVELOPER TEST CASE & DESCRIPTION EXPLAINER ================= */}
        {activeTab === 'devhandoff' && (
          <div className="space-y-5">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900">
                Developer Test Case & Description Explainer
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Add a test case and technical description provided by a developer to get a plain-English QA explanation and structured, editable test case rows.
              </p>
            </div>

            <div className="space-y-3 border border-slate-200 rounded-lg p-4 bg-slate-50/60">
              <div className="space-y-1">
                <label htmlFor="dev-tc-input" className="block text-xs font-medium text-slate-700">
                  Developer-Provided Test Case / Title
                </label>
                <input
                  id="dev-tc-input"
                  type="text"
                  value={devTestCaseInput}
                  onChange={(e) => setDevTestCaseInput(e.target.value)}
                  placeholder="e.g. Verify idempotent retry when webhook callback fires twice during fee settlement"
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-md text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-slate-400"
                />
              </div>

              <div className="space-y-1">
                <label htmlFor="dev-desc-input" className="block text-xs font-medium text-slate-700">
                  Developer Description / PR or Technical Notes
                </label>
                <textarea
                  id="dev-desc-input"
                  rows={4}
                  value={devDescriptionInput}
                  onChange={(e) => setDevDescriptionInput(e.target.value)}
                  placeholder="Paste the developer's ticket comment, technical note, API behavior, or change summary here..."
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-md text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-slate-400 leading-relaxed"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div className="space-y-1">
                  <label htmlFor="dev-module" className="block text-[11px] font-medium text-slate-600">
                    Module / Section
                  </label>
                  <input
                    id="dev-module"
                    type="text"
                    value={devModuleName}
                    onChange={(e) => setDevModuleName(e.target.value)}
                    placeholder="e.g. Fee Payments"
                    className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-md text-slate-900 focus:outline-none focus:border-slate-400"
                  />
                </div>
                <div className="space-y-1">
                  <label htmlFor="dev-prefix" className="block text-[11px] font-medium text-slate-600">
                    ID Prefix · Start #
                  </label>
                  <div className="flex gap-1.5">
                    <input
                      id="dev-prefix"
                      type="text"
                      value={effectivePrefix}
                      onChange={(e) => setIdPrefixOverride(e.target.value)}
                      className="w-3/5 px-2.5 py-1.5 text-xs font-mono bg-white border border-slate-200 rounded-md text-slate-900"
                    />
                    <input
                      type="number"
                      min={1}
                      value={effectiveStartNum}
                      onChange={(e) => setStartNumOverride(Math.max(1, Number(e.target.value) || 1))}
                      aria-label="Starting Test ID number"
                      className="w-2/5 px-2 py-1.5 text-xs font-mono tabular-nums bg-white border border-slate-200 rounded-md text-slate-900"
                    />
                  </div>
                </div>
              </div>

              <div className="pt-1 flex items-center justify-end">
                <button
                  type="button"
                  disabled={(!devTestCaseInput.trim() && !devDescriptionInput.trim()) || isDevLoading}
                  onClick={() =>
                    onExplainDevTestCase({
                      devTestCase: devTestCaseInput,
                      devDescription: devDescriptionInput,
                      moduleName: devModuleName,
                      idPrefix: effectivePrefix,
                      startNumber: effectiveStartNum,
                    })
                  }
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#3730A3] rounded-md hover:bg-[#312E81] transition-colors cursor-pointer disabled:opacity-40 whitespace-nowrap"
                >
                  {isDevLoading ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>Explaining & Structuring...</span>
                    </>
                  ) : (
                    <>
                      <Code2 className="w-3.5 h-3.5" />
                      <span>Explain & Build Test Case</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            {devError && (
              <div className="flex items-start gap-2 p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
                <span>{devError}</span>
              </div>
            )}

            {isDevLoading && (
              <div className="space-y-3 py-2">
                <div className="h-24 bg-slate-100 rounded-lg animate-pulse" />
                <div className="h-28 bg-slate-100 rounded-lg animate-pulse" />
              </div>
            )}

            {!isDevLoading && devExplanation && (
              <div className="space-y-5">
                {/* Plain-English QA Explanation */}
                <div className="border border-slate-200 rounded-lg divide-y divide-slate-200 bg-white">
                  <div className="p-4 space-y-1.5">
                    <h3 className="font-display text-xs font-semibold text-slate-900">
                      Plain-English Explanation
                    </h3>
                    <p className="text-xs text-slate-700 leading-relaxed">
                      {devExplanation.plainEnglishSummary}
                    </p>
                  </div>

                  {devExplanation.whatToVerify.length > 0 && (
                    <div className="p-4 space-y-2">
                      <h3 className="font-display text-xs font-semibold text-slate-900">
                        What You Should Verify
                      </h3>
                      <ul className="space-y-1.5 text-xs text-slate-700">
                        {devExplanation.whatToVerify.map((point, idx) => (
                          <li key={idx} className="flex gap-2 leading-relaxed">
                            <span className="font-mono text-emerald-700 font-semibold shrink-0">
                              0{idx + 1}.
                            </span>
                            <span>{point}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {devExplanation.keyTermsExplained.length > 0 && (
                    <div className="p-4 space-y-2">
                      <h3 className="font-display text-xs font-semibold text-slate-900">
                        Developer Terms Decoded
                      </h3>
                      <dl className="space-y-2 text-xs">
                        {devExplanation.keyTermsExplained.map((item, idx) => (
                          <div key={idx} className="bg-slate-50 border border-slate-200 rounded p-2.5">
                            <dt className="font-mono font-semibold text-slate-900">{item.term}</dt>
                            <dd className="text-slate-600 mt-0.5 leading-relaxed">{item.meaning}</dd>
                          </div>
                        ))}
                      </dl>
                    </div>
                  )}

                  {devExplanation.risksAndWatchouts.length > 0 && (
                    <div className="p-4 space-y-1.5 bg-amber-50/40">
                      <h3 className="font-display text-xs font-semibold text-amber-900">
                        Risks & Regression Watch-outs
                      </h3>
                      <ul className="space-y-1 text-xs text-slate-700 list-disc pl-4">
                        {devExplanation.risksAndWatchouts.map((risk, idx) => (
                          <li key={idx} className="leading-relaxed">
                            {risk}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>

                {/* Structured Editable Test Cases from Dev Handoff */}
                {devCases.length > 0 && (
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <div className="flex items-center gap-2.5 text-xs text-slate-600">
                        <span className="font-mono tabular-nums">
                          {selectedDevCount} of {devCases.length} test case{devCases.length === 1 ? '' : 's'} ready
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            onToggleAllDevCases(selectedDevCount < devCases.length)
                          }
                          className="text-[11px] font-medium text-emerald-700 hover:text-emerald-900 cursor-pointer whitespace-nowrap"
                        >
                          {selectedDevCount < devCases.length ? 'Select all' : 'Deselect all'}
                        </button>
                      </div>
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <button
                          type="button"
                          onClick={() => {
                            const chosen = devCases.filter((c) => c.selected);
                            const list = chosen.length > 0 ? chosen : devCases;
                            exportStoryCasesToCsv(list, devModuleName || 'dev_handoff_test_cases');
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 cursor-pointer whitespace-nowrap"
                        >
                          <Download className="w-3.5 h-3.5 text-slate-500" />
                          <span>CSV</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const chosen = devCases.filter((c) => c.selected);
                            const list = chosen.length > 0 ? chosen : devCases;
                            exportStoryCasesToPdf(
                              list,
                              devModuleName ? `${devModuleName} — Dev Handoff Cases` : 'Developer Handoff Test Cases',
                              activeSheetTitle ? `Linked sheet: ${activeSheetTitle}` : 'QA AI Mentor',
                              devModuleName || 'dev_handoff_test_cases'
                            );
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 cursor-pointer whitespace-nowrap"
                        >
                          <FileText className="w-3.5 h-3.5 text-slate-500" />
                          <span>PDF</span>
                        </button>
                        <button
                          type="button"
                          onClick={onAddBlankDevCase}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 cursor-pointer whitespace-nowrap"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>Add row</span>
                        </button>
                      </div>
                    </div>

                    {/* Save to Google Sheet Bar */}
                    <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-1 p-0.5 bg-slate-200/80 rounded-md flex-wrap">
                          <button
                            type="button"
                            onClick={() => setDevDestination('active')}
                            disabled={!activeSheetTitle}
                            className={`px-2.5 py-1 text-xs font-medium rounded transition-colors cursor-pointer disabled:opacity-40 whitespace-nowrap ${
                              effectiveDevDestination === 'active'
                                ? 'bg-white text-slate-900 shadow-xs'
                                : 'text-slate-600 hover:text-slate-900'
                            }`}
                          >
                            Append to {activeSheetTitle || 'Active Tab'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setDevDestination('new_tab')}
                            disabled={!activeSheetTitle}
                            className={`px-2.5 py-1 text-xs font-medium rounded transition-colors cursor-pointer disabled:opacity-40 whitespace-nowrap ${
                              effectiveDevDestination === 'new_tab'
                                ? 'bg-white text-slate-900 shadow-xs'
                                : 'text-slate-600 hover:text-slate-900'
                            }`}
                          >
                            Custom Tab
                          </button>
                          <button
                            type="button"
                            onClick={() => setDevDestination('new_sheet')}
                            className={`px-2.5 py-1 text-xs font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
                              effectiveDevDestination === 'new_sheet'
                                ? 'bg-white text-slate-900 shadow-xs'
                                : 'text-slate-600 hover:text-slate-900'
                            }`}
                          >
                            New Google Sheet
                          </button>
                        </div>

                        <button
                          type="button"
                          disabled={selectedDevCount === 0}
                          onClick={() =>
                            onCommitDevCases(
                              effectiveDevDestination,
                              devTabTitle,
                              newDevSheetTitle.trim() ||
                                (devModuleName.trim()
                                  ? `${devModuleName.trim()} — Dev Handoff Cases`
                                  : 'Developer Handoff Test Cases')
                            )
                          }
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#3730A3] rounded-md hover:bg-[#312E81] transition-colors cursor-pointer disabled:opacity-40 whitespace-nowrap shrink-0"
                        >
                          <Send className="w-3.5 h-3.5" />
                          <span>
                            {effectiveDevDestination === 'new_sheet'
                              ? `Create Sheet & Save ${selectedDevCount}`
                              : `Save ${selectedDevCount} to Sheet`}
                          </span>
                        </button>
                      </div>

                      {effectiveDevDestination === 'new_sheet' && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          <div className="flex items-center gap-2">
                            <label htmlFor="dev-new-sheet-title" className="text-xs text-slate-600 whitespace-nowrap">
                              Sheet name:
                            </label>
                            <input
                              id="dev-new-sheet-title"
                              type="text"
                              value={newDevSheetTitle}
                              onChange={(e) => setNewDevSheetTitle(e.target.value)}
                              placeholder={
                                devModuleName.trim()
                                  ? `${devModuleName.trim()} — Dev Handoff Cases`
                                  : 'Developer Handoff Test Cases'
                              }
                              className="flex-1 min-w-0 px-2.5 py-1 text-xs bg-white border border-slate-200 rounded text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-slate-400"
                            />
                          </div>
                          <div className="flex items-center gap-2">
                            <label htmlFor="dev-custom-tab" className="text-xs text-slate-600 whitespace-nowrap">
                              Tab name:
                            </label>
                            <input
                              id="dev-custom-tab"
                              type="text"
                              value={devTabTitle}
                              onChange={(e) => setDevTabTitle(e.target.value)}
                              className="flex-1 min-w-0 px-2.5 py-1 text-xs font-mono bg-white border border-slate-200 rounded text-slate-900 focus:outline-none focus:border-slate-400"
                            />
                          </div>
                        </div>
                      )}

                      {effectiveDevDestination === 'new_tab' && (
                        <div className="flex items-center gap-2">
                          <label htmlFor="dev-custom-tab" className="text-xs text-slate-600 whitespace-nowrap">
                            Tab name:
                          </label>
                          <input
                            id="dev-custom-tab"
                            type="text"
                            value={devTabTitle}
                            onChange={(e) => setDevTabTitle(e.target.value)}
                            className="flex-1 px-2.5 py-1 text-xs font-mono bg-white border border-slate-200 rounded text-slate-900 focus:outline-none focus:border-slate-400"
                          />
                        </div>
                      )}

                      {!activeSheetTitle && (
                        <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-200/80 text-[11px] text-slate-600">
                          <span>
                            No existing spreadsheet selected — saving will create a new Google Sheet in your Drive.
                          </span>
                          {onOpenSidebar && (
                            <button
                              type="button"
                              onClick={onOpenSidebar}
                              className="text-emerald-700 hover:text-emerald-900 font-medium cursor-pointer whitespace-nowrap"
                            >
                              Or pick an existing sheet
                            </button>
                          )}
                        </div>
                      )}
                    </div>

                    {/* Editable Dev Test Case Cards */}
                    <div className="space-y-3">
                      {devCases.map((tc) => (
                        <div
                          key={tc.localId}
                          className={`border rounded-lg p-3.5 space-y-2.5 transition-colors ${
                            tc.selected
                              ? 'border-slate-200 bg-white'
                              : 'border-slate-200/70 bg-slate-50/70 opacity-65'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2 min-w-0">
                              <input
                                type="checkbox"
                                checked={tc.selected}
                                onChange={(e) =>
                                  onUpdateDevCase(tc.localId, { selected: e.target.checked })
                                }
                                className="rounded border-slate-300 text-slate-900 cursor-pointer"
                              />
                              <input
                                type="text"
                                value={tc.test_id}
                                onChange={(e) =>
                                  onUpdateDevCase(tc.localId, { test_id: e.target.value })
                                }
                                aria-label="Test ID"
                                className="w-24 px-2 py-1 text-xs font-mono font-semibold bg-slate-50 border border-slate-200 rounded text-slate-900"
                              />
                              <span className="text-[11px] text-slate-500 truncate">
                                {tc.category} · {tc.priority}
                              </span>
                            </div>
                            <div className="flex items-center gap-1 shrink-0">
                              {onAskAgentAboutCase && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    onAskAgentAboutCase(
                                      `I have a doubt about generated Dev Handoff test case ${tc.test_id || 'this case'} ("${tc.description}"): please explain how to test it, clarify expected vs actual results, and suggest improvements.`,
                                      'generated',
                                      false
                                    )
                                  }
                                  title={`Ask AI a doubt about ${tc.test_id || 'this test case'}`}
                                  className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold text-[#3730A3] bg-[#EEF2FF] border border-[#3730A3]/20 rounded hover:bg-[#3730A3]/15 cursor-pointer"
                                >
                                  <Bot className="w-3 h-3 text-[#F97316]" />
                                  <span>Ask AI</span>
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => onRemoveDevCase(tc.localId)}
                                title="Remove test case"
                                className="p-1 text-slate-400 hover:text-red-600 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>

                          <div className="grid grid-cols-1 gap-2 text-xs">
                            <input
                              type="text"
                              value={tc.description}
                              onChange={(e) =>
                                onUpdateDevCase(tc.localId, { description: e.target.value })
                              }
                              placeholder="Verify that ..."
                              className="w-full px-2.5 py-1.5 text-xs font-medium bg-white border border-slate-200 rounded text-slate-900"
                            />
                            <textarea
                              rows={3}
                              value={tc.procedure}
                              onChange={(e) =>
                                onUpdateDevCase(tc.localId, { procedure: e.target.value })
                              }
                              placeholder="1. Step one..."
                              className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded text-slate-700 leading-relaxed"
                            />
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                              <textarea
                                rows={2}
                                value={tc.test_data}
                                onChange={(e) =>
                                  onUpdateDevCase(tc.localId, { test_data: e.target.value })
                                }
                                placeholder="Test Data"
                                className="w-full px-2.5 py-1.5 text-xs font-mono bg-slate-50 border border-slate-200 rounded text-slate-800"
                              />
                              <textarea
                                rows={2}
                                value={tc.expected_result}
                                onChange={(e) =>
                                  onUpdateDevCase(tc.localId, { expected_result: e.target.value })
                                }
                                placeholder="Expected Result (what it should perform, e.g. System should...)"
                                className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded text-slate-800"
                              />
                            </div>
                            <div className="space-y-1">
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-[11px] font-medium text-slate-600">
                                  Actual Result (what it currently performs)
                                </span>
                                <button
                                  type="button"
                                  disabled={!tc.actual_result.trim() || polishingLocalId === tc.localId}
                                  onClick={() => void handleInlinePolishActual('dev', tc)}
                                  className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700 hover:text-emerald-900 cursor-pointer disabled:opacity-40"
                                >
                                  {polishingLocalId === tc.localId ? (
                                    <>
                                      <Loader2 className="w-3 h-3 animate-spin" />
                                      <span>Correcting...</span>
                                    </>
                                  ) : (
                                    <>
                                      <Wand2 className="w-3 h-3" />
                                      <span>Correct with AI</span>
                                    </>
                                  )}
                                </button>
                              </div>
                              <textarea
                                rows={2}
                                value={tc.actual_result}
                                onChange={(e) =>
                                  onUpdateDevCase(tc.localId, { actual_result: e.target.value })
                                }
                                placeholder="Enter what the system currently performs when executed..."
                                className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded text-slate-800 placeholder:text-slate-400"
                              />
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* ================= TAB 3: MISSING SCENARIOS STAGING ================= */}
        {activeTab === 'suggestions' && (
          <div className="space-y-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="font-display text-base font-semibold text-slate-900">
                  Missing Scenarios Staging
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Preview, refine, or deselect AI-suggested edge cases before committing to <span className="font-mono text-slate-700">AI_Suggestions</span>.
                </p>
              </div>
              <button
                type="button"
                onClick={onRunSuggest}
                disabled={!activeSheetTitle || isSuggestLoading}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#3730A3] rounded-md hover:bg-[#312E81] transition-colors cursor-pointer disabled:opacity-40 whitespace-nowrap shrink-0"
              >
                {isSuggestLoading ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Analyzing...</span>
                  </>
                ) : (
                  <span>Analyze Tab</span>
                )}
              </button>
            </div>

            {suggestError && (
              <div className="flex items-start gap-2 p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
                <span>{suggestError}</span>
              </div>
            )}

            {isSuggestLoading && (
              <div className="space-y-3 py-2">
                {[0, 1, 2, 3].map((i) => (
                  <div key={i} className="h-32 bg-slate-100 rounded-lg animate-pulse" />
                ))}
              </div>
            )}

            {/* Summary Stats Dashboard & Test Coverage Progress Bar */}
            {!isSuggestLoading && (
              <div className="border border-slate-200 rounded-lg bg-white overflow-hidden">
                {/* 3-Column KPI Strip: Negative vs Positive Cases & Balance */}
                <div className="grid grid-cols-3 divide-x divide-slate-200 bg-slate-50/70">
                  <div className="px-3.5 py-3">
                    <div className="text-[11px] font-medium text-slate-500">Negative cases</div>
                    <div className="mt-1 flex items-baseline gap-1.5">
                      <span className="font-mono text-xl font-semibold tabular-nums text-amber-700">
                        {stagedNegativeCount}
                      </span>
                      <span className="text-[11px] text-slate-500">missing</span>
                    </div>
                    <div className="mt-0.5 text-[11px] font-mono tabular-nums text-slate-500">
                      {suggestCoverageSummary
                        ? `${existingNegCount} in sheet`
                        : activeSheetTitle
                        ? 'Run analysis'
                        : 'No sheet'}
                    </div>
                  </div>

                  <div className="px-3.5 py-3">
                    <div className="text-[11px] font-medium text-slate-500">Positive cases</div>
                    <div className="mt-1 flex items-baseline gap-1.5">
                      <span className="font-mono text-xl font-semibold tabular-nums text-emerald-700">
                        {stagedPositiveCount}
                      </span>
                      <span className="text-[11px] text-slate-500">missing</span>
                    </div>
                    <div className="mt-0.5 text-[11px] font-mono tabular-nums text-slate-500">
                      {suggestCoverageSummary
                        ? `${existingPosCount} in sheet`
                        : activeSheetTitle
                        ? 'Run analysis'
                        : 'No sheet'}
                    </div>
                  </div>

                  <div className="px-3.5 py-3">
                    <div className="text-[11px] font-medium text-slate-500">Neg / Pos split</div>
                    <div className="mt-1 font-mono text-xl font-semibold tabular-nums text-slate-900">
                      {totalCombinedCases > 0 ? `${negSharePct}/${posSharePct}` : '—'}
                    </div>
                    <div className="mt-0.5 text-[11px] font-mono tabular-nums text-slate-500">
                      {totalCombinedCases > 0
                        ? `${totalCombinedCases} total cases`
                        : `${existingRowCount} sheet rows`}
                    </div>
                  </div>
                </div>

                {/* Test Coverage Progress Bar */}
                <div className="px-4 py-3.5 border-t border-slate-200 space-y-2">
                  <div className="flex items-baseline justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-semibold text-slate-900">Test Coverage</span>
                      <span className={`text-[11px] font-medium ${coverageStatusColor}`}>
                        {coverageStatusLabel}
                      </span>
                    </div>
                    <div className="font-mono text-xs font-semibold tabular-nums text-slate-900">
                      {hasCoverageData ? (
                        addedCoveragePct > 0 ? (
                          <span>
                            {baseCoveragePct}%{' '}
                            <span className="text-slate-400 font-normal">→</span>{' '}
                            <span className="text-emerald-700">{projectedCoveragePct}%</span>
                          </span>
                        ) : (
                          <span>{baseCoveragePct}%</span>
                        )
                      ) : (
                        <span className="text-slate-400">0%</span>
                      )}
                    </div>
                  </div>

                  <div
                    role="progressbar"
                    aria-label="Test coverage percentage"
                    aria-valuenow={projectedCoveragePct}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    className="h-2.5 w-full bg-slate-100 rounded-full overflow-hidden flex"
                  >
                    {baseCoveragePct > 0 && (
                      <div
                        className="h-full bg-slate-800 transition-all duration-300"
                        style={{ width: `${baseCoveragePct}%` }}
                        title={`Current sheet coverage: ${baseCoveragePct}%`}
                      />
                    )}
                    {addedCoveragePct > 0 && (
                      <div
                        className="h-full bg-emerald-600 transition-all duration-300"
                        style={{ width: `${addedCoveragePct}%` }}
                        title={`Added coverage from ${selectedSuggestionCount} selected scenarios: +${addedCoveragePct}%`}
                      />
                    )}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[11px] text-slate-500">
                    {hasCoverageData ? (
                      <div className="flex items-center gap-2 font-mono tabular-nums">
                        <span>Current: {baseCoveragePct}%</span>
                        <span aria-hidden="true">·</span>
                        <span className="text-emerald-700">
                          Selected (+{selectedSuggestionCount}): +{addedCoveragePct}%
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="text-slate-800 font-medium">
                          Projected: {projectedCoveragePct}%
                        </span>
                      </div>
                    ) : (
                      <span>
                        Click <strong className="font-medium text-slate-800">Analyze Tab</strong> to measure coverage across {existingRowCount} active sheet row{existingRowCount === 1 ? '' : 's'}.
                      </span>
                    )}
                  </div>

                  {suggestCoverageSummary?.coverageNote && (
                    <p className="text-[11px] text-slate-600 leading-relaxed pt-1 border-t border-slate-100">
                      {suggestCoverageSummary.coverageNote}
                    </p>
                  )}
                </div>
              </div>
            )}

            {!isSuggestLoading && stagedSuggestions.length === 0 && !suggestError && (
              <div className="border border-slate-200 rounded-lg p-5 bg-slate-50/70 space-y-2">
                <p className="text-xs font-medium text-slate-800">
                  Coverage gap analysis (up to 80 rows)
                </p>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Click <strong className="font-medium text-slate-900">Analyze Tab</strong> to scan your active test suite for missing negative cases, boundary values, permission checks, empty/invalid inputs, async edge cases, and duplicate prevention. Nothing is written until you edit and confirm.
                </p>
              </div>
            )}

            {!isSuggestLoading && stagedSuggestions.length > 0 && (
              <div className="space-y-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2 p-3 bg-slate-50 border border-slate-200 rounded-lg">
                  <div className="flex items-center gap-2 flex-wrap">
                    <div className="flex items-center gap-0.5 p-0.5 bg-slate-200/70 rounded-md">
                      {(
                        [
                          ['all', `All (${stagedSuggestions.length})`],
                          ['negative', `Negative (${stagedNegativeCount})`],
                          ['positive', `Positive (${stagedPositiveCount})`],
                        ] as Array<['all' | 'negative' | 'positive', string]>
                      ).map(([filterId, label]) => (
                        <button
                          key={filterId}
                          type="button"
                          onClick={() => setSuggestionTypeFilter(filterId)}
                          className={`px-2 py-1 text-[11px] font-medium rounded transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                            suggestionTypeFilter === filterId
                              ? 'bg-white text-slate-900 shadow-xs'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                    <span className="text-[11px] text-slate-500 font-mono tabular-nums whitespace-nowrap">
                      {selectedSuggestionCount}/{stagedSuggestions.length} selected
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        onToggleAllSuggestions(selectedSuggestionCount < stagedSuggestions.length)
                      }
                      className="text-[11px] font-medium text-emerald-700 hover:text-emerald-900 cursor-pointer whitespace-nowrap"
                    >
                      {selectedSuggestionCount < stagedSuggestions.length ? 'Select all' : 'Deselect all'}
                    </button>
                  </div>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <button
                      type="button"
                      onClick={() => {
                        const chosen = stagedSuggestions.filter((s) => s.selected);
                        const list = chosen.length > 0 ? chosen : stagedSuggestions;
                        exportSuggestionsToCsv(list, `${activeSheetTitle || 'sheet'}_ai_suggestions`);
                      }}
                      className="inline-flex items-center gap-1 px-2 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <Download className="w-3.5 h-3.5 text-slate-500" />
                      <span>CSV</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const chosen = stagedSuggestions.filter((s) => s.selected);
                        const list = chosen.length > 0 ? chosen : stagedSuggestions;
                        exportSuggestionsToPdf(
                          list,
                          'AI Missing Scenario Suggestions',
                          activeSheetTitle ? `Analyzed from tab: ${activeSheetTitle}` : undefined,
                          `${activeSheetTitle || 'sheet'}_ai_suggestions`
                        );
                      }}
                      className="inline-flex items-center gap-1 px-2 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <FileText className="w-3.5 h-3.5 text-slate-500" />
                      <span>PDF</span>
                    </button>
                    <button
                      type="button"
                      onClick={onAddBlankSuggestion}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Add</span>
                    </button>
                    <button
                      type="button"
                      disabled={selectedSuggestionCount === 0}
                      onClick={onCommitSuggestions}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#3730A3] rounded-md hover:bg-[#312E81] transition-colors cursor-pointer disabled:opacity-40 whitespace-nowrap shrink-0"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>Write to AI_Suggestions</span>
                    </button>
                  </div>
                </div>

                {filteredSuggestions.length === 0 ? (
                  <div className="border border-slate-200 rounded-lg p-4 bg-slate-50/70 text-xs text-slate-600 text-center">
                    No {suggestionTypeFilter} scenarios in the current list. Switch back to{' '}
                    <button
                      type="button"
                      onClick={() => setSuggestionTypeFilter('all')}
                      className="font-medium text-slate-900 underline cursor-pointer"
                    >
                      All
                    </button>{' '}
                    to view every scenario.
                  </div>
                ) : (
                  <div className="space-y-3">
                    {filteredSuggestions.map((item, idx) => (
                      <div
                        key={item.localId}
                        className={`border rounded-lg p-3.5 space-y-2.5 transition-colors ${
                          item.selected
                            ? 'border-slate-200 bg-white'
                            : 'border-slate-200/70 bg-slate-50/70 opacity-65'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 flex-1 min-w-0">
                            <input
                              type="checkbox"
                              checked={item.selected}
                              onChange={(e) =>
                                onUpdateSuggestion(item.localId, { selected: e.target.checked })
                              }
                              className="rounded border-slate-300 text-slate-900 cursor-pointer"
                            />
                            <span className="font-mono text-[11px] text-slate-400 tabular-nums shrink-0">
                              #{idx + 1}
                            </span>
                            <input
                              type="text"
                              value={item.section}
                              onChange={(e) =>
                                onUpdateSuggestion(item.localId, { section: e.target.value })
                              }
                              placeholder="Section / Module"
                              className="flex-1 min-w-0 px-2 py-1 text-xs font-medium bg-slate-50 border border-slate-200 rounded text-slate-800"
                            />
                            <div
                              role="group"
                              aria-label="Case type"
                              className="flex items-center gap-0.5 p-0.5 bg-slate-100 rounded-md shrink-0"
                            >
                              <button
                                type="button"
                                onClick={() =>
                                  onUpdateSuggestion(item.localId, { case_type: 'negative' })
                                }
                                className={`px-1.5 py-0.5 text-[11px] font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
                                  item.case_type === 'negative'
                                    ? 'bg-white text-amber-800 shadow-xs'
                                    : 'text-slate-500 hover:text-slate-800'
                                }`}
                              >
                                Negative
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  onUpdateSuggestion(item.localId, { case_type: 'positive' })
                                }
                                className={`px-1.5 py-0.5 text-[11px] font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
                                  item.case_type === 'positive'
                                    ? 'bg-white text-emerald-800 shadow-xs'
                                    : 'text-slate-500 hover:text-slate-800'
                                }`}
                              >
                                Positive
                              </button>
                            </div>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            {onAskAgentAboutCase && (
                              <button
                                type="button"
                                onClick={() =>
                                  onAskAgentAboutCase(
                                    `I have a doubt about suggested missing scenario #${idx + 1} ("${item.description}"): why is this scenario important, how should I execute it, and what exact test data should I use?`,
                                    'generated',
                                    false
                                  )
                                }
                                title={`Ask AI a doubt about scenario #${idx + 1}`}
                                className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold text-[#3730A3] bg-[#EEF2FF] border border-[#3730A3]/20 rounded hover:bg-[#3730A3]/15 cursor-pointer"
                              >
                                <Bot className="w-3 h-3 text-[#F97316]" />
                                <span>Ask AI</span>
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => onRemoveSuggestion(item.localId)}
                              title="Discard suggestion"
                              className="p-1 text-slate-400 hover:text-red-600 cursor-pointer shrink-0"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>

                        <div className="space-y-2">
                          <input
                            type="text"
                            value={item.description}
                            onChange={(e) =>
                              onUpdateSuggestion(item.localId, { description: e.target.value })
                            }
                            placeholder="Verify that ..."
                            className="w-full px-2.5 py-1.5 text-xs font-medium bg-white border border-slate-200 rounded text-slate-900"
                          />
                          <textarea
                            rows={3}
                            value={item.procedure}
                            onChange={(e) =>
                              onUpdateSuggestion(item.localId, { procedure: e.target.value })
                            }
                            placeholder="1. ..."
                            className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded text-slate-700 leading-relaxed"
                          />
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            <textarea
                              rows={2}
                              value={item.test_data}
                              onChange={(e) =>
                                onUpdateSuggestion(item.localId, { test_data: e.target.value })
                              }
                              placeholder="Test Data"
                              className="w-full px-2.5 py-1.5 text-xs font-mono bg-slate-50 border border-slate-200 rounded text-slate-800"
                            />
                            <textarea
                              rows={2}
                              value={item.expected_result}
                              onChange={(e) =>
                                onUpdateSuggestion(item.localId, { expected_result: e.target.value })
                              }
                              placeholder="Expected Result (what it should perform, e.g. System should...)"
                              className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded text-slate-800"
                            />
                          </div>
                          <input
                            type="text"
                            value={item.qa_mentor_tip}
                            onChange={(e) =>
                              onUpdateSuggestion(item.localId, { qa_mentor_tip: e.target.value })
                            }
                            placeholder="Why this matters (QA Mentor tip)"
                            className="w-full px-2.5 py-1.5 text-[11px] bg-[#FFF7ED] border border-[#F97316]/30 rounded text-[#18181B]"
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* ================= TAB 4: FILL TEST DATA FOR SELECTED ROW ================= */}
        {activeTab === 'testdata' && (
          <div className="space-y-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="font-display text-base font-semibold text-[#18181B]">
                  Fill Test Data for Active Row
                </h2>
                <p className="text-xs text-zinc-500 mt-0.5">
                  {activeRowIndex !== null
                    ? `Active row: Row ${activeRowIndex} in ${activeSheetTitle || 'sheet'}`
                    : 'Click any test case row (Row 2+) in the grid first.'}
                </p>
              </div>
              <button
                type="button"
                onClick={onRunFillTestData}
                disabled={activeRowIndex === null || isFillLoading}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#3730A3] rounded-md hover:bg-[#312E81] transition-colors cursor-pointer disabled:opacity-40 whitespace-nowrap shrink-0"
              >
                {isFillLoading ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Generating...</span>
                  </>
                ) : (
                  <span>Generate Data</span>
                )}
              </button>
            </div>

            {fillError && (
              <div className="flex items-start gap-2 p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
                <span>{fillError}</span>
              </div>
            )}

            {isFillLoading && (
              <div className="space-y-3 py-2">
                <div className="h-20 bg-slate-100 rounded-lg animate-pulse" />
                <div className="h-36 bg-slate-100 rounded-lg animate-pulse" />
              </div>
            )}

            {!isFillLoading && !fillDraft && !fillError && (
              <div className="border border-slate-200 rounded-lg p-5 bg-slate-50/70 space-y-2">
                <p className="text-xs font-medium text-slate-800">
                  Single-row realistic Test Data generator
                </p>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Click any test case row in the table and choose <strong className="font-medium text-slate-900">Fill Test Data</strong>. You can review and edit the generated values before writing them to the mapped Test Data column with green (<span className="font-mono">#C6EFCE</span>) highlighting.
                </p>
              </div>
            )}

            {!isFillLoading && fillDraft && (
              <div className="space-y-4">
                <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg space-y-1.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono font-semibold text-slate-900">
                      Row {fillDraft.rowIndex} · {fillDraft.testId || 'No ID'}
                    </span>
                    <span className="font-mono text-[11px] text-emerald-700 font-medium">
                      Target: {fillDraft.targetA1}
                    </span>
                  </div>
                  <p className="text-slate-700 leading-relaxed">
                    {fillDraft.description || '(No description)'}
                  </p>
                </div>

                {fillDraft.currentTestData && (
                  <div className="space-y-1">
                    <span className="text-[11px] font-medium text-slate-500">
                      Existing Cell Value ({fillDraft.targetA1})
                    </span>
                    <pre className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs font-mono text-slate-600 whitespace-pre-wrap break-words">
                      {fillDraft.currentTestData}
                    </pre>
                  </div>
                )}

                <div className="space-y-1.5">
                  <label
                    htmlFor="generated-test-data"
                    className="block text-xs font-medium text-slate-800"
                  >
                    Generated Test Data (Editable before saving)
                  </label>
                  <textarea
                    id="generated-test-data"
                    rows={7}
                    value={fillDraft.generatedTestData}
                    onChange={(e) => onUpdateFillDraftText(e.target.value)}
                    className="w-full p-3 text-xs font-mono bg-[#C6EFCE]/30 border border-emerald-300 rounded-lg text-slate-900 focus:outline-none focus:border-emerald-600 leading-relaxed"
                  />
                  {fillDraft.rationale && (
                    <p className="text-[11px] text-slate-600 leading-relaxed">
                      {fillDraft.rationale}
                    </p>
                  )}
                </div>

                <div className="flex items-center justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={onRunFillTestData}
                    className="px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer"
                  >
                    Regenerate
                  </button>
                  <button
                    type="button"
                    disabled={!fillDraft.generatedTestData.trim()}
                    onClick={onCommitFillTestData}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#3730A3] rounded-md hover:bg-[#312E81] transition-colors cursor-pointer disabled:opacity-40 whitespace-nowrap"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>Write to {fillDraft.targetA1}</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
