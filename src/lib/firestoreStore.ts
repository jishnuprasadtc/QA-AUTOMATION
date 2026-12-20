import type { User } from 'firebase/auth';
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
  Timestamp,
  updateDoc,
  where,
  type Firestore,
} from 'firebase/firestore';
import type {
  AiLabRecord,
  AiLabRecordKind,
  CoverageAnalysisSummary,
  DevTestCaseExplanation,
  MediaQACheck,
  MentorTab,
  QAReviewResult,
  RedmineIssue,
  RedminePriority,
  RedmineStatus,
  SavedMediaUploadEntry,
  StagedStoryTestCase,
  StagedSuggestion,
} from '../types/qa';
import type {
  QaHubContentData,
  SeniorSuggestion,
  SeniorUpdate,
  SeniorSuggestionCategory,
  SeniorSuggestionPriority,
  SeniorSuggestionStatus,
  SeniorUpdateType,
} from '../data/qaStandardsData';
import { auth, db } from './firebaseAuth';
import { DEFAULT_ALERT_EMAIL } from './redmineApi';

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

function requireDb(): Firestore {
  if (!db) {
    throw new Error('Firestore is not initialized (missing Firebase API key).');
  }
  return db;
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth?.currentUser?.uid,
      email: auth?.currentUser?.email,
      emailVerified: auth?.currentUser?.emailVerified,
      isAnonymous: auth?.currentUser?.isAnonymous,
      tenantId: auth?.currentUser?.tenantId,
      providerInfo:
        auth?.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

const VALID_ID_RE = /^[a-zA-Z0-9_-]{1,128}$/;
const VALID_EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const VALID_HTTP_URL_RE = /^https?:\/\/.+$/;

export function sanitizeDocId(raw: string, fallbackPrefix: string): string {
  const cleaned = String(raw || '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]+/g, '-')
    .slice(0, 120);
  if (cleaned && VALID_ID_RE.test(cleaned)) {
    return cleaned;
  }
  return `${fallbackPrefix}-${Date.now()}`;
}

export function clampString(raw: unknown, maxLength: number, fallback = ''): string {
  const value = typeof raw === 'string' ? raw.trim() : fallback;
  return value.slice(0, maxLength);
}

function sanitizeEmail(raw: unknown, fallback: string): string {
  const cleaned = clampString(raw, 254).toLowerCase();
  return VALID_EMAIL_RE.test(cleaned) ? cleaned : fallback;
}

export function timestampToIso(value: unknown, fallback: string): string {
  if (value instanceof Timestamp) {
    return value.toDate().toISOString();
  }
  if (typeof value === 'string' && value.trim()) {
    return value;
  }
  return fallback;
}

export interface FirestoreUserProfile {
  uid: string;
  email: string;
  displayName: string;
  alertEmail: string;
  autoEmailEnabled: boolean;
  lastAlertSentAt: string | null;
}

export interface FirestoreUserTableRow extends FirestoreUserProfile {
  createdAt: string;
  updatedAt: string;
}

export const ADMIN_EMAIL = 'tcjishnuprasad@gmail.com';

export async function loadAllUsersFromFirestore(): Promise<FirestoreUserTableRow[]> {
  const colPath = 'users';
  try {
    const q = query(collection(requireDb(), 'users'), limit(100));
    const snap = await getDocs(q);
    const nowIso = new Date().toISOString();
    const rows: FirestoreUserTableRow[] = snap.docs.map((docSnap) => {
      const data = docSnap.data();
      const email = clampString(data.email, 254).toLowerCase();
      return {
        uid: String(data.uid || docSnap.id),
        email,
        displayName: clampString(data.displayName || email.split('@')[0] || 'QA User', 120),
        alertEmail: clampString(data.alertEmail || email, 254).toLowerCase(),
        autoEmailEnabled:
          typeof data.autoEmailEnabled === 'boolean' ? data.autoEmailEnabled : true,
        lastAlertSentAt:
          typeof data.lastAlertSentAt === 'string' && data.lastAlertSentAt.trim()
            ? data.lastAlertSentAt
            : null,
        createdAt: timestampToIso(data.createdAt, nowIso),
        updatedAt: timestampToIso(data.updatedAt, nowIso),
      };
    });
    return rows.sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, colPath);
  }
}

const ensuredProfileUids = new Set<string>();

export async function ensureParentUserProfile(uid: string): Promise<void> {
  const userId = sanitizeDocId(uid, 'user');
  if (ensuredProfileUids.has(userId)) return;
  const current = auth?.currentUser;
  if (!current || current.uid !== userId || !current.emailVerified) return;
  await syncUserProfileInFirestore(current);
}

export async function syncUserProfileInFirestore(
  user: User,
  defaults?: { alertEmail?: string; autoEmailEnabled?: boolean }
): Promise<FirestoreUserProfile | null> {
  if (!user?.uid || !user.email || !user.emailVerified) return null;
  const userId = sanitizeDocId(user.uid, 'user');
  const docPath = `users/${userId}`;
  const ref = doc(requireDb(), 'users', userId);

  try {
    const snap = await getDoc(ref);
    const safeEmail = sanitizeEmail(user.email, DEFAULT_ALERT_EMAIL);
    const safeDisplayName = clampString(user.displayName || safeEmail.split('@')[0], 120);

    if (!snap.exists()) {
      const alertEmail = sanitizeEmail(defaults?.alertEmail || safeEmail, safeEmail);
      const autoEmailEnabled =
        typeof defaults?.autoEmailEnabled === 'boolean' ? defaults.autoEmailEnabled : true;
      await setDoc(ref, {
        uid: userId,
        email: safeEmail,
        displayName: safeDisplayName,
        alertEmail,
        autoEmailEnabled,
        lastAlertSentAt: '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      ensuredProfileUids.add(userId);
      return {
        uid: userId,
        email: safeEmail,
        displayName: safeDisplayName,
        alertEmail,
        autoEmailEnabled,
        lastAlertSentAt: null,
      };
    }

    const data = snap.data();
    if (data.email !== safeEmail || data.displayName !== safeDisplayName) {
      await updateDoc(ref, {
        email: safeEmail,
        displayName: safeDisplayName,
        updatedAt: serverTimestamp(),
      });
    }

    ensuredProfileUids.add(userId);
    return {
      uid: userId,
      email: safeEmail,
      displayName: safeDisplayName,
      alertEmail: sanitizeEmail(data.alertEmail, DEFAULT_ALERT_EMAIL),
      autoEmailEnabled:
        typeof data.autoEmailEnabled === 'boolean' ? data.autoEmailEnabled : true,
      lastAlertSentAt:
        typeof data.lastAlertSentAt === 'string' && data.lastAlertSentAt.trim()
          ? data.lastAlertSentAt
          : null,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, docPath);
  }
}

export async function updateAlertSettingsInFirestore(
  uid: string,
  patch: { alertEmail?: string; autoEmailEnabled?: boolean; lastAlertSentAt?: string | null }
): Promise<void> {
  const userId = sanitizeDocId(uid, 'user');
  const docPath = `users/${userId}`;
  const ref = doc(requireDb(), 'users', userId);
  try {
    await ensureParentUserProfile(userId);
    const updatePayload: Record<string, unknown> = {
      updatedAt: serverTimestamp(),
    };
    if (patch.alertEmail !== undefined) {
      updatePayload.alertEmail = sanitizeEmail(patch.alertEmail, DEFAULT_ALERT_EMAIL);
    }
    if (typeof patch.autoEmailEnabled === 'boolean') {
      updatePayload.autoEmailEnabled = patch.autoEmailEnabled;
    }
    if (patch.lastAlertSentAt !== undefined) {
      updatePayload.lastAlertSentAt = clampString(patch.lastAlertSentAt || '', 64);
    }
    await updateDoc(ref, updatePayload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, docPath);
  }
}

export async function loadRedmineIssuesFromFirestore(uid: string): Promise<RedmineIssue[]> {
  const userId = sanitizeDocId(uid, 'user');
  const colPath = `users/${userId}/redmineIssues`;
  try {
    const q = query(
      collection(requireDb(), 'users', userId, 'redmineIssues'),
      where('ownerId', '==', userId),
      limit(100)
    );
    const snap = await getDocs(q);
    const nowIso = new Date().toISOString();
    const list: RedmineIssue[] = snap.docs.map((docSnap) => {
      const data = docSnap.data();
      const status: RedmineStatus = data.status === 'complete' ? 'complete' : 'pending';
      const priority: RedminePriority =
        data.priority === 'High' || data.priority === 'Low' || data.priority === 'Medium'
          ? data.priority
          : 'Medium';
      return {
        id: String(data.id || docSnap.id),
        issueKey: clampString(data.issueKey, 32, '#RM-001'),
        title: clampString(data.title, 200, 'Assigned Redmine Issue'),
        url: clampString(data.url, 1000, ''),
        status,
        percentage:
          typeof data.percentage === 'number' && Number.isFinite(data.percentage)
            ? Math.max(0, Math.min(100, Math.round(data.percentage)))
            : status === 'complete'
            ? 100
            : 0,
        priority,
        dueDate: clampString(data.dueDate, 20, ''),
        notes: clampString(data.notes, 1000, ''),
        createdAt: timestampToIso(data.createdAt, nowIso),
        updatedAt: timestampToIso(data.updatedAt, nowIso),
        completedAt:
          typeof data.completedAt === 'string' && data.completedAt.trim()
            ? data.completedAt
            : null,
      };
    });
    return list.sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, colPath);
  }
}

export async function upsertRedmineIssueInFirestore(
  uid: string,
  issue: RedmineIssue
): Promise<void> {
  const userId = sanitizeDocId(uid, 'user');
  const issueId = sanitizeDocId(issue.id, 'rm');
  const docPath = `users/${userId}/redmineIssues/${issueId}`;
  const ref = doc(requireDb(), 'users', userId, 'redmineIssues', issueId);
  const safeUrl = clampString(issue.url, 1000);
  if (!VALID_HTTP_URL_RE.test(safeUrl)) return;

  const status: RedmineStatus = issue.status === 'complete' ? 'complete' : 'pending';
  const percentage = Math.max(0, Math.min(100, Math.round(Number(issue.percentage) || 0)));
  const priority: RedminePriority =
    issue.priority === 'High' || issue.priority === 'Low' || issue.priority === 'Medium'
      ? issue.priority
      : 'Medium';

  try {
    await ensureParentUserProfile(userId);
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        id: issueId,
        ownerId: userId,
        issueKey: clampString(issue.issueKey, 32, '#RM-001') || '#RM-001',
        title: clampString(issue.title, 200, 'Assigned Redmine Issue') || 'Assigned Redmine Issue',
        url: safeUrl,
        status,
        percentage,
        priority,
        dueDate: clampString(issue.dueDate, 20, ''),
        notes: clampString(issue.notes, 1000, ''),
        completedAt: clampString(issue.completedAt || '', 64),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        url: safeUrl,
        issueKey: clampString(issue.issueKey, 32, '#RM-001') || '#RM-001',
        title: clampString(issue.title, 200, 'Assigned Redmine Issue') || 'Assigned Redmine Issue',
        status,
        percentage,
        priority,
        dueDate: clampString(issue.dueDate, 20, ''),
        notes: clampString(issue.notes, 1000, ''),
        completedAt: clampString(issue.completedAt || '', 64),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, docPath);
  }
}

export async function deleteRedmineIssueInFirestore(
  uid: string,
  issueIdRaw: string
): Promise<void> {
  const userId = sanitizeDocId(uid, 'user');
  const issueId = sanitizeDocId(issueIdRaw, 'rm');
  const docPath = `users/${userId}/redmineIssues/${issueId}`;
  try {
    await deleteDoc(doc(requireDb(), 'users', userId, 'redmineIssues', issueId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, docPath);
  }
}

export async function loadMediaUploadsFromFirestore(
  uid: string
): Promise<SavedMediaUploadEntry[]> {
  const userId = sanitizeDocId(uid, 'user');
  const colPath = `users/${userId}/mediaUploads`;
  try {
    const q = query(
      collection(requireDb(), 'users', userId, 'mediaUploads'),
      where('ownerId', '==', userId),
      limit(20)
    );
    const snap = await getDocs(q);
    const list: SavedMediaUploadEntry[] = snap.docs.map((docSnap) => {
      const data = docSnap.data();
      const files = Array.isArray(data.files)
        ? data.files
            .filter((f: unknown) => Boolean(f && typeof f === 'object'))
            .slice(0, 20)
            .map((f: any) => ({
              name: clampString(f.name, 200, 'file'),
              type: clampString(f.type, 100, ''),
              size: typeof f.size === 'number' && Number.isFinite(f.size) ? f.size : 0,
            }))
        : [];
      const checks: MediaQACheck[] = Array.isArray(data.checks)
        ? data.checks
            .filter((c: unknown) => Boolean(c && typeof c === 'object'))
            .slice(0, 50)
            .map((c: any, idx: number) => ({
              id: clampString(c.id, 64, `CHK-${idx + 1}`),
              category: clampString(c.category, 80, 'Functional'),
              status:
                c.status === 'pass' || c.status === 'issue' || c.status === 'warning'
                  ? c.status
                  : 'warning',
              title: clampString(c.title, 200, 'Check'),
              finding: clampString(c.finding, 1000, ''),
              recommendation: clampString(c.recommendation, 1000, ''),
            }))
        : [];
      const testCases: StagedStoryTestCase[] = Array.isArray(data.testCases)
        ? data.testCases
            .filter((tc: unknown) => Boolean(tc && typeof tc === 'object'))
            .slice(0, 100)
            .map((tc: any, idx: number) => ({
              localId: clampString(tc.localId, 80, `fs-media-${docSnap.id}-${idx}`),
              selected: typeof tc.selected === 'boolean' ? tc.selected : true,
              test_id: clampString(tc.test_id, 64, `TC_${idx + 1}`),
              section: clampString(tc.section, 120, 'General'),
              description: clampString(tc.description, 400, ''),
              procedure: clampString(tc.procedure, 1500, ''),
              test_data: clampString(tc.test_data, 500, ''),
              expected_result: clampString(tc.expected_result, 500, ''),
              actual_result: clampString(tc.actual_result, 500, ''),
              category: clampString(tc.category, 80, 'Functional'),
              priority:
                tc.priority === 'High' || tc.priority === 'Low' || tc.priority === 'Medium'
                  ? tc.priority
                  : 'Medium',
              qa_mentor_tip: clampString(tc.qa_mentor_tip, 500, ''),
            }))
        : [];

      return {
        id: String(data.id || docSnap.id),
        uploadedAt: clampString(
          data.uploadedAt,
          64,
          timestampToIso(data.createdAt, new Date().toISOString())
        ),
        moduleName: clampString(data.moduleName, 200, 'Uploaded Media QA'),
        targetUrl: clampString(data.targetUrl, 1000, ''),
        notes: clampString(data.notes, 2000, ''),
        files,
        savedSpecPath:
          typeof data.savedSpecPath === 'string' && data.savedSpecPath.trim()
            ? data.savedSpecPath
            : null,
        result: {
          mediaSummary: clampString(data.mediaSummary, 4000, ''),
          analyzedFiles: files.map((f) => f.name),
          suggestedFileName: clampString(data.suggestedFileName, 120, 'media-qa-flow'),
          checks,
          testCases,
          playwrightSpec: clampString(data.playwrightSpec, 60000, ''),
          futureScope: [],
        },
      };
    });

    return list.sort((a, b) => Date.parse(b.uploadedAt) - Date.parse(a.uploadedAt));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, colPath);
  }
}

export async function saveMediaUploadInFirestore(
  uid: string,
  entry: SavedMediaUploadEntry
): Promise<void> {
  const userId = sanitizeDocId(uid, 'user');
  const uploadId = sanitizeDocId(entry.id, 'upload');
  const docPath = `users/${userId}/mediaUploads/${uploadId}`;
  const ref = doc(requireDb(), 'users', userId, 'mediaUploads', uploadId);

  const safeFiles = (entry.files || []).slice(0, 20).map((f) => ({
    name: clampString(f.name, 200, 'file'),
    type: clampString(f.type, 100, ''),
    size: typeof f.size === 'number' && Number.isFinite(f.size) ? Math.max(0, Math.round(f.size)) : 0,
  }));

  const safeChecks = (entry.result?.checks || []).slice(0, 50).map((c, idx) => ({
    id: clampString(c?.id, 64, `CHK-${idx + 1}`),
    category: clampString(c?.category, 80, 'Functional'),
    status: c?.status === 'pass' || c?.status === 'issue' ? c.status : 'warning',
    title: clampString(c?.title, 200, 'Check'),
    finding: clampString(c?.finding, 1000, ''),
    recommendation: clampString(c?.recommendation, 1000, ''),
  }));

  const safeTestCases = (entry.result?.testCases || []).slice(0, 100).map((tc, idx) => ({
    localId: clampString(tc?.localId, 80, `media-${uploadId}-${idx}`),
    selected: Boolean(tc?.selected ?? true),
    test_id: clampString(tc?.test_id, 64, `TC_${idx + 1}`),
    section: clampString(tc?.section, 120, 'General'),
    description: clampString(tc?.description, 400, ''),
    procedure: clampString(tc?.procedure, 1500, ''),
    test_data: clampString(tc?.test_data, 500, ''),
    expected_result: clampString(tc?.expected_result, 500, ''),
    actual_result: clampString(tc?.actual_result, 500, ''),
    category: clampString(tc?.category, 80, 'Functional'),
    priority:
      tc?.priority === 'High' || tc?.priority === 'Low' || tc?.priority === 'Medium'
        ? tc.priority
        : 'Medium',
    qa_mentor_tip: clampString(tc?.qa_mentor_tip, 500, ''),
  }));

  try {
    await ensureParentUserProfile(userId);
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        id: uploadId,
        ownerId: userId,
        moduleName: clampString(entry.moduleName, 200, 'Uploaded Media QA') || 'Uploaded Media QA',
        targetUrl: clampString(entry.targetUrl, 1000, ''),
        notes: clampString(entry.notes, 2000, ''),
        savedSpecPath: clampString(entry.savedSpecPath || '', 300),
        mediaSummary: clampString(entry.result?.mediaSummary, 4000, ''),
        suggestedFileName: clampString(entry.result?.suggestedFileName, 120, 'media-qa-flow'),
        playwrightSpec: clampString(entry.result?.playwrightSpec, 60000, ''),
        files: safeFiles,
        checks: safeChecks,
        testCases: safeTestCases,
        uploadedAt: clampString(entry.uploadedAt, 64, new Date().toISOString()),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        checks: safeChecks,
        testCases: safeTestCases,
        playwrightSpec: clampString(entry.result?.playwrightSpec, 60000, ''),
        savedSpecPath: clampString(entry.savedSpecPath || '', 300),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, docPath);
  }
}

