import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bug,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Code2,
  Copy,
  Download,
  FlaskConical,
  LayoutGrid,
  MessageSquareText,
  Pencil,
  Plus,
  RotateCcw,
  ShieldAlert,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  countMissingDefaultHubItems,
  createDefaultQaHubData,
  mergeNewDefaultHubItems,
  type A11yPerfItem,
  type AtomicSchemaField,
  type CoverageCategory,
  type GoodVsBadExample,
  type ModuleChecklist,
  type ModuleChecklistItem,
  type PlaywrightComparisonSnippet,
  type PreReviewItem,
  type QaHubContentData,
  type RtmRow,
  type SeniorSuggestion,
  type SeniorUpdate,
  type SeverityGuideItem,
  type TestDesignTechnique,
} from '../data/qaStandardsData';
import { exportRowsToCsv } from '../lib/exportUtils';
import { loadQaHubFromFirestore, saveQaHubInFirestore } from '../lib/firestoreStore';
import { SeniorReviewPanel } from './qahub/SeniorReviewPanel';

type HubTab =
  | 'matrix'
  | 'checklists'
  | 'examples'
  | 'bugguide'
  | 'playwright'
  | 'sandbox'
  | 'prereview'
  | 'senior';

interface QAStandardsHubProps {
  firebaseUid?: string | null;
  isAdmin?: boolean;
  currentUserName?: string;
}

const LS_HUB_KEY = 'qa_mentor_hub_v2';

const SANDBOX_ROWS = [
  { id: 1, name: 'Asha Menon', role: 'QA Lead', age: 9 },
  { id: 2, name: 'Rohan Das', role: 'Automation Engineer', age: 29 },
  { id: 3, name: 'Meera Iyer', role: 'Manual Tester', age: 10 },
  { id: 4, name: 'Vikram Nair', role: 'QA Analyst', age: 2 },
];

