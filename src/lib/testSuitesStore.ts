import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type Firestore,
} from 'firebase/firestore';
import type {
  DefectRecord,
  DefectStatus,
  ExecutionCaseStatus,
  SuiteCasePriority,
  SuiteCaseSeverity,
  SuiteSeniorComment,
  SuiteSignOffStatus,
  SuiteTestCase,
  TestRunCaseResult,
  TestRunRecord,
  TestRunStatus,
  TestSuiteDashboardSummary,
  TestSuiteRecord,
} from '../types/qa';
import { db } from './firebaseAuth';
import {
  OperationType,
  clampString,
  ensureParentUserProfile,
  handleFirestoreError,
  sanitizeDocId,
  timestampToIso,
} from './firestoreStore';

const MAX_CASES = 150;
const MAX_COMMENTS = 50;
const VALID_HTTP_URL_RE = /^https?:\/\/.+$/;

function requireDb(): Firestore {
  if (!db) {
    throw new Error('Firestore is not initialized (missing Firebase API key).');
  }
  return db;
}

function sanitizeOptionalHttpUrl(raw: unknown): string {
  const cleaned = clampString(raw, 1000);
  if (!cleaned) return '';
  return VALID_HTTP_URL_RE.test(cleaned) ? cleaned : '';
}

function sanitizePriority(raw: unknown): SuiteCasePriority {
  const v = String(raw || '').trim().toUpperCase();
  if (v === 'P1' || v === 'HIGH') return 'P1';
  if (v === 'P3' || v === 'LOW') return 'P3';
  return 'P2';
}

function sanitizeSeverity(raw: unknown): SuiteCaseSeverity {
  const v = String(raw || '').trim().toLowerCase();
  if (v === 'critical' || v === 'blocker') return 'Critical';
  if (v === 'high' || v === 'major') return 'High';
  if (v === 'low' || v === 'minor' || v === 'trivial') return 'Low';
  return 'Medium';
}

function sanitizeSignOffStatus(raw: unknown): SuiteSignOffStatus {
  if (raw === 'approved' || raw === 'changes_requested') return raw;
  return 'pending';
}

function sanitizeExecStatus(raw: unknown): ExecutionCaseStatus {
  if (raw === 'pass' || raw === 'fail' || raw === 'blocked' || raw === 'skipped') {
    return raw;
  }
  return 'not_run';
}

function sanitizeDefectStatus(raw: unknown): DefectStatus {
  if (raw === 'in_progress' || raw === 'resolved' || raw === 'closed') return raw;
  return 'open';
}

function sanitizeRunStatus(raw: unknown): TestRunStatus {
  return raw === 'completed' ? 'completed' : 'in_progress';
}

export function sanitizeSuiteCases(cases: SuiteTestCase[]): SuiteTestCase[] {
  const list = Array.isArray(cases) ? cases : [];
  return list
    .filter((c) => c && typeof c === 'object')
    .slice(0, MAX_CASES)
    .map((c, idx) => ({
      id: sanitizeDocId(c.id || `tc-${idx + 1}`, 'tc'),
      testId: clampString(c.testId || `TC-${String(idx + 1).padStart(3, '0')}`, 40),
      title: clampString(c.title || `Test Case ${idx + 1}`, 240),
      preconditions: clampString(c.preconditions, 800),
      steps: clampString(c.steps, 2500),
      testData: clampString(c.testData, 800),
      expectedResult: clampString(c.expectedResult, 1500),
      priority: sanitizePriority(c.priority),
      severity: sanitizeSeverity(c.severity),
      category: clampString(c.category || 'Positive (Happy Path)', 80),
    }));
}

export function sanitizeSeniorComments(comments: SuiteSeniorComment[]): SuiteSeniorComment[] {
  const list = Array.isArray(comments) ? comments : [];
  return list
    .filter((c) => c && typeof c === 'object' && String(c.body || '').trim())
    .slice(0, MAX_COMMENTS)
    .map((c, idx) => ({
      id: sanitizeDocId(c.id || `cmt-${Date.now()}-${idx}`, 'cmt'),
      author: clampString(c.author || 'Senior QA', 120),
      body: clampString(c.body, 1500),
      createdAt: clampString(c.createdAt || new Date().toISOString(), 64),
    }));
}