export async function deleteMediaUploadInFirestore(
  uid: string,
  uploadIdRaw: string
): Promise<void> {
  const userId = sanitizeDocId(uid, 'user');
  const uploadId = sanitizeDocId(uploadIdRaw, 'upload');
  const docPath = `users/${userId}/mediaUploads/${uploadId}`;
  try {
    await deleteDoc(doc(requireDb(), 'users', userId, 'mediaUploads', uploadId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, docPath);
  }
}

const VALID_MENTOR_TABS = new Set<MentorTab>([
  'agent',
  'review',
  'story',
  'media',
  'pwdocs',
  'devhandoff',
  'suggestions',
  'testdata',
]);

export interface FirestoreWorkspacePrefs {
  workspaceView: 'dashboard' | 'redmine' | 'sheets' | 'ailab';
  mentorTab: MentorTab;
  lastSpreadsheetId: string | null;
  lastSpreadsheetTitle: string | null;
  lastTabTitle: string | null;
}

export async function loadWorkspacePrefsFromFirestore(
  uid: string
): Promise<FirestoreWorkspacePrefs | null> {
  const userId = sanitizeDocId(uid, 'user');
  const docPath = `users/${userId}/workspace/state`;
  try {
    const snap = await getDoc(doc(requireDb(), 'users', userId, 'workspace', 'state'));
    if (!snap.exists()) return null;
    const data = snap.data();
    const workspaceView =
      data.workspaceView === 'redmine' ||
      data.workspaceView === 'sheets' ||
      data.workspaceView === 'ailab'
        ? data.workspaceView
        : 'dashboard';
    const rawTab = String(data.mentorTab || 'review') as MentorTab;
    const mentorTab: MentorTab = VALID_MENTOR_TABS.has(rawTab) ? rawTab : 'review';
    return {
      workspaceView,
      mentorTab,
      lastSpreadsheetId: data.lastSpreadsheetId || null,
      lastSpreadsheetTitle: data.lastSpreadsheetTitle || null,
      lastTabTitle: data.lastTabTitle || null,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, docPath);
  }
}

export async function saveWorkspacePrefsInFirestore(
  uid: string,
  prefs: FirestoreWorkspacePrefs
): Promise<void> {
  const userId = sanitizeDocId(uid, 'user');
  const docPath = `users/${userId}/workspace/state`;
  const ref = doc(requireDb(), 'users', userId, 'workspace', 'state');

  const safeView =
    prefs.workspaceView === 'redmine' ||
    prefs.workspaceView === 'sheets' ||
    prefs.workspaceView === 'ailab'
      ? prefs.workspaceView
      : 'dashboard';
  const safeMentorTab: MentorTab = VALID_MENTOR_TABS.has(prefs.mentorTab)
    ? prefs.mentorTab
    : 'review';

  const safePayload = {
    workspaceView: safeView,
    mentorTab: safeMentorTab,
    lastSpreadsheetId: clampString(prefs.lastSpreadsheetId || '', 200),
    lastSpreadsheetTitle: clampString(prefs.lastSpreadsheetTitle || '', 200),
    lastTabTitle: clampString(prefs.lastTabTitle || '', 200),
    updatedAt: serverTimestamp(),
  };

  try {
    await ensureParentUserProfile(userId);
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        ownerId: userId,
        ...safePayload,
        createdAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, safePayload);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, docPath);
  }
}

