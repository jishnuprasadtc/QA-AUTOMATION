import type {
  CoverageAnalysisSummary,
  QAReviewResult,
  StagedStoryTestCase,
  StagedSuggestion,
} from '../types/qa';

async function postJson<T>(url: string, body: unknown): Promise<T> {
  const res = await fetch(url, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
    body: JSON.stringify(body),
  });

  const rawText = await res.text().catch(() => '');
  let data: any = null;
  if (rawText) {
    try {
      data = JSON.parse(rawText);
    } catch {
      data = null;
    }
  }
  if (!res.ok) {
    throw new Error(data?.error || `Request failed (${res.status})`);
  }
  if (!data || typeof data !== 'object') {
    throw new Error('Unexpected response from server. Please try again.');
  }
  return data as T;
}

export async function requestRowReview(payload: {
  headers: string[];
  rows: Array<{ rowNumber: number; values: string[] }>;
}): Promise<QAReviewResult> {
  return postJson<QAReviewResult>('/api/qa/review', payload);
}

export async function requestMissingScenarios(payload: {
  sheetTitle: string;
  rows: string[][];
}): Promise<{
  suggestions: StagedSuggestion[];
  coverageSummary: CoverageAnalysisSummary | null;
}> {
  const data = await postJson<{
    suggestions: Array<
      Omit<StagedSuggestion, 'localId' | 'selected' | 'case_type'> & {
        case_type?: string;
      }
    >;
    coverageSummary?: CoverageAnalysisSummary | null;
  }>('/api/qa/suggest', payload);

  const suggestions: StagedSuggestion[] = (data.suggestions || []).map((item, idx) => ({
    ...item,
    case_type: item.case_type === 'positive' ? 'positive' : 'negative',
    localId: `sugg-${Date.now()}-${idx}`,
    selected: true,
  }));

  return {
    suggestions,
    coverageSummary: data.coverageSummary ?? null,
  };
}

export async function requestFillTestData(payload: {
  testId: string;
  description: string;
  procedure: string;
  currentTestData: string;
  expectedResult: string;
}): Promise<{ test_data: string; rationale: string }> {
  return postJson<{ test_data: string; rationale: string }>('/api/qa/fill-test-data', payload);
}

function normalizeStoryCases(
  items: Array<
    Omit<StagedStoryTestCase, 'localId' | 'selected' | 'actual_result'> & {
      actual_result?: string;
    }
  >,
  prefix = 'story'
): StagedStoryTestCase[] {
  return (items || []).map((item, idx) => {
    const categories = Array.isArray(item.categories)
      ? item.categories.map((c) => String(c || '').trim()).filter(Boolean)
      : item.category
      ? [String(item.category).trim()]
      : [];
    const primaryCategory =
      (item.category && String(item.category).trim()) || categories[0] || 'Functional Testing';
    const ruleRefs = Array.isArray(item.rule_refs)
      ? Array.from(
          new Set(
            item.rule_refs
              .map((r) => String(r || '').trim().toUpperCase())
              .filter(Boolean)
          )
        )
      : [];
    const executionMode: 'manual' | 'automatable' =
      item.execution_mode === 'automatable' ? 'automatable' : 'manual';
    return {
      ...item,
      category: primaryCategory,
      categories,
      rule_refs: ruleRefs,
      execution_mode: executionMode,
      actual_result: item.actual_result ?? '',
      priority:
        item.priority === 'High' || item.priority === 'Medium' || item.priority === 'Low'
          ? item.priority
          : 'Medium',
      localId: `${prefix}-${Date.now()}-${idx}`,
      selected: true,
    };
  });
}

export interface GeneratedStoryBundle {
  testCases: StagedStoryTestCase[];
  analysis: import('../types/qa').StoryRequirementAnalysis | null;
  coverageReport: import('../types/qa').CategoryCoverageItem[];
  traceabilityReport: import('../types/qa').TraceabilityReport | null;
  uniquenessReport: import('../types/qa').UniquenessReport | null;
  analyzedFiles?: string[];
}

export async function requestUserStoryTestCases(payload: {
  userStory: string;
  acceptanceCriteria: string;
  regressionScope?: string;
  moduleName: string;
  idPrefix: string;
  startNumber: number;
  coverageAreas: string[];
  countMode: 'auto' | 'custom';
  count?: number;
  existingHeaders: string[];
}): Promise<GeneratedStoryBundle> {
  const data = await postJson<{
    testCases: Array<Omit<StagedStoryTestCase, 'localId' | 'selected' | 'actual_result'>>;
    analysis?: import('../types/qa').StoryRequirementAnalysis | null;
    coverageReport?: import('../types/qa').CategoryCoverageItem[];
    traceabilityReport?: import('../types/qa').TraceabilityReport | null;
    uniquenessReport?: import('../types/qa').UniquenessReport | null;
  }>('/api/qa/from-user-story', payload);

  return {
    testCases: normalizeStoryCases(data.testCases || [], 'story'),
    analysis: data.analysis ?? null,
    coverageReport: Array.isArray(data.coverageReport) ? data.coverageReport : [],
    traceabilityReport: data.traceabilityReport ?? null,
    uniquenessReport: data.uniquenessReport ?? null,
  };
}