export function sanitizeRunResults(results: TestRunCaseResult[]): TestRunCaseResult[] {
  const list = Array.isArray(results) ? results : [];
  return list
    .filter((r) => r && typeof r === 'object')
    .slice(0, MAX_CASES)
    .map((r, idx) => ({
      caseId: sanitizeDocId(r.caseId || `tc-${idx + 1}`, 'tc'),
      testId: clampString(r.testId || `TC-${String(idx + 1).padStart(3, '0')}`, 40),
      status: sanitizeExecStatus(r.status),
      actualResult: clampString(r.actualResult, 1500),
      evidenceNote: clampString(r.evidenceNote, 1000),
      evidenceUrl: sanitizeOptionalHttpUrl(r.evidenceUrl),
      defectId: clampString(r.defectId, 128),
      executedAt: clampString(r.executedAt, 64),
    }));
}

export function computeRunSummary(results: TestRunCaseResult[]) {
  const safe = sanitizeRunResults(results);
  let summaryPass = 0;
  let summaryFail = 0;
  let summaryBlocked = 0;
  let summarySkipped = 0;
  let summaryNotRun = 0;
  for (const r of safe) {
    if (r.status === 'pass') summaryPass++;
    else if (r.status === 'fail') summaryFail++;
    else if (r.status === 'blocked') summaryBlocked++;
    else if (r.status === 'skipped') summarySkipped++;
    else summaryNotRun++;
  }
  const executedCount = summaryPass + summaryFail + summaryBlocked;
  const passRate = executedCount > 0 ? Math.round((summaryPass / executedCount) * 100) : 0;
  return {
    summaryPass,
    summaryFail,
    summaryBlocked,
    summarySkipped,
    summaryNotRun,
    passRate,
  };
}

export function computeTestSuiteDashboardSummary(
  suites: TestSuiteRecord[],
  runs: TestRunRecord[],
  defects: DefectRecord[]
): TestSuiteDashboardSummary {
  const sortedRuns = [...runs].sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
  const scoredRun =
    sortedRuns.find((r) => r.summaryPass + r.summaryFail + r.summaryBlocked > 0) || null;
  const openDefects = defects.filter((d) => d.status === 'open' || d.status === 'in_progress');
  const criticalDefects = openDefects.filter((d) => d.severity === 'Critical');
  const pendingSignOffs = suites.filter((s) => s.signOffStatus !== 'approved');
  return {
    suiteCount: suites.length,
    runCount: runs.length,
    latestPassRate: scoredRun ? scoredRun.passRate : null,
    latestRunName: scoredRun
      ? `${scoredRun.suiteName} (${scoredRun.releaseTag || 'No tag'})`
      : sortedRuns[0]
      ? `${sortedRuns[0].suiteName} (${sortedRuns[0].releaseTag || 'No tag'})`
      : null,
    openDefectCount: openDefects.length,
    criticalDefectCount: criticalDefects.length,
    pendingSignOffCount: pendingSignOffs.length,
  };
}

function mapSuiteDoc(docId: string, ownerId: string, data: Record<string, unknown>): TestSuiteRecord {
  const nowIso = new Date().toISOString();
  return {
    id: sanitizeDocId(String(data.id || docId), 'suite'),
    ownerId: String(data.ownerId || ownerId),
    name: clampString(data.name || 'Untitled Suite', 160),
    module: clampString(data.module, 120),
    releaseTag: clampString(data.releaseTag, 60),
    environment: clampString(data.environment, 80),
    description: clampString(data.description, 1500),
    cases: sanitizeSuiteCases(data.cases as SuiteTestCase[]),
    signOffStatus: sanitizeSignOffStatus(data.signOffStatus),
    seniorComments: sanitizeSeniorComments(data.seniorComments as SuiteSeniorComment[]),
    reviewedBy: clampString(data.reviewedBy, 160),
    reviewedAt: clampString(data.reviewedAt, 64),
    createdAt: timestampToIso(data.createdAt, nowIso),
    updatedAt: timestampToIso(data.updatedAt, nowIso),
  };
}

