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
  categories?: string[];
  rule_refs?: string[];
  execution_mode?: 'manual' | 'automatable';
  priority: 'High' | 'Medium' | 'Low';
  qa_mentor_tip: string;
}

export interface BusinessRuleItem {
  id: string;
  rule: string;
  category: string;
}

export interface RegressionTargetItem {
  id: string;
  feature: string;
  risk: string;
}

export interface CategoryCoverageItem {
  category: string;
  count: number;
  status: 'covered' | 'partial' | 'missing';
}

export interface TraceabilityReport {
  totalRules: number;
  coveredRules: number;
  uncoveredRuleIds: string[];
  totalRegressionItems: number;
  coveredRegressionItems: number;
  uncoveredRegressionIds: string[];
}

export interface UniquenessReport {
  generatedCount: number;
  uniqueCount: number;
  mergedDuplicates: number;
  duplicatesList: string[];
}

export interface StoryRequirementAnalysis {
  sharedSetup: string;
  applicableCategories: string[];
  businessRulesAndStates: string[];
  regressionAreas: string[];
  businessRules?: BusinessRuleItem[];
  regressionItems?: RegressionTargetItem[];
  integrationsAndHardware: string[];
  securityAndRoles: string[];
  uiAndErrorRisks: string[];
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

export interface MediaQACheck {
  id: string;
  category: 'UI Check' | 'Functional' | 'Validation' | 'Accessibility' | 'Performance/State' | string;
  status: 'pass' | 'warning' | 'issue';
  title: string;
  finding: string;
  recommendation: string;
}

export interface FutureAutomationItem {
  phase: string;
  title: string;
  detail: string;
  playwrightFeature: string;
}

export interface MediaQAAnalysisResult {
  mediaSummary: string;
  analyzedFiles?: string[];
  checks: MediaQACheck[];
  testCases: StagedStoryTestCase[];
  playwrightSpec: string;
  suggestedFileName: string;
  futureScope: FutureAutomationItem[];
}

export interface PlaywrightDocTopic {
  title: string;
  url: string;
  category: string;
  description: string;
}

export interface PlaywrightDocSection {
  id: string;
  heading: string;
  content: string;
}

export interface PlaywrightDocPage {
  title: string;
  url: string;
  sections: PlaywrightDocSection[];
  fetchedAt: string;
}

export interface PlaywrightDocSummary {
  title: string;
  simpleSummary: string;
  keyPoints: string[];
  stepByStep: string[];
  codeExample: string;
  qaTip: string;
  sourceUrl: string;
}

export type QAAgentScope = 'all' | 'playwright' | 'imported' | 'generated';
export type QAAgentMode = 'doubt' | 'error_fix' | 'deep_study';

export interface QAAgentSource {
  title: string;
  url: string;
}

export interface QAAgentMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  sources?: QAAgentSource[];
  scope?: QAAgentScope;
  mode?: QAAgentMode;
  usedWebSearch?: boolean;
  timestamp: string;
}

export interface QAAgentWorkspaceContext {
  spreadsheetTitle?: string | null;
  tabTitle?: string | null;
  headers?: string[];
  importedRowCount?: number;
  activeRowNumber?: number | null;
  selectedRowNumbers?: number[];
  importedRows?: Array<{ rowNumber: number; values: string[] }>;
  generatedStoryCases?: StagedStoryTestCase[];
  generatedMediaCases?: StagedStoryTestCase[];
  generatedDevCases?: StagedStoryTestCase[];
  stagedSuggestions?: StagedSuggestion[];
  playwrightSpec?: string | null;
  activeDocTitle?: string | null;
  activeDocUrl?: string | null;
  activeDocContent?: string | null;
}

export type MentorTab =
  | 'agent'
  | 'review'
  | 'story'
  | 'media'
  | 'pwdocs'
  | 'devhandoff'
  | 'suggestions'
  | 'testdata';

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

export type WorkspaceView =
  | 'dashboard'
  | 'testsuites'
  | 'redmine'
  | 'sheets'
  | 'ailab'
  | 'standards'
  | 'docs'
  | 'users';

export type AiLabRecordKind = 'chat' | 'research' | 'doc' | 'transcript';

export type AiLabSubTab = 'chat' | 'research' | 'voice' | 'transcribe' | 'docs';

export interface AiLabRecord {
  id: string;
  kind: AiLabRecordKind;
  title: string;
  model: string;
  summary: string;
  payloadJson: string;
  createdAt: string;
  updatedAt: string;
}

export type RedmineStatus = 'pending' | 'complete';

export type RedminePriority = 'High' | 'Medium' | 'Low';

export interface RedmineIssue {
  id: string;
  issueKey: string;
  title: string;
  url: string;
  status: RedmineStatus;
  percentage: number;
  priority: RedminePriority;
  dueDate: string;
  notes: string;
  createdAt: string;
  updatedAt: string;
  completedAt: string | null;
}

