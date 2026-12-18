import type { SavedUserWorkspaceState } from '../types/qa';
import { getAuthHeaders } from './appAuth';

export const EMPTY_WORKSPACE_STATE: SavedUserWorkspaceState = {
  workspaceView: 'dashboard',
  mentorTab: 'review',
  reviewResult: null,
  stagedSuggestions: [],
  suggestCoverageSummary: null,
  storyCases: [],
  storySuggestionNote: null,
  devExplanation: null,
  mediaResult: null,
  savedSpecPath: null,
  uploadedMediaHistory: [],
  lastSpreadsheetId: null,
  lastSpreadsheetTitle: null,
  lastTabTitle: null,
  updatedAt: null,
};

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
    throw new Error(data?.error || `Workspace request failed (${res.status})`);
  }
  if (!data || typeof data !== 'object') {
    throw new Error('Unexpected workspace response from server.');
  }
  return data as T;
}

export async function fetchUserWorkspaceState(): Promise<SavedUserWorkspaceState> {
  const res = await fetch('/api/workspace/state', {
    method: 'GET',
    credentials: 'include',
    headers: { ...getAuthHeaders() },
  });
  const data = await parseJsonResponse<{ state: SavedUserWorkspaceState }>(res);
  return {
    ...EMPTY_WORKSPACE_STATE,
    ...(data.state || {}),
  };
}

export async function saveUserWorkspaceState(
  state: Partial<SavedUserWorkspaceState>
): Promise<SavedUserWorkspaceState> {
  const res = await fetch('/api/workspace/state', {
    method: 'PUT',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
    body: JSON.stringify({ state }),
  });
  const data = await parseJsonResponse<{ state: SavedUserWorkspaceState }>(res);
  return {
    ...EMPTY_WORKSPACE_STATE,
    ...(data.state || {}),
  };
}