export async function requestTestCasesFromDocuments(payload: {
  files: File[];
  userStory: string;
  acceptanceCriteria: string;
  regressionScope?: string;
  moduleName: string;
  idPrefix: string;
  startNumber: number;
  coverageAreas: string[];
  countMode: 'auto' | 'custom';
  count?: number;
  existingHeaders: string[];
}): Promise<GeneratedStoryBundle & { analyzedFiles: string[] }> {
  const formData = new FormData();
  for (const file of payload.files) {
    formData.append('files', file);
  }
  formData.append('userStory', payload.userStory);
  formData.append('acceptanceCriteria', payload.acceptanceCriteria);
  if (payload.regressionScope) {
    formData.append('regressionScope', payload.regressionScope);
  }
  formData.append('moduleName', payload.moduleName);
  formData.append('idPrefix', payload.idPrefix);
  formData.append('startNumber', String(payload.startNumber));
  formData.append('coverageAreas', JSON.stringify(payload.coverageAreas || []));
  formData.append('countMode', payload.countMode);
  if (payload.count !== undefined) {
    formData.append('count', String(payload.count));
  }
  formData.append('existingHeaders', JSON.stringify(payload.existingHeaders || []));

  const res = await fetch('/api/qa/from-document', {
    method: 'POST',
    credentials: 'include',
    headers: { 'X-Requested-With': 'XMLHttpRequest' },
    body: formData,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.error || `Document analysis failed (${res.status})`);
  }

  return {
    testCases: normalizeStoryCases(data.testCases || [], 'story-doc'),
    analysis: data.analysis ?? null,
    coverageReport: Array.isArray(data.coverageReport) ? data.coverageReport : [],
    traceabilityReport: data.traceabilityReport ?? null,
    uniquenessReport: data.uniquenessReport ?? null,
    analyzedFiles: Array.isArray(data.analyzedFiles) ? data.analyzedFiles : [],
  };
}

export async function requestStoryPostSuggestion(payload: {
  userStory: string;
  acceptanceCriteria: string;
  moduleName: string;
  idPrefix: string;
  nextNumber: number;
  existingCases: StagedStoryTestCase[];
  userSuggestion: string;
  mode: 'append' | 'refine';
}): Promise<{
  summary: string;
  testCases: StagedStoryTestCase[];
  uniquenessReport: import('../types/qa').UniquenessReport | null;
}> {
  const data = await postJson<{
    summary: string;
    testCases: Array<
      Omit<StagedStoryTestCase, 'localId' | 'selected' | 'actual_result'> & {
        actual_result?: string;
      }
    >;
    uniquenessReport?: import('../types/qa').UniquenessReport | null;
  }>('/api/qa/story-suggestions', payload);

  return {
    summary: data.summary || '',
    testCases: normalizeStoryCases(data.testCases || [], 'story-sugg'),
    uniquenessReport: data.uniquenessReport ?? null,
  };
}

export async function requestPolishActualResult(payload: {
  testId: string;
  description: string;
  expectedResult: string;
  rawActualResult: string;
}): Promise<{
  correctedActualResult: string;
  suggestedStatus: string;
  note: string;
}> {
  return postJson<{
    correctedActualResult: string;
    suggestedStatus: string;
    note: string;
  }>('/api/qa/polish-actual-result', payload);
}

export async function requestExplainDevTestCase(payload: {
  devTestCase: string;
  devDescription: string;
  moduleName: string;
  idPrefix: string;
  startNumber: number;
  existingHeaders: string[];
}): Promise<{
  plainEnglishSummary: string;
  whatToVerify: string[];
  keyTermsExplained: Array<{ term: string; meaning: string }>;
  risksAndWatchouts: string[];
  testCases: StagedStoryTestCase[];
}> {
  const data = await postJson<{
    plainEnglishSummary: string;
    whatToVerify: string[];
    keyTermsExplained: Array<{ term: string; meaning: string }>;
    risksAndWatchouts: string[];
    testCases: Array<Omit<StagedStoryTestCase, 'localId' | 'selected' | 'actual_result'>>;
  }>('/api/qa/explain-dev-testcase', payload);

  return {
    plainEnglishSummary: data.plainEnglishSummary || '',
    whatToVerify: Array.isArray(data.whatToVerify) ? data.whatToVerify : [],
    keyTermsExplained: Array.isArray(data.keyTermsExplained) ? data.keyTermsExplained : [],
    risksAndWatchouts: Array.isArray(data.risksAndWatchouts) ? data.risksAndWatchouts : [],
    testCases: normalizeStoryCases(data.testCases || [], 'dev'),
  };
}