function readLocalHubData(): QaHubContentData {
  const defaults = createDefaultQaHubData();
  try {
    const raw = localStorage.getItem(LS_HUB_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<QaHubContentData>;
    return {
      coverageMatrix:
        Array.isArray(parsed.coverageMatrix) && parsed.coverageMatrix.length > 0
          ? parsed.coverageMatrix
          : defaults.coverageMatrix,
      atomicSchema:
        Array.isArray(parsed.atomicSchema) && parsed.atomicSchema.length > 0
          ? parsed.atomicSchema
          : defaults.atomicSchema,
      rtmRows: Array.isArray(parsed.rtmRows) ? parsed.rtmRows : defaults.rtmRows,
      moduleChecklists:
        Array.isArray(parsed.moduleChecklists) && parsed.moduleChecklists.length > 0
          ? parsed.moduleChecklists
          : defaults.moduleChecklists,
      goodVsBad: Array.isArray(parsed.goodVsBad) ? parsed.goodVsBad : defaults.goodVsBad,
      severityGuide: Array.isArray(parsed.severityGuide)
        ? parsed.severityGuide
        : defaults.severityGuide,
      designTechniques: Array.isArray(parsed.designTechniques)
        ? parsed.designTechniques
        : defaults.designTechniques,
      playwrightChecklist: Array.isArray(parsed.playwrightChecklist)
        ? parsed.playwrightChecklist
        : defaults.playwrightChecklist,
      a11yBasics: Array.isArray(parsed.a11yBasics) ? parsed.a11yBasics : defaults.a11yBasics,
      playwrightSnippets: Array.isArray(parsed.playwrightSnippets)
        ? parsed.playwrightSnippets
        : defaults.playwrightSnippets,
      preReviewItems:
        Array.isArray(parsed.preReviewItems) && parsed.preReviewItems.length > 0
          ? parsed.preReviewItems
          : defaults.preReviewItems,
      checkedModuleIds: Array.isArray(parsed.checkedModuleIds)
        ? parsed.checkedModuleIds
        : defaults.checkedModuleIds,
      checkedPreIds: Array.isArray(parsed.checkedPreIds)
        ? parsed.checkedPreIds
        : defaults.checkedPreIds,
      seniorSuggestions: Array.isArray(parsed.seniorSuggestions)
        ? parsed.seniorSuggestions
        : defaults.seniorSuggestions,
      seniorUpdates: Array.isArray(parsed.seniorUpdates)
        ? parsed.seniorUpdates
        : defaults.seniorUpdates,
    };
  } catch {
    return defaults;
  }
}

export function QAStandardsHub({
  firebaseUid = null,
  isAdmin = false,
  currentUserName = 'QA Tester',
}: QAStandardsHubProps) {
  const [activeTab, setActiveTab] = useState<HubTab>('matrix');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [confirmResetAll, setConfirmResetAll] = useState(false);
  const [confirmDeleteKey, setConfirmDeleteKey] = useState<string | null>(null);

  // Unified editable QA Hub state
  const [hub, setHub] = useState<QaHubContentData>(() => readLocalHubData());
  const [cloudSynced, setCloudSynced] = useState(false);
  const hydratedRef = useRef(false);
  const saveTimerRef = useRef<number | null>(null);

  const notify = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => {
      setToastMsg((cur) => (cur === msg ? null : cur));
    }, 2800);
  };

  // Load from Firestore once when verified firebaseUid is available
  useEffect(() => {
    if (!firebaseUid) {
      hydratedRef.current = true;
      setCloudSynced(false);
      return;
    }
    let cancelled = false;
    loadQaHubFromFirestore(firebaseUid)
      .then((remote) => {
        if (cancelled) return;
        if (remote) {
          setHub(remote);
          setCloudSynced(true);
        } else {
          // Initialize cloud document on first visit so Senior QA Admin can review it too
          const localData = readLocalHubData();
          saveQaHubInFirestore(firebaseUid, localData)
            .then(() => {
              if (!cancelled) setCloudSynced(true);
            })
            .catch(() => {});
        }
        hydratedRef.current = true;
      })
      .catch(() => {
        if (!cancelled) hydratedRef.current = true;
      });
    return () => {
      cancelled = true;
    };
  }, [firebaseUid]);

  // Persist to localStorage immediately + debounced Firestore write
  useEffect(() => {
    try {
      localStorage.setItem(LS_HUB_KEY, JSON.stringify(hub));
    } catch {
      // ignore storage quota errors
    }
    if (!firebaseUid || !hydratedRef.current) return;
    if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    saveTimerRef.current = window.setTimeout(() => {
      saveQaHubInFirestore(firebaseUid, hub)
        .then(() => setCloudSynced(true))
        .catch(() => setCloudSynced(false));
    }, 1000);
    return () => {
      if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    };
  }, [hub, firebaseUid]);

  const updateHub = (updater: (prev: QaHubContentData) => QaHubContentData, msg?: string) => {
    setHub(updater);
    if (msg) notify(msg);
  };

  // --- Matrix & Schema editor state ---
  const [matrixEdit, setMatrixEdit] = useState<{
    mode: 'add' | 'edit';
    id: number;
    category: string;
    coreScenarios: string;
    missedExamples: string;
  } | null>(null);

  const [schemaEdit, setSchemaEdit] = useState<{
    mode: 'add' | 'edit';
    index: number;
    field: string;
    rule: string;
  } | null>(null);

  // --- RTM editor state ---
  const [rtmDraft, setRtmDraft] = useState({
    reqId: '',
    requirement: '',
    happyIds: '',
    negativeIds: '',
    boundaryIds: '',
  });
  const [editingRtmId, setEditingRtmId] = useState<string | null>(null);

  // --- Module checklists state ---
  const [selectedModuleId, setSelectedModuleId] = useState<string>(
    hub.moduleChecklists[0]?.id || 'auth'
  );
  const [moduleForm, setModuleForm] = useState<{
    mode: 'add' | 'edit';
    id: string;
    module: string;
    summary: string;
  } | null>(null);
  const [checkItemForm, setCheckItemForm] = useState<{
    mode: 'add' | 'edit';
    id: string;
    label: string;
    type: ModuleChecklistItem['type'];
  } | null>(null);

  // --- Good vs Bad editor state ---
  const [exampleForm, setExampleForm] = useState<{
    mode: 'add' | 'edit';
    id: string;
    topic: string;
    badTitle: string;
    badSteps: string;
    badTestData: string;
    badExpected: string;
    badActual: string;
    badFlaw: string;
    goodTestId: string;
    goodTitle: string;
    goodPreconditions: string;
    goodStepsText: string;
    goodTestData: string;
    goodExpected: string;
    goodPriority: string;
    goodSeverity: string;
  } | null>(null);

  // --- Bug Report builder & Guide editors ---
  const [bugDraft, setBugDraft] = useState({
    title: 'Register form accepts 1-character Full Name on Submit',
    environment: 'Chrome 131 · Desktop 1280×720 · https://qa-automation-invn.onrender.com',
    preconditions: 'User is signed out and on the Register tab.',
    steps:
      '1. Open Register tab.\n2. Enter "A" in Full Name.\n3. Fill valid Mobile, Email, Password, Confirm Password.\n4. Click Register.',
    expected: 'Inline error "Please enter your full name (2 to 80 characters)." should appear.',
    actual: 'Form submits without showing validation error.',
    severity: 'Medium',
    priority: 'P2',
    evidence: 'Attach screenshot / Playwright trace link.',
  });
  const [sevEdit, setSevEdit] = useState<{
    mode: 'add' | 'edit';
    index: number;
    level: string;
    example: string;
  } | null>(null);
  const [techEdit, setTechEdit] = useState<{
    mode: 'add' | 'edit';
    index: number;
    name: string;
    when: string;
    example: string;
  } | null>(null);

  // --- Playwright hub editors ---
  const [pwCheckEdit, setPwCheckEdit] = useState<{
    mode: 'add' | 'edit';
    index: number;
    text: string;
  } | null>(null);
  const [a11yEdit, setA11yEdit] = useState<{
    mode: 'add' | 'edit';
    index: number;
    title: string;
    detail: string;
  } | null>(null);
  const [snippetEdit, setSnippetEdit] = useState<{
    mode: 'add' | 'edit';
    id: string;
    title: string;
    summary: string;
    pythonCode: string;
    tsCode: string;
  } | null>(null);

  // --- Pre-Review 10-Point Gate editor ---
  const [preEdit, setPreEdit] = useState<{
    mode: 'add' | 'edit';
    id: string;
    category: string;
    text: string;
  } | null>(null);

  // --- Practice Sandbox state (intentional bugs for training!) ---
  const [revealBugs, setRevealBugs] = useState(false);
  const [sbLoginEmail, setSbLoginEmail] = useState('');
  const [sbLoginPassword, setSbLoginPassword] = useState('');
  const [sbLoginMsg, setSbLoginMsg] = useState<string | null>(null);
  const [sbRegName, setSbRegName] = useState('');
  const [sbRegMsg, setSbRegMsg] = useState<string | null>(null);
  const [sbSearch, setSbSearch] = useState('');
  const [sbSortAsc, setSbSortAsc] = useState(true);
  const [sbModalOpen, setSbModalOpen] = useState(false);
  const [sbFileMsg, setSbFileMsg] = useState<string | null>(null);

  const checkedModuleSet = useMemo(() => new Set(hub.checkedModuleIds), [hub.checkedModuleIds]);
  const checkedPreSet = useMemo(() => new Set(hub.checkedPreIds), [hub.checkedPreIds]);

  const copyText = (key: string, text: string) => {
    navigator.clipboard.writeText(text).catch(() => {});
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1600);
  };

  const toggleModuleCheck = (id: string) => {
    updateHub((prev) => {
      const set = new Set(prev.checkedModuleIds);
      if (set.has(id)) set.delete(id);
      else set.add(id);
      return { ...prev, checkedModuleIds: [...set] };
    });
  };

  const togglePreCheck = (id: string) => {
    updateHub((prev) => {
      const set = new Set(prev.checkedPreIds);
      if (set.has(id)) set.delete(id);
      else set.add(id);
      return { ...prev, checkedPreIds: [...set] };
    });
  };

  const activeModule = useMemo(
    () =>
      hub.moduleChecklists.find((m) => m.id === selectedModuleId) ||
      hub.moduleChecklists[0] ||
      null,
    [hub.moduleChecklists, selectedModuleId]
  );

  const activeModuleDone = activeModule
    ? activeModule.items.filter((i) => checkedModuleSet.has(i.id)).length
    : 0;
  const activeModulePct =
    activeModule && activeModule.items.length > 0
      ? Math.round((activeModuleDone / activeModule.items.length) * 100)
      : 0;

  const preReviewPct =
    hub.preReviewItems.length > 0
      ? Math.round((checkedPreSet.size / hub.preReviewItems.length) * 100)
      : 0;

  const rtmGapCount = useMemo(
    () => hub.rtmRows.filter((r) => !r.negativeIds.trim() || !r.boundaryIds.trim()).length,
    [hub.rtmRows]
  );

  const openSeniorCount = useMemo(
    () => hub.seniorSuggestions.filter((s) => s.status === 'Open').length,
    [hub.seniorSuggestions]
  );

  const missingDefaultsCount = useMemo(() => countMissingDefaultHubItems(hub), [hub]);

  const handleMergeNewStandards = () => {
    updateHub(
      (prev) => mergeNewDefaultHubItems(prev),
      `Added ${missingDefaultsCount} new coverage standards without overwriting your edits.`
    );
  };

  const bugMarkdown = useMemo(
    () =>
      `## Bug Report: ${bugDraft.title}\n- **Severity:** ${bugDraft.severity} | **Priority:** ${bugDraft.priority}\n- **Environment:** ${bugDraft.environment}\n- **Preconditions:** ${bugDraft.preconditions}\n\n### Steps to Reproduce\n${bugDraft.steps}\n\n### Expected Result\n${bugDraft.expected}\n\n### Actual Result\n${bugDraft.actual}\n\n### Evidence / Logs\n${bugDraft.evidence}`,
    [bugDraft]
  );

  const filteredSandboxRows = useMemo(() => {
    const q = sbSearch.trim().toLowerCase();
    const list = SANDBOX_ROWS.filter(
      (r) => !q || r.name.toLowerCase().includes(q) || r.role.toLowerCase().includes(q)
    );
    // INTENTIONAL BUG: alphabetical string sort on numeric age (10 comes before 2!)
    return [...list].sort((a, b) => {
      const cmp = String(a.age).localeCompare(String(b.age));
      return sbSortAsc ? cmp : -cmp;
    });
  }, [sbSearch, sbSortAsc]);

  // --- Save handlers ---
  const handleSaveMatrix = () => {
    if (!matrixEdit || !matrixEdit.category.trim()) return;
    if (matrixEdit.mode === 'add') {
      const nextId =
        hub.coverageMatrix.reduce((max, r) => Math.max(max, r.id), 0) + 1;
      const newRow: CoverageCategory = {
        id: nextId,
        category: matrixEdit.category.trim(),
        coreScenarios: matrixEdit.coreScenarios.trim(),
        missedExamples: matrixEdit.missedExamples.trim(),
      };
      updateHub(
        (prev) => ({ ...prev, coverageMatrix: [...prev.coverageMatrix, newRow] }),
        `Added coverage category "${newRow.category}".`
      );
    } else {
      updateHub(
        (prev) => ({
          ...prev,
          coverageMatrix: prev.coverageMatrix.map((r) =>
            r.id === matrixEdit.id
              ? {
                  ...r,
                  category: matrixEdit.category.trim(),
                  coreScenarios: matrixEdit.coreScenarios.trim(),
                  missedExamples: matrixEdit.missedExamples.trim(),
                }
              : r
          ),
        }),
        'Updated coverage category.'
      );
    }
    setMatrixEdit(null);
  };

  const handleSaveSchema = () => {
    if (!schemaEdit || !schemaEdit.field.trim() || !schemaEdit.rule.trim()) return;
    const item: AtomicSchemaField = {
      field: schemaEdit.field.trim(),
      rule: schemaEdit.rule.trim(),
    };
    if (schemaEdit.mode === 'add') {
      updateHub(
        (prev) => ({ ...prev, atomicSchema: [...prev.atomicSchema, item] }),
        'Added atomic schema field.'
      );
    } else {
      updateHub(
        (prev) => ({
          ...prev,
          atomicSchema: prev.atomicSchema.map((s, idx) =>
            idx === schemaEdit.index ? item : s
          ),
        }),
        'Updated atomic schema field.'
      );
    }
    setSchemaEdit(null);
  };

  const handleSaveRtm = () => {
    if (!rtmDraft.reqId.trim() || !rtmDraft.requirement.trim()) return;
    if (editingRtmId) {
      updateHub(
        (prev) => ({
          ...prev,
          rtmRows: prev.rtmRows.map((r) =>
            r.id === editingRtmId
              ? {
                  ...r,
                  reqId: rtmDraft.reqId.trim(),
                  requirement: rtmDraft.requirement.trim(),
                  happyIds: rtmDraft.happyIds.trim(),
                  negativeIds: rtmDraft.negativeIds.trim(),
                  boundaryIds: rtmDraft.boundaryIds.trim(),
                }
              : r
          ),
        }),
        `Updated ${rtmDraft.reqId.trim()}.`
      );
      setEditingRtmId(null);
    } else {
      const next: RtmRow = {
        id: `rtm-${Date.now()}`,
        reqId: rtmDraft.reqId.trim(),
        requirement: rtmDraft.requirement.trim(),
        happyIds: rtmDraft.happyIds.trim(),
        negativeIds: rtmDraft.negativeIds.trim(),
        boundaryIds: rtmDraft.boundaryIds.trim(),
      };
      updateHub(
        (prev) => ({ ...prev, rtmRows: [...prev.rtmRows, next] }),
        `Added ${next.reqId} to RTM.`
      );
    }
    setRtmDraft({ reqId: '', requirement: '', happyIds: '', negativeIds: '', boundaryIds: '' });
  };

  const handleSaveModule = () => {
    if (!moduleForm || !moduleForm.module.trim()) return;
    if (moduleForm.mode === 'add') {
      const created: ModuleChecklist = {
        id: `mod-${Date.now()}`,
        module: moduleForm.module.trim(),
        summary: moduleForm.summary.trim() || 'Custom QA checklist module.',
        items: [],
      };
      updateHub(
        (prev) => ({ ...prev, moduleChecklists: [...prev.moduleChecklists, created] }),
        `Added module "${created.module}".`
      );
      setSelectedModuleId(created.id);
    } else {
      updateHub(
        (prev) => ({
          ...prev,
          moduleChecklists: prev.moduleChecklists.map((m) =>
            m.id === moduleForm.id
              ? {
                  ...m,
                  module: moduleForm.module.trim(),
                  summary: moduleForm.summary.trim(),
                }
              : m
          ),
        }),
        'Updated module details.'
      );
    }
    setModuleForm(null);
  };

  const handleSaveCheckItem = () => {
    if (!activeModule || !checkItemForm || !checkItemForm.label.trim()) return;
    if (checkItemForm.mode === 'add') {
      const newItem: ModuleChecklistItem = {
        id: `chk-${Date.now()}`,
        label: checkItemForm.label.trim(),
        type: checkItemForm.type,
      };
      updateHub(
        (prev) => ({
          ...prev,
          moduleChecklists: prev.moduleChecklists.map((m) =>
            m.id === activeModule.id ? { ...m, items: [...m.items, newItem] } : m
          ),
        }),
        'Added checklist item.'
      );
    } else {
      updateHub(
        (prev) => ({
          ...prev,
          moduleChecklists: prev.moduleChecklists.map((m) =>
            m.id === activeModule.id
              ? {
                  ...m,
                  items: m.items.map((it) =>
                    it.id === checkItemForm.id
                      ? { ...it, label: checkItemForm.label.trim(), type: checkItemForm.type }
                      : it
                  ),
                }
              : m
          ),
        }),
        'Updated checklist item.'
      );
    }
    setCheckItemForm(null);
  };

  const handleSaveExample = () => {
    if (!exampleForm || !exampleForm.topic.trim() || !exampleForm.goodTitle.trim()) return;
    const steps = exampleForm.goodStepsText
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean);
    const payload: GoodVsBadExample = {
      id: exampleForm.mode === 'edit' ? exampleForm.id : `ex-${Date.now()}`,
      topic: exampleForm.topic.trim(),
      bad: {
        title: exampleForm.badTitle.trim(),
        steps: exampleForm.badSteps.trim(),
        testData: exampleForm.badTestData.trim(),
        expected: exampleForm.badExpected.trim(),
        actual: exampleForm.badActual.trim(),
        flaw: exampleForm.badFlaw.trim(),
      },
      good: {
        testId: exampleForm.goodTestId.trim() || 'TC-001',
        title: exampleForm.goodTitle.trim(),
        preconditions: exampleForm.goodPreconditions.trim(),
        steps: steps.length > 0 ? steps : ['Execute the flow and assert observable result.'],
        testData: exampleForm.goodTestData.trim(),
        expected: exampleForm.goodExpected.trim(),
        actual: '',
        priority: exampleForm.goodPriority.trim() || 'P2',
        severity: exampleForm.goodSeverity.trim() || 'Medium',
      },
    };
    if (exampleForm.mode === 'add') {
      updateHub(
        (prev) => ({ ...prev, goodVsBad: [...prev.goodVsBad, payload] }),
        'Added Good vs Bad example.'
      );
    } else {
      updateHub(
        (prev) => ({
          ...prev,
          goodVsBad: prev.goodVsBad.map((ex) => (ex.id === exampleForm.id ? payload : ex)),
        }),
        'Updated Good vs Bad example.'
      );
    }
    setExampleForm(null);
  };

  const handleSaveSnippet = () => {
    if (!snippetEdit || !snippetEdit.title.trim()) return;
    const item: PlaywrightComparisonSnippet = {
      id: snippetEdit.mode === 'edit' ? snippetEdit.id : `pw-${Date.now()}`,
      title: snippetEdit.title.trim(),
      summary: snippetEdit.summary.trim(),
      pythonCode: snippetEdit.pythonCode,
      tsCode: snippetEdit.tsCode,
    };
    if (snippetEdit.mode === 'add') {
      updateHub(
        (prev) => ({ ...prev, playwrightSnippets: [...prev.playwrightSnippets, item] }),
        'Added Playwright snippet.'
      );
    } else {
      updateHub(
        (prev) => ({
          ...prev,
          playwrightSnippets: prev.playwrightSnippets.map((s) =>
            s.id === snippetEdit.id ? item : s
          ),
        }),
        'Updated Playwright snippet.'
      );
    }
    setSnippetEdit(null);
  };

  const handleSavePreItem = () => {
    if (!preEdit || !preEdit.category.trim() || !preEdit.text.trim()) return;
    const item: PreReviewItem = {
      id: preEdit.mode === 'edit' ? preEdit.id : `pr-${Date.now()}`,
      category: preEdit.category.trim(),
      text: preEdit.text.trim(),
    };
    if (preEdit.mode === 'add') {
      updateHub(
        (prev) => ({ ...prev, preReviewItems: [...prev.preReviewItems, item] }),
        'Added pre-review gate item.'
      );
    } else {
      updateHub(
        (prev) => ({
          ...prev,
          preReviewItems: prev.preReviewItems.map((p) => (p.id === preEdit.id ? item : p)),
        }),
        'Updated pre-review gate item.'
      );
    }
    setPreEdit(null);
  };

  const handleDeleteModule = (moduleId: string) => {
    const remaining = hub.moduleChecklists.filter((m) => m.id !== moduleId);
    const removedItems = new Set(
      (hub.moduleChecklists.find((m) => m.id === moduleId)?.items || []).map((i) => i.id)
    );
    updateHub(
      (prev) => ({
        ...prev,
        moduleChecklists: prev.moduleChecklists.filter((m) => m.id !== moduleId),
        checkedModuleIds: prev.checkedModuleIds.filter((id) => !removedItems.has(id)),
      }),
      'Removed module checklist.'
    );
    if (selectedModuleId === moduleId) {
      setSelectedModuleId(remaining[0]?.id || '');
    }
    setConfirmDeleteKey(null);
  };

  const handleResetAll = () => {
    const defaults = createDefaultQaHubData();
    setHub(defaults);
    setSelectedModuleId(defaults.moduleChecklists[0].id);
    setConfirmResetAll(false);
    setConfirmDeleteKey(null);
    notify('Restored default Senior QA Hub standards.');
  };

  const tabs: Array<{ id: HubTab; label: string; icon: typeof LayoutGrid; badge?: number }> = [
    { id: 'matrix', label: 'Matrix & RTM', icon: LayoutGrid },
    { id: 'checklists', label: 'Checklists', icon: ClipboardCheck },
    { id: 'examples', label: 'Examples', icon: CheckCircle2 },
    { id: 'bugguide', label: 'Bug & Design', icon: Bug },
    { id: 'playwright', label: 'Playwright', icon: Code2 },
    { id: 'sandbox', label: 'Sandbox', icon: FlaskConical },
    { id: 'prereview', label: 'Pre-Review Gate', icon: ShieldAlert },
    {
      id: 'senior',
      label: 'Senior Review',
      icon: MessageSquareText,
      badge: openSeniorCount,
    },
  ];

  return (
    <div className="flex-1 overflow-y-auto bg-[#FAFAF9]">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-5 sm:py-7 space-y-5">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div className="space-y-1 min-w-0">
            <p className="text-xs font-medium text-[#EA580C]">
              QA Improvement Blueprint · Editable Workspace
            </p>
            <h1 className="font-display text-xl sm:text-2xl font-bold text-[#18181B] tracking-tight">
              QA Standards &amp; Review Hub
            </h1>
            <p className="text-xs sm:text-sm text-zinc-600 max-w-2xl">
              Maintain coverage matrices, module checklists, good vs. bad examples, Playwright snippets, and Senior QA feedback in one place.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3 shrink-0 text-xs">
            <span className="font-mono text-zinc-500 tabular-nums">
              {firebaseUid && cloudSynced ? 'Cloud synced' : 'Saved locally'} · Gate{' '}
              <span className="font-semibold text-[#3730A3]">{preReviewPct}%</span>
            </span>
            {confirmResetAll ? (
              <div className="inline-flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleResetAll}
                  className="min-h-[34px] px-3 py-1 bg-[#EF4444] text-white font-semibold rounded-md cursor-pointer"
                >
                  Confirm Reset
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmResetAll(false)}
                  className="min-h-[34px] px-2.5 py-1 border border-stone-200 bg-white rounded-md cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmResetAll(true)}
                className="min-h-[34px] inline-flex items-center gap-1.5 px-3 py-1.5 text-zinc-700 border border-stone-200 bg-white hover:bg-stone-50 rounded-md cursor-pointer whitespace-nowrap shrink-0"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset Defaults</span>
              </button>
            )}
          </div>
        </div>

        {toastMsg && (
          <div
            role="status"
            className="px-3.5 py-2.5 rounded-lg bg-[#10B981]/10 border border-[#10B981]/30 text-xs font-medium text-[#065F46]"
          >
            {toastMsg}
          </div>
        )}

        {missingDefaultsCount > 0 && (
          <div className="px-4 py-3 rounded-xl bg-[#EEF2FF] border border-[#3730A3]/20 flex flex-wrap items-center justify-between gap-3 text-xs">
            <p className="text-[#1E1B4B]">
              <strong>{missingDefaultsCount} new coverage standards</strong> are available (API/BOLA, Concurrency, WCAG 2.2 AA, Core Web Vitals, Localization, ISO 25010 &amp; ISTQB v4.0 techniques). Your edits and Senior QA notes will be kept intact.
            </p>
            <button
              type="button"
              onClick={handleMergeNewStandards}
              className="min-h-[34px] inline-flex items-center gap-1.5 px-3 py-1.5 font-semibold text-white bg-[#3730A3] hover:bg-[#312E81] rounded-md whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add New Standards</span>
            </button>
          </div>
        )}

        {/* Sub-Navigation: compact select on mobile, single-line underline tabs on sm+ */}
        <div className="sm:hidden">
          <label htmlFor="qa-hub-section" className="sr-only">
            Choose QA Hub section
          </label>
          <select
            id="qa-hub-section"
            value={activeTab}
            onChange={(e) => setActiveTab(e.target.value as HubTab)}
            className="w-full min-h-[40px] px-3 py-2 text-sm font-semibold text-[#18181B] bg-white border border-stone-200 rounded-lg"
          >
            {tabs.map((t) => (
              <option key={t.id} value={t.id}>
                {t.label}
                {typeof t.badge === 'number' && t.badge > 0 ? ` (${t.badge} open)` : ''}
              </option>
            ))}
          </select>
        </div>

        <nav
          aria-label="QA Hub sections"
          className="hidden sm:flex items-center gap-1 overflow-x-auto border-b border-stone-200"
        >
          {tabs.map((t) => {
            const Icon = t.icon;
            const active = activeTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveTab(t.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-2.5 text-xs font-semibold border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer -mb-px ${
                  active
                    ? 'border-[#3730A3] text-[#3730A3]'
                    : 'border-transparent text-zinc-600 hover:text-[#18181B] hover:border-stone-300'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{t.label}</span>
                {typeof t.badge === 'number' && t.badge > 0 && (
                  <span className="ml-0.5 font-mono text-[11px] font-semibold text-[#EA580C] tabular-nums">
                    ({t.badge})
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* TAB 1: Matrix & RTM */}
        {activeTab === 'matrix' && (
          <div className="space-y-6">
            <section className="bg-white border border-stone-200 rounded-xl overflow-hidden">
              <div className="px-4 sm:px-6 py-4 border-b border-stone-200 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="font-display text-sm sm:text-base font-semibold text-[#18181B]">
                    Core Manual Testing Coverage Matrix ({hub.coverageMatrix.length})
                  </h2>
                  <p className="text-xs text-zinc-500 mt-0.5">
                    Walk through, add, or update categories before marking test design complete.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setMatrixEdit({
                        mode: 'add',
                        id: 0,
                        category: '',
                        coreScenarios: '',
                        missedExamples: '',
                      })
                    }
                    className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-white bg-[#3730A3] hover:bg-[#312E81] rounded-md cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Category</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      exportRowsToCsv(
                        ['#', 'Category', 'Core Scenarios', 'Common Missed Examples'],
                        hub.coverageMatrix.map((r) => [
                          String(r.id),
                          r.category,
                          r.coreScenarios,
                          r.missedExamples,
                        ]),
                        'core-manual-qa-coverage-matrix'
                      )
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#3730A3] bg-[#EEF2FF] border border-[#3730A3]/20 rounded-md hover:bg-[#3730A3]/15 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Download CSV</span>
                  </button>
                </div>
              </div>

              {matrixEdit && (
                <div className="p-4 sm:px-6 bg-[#FAFAF9] border-b border-stone-200 grid grid-cols-1 md:grid-cols-3 gap-2.5 text-xs">
                  <input
                    type="text"
                    placeholder="Category name"
                    value={matrixEdit.category}
                    onChange={(e) => setMatrixEdit({ ...matrixEdit, category: e.target.value })}
                    className="px-3 py-2 bg-white border border-stone-200 rounded-md"
                  />
                  <input
                    type="text"
                    placeholder="Core scenarios to include"
                    value={matrixEdit.coreScenarios}
                    onChange={(e) =>
                      setMatrixEdit({ ...matrixEdit, coreScenarios: e.target.value })
                    }
                    className="px-3 py-2 bg-white border border-stone-200 rounded-md"
                  />
                  <input
                    type="text"
                    placeholder="Common missed examples"
                    value={matrixEdit.missedExamples}
                    onChange={(e) =>
                      setMatrixEdit({ ...matrixEdit, missedExamples: e.target.value })
                    }
                    className="px-3 py-2 bg-white border border-stone-200 rounded-md"
                  />
                  <div className="md:col-span-3 flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setMatrixEdit(null)}
                      className="px-3 py-1.5 bg-white border border-stone-200 rounded-md cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={handleSaveMatrix}
                      disabled={!matrixEdit.category.trim()}
                      className="px-3.5 py-1.5 bg-[#3730A3] text-white font-semibold rounded-md disabled:opacity-40 cursor-pointer"
                    >
                      {matrixEdit.mode === 'add' ? 'Add Row' : 'Save Changes'}
                    </button>
                  </div>
                </div>
              )}

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="bg-[#FAFAF9] border-b border-stone-200">
                      <th className="py-2.5 px-4 font-semibold whitespace-nowrap">Category</th>
                      <th className="py-2.5 px-4 font-semibold min-w-[240px]">Core Scenarios</th>
                      <th className="py-2.5 px-4 font-semibold min-w-[200px]">Common Missed Examples</th>
                      <th className="py-2.5 px-3 font-semibold text-right whitespace-nowrap">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100">
                    {hub.coverageMatrix.map((row) => (
                      <tr key={row.id}>
                        <td className="py-2.5 px-4 font-semibold text-[#18181B] whitespace-nowrap align-top">
                          <span className="font-mono text-[#F97316] mr-1.5 tabular-nums">
                            {String(row.id).padStart(2, '0')}.
                          </span>
                          {row.category}
                        </td>
                        <td className="py-2.5 px-4 text-zinc-700 leading-relaxed align-top">
                          {row.coreScenarios}
                        </td>
                        <td className="py-2.5 px-4 text-zinc-500 leading-relaxed align-top">
                          {row.missedExamples}
                        </td>
                        <td className="py-2.5 px-3 text-right align-top whitespace-nowrap">
                          <button
                            type="button"
                            aria-label={`Edit ${row.category}`}
                            onClick={() => setMatrixEdit({ mode: 'edit', ...row })}
                            className="p-1 text-zinc-400 hover:text-[#3730A3] cursor-pointer"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          {confirmDeleteKey === `matrix:${row.id}` ? (
                            <span className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => {
                                  updateHub(
                                    (prev) => ({
                                      ...prev,
                                      coverageMatrix: prev.coverageMatrix.filter((r) => r.id !== row.id),
                                    }),
                                    'Removed category.'
                                  );
                                  setConfirmDeleteKey(null);
                                }}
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
                            </span>
                          ) : (
                            <button
                              type="button"
                              aria-label={`Delete ${row.category}`}
                              onClick={() => setConfirmDeleteKey(`matrix:${row.id}`)}
                              className="p-1 text-zinc-400 hover:text-[#EF4444] cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            {/* Atomic Schema */}
            <section className="bg-white border border-stone-200 rounded-xl p-4 sm:p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-display text-sm sm:text-base font-semibold text-[#18181B]">
                  Standard Atomic Manual Test Case Schema
                </h2>
                <button
                  type="button"
                  onClick={() => setSchemaEdit({ mode: 'add', index: -1, field: '', rule: '' })}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-[#3730A3] bg-[#EEF2FF] rounded-md cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Field</span>
                </button>
              </div>

              {schemaEdit && (
                <div className="p-3 bg-[#FAFAF9] border border-stone-200 rounded-lg grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
                  <input
                    placeholder="Field name"
                    value={schemaEdit.field}
                    onChange={(e) => setSchemaEdit({ ...schemaEdit, field: e.target.value })}
                    className="px-2.5 py-1.5 bg-white border border-stone-200 rounded-md"
                  />
                  <input
                    placeholder="Rule / expectation"
                    value={schemaEdit.rule}
                    onChange={(e) => setSchemaEdit({ ...schemaEdit, rule: e.target.value })}
                    className="sm:col-span-2 px-2.5 py-1.5 bg-white border border-stone-200 rounded-md"
                  />
                  <div className="sm:col-span-3 flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setSchemaEdit(null)}
                      className="px-2.5 py-1 bg-white border border-stone-200 rounded-md cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={handleSaveSchema}
                      disabled={!schemaEdit.field.trim() || !schemaEdit.rule.trim()}
                      className="px-3 py-1 bg-[#3730A3] text-white font-semibold rounded-md disabled:opacity-40 cursor-pointer"
                    >
                      Save
                    </button>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                {hub.atomicSchema.map((item, idx) => (
                  <div
                    key={`${item.field}-${idx}`}
                    className="p-3 rounded-lg bg-[#FAFAF9] border border-stone-200/80 text-xs space-y-1 group"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <p className="font-semibold text-[#18181B]">{item.field}</p>
                      <div className="flex items-center gap-0.5 shrink-0">
                        <button
                          type="button"
                          aria-label={`Edit schema ${item.field}`}
                          onClick={() =>
                            setSchemaEdit({ mode: 'edit', index: idx, field: item.field, rule: item.rule })
                          }
                          className="p-0.5 text-zinc-400 hover:text-[#3730A3] cursor-pointer"
                        >
                          <Pencil className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          aria-label={`Delete schema ${item.field}`}
                          onClick={() =>
                            updateHub(
                              (prev) => ({
                                ...prev,
                                atomicSchema: prev.atomicSchema.filter((_, i) => i !== idx),
                              }),
                              'Removed schema field.'
                            )
                          }
                          className="p-0.5 text-zinc-400 hover:text-[#EF4444] cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                    <p className="text-zinc-600 leading-relaxed">{item.rule}</p>
                  </div>
                ))}
              </div>
            </section>

            {/* Interactive Lightweight RTM */}
            <section className="bg-white border border-stone-200 rounded-xl overflow-hidden">
              <div className="px-4 sm:px-6 py-4 border-b border-stone-200 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="font-display text-sm sm:text-base font-semibold text-[#18181B]">
                    Requirement-to-Test-Case Traceability (RTM)
                  </h2>
                  <p className="text-xs text-zinc-500 mt-0.5">
                    Any requirement missing negative or boundary IDs is flagged before senior review.
                  </p>
                </div>
                <span
                  className={`font-mono text-xs font-semibold tabular-nums ${
                    rtmGapCount > 0 ? 'text-[#B45309]' : 'text-[#059669]'
                  }`}
                >
                  {rtmGapCount > 0 ? `${rtmGapCount} coverage gap(s)` : '0 gaps'}
                </span>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="bg-[#FAFAF9] border-b border-stone-200">
                      <th className="py-2 px-4 font-semibold whitespace-nowrap">Req ID</th>
                      <th className="py-2 px-4 font-semibold min-w-[200px]">Requirement</th>
                      <th className="py-2 px-4 font-semibold">Happy Path IDs</th>
                      <th className="py-2 px-4 font-semibold">Negative IDs</th>
                      <th className="py-2 px-4 font-semibold">Boundary IDs</th>
                      <th className="py-2 px-4 font-semibold whitespace-nowrap">Status</th>
                      <th className="py-2 px-3 font-semibold text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100">
                    {hub.rtmRows.map((row) => {
                      const hasGap = !row.negativeIds.trim() || !row.boundaryIds.trim();
                      return (
                        <tr key={row.id}>
                          <td className="py-2.5 px-4 font-mono font-semibold text-[#3730A3] whitespace-nowrap">
                            {row.reqId}
                          </td>
                          <td className="py-2.5 px-4 text-zinc-700">{row.requirement}</td>
                          <td className="py-2.5 px-4 font-mono text-zinc-700">{row.happyIds || '—'}</td>
                          <td className="py-2.5 px-4 font-mono text-zinc-700">{row.negativeIds || 'Missing'}</td>
                          <td className="py-2.5 px-4 font-mono text-zinc-700">{row.boundaryIds || 'Missing'}</td>
                          <td className="py-2.5 px-4 whitespace-nowrap">
                            {hasGap ? (
                              <span className="inline-flex items-center gap-1 text-[#B45309] font-semibold">
                                <AlertTriangle className="w-3.5 h-3.5" />
                                Gap
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-[#059669] font-semibold">
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                Covered
                              </span>
                            )}
                          </td>
                          <td className="py-2.5 px-3 text-right whitespace-nowrap">
                            <button
                              type="button"
                              aria-label={`Edit ${row.reqId}`}
                              onClick={() => {
                                setEditingRtmId(row.id);
                                setRtmDraft({
                                  reqId: row.reqId,
                                  requirement: row.requirement,
                                  happyIds: row.happyIds,
                                  negativeIds: row.negativeIds,
                                  boundaryIds: row.boundaryIds,
                                });
                              }}
                              className="p-1 text-zinc-400 hover:text-[#3730A3] cursor-pointer"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            {confirmDeleteKey === `rtm:${row.id}` ? (
                              <span className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => {
                                    updateHub(
                                      (prev) => ({
                                        ...prev,
                                        rtmRows: prev.rtmRows.filter((r) => r.id !== row.id),
                                      }),
                                      `Removed ${row.reqId}.`
                                    );
                                    setConfirmDeleteKey(null);
                                  }}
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
                              </span>
                            ) : (
                              <button
                                type="button"
                                aria-label={`Delete ${row.reqId}`}
                                onClick={() => setConfirmDeleteKey(`rtm:${row.id}`)}
                                className="p-1 text-zinc-400 hover:text-[#EF4444] cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className="p-4 bg-[#FAFAF9] border-t border-stone-200 grid grid-cols-1 sm:grid-cols-6 gap-2">
                <input
                  type="text"
                  placeholder="REQ-003"
                  value={rtmDraft.reqId}
                  onChange={(e) => setRtmDraft((d) => ({ ...d, reqId: e.target.value }))}
                  className="px-2.5 py-1.5 text-xs bg-white border border-stone-200 rounded-md"
                />
                <input
                  type="text"
                  placeholder="Requirement description"
                  value={rtmDraft.requirement}
                  onChange={(e) => setRtmDraft((d) => ({ ...d, requirement: e.target.value }))}
                  className="sm:col-span-2 px-2.5 py-1.5 text-xs bg-white border border-stone-200 rounded-md"
                />
                <input
                  type="text"
                  placeholder="Happy TC IDs"
                  value={rtmDraft.happyIds}
                  onChange={(e) => setRtmDraft((d) => ({ ...d, happyIds: e.target.value }))}
                  className="px-2.5 py-1.5 text-xs bg-white border border-stone-200 rounded-md"
                />
                <input
                  type="text"
                  placeholder="Negative TC IDs"
                  value={rtmDraft.negativeIds}
                  onChange={(e) => setRtmDraft((d) => ({ ...d, negativeIds: e.target.value }))}
                  className="px-2.5 py-1.5 text-xs bg-white border border-stone-200 rounded-md"
                />
                <div className="flex gap-1.5">
                  <input
                    type="text"
                    placeholder="BVA TC IDs"
                    value={rtmDraft.boundaryIds}
                    onChange={(e) => setRtmDraft((d) => ({ ...d, boundaryIds: e.target.value }))}
                    className="min-w-0 flex-1 px-2.5 py-1.5 text-xs bg-white border border-stone-200 rounded-md"
                  />
                  <button
                    type="button"
                    onClick={handleSaveRtm}
                    disabled={!rtmDraft.reqId.trim() || !rtmDraft.requirement.trim()}
                    className="px-2.5 py-1.5 text-xs font-semibold text-white bg-[#3730A3] rounded-md hover:bg-[#312E81] disabled:opacity-40 cursor-pointer shrink-0"
                    aria-label={editingRtmId ? 'Save RTM update' : 'Add RTM row'}
                  >
                    {editingRtmId ? <Check className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
                  </button>
                  {editingRtmId && (
                    <button
                      type="button"
                      onClick={() => {
                        setEditingRtmId(null);
                        setRtmDraft({
                          reqId: '',
                          requirement: '',
                          happyIds: '',
                          negativeIds: '',
                          boundaryIds: '',
                        });
                      }}
                      className="px-2 py-1.5 bg-white border border-stone-200 rounded-md cursor-pointer shrink-0"
                      aria-label="Cancel RTM edit"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            </section>
          </div>
        )}

        {/* TAB 2: Module Checklists */}
        {activeTab === 'checklists' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            <div className="lg:col-span-4 bg-white border border-stone-200 rounded-xl overflow-hidden">
              <div className="px-4 py-3 border-b border-stone-200 bg-[#FAFAF9] flex items-center justify-between">
                <span className="text-xs font-semibold text-[#18181B]">
                  Modules ({hub.moduleChecklists.length})
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setModuleForm({ mode: 'add', id: '', module: '', summary: '' })
                  }
                  className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-[#3730A3] bg-[#EEF2FF] rounded cursor-pointer"
                >
                  <Plus className="w-3 h-3" />
                  <span>Add Module</span>
                </button>
              </div>
              {moduleForm && (
                <div className="p-3 bg-[#FAFAF9] border-b border-stone-200 space-y-2 text-xs">
                  <input
                    placeholder="Module name"
                    value={moduleForm.module}
                    onChange={(e) => setModuleForm({ ...moduleForm, module: e.target.value })}
                    className="w-full px-2.5 py-1.5 bg-white border border-stone-200 rounded-md"
                  />
                  <input
                    placeholder="Short summary"
                    value={moduleForm.summary}
                    onChange={(e) => setModuleForm({ ...moduleForm, summary: e.target.value })}
                    className="w-full px-2.5 py-1.5 bg-white border border-stone-200 rounded-md"
                  />
                  <div className="flex justify-end gap-1.5">
                    <button
                      type="button"
                      onClick={() => setModuleForm(null)}
                      className="px-2.5 py-1 bg-white border border-stone-200 rounded cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={handleSaveModule}
                      disabled={!moduleForm.module.trim()}
                      className="px-2.5 py-1 bg-[#3730A3] text-white font-semibold rounded disabled:opacity-40 cursor-pointer"
                    >
                      Save
                    </button>
                  </div>
                </div>
              )}
              <div className="divide-y divide-stone-100">
                {hub.moduleChecklists.map((mod) => {
                  const done = mod.items.filter((i) => checkedModuleSet.has(i.id)).length;
                  const active = activeModule?.id === mod.id;
                  return (
                    <button
                      key={mod.id}
                      type="button"
                      onClick={() => setSelectedModuleId(mod.id)}
                      className={`w-full text-left px-4 py-3 flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                        active ? 'bg-[#EEF2FF] text-[#3730A3]' : 'hover:bg-[#FAFAF9] text-[#18181B]'
                      }`}
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-semibold truncate">{mod.module}</p>
                        <p className="text-[11px] text-zinc-500 truncate mt-0.5">{mod.summary}</p>
                      </div>
                      <span className="font-mono text-[11px] tabular-nums shrink-0 font-semibold">
                        {done}/{mod.items.length}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="lg:col-span-8 bg-white border border-stone-200 rounded-xl p-5 space-y-4">
              {!activeModule ? (
                <p className="text-xs text-zinc-500">Add a module on the left to start building checklists.</p>
              ) : (
                <>
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <h2 className="font-display text-base font-semibold text-[#18181B]">
                        {activeModule.module} Checklist
                      </h2>
                      <p className="text-xs text-zinc-500 mt-0.5">{activeModule.summary}</p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          setCheckItemForm({
                            mode: 'add',
                            id: '',
                            label: '',
                            type: 'positive',
                          })
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-white bg-[#3730A3] rounded-md cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Add Check</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setModuleForm({
                            mode: 'edit',
                            id: activeModule.id,
                            module: activeModule.module,
                            summary: activeModule.summary,
                          })
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-zinc-600 border border-stone-200 rounded-md hover:bg-stone-50 cursor-pointer"
                      >
                        <Pencil className="w-3 h-3" />
                        <span>Edit</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          exportRowsToCsv(
                            ['Module', 'Type', 'Check', 'Completed'],
                            activeModule.items.map((item) => [
                              activeModule.module,
                              item.type,
                              item.label,
                              checkedModuleSet.has(item.id) ? 'Yes' : 'No',
                            ]),
                            `qa-checklist-${activeModule.id}`
                          )
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-[#3730A3] bg-[#EEF2FF] rounded-md cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>CSV</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          updateHub((prev) => ({
                            ...prev,
                            checkedModuleIds: prev.checkedModuleIds.filter(
                              (id) => !activeModule.items.some((i) => i.id === id)
                            ),
                          }))
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-zinc-600 border border-stone-200 rounded-md hover:bg-stone-50 cursor-pointer"
                      >
                        <RotateCcw className="w-3 h-3" />
                        <span>Reset</span>
                      </button>
                      {confirmDeleteKey === `mod:${activeModule.id}` ? (
                        <span className="inline-flex items-center gap-1 text-xs">
                          <button
                            type="button"
                            onClick={() => handleDeleteModule(activeModule.id)}
                            className="px-2.5 py-1.5 bg-[#EF4444] text-white font-semibold rounded-md cursor-pointer"
                          >
                            Confirm Delete
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteKey(null)}
                            className="px-2 py-1.5 border border-stone-200 bg-white rounded-md cursor-pointer"
                          >
                            Cancel
                          </button>
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteKey(`mod:${activeModule.id}`)}
                          aria-label={`Delete module ${activeModule.module}`}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#DC2626] border border-[#EF4444]/25 rounded-md hover:bg-[#FEE2E2]/50 cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                          <span>Delete</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {checkItemForm && (
                    <div className="p-3 bg-[#FAFAF9] border border-stone-200 rounded-lg flex flex-col sm:flex-row gap-2 text-xs">
                      <input
                        placeholder="Checklist verification statement"
                        value={checkItemForm.label}
                        onChange={(e) =>
                          setCheckItemForm({ ...checkItemForm, label: e.target.value })
                        }
                        className="flex-1 px-2.5 py-1.5 bg-white border border-stone-200 rounded-md"
                      />
                      <select
                        value={checkItemForm.type}
                        onChange={(e) =>
                          setCheckItemForm({
                            ...checkItemForm,
                            type: e.target.value as ModuleChecklistItem['type'],
                          })
                        }
                        className="px-2.5 py-1.5 bg-white border border-stone-200 rounded-md"
                      >
                        <option value="positive">positive</option>
                        <option value="negative">negative</option>
                        <option value="boundary">boundary</option>
                        <option value="state">state</option>
                        <option value="security">security</option>
                        <option value="ui">ui</option>
                      </select>
                      <button
                        type="button"
                        onClick={handleSaveCheckItem}
                        disabled={!checkItemForm.label.trim()}
                        className="px-3 py-1.5 bg-[#3730A3] text-white font-semibold rounded-md disabled:opacity-40 cursor-pointer"
                      >
                        Save
                      </button>
                      <button
                        type="button"
                        onClick={() => setCheckItemForm(null)}
                        className="px-2.5 py-1.5 bg-white border border-stone-200 rounded-md cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  )}

                  <div className="space-y-1.5">
                    <div className="flex justify-between text-[11px] font-mono text-zinc-500 tabular-nums">
                      <span>Progress</span>
                      <span>
                        {activeModuleDone} / {activeModule.items.length} ({activeModulePct}%)
                      </span>
                    </div>
                    <div className="h-2 w-full bg-stone-100 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-[#10B981] transition-all"
                        style={{ width: `${activeModulePct}%` }}
                      />
                    </div>
                  </div>

                  <div className="space-y-2">
                    {activeModule.items.map((item) => {
                      const checked = checkedModuleSet.has(item.id);
                      return (
                        <div
                          key={item.id}
                          className={`flex items-start gap-3 p-3 rounded-lg border text-xs transition-colors ${
                            checked
                              ? 'bg-[#10B981]/[0.06] border-[#10B981]/30'
                              : 'bg-[#FAFAF9] border-stone-200 hover:border-[#3730A3]/40'
                          }`}
                        >
                          <label className="flex items-start gap-3 flex-1 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleModuleCheck(item.id)}
                              className="mt-0.5 accent-[#3730A3]"
                            />
                            <span
                              className={`flex-1 leading-relaxed ${
                                checked ? 'line-through text-zinc-500' : 'text-[#18181B]'
                              }`}
                            >
                              {item.label}
                            </span>
                          </label>
                          <span className="font-mono text-[10px] uppercase text-zinc-500 shrink-0 mt-0.5">
                            {item.type}
                          </span>
                          <div className="flex items-center gap-0.5 shrink-0">
                            <button
                              type="button"
                              aria-label="Edit check item"
                              onClick={() =>
                                setCheckItemForm({
                                  mode: 'edit',
                                  id: item.id,
                                  label: item.label,
                                  type: item.type,
                                })
                              }
                              className="p-0.5 text-zinc-400 hover:text-[#3730A3] cursor-pointer"
                            >
                              <Pencil className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              aria-label="Delete check item"
                              onClick={() =>
                                updateHub(
                                  (prev) => ({
                                    ...prev,
                                    moduleChecklists: prev.moduleChecklists.map((m) =>
                                      m.id === activeModule.id
                                        ? { ...m, items: m.items.filter((x) => x.id !== item.id) }
                                        : m
                                    ),
                                  }),
                                  'Removed check item.'
                                )
                              }
                              className="p-0.5 text-zinc-400 hover:text-[#EF4444] cursor-pointer"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </>
              )}
            </div>
          </div>
        )}

        {/* TAB 3: Good vs Bad Examples */}
        {activeTab === 'examples' && (
          <div className="space-y-5">
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() =>
                  setExampleForm({
                    mode: 'add',
                    id: '',
                    topic: '',
                    badTitle: '',
                    badSteps: '',
                    badTestData: '',
                    badExpected: '',
                    badActual: '',
                    badFlaw: '',
                    goodTestId: 'TC-001',
                    goodTitle: '',
                    goodPreconditions: '',
                    goodStepsText: '',
                    goodTestData: '',
                    goodExpected: '',
                    goodPriority: 'P1',
                    goodSeverity: 'High',
                  })
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#3730A3] rounded-md cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Example</span>
              </button>
            </div>

            {exampleForm && (
              <div className="bg-white border border-stone-200 rounded-xl p-5 space-y-3 text-xs">
                <div className="flex items-center justify-between">
                  <h3 className="font-display text-sm font-semibold">
                    {exampleForm.mode === 'add' ? 'New Good vs Bad Example' : 'Edit Example'}
                  </h3>
                  <button
                    type="button"
                    onClick={() => setExampleForm(null)}
                    className="p-1 text-zinc-500 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
                <input
                  placeholder="Topic (e.g., Password Reset Validation)"
                  value={exampleForm.topic}
                  onChange={(e) => setExampleForm({ ...exampleForm, topic: e.target.value })}
                  className="w-full px-3 py-2 bg-[#FAFAF9] border border-stone-200 rounded-md"
                />
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <p className="font-mono font-semibold text-[#EF4444]">BAD CASE</p>
                    <input
                      placeholder="Bad title"
                      value={exampleForm.badTitle}
                      onChange={(e) => setExampleForm({ ...exampleForm, badTitle: e.target.value })}
                      className="w-full px-2.5 py-1.5 bg-[#FAFAF9] border border-stone-200 rounded-md"
                    />
                    <input
                      placeholder="Vague steps"
                      value={exampleForm.badSteps}
                      onChange={(e) => setExampleForm({ ...exampleForm, badSteps: e.target.value })}
                      className="w-full px-2.5 py-1.5 bg-[#FAFAF9] border border-stone-200 rounded-md"
                    />
                    <input
                      placeholder="Bad test data"
                      value={exampleForm.badTestData}
                      onChange={(e) =>
                        setExampleForm({ ...exampleForm, badTestData: e.target.value })
                      }
                      className="w-full px-2.5 py-1.5 bg-[#FAFAF9] border border-stone-200 rounded-md"
                    />
                    <input
                      placeholder="Bad expected result"
                      value={exampleForm.badExpected}
                      onChange={(e) =>
                        setExampleForm({ ...exampleForm, badExpected: e.target.value })
                      }
                      className="w-full px-2.5 py-1.5 bg-[#FAFAF9] border border-stone-200 rounded-md"
                    />
                    <input
                      placeholder="Why reviewers flag it"
                      value={exampleForm.badFlaw}
                      onChange={(e) => setExampleForm({ ...exampleForm, badFlaw: e.target.value })}
                      className="w-full px-2.5 py-1.5 bg-[#FAFAF9] border border-stone-200 rounded-md"
                    />
                  </div>
                  <div className="space-y-2">
                    <p className="font-mono font-semibold text-[#10B981]">GOOD ATOMIC CASE</p>
                    <div className="grid grid-cols-3 gap-2">
                      <input
                        placeholder="Test ID"
                        value={exampleForm.goodTestId}
                        onChange={(e) =>
                          setExampleForm({ ...exampleForm, goodTestId: e.target.value })
                        }
                        className="px-2.5 py-1.5 bg-[#FAFAF9] border border-stone-200 rounded-md"
                      />
                      <input
                        placeholder="Priority"
                        value={exampleForm.goodPriority}
                        onChange={(e) =>
                          setExampleForm({ ...exampleForm, goodPriority: e.target.value })
                        }
                        className="px-2.5 py-1.5 bg-[#FAFAF9] border border-stone-200 rounded-md"
                      />
                      <input
                        placeholder="Severity"
                        value={exampleForm.goodSeverity}
                        onChange={(e) =>
                          setExampleForm({ ...exampleForm, goodSeverity: e.target.value })
                        }
                        className="px-2.5 py-1.5 bg-[#FAFAF9] border border-stone-200 rounded-md"
                      />
                    </div>
                    <input
                      placeholder="Good atomic title"
                      value={exampleForm.goodTitle}
                      onChange={(e) =>
                        setExampleForm({ ...exampleForm, goodTitle: e.target.value })
                      }
                      className="w-full px-2.5 py-1.5 bg-[#FAFAF9] border border-stone-200 rounded-md"
                    />
                    <input
                      placeholder="Preconditions"
                      value={exampleForm.goodPreconditions}
                      onChange={(e) =>
                        setExampleForm({ ...exampleForm, goodPreconditions: e.target.value })
                      }
                      className="w-full px-2.5 py-1.5 bg-[#FAFAF9] border border-stone-200 rounded-md"
                    />
                    <textarea
                      rows={3}
                      placeholder="Atomic steps (one per line)"
                      value={exampleForm.goodStepsText}
                      onChange={(e) =>
                        setExampleForm({ ...exampleForm, goodStepsText: e.target.value })
                      }
                      className="w-full px-2.5 py-1.5 bg-[#FAFAF9] border border-stone-200 rounded-md"
                    />
                    <input
                      placeholder="Concrete test data"
                      value={exampleForm.goodTestData}
                      onChange={(e) =>
                        setExampleForm({ ...exampleForm, goodTestData: e.target.value })
                      }
                      className="w-full px-2.5 py-1.5 bg-[#FAFAF9] border border-stone-200 rounded-md"
                    />
                    <input
                      placeholder="Measurable expected result"
                      value={exampleForm.goodExpected}
                      onChange={(e) =>
                        setExampleForm({ ...exampleForm, goodExpected: e.target.value })
                      }
                      className="w-full px-2.5 py-1.5 bg-[#FAFAF9] border border-stone-200 rounded-md"
                    />
                  </div>
                </div>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setExampleForm(null)}
                    className="px-3 py-1.5 border border-stone-200 rounded-md cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={handleSaveExample}
                    disabled={!exampleForm.topic.trim() || !exampleForm.goodTitle.trim()}
                    className="px-3.5 py-1.5 bg-[#3730A3] text-white font-semibold rounded-md disabled:opacity-40 cursor-pointer"
                  >
                    Save Example
                  </button>
                </div>
              </div>
            )}

            {hub.goodVsBad.map((ex) => (
              <div
                key={ex.id}
                className="bg-white border border-stone-200 rounded-xl overflow-hidden"
              >
                <div className="px-5 py-3 border-b border-stone-200 bg-[#FAFAF9] flex items-center justify-between gap-2">
                  <span className="font-display text-sm font-semibold text-[#18181B]">
                    {ex.topic}
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      aria-label={`Edit example ${ex.topic}`}
                      onClick={() =>
                        setExampleForm({
                          mode: 'edit',
                          id: ex.id,
                          topic: ex.topic,
                          badTitle: ex.bad.title,
                          badSteps: ex.bad.steps,
                          badTestData: ex.bad.testData,
                          badExpected: ex.bad.expected,
                          badActual: ex.bad.actual,
                          badFlaw: ex.bad.flaw,
                          goodTestId: ex.good.testId,
                          goodTitle: ex.good.title,
                          goodPreconditions: ex.good.preconditions,
                          goodStepsText: ex.good.steps.join('\n'),
                          goodTestData: ex.good.testData,
                          goodExpected: ex.good.expected,
                          goodPriority: ex.good.priority,
                          goodSeverity: ex.good.severity,
                        })
                      }
                      className="p-1 text-zinc-400 hover:text-[#3730A3] cursor-pointer"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    {confirmDeleteKey === `ex:${ex.id}` ? (
                      <span className="inline-flex items-center gap-1 text-xs">
                        <button
                          type="button"
                          onClick={() => {
                            updateHub(
                              (prev) => ({
                                ...prev,
                                goodVsBad: prev.goodVsBad.filter((x) => x.id !== ex.id),
                              }),
                              'Removed example.'
                            );
                            setConfirmDeleteKey(null);
                          }}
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
                      </span>
                    ) : (
                      <button
                        type="button"
                        aria-label={`Delete example ${ex.topic}`}
                        onClick={() => setConfirmDeleteKey(`ex:${ex.id}`)}
                        className="p-1 text-zinc-400 hover:text-[#EF4444] cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
                <div className="grid grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x divide-stone-200">
                  <div className="p-5 space-y-2.5 text-xs">
                    <span className="font-mono text-[11px] font-semibold text-[#EF4444]">
                      BAD · Vague Junior Case
                    </span>
                    <p className="font-semibold text-[#18181B]">{ex.bad.title}</p>
                    <p><strong className="text-zinc-500">Steps:</strong> {ex.bad.steps}</p>
                    <p><strong className="text-zinc-500">Test Data:</strong> {ex.bad.testData}</p>
                    <p><strong className="text-zinc-500">Expected:</strong> {ex.bad.expected}</p>
                    <p><strong className="text-zinc-500">Actual:</strong> {ex.bad.actual}</p>
                    <div className="p-2.5 rounded-md bg-[#EF4444]/10 text-[#991B1B] leading-relaxed">
                      <strong>Why reviewers flag it:</strong> {ex.bad.flaw}
                    </div>
                  </div>
                  <div className="p-5 space-y-2.5 text-xs">
                    <span className="font-mono text-[11px] font-semibold text-[#10B981]">
                      GOOD · Atomic Reviewer-Ready ({ex.good.testId})
                    </span>
                    <p className="font-semibold text-[#18181B]">{ex.good.title}</p>
                    <p><strong className="text-zinc-500">Preconditions:</strong> {ex.good.preconditions}</p>
                    <div>
                      <strong className="text-zinc-500">Steps:</strong>
                      <ol className="list-decimal pl-4 mt-1 space-y-0.5 text-zinc-700">
                        {ex.good.steps.map((s, i) => (
                          <li key={i}>{s}</li>
                        ))}
                      </ol>
                    </div>
                    <p><strong className="text-zinc-500">Test Data:</strong> <span className="font-mono text-[11px]">{ex.good.testData}</span></p>
                    <p><strong className="text-zinc-500">Expected Result:</strong> {ex.good.expected}</p>
                    <p>
                      <strong className="text-zinc-500">Actual Result:</strong>{' '}
                      <span className="italic text-zinc-400">(blank until executed)</span>
                      {' · '}
                      <span className="font-mono text-[11px] text-[#3730A3]">
                        {ex.good.priority} / {ex.good.severity}
                      </span>
                    </p>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* TAB 4: Bug Report Template & Test Design Techniques */}
        {activeTab === 'bugguide' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            <section className="lg:col-span-7 bg-white border border-stone-200 rounded-xl p-5 space-y-3.5 text-xs">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-display text-sm sm:text-base font-semibold text-[#18181B]">
                  Standard Bug Report Template Builder
                </h2>
                <button
                  type="button"
                  onClick={() => copyText('bug-md', bugMarkdown)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 font-semibold text-white bg-[#3730A3] rounded-md hover:bg-[#312E81] cursor-pointer"
                >
                  {copiedKey === 'bug-md' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedKey === 'bug-md' ? 'Copied Markdown' : 'Copy Markdown'}</span>
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="sm:col-span-2">
                  <label className="block font-semibold mb-1">Bug Title</label>
                  <input
                    value={bugDraft.title}
                    onChange={(e) => setBugDraft((b) => ({ ...b, title: e.target.value }))}
                    className="w-full px-3 py-2 bg-[#FAFAF9] border border-stone-200 rounded-md"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Severity</label>
                  <select
                    value={bugDraft.severity}
                    onChange={(e) => setBugDraft((b) => ({ ...b, severity: e.target.value }))}
                    className="w-full px-3 py-2 bg-[#FAFAF9] border border-stone-200 rounded-md"
                  >
                    <option>Critical</option>
                    <option>High</option>
                    <option>Medium</option>
                    <option>Low</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold mb-1">Priority</label>
                  <select
                    value={bugDraft.priority}
                    onChange={(e) => setBugDraft((b) => ({ ...b, priority: e.target.value }))}
                    className="w-full px-3 py-2 bg-[#FAFAF9] border border-stone-200 rounded-md"
                  >
                    <option>P1</option>
                    <option>P2</option>
                    <option>P3</option>
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label className="block font-semibold mb-1">Environment</label>
                  <input
                    value={bugDraft.environment}
                    onChange={(e) => setBugDraft((b) => ({ ...b, environment: e.target.value }))}
                    className="w-full px-3 py-2 bg-[#FAFAF9] border border-stone-200 rounded-md"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block font-semibold mb-1">Steps to Reproduce</label>
                  <textarea
                    rows={4}
                    value={bugDraft.steps}
                    onChange={(e) => setBugDraft((b) => ({ ...b, steps: e.target.value }))}
                    className="w-full px-3 py-2 bg-[#FAFAF9] border border-stone-200 rounded-md font-mono text-[11px]"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Expected Result</label>
                  <textarea
                    rows={2}
                    value={bugDraft.expected}
                    onChange={(e) => setBugDraft((b) => ({ ...b, expected: e.target.value }))}
                    className="w-full px-3 py-2 bg-[#FAFAF9] border border-stone-200 rounded-md"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Actual Result</label>
                  <textarea
                    rows={2}
                    value={bugDraft.actual}
                    onChange={(e) => setBugDraft((b) => ({ ...b, actual: e.target.value }))}
                    className="w-full px-3 py-2 bg-[#FAFAF9] border border-stone-200 rounded-md"
                  />
                </div>
              </div>
            </section>

            <div className="lg:col-span-5 space-y-5">
              {/* Severity Guide */}
              <section className="bg-white border border-stone-200 rounded-xl p-5 space-y-3 text-xs">
                <div className="flex items-center justify-between">
                  <h2 className="font-display text-sm font-semibold text-[#18181B]">
                    Severity vs. Priority Guide
                  </h2>
                  <button
                    type="button"
                    onClick={() => setSevEdit({ mode: 'add', index: -1, level: '', example: '' })}
                    className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-[#3730A3] bg-[#EEF2FF] rounded cursor-pointer"
                  >
                    <Plus className="w-3 h-3" />
                    <span>Add</span>
                  </button>
                </div>
                {sevEdit && (
                  <div className="p-2.5 bg-[#FAFAF9] border border-stone-200 rounded-lg space-y-2">
                    <input
                      placeholder="Level (e.g., P2 / Medium)"
                      value={sevEdit.level}
                      onChange={(e) => setSevEdit({ ...sevEdit, level: e.target.value })}
                      className="w-full px-2.5 py-1.5 bg-white border border-stone-200 rounded"
                    />
                    <input
                      placeholder="Example scenario"
                      value={sevEdit.example}
                      onChange={(e) => setSevEdit({ ...sevEdit, example: e.target.value })}
                      className="w-full px-2.5 py-1.5 bg-white border border-stone-200 rounded"
                    />
                    <div className="flex justify-end gap-1.5">
                      <button
                        type="button"
                        onClick={() => setSevEdit(null)}
                        className="px-2 py-1 bg-white border border-stone-200 rounded cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (!sevEdit.level.trim()) return;
                          const row: SeverityGuideItem = {
                            level: sevEdit.level.trim(),
                            example: sevEdit.example.trim(),
                          };
                          updateHub(
                            (prev) => ({
                              ...prev,
                              severityGuide:
                                sevEdit.mode === 'add'
                                  ? [...prev.severityGuide, row]
                                  : prev.severityGuide.map((s, i) =>
                                      i === sevEdit.index ? row : s
                                    ),
                            }),
                            'Updated severity guide.'
                          );
                          setSevEdit(null);
                        }}
                        className="px-2.5 py-1 bg-[#3730A3] text-white font-semibold rounded cursor-pointer"
                      >
                        Save
                      </button>
                    </div>
                  </div>
                )}
                <div className="space-y-2">
                  {hub.severityGuide.map((s, idx) => (
                    <div
                      key={`${s.level}-${idx}`}
                      className="p-2.5 rounded-lg bg-[#FAFAF9] border border-stone-200/80 flex items-start justify-between gap-2"
                    >
                      <div>
                        <p className="font-mono font-semibold text-[#3730A3]">{s.level}</p>
                        <p className="text-zinc-600 mt-0.5">{s.example}</p>
                      </div>
                      <div className="flex shrink-0">
                        <button
                          type="button"
                          onClick={() =>
                            setSevEdit({ mode: 'edit', index: idx, level: s.level, example: s.example })
                          }
                          className="p-0.5 text-zinc-400 hover:text-[#3730A3] cursor-pointer"
                        >
                          <Pencil className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            updateHub(
                              (prev) => ({
                                ...prev,
                                severityGuide: prev.severityGuide.filter((_, i) => i !== idx),
                              }),
                              'Removed severity item.'
                            )
                          }
                          className="p-0.5 text-zinc-400 hover:text-[#EF4444] cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </section>

              {/* Test Design Techniques */}
              <section className="bg-white border border-stone-200 rounded-xl p-5 space-y-3 text-xs">
                <div className="flex items-center justify-between">
                  <h2 className="font-display text-sm font-semibold text-[#18181B]">
                    Test Design Techniques Mini-Guide
                  </h2>
                  <button
                    type="button"
                    onClick={() =>
                      setTechEdit({ mode: 'add', index: -1, name: '', when: '', example: '' })
                    }
                    className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-[#3730A3] bg-[#EEF2FF] rounded cursor-pointer"
                  >
                    <Plus className="w-3 h-3" />
                    <span>Add</span>
                  </button>
                </div>
                {techEdit && (
                  <div className="p-2.5 bg-[#FAFAF9] border border-stone-200 rounded-lg space-y-2">
                    <input
                      placeholder="Technique name"
                      value={techEdit.name}
                      onChange={(e) => setTechEdit({ ...techEdit, name: e.target.value })}
                      className="w-full px-2.5 py-1.5 bg-white border border-stone-200 rounded"
                    />
                    <input
                      placeholder="When to use"
                      value={techEdit.when}
                      onChange={(e) => setTechEdit({ ...techEdit, when: e.target.value })}
                      className="w-full px-2.5 py-1.5 bg-white border border-stone-200 rounded"
                    />
                    <input
                      placeholder="Example"
                      value={techEdit.example}
                      onChange={(e) => setTechEdit({ ...techEdit, example: e.target.value })}
                      className="w-full px-2.5 py-1.5 bg-white border border-stone-200 rounded"
                    />
                    <div className="flex justify-end gap-1.5">
                      <button
                        type="button"
                        onClick={() => setTechEdit(null)}
                        className="px-2 py-1 bg-white border border-stone-200 rounded cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (!techEdit.name.trim()) return;
                          const row: TestDesignTechnique = {
                            name: techEdit.name.trim(),
                            when: techEdit.when.trim(),
                            example: techEdit.example.trim(),
                          };
                          updateHub(
                            (prev) => ({
                              ...prev,
                              designTechniques:
                                techEdit.mode === 'add'
                                  ? [...prev.designTechniques, row]
                                  : prev.designTechniques.map((t, i) =>
                                      i === techEdit.index ? row : t
                                    ),
                            }),
                            'Updated test design guide.'
                          );
                          setTechEdit(null);
                        }}
                        className="px-2.5 py-1 bg-[#3730A3] text-white font-semibold rounded cursor-pointer"
                      >
                        Save
                      </button>
                    </div>
                  </div>
                )}
                <div className="space-y-2.5">
                  {hub.designTechniques.map((t, idx) => (
                    <div
                      key={`${t.name}-${idx}`}
                      className="p-3 rounded-lg bg-[#FAFAF9] border border-stone-200/80 space-y-1"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <p className="font-semibold text-[#18181B]">{t.name}</p>
                        <div className="flex shrink-0">
                          <button
                            type="button"
                            onClick={() =>
                              setTechEdit({
                                mode: 'edit',
                                index: idx,
                                name: t.name,
                                when: t.when,
                                example: t.example,
                              })
                            }
                            className="p-0.5 text-zinc-400 hover:text-[#3730A3] cursor-pointer"
                          >
                            <Pencil className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              updateHub(
                                (prev) => ({
                                  ...prev,
                                  designTechniques: prev.designTechniques.filter((_, i) => i !== idx),
                                }),
                                'Removed technique.'
                              )
                            }
                            className="p-0.5 text-zinc-400 hover:text-[#EF4444] cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                      <p className="text-zinc-600">{t.when}</p>
                      <p className="font-mono text-[11px] text-[#3730A3]">{t.example}</p>
                    </div>
                  ))}
                </div>
              </section>
            </div>
          </div>
        )}

        {/* TAB 5: Playwright Hub (Python vs TypeScript) */}
        {activeTab === 'playwright' && (
          <div className="space-y-5">
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <section className="bg-white border border-stone-200 rounded-xl p-5 space-y-3 text-xs">
                <div className="flex items-center justify-between">
                  <h2 className="font-display text-sm font-semibold text-[#18181B]">
                    Core Playwright Suite Checklist
                  </h2>
                  <button
                    type="button"
                    onClick={() => setPwCheckEdit({ mode: 'add', index: -1, text: '' })}
                    className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-[#3730A3] bg-[#EEF2FF] rounded cursor-pointer"
                  >
                    <Plus className="w-3 h-3" />
                    <span>Add</span>
                  </button>
                </div>
                {pwCheckEdit && (
                  <div className="flex gap-2">
                    <input
                      placeholder="Suite checklist rule"
                      value={pwCheckEdit.text}
                      onChange={(e) => setPwCheckEdit({ ...pwCheckEdit, text: e.target.value })}
                      className="flex-1 px-2.5 py-1.5 bg-[#FAFAF9] border border-stone-200 rounded"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        if (!pwCheckEdit.text.trim()) return;
                        updateHub(
                          (prev) => ({
                            ...prev,
                            playwrightChecklist:
                              pwCheckEdit.mode === 'add'
                                ? [...prev.playwrightChecklist, pwCheckEdit.text.trim()]
                                : prev.playwrightChecklist.map((l, i) =>
                                    i === pwCheckEdit.index ? pwCheckEdit.text.trim() : l
                                  ),
                          }),
                          'Updated Playwright checklist.'
                        );
                        setPwCheckEdit(null);
                      }}
                      className="px-2.5 py-1 bg-[#3730A3] text-white font-semibold rounded cursor-pointer"
                    >
                      Save
                    </button>
                    <button
                      type="button"
                      onClick={() => setPwCheckEdit(null)}
                      className="px-2 py-1 border border-stone-200 rounded cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                )}
                <ul className="space-y-1.5 text-zinc-700 leading-relaxed">
                  {hub.playwrightChecklist.map((line, idx) => (
                    <li key={`${idx}-${line.slice(0, 10)}`} className="flex items-start justify-between gap-2">
                      <span>• {line}</span>
                      <div className="flex shrink-0">
                        <button
                          type="button"
                          onClick={() => setPwCheckEdit({ mode: 'edit', index: idx, text: line })}
                          className="p-0.5 text-zinc-400 hover:text-[#3730A3] cursor-pointer"
                        >
                          <Pencil className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            updateHub(
                              (prev) => ({
                                ...prev,
                                playwrightChecklist: prev.playwrightChecklist.filter(
                                  (_, i) => i !== idx
                                ),
                              }),
                              'Removed rule.'
                            )
                          }
                          className="p-0.5 text-zinc-400 hover:text-[#EF4444] cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              </section>

              <section className="bg-white border border-stone-200 rounded-xl p-5 space-y-3 text-xs">
                <div className="flex items-center justify-between">
                  <h2 className="font-display text-sm font-semibold text-[#18181B]">
                    Accessibility &amp; Performance Basics
                  </h2>
                  <button
                    type="button"
                    onClick={() => setA11yEdit({ mode: 'add', index: -1, title: '', detail: '' })}
                    className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-[#3730A3] bg-[#EEF2FF] rounded cursor-pointer"
                  >
                    <Plus className="w-3 h-3" />
                    <span>Add</span>
                  </button>
                </div>
                {a11yEdit && (
                  <div className="p-2.5 bg-[#FAFAF9] border border-stone-200 rounded space-y-2">
                    <input
                      placeholder="Topic title"
                      value={a11yEdit.title}
                      onChange={(e) => setA11yEdit({ ...a11yEdit, title: e.target.value })}
                      className="w-full px-2.5 py-1.5 bg-white border border-stone-200 rounded"
                    />
                    <input
                      placeholder="Detail"
                      value={a11yEdit.detail}
                      onChange={(e) => setA11yEdit({ ...a11yEdit, detail: e.target.value })}
                      className="w-full px-2.5 py-1.5 bg-white border border-stone-200 rounded"
                    />
                    <div className="flex justify-end gap-1.5">
                      <button
                        type="button"
                        onClick={() => setA11yEdit(null)}
                        className="px-2 py-1 bg-white border border-stone-200 rounded cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (!a11yEdit.title.trim()) return;
                          const item: A11yPerfItem = {
                            title: a11yEdit.title.trim(),
                            detail: a11yEdit.detail.trim(),
                          };
                          updateHub(
                            (prev) => ({
                              ...prev,
                              a11yBasics:
                                a11yEdit.mode === 'add'
                                  ? [...prev.a11yBasics, item]
                                  : prev.a11yBasics.map((a, i) =>
                                      i === a11yEdit.index ? item : a
                                    ),
                            }),
                            'Updated accessibility guide.'
                          );
                          setA11yEdit(null);
                        }}
                        className="px-2.5 py-1 bg-[#3730A3] text-white font-semibold rounded cursor-pointer"
                      >
                        Save
                      </button>
                    </div>
                  </div>
                )}
                <div className="space-y-2">
                  {hub.a11yBasics.map((a, idx) => (
                    <div
                      key={`${a.title}-${idx}`}
                      className="p-2.5 rounded-lg bg-[#FAFAF9] border border-stone-200/70 flex items-start justify-between gap-2"
                    >
                      <div>
                        <p className="font-semibold text-[#18181B]">{a.title}</p>
                        <p className="text-zinc-600 mt-0.5">{a.detail}</p>
                      </div>
                      <div className="flex shrink-0">
                        <button
                          type="button"
                          onClick={() =>
                            setA11yEdit({
                              mode: 'edit',
                              index: idx,
                              title: a.title,
                              detail: a.detail,
                            })
                          }
                          className="p-0.5 text-zinc-400 hover:text-[#3730A3] cursor-pointer"
                        >
                          <Pencil className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            updateHub(
                              (prev) => ({
                                ...prev,
                                a11yBasics: prev.a11yBasics.filter((_, i) => i !== idx),
                              }),
                              'Removed item.'
                            )
                          }
                          className="p-0.5 text-zinc-400 hover:text-[#EF4444] cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={() =>
                  setSnippetEdit({
                    mode: 'add',
                    id: '',
                    title: '',
                    summary: '',
                    pythonCode: '',
                    tsCode: '',
                  })
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#3730A3] rounded-md cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Playwright Snippet</span>
              </button>
            </div>

            {snippetEdit && (
              <div className="bg-white border border-stone-200 rounded-xl p-5 space-y-3 text-xs">
                <div className="flex items-center justify-between">
                  <h3 className="font-display text-sm font-semibold">
                    {snippetEdit.mode === 'add' ? 'New Playwright Snippet' : 'Edit Snippet'}
                  </h3>
                  <button
                    type="button"
                    onClick={() => setSnippetEdit(null)}
                    className="p-1 text-zinc-500 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <input
                    placeholder="Snippet title"
                    value={snippetEdit.title}
                    onChange={(e) => setSnippetEdit({ ...snippetEdit, title: e.target.value })}
                    className="px-3 py-2 bg-[#FAFAF9] border border-stone-200 rounded-md"
                  />
                  <input
                    placeholder="Short summary"
                    value={snippetEdit.summary}
                    onChange={(e) => setSnippetEdit({ ...snippetEdit, summary: e.target.value })}
                    className="px-3 py-2 bg-[#FAFAF9] border border-stone-200 rounded-md"
                  />
                  <textarea
                    rows={6}
                    placeholder="Python (pytest-playwright) code"
                    value={snippetEdit.pythonCode}
                    onChange={(e) =>
                      setSnippetEdit({ ...snippetEdit, pythonCode: e.target.value })
                    }
                    className="px-3 py-2 bg-[#18181B] text-stone-100 font-mono text-[11px] rounded-md"
                  />
                  <textarea
                    rows={6}
                    placeholder="TypeScript (@playwright/test) code"
                    value={snippetEdit.tsCode}
                    onChange={(e) => setSnippetEdit({ ...snippetEdit, tsCode: e.target.value })}
                    className="px-3 py-2 bg-[#18181B] text-stone-100 font-mono text-[11px] rounded-md"
                  />
                </div>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setSnippetEdit(null)}
                    className="px-3 py-1.5 border border-stone-200 rounded-md cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={handleSaveSnippet}
                    disabled={!snippetEdit.title.trim()}
                    className="px-3.5 py-1.5 bg-[#3730A3] text-white font-semibold rounded-md disabled:opacity-40 cursor-pointer"
                  >
                    Save Snippet
                  </button>
                </div>
              </div>
            )}

            {hub.playwrightSnippets.map((sn) => (
              <section
                key={sn.id}
                className="bg-white border border-stone-200 rounded-xl overflow-hidden"
              >
                <div className="px-5 py-3.5 border-b border-stone-200 bg-[#FAFAF9] flex items-start justify-between gap-2">
                  <div>
                    <h3 className="font-display text-sm font-semibold text-[#18181B]">
                      {sn.title}
                    </h3>
                    <p className="text-xs text-zinc-500 mt-0.5">{sn.summary}</p>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => setSnippetEdit({ mode: 'edit', ...sn })}
                      className="p-1 text-zinc-400 hover:text-[#3730A3] cursor-pointer"
                      aria-label={`Edit snippet ${sn.title}`}
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    {confirmDeleteKey === `pw:${sn.id}` ? (
                      <span className="inline-flex items-center gap-1 text-xs">
                        <button
                          type="button"
                          onClick={() => {
                            updateHub(
                              (prev) => ({
                                ...prev,
                                playwrightSnippets: prev.playwrightSnippets.filter(
                                  (x) => x.id !== sn.id
                                ),
                              }),
                              'Removed snippet.'
                            );
                            setConfirmDeleteKey(null);
                          }}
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
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteKey(`pw:${sn.id}`)}
                        className="p-1 text-zinc-400 hover:text-[#EF4444] cursor-pointer"
                        aria-label={`Delete snippet ${sn.title}`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
                <div className="grid grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x divide-stone-200">
                  <div className="p-4 space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-mono font-semibold text-[#3730A3]">
                        Python (pytest-playwright)
                      </span>
                      <button
                        type="button"
                        onClick={() => copyText(`${sn.id}-py`, sn.pythonCode)}
                        className="inline-flex items-center gap-1 text-zinc-600 hover:text-[#3730A3] cursor-pointer"
                      >
                        {copiedKey === `${sn.id}-py` ? (
                          <Check className="w-3 h-3 text-[#10B981]" />
                        ) : (
                          <Copy className="w-3 h-3" />
                        )}
                        <span>{copiedKey === `${sn.id}-py` ? 'Copied' : 'Copy'}</span>
                      </button>
                    </div>
                    <pre className="p-3 rounded-lg bg-[#18181B] text-stone-100 font-mono text-[11px] overflow-x-auto leading-relaxed">
                      <code>{sn.pythonCode}</code>
                    </pre>
                  </div>

                  <div className="p-4 space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-mono font-semibold text-[#F97316]">
                        TypeScript (@playwright/test)
                      </span>
                      <button
                        type="button"
                        onClick={() => copyText(`${sn.id}-ts`, sn.tsCode)}
                        className="inline-flex items-center gap-1 text-zinc-600 hover:text-[#3730A3] cursor-pointer"
                      >
                        {copiedKey === `${sn.id}-ts` ? (
                          <Check className="w-3 h-3 text-[#10B981]" />
                        ) : (
                          <Copy className="w-3 h-3" />
                        )}
                        <span>{copiedKey === `${sn.id}-ts` ? 'Copied' : 'Copy'}</span>
                      </button>
                    </div>
                    <pre className="p-3 rounded-lg bg-[#18181B] text-stone-100 font-mono text-[11px] overflow-x-auto leading-relaxed">
                      <code>{sn.tsCode}</code>
                    </pre>
                  </div>
                </div>
              </section>
            ))}
          </div>
        )}

        {/* TAB 6: Practice Sandbox */}
        {activeTab === 'sandbox' && (
          <div className="space-y-5">
            <div className="bg-white border border-stone-200 rounded-xl p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-sm sm:text-base font-semibold text-[#18181B]">
                  QA Practice Sandbox (with Intentional Bugs)
                </h2>
                <p className="text-xs text-zinc-600 mt-0.5">
                  Practice manual exploratory hunting and Playwright locators (
                  <code className="font-mono">getByRole</code>,{' '}
                  <code className="font-mono">getByLabel</code>,{' '}
                  <code className="font-mono">data-testid</code>) against these isolated mini-widgets.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setRevealBugs((v) => !v)}
                className="px-3 py-1.5 text-xs font-semibold text-white bg-[#F97316] hover:bg-[#EA580C] rounded-md cursor-pointer"
              >
                {revealBugs ? 'Hide Bug Answer Key' : 'Reveal Intentional Bugs (4)'}
              </button>
            </div>

            {revealBugs && (
              <div className="p-4 rounded-xl bg-[#FFF7ED] border border-[#F97316]/30 text-xs space-y-1.5 text-[#18181B]">
                <p className="font-semibold text-[#C2410C]">Intentional Bugs Seeded in This Sandbox:</p>
                <ol className="list-decimal pl-4 space-y-1">
                  <li><strong>Login:</strong> Whitespace-only password (<code>"   "</code>) passes the empty check.</li>
                  <li><strong>Registration:</strong> Accepts a 1-character name (<code>"A"</code>) instead of enforcing Min = 2.</li>
                  <li><strong>Dynamic Table:</strong> Clicking <em>Sort by Age</em> sorts alphabetically (<code>10, 2, 29, 9</code>) instead of numerically (<code>2, 9, 10, 29</code>).</li>
                  <li><strong>File Upload:</strong> Rejects unsupported extensions and files over 2 MB, but only warns on 0-byte <code>.png</code>/<code>.pdf</code> files instead of blocking them as an error.</li>
                </ol>
              </div>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              <div className="bg-white border border-stone-200 rounded-xl p-5 space-y-3 text-xs" data-testid="sandbox-login">
                <h3 className="font-display text-sm font-semibold">1. Login Form (Whitespace Bug)</h3>
                <label className="block space-y-1">
                  <span className="font-medium">Sandbox Email</span>
                  <input
                    data-testid="sb-login-email"
                    type="email"
                    value={sbLoginEmail}
                    onChange={(e) => setSbLoginEmail(e.target.value)}
                    placeholder="qa@example.com"
                    className="w-full px-3 py-2 bg-[#FAFAF9] border border-stone-200 rounded-md"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="font-medium">Sandbox Password</span>
                  <input
                    data-testid="sb-login-password"
                    type="password"
                    value={sbLoginPassword}
                    onChange={(e) => setSbLoginPassword(e.target.value)}
                    placeholder="Try spaces only..."
                    className="w-full px-3 py-2 bg-[#FAFAF9] border border-stone-200 rounded-md"
                  />
                </label>
                <button
                  type="button"
                  data-testid="sb-login-submit"
                  onClick={() => {
                    if (!sbLoginEmail || !sbLoginPassword) {
                      setSbLoginMsg('Error: Email and password are required.');
                    } else {
                      setSbLoginMsg('Signed in as ' + sbLoginEmail);
                    }
                  }}
                  className="px-3.5 py-2 font-semibold text-white bg-[#3730A3] rounded-md cursor-pointer"
                >
                  Test Sign In
                </button>
                {sbLoginMsg && (
                  <p role="status" className="p-2 rounded bg-stone-100 font-mono text-[11px]">
                    {sbLoginMsg}
                  </p>
                )}
              </div>

              <div className="bg-white border border-stone-200 rounded-xl p-5 space-y-3 text-xs" data-testid="sandbox-register">
                <h3 className="font-display text-sm font-semibold">2. Registration Boundary Form (Min-1 Bug)</h3>
                <label className="block space-y-1">
                  <span className="font-medium">Candidate Name (Spec: 2–50 chars)</span>
                  <input
                    data-testid="sb-reg-name"
                    type="text"
                    value={sbRegName}
                    onChange={(e) => setSbRegName(e.target.value)}
                    placeholder="Try 1 char like 'A'..."
                    className="w-full px-3 py-2 bg-[#FAFAF9] border border-stone-200 rounded-md"
                  />
                </label>
                <button
                  type="button"
                  data-testid="sb-reg-submit"
                  onClick={() => {
                    if (sbRegName.trim().length < 1) {
                      setSbRegMsg('Error: Name is required.');
                    } else if (sbRegName.length > 50) {
                      setSbRegMsg('Error: Name exceeds 50 characters.');
                    } else {
                      setSbRegMsg(`Registered candidate "${sbRegName.trim()}"`);
                    }
                  }}
                  className="px-3.5 py-2 font-semibold text-white bg-[#3730A3] rounded-md cursor-pointer"
                >
                  Submit Candidate
                </button>
                {sbRegMsg && (
                  <p role="status" className="p-2 rounded bg-stone-100 font-mono text-[11px]">
                    {sbRegMsg}
                  </p>
                )}
              </div>

              <div className="bg-white border border-stone-200 rounded-xl p-5 space-y-3 text-xs" data-testid="sandbox-table">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-display text-sm font-semibold">3. Dynamic Table (Sort Bug)</h3>
                  <button
                    type="button"
                    data-testid="sb-sort-age"
                    onClick={() => setSbSortAsc((v) => !v)}
                    className="px-2.5 py-1 border border-stone-200 rounded-md font-medium hover:bg-stone-50 cursor-pointer"
                  >
                    Sort by Age ({sbSortAsc ? 'ASC' : 'DESC'})
                  </button>
                </div>
                <input
                  data-testid="sb-table-search"
                  type="text"
                  value={sbSearch}
                  onChange={(e) => setSbSearch(e.target.value)}
                  placeholder="Search name or role..."
                  className="w-full px-3 py-1.5 bg-[#FAFAF9] border border-stone-200 rounded-md"
                />
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse min-w-[320px]">
                    <thead>
                      <tr className="border-b border-stone-200 text-zinc-500">
                        <th className="py-1.5 pr-2">Name</th>
                        <th className="py-1.5 pr-2">Role</th>
                        <th className="py-1.5 text-right">Years</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-stone-100">
                      {filteredSandboxRows.length === 0 ? (
                        <tr>
                          <td colSpan={3} className="py-3 text-center text-zinc-400">
                            No records found
                          </td>
                        </tr>
                      ) : (
                        filteredSandboxRows.map((r) => (
                          <tr key={r.id}>
                            <td className="py-1.5 pr-2 font-medium whitespace-nowrap">{r.name}</td>
                            <td className="py-1.5 pr-2 text-zinc-600">{r.role}</td>
                            <td className="py-1.5 text-right font-mono tabular-nums">{r.age}</td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="bg-white border border-stone-200 rounded-xl p-5 space-y-4 text-xs" data-testid="sandbox-modal-upload">
                <div className="space-y-2">
                  <h3 className="font-display text-sm font-semibold">4. Modal &amp; File Upload Validator</h3>
                  <button
                    type="button"
                    data-testid="sb-open-modal"
                    onClick={() => setSbModalOpen(true)}
                    className="px-3.5 py-2 font-semibold text-[#3730A3] bg-[#EEF2FF] border border-[#3730A3]/20 rounded-md cursor-pointer"
                  >
                    Open Confirmation Modal
                  </button>
                </div>
                <div className="pt-3 border-t border-stone-100 space-y-2">
                  <label className="inline-flex items-center gap-2 px-3 py-2 border border-dashed border-stone-300 rounded-lg cursor-pointer hover:border-[#3730A3]">
                    <Upload className="w-4 h-4 text-zinc-500" />
                    <span>Test File Upload (.png, .jpg, .pdf — max 2 MB)</span>
                    <input
                      data-testid="sb-file-input"
                      type="file"
                      className="sr-only"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (!file) return;
                        const okExt = /\.(png|jpe?g|pdf)$/i.test(file.name);
                        if (!okExt) {
                          setSbFileMsg(`Rejected: unsupported extension on "${file.name}".`);
                        } else if (file.size === 0) {
                          setSbFileMsg(`Warning: "${file.name}" is 0 bytes (empty file).`);
                        } else if (file.size > 2 * 1024 * 1024) {
                          setSbFileMsg(`Rejected: "${file.name}" exceeds 2 MB.`);
                        } else {
                          setSbFileMsg(`Accepted: "${file.name}" (${file.size} bytes).`);
                        }
                        e.target.value = '';
                      }}
                    />
                  </label>
                  {sbFileMsg && (
                    <p role="status" className="p-2 rounded bg-stone-100 font-mono text-[11px]">
                      {sbFileMsg}
                    </p>
                  )}
                </div>

                {sbModalOpen && (
                  <div
                    role="dialog"
                    aria-modal="true"
                    className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4"
                  >
                    <div className="bg-white rounded-xl border border-stone-200 max-w-sm w-full p-5 space-y-3 shadow-xl">
                      <h4 className="font-display text-sm font-semibold">Sandbox Dialog</h4>
                      <p className="text-zinc-600">
                        Use <code className="font-mono">getByRole(&apos;dialog&apos;)</code> and confirm close returns focus cleanly.
                      </p>
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setSbModalOpen(false)}
                          className="px-3 py-1.5 font-semibold text-white bg-[#3730A3] rounded-md cursor-pointer"
                        >
                          Close Dialog
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* TAB 7: 10-Point Pre-Review Checklist */}
        {activeTab === 'prereview' && (
          <section className="bg-white border border-stone-200 rounded-xl p-5 sm:p-6 space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="font-display text-base font-semibold text-[#18181B]">
                  Pre-Review Gate Checklist ({hub.preReviewItems.length} Points)
                </h2>
                <p className="text-xs text-zinc-500 mt-0.5">
                  Confirm, customize, or add checkpoints before submitting a test suite for senior review.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setPreEdit({ mode: 'add', id: '', category: '', text: '' })}
                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-white bg-[#3730A3] rounded-md cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Point</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const md = hub.preReviewItems
                      .map(
                        (i) =>
                          `- [${checkedPreSet.has(i.id) ? 'x' : ' '}] **${i.category}:** ${i.text}`
                      )
                      .join('\n');
                    copyText('prereview-md', md);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#3730A3] bg-[#EEF2FF] rounded-md cursor-pointer"
                >
                  {copiedKey === 'prereview-md' ? (
                    <Check className="w-3.5 h-3.5" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  <span>{copiedKey === 'prereview-md' ? 'Copied' : 'Copy Markdown'}</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    exportRowsToCsv(
                      ['#', 'Category', 'Checklist Item', 'Status'],
                      hub.preReviewItems.map((i, idx) => [
                        String(idx + 1),
                        i.category,
                        i.text,
                        checkedPreSet.has(i.id) ? 'Checked' : 'Pending',
                      ]),
                      '10-point-qa-pre-review-gate'
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-zinc-700 border border-stone-200 rounded-md cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>CSV</span>
                </button>
                <button
                  type="button"
                  onClick={() => updateHub((prev) => ({ ...prev, checkedPreIds: [] }))}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs text-zinc-600 border border-stone-200 rounded-md hover:bg-stone-50 cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Reset</span>
                </button>
              </div>
            </div>

            {preEdit && (
              <div className="p-3 bg-[#FAFAF9] border border-stone-200 rounded-lg grid grid-cols-1 sm:grid-cols-4 gap-2 text-xs">
                <input
                  placeholder="Category"
                  value={preEdit.category}
                  onChange={(e) => setPreEdit({ ...preEdit, category: e.target.value })}
                  className="px-2.5 py-1.5 bg-white border border-stone-200 rounded-md"
                />
                <input
                  placeholder="Checkpoint requirement"
                  value={preEdit.text}
                  onChange={(e) => setPreEdit({ ...preEdit, text: e.target.value })}
                  className="sm:col-span-2 px-2.5 py-1.5 bg-white border border-stone-200 rounded-md"
                />
                <div className="flex gap-1.5 justify-end">
                  <button
                    type="button"
                    onClick={() => setPreEdit(null)}
                    className="px-2.5 py-1.5 bg-white border border-stone-200 rounded-md cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={handleSavePreItem}
                    disabled={!preEdit.category.trim() || !preEdit.text.trim()}
                    className="px-3 py-1.5 bg-[#3730A3] text-white font-semibold rounded-md disabled:opacity-40 cursor-pointer"
                  >
                    Save
                  </button>
                </div>
              </div>
            )}

            <div className="space-y-1.5">
              <div className="flex justify-between text-xs font-mono text-zinc-500 tabular-nums">
                <span>Readiness Score</span>
                <span className="font-semibold text-[#18181B]">
                  {checkedPreSet.size} / {hub.preReviewItems.length} ({preReviewPct}%)
                </span>
              </div>
              <div className="h-2.5 w-full bg-stone-100 rounded-full overflow-hidden">
                <div
                  className={`h-full transition-all ${
                    preReviewPct === 100 ? 'bg-[#10B981]' : 'bg-[#3730A3]'
                  }`}
                  style={{ width: `${preReviewPct}%` }}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
              {hub.preReviewItems.map((item, idx) => {
                const checked = checkedPreSet.has(item.id);
                return (
                  <div
                    key={item.id}
                    className={`flex items-start gap-3 p-3.5 rounded-lg border text-xs transition-colors ${
                      checked
                        ? 'bg-[#10B981]/[0.06] border-[#10B981]/30'
                        : 'bg-[#FAFAF9] border-stone-200 hover:border-[#3730A3]/40'
                    }`}
                  >
                    <label className="flex items-start gap-3 flex-1 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => togglePreCheck(item.id)}
                        className="mt-0.5 accent-[#10B981]"
                      />
                      <span className="leading-relaxed">
                        <span className="font-mono text-[#F97316] mr-1.5 font-semibold tabular-nums">
                          {String(idx + 1).padStart(2, '0')}.
                        </span>
                        <strong className="font-semibold text-[#18181B]">{item.category}:</strong>{' '}
                        <span className={checked ? 'line-through text-zinc-500' : 'text-zinc-700'}>
                          {item.text}
                        </span>
                      </span>
                    </label>
                    <div className="flex shrink-0">
                      <button
                        type="button"
                        aria-label={`Edit gate ${item.category}`}
                        onClick={() =>
                          setPreEdit({
                            mode: 'edit',
                            id: item.id,
                            category: item.category,
                            text: item.text,
                          })
                        }
                        className="p-0.5 text-zinc-400 hover:text-[#3730A3] cursor-pointer"
                      >
                        <Pencil className="w-3 h-3" />
                      </button>
                      {confirmDeleteKey === `gate:${item.id}` ? (
                        <span className="inline-flex items-center gap-1 ml-1">
                          <button
                            type="button"
                            onClick={() => {
                              updateHub(
                                (prev) => ({
                                  ...prev,
                                  preReviewItems: prev.preReviewItems.filter((p) => p.id !== item.id),
                                }),
                                'Removed gate item.'
                              );
                              setConfirmDeleteKey(null);
                            }}
                            className="px-1.5 py-0.5 bg-[#EF4444] text-white rounded text-[10px] font-semibold cursor-pointer"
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
                          aria-label={`Delete gate ${item.category}`}
                          onClick={() => setConfirmDeleteKey(`gate:${item.id}`)}
                          className="p-0.5 text-zinc-400 hover:text-[#EF4444] cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* TAB 8: Senior QA Review Suggestions & Updates Board */}
        {activeTab === 'senior' && (
          <SeniorReviewPanel
            firebaseUid={firebaseUid}
            isAdmin={isAdmin}
            currentUserName={currentUserName}
            suggestions={hub.seniorSuggestions}
            updates={hub.seniorUpdates}
            onChangeSuggestions={(next: SeniorSuggestion[]) =>
              updateHub((prev) => ({ ...prev, seniorSuggestions: next }))
            }
            onChangeUpdates={(next: SeniorUpdate[]) =>
              updateHub((prev) => ({ ...prev, seniorUpdates: next }))
            }
            onNotify={notify}
          />
        )}
      </div>
    </div>
  );
}