export interface FirestoreSavedTestWork {
  storyCases: StagedStoryTestCase[];
  storySuggestionNote: string | null;
  stagedSuggestions: StagedSuggestion[];
  suggestCoverageSummary: CoverageAnalysisSummary | null;
  devExplanation: DevTestCaseExplanation | null;
  reviewResult: QAReviewResult | null;
}

function safeParseJson<T>(raw: unknown): T | null {
  if (typeof raw !== 'string' || !raw.trim()) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

function safeSerializeBounded(value: unknown, maxLength: number): string {
  if (!value) return '';
  try {
    const json = JSON.stringify(value);
    if (json.length <= maxLength) return json;
    return '';
  } catch {
    return '';
  }
}

export async function loadSavedTestWorkFromFirestore(
  uid: string
): Promise<FirestoreSavedTestWork | null> {
  const userId = sanitizeDocId(uid, 'user');
  const docPath = `users/${userId}/savedTestWork/current`;
  try {
    const snap = await getDoc(doc(requireDb(), 'users', userId, 'savedTestWork', 'current'));
    if (!snap.exists()) return null;
    const data = snap.data();

    const storyCases: StagedStoryTestCase[] = Array.isArray(data.storyCases)
      ? data.storyCases
          .filter((tc: unknown) => Boolean(tc && typeof tc === 'object'))
          .slice(0, 200)
          .map((tc: any, idx: number) => ({
            localId: clampString(tc.localId, 80, `fs-story-${idx}`),
            selected: typeof tc.selected === 'boolean' ? tc.selected : true,
            test_id: clampString(tc.test_id, 64, `TC_${idx + 1}`),
            section: clampString(tc.section, 120, 'General'),
            description: clampString(tc.description, 400, ''),
            procedure: clampString(tc.procedure, 1500, ''),
            test_data: clampString(tc.test_data, 500, ''),
            expected_result: clampString(tc.expected_result, 500, ''),
            actual_result: clampString(tc.actual_result, 500, ''),
            category: clampString(tc.category, 80, 'Functional'),
            priority:
              tc.priority === 'High' || tc.priority === 'Low' || tc.priority === 'Medium'
                ? tc.priority
                : 'Medium',
            qa_mentor_tip: clampString(tc.qa_mentor_tip, 500, ''),
          }))
      : [];

    const stagedSuggestions: StagedSuggestion[] = Array.isArray(data.stagedSuggestions)
      ? data.stagedSuggestions
          .filter((s: unknown) => Boolean(s && typeof s === 'object'))
          .slice(0, 200)
          .map((s: any, idx: number) => ({
            localId: clampString(s.localId, 80, `fs-sugg-${idx}`),
            selected: typeof s.selected === 'boolean' ? s.selected : true,
            case_type: s.case_type === 'positive' ? 'positive' : 'negative',
            section: clampString(s.section, 120, ''),
            description: clampString(s.description, 400, ''),
            procedure: clampString(s.procedure, 1500, ''),
            test_data: clampString(s.test_data, 500, ''),
            expected_result: clampString(s.expected_result, 500, ''),
            qa_mentor_tip: clampString(s.qa_mentor_tip, 500, ''),
          }))
      : [];

    return {
      storyCases,
      storySuggestionNote:
        typeof data.storySuggestionNote === 'string' && data.storySuggestionNote.trim()
          ? data.storySuggestionNote
          : null,
      stagedSuggestions,
      suggestCoverageSummary: safeParseJson<CoverageAnalysisSummary>(
        data.suggestCoverageSummaryJson
      ),
      devExplanation: safeParseJson<DevTestCaseExplanation>(data.devExplanationJson),
      reviewResult: safeParseJson<QAReviewResult>(data.reviewResultJson),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, docPath);
  }
}

export async function saveSavedTestWorkInFirestore(
  uid: string,
  work: FirestoreSavedTestWork
): Promise<void> {
  const userId = sanitizeDocId(uid, 'user');
  const docPath = `users/${userId}/savedTestWork/current`;
  const ref = doc(requireDb(), 'users', userId, 'savedTestWork', 'current');

  const safeStoryCases = (work.storyCases || []).slice(0, 200).map((tc, idx) => ({
    localId: clampString(tc?.localId, 80, `story-${idx}`),
    selected: Boolean(tc?.selected ?? true),
    test_id: clampString(tc?.test_id, 64, `TC_${idx + 1}`),
    section: clampString(tc?.section, 120, 'General'),
    description: clampString(tc?.description, 400, ''),
    procedure: clampString(tc?.procedure, 1500, ''),
    test_data: clampString(tc?.test_data, 500, ''),
    expected_result: clampString(tc?.expected_result, 500, ''),
    actual_result: clampString(tc?.actual_result, 500, ''),
    category: clampString(tc?.category, 80, 'Functional'),
    priority:
      tc?.priority === 'High' || tc?.priority === 'Low' || tc?.priority === 'Medium'
        ? tc.priority
        : 'Medium',
    qa_mentor_tip: clampString(tc?.qa_mentor_tip, 500, ''),
  }));

  const safeSuggestions = (work.stagedSuggestions || []).slice(0, 200).map((s, idx) => ({
    localId: clampString(s?.localId, 80, `sugg-${idx}`),
    selected: Boolean(s?.selected ?? true),
    case_type: s?.case_type === 'positive' ? 'positive' : 'negative',
    section: clampString(s?.section, 120, ''),
    description: clampString(s?.description, 400, ''),
    procedure: clampString(s?.procedure, 1500, ''),
    test_data: clampString(s?.test_data, 500, ''),
    expected_result: clampString(s?.expected_result, 500, ''),
    qa_mentor_tip: clampString(s?.qa_mentor_tip, 500, ''),
  }));

  const safePayload = {
    storyCases: safeStoryCases,
    storySuggestionNote: clampString(work.storySuggestionNote || '', 2000),
    stagedSuggestions: safeSuggestions,
    suggestCoverageSummaryJson: safeSerializeBounded(work.suggestCoverageSummary, 8000),
    devExplanationJson: safeSerializeBounded(work.devExplanation, 120000),
    reviewResultJson: safeSerializeBounded(work.reviewResult, 120000),
    updatedAt: serverTimestamp(),
  };

  try {
    await ensureParentUserProfile(userId);
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        ownerId: userId,
        ...safePayload,
        createdAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, safePayload);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, docPath);
  }
}