function mapRunDoc(docId: string, ownerId: string, data: Record<string, unknown>): TestRunRecord {
  const nowIso = new Date().toISOString();
  const results = sanitizeRunResults(data.results as TestRunCaseResult[]);
  const computed = computeRunSummary(results);
  return {
    id: sanitizeDocId(String(data.id || docId), 'run'),
    ownerId: String(data.ownerId || ownerId),
    suiteId: String(data.suiteId || ''),
    suiteName: clampString(data.suiteName || 'Test Suite', 160),
    releaseTag: clampString(data.releaseTag, 60),
    environment: clampString(data.environment, 80),
    status: sanitizeRunStatus(data.status),
    testerName: clampString(data.testerName, 120),
    results,
    summaryPass: typeof data.summaryPass === 'number' ? data.summaryPass : computed.summaryPass,
    summaryFail: typeof data.summaryFail === 'number' ? data.summaryFail : computed.summaryFail,
    summaryBlocked: typeof data.summaryBlocked === 'number' ? data.summaryBlocked : computed.summaryBlocked,
    summarySkipped: typeof data.summarySkipped === 'number' ? data.summarySkipped : computed.summarySkipped,
    summaryNotRun: typeof data.summaryNotRun === 'number' ? data.summaryNotRun : computed.summaryNotRun,
    passRate: typeof data.passRate === 'number' ? data.passRate : computed.passRate,
    startedAt: clampString(data.startedAt, 64),
    completedAt: clampString(data.completedAt, 64),
    createdAt: timestampToIso(data.createdAt, nowIso),
    updatedAt: timestampToIso(data.updatedAt, nowIso),
  };
}

function mapDefectDoc(docId: string, ownerId: string, data: Record<string, unknown>): DefectRecord {
  const nowIso = new Date().toISOString();
  return {
    id: sanitizeDocId(String(data.id || docId), 'bug'),
    ownerId: String(data.ownerId || ownerId),
    suiteId: clampString(data.suiteId, 128),
    runId: clampString(data.runId, 128),
    testCaseId: clampString(data.testCaseId, 64),
    title: clampString(data.title || 'Untitled Defect', 200),
    severity: sanitizeSeverity(data.severity),
    priority: sanitizePriority(data.priority),
    status: sanitizeDefectStatus(data.status),
    stepsToReproduce: clampString(data.stepsToReproduce, 4000),
    expectedResult: clampString(data.expectedResult, 1500),
    actualResult: clampString(data.actualResult, 1500),
    evidenceNote: clampString(data.evidenceNote, 1000),
    evidenceUrl: sanitizeOptionalHttpUrl(data.evidenceUrl),
    redmineUrl: sanitizeOptionalHttpUrl(data.redmineUrl),
    createdAt: timestampToIso(data.createdAt, nowIso),
    updatedAt: timestampToIso(data.updatedAt, nowIso),
  };
}

// ---------- TEST SUITES ----------
export async function loadTestSuitesFromFirestore(uid: string): Promise<TestSuiteRecord[]> {
  const userId = sanitizeDocId(uid, 'user');
  const colPath = `users/${userId}/testSuites`;
  try {
    const q = query(
      collection(requireDb(), 'users', userId, 'testSuites'),
      where('ownerId', '==', userId),
      limit(100)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => mapSuiteDoc(d.id, userId, d.data() as Record<string, unknown>))
      .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, colPath);
  }
}

export async function saveTestSuiteInFirestore(
  uid: string,
  suite: Omit<TestSuiteRecord, 'ownerId' | 'createdAt' | 'updatedAt'>,
  options?: { resetSignOffOnEdit?: boolean }
): Promise<TestSuiteRecord> {
  const userId = sanitizeDocId(uid, 'user');
  const suiteId = sanitizeDocId(suite.id, 'suite');
  const docPath = `users/${userId}/testSuites/${suiteId}`;
  const ref = doc(requireDb(), 'users', userId, 'testSuites', suiteId);

  const safeCases = sanitizeSuiteCases(suite.cases);
  const name = clampString(suite.name, 160);
  if (!name) {
    throw new Error('Suite name is required.');
  }

  try {
    await ensureParentUserProfile(userId);
    const existing = await getDoc(ref);
    if (!existing.exists()) {
      await setDoc(ref, {
        id: suiteId,
        ownerId: userId,
        name,
        module: clampString(suite.module, 120),
        releaseTag: clampString(suite.releaseTag, 60),
        environment: clampString(suite.environment, 80),
        description: clampString(suite.description, 1500),
        cases: safeCases,
        signOffStatus: 'pending',
        seniorComments: [],
        reviewedBy: '',
        reviewedAt: '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      const patch: Record<string, unknown> = {
        name,
        module: clampString(suite.module, 120),
        releaseTag: clampString(suite.releaseTag, 60),
        environment: clampString(suite.environment, 80),
        description: clampString(suite.description, 1500),
        cases: safeCases,
        updatedAt: serverTimestamp(),
      };
      if (options?.resetSignOffOnEdit) {
        patch.signOffStatus = 'pending';
      }
      await updateDoc(ref, patch);
    }
    const fresh = await getDoc(ref);
    return mapSuiteDoc(suiteId, userId, (fresh.data() || {}) as Record<string, unknown>);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, docPath);
  }
}

