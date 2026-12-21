import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  RefreshCw,
  LogOut,
  AlertCircle,
  CheckCircle2,
  X,
  PanelLeft,
  ExternalLink,
  BellRing,
  Mail,
  LayoutDashboard,
  ListChecks,
  Table2,
  Sparkles,
  Users,
  Bot,
  ClipboardCheck,
  ClipboardList,
  BookOpen,
  Menu,
} from 'lucide-react';
import type { User as FirebaseUser } from 'firebase/auth';
import {
  clearAccessToken,
  getAccessToken,
  googleSignIn,
  logout,
  subscribeFirebaseAuthState,
} from './lib/firebaseAuth';
import {
  ADMIN_EMAIL,
  deleteMediaUploadInFirestore,
  deleteRedmineIssueInFirestore,
  loadAllUsersFromFirestore,
  loadMediaUploadsFromFirestore,
  loadRedmineIssuesFromFirestore,
  loadSavedTestWorkFromFirestore,
  loadWorkspacePrefsFromFirestore,
  saveMediaUploadInFirestore,
  saveSavedTestWorkInFirestore,
  saveWorkspacePrefsInFirestore,
  syncUserProfileInFirestore,
  updateAlertSettingsInFirestore,
  upsertRedmineIssueInFirestore,
} from './lib/firestoreStore';
import {
  exchangeGoogleSession,
  getAuthHeaders,
  loginWithPassword,
  logoutAppSession,
  registerAccount,
  restoreAppSession,
} from './lib/appAuth';
import {
  EMPTY_WORKSPACE_STATE,
  fetchUserWorkspaceState,
  saveUserWorkspaceState,
} from './lib/workspaceApi';
import {
  createSpreadsheetWithTestCases,
  fetchSheetValues,
  fetchSpreadsheetMeta,
  listRecentSpreadsheets,
  parseSpreadsheetId,
  sanitizeTabTitle,
  WorkspaceAuthError,
  writeActualResultCell,
  writeSuggestionsToSheet,
  writeTestDataCell,
  writeUserStoryTestCasesToSheet,
} from './lib/googleWorkspace';
import {
  autoDetectColumnMapping,
  columnIndexToLetter,
  getCellByRole,
  inferNextTestIdPattern,
} from './lib/columnMapping';
import {
  requestAnalyzeMedia,
  requestExplainDevTestCase,
  requestFillTestData,
  requestGeneratePlaywright,
  requestMissingScenarios,
  requestPolishActualResult,
  requestRowReview,
  requestSavePlaywrightSpec,
  requestStoryPostSuggestion,
  requestTestCasesFromDocuments,
  requestUserStoryTestCases,
} from './lib/qaApi';
import { isLocalExcelSpreadsheetId, parseLocalExcelFile } from './lib/excelImport';
import type {
  ActualResultDraft,
  AiLabSubTab,
  AppUser,
  ColumnMapping,
  ColumnRole,
  CoverageAnalysisSummary,
  DevTestCaseExplanation,
  DriveSpreadsheet,
  FillTestDataDraft,
  MediaQAAnalysisResult,
  MentorTab,
  QAAgentMessage,
  QAAgentScope,
  QAAgentWorkspaceContext,
  QAReviewResult,
  RedmineAlertEmailResult,
  RedmineIssue,
  RedminePriority,
  RedmineStatus,
  SavedMediaUploadEntry,
  SpreadsheetMeta,
  StagedStoryTestCase,
  StagedSuggestion,
  ToastNotice,
  WorkspaceView,
  WriteConfirmationPayload,
} from './types/qa';
import {
  DEFAULT_ALERT_EMAIL,
  createRedmineIssue,
  deleteRedmineIssue,
  fetchRedmineStore,
  sendPendingRedmineAlertEmail,
  updateRedmineAlertSettings,
  updateRedmineIssue,
} from './lib/redmineApi';
import { AuthGate } from './components/AuthGate';
import { Sidebar } from './components/Sidebar';
import { TestCaseGrid } from './components/TestCaseGrid';
import { MentorPanel } from './components/MentorPanel';
import { WriteConfirmModal } from './components/WriteConfirmModal';
import { ActualResultModal } from './components/ActualResultModal';
import { DashboardView } from './components/DashboardView';
import { RedmineTrackerView } from './components/RedmineTrackerView';
import { PendingAlertModal } from './components/PendingAlertModal';
import { UsersTableView, type RegisteredUserDisplayRow } from './components/UsersTableView';
import { AILabWorkspace } from './components/ailab/AILabWorkspace';
import { QAStandardsHub } from './components/QAStandardsHub';
import { ManualDocsView } from './components/ManualDocsView';
import { TestSuitesView } from './components/TestSuitesView';
import { AppSidebar } from './components/layout/AppSidebar';
import type { TestSuiteDashboardSummary } from './types/qa';
import {
  computeTestSuiteDashboardSummary,
  loadDefectsFromFirestore,
  loadTestRunsFromFirestore,
  loadTestSuitesFromFirestore,
} from './lib/testSuitesStore';

const EMPTY_MAPPING: ColumnMapping = {
  testId: 0,
  description: 1,
  procedure: 2,
  testData: 3,
  expectedResult: 4,
  actualResult: 5,
  status: 6,
  newActual: 7,
  newStatus: 8,
  remark: 9,
};