const VALID_AI_LAB_KINDS = new Set<AiLabRecordKind>(['chat', 'research', 'doc', 'transcript']);

export async function loadAiLabRecordsFromFirestore(uid: string): Promise<AiLabRecord[]> {
  const userId = sanitizeDocId(uid, 'user');
  const colPath = `users/${userId}/aiLabRecords`;
  try {
    const q = query(
      collection(requireDb(), 'users', userId, 'aiLabRecords'),
      where('ownerId', '==', userId),
      limit(40)
    );
    const snap = await getDocs(q);
    const nowIso = new Date().toISOString();
    const list: AiLabRecord[] = snap.docs.map((docSnap) => {
      const data = docSnap.data();
      const rawKind = String(data.kind || 'chat') as AiLabRecordKind;
      const kind: AiLabRecordKind = VALID_AI_LAB_KINDS.has(rawKind) ? rawKind : 'chat';
      return {
        id: String(data.id || docSnap.id),
        kind,
        title: clampString(data.title, 200, 'Saved AI Session') || 'Saved AI Session',
        model: clampString(data.model, 80, 'gemini-4-hydrogen'),
        summary: clampString(data.summary, 4000, ''),
        payloadJson: clampString(data.payloadJson, 120000, '{}'),
        createdAt: timestampToIso(data.createdAt, nowIso),
        updatedAt: timestampToIso(data.updatedAt, nowIso),
      };
    });
    return list.sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, colPath);
  }
}