export async function updateSuiteSeniorReviewInFirestore(
  targetUid: string,
  suiteIdRaw: string,
  review: {
    signOffStatus: SuiteSignOffStatus;
    seniorComments: SuiteSeniorComment[];
    reviewedBy: string;
  }
): Promise<TestSuiteRecord> {
  const userId = sanitizeDocId(targetUid, 'user');
  const suiteId = sanitizeDocId(suiteIdRaw, 'suite');
  const docPath = `users/${userId}/testSuites/${suiteId}`;
  const ref = doc(requireDb(), 'users', userId, 'testSuites', suiteId);

  try {
    await updateDoc(ref, {
      signOffStatus: sanitizeSignOffStatus(review.signOffStatus),
      seniorComments: sanitizeSeniorComments(review.seniorComments),
      reviewedBy: clampString(review.reviewedBy, 160),
      reviewedAt: new Date().toISOString(),
      updatedAt: serverTimestamp(),
    });
    const fresh = await getDoc(ref);
    return mapSuiteDoc(suiteId, userId, (fresh.data() || {}) as Record<string, unknown>);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, docPath);
  }
}

export async function deleteTestSuiteFromFirestore(uid: string, suiteIdRaw: string): Promise<void> {
  const userId = sanitizeDocId(uid, 'user');
  const suiteId = sanitizeDocId(suiteIdRaw, 'suite');
  const docPath = `users/${userId}/testSuites/${suiteId}`;
  try {
    await ensureParentUserProfile(userId);
    await deleteDoc(doc(requireDb(), 'users', userId, 'testSuites', suiteId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, docPath);
  }
}

// ---------- TEST RUNS ----------
export async function loadTestRunsFromFirestore(uid: string): Promise<TestRunRecord[]> {
  const userId = sanitizeDocId(uid, 'user');
  const colPath = `users/${userId}/testRuns`;
  try {
    const q = query(
      collection(requireDb(), 'users', userId, 'testRuns'),
      where('ownerId', '==', userId),
      limit(100)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => mapRunDoc(d.id, userId, d.data() as Record<string, unknown>))
      .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, colPath);
  }
}

export async function saveTestRunInFirestore(
  uid: string,
  run: Omit<TestRunRecord, 'ownerId' | 'createdAt' | 'updatedAt' | 'summaryPass' | 'summaryFail' | 'summaryBlocked' | 'summarySkipped' | 'summaryNotRun' | 'passRate'>
): Promise<TestRunRecord> {
  const userId = sanitizeDocId(uid, 'user');
  const runId = sanitizeDocId(run.id, 'run');
  const suiteId = sanitizeDocId(run.suiteId, 'suite');
  const docPath = `users/${userId}/testRuns/${runId}`;
  const ref = doc(requireDb(), 'users', userId, 'testRuns', runId);

  const safeResults = sanitizeRunResults(run.results);
  const summary = computeRunSummary(safeResults);
  const suiteName = clampString(run.suiteName || 'Test Suite', 160);
  const status = sanitizeRunStatus(run.status);
  const completedAt =
    status === 'completed' ? clampString(run.completedAt || new Date().toISOString(), 64) : '';

  try {
    await ensureParentUserProfile(userId);
    const existing = await getDoc(ref);
    if (!existing.exists()) {
      await setDoc(ref, {
        id: runId,
        ownerId: userId,
        suiteId,
        suiteName,
        releaseTag: clampString(run.releaseTag, 60),
        environment: clampString(run.environment, 80),
        status,
        testerName: clampString(run.testerName, 120),
        results: safeResults,
        ...summary,
        startedAt: clampString(run.startedAt || new Date().toISOString(), 64),
        completedAt,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        suiteName,
        releaseTag: clampString(run.releaseTag, 60),
        environment: clampString(run.environment, 80),
        status,
        testerName: clampString(run.testerName, 120),
        results: safeResults,
        ...summary,
        completedAt,
        updatedAt: serverTimestamp(),
      });
    }
    const fresh = await getDoc(ref);
    return mapRunDoc(runId, userId, (fresh.data() || {}) as Record<string, unknown>);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, docPath);
  }
}

