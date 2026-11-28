import type {
  CoverageAnalysisSummary,
  QAReviewResult,
  StagedStoryTestCase,
  StagedSuggestion,
} from '../types/qa';

async function postJson<T>(url: string, body: unknown): Promise<T> {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.error || `Request failed (${res.status})`);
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
  return (items || []).map((item, idx) => ({
    ...item,
    actual_result: item.actual_result ?? '',
    priority:
      item.priority === 'High' || item.priority === 'Medium' || item.priority === 'Low'
        ? item.priority
        : 'Medium',
    localId: `${prefix}-${Date.now()}-${idx}`,
    selected: true,
  }));
}

export async function requestUserStoryTestCases(payload: {
  userStory: string;
  acceptanceCriteria: string;
  moduleName: string;
  idPrefix: string;
  startNumber: number;
  coverageAreas: string[];
  countMode: 'auto' | 'custom';
  count?: number;
  existingHeaders: string[];
}): Promise<StagedStoryTestCase[]> {
  const data = await postJson<{
    testCases: Array<Omit<StagedStoryTestCase, 'localId' | 'selected' | 'actual_result'>>;
  }>('/api/qa/from-user-story', payload);

  return normalizeStoryCases(data.testCases || [], 'story');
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
}): Promise<{ summary: string; testCases: StagedStoryTestCase[] }> {
  const data = await postJson<{
    summary: string;
    testCases: Array<
      Omit<StagedStoryTestCase, 'localId' | 'selected' | 'actual_result'> & {
        actual_result?: string;
      }
    >;
  }>('/api/qa/story-suggestions', payload);

  return {
    summary: data.summary || '',
    testCases: normalizeStoryCases(data.testCases || [], 'story-sugg'),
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