export async function saveAiLabRecordInFirestore(
  uid: string,
  record: {
    id: string;
    kind: AiLabRecordKind;
    title: string;
    model: string;
    summary: string;
    payloadJson: string;
  }
): Promise<void> {
  const userId = sanitizeDocId(uid, 'user');
  const recordId = sanitizeDocId(record.id, 'ailab');
  const docPath = `users/${userId}/aiLabRecords/${recordId}`;
  const ref = doc(requireDb(), 'users', userId, 'aiLabRecords', recordId);

  const kind: AiLabRecordKind = VALID_AI_LAB_KINDS.has(record.kind) ? record.kind : 'chat';
  const safeTitle = clampString(record.title, 200, 'Saved AI Session') || 'Saved AI Session';
  const safeModel = clampString(record.model, 80, 'gemini-4-hydrogen');
  const safeSummary = clampString(record.summary, 4000, '');
  const safePayloadJson =
    typeof record.payloadJson === 'string' && record.payloadJson.length <= 120000
      ? record.payloadJson
      : record.payloadJson.slice(0, 120000);

  try {
    await ensureParentUserProfile(userId);
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        id: recordId,
        ownerId: userId,
        kind,
        title: safeTitle,
        model: safeModel,
        summary: safeSummary,
        payloadJson: safePayloadJson,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        title: safeTitle,
        model: safeModel,
        summary: safeSummary,
        payloadJson: safePayloadJson,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, docPath);
  }
}

