import type {
  RedmineAlertEmailResult,
  RedmineIssue,
  RedmineMutationResponse,
  RedminePriority,
  RedmineStatus,
  RedmineStorePayload,
} from '../types/qa';
import { getAuthHeaders } from './appAuth';

export const DEFAULT_ALERT_EMAIL = 'tcjishnuprasad@gmail.com';

function normalizeRedmineIssue(raw: unknown): RedmineIssue | null {
  if (!raw || typeof raw !== 'object') return null;
  const item = raw as Partial<RedmineIssue>;
  if (!item.id) return null;
  const status: RedmineStatus = item.status === 'complete' ? 'complete' : 'pending';
  const percentage =
    typeof item.percentage === 'number' && Number.isFinite(item.percentage)
      ? Math.max(0, Math.min(100, Math.round(item.percentage)))
      : status === 'complete'
      ? 100
      : 0;
  return {
    id: String(item.id),
    issueKey: String(item.issueKey || '#RM-001'),
    title: String(item.title || 'Assigned Redmine Issue'),
    url: String(item.url || ''),
    status,
    percentage,
    priority:
      item.priority === 'High' || item.priority === 'Low' || item.priority === 'Medium'
        ? item.priority
        : 'Medium',
    dueDate: String(item.dueDate || ''),
    notes: String(item.notes || ''),
    createdAt: String(item.createdAt || new Date().toISOString()),
    updatedAt: String(item.updatedAt || new Date().toISOString()),
    completedAt: typeof item.completedAt === 'string' ? item.completedAt : null,
  };
}

function sanitizeRedmineIssues(raw: unknown): RedmineIssue[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((item) => normalizeRedmineIssue(item))
    .filter((item): item is RedmineIssue => item !== null);
}

async function parseJsonResponse<T>(res: Response): Promise<T> {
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
    throw new Error('Unexpected server response. Please refresh the page and try again.');
  }
  return data as T;
}

export async function fetchRedmineStore(): Promise<RedmineStorePayload> {
  const res = await fetch('/api/redmine/issues', {
    credentials: 'include',
    headers: { ...getAuthHeaders() },
  });
  const data = await parseJsonResponse<Partial<RedmineStorePayload>>(res);
  return {
    issues: sanitizeRedmineIssues(data.issues),
    alertEmail: data.alertEmail || DEFAULT_ALERT_EMAIL,
    autoEmailEnabled: typeof data.autoEmailEnabled === 'boolean' ? data.autoEmailEnabled : true,
    lastAlertSentAt: typeof data.lastAlertSentAt === 'string' ? data.lastAlertSentAt : null,
    smtpConfigured: Boolean(data.smtpConfigured),
  };
}

export async function createRedmineIssue(payload: {
  url: string;
  title: string;
  issueKey?: string;
  status: RedmineStatus;
  percentage: number;
  priority: RedminePriority;
  dueDate?: string;
  notes?: string;
}): Promise<RedmineMutationResponse> {
  const res = await fetch('/api/redmine/issues', {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
    body: JSON.stringify(payload),
  });
  const data = await parseJsonResponse<Partial<RedmineMutationResponse>>(res);
  const issues = sanitizeRedmineIssues(data.issues);
  const issue = normalizeRedmineIssue(data.issue) ?? issues[0];
  if (!issue) {
    throw new Error('Could not save Redmine issue. Please refresh and try again.');
  }
  return {
    issue,
    issues: issues.length > 0 ? issues : [issue],
    autoEmailAlert: data.autoEmailAlert ?? null,
  };
}

export async function updateRedmineIssue(
  id: string,
  patch: Partial<{
    url: string;
    title: string;
    issueKey: string;
    status: RedmineStatus;
    percentage: number;
    priority: RedminePriority;
    dueDate: string;
    notes: string;
  }>
): Promise<RedmineMutationResponse> {
  const res = await fetch(`/api/redmine/issues/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
    body: JSON.stringify(patch),
  });
  const data = await parseJsonResponse<Partial<RedmineMutationResponse>>(res);
  const issues = sanitizeRedmineIssues(data.issues);
  const issue = normalizeRedmineIssue(data.issue) ?? issues.find((item) => item.id === id);
  if (!issue) {
    throw new Error('Could not update Redmine issue. Please refresh and try again.');
  }
  return {
    issue,
    issues,
    autoEmailAlert: data.autoEmailAlert ?? null,
  };
}

export async function deleteRedmineIssue(
  id: string
): Promise<{ ok: boolean; issues: RedmineIssue[] }> {
  const res = await fetch(`/api/redmine/issues/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    credentials: 'include',
    headers: { ...getAuthHeaders() },
  });
  const data = await parseJsonResponse<{ ok?: boolean; issues?: unknown }>(res);
  return {
    ok: Boolean(data.ok ?? true),
    issues: sanitizeRedmineIssues(data.issues),
  };
}

export async function updateRedmineAlertSettings(payload: {
  alertEmail?: string;
  autoEmailEnabled?: boolean;
}): Promise<{
  alertEmail: string;
  autoEmailEnabled: boolean;
  smtpConfigured: boolean;
}> {
  const res = await fetch('/api/redmine/settings', {
    method: 'PATCH',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
    body: JSON.stringify(payload),
  });
  return parseJsonResponse(res);
}

export async function sendPendingRedmineAlertEmail(params?: {
  recipient?: string;
  issues?: RedmineIssue[];
  auto?: boolean;
}): Promise<RedmineAlertEmailResult> {
  const res = await fetch('/api/redmine/alert-email', {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
    body: JSON.stringify({
      recipient: params?.recipient || DEFAULT_ALERT_EMAIL,
      issues: params?.issues,
      auto: Boolean(params?.auto),
    }),
  });
  return parseJsonResponse<RedmineAlertEmailResult>(res);
}