export interface RedmineStorePayload {
  issues: RedmineIssue[];
  alertEmail: string;
  autoEmailEnabled: boolean;
  lastAlertSentAt: string | null;
  smtpConfigured: boolean;
}

export interface RedmineAlertEmailResult {
  sentViaServer: boolean;
  smtpConfigured: boolean;
  skipped?: boolean;
  recipient: string;
  subject: string;
  textBody: string;
  gmailComposeUrl: string;
  mailtoUrl: string;
  pendingCount: number;
  issueNumbers: string[];
  sentAt: string | null;
  message: string;
}

export interface RedmineMutationResponse {
  issue: RedmineIssue;
  issues: RedmineIssue[];
  autoEmailAlert?: RedmineAlertEmailResult | null;
}

export interface ToastNotice {
  id: string;
  tone: 'success' | 'error' | 'info';
  title: string;
  detail?: string;
  actionUrl?: string;
  actionLabel?: string;
}

export interface AppUser {
  id: string;
  name: string;
  email: string;
  mobile: string;
  provider: 'password' | 'google';
  createdAt?: string;
}

export interface UploadedMediaFileMeta {
  name: string;
  type: string;
  size: number;
}

export interface SavedMediaUploadEntry {
  id: string;
  uploadedAt: string;
  moduleName: string;
  targetUrl: string;
  notes: string;
  files: UploadedMediaFileMeta[];
  result: MediaQAAnalysisResult;
  savedSpecPath: string | null;
}

export interface SavedUserWorkspaceState {
  workspaceView: WorkspaceView;
  mentorTab: MentorTab;
  reviewResult: QAReviewResult | null;
  stagedSuggestions: StagedSuggestion[];
  suggestCoverageSummary: CoverageAnalysisSummary | null;
  storyCases: StagedStoryTestCase[];
  storySuggestionNote: string | null;
  devExplanation: DevTestCaseExplanation | null;
  mediaResult: MediaQAAnalysisResult | null;
  savedSpecPath: string | null;
  uploadedMediaHistory: SavedMediaUploadEntry[];
  lastSpreadsheetId: string | null;
  lastSpreadsheetTitle: string | null;
  lastTabTitle: string | null;
  updatedAt: string | null;
}

export type SuiteSignOffStatus = 'pending' | 'approved' | 'changes_requested';
export type SuiteCasePriority = 'P1' | 'P2' | 'P3';
export type SuiteCaseSeverity = 'Critical' | 'High' | 'Medium' | 'Low';
export type ExecutionCaseStatus = 'not_run' | 'pass' | 'fail' | 'blocked' | 'skipped';
export type TestRunStatus = 'in_progress' | 'completed';
export type DefectStatus = 'open' | 'in_progress' | 'resolved' | 'closed';

export interface SuiteTestCase {
  id: string;
  testId: string;
  title: string;
  preconditions: string;
  steps: string;
  testData: string;
  expectedResult: string;
  priority: SuiteCasePriority;
  severity: SuiteCaseSeverity;
  category: string;
}

export interface SuiteSeniorComment {
  id: string;
  author: string;
  body: string;
  createdAt: string;
}

export interface TestSuiteRecord {
  id: string;
  ownerId: string;
  name: string;
  module: string;
  releaseTag: string;
  environment: string;
  description: string;
  cases: SuiteTestCase[];
  signOffStatus: SuiteSignOffStatus;
  seniorComments: SuiteSeniorComment[];
  reviewedBy: string;
  reviewedAt: string;
  createdAt: string;
  updatedAt: string;
}

export interface TestRunCaseResult {
  caseId: string;
  testId: string;
  status: ExecutionCaseStatus;
  actualResult: string;
  evidenceNote: string;
  evidenceUrl: string;
  defectId: string;
  executedAt: string;
}

export interface TestRunRecord {
  id: string;
  ownerId: string;
  suiteId: string;
  suiteName: string;
  releaseTag: string;
  environment: string;
  status: TestRunStatus;
  testerName: string;
  results: TestRunCaseResult[];
  summaryPass: number;
  summaryFail: number;
  summaryBlocked: number;
  summarySkipped: number;
  summaryNotRun: number;
  passRate: number;
  startedAt: string;
  completedAt: string;
  createdAt: string;
  updatedAt: string;
}

export interface DefectRecord {
  id: string;
  ownerId: string;
  suiteId: string;
  runId: string;
  testCaseId: string;
  title: string;
  severity: SuiteCaseSeverity;
  priority: SuiteCasePriority;
  status: DefectStatus;
  stepsToReproduce: string;
  expectedResult: string;
  actualResult: string;
  evidenceNote: string;
  evidenceUrl: string;
  redmineUrl: string;
  createdAt: string;
  updatedAt: string;
}

export interface TestSuiteDashboardSummary {
  suiteCount: number;
  runCount: number;
  latestPassRate: number | null;
  latestRunName: string | null;
  openDefectCount: number;
  criticalDefectCount: number;
  pendingSignOffCount: number;
}