export async function deleteAiLabRecordInFirestore(
  uid: string,
  recordIdRaw: string
): Promise<void> {
  const userId = sanitizeDocId(uid, 'user');
  const recordId = sanitizeDocId(recordIdRaw, 'ailab');
  const docPath = `users/${userId}/aiLabRecords/${recordId}`;
  try {
    await deleteDoc(doc(requireDb(), 'users', userId, 'aiLabRecords', recordId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, docPath);
  }
}

const VALID_SUG_CATEGORIES = new Set<SeniorSuggestionCategory>([
  'Coverage Gap',
  'Boundary / BVA',
  'Steps Clarity',
  'Expected Result',
  'Negative Case',
  'Automation / Locator',
  'UI / Responsive',
  'Security',
]);

const VALID_SUG_STATUSES = new Set<SeniorSuggestionStatus>([
  'Open',
  'In Progress',
  'Resolved',
]);

const VALID_SUG_PRIORITIES = new Set<SeniorSuggestionPriority>(['High', 'Medium', 'Low']);

const VALID_UPDATE_TYPES = new Set<SeniorUpdateType>([
  'New Guideline',
  'Test Case Update',
  'Release Note',
  'Blocker / Alert',
]);

function sanitizeSeniorSuggestions(raw: unknown): SeniorSuggestion[] {
  if (!Array.isArray(raw)) return [];
  const nowIso = new Date().toISOString();
  return raw
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .slice(0, 100)
    .map((item, idx) => ({
      id: clampString(item.id, 80, `sug-${Date.now()}-${idx}`) || `sug-${idx}`,
      testCaseRef: clampString(item.testCaseRef, 80, 'General') || 'General',
      reviewerName: clampString(item.reviewerName, 80, 'Senior QA Lead') || 'Senior QA Lead',
      category: VALID_SUG_CATEGORIES.has(item.category as SeniorSuggestionCategory)
        ? (item.category as SeniorSuggestionCategory)
        : 'Coverage Gap',
      priority: VALID_SUG_PRIORITIES.has(item.priority as SeniorSuggestionPriority)
        ? (item.priority as SeniorSuggestionPriority)
        : 'Medium',
      suggestion: clampString(item.suggestion, 2000, ''),
      status: VALID_SUG_STATUSES.has(item.status as SeniorSuggestionStatus)
        ? (item.status as SeniorSuggestionStatus)
        : 'Open',
      resolutionNote: clampString(item.resolutionNote, 1500, ''),
      createdAt: clampString(item.createdAt, 64, nowIso) || nowIso,
      updatedAt: clampString(item.updatedAt, 64, nowIso) || nowIso,
    }));
}

function sanitizeSeniorUpdates(raw: unknown): SeniorUpdate[] {
  if (!Array.isArray(raw)) return [];
  const nowIso = new Date().toISOString();
  return raw
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .slice(0, 50)
    .map((item, idx) => ({
      id: clampString(item.id, 80, `upd-${Date.now()}-${idx}`) || `upd-${idx}`,
      title: clampString(item.title, 160, 'QA Update') || 'QA Update',
      type: VALID_UPDATE_TYPES.has(item.type as SeniorUpdateType)
        ? (item.type as SeniorUpdateType)
        : 'New Guideline',
      body: clampString(item.body, 3000, ''),
      author: clampString(item.author, 80, 'Senior QA Lead') || 'Senior QA Lead',
      pinned: Boolean(item.pinned),
      createdAt: clampString(item.createdAt, 64, nowIso) || nowIso,
      updatedAt: clampString(item.updatedAt, 64, nowIso) || nowIso,
    }));
}

function sanitizeQaHubPayload(data: QaHubContentData) {
  return {
    coverageMatrix: (data.coverageMatrix || []).slice(0, 40).map((r, i) => ({
      id: typeof r.id === 'number' && Number.isFinite(r.id) ? Math.round(r.id) : i + 1,
      category: clampString(r.category, 120, 'Category'),
      coreScenarios: clampString(r.coreScenarios, 1000, ''),
      missedExamples: clampString(r.missedExamples, 1000, ''),
    })),
    atomicSchema: (data.atomicSchema || []).slice(0, 40).map((a) => ({
      field: clampString(a.field, 120, 'Field'),
      rule: clampString(a.rule, 800, ''),
    })),
    rtmRows: (data.rtmRows || []).slice(0, 150).map((r, i) => ({
      id: clampString(r.id, 80, `rtm-${i}`),
      reqId: clampString(r.reqId, 60, `REQ-${i + 1}`),
      requirement: clampString(r.requirement, 600, ''),
      happyIds: clampString(r.happyIds, 300, ''),
      negativeIds: clampString(r.negativeIds, 300, ''),
      boundaryIds: clampString(r.boundaryIds, 300, ''),
    })),
    moduleChecklists: (data.moduleChecklists || []).slice(0, 30).map((m, mi) => ({
      id: clampString(m.id, 80, `mod-${mi}`),
      module: clampString(m.module, 120, 'Module'),
      summary: clampString(m.summary, 400, ''),
      items: (m.items || []).slice(0, 50).map((it, ii) => ({
        id: clampString(it.id, 80, `chk-${mi}-${ii}`),
        label: clampString(it.label, 400, ''),
        type:
          it.type === 'positive' ||
          it.type === 'negative' ||
          it.type === 'boundary' ||
          it.type === 'state' ||
          it.type === 'security' ||
          it.type === 'ui'
            ? it.type
            : 'positive',
      })),
    })),
    goodVsBad: (data.goodVsBad || []).slice(0, 40).map((ex, i) => ({
      id: clampString(ex.id, 80, `ex-${i}`),
      topic: clampString(ex.topic, 160, 'Example'),
      bad: {
        title: clampString(ex.bad?.title, 200, ''),
        steps: clampString(ex.bad?.steps, 600, ''),
        testData: clampString(ex.bad?.testData, 400, ''),
        expected: clampString(ex.bad?.expected, 500, ''),
        actual: clampString(ex.bad?.actual, 500, ''),
        flaw: clampString(ex.bad?.flaw, 600, ''),
      },
      good: {
        testId: clampString(ex.good?.testId, 64, 'TC-001'),
        title: clampString(ex.good?.title, 240, ''),
        preconditions: clampString(ex.good?.preconditions, 400, ''),
        steps: (ex.good?.steps || []).slice(0, 20).map((s) => clampString(s, 400, '')),
        testData: clampString(ex.good?.testData, 500, ''),
        expected: clampString(ex.good?.expected, 800, ''),
        actual: clampString(ex.good?.actual, 400, ''),
        priority: clampString(ex.good?.priority, 20, 'P2'),
        severity: clampString(ex.good?.severity, 30, 'Medium'),
      },
    })),
    severityGuide: (data.severityGuide || []).slice(0, 25).map((s) => ({
      level: clampString(s.level, 80, 'P2 / Medium'),
      example: clampString(s.example, 600, ''),
    })),
    designTechniques: (data.designTechniques || []).slice(0, 25).map((t) => ({
      name: clampString(t.name, 120, 'Technique'),
      when: clampString(t.when, 500, ''),
      example: clampString(t.example, 600, ''),
    })),
    playwrightChecklist: (data.playwrightChecklist || [])
      .slice(0, 40)
      .map((line) => clampString(line, 400, ''))
      .filter(Boolean),
    a11yBasics: (data.a11yBasics || []).slice(0, 30).map((a) => ({
      title: clampString(a.title, 120, 'Check'),
      detail: clampString(a.detail, 600, ''),
    })),
    playwrightSnippets: (data.playwrightSnippets || []).slice(0, 30).map((sn, i) => ({
      id: clampString(sn.id, 80, `pw-${i}`),
      title: clampString(sn.title, 160, 'Snippet'),
      summary: clampString(sn.summary, 400, ''),
      pythonCode: typeof sn.pythonCode === 'string' ? sn.pythonCode.slice(0, 6000) : '',
      tsCode: typeof sn.tsCode === 'string' ? sn.tsCode.slice(0, 6000) : '',
    })),
    preReviewItems: (data.preReviewItems || []).slice(0, 40).map((p, i) => ({
      id: clampString(p.id, 80, `pr-${i}`),
      category: clampString(p.category, 80, 'Check'),
      text: clampString(p.text, 500, ''),
    })),
    checkedModuleIds: (data.checkedModuleIds || [])
      .slice(0, 300)
      .map((id) => clampString(id, 80, ''))
      .filter(Boolean),
    checkedPreIds: (data.checkedPreIds || [])
      .slice(0, 40)
      .map((id) => clampString(id, 80, ''))
      .filter(Boolean),
    seniorSuggestions: sanitizeSeniorSuggestions(data.seniorSuggestions),
    seniorUpdates: sanitizeSeniorUpdates(data.seniorUpdates),
  };
}

export async function loadQaHubFromFirestore(
  uid: string
): Promise<QaHubContentData | null> {
  const userId = sanitizeDocId(uid, 'user');
  const docPath = `users/${userId}/qaHub/content`;
  try {
    const snap = await getDoc(doc(requireDb(), 'users', userId, 'qaHub', 'content'));
    if (!snap.exists()) return null;
    const raw = snap.data();
    return sanitizeQaHubPayload(raw as QaHubContentData);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, docPath);
  }
}

export async function saveQaHubInFirestore(
  uid: string,
  data: QaHubContentData
): Promise<void> {
  const userId = sanitizeDocId(uid, 'user');
  const docPath = `users/${userId}/qaHub/content`;
  const ref = doc(requireDb(), 'users', userId, 'qaHub', 'content');
  const payload = sanitizeQaHubPayload(data);

  try {
    await ensureParentUserProfile(userId);
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        ownerId: userId,
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        ...payload,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, docPath);
  }
}

export async function updateQaHubSeniorReviewInFirestore(
  targetUid: string,
  seniorSuggestions: SeniorSuggestion[],
  seniorUpdates: SeniorUpdate[]
): Promise<void> {
  const userId = sanitizeDocId(targetUid, 'user');
  const docPath = `users/${userId}/qaHub/content`;
  const ref = doc(requireDb(), 'users', userId, 'qaHub', 'content');
  try {
    await updateDoc(ref, {
      seniorSuggestions: sanitizeSeniorSuggestions(seniorSuggestions),
      seniorUpdates: sanitizeSeniorUpdates(seniorUpdates),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, docPath);
  }
}