export async function deleteTestRunFromFirestore(uid: string, runIdRaw: string): Promise<void> {
  const userId = sanitizeDocId(uid, 'user');
  const runId = sanitizeDocId(runIdRaw, 'run');
  const docPath = `users/${userId}/testRuns/${runId}`;
  try {
    await ensureParentUserProfile(userId);
    await deleteDoc(doc(requireDb(), 'users', userId, 'testRuns', runId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, docPath);
  }
}

// ---------- DEFECTS ----------
export async function loadDefectsFromFirestore(uid: string): Promise<DefectRecord[]> {
  const userId = sanitizeDocId(uid, 'user');
  const colPath = `users/${userId}/defects`;
  try {
    const q = query(
      collection(requireDb(), 'users', userId, 'defects'),
      where('ownerId', '==', userId),
      limit(150)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => mapDefectDoc(d.id, userId, d.data() as Record<string, unknown>))
      .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, colPath);
  }
}

export async function saveDefectInFirestore(
  uid: string,
  defect: Omit<DefectRecord, 'ownerId' | 'createdAt' | 'updatedAt'>
): Promise<DefectRecord> {
  const userId = sanitizeDocId(uid, 'user');
  const defectId = sanitizeDocId(defect.id, 'bug');
  const docPath = `users/${userId}/defects/${defectId}`;
  const ref = doc(requireDb(), 'users', userId, 'defects', defectId);

  const title = clampString(defect.title, 200);
  if (!title) {
    throw new Error('Defect title is required.');
  }

  const fields = {
    suiteId: clampString(defect.suiteId, 128),
    runId: clampString(defect.runId, 128),
    testCaseId: clampString(defect.testCaseId, 64),
    title,
    severity: sanitizeSeverity(defect.severity),
    priority: sanitizePriority(defect.priority),
    status: sanitizeDefectStatus(defect.status),
    stepsToReproduce: clampString(defect.stepsToReproduce, 4000),
    expectedResult: clampString(defect.expectedResult, 1500),
    actualResult: clampString(defect.actualResult, 1500),
    evidenceNote: clampString(defect.evidenceNote, 1000),
    evidenceUrl: sanitizeOptionalHttpUrl(defect.evidenceUrl),
    redmineUrl: sanitizeOptionalHttpUrl(defect.redmineUrl),
  };

  try {
    await ensureParentUserProfile(userId);
    const existing = await getDoc(ref);
    if (!existing.exists()) {
      await setDoc(ref, {
        id: defectId,
        ownerId: userId,
        ...fields,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        ...fields,
        updatedAt: serverTimestamp(),
      });
    }
    const fresh = await getDoc(ref);
    return mapDefectDoc(defectId, userId, (fresh.data() || {}) as Record<string, unknown>);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, docPath);
  }
}

export async function updateDefectStatusInFirestore(
  uid: string,
  defectIdRaw: string,
  status: DefectStatus
): Promise<void> {
  const userId = sanitizeDocId(uid, 'user');
  const defectId = sanitizeDocId(defectIdRaw, 'bug');
  const docPath = `users/${userId}/defects/${defectId}`;
  try {
    await ensureParentUserProfile(userId);
    await updateDoc(doc(requireDb(), 'users', userId, 'defects', defectId), {
      status: sanitizeDefectStatus(status),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, docPath);
  }
}

export async function deleteDefectFromFirestore(uid: string, defectIdRaw: string): Promise<void> {
  const userId = sanitizeDocId(uid, 'user');
  const defectId = sanitizeDocId(defectIdRaw, 'bug');
  const docPath = `users/${userId}/defects/${defectId}`;
  try {
    await ensureParentUserProfile(userId);
    await deleteDoc(doc(requireDb(), 'users', userId, 'defects', defectId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, docPath);
  }
}