export async function requestAnalyzeMedia(payload: {
  files: File[];
  moduleName: string;
  targetUrl: string;
  notes: string;
  idPrefix: string;
  startNumber: number;
  existingHeaders: string[];
}): Promise<import('../types/qa').MediaQAAnalysisResult> {
  const formData = new FormData();
  for (const file of payload.files) {
    formData.append('files', file);
  }
  formData.append('moduleName', payload.moduleName);
  formData.append('targetUrl', payload.targetUrl);
  formData.append('notes', payload.notes);
  formData.append('idPrefix', payload.idPrefix);
  formData.append('startNumber', String(payload.startNumber));
  formData.append('existingHeaders', JSON.stringify(payload.existingHeaders || []));

  const res = await fetch('/api/qa/analyze-media', {
    method: 'POST',
    body: formData,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.error || `Media analysis failed (${res.status})`);
  }

  return {
    mediaSummary: typeof data.mediaSummary === 'string' ? data.mediaSummary : '',
    analyzedFiles: Array.isArray(data.analyzedFiles) ? data.analyzedFiles : [],
    suggestedFileName:
      typeof data.suggestedFileName === 'string' && data.suggestedFileName
        ? data.suggestedFileName
        : 'media-qa-flow',
    checks: Array.isArray(data.checks) ? data.checks : [],
    testCases: normalizeStoryCases(data.testCases || [], 'media'),
    playwrightSpec: typeof data.playwrightSpec === 'string' ? data.playwrightSpec : '',
    futureScope: Array.isArray(data.futureScope) ? data.futureScope : [],
  };
}

export async function requestGeneratePlaywright(payload: {
  moduleName: string;
  targetUrl: string;
  testCases: StagedStoryTestCase[];
}): Promise<{
  suggestedFileName: string;
  playwrightSpec: string;
  futureScope: import('../types/qa').FutureAutomationItem[];
}> {
  return postJson('/api/qa/generate-playwright', payload);
}

export async function requestSavePlaywrightSpec(payload: {
  fileName: string;
  code: string;
}): Promise<{ savedPath: string; runCommand: string }> {
  return postJson('/api/qa/save-playwright-spec', payload);
}

export async function requestPlaywrightDocPage(
  url: string
): Promise<import('../types/qa').PlaywrightDocPage> {
  const res = await fetch(`/api/playwright-docs/page?url=${encodeURIComponent(url)}`);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.error || `Could not load Playwright doc (${res.status})`);
  }
  return data;
}

export async function requestSearchPlaywrightDocs(query: string): Promise<{
  quickAnswer: string;
  results: import('../types/qa').PlaywrightDocTopic[];
}> {
  return postJson('/api/playwright-docs/search', { query });
}

export async function requestSummarizePlaywrightDoc(payload: {
  docUrl: string;
  docTitle: string;
  selectedContent: string;
  focusQuestion?: string;
}): Promise<import('../types/qa').PlaywrightDocSummary> {
  return postJson('/api/playwright-docs/summarize', payload);
}

export async function requestQAAgentChat(payload: {
  message: string;
  history: Array<{ role: 'user' | 'assistant'; text: string }>;
  scope: import('../types/qa').QAAgentScope;
  mode?: import('../types/qa').QAAgentMode;
  useWebSearch: boolean;
  context: import('../types/qa').QAAgentWorkspaceContext;
}): Promise<{
  reply: string;
  sources: import('../types/qa').QAAgentSource[];
  usedWebSearch: boolean;
  detectedMode?: import('../types/qa').QAAgentMode;
}> {
  return postJson('/api/qa/agent-chat', payload);
}

export async function requestTranscribeSpeech(audioBlob: Blob): Promise<string> {
  const formData = new FormData();
  const ext = audioBlob.type.includes('mp4')
    ? 'm4a'
    : audioBlob.type.includes('ogg')
    ? 'ogg'
    : audioBlob.type.includes('wav')
    ? 'wav'
    : 'webm';
  formData.append('audio', audioBlob, `voice-question.${ext}`);

  const res = await fetch('/api/qa/transcribe-speech', {
    method: 'POST',
    credentials: 'include',
    headers: { 'X-Requested-With': 'XMLHttpRequest' },
    body: formData,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.error || `Voice transcription failed (${res.status})`);
  }
  return typeof data.transcript === 'string' ? data.transcript.trim() : '';
}

export async function requestSpeakReply(
  text: string
): Promise<{ audioBase64: string; mimeType: string }> {
  return postJson('/api/qa/speak-reply', { text });
}