function extractRedmineIssueKeyLocal(url: string, fallbackIndex: number): string {
  const match = url.match(/\/issues\/(\d+)/i) || url.match(/[#/?=](\d{3,8})(?:[^\d]|$)/);
  if (match?.[1]) {
    return `#${match[1]}`;
  }
  return `#RM-${String(fallbackIndex).padStart(3, '0')}`;
}

function normalizeHttpUrlLocal(raw: string): string {
  const trimmed = String(raw || '').trim();
  if (!trimmed) {
    throw new Error('Please enter a valid Redmine URL starting with https:// or http://.');
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error('Please enter a valid Redmine URL starting with https:// or http://.');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Redmine URL must start with http:// or https://.');
  }
  return parsed.toString();
}

function buildLocalPendingAlertResult(
  recipient: string,
  pending: RedmineIssue[]
): RedmineAlertEmailResult {
  const safeRecipient = (recipient || DEFAULT_ALERT_EMAIL).trim().toLowerCase();
  const issueNumbers = pending.map((i) => i.issueKey || '#RM');
  const subject = `[QA AI Mentor] Pending Redmine Alert (${pending.length}): ${issueNumbers.join(', ')}`;
  const lines = [
    `Pending Redmine Testing Issues (${pending.length})`,
    `Issue Numbers: ${issueNumbers.join(', ')}`,
    '',
    ...pending.map(
      (i, idx) =>
        `${idx + 1}. ${i.issueKey} — ${i.title} (${i.percentage}% · ${i.priority}${
          i.dueDate ? ` · Due ${i.dueDate}` : ''
        })\n   URL: ${i.url}`
    ),
  ];
  const textBody = lines.join('\n');
  const mailtoUrl = `mailto:${encodeURIComponent(safeRecipient)}?subject=${encodeURIComponent(
    subject
  )}&body=${encodeURIComponent(textBody)}`;
  const gmailComposeUrl = `https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(
    safeRecipient
  )}&su=${encodeURIComponent(subject)}&body=${encodeURIComponent(textBody)}`;
  return {
    sentViaServer: false,
    smtpConfigured: false,
    recipient: safeRecipient,
    pendingCount: pending.length,
    issueNumbers,
    subject,
    textBody,
    mailtoUrl,
    gmailComposeUrl,
    sentAt: new Date().toISOString(),
    message: `Pending alert ready for ${safeRecipient} (${pending.length} issue${
      pending.length === 1 ? '' : 's'
    }).`,
  };
}

export default function App() {
  // Auth state
  const [appUser, setAppUser] = useState<AppUser | null>(null);
  const [sessionCheckDone, setSessionCheckDone] = useState(false);
  const [hasGoogleSheetsAccess, setHasGoogleSheetsAccess] = useState(false);
  const [isSubmittingAuth, setIsSubmittingAuth] = useState(false);
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [reauthPrompt, setReauthPrompt] = useState<string | null>(null);
  const needsAuth = !appUser;

  // Workspace layout state (start sidebar & mentor collapsed on mobile/tablet so main content has full width)
  const [workspaceView, setWorkspaceView] = useState<WorkspaceView>('dashboard');
  const [aiLabTab, setAiLabTab] = useState<AiLabSubTab>('chat');
  const [sidebarOpen, setSidebarOpen] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : true
  );
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [mentorTab, setMentorTab] = useState<MentorTab>('review');
  const [isMentorExpanded, setIsMentorExpanded] = useState(false);
  const [isMentorMinimized, setIsMentorMinimized] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth < 1024 : false
  );

  // Redmine Assigned Testing & Pending Alert state (loaded strictly per authenticated user)
  const [redmineIssues, setRedmineIssues] = useState<RedmineIssue[]>([]);
  const [isLoadingRedmine, setIsLoadingRedmine] = useState(false);
  const [alertEmail, setAlertEmail] = useState(DEFAULT_ALERT_EMAIL);
  const [autoEmailEnabled, setAutoEmailEnabled] = useState(true);
  const [lastAlertSentAt, setLastAlertSentAt] = useState<string | null>(null);
  const [smtpConfigured, setSmtpConfigured] = useState(false);
  const [testSuiteSummary, setTestSuiteSummary] = useState<TestSuiteDashboardSummary | null>(null);
  const [showPendingAlertModal, setShowPendingAlertModal] = useState(false);
  const [pendingBannerDismissed, setPendingBannerDismissed] = useState(false);
  const hasTriggeredStartupAlertRef = useRef(false);
  const workspaceHydratedRef = useRef(false);
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [firebaseAuthReady, setFirebaseAuthReady] = useState(false);
  const firestoreHydratedRef = useRef(false);
  const lastSavedFsPrefsRef = useRef<string>('');
  const lastSavedFsTestWorkRef = useRef<string>('');
  const isRestoringSession = !sessionCheckDone || !firebaseAuthReady;
  const firebaseCloudUid =
    firebaseUser?.uid && firebaseUser.emailVerified ? firebaseUser.uid : null;
  const isAdminUser =
    (appUser?.email || firebaseUser?.email || '').toLowerCase() === ADMIN_EMAIL;
  const [registeredUsers, setRegisteredUsers] = useState<RegisteredUserDisplayRow[]>([]);
  const [isLoadingUsers, setIsLoadingUsers] = useState(false);
  const [usersLoadError, setUsersLoadError] = useState<string | null>(null);

  // Recent spreadsheets & active sheet state
  const [recentSheets, setRecentSheets] = useState<DriveSpreadsheet[]>([]);
  const [recentSearch, setRecentSearch] = useState('');
  const [isLoadingRecent, setIsLoadingRecent] = useState(false);
  const [urlError, setUrlError] = useState<string | null>(null);

  const [activeSpreadsheet, setActiveSpreadsheet] = useState<SpreadsheetMeta | null>(null);
  const [localExcelTabs, setLocalExcelTabs] = useState<Record<string, string[][]> | null>(null);
  const [activeTabTitle, setActiveTabTitle] = useState<string | null>(null);
  const [sheetRows, setSheetRows] = useState<string[][]>([]);
  const [isLoadingSheet, setIsLoadingSheet] = useState(false);
  const [columnMapping, setColumnMapping] = useState<ColumnMapping>(EMPTY_MAPPING);

  // Grid interaction state
  const [selectedRows, setSelectedRows] = useState<Set<number>>(new Set());
  const [activeRowIndex, setActiveRowIndex] = useState<number | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [syncedGreenCells, setSyncedGreenCells] = useState<Set<string>>(new Set());

  // Feature 1: Senior QA Review
  const [reviewResult, setReviewResult] = useState<QAReviewResult | null>(null);
  const [isReviewLoading, setIsReviewLoading] = useState(false);
  const [reviewError, setReviewError] = useState<string | null>(null);

  // Feature 2: Missing Scenarios Staging
  const [stagedSuggestions, setStagedSuggestions] = useState<StagedSuggestion[]>([]);
  const [suggestCoverageSummary, setSuggestCoverageSummary] =
    useState<CoverageAnalysisSummary | null>(null);
  const [isSuggestLoading, setIsSuggestLoading] = useState(false);
  const [suggestError, setSuggestError] = useState<string | null>(null);

  // Feature 3: Fill Test Data
  const [fillDraft, setFillDraft] = useState<FillTestDataDraft | null>(null);
  const [isFillLoading, setIsFillLoading] = useState(false);
  const [fillError, setFillError] = useState<string | null>(null);

  // Feature 4: Create Test Cases from User Story
  const [storyCases, setStoryCases] = useState<StagedStoryTestCase[]>([]);
  const [storyAnalysis, setStoryAnalysis] = useState<import('./types/qa').StoryRequirementAnalysis | null>(null);
  const [storyTraceability, setStoryTraceability] = useState<import('./types/qa').TraceabilityReport | null>(null);
  const [storyUniqueness, setStoryUniqueness] = useState<import('./types/qa').UniquenessReport | null>(null);
  const [isStoryLoading, setIsStoryLoading] = useState(false);
  const [storyError, setStoryError] = useState<string | null>(null);
  const [isStorySuggesting, setIsStorySuggesting] = useState(false);
  const [storySuggestionNote, setStorySuggestionNote] = useState<string | null>(null);

  // Feature 5: Actual Result Editor Modal
  const [actualResultDraft, setActualResultDraft] = useState<ActualResultDraft | null>(null);

  // Feature 6: Developer Test Case & Description Explainer
  const [devExplanation, setDevExplanation] = useState<DevTestCaseExplanation | null>(null);
  const [isDevLoading, setIsDevLoading] = useState(false);
  const [devError, setDevError] = useState<string | null>(null);

  // Feature 7 & 8: Media QA (Screenshots/Videos) & Playwright JS Automation
  const [mediaResult, setMediaResult] = useState<MediaQAAnalysisResult | null>(null);
  const [uploadedMediaHistory, setUploadedMediaHistory] = useState<SavedMediaUploadEntry[]>([]);
  const [activeMediaUploadId, setActiveMediaUploadId] = useState<string | null>(null);
  const [isMediaLoading, setIsMediaLoading] = useState(false);
  const [mediaError, setMediaError] = useState<string | null>(null);
  const [isRegeneratingSpec, setIsRegeneratingSpec] = useState(false);
  const [savedSpecPath, setSavedSpecPath] = useState<string | null>(null);

  // Feature 9: Interactive Playwright & QA AI Agent
  const [agentMessages, setAgentMessages] = useState<QAAgentMessage[]>([]);
  const [agentPrefill, setAgentPrefill] = useState<{
    text: string;
    scope?: QAAgentScope;
    autoSend?: boolean;
    nonce: number;
  } | null>(null);
  const [agentDocContext, setAgentDocContext] = useState<{
    title: string | null;
    url: string | null;
  }>({ title: null, url: null });

  // Write confirmation modal & toasts
  const [writeConfirm, setWriteConfirm] = useState<WriteConfirmationPayload | null>(null);
  const [toasts, setToasts] = useState<ToastNotice[]>([]);

  const pushToast = useCallback(
    (
      tone: ToastNotice['tone'],
      title: string,
      detail?: string,
      action?: { url: string; label: string }
    ) => {
      const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      setToasts((prev) => [
        ...prev,
        {
          id,
          tone,
          title,
          detail,
          actionUrl: action?.url,
          actionLabel: action?.label,
        },
      ]);
      setTimeout(
        () => {
          setToasts((prev) => prev.filter((t) => t.id !== id));
        },
        action ? 7000 : 4500
      );
    },
    []
  );

  const handleWorkspaceError = useCallback(
    (err: unknown, fallbackMessage: string) => {
      if (err instanceof WorkspaceAuthError) {
        clearAccessToken();
        setHasGoogleSheetsAccess(false);
        setReauthPrompt(err.message);
        return;
      }
      const message = err instanceof Error ? err.message : fallbackMessage;
      pushToast('error', fallbackMessage, message);
    },
    [pushToast]
  );

  // Load recent spreadsheets from Drive (only when Google Sheets access is connected)
  const loadRecent = useCallback(async (query = '') => {
    const token = getAccessToken();
    if (!token) {
      return;
    }
    setIsLoadingRecent(true);
    try {
      const files = await listRecentSpreadsheets(token, query);
      setRecentSheets(files);
    } catch (err) {
      // Only clear token on a genuine 401 expiry; never wipe a valid Sheets token
      // or nag with a re-auth banner if Drive metadata listing returns 403.
      if (err instanceof WorkspaceAuthError && err.status === 401) {
        clearAccessToken();
        setHasGoogleSheetsAccess(false);
      } else {
        console.warn('Could not load recent Google Sheets:', err);
      }
    } finally {
      setIsLoadingRecent(false);
    }
  }, []);

  // Subscribe to Firebase Auth readiness so Firestore reads/writes are strictly auth-gated
  useEffect(() => {
    const fallbackTimer = setTimeout(() => {
      setFirebaseAuthReady(true);
    }, 2500);
    const unsubscribe = subscribeFirebaseAuthState((user) => {
      clearTimeout(fallbackTimer);
      setFirebaseUser(user);
      setFirebaseAuthReady(true);
    });
    return () => {
      clearTimeout(fallbackTimer);
      unsubscribe();
    };
  }, []);

  // Auto-restore Google user session directly from Firebase Auth if server container restarted
  useEffect(() => {
    if (!sessionCheckDone || !firebaseAuthReady || appUser) return;
    if (firebaseUser?.uid && firebaseUser.emailVerified) {
      const email = (firebaseUser.email || '').toLowerCase();
      setAppUser({
        id: firebaseUser.uid,
        name: firebaseUser.displayName || (email ? email.split('@')[0] : 'QA User'),
        email,
        mobile: '',
        provider: 'google',
      });
      setHasGoogleSheetsAccess(Boolean(getAccessToken()));
    }
  }, [sessionCheckDone, firebaseAuthReady, appUser, firebaseUser]);

  // Hydrate & sync user profile, Redmine issues, media uploads, and workspace preferences with Firestore
  useEffect(() => {
    if (!firebaseAuthReady || !firebaseUser?.uid || !firebaseUser.emailVerified) {
      firestoreHydratedRef.current = false;
      return;
    }
    let cancelled = false;
    const uid = firebaseUser.uid;
    setIsLoadingRedmine(true);

    void (async () => {
      try {
        const profile = await syncUserProfileInFirestore(firebaseUser, {
          autoEmailEnabled,
        });
        if (cancelled) return;
        if (profile) {
          setAlertEmail(profile.alertEmail);
          setAutoEmailEnabled(profile.autoEmailEnabled);
          if (profile.lastAlertSentAt) {
            setLastAlertSentAt(profile.lastAlertSentAt);
          }
        }

        const [fsIssues, fsUploads, fsPrefs, fsTestWork] = await Promise.all([
          loadRedmineIssuesFromFirestore(uid),
          loadMediaUploadsFromFirestore(uid),
          loadWorkspacePrefsFromFirestore(uid),
          loadSavedTestWorkFromFirestore(uid),
        ]);
        if (cancelled) return;

        setRedmineIssues((prev) => {
          const merged = new Map<string, RedmineIssue>();
          for (const item of prev) merged.set(item.id, item);
          for (const item of fsIssues) merged.set(item.id, item);
          return Array.from(merged.values()).sort(
            (a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt)
          );
        });

        const pendingFromFs = fsIssues.filter((item) => item.status === 'pending');
        if (pendingFromFs.length > 0 && !hasTriggeredStartupAlertRef.current) {
          hasTriggeredStartupAlertRef.current = true;
          setPendingBannerDismissed(false);
          setShowPendingAlertModal(true);
        }

        if (fsUploads.length > 0) {
          setUploadedMediaHistory((prev) => {
            const merged = new Map<string, SavedMediaUploadEntry>();
            for (const item of prev) merged.set(item.id, item);
            for (const item of fsUploads) merged.set(item.id, item);
            const ordered = Array.from(merged.values())
              .sort((a, b) => Date.parse(b.uploadedAt) - Date.parse(a.uploadedAt))
              .slice(0, 20);
            if (!mediaResult && ordered[0]) {
              setMediaResult(ordered[0].result);
              setActiveMediaUploadId(ordered[0].id);
              setSavedSpecPath(ordered[0].savedSpecPath);
            }
            return ordered;
          });
        }

        if (fsPrefs) {
          setMentorTab(fsPrefs.mentorTab);
          lastSavedFsPrefsRef.current = JSON.stringify({
            ...fsPrefs,
            workspaceView: 'dashboard',
          });
        }

        if (fsTestWork) {
          if (fsTestWork.storyCases.length > 0) {
            setStoryCases(fsTestWork.storyCases);
          }
          if (fsTestWork.storySuggestionNote) {
            setStorySuggestionNote(fsTestWork.storySuggestionNote);
          }
          if (fsTestWork.stagedSuggestions.length > 0) {
            setStagedSuggestions(fsTestWork.stagedSuggestions);
          }
          if (fsTestWork.suggestCoverageSummary) {
            setSuggestCoverageSummary(fsTestWork.suggestCoverageSummary);
          }
          if (fsTestWork.devExplanation) {
            setDevExplanation(fsTestWork.devExplanation);
          }
          if (fsTestWork.reviewResult) {
            setReviewResult(fsTestWork.reviewResult);
          }
          lastSavedFsTestWorkRef.current = JSON.stringify(fsTestWork);
        }
      } catch (err) {
        console.error('Firestore hydration error:', err);
      } finally {
        if (!cancelled) {
          firestoreHydratedRef.current = true;
          setIsLoadingRedmine(false);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [firebaseAuthReady, firebaseUser]);

  // Debounced Firestore sync for generated test cases (User Story, Suggestions, Dev Handoff, QA Reviews)
  useEffect(() => {
    if (!firebaseUser?.uid || !firebaseUser.emailVerified || !firestoreHydratedRef.current) {
      return;
    }
    const nextWork = {
      storyCases,
      storySuggestionNote,
      stagedSuggestions,
      suggestCoverageSummary,
      devExplanation,
      reviewResult,
    };
    const hasAnyContent =
      nextWork.storyCases.length > 0 ||
      Boolean(nextWork.storySuggestionNote) ||
      nextWork.stagedSuggestions.length > 0 ||
      Boolean(nextWork.suggestCoverageSummary) ||
      Boolean(nextWork.devExplanation) ||
      Boolean(nextWork.reviewResult);
    if (!hasAnyContent && !lastSavedFsTestWorkRef.current) return;

    const serialized = JSON.stringify(nextWork);
    if (serialized === lastSavedFsTestWorkRef.current) return;

    const uid = firebaseUser.uid;
    const handle = setTimeout(() => {
      lastSavedFsTestWorkRef.current = serialized;
      void saveSavedTestWorkInFirestore(uid, nextWork).catch(() => {
        // Error already logged via handleFirestoreError
      });
    }, 1200);
    return () => clearTimeout(handle);
  }, [
    firebaseUser,
    storyCases,
    storySuggestionNote,
    stagedSuggestions,
    suggestCoverageSummary,
    devExplanation,
    reviewResult,
  ]);

  // Load registered users directory for admin (merges permanent Firestore users + local password users)
  const loadRegisteredUsers = useCallback(async () => {
    if (!isAdminUser) return;
    setIsLoadingUsers(true);
    setUsersLoadError(null);
    try {
      const merged = new Map<string, RegisteredUserDisplayRow>();

      if (firebaseCloudUid) {
        try {
          const fsUsers = await loadAllUsersFromFirestore();
          for (const u of fsUsers) {
            merged.set(u.email.toLowerCase() || u.uid, {
              uid: u.uid,
              displayName: u.displayName,
              email: u.email,
              mobile: '',
              provider: 'google',
              alertEmail: u.alertEmail,
              autoEmailEnabled: u.autoEmailEnabled,
              lastAlertSentAt: u.lastAlertSentAt,
              createdAt: u.createdAt,
              updatedAt: u.updatedAt,
            });
          }
        } catch (err: any) {
          setUsersLoadError(
            'Could not load cloud users from Firebase. Make sure you are signed in with Google as tcjishnuprasad@gmail.com.'
          );
          console.error('Admin users Firestore load error:', err);
        }
      }

      try {
        const res = await fetch('/api/admin/users', {
          credentials: 'include',
          headers: getAuthHeaders(),
        });
        if (res.ok) {
          const data = (await res.json().catch(() => ({}))) as { users?: AppUser[] };
          for (const localUser of data.users || []) {
            const key = localUser.email.toLowerCase();
            const existing = merged.get(key);
            if (existing) {
              if (!existing.mobile && localUser.mobile) {
                existing.mobile = localUser.mobile;
              }
            } else {
              const created = localUser.createdAt || new Date().toISOString();
              merged.set(key, {
                uid: localUser.id,
                displayName: localUser.name,
                email: key,
                mobile: localUser.mobile || '',
                provider: 'password',
                alertEmail: key,
                autoEmailEnabled: true,
                lastAlertSentAt: null,
                createdAt: created,
                updatedAt: created,
              });
            }
          }
        }
      } catch {
        // Local server accounts optional
      }

      const ordered = Array.from(merged.values()).sort(
        (a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt)
      );
      setRegisteredUsers(ordered);
    } finally {
      setIsLoadingUsers(false);
    }
  }, [isAdminUser, firebaseCloudUid]);

  useEffect(() => {
    if (workspaceView === 'users' && isAdminUser) {
      void loadRegisteredUsers();
    }
  }, [workspaceView, isAdminUser, loadRegisteredUsers]);

  // Hydrate compact Test Suites & Runs summary for the Dashboard card
  useEffect(() => {
    if (!firebaseCloudUid) {
      setTestSuiteSummary(null);
      return;
    }
    let active = true;
    Promise.all([
      loadTestSuitesFromFirestore(firebaseCloudUid),
      loadTestRunsFromFirestore(firebaseCloudUid),
      loadDefectsFromFirestore(firebaseCloudUid),
    ])
      .then(([s, r, d]) => {
        if (active) setTestSuiteSummary(computeTestSuiteDashboardSummary(s, r, d));
      })
      .catch(() => {
        // Non-fatal if rules aren't deployed yet or offline
      });
    return () => {
      active = false;
    };
  }, [firebaseCloudUid]);

  // Debounced Firestore sync for compact workspace preferences (skipping no-op writes)
  useEffect(() => {
    if (!firebaseUser?.uid || !firebaseUser.emailVerified || !firestoreHydratedRef.current) {
      return;
    }
    const persistedView: 'dashboard' | 'redmine' | 'sheets' | 'ailab' =
      workspaceView === 'users' ||
      workspaceView === 'standards' ||
      workspaceView === 'docs' ||
      workspaceView === 'testsuites'
        ? 'dashboard'
        : workspaceView;
    const nextPrefs = {
      workspaceView: persistedView,
      mentorTab,
      lastSpreadsheetId: activeSpreadsheet?.spreadsheetId || null,
      lastSpreadsheetTitle: activeSpreadsheet?.title || null,
      lastTabTitle: activeTabTitle || null,
    };
    const serialized = JSON.stringify(nextPrefs);
    if (serialized === lastSavedFsPrefsRef.current) return;

    const uid = firebaseUser.uid;
    const handle = setTimeout(() => {
      lastSavedFsPrefsRef.current = serialized;
      void saveWorkspacePrefsInFirestore(uid, nextPrefs).catch(() => {
        // Error already logged via handleFirestoreError
      });
    }, 1200);
    return () => clearTimeout(handle);
  }, [
    firebaseUser,
    workspaceView,
    mentorTab,
    activeSpreadsheet,
    activeTabTitle,
  ]);

  // Restore persistent HttpOnly cookie session on page reload so refreshing never logs the user out
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const restored = await restoreAppSession();
      if (!cancelled) {
        if (restored) {
          setAppUser(restored);
          setHasGoogleSheetsAccess(Boolean(getAccessToken()));
        }
        setSessionCheckDone(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // Load saved per-user workspace details (uploaded media, generated test cases, reviews, active view)
  useEffect(() => {
    if (!appUser) {
      workspaceHydratedRef.current = false;
      return;
    }
    let cancelled = false;
    workspaceHydratedRef.current = false;

    void (async () => {
      try {
        const saved = await fetchUserWorkspaceState();
        if (cancelled) return;
        if (!firebaseCloudUid) {
          setMentorTab((saved.mentorTab as MentorTab) || 'review');
          setReviewResult(saved.reviewResult);
          setStagedSuggestions(saved.stagedSuggestions || []);
          setSuggestCoverageSummary(saved.suggestCoverageSummary);
          setStoryCases(saved.storyCases || []);
          setStorySuggestionNote(saved.storySuggestionNote);
          setDevExplanation(saved.devExplanation);
        } else {
          if (saved.reviewResult) setReviewResult((prev) => prev || saved.reviewResult);
          if (Array.isArray(saved.stagedSuggestions) && saved.stagedSuggestions.length > 0) {
            setStagedSuggestions((prev) => (prev.length > 0 ? prev : saved.stagedSuggestions));
          }
          if (saved.suggestCoverageSummary) {
            setSuggestCoverageSummary((prev) => prev || saved.suggestCoverageSummary);
          }
          if (Array.isArray(saved.storyCases) && saved.storyCases.length > 0) {
            setStoryCases((prev) => (prev.length > 0 ? prev : saved.storyCases));
          }
          if (saved.storySuggestionNote) {
            setStorySuggestionNote((prev) => prev || saved.storySuggestionNote);
          }
          if (saved.devExplanation) {
            setDevExplanation((prev) => prev || saved.devExplanation);
          }
        }
        const serverUploads = Array.isArray(saved.uploadedMediaHistory)
          ? saved.uploadedMediaHistory
          : [];
        if (serverUploads.length > 0) {
          setUploadedMediaHistory((prev) => {
            const merged = new Map<string, SavedMediaUploadEntry>();
            for (const item of serverUploads) merged.set(item.id, item);
            for (const item of prev) merged.set(item.id, item);
            return Array.from(merged.values())
              .sort((a, b) => Date.parse(b.uploadedAt) - Date.parse(a.uploadedAt))
              .slice(0, 20);
          });
          setMediaResult(
            (prev) => prev || saved.mediaResult || serverUploads[0]?.result || null
          );
          setActiveMediaUploadId((prev) => prev || serverUploads[0]?.id || null);
          setSavedSpecPath(
            (prev) => prev ?? saved.savedSpecPath ?? serverUploads[0]?.savedSpecPath ?? null
          );
        } else if (saved.mediaResult) {
          setMediaResult((prev) => prev || saved.mediaResult);
        }
      } catch {
        // Keep clean defaults (or Firestore-hydrated data) if server store is empty/restarted
      } finally {
        if (!cancelled) {
          workspaceHydratedRef.current = true;
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [appUser, firebaseCloudUid]);

  // Auto-persist workspace changes to the authenticated user's server store
  useEffect(() => {
    if (!appUser || !workspaceHydratedRef.current) return;
    const handle = setTimeout(() => {
      void saveUserWorkspaceState({
        workspaceView,
        mentorTab,
        reviewResult,
        stagedSuggestions,
        suggestCoverageSummary,
        storyCases,
        storySuggestionNote,
        devExplanation,
        mediaResult,
        savedSpecPath,
        uploadedMediaHistory,
        lastSpreadsheetId: activeSpreadsheet?.spreadsheetId || null,
        lastSpreadsheetTitle: activeSpreadsheet?.title || null,
        lastTabTitle: activeTabTitle || null,
      }).catch(() => {
        // Ignore transient background save errors
      });
    }, 350);
    return () => clearTimeout(handle);
  }, [
    appUser,
    workspaceView,
    mentorTab,
    reviewResult,
    stagedSuggestions,
    suggestCoverageSummary,
    storyCases,
    storySuggestionNote,
    devExplanation,
    mediaResult,
    savedSpecPath,
    uploadedMediaHistory,
    activeSpreadsheet,
    activeTabTitle,
  ]);

  // Keep active uploaded media entry synchronized whenever the user edits test cases or Playwright spec
  useEffect(() => {
    if (!activeMediaUploadId || !mediaResult) return;
    setUploadedMediaHistory((prev) => {
      const idx = prev.findIndex((entry) => entry.id === activeMediaUploadId);
      if (idx === -1) return prev;
      const target = prev[idx];
      if (target.result === mediaResult && target.savedSpecPath === savedSpecPath) {
        return prev;
      }
      const next = [...prev];
      const updatedEntry: SavedMediaUploadEntry = {
        ...target,
        result: mediaResult,
        savedSpecPath,
      };
      next[idx] = updatedEntry;
      return next;
    });
  }, [activeMediaUploadId, mediaResult, savedSpecPath]);

  // Debounced Firestore sync when the active uploaded media batch is edited
  useEffect(() => {
    if (
      !firebaseUser?.uid ||
      !firebaseUser.emailVerified ||
      !firestoreHydratedRef.current ||
      !activeMediaUploadId
    ) {
      return;
    }
    const activeEntry = uploadedMediaHistory.find((entry) => entry.id === activeMediaUploadId);
    if (!activeEntry) return;
    const uid = firebaseUser.uid;
    const handle = setTimeout(() => {
      void saveMediaUploadInFirestore(uid, activeEntry).catch(() => {
        // Error logged via handleFirestoreError
      });
    }, 1200);
    return () => clearTimeout(handle);
  }, [firebaseUser, activeMediaUploadId, uploadedMediaHistory]);

  // Debounced recent sheet search when Google Sheets is connected
  useEffect(() => {
    if (needsAuth || !hasGoogleSheetsAccess || !getAccessToken()) return;
    const handle = setTimeout(() => {
      void loadRecent(recentSearch);
    }, 220);
    return () => clearTimeout(handle);
  }, [needsAuth, hasGoogleSheetsAccess, recentSearch, loadRecent]);

  // Pending Redmine issues derived list
  const pendingRedmineIssues = useMemo(
    () => (redmineIssues || []).filter((item) => item?.status === 'pending'),
    [redmineIssues]
  );

  // Load Redmine assigned issues from server & trigger App-Open Pending Alert when signed in
  const loadRedmineStore = useCallback(async () => {
    if (!firebaseCloudUid) {
      setIsLoadingRedmine(true);
    }
    try {
      const store = await fetchRedmineStore();
      const safeIssues = Array.isArray(store?.issues)
        ? store.issues.filter((item): item is RedmineIssue => Boolean(item && typeof item === 'object'))
        : [];
      if (safeIssues.length > 0 || !firebaseCloudUid) {
        setRedmineIssues((prev) => {
          if (!firebaseCloudUid) return safeIssues;
          const merged = new Map<string, RedmineIssue>();
          for (const item of safeIssues) merged.set(item.id, item);
          for (const item of prev) merged.set(item.id, item);
          return Array.from(merged.values()).sort(
            (a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt)
          );
        });
      }
      if (!firebaseCloudUid) {
        setAlertEmail(store.alertEmail || DEFAULT_ALERT_EMAIL);
        setAutoEmailEnabled(
          typeof store.autoEmailEnabled === 'boolean' ? store.autoEmailEnabled : true
        );
        setLastAlertSentAt(store.lastAlertSentAt);
      }
      setSmtpConfigured(Boolean(store.smtpConfigured));
      return { ...store, issues: safeIssues };
    } catch {
      return null;
    } finally {
      if (!firebaseCloudUid) {
        setIsLoadingRedmine(false);
      }
    }
  }, [firebaseCloudUid]);

  useEffect(() => {
    if (needsAuth) return;
    let cancelled = false;

    void (async () => {
      const store = await loadRedmineStore();
      if (cancelled) return;
      const currentIssues =
        Array.isArray(store?.issues) && store.issues.length > 0 ? store.issues : redmineIssues;
      const pending = (currentIssues || []).filter((item) => item?.status === 'pending');

      if (pending.length > 0 && !hasTriggeredStartupAlertRef.current) {
        hasTriggeredStartupAlertRef.current = true;
        setPendingBannerDismissed(false);
        setShowPendingAlertModal(true);

        // Automatically dispatch email with pending count & issue numbers when auto-mail & SMTP are enabled
        if (store?.smtpConfigured && store.autoEmailEnabled !== false) {
          try {
            const emailRes = await sendPendingRedmineAlertEmail({
              recipient: store.alertEmail || alertEmail || DEFAULT_ALERT_EMAIL,
              issues: pending,
              auto: true,
            });
            if (!cancelled && emailRes.sentViaServer && emailRes.sentAt) {
              setLastAlertSentAt(emailRes.sentAt);
              if (firebaseCloudUid) {
                void updateAlertSettingsInFirestore(firebaseCloudUid, {
                  lastAlertSentAt: emailRes.sentAt,
                }).catch(() => {});
              }
              pushToast(
                'success',
                `Auto-alert email sent to ${emailRes.recipient}`,
                `Pending (${emailRes.pendingCount}): ${emailRes.issueNumbers.join(', ')}`
              );
            }
          } catch {
            // Modal still offers 1-click Gmail/mailto send
          }
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [needsAuth, loadRedmineStore, pushToast, firebaseCloudUid]);

  const handleAddRedmineIssue = useCallback(
    async (payload: {
      url: string;
      title: string;
      status: RedmineStatus;
      percentage: number;
      priority: RedminePriority;
      dueDate: string;
      notes: string;
    }) => {
      if (firebaseCloudUid) {
        const validatedUrl = normalizeHttpUrlLocal(payload.url);
        const now = new Date().toISOString();
        const rawPct = Math.max(0, Math.min(100, Math.round(Number(payload.percentage) || 0)));
        const status: RedmineStatus =
          payload.status === 'complete' || rawPct >= 100 ? 'complete' : 'pending';
        const percentage = status === 'complete' ? 100 : rawPct;
        const issueId = `rm-${
          typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
            ? crypto.randomUUID()
            : `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
        }`;
        const issueKey = extractRedmineIssueKeyLocal(validatedUrl, redmineIssues.length + 1);
        const created: RedmineIssue = {
          id: issueId,
          issueKey,
          title: payload.title.trim().slice(0, 200) || `Redmine Testing ${issueKey}`,
          url: validatedUrl,
          status,
          percentage,
          priority: payload.priority || 'Medium',
          dueDate: (payload.dueDate || '').trim().slice(0, 20),
          notes: (payload.notes || '').trim().slice(0, 1000),
          createdAt: now,
          updatedAt: now,
          completedAt: status === 'complete' ? now : null,
        };

        await upsertRedmineIssueInFirestore(firebaseCloudUid, created);
        setRedmineIssues((prev) => [created, ...prev.filter((item) => item.id !== created.id)]);
        if (created.status === 'pending') {
          setPendingBannerDismissed(false);
        }

        // Best-effort mirror to Express for optional SMTP auto-alert email
        const serverMirror = await createRedmineIssue({
          ...payload,
          issueKey: created.issueKey,
        }).catch(() => null);

        if (serverMirror?.autoEmailAlert?.sentViaServer && serverMirror.autoEmailAlert.sentAt) {
          setLastAlertSentAt(serverMirror.autoEmailAlert.sentAt);
          void updateAlertSettingsInFirestore(firebaseCloudUid, {
            lastAlertSentAt: serverMirror.autoEmailAlert.sentAt,
          }).catch(() => {});
          pushToast(
            'success',
            `Added ${created.issueKey} & emailed ${serverMirror.autoEmailAlert.recipient}`,
            `Pending (${serverMirror.autoEmailAlert.pendingCount}): ${serverMirror.autoEmailAlert.issueNumbers.join(', ')}`
          );
        } else {
          pushToast(
            'success',
            `Saved ${created.issueKey} (${created.percentage}%) to cloud`,
            'Dashboard counts updated live.'
          );
        }
        return;
      }

      const res = await createRedmineIssue(payload);
      const nextIssues = Array.isArray(res?.issues)
        ? res.issues.filter((item): item is RedmineIssue => Boolean(item && typeof item === 'object'))
        : [];
      setRedmineIssues(nextIssues);
      const created = res?.issue;
      if (created?.status === 'pending') {
        setPendingBannerDismissed(false);
      }
      if (res?.autoEmailAlert?.sentViaServer && res.autoEmailAlert.sentAt) {
        setLastAlertSentAt(res.autoEmailAlert.sentAt);
        pushToast(
          'success',
          `Added ${created?.issueKey || 'issue'} & emailed ${res.autoEmailAlert.recipient}`,
          `Pending (${res.autoEmailAlert.pendingCount}): ${res.autoEmailAlert.issueNumbers.join(', ')}`
        );
      } else {
        pushToast(
          'success',
          `Added ${created?.issueKey || 'issue'} (${created?.percentage ?? 0}%)`,
          'Dashboard counts updated live.'
        );
      }
    },
    [pushToast, firebaseCloudUid, redmineIssues.length]
  );

  const handleUpdateRedmineIssue = useCallback(
    async (
      id: string,
      patch: Partial<{
        url: string;
        title: string;
        status: RedmineStatus;
        percentage: number;
        priority: RedminePriority;
        dueDate: string;
        notes: string;
      }>
    ) => {
      if (firebaseCloudUid) {
        const existing = redmineIssues.find((item) => item.id === id);
        if (!existing) {
          throw new Error('Redmine issue not found.');
        }

        const nextUrl =
          patch.url !== undefined ? normalizeHttpUrlLocal(patch.url) : existing.url;
        const nextIssueKey =
          patch.url !== undefined
            ? extractRedmineIssueKeyLocal(nextUrl, 1)
            : existing.issueKey;

        let nextStatus: RedmineStatus = existing.status;
        let nextPercentage = existing.percentage;
        const hasStatus = patch.status === 'complete' || patch.status === 'pending';
        const hasPct = typeof patch.percentage === 'number' && Number.isFinite(patch.percentage);

        if (hasStatus && hasPct) {
          nextStatus = patch.status!;
          nextPercentage = Math.max(0, Math.min(100, Math.round(patch.percentage!)));
          if (nextStatus === 'complete' && nextPercentage < 100) nextPercentage = 100;
          if (nextStatus === 'pending' && nextPercentage >= 100) nextPercentage = 95;
        } else if (hasStatus) {
          nextStatus = patch.status!;
          nextPercentage =
            nextStatus === 'complete'
              ? 100
              : existing.percentage >= 100
              ? 50
              : existing.percentage;
        } else if (hasPct) {
          nextPercentage = Math.max(0, Math.min(100, Math.round(patch.percentage!)));
          nextStatus = nextPercentage >= 100 ? 'complete' : 'pending';
        }

        const now = new Date().toISOString();
        const updated: RedmineIssue = {
          ...existing,
          url: nextUrl,
          issueKey: nextIssueKey,
          title:
            patch.title !== undefined
              ? patch.title.trim().slice(0, 200) || existing.title
              : existing.title,
          status: nextStatus,
          percentage: nextPercentage,
          priority: patch.priority ?? existing.priority,
          dueDate:
            patch.dueDate !== undefined
              ? patch.dueDate.trim().slice(0, 20)
              : existing.dueDate,
          notes:
            patch.notes !== undefined
              ? patch.notes.trim().slice(0, 1000)
              : existing.notes,
          updatedAt: now,
          completedAt: nextStatus === 'complete' ? existing.completedAt || now : null,
        };

        await upsertRedmineIssueInFirestore(firebaseCloudUid, updated);
        setRedmineIssues((prev) =>
          prev.map((item) => (item.id === id ? updated : item))
        );
        if (updated.status === 'pending') {
          setPendingBannerDismissed(false);
        }

        // Best-effort mirror to Express (never fails if container restarted)
        const serverMirror = await updateRedmineIssue(id, patch).catch(() => null);
        if (serverMirror?.autoEmailAlert?.sentViaServer && serverMirror.autoEmailAlert.sentAt) {
          setLastAlertSentAt(serverMirror.autoEmailAlert.sentAt);
          void updateAlertSettingsInFirestore(firebaseCloudUid, {
            lastAlertSentAt: serverMirror.autoEmailAlert.sentAt,
          }).catch(() => {});
          pushToast(
            'success',
            `Updated ${updated.issueKey} & emailed ${serverMirror.autoEmailAlert.recipient}`,
            `Pending (${serverMirror.autoEmailAlert.pendingCount}): ${serverMirror.autoEmailAlert.issueNumbers.join(', ')}`
          );
        } else {
          pushToast(
            'success',
            `Updated ${updated.issueKey}`,
            `${updated.status === 'complete' ? 'Complete' : 'Pending'} · ${updated.percentage}%`
          );
        }
        return;
      }

      const res = await updateRedmineIssue(id, patch);
      const nextIssues = Array.isArray(res?.issues)
        ? res.issues.filter((item): item is RedmineIssue => Boolean(item && typeof item === 'object'))
        : [];
      setRedmineIssues(nextIssues);
      const updated = res?.issue;
      if (updated?.status === 'pending') {
        setPendingBannerDismissed(false);
      }
      if (res?.autoEmailAlert?.sentViaServer && res.autoEmailAlert.sentAt) {
        setLastAlertSentAt(res.autoEmailAlert.sentAt);
        pushToast(
          'success',
          `Updated ${updated?.issueKey || 'issue'} & emailed ${res.autoEmailAlert.recipient}`,
          `Pending (${res.autoEmailAlert.pendingCount}): ${res.autoEmailAlert.issueNumbers.join(', ')}`
        );
      } else {
        pushToast(
          'success',
          `Updated ${updated?.issueKey || 'issue'}`,
          `${updated?.status === 'complete' ? 'Complete' : 'Pending'} · ${updated?.percentage ?? 0}%`
        );
      }
    },
    [pushToast, firebaseCloudUid, redmineIssues]
  );

  const handleDeleteRedmineIssue = useCallback(
    async (id: string) => {
      if (firebaseCloudUid) {
        await deleteRedmineIssueInFirestore(firebaseCloudUid, id);
        setRedmineIssues((prev) => prev.filter((item) => item.id !== id));
        void deleteRedmineIssue(id).catch(() => {});
        pushToast('info', 'Removed Redmine issue', 'Dashboard counts updated.');
        return;
      }

      const res = await deleteRedmineIssue(id);
      const nextIssues = Array.isArray(res?.issues)
        ? res.issues.filter((item): item is RedmineIssue => Boolean(item && typeof item === 'object'))
        : [];
      setRedmineIssues(nextIssues);
      pushToast('info', 'Removed Redmine issue', 'Dashboard counts updated.');
    },
    [pushToast, firebaseCloudUid]
  );

  const handleUpdateAlertSettings = useCallback(
    async (patch: { alertEmail?: string; autoEmailEnabled?: boolean }) => {
      if (firebaseCloudUid) {
        const nextEmail =
          patch.alertEmail !== undefined
            ? patch.alertEmail.trim().toLowerCase() || DEFAULT_ALERT_EMAIL
            : alertEmail;
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(nextEmail)) {
          throw new Error('Please enter a valid alert email address.');
        }
        const nextAuto =
          typeof patch.autoEmailEnabled === 'boolean'
            ? patch.autoEmailEnabled
            : autoEmailEnabled;

        await updateAlertSettingsInFirestore(firebaseCloudUid, {
          alertEmail: nextEmail,
          autoEmailEnabled: nextAuto,
        });
        setAlertEmail(nextEmail);
        setAutoEmailEnabled(nextAuto);
        void updateRedmineAlertSettings({
          alertEmail: nextEmail,
          autoEmailEnabled: nextAuto,
        }).catch(() => {});
        pushToast(
          'success',
          'Pending alert settings updated',
          `${nextEmail} · Auto-mail ${nextAuto ? 'ON' : 'OFF'}`
        );
        return;
      }

      const updated = await updateRedmineAlertSettings(patch);
      setAlertEmail(updated.alertEmail);
      setAutoEmailEnabled(updated.autoEmailEnabled);
      setSmtpConfigured(updated.smtpConfigured);
      pushToast(
        'success',
        'Pending alert settings updated',
        `${updated.alertEmail} · Auto-mail ${updated.autoEmailEnabled ? 'ON' : 'OFF'}`
      );
    },
    [pushToast, firebaseCloudUid, alertEmail, autoEmailEnabled]
  );

  const handleSendPendingAlertEmail = useCallback(async () => {
    let res: RedmineAlertEmailResult;
    try {
      res = await sendPendingRedmineAlertEmail({
        recipient: alertEmail,
        issues: pendingRedmineIssues,
        auto: false,
      });
    } catch {
      if (pendingRedmineIssues.length === 0) {
        throw new Error(
          'All Redmine testing issues are marked Complete. No pending alert email is needed.'
        );
      }
      res = buildLocalPendingAlertResult(alertEmail, pendingRedmineIssues);
    }
    if (res.sentAt) {
      setLastAlertSentAt(res.sentAt);
      if (firebaseCloudUid) {
        void updateAlertSettingsInFirestore(firebaseCloudUid, {
          lastAlertSentAt: res.sentAt,
        }).catch(() => {});
      }
    }
    if (res.sentViaServer) {
      pushToast(
        'success',
        `Alert email sent to ${res.recipient}`,
        `Pending (${res.pendingCount}): ${res.issueNumbers.join(', ')}`
      );
    } else {
      pushToast(
        'info',
        `Pending report ready for ${res.recipient}`,
        `Issues: ${res.issueNumbers.join(', ')}`
      );
    }
    return res;
  }, [alertEmail, pendingRedmineIssues, pushToast, firebaseCloudUid]);

  // Register a new account with full name, email, mobile number, and password
  const handleRegister = async (payload: {
    name: string;
    email: string;
    mobile: string;
    password: string;
  }) => {
    setIsSubmittingAuth(true);
    setAuthError(null);
    try {
      const { user: registeredUser } = await registerAccount(payload);
      hasTriggeredStartupAlertRef.current = false;
      setWorkspaceView('dashboard');
      setAppUser(registeredUser);
      setHasGoogleSheetsAccess(false);
      setReauthPrompt(null);
      pushToast(
        'success',
        `Welcome, ${registeredUser.name}`,
        'Your account is ready.'
      );
    } catch (err: any) {
      setAuthError(err?.message || 'Registration failed. Please try again.');
    } finally {
      setIsSubmittingAuth(false);
    }
  };

  // Sign in using registered email + password
  const handlePasswordLogin = async (payload: { email: string; password: string }) => {
    setIsSubmittingAuth(true);
    setAuthError(null);
    try {
      const { user: authedUser } = await loginWithPassword(payload);
      hasTriggeredStartupAlertRef.current = false;
      setWorkspaceView('dashboard');
      setAppUser(authedUser);
      setHasGoogleSheetsAccess(Boolean(getAccessToken()));
      setReauthPrompt(null);
      pushToast('success', `Welcome back, ${authedUser.name}`);
    } catch (err: any) {
      setAuthError(err?.message || 'Invalid email or password.');
    } finally {
      setIsSubmittingAuth(false);
    }
  };

  // Google Sign-In (basic login by default for universal access; optional Sheets scopes when connecting Sheets)
  const handleSignIn = async (
    useLoginHint = false,
    includeWorkspaceScopes = false,
    forceConsent = false
  ): Promise<boolean> => {
    setIsSigningIn(true);
    setAuthError(null);
    try {
      const wasConnected = hasGoogleSheetsAccess;
      const result = await googleSignIn(useLoginHint, includeWorkspaceScopes, forceConsent);
      if (!appUser) {
        hasTriggeredStartupAlertRef.current = false;
        setWorkspaceView('dashboard');
        const email = (result.user.email || '').toLowerCase();
        const fallbackUser: AppUser = {
          id: result.user.uid,
          name: result.user.displayName || (email ? email.split('@')[0] : 'QA User'),
          email,
          mobile: '',
          provider: 'google',
        };
        if (result.accessToken) {
          try {
            const session = await exchangeGoogleSession(result.accessToken);
            setAppUser(session.user);
          } catch {
            setAppUser(fallbackUser);
          }
        } else {
          setAppUser(fallbackUser);
        }
      } else if (includeWorkspaceScopes && result.accessToken) {
        pushToast(
          'success',
          'Google Sheets connected',
          'You can now browse and sync your spreadsheets.'
        );
      }
      if (includeWorkspaceScopes && result.accessToken) {
        setHasGoogleSheetsAccess(true);
        setReauthPrompt(null);
        // Only manually refresh here if already connected; otherwise the effect on hasGoogleSheetsAccess loads once
        if (wasConnected) {
          void loadRecent(recentSearch);
        }
      } else {
        setHasGoogleSheetsAccess(Boolean(getAccessToken()));
        setReauthPrompt(null);
      }
      return Boolean(includeWorkspaceScopes ? result.accessToken : true);
    } catch (err: any) {
      const code = err?.code || '';
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        setAuthError(null);
      } else {
        const rawMessage = err?.message || 'Google sign-in failed. Please try again.';
        const isUnauthorizedDomain =
          code === 'auth/unauthorized-domain' || /unauthorized-domain/i.test(rawMessage);
        const isAccessDenied = /access_denied|verification|testing/i.test(rawMessage);
        const currentHost =
          typeof window !== 'undefined' ? window.location.hostname : 'this domain';
        const message = isUnauthorizedDomain
          ? `Domain "${currentHost}" is not authorized in Firebase yet. In Firebase Console → Authentication → Settings → Authorized domains, click "Add domain" and add "${currentHost}" (without https://).`
          : isAccessDenied
          ? 'This Google account is not yet approved for Google Sheets sync. You can still generate test cases, auto-save in your workspace, and export CSV/PDF immediately.'
          : rawMessage;
        if (appUser) {
          pushToast('error', 'Could not connect Google Sheets', message);
        } else {
          setAuthError(message);
        }
      }
      return false;
    } finally {
      setIsSigningIn(false);
    }
  };

  const handleSignOut = async () => {
    workspaceHydratedRef.current = false;
    firestoreHydratedRef.current = false;
    lastSavedFsPrefsRef.current = '';
    lastSavedFsTestWorkRef.current = '';
    await Promise.allSettled([logoutAppSession(), logout()]);
    setAppUser(null);
    setHasGoogleSheetsAccess(false);
    hasTriggeredStartupAlertRef.current = false;
    setShowPendingAlertModal(false);
    setPendingBannerDismissed(false);
    setReauthPrompt(null);
    setRedmineIssues([]);
    setAlertEmail(DEFAULT_ALERT_EMAIL);
    setAutoEmailEnabled(true);
    setLastAlertSentAt(null);
    setWorkspaceView(EMPTY_WORKSPACE_STATE.workspaceView);
    setMentorTab(EMPTY_WORKSPACE_STATE.mentorTab);
    setActiveSpreadsheet(null);
    setLocalExcelTabs(null);
    setActiveTabTitle(null);
    setSheetRows([]);
    setRecentSheets([]);
    setSelectedRows(new Set());
    setActiveRowIndex(null);
    setReviewResult(null);
    setStagedSuggestions([]);
    setSuggestCoverageSummary(null);
    setStoryCases([]);
    setStorySuggestionNote(null);
    setDevExplanation(null);
    setMediaResult(null);
    setUploadedMediaHistory([]);
    setActiveMediaUploadId(null);
    setSavedSpecPath(null);
    setFillDraft(null);
    setAgentMessages([]);
    setAgentPrefill(null);
    setAgentDocContext({ title: null, url: null });
  };

  // Load a specific tab inside a spreadsheet (supports both local Excel/CSV workbooks and Google Sheets)
  const loadTabData = useCallback(
    async (spreadsheetId: string, tabTitle: string) => {
      if (isLocalExcelSpreadsheetId(spreadsheetId)) {
        const localRows = localExcelTabs?.[tabTitle] || [];
        setActiveTabTitle(tabTitle);
        setSelectedRows(new Set());
        setActiveRowIndex(null);
        setFillDraft(null);
        setSheetRows(localRows);
        setColumnMapping(autoDetectColumnMapping(localRows[0] || []));
        return;
      }

      const token = getAccessToken();
      if (!token) {
        setReauthPrompt('Your Google session expired. Sign in again to read this sheet.');
        return;
      }
      setIsLoadingSheet(true);
      setActiveTabTitle(tabTitle);
      setSelectedRows(new Set());
      setActiveRowIndex(null);
      setFillDraft(null);
      try {
        const values = await fetchSheetValues(token, spreadsheetId, tabTitle);
        setSheetRows(values);
        setColumnMapping(autoDetectColumnMapping(values[0] || []));
      } catch (err) {
        handleWorkspaceError(err, `Failed to load tab "${tabTitle}"`);
      } finally {
        setIsLoadingSheet(false);
      }
    },
    [handleWorkspaceError, localExcelTabs]
  );

  // Open spreadsheet by URL or ID
  const handleOpenSpreadsheet = useCallback(
    async (idOrUrl: string) => {
      setUrlError(null);
      const parsedId = parseSpreadsheetId(idOrUrl);
      if (!parsedId) {
        setUrlError('Enter a valid Google Sheets URL or Spreadsheet ID.');
        return;
      }
      let token = getAccessToken();
      if (!token) {
        const connected = await handleSignIn(false, true, false);
        token = getAccessToken();
        if (!connected || !token) {
          return;
        }
      }

      setIsLoadingSheet(true);
      try {
        const meta = await fetchSpreadsheetMeta(token, parsedId);
        setLocalExcelTabs(null);
        setActiveSpreadsheet(meta);
        const firstTab = meta.sheets[0]?.title || null;
        if (firstTab) {
          await loadTabData(meta.spreadsheetId, firstTab);
        } else {
          setActiveTabTitle(null);
          setSheetRows([]);
        }
      } catch (err: any) {
        setIsLoadingSheet(false);
        if (err instanceof WorkspaceAuthError) {
          handleWorkspaceError(err, 'Session expired');
        } else {
          setUrlError(err?.message || 'Could not open spreadsheet. Check sharing permissions.');
        }
      }
    },
    [loadTabData, handleWorkspaceError, handleSignIn]
  );

  // Upload a local Excel (.xlsx, .xls) or CSV (.csv) file directly into the Test Case Grid
  const handleUploadLocalExcel = useCallback(
    async (file: File) => {
      setUrlError(null);
      setIsLoadingSheet(true);
      try {
        const { meta, tabsData } = await parseLocalExcelFile(file);
        const firstTab = meta.sheets[0]?.title || null;
        const firstRows = firstTab ? tabsData[firstTab] || [] : [];

        setLocalExcelTabs(tabsData);
        setActiveSpreadsheet(meta);
        setActiveTabTitle(firstTab);
        setSheetRows(firstRows);
        setColumnMapping(autoDetectColumnMapping(firstRows[0] || []));
        setSelectedRows(new Set());
        setActiveRowIndex(null);
        setFillDraft(null);
        setReauthPrompt(null);
        setWorkspaceView('sheets');

        const dataRowCount = Math.max(0, firstRows.length - 1);
        pushToast(
          'success',
          `Loaded "${file.name}"`,
          `${meta.sheets.length} tab${meta.sheets.length === 1 ? '' : 's'} · ${dataRowCount} row${
            dataRowCount === 1 ? '' : 's'
          } ready for AI QA review, test data, and missing scenarios.`
        );
      } catch (err: any) {
        pushToast(
          'error',
          'Could not read Excel / CSV file',
          err?.message || 'Please upload a valid .xlsx, .xls, or .csv spreadsheet.'
        );
      } finally {
        setIsLoadingSheet(false);
      }
    },
    [pushToast]
  );

  const handleRefreshActiveTab = async () => {
    if (!activeSpreadsheet || !activeTabTitle) return;
    if (isLocalExcelSpreadsheetId(activeSpreadsheet.spreadsheetId)) return;
    const token = getAccessToken();
    if (!token) {
      setReauthPrompt('Sign in again to refresh this spreadsheet.');
      return;
    }
    try {
      const meta = await fetchSpreadsheetMeta(token, activeSpreadsheet.spreadsheetId);
      setActiveSpreadsheet(meta);
      const tabStillExists = meta.sheets.some((s) => s.title === activeTabTitle);
      const targetTab = tabStillExists ? activeTabTitle : meta.sheets[0]?.title;
      if (targetTab) {
        await loadTabData(meta.spreadsheetId, targetTab);
      }
    } catch (err) {
      handleWorkspaceError(err, 'Could not refresh spreadsheet');
    }
  };

  // Row selection helpers
  const handleToggleRowSelect = (rowIndex: number) => {
    setSelectedRows((prev) => {
      const next = new Set(prev);
      if (next.has(rowIndex)) {
        next.delete(rowIndex);
      } else {
        next.add(rowIndex);
      }
      return next;
    });
  };

  const handleToggleSelectAllVisible = (visibleIndices: number[]) => {
    setSelectedRows((prev) => {
      const allSelected =
        visibleIndices.length > 0 && visibleIndices.every((idx) => prev.has(idx));
      const next = new Set(prev);
      if (allSelected) {
        visibleIndices.forEach((idx) => next.delete(idx));
      } else {
        visibleIndices.forEach((idx) => next.add(idx));
      }
      return next;
    });
  };

  // Column mapping controls
  const handleUpdateColumnMapping = (role: ColumnRole, colIndex: number | null) => {
    setColumnMapping((prev) => ({ ...prev, [role]: colIndex }));
  };

  const handleResetColumnMapping = () => {
    setColumnMapping(autoDetectColumnMapping(sheetRows[0] || []));
    pushToast('info', 'Column mapping reset to auto-detected headers');
  };

  const inferredPattern = useMemo(
    () => inferNextTestIdPattern(sheetRows, columnMapping.testId),
    [sheetRows, columnMapping.testId]
  );

  // Live workspace context for the Playwright & QA AI Agent (imported rows + generated cases + Playwright spec)
  const agentWorkspaceContext = useMemo<QAAgentWorkspaceContext>(() => {
    const selectedNums = Array.from(selectedRows).sort((a, b) => a - b);
    const dataRowsCount = Math.max(0, sheetRows.length - 1);
    const sampledRows: Array<{ rowNumber: number; values: string[] }> = [];
    const seen = new Set<number>();

    // Always include the currently clicked active row first
    if (
      activeRowIndex !== null &&
      activeRowIndex >= 2 &&
      activeRowIndex <= sheetRows.length
    ) {
      seen.add(activeRowIndex);
      sampledRows.push({ rowNumber: activeRowIndex, values: sheetRows[activeRowIndex - 1] || [] });
    }

    // Always include selected rows next so doubts about checked rows are answered accurately
    for (const rowNum of selectedNums) {
      if (rowNum >= 2 && rowNum <= sheetRows.length && !seen.has(rowNum)) {
        seen.add(rowNum);
        sampledRows.push({ rowNumber: rowNum, values: sheetRows[rowNum - 1] || [] });
      }
      if (sampledRows.length >= 150) break;
    }

    // Fill remaining context slots with rows from the active imported sheet / Excel tab (up to 150 rows)
    for (let idx = 1; idx < sheetRows.length && sampledRows.length < 150; idx++) {
      const rowNum = idx + 1;
      if (!seen.has(rowNum)) {
        seen.add(rowNum);
        sampledRows.push({ rowNumber: rowNum, values: sheetRows[idx] || [] });
      }
    }

    return {
      spreadsheetTitle: activeSpreadsheet?.title || null,
      tabTitle: activeTabTitle || null,
      headers: sheetRows[0] || [],
      importedRowCount: dataRowsCount,
      activeRowNumber: activeRowIndex,
      selectedRowNumbers: selectedNums,
      importedRows: sampledRows,
      generatedStoryCases: storyCases,
      generatedMediaCases: mediaResult?.testCases || [],
      generatedDevCases: devExplanation?.testCases || [],
      stagedSuggestions,
      playwrightSpec: mediaResult?.playwrightSpec || null,
      activeDocTitle: agentDocContext.title,
      activeDocUrl: agentDocContext.url,
    };
  }, [
    activeSpreadsheet?.title,
    activeTabTitle,
    sheetRows,
    activeRowIndex,
    selectedRows,
    storyCases,
    mediaResult,
    devExplanation,
    stagedSuggestions,
    agentDocContext,
  ]);

  // ================= FEATURE 1: REVIEW SELECTED ROWS =================
  const handleRunReview = async () => {
    setMentorTab('review');
    setIsMentorMinimized(false);
    if (selectedRows.size === 0) return;

    setIsReviewLoading(true);
    setReviewError(null);
    try {
      const sortedIndices = Array.from(selectedRows).sort((a, b) => a - b);
      const rowsPayload = sortedIndices.map((rowNumber) => ({
        rowNumber,
        values: sheetRows[rowNumber - 1] || [],
      }));
      const result = await requestRowReview({
        headers: sheetRows[0] || [],
        rows: rowsPayload,
      });
      setReviewResult(result);
    } catch (err: any) {
      setReviewError(err?.message || 'Failed to review selected rows.');
    } finally {
      setIsReviewLoading(false);
    }
  };

  // ================= FEATURE 2: SUGGEST MISSING SCENARIOS (STAGING) =================
  const handleRunSuggest = async () => {
    if (!activeTabTitle || sheetRows.length === 0) return;
    setMentorTab('suggestions');
    setIsMentorMinimized(false);
    setIsSuggestLoading(true);
    setSuggestError(null);
    try {
      const { suggestions, coverageSummary } = await requestMissingScenarios({
        sheetTitle: activeTabTitle,
        rows: sheetRows.slice(0, 80),
      });
      setStagedSuggestions(suggestions);
      setSuggestCoverageSummary(coverageSummary);
      setIsMentorExpanded(true);
    } catch (err: any) {
      setSuggestError(err?.message || 'Failed to generate missing scenarios.');
    } finally {
      setIsSuggestLoading(false);
    }
  };

  const handleCommitSuggestions = () => {
    if (!activeSpreadsheet) return;
    const toWrite = stagedSuggestions.filter((s) => s.selected);
    if (toWrite.length === 0) return;

    if (isLocalExcelSpreadsheetId(activeSpreadsheet.spreadsheetId)) {
      const targetTab = 'AI_Suggestions';
      const defaultHeaders = [
        'Test ID',
        'Section',
        'Description',
        'Procedure',
        'Test Data',
        'Expected Result',
        'QA Mentor Tip',
      ];
      const existingRows = localExcelTabs?.[targetTab] || [defaultHeaders];
      const startRow = existingRows.length + 1;
      const appendedRows = toWrite.map((s, idx) => [
        `AI-${String(existingRows.length + idx).padStart(3, '0')}`,
        s.section || 'General',
        s.description,
        s.procedure,
        s.test_data,
        s.expected_result,
        s.qa_mentor_tip || '',
      ]);
      const nextRows = [...existingRows, ...appendedRows];

      setLocalExcelTabs((prev) => ({ ...(prev || {}), [targetTab]: nextRows }));
      setActiveSpreadsheet((prev) => {
        if (!prev) return prev;
        const exists = prev.sheets.some((s) => s.title === targetTab);
        const nextSheets = exists
          ? prev.sheets.map((s) =>
              s.title === targetTab ? { ...s, rowCount: nextRows.length } : s
            )
          : [
              ...prev.sheets,
              {
                sheetId: prev.sheets.length + 1,
                title: targetTab,
                rowCount: nextRows.length,
                columnCount: defaultHeaders.length,
              },
            ];
        return { ...prev, sheets: nextSheets };
      });
      setActiveTabTitle(targetTab);
      setSheetRows(nextRows);
      setColumnMapping(autoDetectColumnMapping(nextRows[0] || []));
      setSyncedGreenCells((prev) => {
        const next = new Set(prev);
        for (let r = startRow; r < startRow + appendedRows.length; r++) {
          next.add(`${targetTab}!ROW:${r}`);
        }
        return next;
      });
      pushToast(
        'success',
        `Added ${appendedRows.length} scenarios to ${targetTab}`,
        'Saved in your uploaded Excel workbook tab.'
      );
      return;
    }

    const tabExists = activeSpreadsheet.sheets.some((s) => s.title === 'AI_Suggestions');

    setWriteConfirm({
      title: 'Write Missing Scenarios to AI_Suggestions?',
      description: tabExists
        ? `This will append ${toWrite.length} staged scenario${toWrite.length === 1 ? '' : 's'} to the existing "AI_Suggestions" tab.`
        : `This will create a new "AI_Suggestions" tab with a frozen amber header row (#FFF2CC) and write ${toWrite.length} staged scenario${toWrite.length === 1 ? '' : 's'}.`,
      spreadsheetTitle: activeSpreadsheet.title,
      targetTab: 'AI_Suggestions',
      targetSummary: `${toWrite.length} new row${toWrite.length === 1 ? '' : 's'} (Cols A–G)`,
      formattingSummary: 'Green fill (#C6EFCE) · Text wrap · Auto-resize columns',
      previewItems: toWrite.map((s) => `[${s.section || 'General'}] ${s.description}`),
      confirmLabel: `Write ${toWrite.length} Row${toWrite.length === 1 ? '' : 's'}`,
      onConfirm: async () => {
        const token = getAccessToken();
        if (!token) {
          const msg = 'Connect Google Sheets to save your staged suggestions.';
          setHasGoogleSheetsAccess(false);
          throw new WorkspaceAuthError(msg, 401);
        }
        try {
          const res = await writeSuggestionsToSheet(
            token,
            activeSpreadsheet.spreadsheetId,
            toWrite
          );
          // Refresh spreadsheet metadata and switch to AI_Suggestions so the tester sees the green rows
          const updatedMeta = await fetchSpreadsheetMeta(token, activeSpreadsheet.spreadsheetId);
          setActiveSpreadsheet(updatedMeta);
          await loadTabData(activeSpreadsheet.spreadsheetId, res.tabTitle);

          setSyncedGreenCells((prev) => {
            const next = new Set(prev);
            for (let r = res.startRow; r < res.startRow + res.rowsWritten; r++) {
              next.add(`${res.tabTitle}!ROW:${r}`);
            }
            return next;
          });

          pushToast(
            'success',
            `Added ${res.rowsWritten} scenarios to ${res.tabTitle}`,
            res.formattingApplied
              ? `Saved starting at Row ${res.startRow} with green (#C6EFCE) formatting.`
              : `Saved starting at Row ${res.startRow} (sheet formatting skipped due to sheet rules).`,
            { url: res.spreadsheetUrl, label: 'Open Sheet' }
          );
        } catch (err) {
          if (err instanceof WorkspaceAuthError) {
            clearAccessToken();
            setHasGoogleSheetsAccess(false);
          }
          throw err;
        }
      },
    });
  };

  // ================= FEATURE 3: FILL TEST DATA FOR SELECTED ROW =================
  const handleRunFillTestData = async () => {
    if (activeRowIndex === null || activeRowIndex < 2 || !activeTabTitle) return;
    setMentorTab('testdata');
    setIsMentorMinimized(false);
    setIsFillLoading(true);
    setFillError(null);

    const rowValues = sheetRows[activeRowIndex - 1] || [];
    const targetColIndex = columnMapping.testData ?? 3;
    const targetA1 = `${columnIndexToLetter(targetColIndex)}${activeRowIndex}`;

    const testId = getCellByRole(rowValues, columnMapping, 'testId');
    const description = getCellByRole(rowValues, columnMapping, 'description');
    const procedure = getCellByRole(rowValues, columnMapping, 'procedure');
    const currentTestData = rowValues[targetColIndex] ?? '';
    const expectedResult = getCellByRole(rowValues, columnMapping, 'expectedResult');

    try {
      const res = await requestFillTestData({
        testId,
        description,
        procedure,
        currentTestData,
        expectedResult,
      });
      setFillDraft({
        rowIndex: activeRowIndex,
        testId,
        description,
        procedure,
        expectedResult,
        currentTestData,
        generatedTestData: res.test_data,
        rationale: res.rationale,
        targetColIndex,
        targetA1,
      });
    } catch (err: any) {
      setFillError(err?.message || 'Failed to generate test data for this row.');
    } finally {
      setIsFillLoading(false);
    }
  };

  const handleCommitFillTestData = () => {
    if (!activeSpreadsheet || !activeTabTitle || !fillDraft) return;
    const activeTabMeta = activeSpreadsheet.sheets.find((s) => s.title === activeTabTitle);
    if (!activeTabMeta) return;

    if (isLocalExcelSpreadsheetId(activeSpreadsheet.spreadsheetId)) {
      const applyUpdate = (rows: string[][]) =>
        rows.map((row, idx) => {
          if (idx !== fillDraft.rowIndex - 1) return row;
          const copy = [...row];
          while (copy.length <= fillDraft.targetColIndex) copy.push('');
          copy[fillDraft.targetColIndex] = fillDraft.generatedTestData;
          return copy;
        });

      setSheetRows((prev) => applyUpdate(prev));
      setLocalExcelTabs((prev) =>
        prev ? { ...prev, [activeTabTitle]: applyUpdate(prev[activeTabTitle] || []) } : prev
      );
      setSyncedGreenCells((prev) => {
        const next = new Set(prev);
        next.add(`${activeTabTitle}!${fillDraft.targetA1}`);
        return next;
      });
      pushToast(
        'success',
        `Updated ${activeTabTitle}!${fillDraft.targetA1}`,
        'Test Data applied to your uploaded Excel sheet.'
      );
      return;
    }

    setWriteConfirm({
      title: `Write Test Data to Cell ${fillDraft.targetA1}?`,
      description: `This will update cell ${fillDraft.targetA1} on tab "${activeTabTitle}" with the edited Test Data and highlight the cell in green.`,
      spreadsheetTitle: activeSpreadsheet.title,
      targetTab: activeTabTitle,
      targetSummary: `Cell ${fillDraft.targetA1} (Row ${fillDraft.rowIndex})`,
      formattingSummary: 'Green fill (#C6EFCE) · Text wrap',
      previewItems: fillDraft.generatedTestData
        .split('\n')
        .filter(Boolean)
        .slice(0, 6),
      confirmLabel: `Update ${fillDraft.targetA1}`,
      onConfirm: async () => {
        const token = getAccessToken();
        if (!token) {
          const msg = 'Connect Google Sheets to write test data.';
          setHasGoogleSheetsAccess(false);
          throw new WorkspaceAuthError(msg, 401);
        }

        try {
          const res = await writeTestDataCell(
            token,
            activeSpreadsheet.spreadsheetId,
            activeTabMeta.sheetId,
            activeTabTitle,
            fillDraft.rowIndex,
            fillDraft.targetColIndex,
            fillDraft.generatedTestData
          );

          // Optimistically update local grid row and mark cell green
          setSheetRows((prev) =>
            prev.map((row, idx) => {
              if (idx !== fillDraft.rowIndex - 1) return row;
              const copy = [...row];
              while (copy.length <= fillDraft.targetColIndex) copy.push('');
              copy[fillDraft.targetColIndex] = fillDraft.generatedTestData;
              return copy;
            })
          );
          setSyncedGreenCells((prev) => {
            const next = new Set(prev);
            next.add(`${activeTabTitle}!${fillDraft.targetA1}`);
            return next;
          });

          pushToast(
            'success',
            `Updated ${activeTabTitle}!${fillDraft.targetA1}`,
            res.formattingApplied
              ? 'Test Data written and highlighted in green (#C6EFCE).'
              : 'Test Data written (cell formatting skipped due to sheet rules).'
          );
        } catch (err) {
          if (err instanceof WorkspaceAuthError) {
            clearAccessToken();
            setHasGoogleSheetsAccess(false);
          }
          throw err;
        }
      },
    });
  };

  // ================= FEATURE 4: CREATE TEST CASES FROM USER STORY / PDF / EXCEL =================
  const handleGenerateFromStory = async (params: {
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
  }) => {
    setIsStoryLoading(true);
    setStoryError(null);
    setStorySuggestionNote(null);
    setReauthPrompt(null);
    try {
      if (params.files && params.files.length > 0) {
        const {
          testCases,
          analysis,
          coverageReport,
          traceabilityReport,
          uniquenessReport,
          analyzedFiles,
        } = await requestTestCasesFromDocuments({
          files: params.files,
          userStory: params.userStory,
          acceptanceCriteria: params.acceptanceCriteria,
          regressionScope: params.regressionScope,
          moduleName: params.moduleName,
          idPrefix: params.idPrefix,
          startNumber: params.startNumber,
          coverageAreas: params.coverageAreas,
          countMode: params.countMode,
          count: params.count,
          existingHeaders: sheetRows[0] || [],
        });
        setStoryCases(testCases);
        setStoryAnalysis(analysis);
        setStoryTraceability(traceabilityReport);
        setStoryUniqueness(uniquenessReport);
        setIsMentorExpanded(true);
        const coveredCount = coverageReport.filter((c) => c.count > 0).length;
        const ruleSummary =
          traceabilityReport && traceabilityReport.totalRules > 0
            ? ` · ${traceabilityReport.coveredRules}/${traceabilityReport.totalRules} rules`
            : '';
        const dedupeSummary =
          uniquenessReport && uniquenessReport.mergedDuplicates > 0
            ? ` · ${uniquenessReport.mergedDuplicates} duplicate(s) merged`
            : '';
        const fileSummary = analyzedFiles.length > 0 ? analyzedFiles.join(', ') : `${params.files.length} file(s)`;
        pushToast(
          'success',
          `Generated ${testCases.length} unique test case${testCases.length === 1 ? '' : 's'} (${coveredCount}/12 categories${ruleSummary})`,
          `Analyzed: ${fileSummary}${dedupeSummary}. Review the quality gate bar, export CSV/PDF, or save to Google Sheets.`
        );
      } else {
        const {
          testCases,
          analysis,
          coverageReport,
          traceabilityReport,
          uniquenessReport,
        } = await requestUserStoryTestCases({
          ...params,
          existingHeaders: sheetRows[0] || [],
        });
        setStoryCases(testCases);
        setStoryAnalysis(analysis);
        setStoryTraceability(traceabilityReport);
        setStoryUniqueness(uniquenessReport);
        setIsMentorExpanded(true);
        const coveredCount = coverageReport.filter((c) => c.count > 0).length;
        const ruleSummary =
          traceabilityReport && traceabilityReport.totalRules > 0
            ? ` · ${traceabilityReport.coveredRules}/${traceabilityReport.totalRules} rules`
            : '';
        const dedupeSummary =
          uniquenessReport && uniquenessReport.mergedDuplicates > 0
            ? ` · ${uniquenessReport.mergedDuplicates} duplicate(s) merged`
            : '';
        pushToast(
          'info',
          `Generated ${testCases.length} unique test case${testCases.length === 1 ? '' : 's'} (${coveredCount}/12 categories${ruleSummary})`,
          `Saved to your workspace${dedupeSummary}. Check the quality gate bar, export CSV/PDF, or save to Google Sheets.`
        );
      }
    } catch (err: any) {
      setStoryError(err?.message || 'Failed to generate test cases.');
    } finally {
      setIsStoryLoading(false);
    }
  };

  const handleApplyStorySuggestion = async (params: {
    userStory: string;
    acceptanceCriteria: string;
    moduleName: string;
    idPrefix: string;
    userSuggestion: string;
    mode: 'append' | 'refine';
  }) => {
    if (storyCases.length === 0) return;
    setIsStorySuggesting(true);
    setStoryError(null);
    try {
      const nextNum = inferredPattern.nextNumber + storyCases.length;
      const result = await requestStoryPostSuggestion({
        userStory: params.userStory,
        acceptanceCriteria: params.acceptanceCriteria,
        moduleName: params.moduleName,
        idPrefix: params.idPrefix,
        nextNumber: nextNum,
        existingCases: storyCases,
        userSuggestion: params.userSuggestion,
        mode: params.mode,
      });

      if (params.mode === 'refine') {
        setStoryCases(result.testCases);
        if (result.uniquenessReport) setStoryUniqueness(result.uniquenessReport);
        setStorySuggestionNote(
          result.summary || `Refined suite to ${result.testCases.length} unique test cases.`
        );
      } else {
        setStoryCases((prev) => [...prev, ...result.testCases]);
        if (result.uniquenessReport) setStoryUniqueness(result.uniquenessReport);
        setStorySuggestionNote(
          result.summary ||
            `Added ${result.testCases.length} unique test case${result.testCases.length === 1 ? '' : 's'}.`
        );
      }
    } catch (err: any) {
      setStoryError(err?.message || 'Could not apply suggestion to test cases.');
    } finally {
      setIsStorySuggesting(false);
    }
  };

  const commitStagedCasesToGoogleSheets = (params: {
    label: string;
    defaultTabTitle: string;
    cases: StagedStoryTestCase[];
    destination: 'active' | 'new_tab' | 'new_sheet';
    customTabTitle: string;
    newSpreadsheetTitle?: string;
  }) => {
    const toWrite = params.cases.filter((tc) => tc.selected);
    if (toWrite.length === 0) return;

    const shouldCreateNewSheet =
      params.destination === 'new_sheet' ||
      !activeSpreadsheet ||
      isLocalExcelSpreadsheetId(activeSpreadsheet.spreadsheetId);

    if (shouldCreateNewSheet) {
      const targetTabName = sanitizeTabTitle(params.customTabTitle, params.defaultTabTitle);
      const targetSpreadsheetTitle =
        (params.newSpreadsheetTitle || '').trim() ||
        `QA Test Cases — ${targetTabName.replace(/_/g, ' ')}`;

      setWriteConfirm({
        title: `Create New Google Sheet & Save ${toWrite.length} ${params.label} Test Case${toWrite.length === 1 ? '' : 's'}?`,
        description: `This will create a brand-new Google Sheet named "${targetSpreadsheetTitle}" in your Google Drive with tab "${targetTabName}", a frozen amber header (#FFF2CC), and ${toWrite.length} formatted test case${toWrite.length === 1 ? '' : 's'}.`,
        spreadsheetTitle: `${targetSpreadsheetTitle} (New Sheet)`,
        targetTab: targetTabName,
        targetSummary: `${toWrite.length} new row${toWrite.length === 1 ? '' : 's'} (Cols A–J)`,
        formattingSummary: 'Frozen amber header (#FFF2CC) · Green fill (#C6EFCE) · Auto-resize',
        previewItems: toWrite.map((tc) => `${tc.test_id} — ${tc.description}`),
        confirmLabel: `Create Sheet & Save ${toWrite.length}`,
        onConfirm: async () => {
          const token = getAccessToken();
          if (!token) {
            const msg = 'Connect Google Sheets to create your Google Sheet.';
            setHasGoogleSheetsAccess(false);
            throw new WorkspaceAuthError(msg, 401);
          }

          try {
            const created = await createSpreadsheetWithTestCases(
              token,
              targetSpreadsheetTitle,
              targetTabName,
              toWrite
            );

            const meta = await fetchSpreadsheetMeta(token, created.spreadsheetId);
            setLocalExcelTabs(null);
            setActiveSpreadsheet(meta);
            await loadTabData(created.spreadsheetId, created.tabTitle);
            void loadRecent(recentSearch);

            setSyncedGreenCells((prev) => {
              const next = new Set(prev);
              for (let r = created.startRow; r < created.startRow + created.rowsWritten; r++) {
                next.add(`${created.tabTitle}!ROW:${r}`);
              }
              return next;
            });

            pushToast(
              'success',
              `Created "${created.spreadsheetTitle}" with ${created.rowsWritten} test cases`,
              `Opened tab "${created.tabTitle}" in the grid.`,
              { url: created.spreadsheetUrl, label: 'Open in Google Sheets' }
            );
          } catch (err) {
            if (err instanceof WorkspaceAuthError) {
              clearAccessToken();
              setHasGoogleSheetsAccess(false);
            }
            throw err;
          }
        },
      });
      return;
    }

    const targetTabName =
      params.destination === 'active'
        ? activeTabTitle || ''
        : sanitizeTabTitle(params.customTabTitle, params.defaultTabTitle);

    if (!targetTabName) return;

    const activeTabMeta = activeSpreadsheet.sheets.find((s) => s.title === activeTabTitle);
    const customTabExists = activeSpreadsheet.sheets.some((s) => s.title === targetTabName);

    setWriteConfirm({
      title: `Save ${toWrite.length} ${params.label} Test Case${toWrite.length === 1 ? '' : 's'}?`,
      description:
        params.destination === 'active'
          ? `This will append ${toWrite.length} test case${toWrite.length === 1 ? '' : 's'} into "${targetTabName}" mapped to your active column layout.`
          : customTabExists
          ? `This will append ${toWrite.length} test case${toWrite.length === 1 ? '' : 's'} into the existing tab "${targetTabName}".`
          : `This will create a new tab "${targetTabName}" with a frozen amber header row (#FFF2CC) and write ${toWrite.length} test case${toWrite.length === 1 ? '' : 's'}.`,
      spreadsheetTitle: activeSpreadsheet.title,
      targetTab: targetTabName,
      targetSummary: `${toWrite.length} new row${toWrite.length === 1 ? '' : 's'}`,
      formattingSummary: 'Green fill (#C6EFCE) · Text wrap · Auto-resize',
      previewItems: toWrite.map((tc) => `${tc.test_id} — ${tc.description}`),
      confirmLabel: `Save ${toWrite.length} Test Case${toWrite.length === 1 ? '' : 's'}`,
      onConfirm: async () => {
        const token = getAccessToken();
        if (!token) {
          const msg = 'Connect Google Sheets to save your test cases.';
          setHasGoogleSheetsAccess(false);
          throw new WorkspaceAuthError(msg, 401);
        }

        try {
          const res = await writeUserStoryTestCasesToSheet(
            token,
            activeSpreadsheet.spreadsheetId,
            toWrite,
            params.destination === 'active' && activeTabMeta
              ? {
                  mode: 'active',
                  sheetId: activeTabMeta.sheetId,
                  sheetTitle: activeTabMeta.title,
                  existingRowCount: sheetRows.length,
                  totalColumns: (sheetRows[0] || []).length,
                  mapping: columnMapping,
                }
              : {
                  mode: 'new_tab',
                  tabTitle: targetTabName,
                }
          );

          const updatedMeta = await fetchSpreadsheetMeta(token, activeSpreadsheet.spreadsheetId);
          setActiveSpreadsheet(updatedMeta);
          await loadTabData(activeSpreadsheet.spreadsheetId, res.tabTitle);

          setSyncedGreenCells((prev) => {
            const next = new Set(prev);
            for (let r = res.startRow; r < res.startRow + res.rowsWritten; r++) {
              next.add(`${res.tabTitle}!ROW:${r}`);
            }
            return next;
          });

          pushToast(
            'success',
            `Saved ${res.rowsWritten} test cases to "${res.tabTitle}"`,
            res.formattingApplied
              ? `Written starting at Row ${res.startRow} with green (#C6EFCE) formatting.`
              : `Written starting at Row ${res.startRow} (sheet formatting skipped due to sheet rules).`,
            { url: res.spreadsheetUrl, label: 'Open in Google Sheets' }
          );
        } catch (err) {
          if (err instanceof WorkspaceAuthError) {
            clearAccessToken();
            setHasGoogleSheetsAccess(false);
          }
          throw err;
        }
      },
    });
  };

  const handleCommitStoryCases = (
    destination: 'active' | 'new_tab' | 'new_sheet',
    customTabTitle: string,
    newSpreadsheetTitle?: string
  ) => {
    commitStagedCasesToGoogleSheets({
      label: 'User Story',
      defaultTabTitle: 'User_Story_Test_Cases',
      cases: storyCases,
      destination,
      customTabTitle,
      newSpreadsheetTitle,
    });
  };

  // ================= FEATURE 5: ENTER / CORRECT ACTUAL RESULT =================
  const handleOpenActualResultEditor = (rowIndex: number) => {
    if (rowIndex < 2 || !activeTabTitle) return;
    const rowValues = sheetRows[rowIndex - 1] || [];
    const targetColIndex = columnMapping.actualResult ?? 5;
    const targetA1 = `${columnIndexToLetter(targetColIndex)}${rowIndex}`;
    const statusColIndex = columnMapping.status;
    const statusA1 =
      statusColIndex !== null ? `${columnIndexToLetter(statusColIndex)}${rowIndex}` : null;
    const currentActualResult = rowValues[targetColIndex] ?? '';
    const currentStatus =
      statusColIndex !== null ? (rowValues[statusColIndex] ?? '').trim() : '';

    setActualResultDraft({
      rowIndex,
      testId: getCellByRole(rowValues, columnMapping, 'testId'),
      description: getCellByRole(rowValues, columnMapping, 'description'),
      expectedResult: getCellByRole(rowValues, columnMapping, 'expectedResult'),
      currentActualResult,
      editedActualResult: currentActualResult,
      targetColIndex,
      targetA1,
      statusColIndex,
      statusA1,
      currentStatus,
      editedStatus: currentStatus || 'Pass',
      updateStatusToo: false,
      correctionNote: null,
    });
  };

  const handlePolishActualResultModal = async () => {
    if (!actualResultDraft) return;
    const res = await requestPolishActualResult({
      testId: actualResultDraft.testId,
      description: actualResultDraft.description,
      expectedResult: actualResultDraft.expectedResult,
      rawActualResult: actualResultDraft.editedActualResult,
    });

    setActualResultDraft((prev) =>
      prev
        ? {
            ...prev,
            editedActualResult: res.correctedActualResult || prev.editedActualResult,
            editedStatus: res.suggestedStatus || prev.editedStatus,
            updateStatusToo: prev.statusColIndex !== null,
            correctionNote: res.note
              ? `${res.note} (Suggested status: ${res.suggestedStatus})`
              : `Suggested status: ${res.suggestedStatus}`,
          }
        : null
    );
  };

  const handleCommitActualResult = () => {
    if (!activeSpreadsheet || !activeTabTitle || !actualResultDraft) return;
    const activeTabMeta = activeSpreadsheet.sheets.find((s) => s.title === activeTabTitle);
    if (!activeTabMeta) return;

    const draftSnapshot = actualResultDraft;
    const statusPayload =
      draftSnapshot.updateStatusToo && draftSnapshot.statusColIndex !== null
        ? { colIndex: draftSnapshot.statusColIndex, value: draftSnapshot.editedStatus }
        : null;

    if (isLocalExcelSpreadsheetId(activeSpreadsheet.spreadsheetId)) {
      const applyUpdate = (rows: string[][]) =>
        rows.map((row, idx) => {
          if (idx !== draftSnapshot.rowIndex - 1) return row;
          const copy = [...row];
          const maxIdx = Math.max(
            draftSnapshot.targetColIndex,
            statusPayload ? statusPayload.colIndex : 0
          );
          while (copy.length <= maxIdx) copy.push('');
          copy[draftSnapshot.targetColIndex] = draftSnapshot.editedActualResult;
          if (statusPayload) {
            copy[statusPayload.colIndex] = statusPayload.value;
          }
          return copy;
        });

      setSheetRows((prev) => applyUpdate(prev));
      setLocalExcelTabs((prev) =>
        prev ? { ...prev, [activeTabTitle]: applyUpdate(prev[activeTabTitle] || []) } : prev
      );
      setSyncedGreenCells((prev) => {
        const next = new Set(prev);
        next.add(`${activeTabTitle}!${draftSnapshot.targetA1}`);
        if (statusPayload && draftSnapshot.statusA1) {
          next.add(`${activeTabTitle}!${draftSnapshot.statusA1}`);
        }
        return next;
      });
      setActualResultDraft(null);
      pushToast(
        'success',
        `Updated Actual Result in ${activeTabTitle}!${draftSnapshot.targetA1}`,
        statusPayload ? `Status updated to "${statusPayload.value}" in local Excel sheet.` : 'Applied to your uploaded Excel sheet.'
      );
      return;
    }

    setWriteConfirm({
      title: `Save Actual Result to ${draftSnapshot.targetA1}?`,
      description: statusPayload && draftSnapshot.statusA1
        ? `This will update Actual Result (${draftSnapshot.targetA1}) and Status (${draftSnapshot.statusA1} → ${statusPayload.value}) on tab "${activeTabTitle}".`
        : `This will update Actual Result in cell ${draftSnapshot.targetA1} on tab "${activeTabTitle}".`,
      spreadsheetTitle: activeSpreadsheet.title,
      targetTab: activeTabTitle,
      targetSummary: statusPayload && draftSnapshot.statusA1
        ? `Cells ${draftSnapshot.targetA1} & ${draftSnapshot.statusA1}`
        : `Cell ${draftSnapshot.targetA1}`,
      formattingSummary: 'Green fill (#C6EFCE) · Text wrap',
      previewItems: [
        `Actual Result: ${draftSnapshot.editedActualResult || '(cleared)'}`,
        ...(statusPayload ? [`Status: ${statusPayload.value}`] : []),
      ],
      confirmLabel: `Save ${draftSnapshot.targetA1}`,
      onConfirm: async () => {
        const token = getAccessToken();
        if (!token) {
          const msg = 'Connect Google Sheets to save Actual Result.';
          setHasGoogleSheetsAccess(false);
          throw new WorkspaceAuthError(msg, 401);
        }

        try {
          await writeActualResultCell(
            token,
            activeSpreadsheet.spreadsheetId,
            activeTabMeta.sheetId,
            activeTabTitle,
            draftSnapshot.rowIndex,
            draftSnapshot.targetColIndex,
            draftSnapshot.editedActualResult,
            statusPayload
          );

          setSheetRows((prev) =>
            prev.map((row, idx) => {
              if (idx !== draftSnapshot.rowIndex - 1) return row;
              const copy = [...row];
              const maxIdx = Math.max(
                draftSnapshot.targetColIndex,
                statusPayload ? statusPayload.colIndex : 0
              );
              while (copy.length <= maxIdx) copy.push('');
              copy[draftSnapshot.targetColIndex] = draftSnapshot.editedActualResult;
              if (statusPayload) {
                copy[statusPayload.colIndex] = statusPayload.value;
              }
              return copy;
            })
          );

          setSyncedGreenCells((prev) => {
            const next = new Set(prev);
            next.add(`${activeTabTitle}!${draftSnapshot.targetA1}`);
            if (statusPayload && draftSnapshot.statusA1) {
              next.add(`${activeTabTitle}!${draftSnapshot.statusA1}`);
            }
            return next;
          });

          setActualResultDraft(null);
          pushToast(
            'success',
            `Saved Actual Result to ${activeTabTitle}!${draftSnapshot.targetA1}`,
            statusPayload ? `Status updated to "${statusPayload.value}".` : undefined
          );
        } catch (err) {
          if (err instanceof WorkspaceAuthError) {
            clearAccessToken();
            setHasGoogleSheetsAccess(false);
          }
          throw err;
        }
      },
    });
  };

  const handlePolishStagedActualResult = async (
    source: 'story' | 'dev' | 'media',
    tc: StagedStoryTestCase
  ) => {
    try {
      const res = await requestPolishActualResult({
        testId: tc.test_id,
        description: tc.description,
        expectedResult: tc.expected_result,
        rawActualResult: tc.actual_result,
      });

      if (source === 'story') {
        setStoryCases((prev) =>
          prev.map((item) =>
            item.localId === tc.localId
              ? { ...item, actual_result: res.correctedActualResult }
              : item
          )
        );
      } else if (source === 'dev') {
        setDevExplanation((prev) =>
          prev
            ? {
                ...prev,
                testCases: prev.testCases.map((item) =>
                  item.localId === tc.localId
                    ? { ...item, actual_result: res.correctedActualResult }
                    : item
                ),
              }
            : null
        );
      } else {
        setMediaResult((prev) =>
          prev
            ? {
                ...prev,
                testCases: prev.testCases.map((item) =>
                  item.localId === tc.localId
                    ? { ...item, actual_result: res.correctedActualResult }
                    : item
                ),
              }
            : null
        );
      }

      pushToast(
        'info',
        `Corrected Actual Result for ${tc.test_id}`,
        res.note ? `${res.note} (Suggested: ${res.suggestedStatus})` : undefined
      );
    } catch (err: any) {
      pushToast('error', 'Could not correct Actual Result', err?.message);
    }
  };

  // ================= FEATURE 6: DEVELOPER TEST CASE & DESCRIPTION EXPLAINER =================
  const handleExplainDevTestCase = async (params: {
    devTestCase: string;
    devDescription: string;
    moduleName: string;
    idPrefix: string;
    startNumber: number;
  }) => {
    setIsDevLoading(true);
    setDevError(null);
    try {
      const result = await requestExplainDevTestCase({
        ...params,
        existingHeaders: sheetRows[0] || [],
      });
      setDevExplanation(result);
      setIsMentorExpanded(true);
    } catch (err: any) {
      setDevError(err?.message || 'Failed to explain developer test case.');
    } finally {
      setIsDevLoading(false);
    }
  };

  const handleCommitDevCases = (
    destination: 'active' | 'new_tab' | 'new_sheet',
    customTabTitle: string,
    newSpreadsheetTitle?: string
  ) => {
    if (!devExplanation) return;
    commitStagedCasesToGoogleSheets({
      label: 'Developer Handoff',
      defaultTabTitle: 'Dev_Handoff_Test_Cases',
      cases: devExplanation.testCases,
      destination,
      customTabTitle,
      newSpreadsheetTitle,
    });
  };

  // ================= FEATURE 7 & 8: MEDIA QA (SCREENSHOT/VIDEO) & PLAYWRIGHT JS =================
  const handleAnalyzeMedia = async (params: {
    files: File[];
    moduleName: string;
    targetUrl: string;
    notes: string;
    idPrefix: string;
    startNumber: number;
  }) => {
    setIsMediaLoading(true);
    setMediaError(null);
    setSavedSpecPath(null);
    try {
      const result = await requestAnalyzeMedia({
        ...params,
        existingHeaders: sheetRows[0] || [],
      });
      const entryId = `upload-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const newEntry: SavedMediaUploadEntry = {
        id: entryId,
        uploadedAt: new Date().toISOString(),
        moduleName: params.moduleName.trim() || params.files[0]?.name || 'Uploaded Media QA',
        targetUrl: params.targetUrl,
        notes: params.notes,
        files: params.files.map((f) => ({ name: f.name, type: f.type, size: f.size })),
        result,
        savedSpecPath: null,
      };
      setMediaResult(result);
      setActiveMediaUploadId(entryId);
      setUploadedMediaHistory((prev) => [newEntry, ...prev].slice(0, 20));
      if (firebaseUser?.uid && firebaseUser.emailVerified) {
        void saveMediaUploadInFirestore(firebaseUser.uid, newEntry).catch(() => {});
      }
      setIsMentorExpanded(true);
      pushToast(
        'success',
        `Analyzed & saved ${params.files.length} file${params.files.length === 1 ? '' : 's'}`,
        `Created ${result.checks.length} QA checks, ${result.testCases.length} test cases, and a Playwright JS spec.`
      );
    } catch (err: any) {
      setMediaError(err?.message || 'Failed to analyze attached media.');
    } finally {
      setIsMediaLoading(false);
    }
  };

  const handleSelectSavedMediaUpload = (entry: SavedMediaUploadEntry) => {
    setMediaResult(entry.result);
    setActiveMediaUploadId(entry.id);
    setSavedSpecPath(entry.savedSpecPath);
    setWorkspaceView('sheets');
    setMentorTab('media');
    setIsMentorMinimized(false);
    setIsMentorExpanded(true);
  };

  const handleDeleteSavedMediaUpload = (id: string) => {
    setUploadedMediaHistory((prev) => {
      const next = prev.filter((item) => item.id !== id);
      if (activeMediaUploadId === id) {
        const fallback = next[0] || null;
        setActiveMediaUploadId(fallback?.id || null);
        setMediaResult(fallback?.result || null);
        setSavedSpecPath(fallback?.savedSpecPath || null);
      }
      return next;
    });
    if (firebaseUser?.uid && firebaseUser.emailVerified) {
      void deleteMediaUploadInFirestore(firebaseUser.uid, id).catch(() => {});
    }
    pushToast('info', 'Removed saved upload from history');
  };

  const handleRegeneratePlaywright = async (params: { moduleName: string; targetUrl: string }) => {
    if (!mediaResult || mediaResult.testCases.length === 0) return;
    setIsRegeneratingSpec(true);
    setSavedSpecPath(null);
    try {
      const selectedCases = mediaResult.testCases.filter((tc) => tc.selected);
      const list = selectedCases.length > 0 ? selectedCases : mediaResult.testCases;
      const res = await requestGeneratePlaywright({
        moduleName: params.moduleName,
        targetUrl: params.targetUrl,
        testCases: list,
      });
      setMediaResult((prev) =>
        prev
          ? {
              ...prev,
              suggestedFileName: res.suggestedFileName || prev.suggestedFileName,
              playwrightSpec: res.playwrightSpec || prev.playwrightSpec,
              futureScope: res.futureScope?.length ? res.futureScope : prev.futureScope,
            }
          : null
      );
      pushToast('info', 'Playwright + JS spec regenerated from your edited test cases');
    } catch (err: any) {
      pushToast('error', 'Could not regenerate Playwright spec', err?.message);
    } finally {
      setIsRegeneratingSpec(false);
    }
  };

  const handleSavePlaywrightSpec = async (fileName: string, code: string) => {
    try {
      const res = await requestSavePlaywrightSpec({ fileName, code });
      setSavedSpecPath(res.savedPath);
      pushToast('success', `Saved Playwright spec to ${res.savedPath}`, `Run: ${res.runCommand}`);
    } catch (err: any) {
      pushToast('error', 'Could not save Playwright spec', err?.message);
    }
  };

  const handleCommitMediaCases = (
    destination: 'active' | 'new_tab' | 'new_sheet',
    customTabTitle: string,
    newSpreadsheetTitle?: string
  ) => {
    if (!mediaResult) return;
    commitStagedCasesToGoogleSheets({
      label: 'Media QA',
      defaultTabTitle: 'Media_QA_Test_Cases',
      cases: mediaResult.testCases,
      destination,
      customTabTitle,
      newSpreadsheetTitle,
    });
  };

  if (isRestoringSession) {
    return (
      <div className="min-h-dvh bg-[#FAFAF9] flex items-center justify-center p-4">
        <div className="flex flex-col items-center gap-2.5 text-center">
          <div className="w-7 h-7 rounded-full border-2 border-[#3730A3] border-t-transparent animate-spin" />
          <p className="text-sm font-medium text-zinc-600">Restoring your QA workspace...</p>
        </div>
      </div>
    );
  }

  if (needsAuth) {
    return (
      <AuthGate
        onRegister={handleRegister}
        onLogin={handlePasswordLogin}
        onGoogleSignIn={(useHint) => void handleSignIn(useHint)}
        isSubmittingAuth={isSubmittingAuth}
        isSigningInGoogle={isSigningIn}
        error={authError}
        onClearError={() => setAuthError(null)}
      />
    );
  }

  const currentPageTitle =
    workspaceView === 'dashboard'
      ? 'Dashboard'
      : workspaceView === 'testsuites'
      ? 'Test Suites & Runs'
      : workspaceView === 'redmine'
      ? 'Redmine Issues'
      : workspaceView === 'ailab'
      ? 'AI Lab'
      : workspaceView === 'standards'
      ? 'QA Standards Hub'
      : workspaceView === 'docs'
      ? 'Manual Testing Docs'
      : workspaceView === 'users'
      ? 'Registered Users'
      : mentorTab === 'media'
      ? 'Media & E2E'
      : mentorTab === 'pwdocs'
      ? 'Playwright Docs'
      : mentorTab === 'agent'
      ? 'AI Agent'
      : 'Sheets QA';

  return (
    <div className="h-dvh flex bg-[#FAFAF9] text-[#18181B] overflow-hidden">
      <AppSidebar
        open={mobileMenuOpen}
        onClose={() => setMobileMenuOpen(false)}
        workspaceView={workspaceView}
        mentorTab={mentorTab}
        isMentorMinimized={isMentorMinimized}
        pendingRedmineCount={pendingRedmineIssues.length}
        isAdminUser={isAdminUser}
        userName={appUser?.name || ''}
        userEmail={appUser?.email || ''}
        onNavigate={({ view, mentorTab: nextMentorTab, openMentor }) => {
          setWorkspaceView(view);
          if (nextMentorTab) setMentorTab(nextMentorTab);
          if (openMentor) setIsMentorMinimized(false);
        }}
        onSignOut={handleSignOut}
      />

      <div className="flex-1 flex flex-col min-w-0 min-h-0 overflow-hidden">
      {/* Minimal Single-Row Header (48px mobile / 56px desktop) */}
      <header className="h-12 md:h-14 shrink-0 bg-white border-b border-stone-200 px-3 sm:px-5 flex items-center justify-between gap-3">
        {/* Left: Mobile drawer trigger + contextual sheets toggle + current page title */}
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            aria-label="Open navigation menu"
            className="lg:hidden min-h-[36px] min-w-[36px] inline-flex items-center justify-center text-zinc-600 hover:text-[#3730A3] rounded-md hover:bg-stone-100 transition-colors cursor-pointer shrink-0"
          >
            <Menu className="w-5 h-5" />
          </button>

          {workspaceView === 'sheets' && (
            <button
              type="button"
              onClick={() => setSidebarOpen((v) => !v)}
              title={sidebarOpen ? 'Hide sheets sidebar' : 'Show sheets sidebar'}
              aria-label={sidebarOpen ? 'Hide sheets sidebar' : 'Show sheets sidebar'}
              className="min-h-[36px] min-w-[36px] md:min-h-0 md:min-w-0 p-1.5 inline-flex items-center justify-center text-zinc-600 hover:text-[#3730A3] rounded-md hover:bg-stone-100 transition-colors cursor-pointer shrink-0"
            >
              <PanelLeft className="w-4 h-4" />
            </button>
          )}

          <span className="font-display text-sm md:text-[15px] font-semibold tracking-tight text-[#18181B] whitespace-nowrap truncate">
            {currentPageTitle}
          </span>

          {workspaceView === 'sheets' && activeSpreadsheet && (
            <>
              <span className="hidden md:inline text-stone-300 shrink-0">/</span>
              <span className="hidden md:inline text-xs font-medium text-zinc-600 truncate max-w-[200px]">
                {activeSpreadsheet.title}
              </span>
            </>
          )}

          {workspaceView === 'sheets' && activeTabTitle && (
            <>
              <span className="hidden xl:inline text-stone-300 shrink-0">/</span>
              <span className="hidden xl:inline text-xs font-mono text-zinc-500 truncate max-w-[140px]">
                {activeTabTitle}
              </span>
            </>
          )}
        </div>

        {/* Right: Contextual sheet actions + compact alert bell + mobile sign out */}
        <div className="flex items-center gap-2 shrink-0">
          {workspaceView === 'sheets' &&
            activeSpreadsheet &&
            !isLocalExcelSpreadsheetId(activeSpreadsheet.spreadsheetId) && (
            <>
              <button
                type="button"
                onClick={handleRefreshActiveTab}
                disabled={isLoadingSheet}
                title="Refresh active tab from Google Sheets"
                aria-label="Sync active Google Sheet tab"
                className="inline-flex items-center justify-center gap-1.5 min-h-[34px] px-2.5 py-1.5 text-xs font-medium text-zinc-700 bg-white border border-stone-200 rounded-md hover:bg-[#FAFAF9] transition-colors cursor-pointer disabled:opacity-40 whitespace-nowrap shrink-0"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isLoadingSheet ? 'animate-spin' : ''}`} />
                <span className="hidden sm:inline">Sync</span>
              </button>
              <a
                href={activeSpreadsheet.spreadsheetUrl}
                target="_blank"
                rel="noopener noreferrer"
                title="Open spreadsheet in Google Sheets"
                aria-label="Open spreadsheet in Google Sheets"
                className="hidden sm:inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-zinc-600 bg-white border border-stone-200 rounded-md hover:bg-[#FAFAF9] hover:text-[#3730A3] transition-colors whitespace-nowrap shrink-0"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span className="hidden xl:inline">Open</span>
              </a>
            </>
          )}

          {pendingRedmineIssues.length > 0 && (
            <button
              type="button"
              onClick={() => setShowPendingAlertModal(true)}
              title={`${pendingRedmineIssues.length} pending Redmine alert`}
              aria-label={`Open pending Redmine alerts (${pendingRedmineIssues.length})`}
              className="inline-flex items-center gap-1.5 min-h-[34px] px-2.5 py-1 text-xs font-semibold text-[#C2410C] bg-[#FFF7ED] border border-[#F97316]/30 rounded-md cursor-pointer shrink-0 whitespace-nowrap"
            >
              <BellRing className="w-3.5 h-3.5" />
              <span className="font-mono tabular-nums">{pendingRedmineIssues.length}</span>
            </button>
          )}

          <button
            type="button"
            onClick={handleSignOut}
            title="Sign out"
            aria-label="Sign out"
            className="lg:hidden inline-flex items-center justify-center min-h-[36px] min-w-[36px] p-1.5 text-zinc-600 hover:text-[#18181B] hover:bg-stone-100 rounded-md transition-colors cursor-pointer shrink-0"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Pending Redmine Alert Banner (compact single-row on mobile to respect 15% sticky budget) */}
      {pendingRedmineIssues.length > 0 && !pendingBannerDismissed && (
        <div className="px-3 sm:px-4 py-1.5 sm:py-2 bg-[#FFF7ED] border-b border-[#F97316]/25 flex items-center justify-between gap-2 sm:gap-3 text-xs text-[#18181B] shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <BellRing className="w-3.5 h-3.5 text-[#F97316] shrink-0" />
            <span className="truncate">
              <strong className="font-semibold text-[#F59E0B]">
                {pendingRedmineIssues.length} Pending Redmine{' '}
                {pendingRedmineIssues.length === 1 ? 'Issue' : 'Issues'}
              </strong>
              <span className="font-mono text-[#3730A3] font-semibold">
                {' '}({pendingRedmineIssues
                  .slice(0, 3)
                  .map((i) => i.issueKey)
                  .join(', ')}
                {pendingRedmineIssues.length > 3 ? ` +${pendingRedmineIssues.length - 3}` : ''})
              </span>
              <span className="hidden sm:inline">
                {' '}· Alert email:{' '}
                <span className="font-mono text-[#3730A3] font-medium">{alertEmail}</span>
                {smtpConfigured && autoEmailEnabled ? ' · Auto-mail active' : ''}
              </span>
            </span>
          </div>
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setWorkspaceView('redmine')}
              className="hidden sm:inline text-xs font-medium text-[#3730A3] hover:underline cursor-pointer whitespace-nowrap"
            >
              Open Redmine
            </button>
            <button
              type="button"
              onClick={() => setShowPendingAlertModal(true)}
              className="inline-flex items-center gap-1 px-2.5 sm:px-3 py-1 text-xs font-semibold text-white bg-[#F97316] rounded-md hover:bg-[#EA580C] transition-colors cursor-pointer whitespace-nowrap"
            >
              <Mail className="w-3 h-3" />
              <span className="sm:hidden">Alert</span>
              <span className="hidden sm:inline">Send Alert Mail</span>
            </button>
            <button
              type="button"
              onClick={() => setPendingBannerDismissed(true)}
              aria-label="Dismiss pending alert banner"
              className="p-1 text-zinc-400 hover:text-[#18181B] cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Non-destructive Re-Auth Banner (dismissible, preserves unsaved staged edits on token expiry) */}
      {reauthPrompt && (
        <div className="px-3 sm:px-4 py-2 bg-amber-50 border-b border-[#F59E0B]/30 flex items-center justify-between gap-3 text-xs text-amber-950 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <AlertCircle className="w-4 h-4 text-[#F59E0B] shrink-0" />
            <span className="truncate sm:whitespace-normal">{reauthPrompt}</span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void handleSignIn(false, true, true)}
              disabled={isSigningIn}
              className="px-3 py-1.5 text-xs font-semibold text-white bg-[#3730A3] rounded-md hover:bg-[#312E81] cursor-pointer whitespace-nowrap shrink-0"
            >
              {isSigningIn ? 'Connecting...' : 'Connect Google'}
            </button>
            <button
              type="button"
              onClick={() => setReauthPrompt(null)}
              aria-label="Dismiss Google Sheets notice"
              className="p-1 text-amber-800/70 hover:text-amber-950 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Main Workspace Switcher: Dynamic Dashboard | Redmine Tracker | Sheets QA 3-Pane */}
      {workspaceView === 'dashboard' && (
        <DashboardView
          issues={redmineIssues}
          isLoadingIssues={isLoadingRedmine}
          alertEmail={alertEmail}
          autoEmailEnabled={autoEmailEnabled}
          smtpConfigured={smtpConfigured}
          lastAlertSentAt={lastAlertSentAt}
          activeSpreadsheet={activeSpreadsheet}
          activeTabTitle={activeTabTitle}
          sheetRows={sheetRows}
          columnMapping={columnMapping}
          onQuickUpdateIssue={(id, patch) => handleUpdateRedmineIssue(id, patch)}
          onUpdateAlertSettings={handleUpdateAlertSettings}
          onOpenRedmine={() => setWorkspaceView('redmine')}
          onOpenSheets={() => setWorkspaceView('sheets')}
          onOpenPendingAlert={() => setShowPendingAlertModal(true)}
          savedMediaUploads={uploadedMediaHistory}
          savedStoryCaseCount={storyCases.length}
          savedSuggestionCount={stagedSuggestions.length}
          savedDevCaseCount={devExplanation?.testCases.length ?? 0}
          onOpenSavedMedia={handleSelectSavedMediaUpload}
          onOpenMentorTab={(tab) => {
            setWorkspaceView('sheets');
            setMentorTab(tab);
            setIsMentorMinimized(false);
          }}
          testSuiteSummary={testSuiteSummary}
          onOpenTestSuites={() => setWorkspaceView('testsuites')}
        />
      )}

      {workspaceView === 'testsuites' && (
        <TestSuitesView
          firebaseUid={firebaseCloudUid}
          isAdminUser={isAdminUser}
          userName={
            appUser?.name || firebaseUser?.displayName || appUser?.email?.split('@')[0] || 'QA Tester'
          }
          activeSpreadsheet={activeSpreadsheet}
          activeTabTitle={activeTabTitle}
          activeSheetRows={sheetRows}
          onSummaryChange={setTestSuiteSummary}
        />
      )}

      {workspaceView === 'redmine' && (
        <RedmineTrackerView
          issues={redmineIssues}
          isLoading={isLoadingRedmine}
          alertEmail={alertEmail}
          onAddIssue={handleAddRedmineIssue}
          onUpdateIssue={handleUpdateRedmineIssue}
          onDeleteIssue={handleDeleteRedmineIssue}
          onOpenPendingAlert={() => setShowPendingAlertModal(true)}
          onOpenDashboard={() => setWorkspaceView('dashboard')}
        />
      )}

      {workspaceView === 'users' && isAdminUser && (
        <UsersTableView
          users={registeredUsers}
          isLoading={isLoadingUsers}
          error={usersLoadError}
          currentUserEmail={appUser?.email || firebaseUser?.email || ADMIN_EMAIL}
          onRefresh={() => void loadRegisteredUsers()}
        />
      )}

      {workspaceView === 'ailab' && (
        <AILabWorkspace
          firebaseUid={firebaseCloudUid}
          initialTab={aiLabTab}
          onSendToQAAgent={(question) => {
            setAgentPrefill({
              text: question,
              scope: 'all',
              autoSend: false,
              nonce: Date.now(),
            });
            setWorkspaceView('sheets');
            setMentorTab('agent');
            setIsMentorMinimized(false);
          }}
        />
      )}

      {workspaceView === 'standards' && (
        <QAStandardsHub
          firebaseUid={firebaseCloudUid}
          isAdmin={isAdminUser}
          currentUserName={
            appUser?.name || firebaseUser?.displayName || appUser?.email?.split('@')[0] || 'QA Tester'
          }
        />
      )}

      {workspaceView === 'docs' && <ManualDocsView />}

      {workspaceView === 'sheets' && (
      <div className="flex-1 flex min-h-0 overflow-hidden relative">
        {sidebarOpen && (
          <>
            <div
              className="fixed inset-0 z-30 bg-zinc-950/40 lg:hidden"
              onClick={() => setSidebarOpen(false)}
              aria-hidden="true"
            />
            <Sidebar
              recentSheets={recentSheets}
              isLoadingRecent={isLoadingRecent}
              recentSearch={recentSearch}
              onRecentSearchChange={setRecentSearch}
              onRefreshRecent={() => void loadRecent(recentSearch)}
              onOpenSpreadsheetId={(id) => {
                void handleOpenSpreadsheet(id);
                if (window.innerWidth < 1024) setSidebarOpen(false);
              }}
              activeSpreadsheet={activeSpreadsheet}
              activeTabTitle={activeTabTitle}
              onSelectTab={(tab) => {
                if (activeSpreadsheet) {
                  void loadTabData(activeSpreadsheet.spreadsheetId, tab);
                  if (window.innerWidth < 1024) setSidebarOpen(false);
                }
              }}
              headers={sheetRows[0] || []}
              columnMapping={columnMapping}
              onUpdateColumnMapping={handleUpdateColumnMapping}
              onResetColumnMapping={handleResetColumnMapping}
              urlError={urlError}
              hasGoogleSheetsAccess={hasGoogleSheetsAccess}
              onConnectGoogleSheets={() => void handleSignIn(false, true)}
              isConnectingGoogle={isSigningIn}
              onUploadExcelFile={(file) => {
                void handleUploadLocalExcel(file);
                if (window.innerWidth < 1024) setSidebarOpen(false);
              }}
              onCloseMobile={() => setSidebarOpen(false)}
            />
          </>
        )}

        <TestCaseGrid
          sheetTitle={activeTabTitle}
          rows={sheetRows}
          isLoading={isLoadingSheet}
          columnMapping={columnMapping}
          selectedRows={selectedRows}
          activeRowIndex={activeRowIndex}
          syncedGreenCells={syncedGreenCells}
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          statusFilter={statusFilter}
          onStatusFilterChange={setStatusFilter}
          onToggleRowSelect={handleToggleRowSelect}
          onToggleSelectAllVisible={handleToggleSelectAllVisible}
          onSetActiveRow={(idx) => setActiveRowIndex(idx)}
          onTriggerReview={() => void handleRunReview()}
          onTriggerFillTestData={() => void handleRunFillTestData()}
          onEditActualResult={(rowIdx) => handleOpenActualResultEditor(rowIdx)}
          onTriggerSuggest={() => void handleRunSuggest()}
          onOpenUserStory={() => {
            setMentorTab('story');
            setIsMentorMinimized(false);
          }}
          onAskAgentAboutSheet={() => {
            const selectedNums = Array.from(selectedRows).sort((a, b) => a - b);
            const prompt =
              selectedNums.length > 0
                ? `I have a doubt about Row${selectedNums.length === 1 ? '' : 's'} ${selectedNums.join(', ')} in my sheet "${activeTabTitle || activeSpreadsheet?.title || 'Sheet'}": please explain the test case(s), point out any gaps in steps/test data/expected result, and suggest improvements.`
                : activeRowIndex !== null
                ? `I have a doubt about Row ${activeRowIndex} in my sheet "${activeTabTitle || activeSpreadsheet?.title || 'Sheet'}": please explain this test case, check its steps/test data/expected result, and suggest improvements.`
                : `I have a doubt about my sheet "${activeTabTitle || activeSpreadsheet?.title || 'Sheet'}": please summarize key test coverage gaps and help me clarify any unclear rows.`;
            setAgentPrefill({
              text: prompt,
              scope: 'imported',
              autoSend: false,
              nonce: Date.now(),
            });
            setMentorTab('agent');
            setIsMentorMinimized(false);
          }}
          onAskAgentAboutGeneratedCase={(tc) => {
            setAgentPrefill({
              text: `I have a doubt about generated test case ${tc.test_id || 'this case'} ("${tc.description}"): please explain the steps, test data, expected result, and suggest improvements.`,
              scope: 'generated',
              autoSend: false,
              nonce: Date.now(),
            });
            setMentorTab('agent');
            setIsMentorMinimized(false);
          }}
          onOpenSheetsSidebar={() => setSidebarOpen(true)}
          onUploadExcelFile={(file) => void handleUploadLocalExcel(file)}
          generatedStoryCases={storyCases}
          isBusyAction={
            isReviewLoading ||
            isSuggestLoading ||
            isFillLoading ||
            isStoryLoading ||
            isDevLoading ||
            isMediaLoading
          }
        />

        <MentorPanel
          activeTab={mentorTab}
          onTabChange={setMentorTab}
          isExpanded={isMentorExpanded}
          onToggleExpand={() => setIsMentorExpanded((v) => !v)}
          isMinimized={isMentorMinimized}
          onToggleMinimize={() => setIsMentorMinimized((v) => !v)}
          onOpenSidebar={() => setSidebarOpen(true)}
          activeSheetTitle={activeTabTitle}
          selectedRowCount={selectedRows.size}
          activeRowIndex={activeRowIndex}
          reviewResult={reviewResult}
          isReviewLoading={isReviewLoading}
          reviewError={reviewError}
          onRunReview={() => void handleRunReview()}
          stagedSuggestions={stagedSuggestions}
          suggestCoverageSummary={suggestCoverageSummary}
          existingRowCount={Math.max(0, sheetRows.length - 1)}
          isSuggestLoading={isSuggestLoading}
          suggestError={suggestError}
          onRunSuggest={() => void handleRunSuggest()}
          onUpdateSuggestion={(localId, patch) =>
            setStagedSuggestions((prev) =>
              prev.map((item) => (item.localId === localId ? { ...item, ...patch } : item))
            )
          }
          onRemoveSuggestion={(localId) =>
            setStagedSuggestions((prev) => prev.filter((item) => item.localId !== localId))
          }
          onAddBlankSuggestion={() =>
            setStagedSuggestions((prev) => [
              ...prev,
              {
                localId: `sugg-custom-${Date.now()}`,
                selected: true,
                case_type: 'negative',
                section: '',
                description: 'Verify that ',
                procedure: '1. ',
                test_data: '',
                expected_result: '',
                qa_mentor_tip: '',
              },
            ])
          }
          onToggleAllSuggestions={(selected) =>
            setStagedSuggestions((prev) => prev.map((item) => ({ ...item, selected })))
          }
          onCommitSuggestions={handleCommitSuggestions}
          fillDraft={fillDraft}
          isFillLoading={isFillLoading}
          fillError={fillError}
          onRunFillTestData={() => void handleRunFillTestData()}
          onUpdateFillDraftText={(text) =>
            setFillDraft((prev) => (prev ? { ...prev, generatedTestData: text } : null))
          }
          onCommitFillTestData={handleCommitFillTestData}
          storyCases={storyCases}
          storyAnalysis={storyAnalysis}
          storyTraceability={storyTraceability}
          storyUniqueness={storyUniqueness}
          isStoryLoading={isStoryLoading}
          storyError={storyError}
          isStorySuggesting={isStorySuggesting}
          storySuggestionNote={storySuggestionNote}
          defaultIdPrefix={inferredPattern.prefix}
          defaultStartNumber={inferredPattern.nextNumber}
          onGenerateFromStory={(params) => void handleGenerateFromStory(params)}
          onApplyStorySuggestion={(params) => void handleApplyStorySuggestion(params)}
          onUpdateStoryCase={(localId, patch) =>
            setStoryCases((prev) =>
              prev.map((item) => (item.localId === localId ? { ...item, ...patch } : item))
            )
          }
          onRemoveStoryCase={(localId) =>
            setStoryCases((prev) => prev.filter((item) => item.localId !== localId))
          }
          onAddBlankStoryCase={() =>
            setStoryCases((prev) => [
              ...prev,
              {
                localId: `story-custom-${Date.now()}`,
                selected: true,
                test_id: `${inferredPattern.prefix}${String(inferredPattern.nextNumber + prev.length).padStart(3, '0')}`,
                section: '',
                description: 'Verify that ',
                procedure: '1. ',
                test_data: '',
                expected_result: '',
                actual_result: '',
                category: 'Basic Functionality',
                priority: 'Medium',
                qa_mentor_tip: '',
              },
            ])
          }
          onToggleAllStoryCases={(selected) =>
            setStoryCases((prev) => prev.map((item) => ({ ...item, selected })))
          }
          onCommitStoryCases={handleCommitStoryCases}
          onPolishStagedActualResult={handlePolishStagedActualResult}
          devExplanation={devExplanation}
          isDevLoading={isDevLoading}
          devError={devError}
          onExplainDevTestCase={(params) => void handleExplainDevTestCase(params)}
          onUpdateDevCase={(localId, patch) =>
            setDevExplanation((prev) =>
              prev
                ? {
                    ...prev,
                    testCases: prev.testCases.map((item) =>
                      item.localId === localId ? { ...item, ...patch } : item
                    ),
                  }
                : null
            )
          }
          onRemoveDevCase={(localId) =>
            setDevExplanation((prev) =>
              prev
                ? {
                    ...prev,
                    testCases: prev.testCases.filter((item) => item.localId !== localId),
                  }
                : null
            )
          }
          onAddBlankDevCase={() =>
            setDevExplanation((prev) =>
              prev
                ? {
                    ...prev,
                    testCases: [
                      ...prev.testCases,
                      {
                        localId: `dev-custom-${Date.now()}`,
                        selected: true,
                        test_id: `${inferredPattern.prefix}${String(inferredPattern.nextNumber + prev.testCases.length).padStart(3, '0')}`,
                        section: '',
                        description: 'Verify that ',
                        procedure: '1. ',
                        test_data: '',
                        expected_result: '',
                        actual_result: '',
                        category: 'Basic Functionality',
                        priority: 'Medium',
                        qa_mentor_tip: '',
                      },
                    ],
                  }
                : null
            )
          }
          onToggleAllDevCases={(selected) =>
            setDevExplanation((prev) =>
              prev
                ? {
                    ...prev,
                    testCases: prev.testCases.map((item) => ({ ...item, selected })),
                  }
                : null
            )
          }
          onCommitDevCases={handleCommitDevCases}
          mediaResult={mediaResult}
          isMediaLoading={isMediaLoading}
          mediaError={mediaError}
          isRegeneratingSpec={isRegeneratingSpec}
          savedSpecPath={savedSpecPath}
          onAnalyzeMedia={(params) => void handleAnalyzeMedia(params)}
          onUpdateMediaCase={(localId, patch) =>
            setMediaResult((prev) =>
              prev
                ? {
                    ...prev,
                    testCases: prev.testCases.map((item) =>
                      item.localId === localId ? { ...item, ...patch } : item
                    ),
                  }
                : null
            )
          }
          onRemoveMediaCase={(localId) =>
            setMediaResult((prev) =>
              prev
                ? {
                    ...prev,
                    testCases: prev.testCases.filter((item) => item.localId !== localId),
                  }
                : null
            )
          }
          onAddBlankMediaCase={() =>
            setMediaResult((prev) =>
              prev
                ? {
                    ...prev,
                    testCases: [
                      ...prev.testCases,
                      {
                        localId: `media-custom-${Date.now()}`,
                        selected: true,
                        test_id: `${inferredPattern.prefix}${String(inferredPattern.nextNumber + prev.testCases.length).padStart(3, '0')}`,
                        section: '',
                        description: 'Verify that ',
                        procedure: '1. ',
                        test_data: '',
                        expected_result: '',
                        actual_result: '',
                        category: 'UI Check',
                        priority: 'Medium',
                        qa_mentor_tip: '',
                      },
                    ],
                  }
                : null
            )
          }
          onToggleAllMediaCases={(selected) =>
            setMediaResult((prev) =>
              prev
                ? {
                    ...prev,
                    testCases: prev.testCases.map((item) => ({ ...item, selected })),
                  }
                : null
            )
          }
          onCommitMediaCases={handleCommitMediaCases}
          onUpdatePlaywrightSpec={(code, fileName) =>
            setMediaResult((prev) =>
              prev
                ? {
                    ...prev,
                    playwrightSpec: code,
                    suggestedFileName: fileName !== undefined ? fileName : prev.suggestedFileName,
                  }
                : null
            )
          }
          onRegeneratePlaywright={(params) => void handleRegeneratePlaywright(params)}
          onSavePlaywrightSpec={handleSavePlaywrightSpec}
          uploadedMediaHistory={uploadedMediaHistory}
          activeMediaUploadId={activeMediaUploadId}
          onSelectSavedUpload={handleSelectSavedMediaUpload}
          onDeleteSavedUpload={handleDeleteSavedMediaUpload}
          agentMessages={agentMessages}
          onAgentMessagesChange={setAgentMessages}
          agentWorkspaceContext={agentWorkspaceContext}
          agentPrefill={agentPrefill}
          onConsumeAgentPrefill={() => setAgentPrefill(null)}
          onAskAgentFromDocs={(prompt, docTitle, docUrl) => {
            setAgentDocContext({ title: docTitle || null, url: docUrl || null });
            setAgentPrefill({ text: prompt, scope: 'playwright', nonce: Date.now() });
            setMentorTab('agent');
            setIsMentorMinimized(false);
          }}
          onAskAgentAboutCase={(prompt, scope = 'generated', autoSend = false) => {
            setAgentPrefill({
              text: prompt,
              scope,
              autoSend,
              nonce: Date.now(),
            });
            setMentorTab('agent');
            setIsMentorMinimized(false);
          }}
        />
      </div>
      )}

      {/* Mobile Bottom Navigation Bar (thumb-zone ergonomics, <md only) */}
      <nav
        aria-label="Mobile workspace navigation"
        className="md:hidden shrink-0 bg-white/95 backdrop-blur-md border-t border-stone-200 grid grid-cols-5 h-[54px] pb-[env(safe-area-inset-bottom)] z-20"
      >
        <button
          type="button"
          onClick={() => setWorkspaceView('dashboard')}
          className={`flex flex-col items-center justify-center gap-0.5 min-h-[44px] text-[10px] font-medium transition-colors cursor-pointer ${
            workspaceView === 'dashboard' ? 'text-[#3730A3] font-semibold' : 'text-zinc-500'
          }`}
        >
          <LayoutDashboard className="w-[18px] h-[18px]" />
          <span>Dashboard</span>
        </button>

        <button
          type="button"
          onClick={() => setWorkspaceView('redmine')}
          className={`relative flex flex-col items-center justify-center gap-0.5 min-h-[44px] text-[10px] font-medium transition-colors cursor-pointer ${
            workspaceView === 'redmine' ? 'text-[#3730A3] font-semibold' : 'text-zinc-500'
          }`}
        >
          <div className="relative">
            <ListChecks className="w-[18px] h-[18px]" />
            {pendingRedmineIssues.length > 0 && (
              <span className="absolute -top-1 -right-2.5 min-w-[15px] h-[15px] px-1 rounded-full bg-[#F97316] text-white font-mono text-[9px] font-semibold leading-[15px] text-center tabular-nums">
                {pendingRedmineIssues.length}
              </span>
            )}
          </div>
          <span>Redmine</span>
        </button>

        <button
          type="button"
          onClick={() => {
            setWorkspaceView('sheets');
            setIsMentorMinimized(true);
          }}
          className={`flex flex-col items-center justify-center gap-0.5 min-h-[44px] text-[10px] font-medium transition-colors cursor-pointer ${
            workspaceView === 'sheets' && isMentorMinimized
              ? 'text-[#3730A3] font-semibold'
              : 'text-zinc-500'
          }`}
        >
          <Table2 className="w-[18px] h-[18px]" />
          <span>Sheets</span>
        </button>

        <button
          type="button"
          onClick={() => setWorkspaceView('standards')}
          className={`flex flex-col items-center justify-center gap-0.5 min-h-[44px] text-[10px] font-medium transition-colors cursor-pointer ${
            workspaceView === 'standards' ? 'text-[#3730A3] font-semibold' : 'text-zinc-500'
          }`}
        >
          <ClipboardCheck className="w-[18px] h-[18px]" />
          <span>QA Hub</span>
        </button>

        <button
          type="button"
          onClick={() => setWorkspaceView('testsuites')}
          className={`flex flex-col items-center justify-center gap-0.5 min-h-[44px] text-[10px] font-medium transition-colors cursor-pointer ${
            workspaceView === 'testsuites' ? 'text-[#3730A3] font-semibold' : 'text-zinc-500'
          }`}
        >
          <ClipboardList className="w-[18px] h-[18px]" />
          <span>Suites</span>
        </button>
      </nav>
      </div>

      {/* Pending Redmine App-Open Alert & Email Modal */}
      <PendingAlertModal
        isOpen={showPendingAlertModal}
        pendingIssues={pendingRedmineIssues}
        alertEmail={alertEmail}
        autoEmailEnabled={autoEmailEnabled}
        smtpConfigured={smtpConfigured}
        lastAlertSentAt={lastAlertSentAt}
        onSendAlertEmail={handleSendPendingAlertEmail}
        onGoToRedmine={() => setWorkspaceView('redmine')}
        onClose={() => setShowPendingAlertModal(false)}
      />

      {/* Actual Result Entry & AI Correction Modal */}
      <ActualResultModal
        draft={actualResultDraft}
        sheetTitle={activeTabTitle}
        onChange={(patch) =>
          setActualResultDraft((prev) => (prev ? { ...prev, ...patch } : null))
        }
        onPolishWithAI={handlePolishActualResultModal}
        onSaveToSheet={handleCommitActualResult}
        onClose={() => setActualResultDraft(null)}
      />

      {/* Mandatory Write Confirmation Modal */}
      <WriteConfirmModal
        payload={writeConfirm}
        onClose={() => setWriteConfirm(null)}
        hasGoogleSheetsAccess={hasGoogleSheetsAccess}
        onReconnect={(forceConsent) => handleSignIn(false, true, Boolean(forceConsent))}
        isReconnecting={isSigningIn}
      />

      {/* Toast Notifications */}
      {toasts.length > 0 && (
        <div
          aria-live="polite"
          className="fixed left-3 right-3 bottom-16 md:left-auto md:right-4 md:bottom-4 z-50 flex flex-col gap-2 md:max-w-sm"
        >
          {toasts.map((t) => (
            <div
              key={t.id}
              className={`px-4 py-3 rounded-lg border shadow-md bg-white flex items-start gap-2.5 text-xs ${
                t.tone === 'error'
                  ? 'border-[#EF4444]/35 text-[#18181B]'
                  : t.tone === 'success'
                  ? 'border-[#10B981]/35 text-[#18181B]'
                  : 'border-stone-200 text-[#18181B]'
              }`}
            >
              {t.tone === 'error' ? (
                <AlertCircle className="w-4 h-4 text-[#EF4444] shrink-0 mt-0.5" />
              ) : (
                <CheckCircle2
                  className={`w-4 h-4 shrink-0 mt-0.5 ${
                    t.tone === 'success' ? 'text-[#10B981]' : 'text-[#3730A3]'
                  }`}
                />
              )}
              <div className="flex-1 min-w-0">
                <p className="font-medium">{t.title}</p>
                {t.detail && <p className="text-zinc-600 mt-0.5">{t.detail}</p>}
                {t.actionUrl && t.actionLabel && (
                  <a
                    href={t.actionUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 mt-1.5 text-[11px] font-medium text-[#3730A3] hover:text-[#312E81] underline"
                  >
                    <span>{t.actionLabel}</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </div>
              <button
                type="button"
                onClick={() => setToasts((prev) => prev.filter((item) => item.id !== t.id))}
                aria-label="Dismiss notification"
                className="text-zinc-400 hover:text-[#18181B] cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
