export interface DriveSpreadsheet {
  id: string;
  name: string;
  modifiedTime: string;
  webViewLink?: string;
}

export interface SheetTabMeta {
  sheetId: number;
  title: string;
  rowCount: number;
  columnCount: number;
}

export interface SpreadsheetMeta {
  spreadsheetId: string;
  title: string;
  spreadsheetUrl: string;
  sheets: SheetTabMeta[];
}

export type ColumnRole =
  | 'testId'
  | 'description'
  | 'procedure'
  | 'testData'
  | 'expectedResult'
  | 'actualResult'
  | 'status'
  | 'newActual'
  | 'newStatus'
  | 'remark';

export type ColumnMapping = Record<ColumnRole, number | null>;

export interface ReviewIssue {
  rowRef: string;
  category: string;
  severity: 'high' | 'medium' | 'low';
  detail: string;
}

export interface ReviewRewrite {
  testId: string;
  originalSummary: string;
  improvedDescription: string;
  improvedProcedure: string;
  improvedTestData: string;
  improvedExpectedResult: string;
}

export interface QAReviewResult {
  scores: {
    clarity: number;
    readability: number;
    seniorQuality: number;
  };
  summary: string;
  issues: ReviewIssue[];
  rewrites: ReviewRewrite[];
  mentorTips: string[];
}

export interface StagedSuggestion {
  localId: string;
  selected: boolean;
  case_type: 'positive' | 'negative';
  section: string;
  description: string;
  procedure: string;
  test_data: string;
  expected_result: string;
  qa_mentor_tip: string;
}

export interface CoverageAnalysisSummary {
  estimatedCoveragePercent: number;
  existingPositiveCount: number;
  existingNegativeCount: number;
  coverageNote: string;
}

export interface StagedStoryTestCase {
  localId: string;
  selected: boolean;
  test_id: string;
  section: string;
  description: string;
  procedure: string;
  test_data: string;
  expected_result: string;
  actual_result: string;
  category: string;
  priority: 'High' | 'Medium' | 'Low';
  qa_mentor_tip: string;
}

export interface DevTermGlossary {
  term: string;
  meaning: string;
}

export interface DevTestCaseExplanation {
  plainEnglishSummary: string;
  whatToVerify: string[];
  keyTermsExplained: DevTermGlossary[];
  risksAndWatchouts: string[];
  testCases: StagedStoryTestCase[];
}

export interface ActualResultDraft {
  rowIndex: number;
  testId: string;
  description: string;
  expectedResult: string;
  currentActualResult: string;
  editedActualResult: string;
  targetColIndex: number;
  targetA1: string;
  statusColIndex: number | null;
  statusA1: string | null;
  currentStatus: string;
  editedStatus: string;
  updateStatusToo: boolean;
  correctionNote: string | null;
}

export interface FillTestDataDraft {
  rowIndex: number; // 1-based Google Sheets row index (>= 2)
  testId: string;
  description: string;
  procedure: string;
  expectedResult: string;
  currentTestData: string;
  generatedTestData: string;
  rationale: string;
  targetColIndex: number;
  targetA1: string;
}

export type MentorTab = 'review' | 'story' | 'devhandoff' | 'suggestions' | 'testdata';

export interface WriteConfirmationPayload {
  title: string;
  description: string;
  spreadsheetTitle: string;
  targetTab: string;
  targetSummary: string;
  formattingSummary: string;
  previewItems: string[];
  confirmLabel: string;
  onConfirm: () => Promise<void>;
}

export interface ToastNotice {
  id: string;
  tone: 'success' | 'error' | 'info';
  title: string;
  detail?: string;
}
