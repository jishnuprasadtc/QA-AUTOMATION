import 'dotenv/config';
import express from 'express';
import JSZip from 'jszip';
import multer from 'multer';
import nodemailer from 'nodemailer';
import * as XLSX from 'xlsx';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import { attachLiveWebSockets, registerAiLabRoutes } from './src/server/aiLabRoutes.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PRIMARY_MODEL = 'gemini-4-hydrogen';
const FALLBACK_MODEL = 'gemini-3.5-flash-lite';
const MODEL_NAME = PRIMARY_MODEL;
const PORT = Number(process.env.PORT || 3000);

function getGenAIClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured on the server. Please check your Settings > Secrets panel.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

// Dedicated module-scope v1beta client for Gemini 3.8 TTS (speechMetadata & speechConfig require v1beta)
const ttsAi = process.env.GEMINI_API_KEY
  ? new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY,
      apiVersion: 'v1beta',
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    })
  : null;

function extractErrorDetails(err: any): { status: number; message: string; codeText: string } {
  let status = typeof err?.status === 'number' ? err.status : typeof err?.statusCode === 'number' ? err.statusCode : 500;
  let message = typeof err?.message === 'string' ? err.message : 'Unexpected error communicating with Gemini.';
  let codeText = '';

  // Unwrap nested JSON error bodies returned by @google/genai ApiError
  const trimmed = message.trim();
  if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
    try {
      const parsed = JSON.parse(trimmed);
      const inner = parsed?.error ?? parsed;
      if (typeof inner?.code === 'number') status = inner.code;
      if (typeof inner?.message === 'string' && inner.message.trim()) {
        message = inner.message.trim();
      }
      if (typeof inner?.status === 'string') {
        codeText = inner.status;
      }
    } catch {
      // keep raw message
    }
  }

  return { status, message, codeText };
}

function isRetryableGeminiError(err: any): boolean {
  const { status, message, codeText } = extractErrorDetails(err);
  const haystack = `${message} ${codeText}`.toLowerCase();
  return (
    status === 429 ||
    status === 500 ||
    status === 502 ||
    status === 503 ||
    status === 504 ||
    haystack.includes('unavailable') ||
    haystack.includes('high demand') ||
    haystack.includes('overloaded') ||
    haystack.includes('resource_exhausted') ||
    haystack.includes('fetch failed') ||
    haystack.includes('econnreset') ||
    haystack.includes('etimedout')
  );
}

function shouldFallbackModel(err: any): boolean {
  const { status, message, codeText } = extractErrorDetails(err);
  const haystack = `${message} ${codeText}`.toLowerCase();
  return (
    status === 503 ||
    status === 500 ||
    status === 502 ||
    status === 504 ||
    status === 429 ||
    haystack.includes('unavailable') ||
    haystack.includes('high demand') ||
    haystack.includes('overloaded') ||
    haystack.includes('deadline')
  );
}

function isQuotaExceededError(err: any): boolean {
  const { status, message, codeText } = extractErrorDetails(err);
  const haystack = `${message} ${codeText}`.toLowerCase();
  return (
    status === 429 ||
    haystack.includes('exceeded your current quota') ||
    haystack.includes('resource_exhausted')
  );
}

function withAttemptTimeout<T>(promise: Promise<T>, timeoutMs: number, label: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return Promise.race([
    promise,
    new Promise<T>((_, reject) => {
      timer = setTimeout(() => {
        const timeoutErr = new Error(`${label} timed out after ${Math.round(timeoutMs / 1000)}s`);
        (timeoutErr as any).status = 504;
        reject(timeoutErr);
      }, timeoutMs);
    }),
  ]).finally(() => {
    if (timer) clearTimeout(timer);
  });
}

async function generateContentWithFallback(
  ai: GoogleGenAI,
  params: {
    contents: any;
    config?: Record<string, any>;
  }
) {
  const tryModel = async (model: string, maxAttempts: number, timeoutMs: number) => {
    let lastErr: unknown;
    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      try {
        const baseConfig = params.config ? { ...params.config } : {};
        if (model === PRIMARY_MODEL && !baseConfig.thinkingConfig) {
          baseConfig.thinkingConfig = { thinkingLevel: ThinkingLevel.LOW };
        } else if (model !== PRIMARY_MODEL && 'thinkingConfig' in baseConfig) {
          // Strip primary-model thinkingConfig when falling back so flash-lite stays fast and compatible
          delete baseConfig.thinkingConfig;
        }
        return await withAttemptTimeout(
          ai.models.generateContent({
            model,
            contents: params.contents,
            config: Object.keys(baseConfig).length > 0 ? baseConfig : undefined,
          }),
          timeoutMs,
          `Gemini ${model}`
        );
      } catch (err: any) {
        lastErr = err;
        // Do not sleep/retry on quota exhaustion when we can fall back immediately
        if (model === PRIMARY_MODEL && isQuotaExceededError(err)) {
          throw err;
        }
        if (!isRetryableGeminiError(err) || attempt === maxAttempts - 1) {
          throw err;
        }
        const delayMs = 600 * Math.pow(2, attempt) + Math.floor(Math.random() * 250);
        await new Promise((resolve) => setTimeout(resolve, delayMs));
      }
    }
    throw lastErr;
  };

  try {
    return await tryModel(PRIMARY_MODEL, 2, 45_000);
  } catch (primaryErr: any) {
    if (!shouldFallbackModel(primaryErr)) {
      throw primaryErr;
    }
    console.warn(
      `[QA AI Mentor] ${PRIMARY_MODEL} unavailable (${extractErrorDetails(primaryErr).status}); falling back to ${FALLBACK_MODEL}.`
    );
    return await tryModel(FALLBACK_MODEL, 3, 75_000);
  }
}

function safeParseJson<T>(rawText: string | undefined, fallback: T): T {
  const cleaned = (rawText ?? '')
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  if (!cleaned) return fallback;
  try {
    return JSON.parse(cleaned) as T;
  } catch {
    // Attempt to recover a JSON object or array wrapped inside prose
    const firstObj = cleaned.indexOf('{');
    const lastObj = cleaned.lastIndexOf('}');
    const firstArr = cleaned.indexOf('[');
    const lastArr = cleaned.lastIndexOf(']');
    const candidates: string[] = [];
    if (firstArr >= 0 && lastArr > firstArr && (firstObj < 0 || firstArr < firstObj)) {
      candidates.push(cleaned.slice(firstArr, lastArr + 1));
    }
    if (firstObj >= 0 && lastObj > firstObj) {
      candidates.push(cleaned.slice(firstObj, lastObj + 1));
    }
    if (firstArr >= 0 && lastArr > firstArr) {
      candidates.push(cleaned.slice(firstArr, lastArr + 1));
    }
    for (const candidate of candidates) {
      try {
        return JSON.parse(candidate) as T;
      } catch {
        // try next candidate
      }
    }
    console.warn('[QA AI Mentor] safeParseJson failed to parse model JSON; returning fallback.');
    return fallback;
  }
}

function formatGeminiError(err: any): { status: number; message: string } {
  const { status, message, codeText } = extractErrorDetails(err);
  const haystack = `${message} ${codeText}`.toLowerCase();

  if (status === 403 || haystack.includes('permission_denied') || haystack.includes('api_key_invalid')) {
    return {
      status: 403,
      message: 'Gemini API key was rejected or is missing. Please verify your key in Settings > Secrets.',
    };
  }
  if (status === 429 || haystack.includes('resource_exhausted')) {
    return {
      status: 429,
      message: 'Gemini quota limit reached. Please wait a moment and retry, or check your API key tier in Settings > Secrets.',
    };
  }
  if (status === 504 || haystack.includes('timed out') || haystack.includes('headers timeout')) {
    return {
      status: 504,
      message: 'The AI request took too long to respond. Please retry — smaller prompts or custom counts finish faster.',
    };
  }
  if (status === 503 || haystack.includes('unavailable') || haystack.includes('high demand') || haystack.includes('overloaded')) {
    return {
      status: 503,
      message: 'The AI service is temporarily experiencing high demand. Please click Generate again in a few seconds.',
    };
  }
  if (status === 404 || haystack.includes('not_found')) {
    return {
      status: 502,
      message: `Model "${MODEL_NAME}" returned NOT_FOUND. Verify model availability.`,
    };
  }
  return { status: status >= 400 && status < 600 ? status : 500, message };
}

const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '10mb' }));

// Health check
app.get('/api/health', (_req, res) => {
  res.json({ ok: true, model: MODEL_NAME });
});

// ================= USER REGISTRATION & PERSISTENT SESSION AUTH =================

const USERS_DATA_DIR = path.resolve(__dirname, '.data');
const USERS_DATA_FILE = path.join(USERS_DATA_DIR, 'users.json');
const SESSIONS_DATA_FILE = path.join(USERS_DATA_DIR, 'sessions.json');
const USER_WORKSPACES_DIR = path.join(USERS_DATA_DIR, 'user-workspaces');
const SESSION_COOKIE_NAME = 'qa_mentor_session';
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days
const SESSION_MAX_AGE_SECONDS = Math.floor(SESSION_TTL_MS / 1000);
const authRateMap = new Map<string, { count: number; resetAt: number }>();

interface StoredUserRecord {
  id: string;
  name: string;
  email: string;
  mobile: string;
  passwordSalt: string;
  passwordHash: string;
  createdAt: string;
  updatedAt: string;
}

interface PublicAppUser {
  id: string;
  name: string;
  email: string;
  mobile: string;
  provider: 'password' | 'google';
  createdAt?: string;
}

interface StoredSessionRecord {
  tokenHash: string;
  user: PublicAppUser;
  createdAt: number;
  expiresAt: number;
}

function checkAuthRateLimit(ipKey: string): boolean {
  const now = Date.now();
  const windowMs = 15 * 60 * 1000;
  const maxAttempts = 25;
  const entry = authRateMap.get(ipKey);
  if (!entry || now > entry.resetAt) {
    authRateMap.set(ipKey, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (entry.count >= maxAttempts) {
    return false;
  }
  entry.count += 1;
  return true;
}

function scryptHash(password: string, salt: string): Promise<string> {
  return new Promise((resolve, reject) => {
    crypto.scrypt(password, salt, 64, { N: 16384, r: 8, p: 1 }, (err, derivedKey) => {
      if (err) return reject(err);
      resolve(derivedKey.toString('hex'));
    });
  });
}

async function verifyPasswordHash(
  password: string,
  salt: string,
  expectedHex: string
): Promise<boolean> {
  const derivedHex = await scryptHash(password, salt);
  const actualBuf = Buffer.from(derivedHex, 'hex');
  const expectedBuf = Buffer.from(expectedHex, 'hex');
  if (actualBuf.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(actualBuf, expectedBuf);
}

function hashSessionToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

function parseCookies(req: express.Request): Record<string, string> {
  const raw = req.headers.cookie;
  const result: Record<string, string> = {};
  if (typeof raw !== 'string' || !raw.trim()) return result;
  for (const part of raw.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) {
      try {
        result[key] = decodeURIComponent(val);
      } catch {
        result[key] = val;
      }
    }
  }
  return result;
}

function setSessionCookie(res: express.Response, rawToken: string): void {
  res.setHeader(
    'Set-Cookie',
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(
      rawToken
    )}; Path=/; HttpOnly; Secure; SameSite=None; Partitioned; Max-Age=${SESSION_MAX_AGE_SECONDS}`
  );
}

function clearSessionCookie(res: express.Response): void {
  res.setHeader(
    'Set-Cookie',
    `${SESSION_COOKIE_NAME}=; Path=/; HttpOnly; Secure; SameSite=None; Partitioned; Max-Age=0`
  );
}

async function readSessionsStore(): Promise<StoredSessionRecord[]> {
  try {
    const raw = await fs.readFile(SESSIONS_DATA_FILE, 'utf-8');
    const parsed = JSON.parse(raw);
    const list = Array.isArray(parsed?.sessions) ? (parsed.sessions as StoredSessionRecord[]) : [];
    const now = Date.now();
    return list.filter((s) => s && typeof s.tokenHash === 'string' && s.expiresAt > now);
  } catch {
    return [];
  }
}

async function writeSessionsStore(sessions: StoredSessionRecord[]): Promise<void> {
  await fs.mkdir(USERS_DATA_DIR, { recursive: true });
  const tmpFile = `${SESSIONS_DATA_FILE}.${crypto.randomBytes(6).toString('hex')}.tmp`;
  await fs.writeFile(tmpFile, JSON.stringify({ sessions }, null, 2), {
    encoding: 'utf-8',
    mode: 0o600,
  });
  await fs.rename(tmpFile, SESSIONS_DATA_FILE);
}

async function createPersistentSession(
  user: PublicAppUser,
  res: express.Response
): Promise<string> {
  const rawToken = crypto.randomBytes(32).toString('base64url');
  const tokenHash = hashSessionToken(rawToken);
  const now = Date.now();
  const sessions = await readSessionsStore();
  sessions.push({
    tokenHash,
    user,
    createdAt: now,
    expiresAt: now + SESSION_TTL_MS,
  });
  // Keep store bounded to latest 500 active sessions
  const trimmed = sessions.length > 500 ? sessions.slice(-500) : sessions;
  await writeSessionsStore(trimmed);
  setSessionCookie(res, rawToken);
  return rawToken;
}

async function revokePersistentSession(rawToken: string | null): Promise<void> {
  if (!rawToken) return;
  const tokenHash = hashSessionToken(rawToken);
  const sessions = await readSessionsStore();
  const filtered = sessions.filter((s) => s.tokenHash !== tokenHash);
  if (filtered.length !== sessions.length) {
    await writeSessionsStore(filtered);
  }
}

function extractBearerToken(req: express.Request): string | null {
  const authHeader = req.headers.authorization;
  if (typeof authHeader !== 'string') return null;
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  return match?.[1]?.trim() || null;
}

function isCsrfSafeForCookieMutation(req: express.Request): boolean {
  const method = req.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') return true;
  if (req.headers['x-requested-with']) return true;
  const origin = req.headers.origin;
  const forwardedHost =
    (typeof req.headers['x-forwarded-host'] === 'string' && req.headers['x-forwarded-host']) ||
    req.headers.host ||
    '';
  if (typeof origin === 'string' && forwardedHost) {
    try {
      const originHost = new URL(origin).host.toLowerCase();
      const expectedHost = forwardedHost.split(',')[0].trim().toLowerCase();
      if (originHost === expectedHost) return true;

      // Also trust explicit APP_URL and comma-separated ALLOWED_ORIGINS hosts (for Netlify proxy / custom domains)
      const trustedRaw = [process.env.APP_URL, process.env.ALLOWED_ORIGINS]
        .filter(Boolean)
        .join(',');
      for (const candidate of trustedRaw.split(',')) {
        const clean = candidate.trim();
        if (!clean) continue;
        try {
          const parsedHost = clean.includes('://')
            ? new URL(clean).host.toLowerCase()
            : clean.toLowerCase();
          if (parsedHost === originHost) return true;
        } catch {
          // ignore invalid origin entries
        }
      }
    } catch {
      return false;
    }
  }
  return false;
}

async function resolveSessionUser(
  req: express.Request
): Promise<{ user: PublicAppUser; viaCookie: boolean; rawToken: string } | null> {
  const bearerToken = extractBearerToken(req);
  const cookies = parseCookies(req);
  const cookieToken = cookies[SESSION_COOKIE_NAME] || null;
  const rawToken = bearerToken || cookieToken;
  const viaCookie = !bearerToken && Boolean(cookieToken);

  if (!rawToken) return null;

  const tokenHash = hashSessionToken(rawToken);
  const sessions = await readSessionsStore();
  const found = sessions.find((s) => s.tokenHash === tokenHash && s.expiresAt > Date.now());
  if (!found?.user?.email) return null;

  let user = found.user;
  if (user.provider === 'password') {
    const users = await readUsersStore();
    const latest = users.find((u) => u.email.toLowerCase() === user.email.toLowerCase());
    if (latest) {
      user = toPublicUser(latest);
    }
  }
  return { user, viaCookie, rawToken };
}

async function requireAppAuth(
  req: express.Request,
  res: express.Response,
  next: express.NextFunction
) {
  try {
    const resolved = await resolveSessionUser(req);
    if (!resolved) {
      return res.status(401).json({ error: 'Authentication required. Please sign in.' });
    }
    if (resolved.viaCookie && !isCsrfSafeForCookieMutation(req)) {
      return res.status(403).json({ error: 'Forbidden cross-site request.' });
    }
    (req as any).appUser = resolved.user;
    return next();
  } catch {
    return res.status(401).json({ error: 'Authentication required. Please sign in.' });
  }
}

function getAuthenticatedUser(req: express.Request): PublicAppUser {
  return (req as any).appUser as PublicAppUser;
}

function resolveUserWorkspaceFile(email: string, fileName: 'redmine.json' | 'workspace.json'): string {
  const normalized = email.trim().toLowerCase();
  const userDirName = crypto.createHash('sha256').update(normalized).digest('hex').slice(0, 32);
  const targetDir = path.resolve(USER_WORKSPACES_DIR, userDirName);
  const targetFile = path.resolve(targetDir, fileName);
  if (!targetFile.startsWith(USER_WORKSPACES_DIR + path.sep)) {
    throw new Error('Invalid user workspace path.');
  }
  return targetFile;
}

async function readUsersStore(): Promise<StoredUserRecord[]> {
  try {
    const raw = await fs.readFile(USERS_DATA_FILE, 'utf-8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed?.users) ? (parsed.users as StoredUserRecord[]) : [];
  } catch {
    return [];
  }
}

async function writeUsersStore(users: StoredUserRecord[]): Promise<void> {
  await fs.mkdir(USERS_DATA_DIR, { recursive: true });
  const tmpFile = `${USERS_DATA_FILE}.${crypto.randomBytes(6).toString('hex')}.tmp`;
  await fs.writeFile(tmpFile, JSON.stringify({ users }, null, 2), {
    encoding: 'utf-8',
    mode: 0o600,
  });
  await fs.rename(tmpFile, USERS_DATA_FILE);
}

function toPublicUser(user: StoredUserRecord): PublicAppUser {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    mobile: user.mobile,
    provider: 'password',
    createdAt: user.createdAt,
  };
}

function validateRegistrationInput(body: Record<string, unknown>): {
  error?: string;
  field?: 'name' | 'mobile' | 'email' | 'password';
  name?: string;
  email?: string;
  mobile?: string;
  password?: string;
} {
  const name = typeof body.name === 'string' ? body.name.trim() : '';
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  const mobile = typeof body.mobile === 'string' ? body.mobile.trim() : '';
  const password = typeof body.password === 'string' ? body.password : '';

  if (name.length < 2 || name.length > 80 || /[\u0000-\u001F\u007F]/.test(name)) {
    return { error: 'Please enter your full name (2 to 80 characters).', field: 'name' };
  }
  const mobileAllowedChars = /^[+\d\s()-]{7,24}$/;
  const digitCount = mobile.replace(/\D/g, '').length;
  if (!mobileAllowedChars.test(mobile) || digitCount < 7 || digitCount > 15) {
    return { error: 'Please enter a valid mobile number (7 to 15 digits).', field: 'mobile' };
  }
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
  if (!emailRegex.test(email) || email.length > 120) {
    return { error: 'Please enter a valid email address.', field: 'email' };
  }
  if (password.length < 8 || password.length > 128) {
    return { error: 'Password must be between 8 and 128 characters.', field: 'password' };
  }
  return { name, email, mobile, password };
}

app.post('/api/auth/register', async (req, res) => {
  try {
    const ipKey = `reg:${req.ip || 'unknown'}`;
    if (!checkAuthRateLimit(ipKey)) {
      return res
        .status(429)
        .json({ error: 'Too many registration attempts. Please try again in a few minutes.' });
    }

    const validated = validateRegistrationInput((req.body || {}) as Record<string, unknown>);
    if (validated.error || !validated.name || !validated.email || !validated.mobile || !validated.password) {
      return res
        .status(400)
        .json({ error: validated.error || 'Invalid registration details.', field: validated.field });
    }

    const users = await readUsersStore();
    if (users.some((u) => u.email.toLowerCase() === validated.email)) {
      return res
        .status(409)
        .json({ error: 'An account with this email already exists. Please sign in instead.' });
    }

    const salt = crypto.randomBytes(16).toString('hex');
    const hash = await scryptHash(validated.password, salt);
    const now = new Date().toISOString();

    const record: StoredUserRecord = {
      id: `usr-${crypto.randomUUID()}`,
      name: validated.name,
      email: validated.email,
      mobile: validated.mobile,
      passwordSalt: salt,
      passwordHash: hash,
      createdAt: now,
      updatedAt: now,
    };

    users.push(record);
    await writeUsersStore(users);

    const publicUser = toPublicUser(record);
    const token = await createPersistentSession(publicUser, res);
    return res.status(201).json({ token, user: publicUser });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'Registration failed. Please try again.' });
  }
});

app.post('/api/auth/login', async (req, res) => {
  try {
    const ipKey = `login:${req.ip || 'unknown'}`;
    if (!checkAuthRateLimit(ipKey)) {
      return res
        .status(429)
        .json({ error: 'Too many login attempts. Please wait a few minutes before retrying.' });
    }

    const body = (req.body || {}) as Record<string, unknown>;
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    const password = typeof body.password === 'string' ? body.password : '';

    if (!email || !password) {
      return res.status(400).json({ error: 'Please enter both your email address and password.' });
    }

    const users = await readUsersStore();
    const user = users.find((u) => u.email.toLowerCase() === email);
    if (!user) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    const valid = await verifyPasswordHash(password, user.passwordSalt, user.passwordHash);
    if (!valid) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    const publicUser = toPublicUser(user);
    const token = await createPersistentSession(publicUser, res);
    return res.json({ token, user: publicUser });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'Sign in failed. Please try again.' });
  }
});

app.post('/api/auth/google-session', async (req, res) => {
  try {
    const body = (req.body || {}) as Record<string, unknown>;
    const accessToken = typeof body.accessToken === 'string' ? body.accessToken.trim() : '';
    if (!accessToken || accessToken.length > 4096) {
      return res.status(400).json({ error: 'Missing Google access token.' });
    }

    const userInfoRes = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (!userInfoRes.ok) {
      return res.status(401).json({ error: 'Could not verify Google session.' });
    }
    const info = (await userInfoRes.json()) as {
      sub?: string;
      email?: string;
      name?: string;
    };
    if (!info?.email || !info?.sub) {
      return res.status(401).json({ error: 'Google account profile is incomplete.' });
    }

    const publicUser: PublicAppUser = {
      id: `google-${info.sub}`,
      name: (info.name || info.email.split('@')[0] || 'QA User').slice(0, 80),
      email: info.email.toLowerCase(),
      mobile: '',
      provider: 'google',
    };
    const token = await createPersistentSession(publicUser, res);
    return res.json({ token, user: publicUser });
  } catch {
    return res.status(500).json({ error: 'Failed to establish Google session.' });
  }
});

app.get('/api/auth/me', requireAppAuth, (req, res) => {
  const user = getAuthenticatedUser(req);
  return res.json({ user });
});

app.get('/api/admin/users', requireAppAuth, async (req, res) => {
  try {
    const user = getAuthenticatedUser(req);
    if (user.email.toLowerCase() !== DEFAULT_PENDING_ALERT_EMAIL) {
      return res.status(403).json({ error: 'Admin access required.' });
    }
    const stored = await readUsersStore();
    return res.json({ users: stored.map(toPublicUser) });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'Failed to load registered users.' });
  }
});

app.post('/api/auth/logout', async (req, res) => {
  const bearerToken = extractBearerToken(req);
  const cookies = parseCookies(req);
  const cookieToken = cookies[SESSION_COOKIE_NAME] || null;
  await Promise.allSettled([
    revokePersistentSession(bearerToken),
    cookieToken && cookieToken !== bearerToken
      ? revokePersistentSession(cookieToken)
      : Promise.resolve(),
  ]);
  clearSessionCookie(res);
  return res.json({ ok: true });
});

// ================= PER-USER PERSISTENT WORKSPACE STATE (UPLOADS, CASES & REVIEWS) =================

interface StoredWorkspaceState {
  workspaceView: 'dashboard' | 'redmine' | 'sheets' | 'ailab';
  mentorTab: string;
  reviewResult: unknown;
  stagedSuggestions: unknown[];
  suggestCoverageSummary: unknown;
  storyCases: unknown[];
  storySuggestionNote: string | null;
  devExplanation: unknown;
  mediaResult: unknown;
  savedSpecPath: string | null;
  uploadedMediaHistory: unknown[];
  lastSpreadsheetId: string | null;
  lastSpreadsheetTitle: string | null;
  lastTabTitle: string | null;
  updatedAt: string | null;
}

const DEFAULT_STORED_WORKSPACE: StoredWorkspaceState = {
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

async function readUserWorkspaceState(email: string): Promise<StoredWorkspaceState> {
  try {
    const filePath = resolveUserWorkspaceFile(email, 'workspace.json');
    const raw = await fs.readFile(filePath, 'utf-8');
    const parsed = JSON.parse(raw) as Partial<StoredWorkspaceState>;
    return {
      ...DEFAULT_STORED_WORKSPACE,
      ...parsed,
      stagedSuggestions: Array.isArray(parsed.stagedSuggestions) ? parsed.stagedSuggestions : [],
      storyCases: Array.isArray(parsed.storyCases) ? parsed.storyCases : [],
      uploadedMediaHistory: Array.isArray(parsed.uploadedMediaHistory)
        ? parsed.uploadedMediaHistory.slice(0, 20)
        : [],
    };
  } catch {
    return { ...DEFAULT_STORED_WORKSPACE };
  }
}

async function writeUserWorkspaceState(
  email: string,
  patch: Partial<StoredWorkspaceState>
): Promise<StoredWorkspaceState> {
  const existing = await readUserWorkspaceState(email);
  const validViews = new Set(['dashboard', 'redmine', 'sheets', 'ailab']);
  const next: StoredWorkspaceState = {
    ...existing,
    ...patch,
    workspaceView: validViews.has(String(patch.workspaceView ?? existing.workspaceView))
      ? ((patch.workspaceView ?? existing.workspaceView) as 'dashboard' | 'redmine' | 'sheets' | 'ailab')
      : existing.workspaceView,
    stagedSuggestions: Array.isArray(patch.stagedSuggestions)
      ? patch.stagedSuggestions.slice(0, 200)
      : existing.stagedSuggestions,
    storyCases: Array.isArray(patch.storyCases)
      ? patch.storyCases.slice(0, 200)
      : existing.storyCases,
    uploadedMediaHistory: Array.isArray(patch.uploadedMediaHistory)
      ? patch.uploadedMediaHistory.slice(0, 20)
      : existing.uploadedMediaHistory,
    updatedAt: new Date().toISOString(),
  };

  const filePath = resolveUserWorkspaceFile(email, 'workspace.json');
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  const tmpFile = `${filePath}.${crypto.randomBytes(6).toString('hex')}.tmp`;
  await fs.writeFile(tmpFile, JSON.stringify(next, null, 2), {
    encoding: 'utf-8',
    mode: 0o600,
  });
  await fs.rename(tmpFile, filePath);
  return next;
}

app.get('/api/workspace/state', requireAppAuth, async (req, res) => {
  try {
    const user = getAuthenticatedUser(req);
    const state = await readUserWorkspaceState(user.email);
    return res.json({ state });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'Failed to load workspace state.' });
  }
});

app.put('/api/workspace/state', requireAppAuth, async (req, res) => {
  try {
    const user = getAuthenticatedUser(req);
    const body = (req.body || {}) as { state?: Partial<StoredWorkspaceState> };
    if (!body.state || typeof body.state !== 'object') {
      return res.status(400).json({ error: 'Missing workspace state payload.' });
    }
    const saved = await writeUserWorkspaceState(user.email, body.state);
    return res.json({ state: saved });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'Failed to save workspace state.' });
  }
});

/**
 * Feature 1: Review highlighted rows like a Senior QA Lead
 */
app.post('/api/qa/review', async (req, res) => {
  try {
    const { headers, rows } = req.body as {
      headers?: string[];
      rows?: Array<{ rowNumber: number; values: string[] }>;
    };

    if (!Array.isArray(rows) || rows.length === 0) {
      return res.status(400).json({ error: 'Select at least one test case row to review.' });
    }

    const ai = getGenAIClient();
    const prompt = `You are a Senior QA Lead mentoring a tester.
Review the selected spreadsheet test case rows carefully.
Column headers (may vary by sheet): ${JSON.stringify(headers || ['Test ID', 'Description', 'Procedure', 'Test Data', 'Expected Result', 'Actual Result', 'Status', 'New Actual', 'New Status', 'Remark'])}

Selected Rows JSON:
${JSON.stringify(rows)}

Provide a concise, actionable Senior QA review:
1. Scores out of 10 (integers 1-10) for Clarity, Readability, and Senior QA Quality.
2. Specific bugs/gaps in the test cases:
   - Blank rows, whitespace-only rows, or partial test cases missing Expected Result.
   - Very long step blocks (>2,000 chars) that should be split into atomic steps (one action per step).
   - Missing basic/core coverage across the 20 mandatory categories (Smoke, Positive, Negative, BVA/EP, Format/Special Chars, Duplicate/Idempotency, State/Persistence after F5/Back, Auth/Roles/RBAC, UI/Responsive, Integration/API/Files, API Contracts & BOLA Security, Concurrency/Race Conditions, WCAG 2.2 AA Accessibility, Performance & Core Web Vitals [LCP/INP/CLS], Localization/Timezones, Compatibility/ISO 25010, Reliability/Recovery, Notifications/Deep Links, Data Privacy/CSV Formula Safety, Observability/Logs).
   - Copy-paste mismatches, vague test data ("enter valid data"), duplicate IDs, status vs actual result mismatches, missing assertions, Expected Results not written as what the system SHOULD perform, or Actual Results that fail to describe what the system CURRENTLY performs.
3. Concrete rewritten improvements for the weakest or flawed rows so the tester can copy or learn directly from them. Every rewritten Expected Result MUST be phrased as what the system should perform (e.g., "The system should ..."). NEVER invent, guess, or fabricate unverified Actual Results.
4. 1-2 practical Senior QA learning tips specifically tailored to the patterns observed in these rows.`;

    const response = await generateContentWithFallback(ai, {
      contents: prompt,
      config: {
        systemInstruction:
          'You are a pragmatic, thorough Senior QA Lead. Give specific, concrete feedback grounded strictly in the provided rows. Never fabricate rows or unverified Actual Results. Enforce standard QA phrasing: Expected Result must state what the system SHOULD perform; Actual Result must state what the system CURRENTLY performs during execution.',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            scores: {
              type: Type.OBJECT,
              properties: {
                clarity: { type: Type.INTEGER, description: 'Score 1 to 10 for clarity.' },
                readability: { type: Type.INTEGER, description: 'Score 1 to 10 for readability and structure.' },
                seniorQuality: { type: Type.INTEGER, description: 'Score 1 to 10 for Senior QA engineering rigor.' },
              },
              required: ['clarity', 'readability', 'seniorQuality'],
            },
            summary: {
              type: Type.STRING,
              description: '2-3 sentence executive summary of overall test case quality.',
            },
            issues: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  rowRef: { type: Type.STRING, description: 'Row number or Test ID, e.g. Row 5 (TC_004).' },
                  category: {
                    type: Type.STRING,
                    description: 'Short category like Missing Test Data, Vague Steps, Status Mismatch, Copy-Paste Error, Duplicate ID, or Weak Assertion.',
                  },
                  severity: {
                    type: Type.STRING,
                    description: 'Must be one of: high, medium, low.',
                  },
                  detail: { type: Type.STRING, description: 'Specific finding explaining the exact gap.' },
                },
                required: ['rowRef', 'category', 'severity', 'detail'],
              },
            },
            rewrites: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  testId: { type: Type.STRING, description: 'Test ID or Row reference being improved.' },
                  originalSummary: { type: Type.STRING, description: 'Brief note of what needed improvement.' },
                  improvedDescription: { type: Type.STRING, description: 'Rewritten clear test description.' },
                  improvedProcedure: { type: Type.STRING, description: 'Numbered executable test steps separated by newlines.' },
                  improvedTestData: { type: Type.STRING, description: 'Concrete, realistic test data.' },
                  improvedExpectedResult: {
                    type: Type.STRING,
                    description: 'Specific, verifiable expected result stating what the system SHOULD perform (e.g., "The system should ...").',
                  },
                },
                required: [
                  'testId',
                  'originalSummary',
                  'improvedDescription',
                  'improvedProcedure',
                  'improvedTestData',
                  'improvedExpectedResult',
                ],
              },
            },
            mentorTips: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: '1 to 2 practical Senior QA learning tips based on these rows.',
            },
          },
          required: ['scores', 'summary', 'issues', 'rewrites', 'mentorTips'],
        },
      },
    });

    const parsed = safeParseJson(response.text, {});
    return res.json(parsed);
  } catch (err: any) {
    const formatted = formatGeminiError(err);
    return res.status(formatted.status).json({ error: formatted.message });
  }
});

/**
 * Feature 2: Suggest 6-10 important missing scenarios & test data
 */
app.post('/api/qa/suggest', async (req, res) => {
  try {
    const { sheetTitle, rows } = req.body as {
      sheetTitle?: string;
      rows?: string[][];
    };

    if (!Array.isArray(rows) || rows.length === 0) {
      return res.status(400).json({ error: 'The active tab has no test case rows to analyze.' });
    }

    const cappedRows = rows.slice(0, 80);
    const ai = getGenAIClient();

    const prompt = `You are a Senior QA Engineer mentoring a tester.
Analyze the existing test cases from sheet "${sheetTitle || 'Active Sheet'}" below and:
1. Evaluate the existing suite's coverage:
   - Count how many existing test cases are positive/happy-path (existingPositiveCount) vs negative/validation/error/edge/permission/boundary cases (existingNegativeCount).
   - Estimate the overall current test coverage percentage (estimatedCoveragePercent, integer 0-100) based on requirement depth, positive/negative balance, boundary/error handling, and UI/permission checks.
   - Provide a concise 1-sentence coverageNote highlighting the primary coverage gap.
2. Suggest 6 to 10 IMPORTANT MISSING test cases to strengthen coverage.
Walk through all 20 mandatory QA categories: (1) Smoke & Sanity, (2) Positive Happy Path (including optional fields blank), (3) Negative & Error Handling, (4) Boundary Value Analysis (min-1, min, max, max+1) & Equivalence Partitioning (test invalid partitions individually per ISTQB v4.0), (5) Format & Special Characters (whitespace-only, unicode, <script>, quotes), (6) Duplicate & Idempotency (double-click submit, refresh after POST), (7) State, Persistence & Navigation (F5 reload, Back/Forward, cancel/discard, pagination+filter), (8) Auth, Roles & Security Basics (logged-out deep link, horizontal/vertical access), (9) UI, Responsive & Cross-Browser (mobile 390px, tablet, zoom 200%, empty states), (10) Integration, API & File Handling (4xx/5xx, 0-byte/oversized/corrupt uploads, Zip Slip), (11) API Contracts & Schema Validation (JSON types, mass assignment, strict HTTP codes), (12) Concurrency & Race Conditions (two-tab edits, stale async search responses), (13) Accessibility WCAG 2.2 AA (keyboard-only, focus not obscured 2.4.11, 24×24px target 2.5.8, paste-friendly login 3.3.7, redundant entry 3.3.8), (14) Performance & Core Web Vitals (LCP <= 2.5s, INP <= 200ms, CLS <= 0.1, large lists, slow 3G), (15) Localization & Timezones (UTC vs local, leap year Feb 29, currencies, non-Latin/RTL), (16) Compatibility Matrix ISO 25010 (Chrome/Firefox/Safari WebKit/Edge), (17) Reliability & Recovery (offline mid-submit, retry/rollback), (18) Notifications, Emails & Deep Links (deduplication, signed-out deep link), (19) Data Privacy & Export Safety (no PII/tokens in URL/console, CSV formula neutralization), and (20) Observability & Logging (error correlation IDs, zero console errors/404s).
Do not duplicate scenarios that are already covered in the sheet.
Classify every suggested scenario accurately with case_type: either "negative" (error handling, invalid/empty input, boundary failure, unauthorized access, duplicate/concurrency failure) or "positive" (valid workflow, happy path, valid boundary acceptance, valid UI/state confirmation).
Every expected_result MUST be written as what the system SHOULD perform (e.g., "The system should ...", "An inline validation error should be displayed...").

Existing sheet data (up to 80 rows):
${JSON.stringify(cappedRows)}`;

    const response = await generateContentWithFallback(ai, {
      contents: prompt,
      config: {
        systemInstruction:
          'You are a Senior QA Architect. Return an honest coverageSummary of the existing sheet plus 6 to 10 crisp, high-impact missing test cases with realistic, immediately executable test data. Always classify each suggestion as "positive" or "negative" and phrase expected_result as what the system SHOULD perform.',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            coverageSummary: {
              type: Type.OBJECT,
              properties: {
                estimatedCoveragePercent: {
                  type: Type.INTEGER,
                  description: 'Estimated current test coverage percentage of the analyzed sheet (0 to 100).',
                },
                existingPositiveCount: {
                  type: Type.INTEGER,
                  description: 'Count of existing positive / happy-path test cases found in the analyzed sheet rows.',
                },
                existingNegativeCount: {
                  type: Type.INTEGER,
                  description: 'Count of existing negative / validation / boundary / error test cases found in the analyzed sheet rows.',
                },
                coverageNote: {
                  type: Type.STRING,
                  description: 'Concise 1-sentence explanation of the main coverage gap.',
                },
              },
              required: [
                'estimatedCoveragePercent',
                'existingPositiveCount',
                'existingNegativeCount',
                'coverageNote',
              ],
            },
            suggestions: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  section: { type: Type.STRING, description: 'Module or Section name.' },
                  case_type: {
                    type: Type.STRING,
                    description: 'Must be exactly "negative" or "positive".',
                  },
                  description: { type: Type.STRING, description: 'Starts with "Verify that ...".' },
                  procedure: { type: Type.STRING, description: 'Clear numbered steps separated by \\n.' },
                  test_data: { type: Type.STRING, description: 'Specific realistic sample input values.' },
                  expected_result: {
                    type: Type.STRING,
                    description: 'Clear verifiable expected outcome phrased as what the system SHOULD perform (using "should").',
                  },
                  qa_mentor_tip: { type: Type.STRING, description: 'Why a Senior QA engineer checks this scenario.' },
                },
                required: [
                  'section',
                  'case_type',
                  'description',
                  'procedure',
                  'test_data',
                  'expected_result',
                  'qa_mentor_tip',
                ],
              },
            },
          },
          required: ['coverageSummary', 'suggestions'],
        },
      },
    });

    const parsed = safeParseJson<any>(response.text, {});
    const rawSuggestions = Array.isArray(parsed?.suggestions) ? parsed.suggestions : [];
    const normalizedSuggestions = rawSuggestions.map((item: any) => ({
      section: item?.section || '',
      case_type:
        String(item?.case_type || '').toLowerCase() === 'positive' ? 'positive' : 'negative',
      description: item?.description || '',
      procedure: item?.procedure || '',
      test_data: item?.test_data || '',
      expected_result: item?.expected_result || '',
      qa_mentor_tip: item?.qa_mentor_tip || '',
    }));

    const rawSummary = parsed?.coverageSummary;
    const coverageSummary = rawSummary
      ? {
          estimatedCoveragePercent: Math.max(
            0,
            Math.min(100, Math.round(Number(rawSummary.estimatedCoveragePercent) || 0))
          ),
          existingPositiveCount: Math.max(0, Math.round(Number(rawSummary.existingPositiveCount) || 0)),
          existingNegativeCount: Math.max(0, Math.round(Number(rawSummary.existingNegativeCount) || 0)),
          coverageNote: typeof rawSummary.coverageNote === 'string' ? rawSummary.coverageNote : '',
        }
      : null;

    return res.json({ suggestions: normalizedSuggestions, coverageSummary });
  } catch (err: any) {
    const formatted = formatGeminiError(err);
    return res.status(formatted.status).json({ error: formatted.message });
  }
});

/**
 * Feature 3: Auto-generate realistic Test Data for a single selected row
 */
app.post('/api/qa/fill-test-data', async (req, res) => {
  try {
    const { testId, description, procedure, currentTestData, expectedResult } = req.body as {
      testId?: string;
      description?: string;
      procedure?: string;
      currentTestData?: string;
      expectedResult?: string;
    };

    if (!description && !procedure) {
      return res.status(400).json({ error: 'Selected row needs at least a Description or Procedure to generate test data.' });
    }

    const ai = getGenAIClient();
    const prompt = `You are a Senior QA Engineer. Generate realistic, specific Test Data for this single test case so any tester can execute it immediately without guessing values.

Test ID: ${testId || '(none)'}
Description: ${description || '(none)'}
Procedure: ${procedure || '(none)'}
Current Test Data: ${currentTestData || '(empty)'}
Expected Result: ${expectedResult || '(none)'}

Return a clean, boundary-ready multi-line test_data string formatted as clear key-value lines (concrete emails, exact lengths/boundaries, special characters if negative/edge, never vague words like "valid data") with no markdown fences, plus a brief 1-sentence rationale.`;

    const response = await generateContentWithFallback(ai, {
      contents: prompt,
      config: {
        systemInstruction:
          'You are a Senior QA Engineer. Provide concrete, copy-paste-ready realistic test data tailored strictly to the test case.',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            test_data: {
              type: Type.STRING,
              description: 'Clean multi-line test data string ready to paste into a Google Sheet cell.',
            },
            rationale: {
              type: Type.STRING,
              description: 'One concise sentence explaining why these values cover the scenario well.',
            },
          },
          required: ['test_data', 'rationale'],
        },
      },
    });

    const parsed = safeParseJson(response.text, {});
    return res.json(parsed);
  } catch (err: any) {
    const formatted = formatGeminiError(err);
    return res.status(formatted.status).json({ error: formatted.message });
  }
});

/**
 * Feature 4: Create structured Test Cases from a User Story + Acceptance Criteria
 * Supports dynamic requirement-driven count ('auto') or an explicit custom count.
 */
const STANDARD_QA_CATEGORIES_12 = [
  'Functional Testing',
  'UI Testing',
  'Positive Testing',
  'Negative Testing',
  'Validation Testing',
  'Boundary Value Testing',
  'Edge Case Testing',
  'Security Testing',
  'Regression Testing',
  'Integration Testing',
  'Compatibility Testing',
  'Error Handling Testing',
] as const;

interface BusinessRulePayload {
  id: string;
  rule: string;
  category: string;
}

interface RegressionItemPayload {
  id: string;
  feature: string;
  risk: string;
}

interface TraceabilityReportPayload {
  totalRules: number;
  coveredRules: number;
  uncoveredRuleIds: string[];
  totalRegressionItems: number;
  coveredRegressionItems: number;
  uncoveredRegressionIds: string[];
}

interface UniquenessReportPayload {
  generatedCount: number;
  uniqueCount: number;
  mergedDuplicates: number;
  duplicatesList: string[];
}

interface StoryRequirementAnalysisPayload {
  sharedSetup: string;
  applicableCategories: string[];
  businessRulesAndStates: string[];
  regressionAreas: string[];
  businessRules?: BusinessRulePayload[];
  regressionItems?: RegressionItemPayload[];
  integrationsAndHardware: string[];
  securityAndRoles: string[];
  uiAndErrorRisks: string[];
}

interface CoverageReportItem {
  category: string;
  count: number;
  status: 'covered' | 'partial' | 'missing';
}

const CATEGORY_KEYWORDS: Array<{ category: string; keywords: RegExp }> = [
  { category: 'Functional Testing', keywords: /functional|workflow|basic|lifecycle|approve|submit|end[- ]to[- ]end/i },
  { category: 'UI Testing', keywords: /\bui\b|layout|slider|scroll|modal|button|tab|loading|empty state|responsive|visibility|scan next|focus/i },
  { category: 'Positive Testing', keywords: /positive|happy path|valid|success/i },
  { category: 'Negative Testing', keywords: /negative|invalid|reject|denied|forbidden|unauthor|disabled|cancelled|expired|tamper|third scan/i },
  { category: 'Validation Testing', keywords: /validation|format|required|decimal|negative number|whole number|remark limit|character/i },
  { category: 'Boundary Value Testing', keywords: /boundary|bva|limit|min|max|zero|exact|grace|1000|1001|±|threshold/i },
  { category: 'Edge Case Testing', keywords: /edge|race|concurren|stale|double|duplicate|multi[- ]tab|two[- ]tab|unusual|timezone|leak/i },
  { category: 'Security Testing', keywords: /security|rbac|role|permission|idor|bola|token|encrypt|sign|scope|revok|xss|sql|audit|kibana/i },
  { category: 'Regression Testing', keywords: /regression|existing|unchanged|other settings|meal qr|legacy|backward|unaffected/i },
  { category: 'Integration Testing', keywords: /integration|camera|scanner|upload|mobile app|api|database|db|webhook|kibana|third[- ]party/i },
  { category: 'Compatibility Testing', keywords: /compat|browser|chrome|safari|firefox|ios|android|mobile|device|viewport/i },
  { category: 'Error Handling Testing', keywords: /error handling|network|offline|timeout|500|server error|permission denied|camera denial|recover|retry/i },
];

function buildServerCoverageReport(
  cases: Array<Record<string, unknown>>
): CoverageReportItem[] {
  const counts = new Map<string, number>();
  for (const cat of STANDARD_QA_CATEGORIES_12) counts.set(cat, 0);

  for (const tc of cases) {
    const matched = new Set<string>();
    const rawCats = Array.isArray(tc.categories)
      ? tc.categories.map((c) => String(c || '').toLowerCase())
      : [];
    const primary = String(tc.category || '').toLowerCase();
    const combinedText = `${tc.section || ''} ${tc.description || ''} ${tc.expected_result || ''} ${primary} ${rawCats.join(' ')}`;

    for (const std of STANDARD_QA_CATEGORIES_12) {
      const stdLower = std.toLowerCase();
      const stdRoot = stdLower.replace(' testing', '');
      if (
        rawCats.some((c) => c.includes(stdRoot) || stdLower.includes(c)) ||
        primary.includes(stdRoot)
      ) {
        matched.add(std);
      }
    }

    if (matched.size === 0) {
      for (const rule of CATEGORY_KEYWORDS) {
        if (rule.keywords.test(combinedText)) matched.add(rule.category);
      }
    }

    for (const m of matched) {
      counts.set(m, (counts.get(m) || 0) + 1);
    }
  }

  return STANDARD_QA_CATEGORIES_12.map((category) => {
    const count = counts.get(category) || 0;
    const status: 'covered' | 'partial' | 'missing' =
      count >= 2 ? 'covered' : count === 1 ? 'partial' : 'missing';
    return { category, count, status };
  });
}

const SIMILARITY_STOP_WORDS = new Set([
  'verify', 'that', 'the', 'system', 'should', 'must', 'shall', 'user', 'users',
  'able', 'for', 'with', 'when', 'from', 'into', 'this', 'their', 'they', 'are',
  'was', 'were', 'and', 'not', 'but', 'can', 'cannot', 'will', 'would', 'after',
  'before', 'during', 'does', 'done', 'using', 'via', 'all', 'any', 'has', 'have',
  'had', 'its', 'also', 'only', 'check', 'ensure', 'test', 'case', 'properly',
  'correctly', 'successfully', 'valid', 'invalid', 'error', 'message', 'display',
  'displays', 'show', 'shows', 'shown', 'appears', 'appear',
]);

function normalizeTokensForSimilarity(text: string): string[] {
  return String(text || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((tok) => tok.length >= 2 && !SIMILARITY_STOP_WORDS.has(tok));
}

function jaccardSimilarity(tokensA: string[], tokensB: string[]): number {
  if (tokensA.length === 0 || tokensB.length === 0) return 0;
  const setA = new Set(tokensA);
  const setB = new Set(tokensB);
  let intersection = 0;
  for (const t of setA) {
    if (setB.has(t)) intersection++;
  }
  const union = setA.size + setB.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

function normalizeRuleRefList(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return Array.from(
    new Set(
      raw
        .map((r) => String(r || '').trim().toUpperCase())
        .filter((r) => /^[A-Z]+-\d+$/.test(r))
    )
  );
}

function mergeTwoCases(
  keeper: Record<string, unknown>,
  dup: Record<string, unknown>
): Record<string, unknown> {
  const keeperCats = Array.isArray(keeper.categories) ? keeper.categories.map(String) : [];
  const dupCats = Array.isArray(dup.categories) ? dup.categories.map(String) : [];
  const mergedCats = Array.from(
    new Set([...keeperCats, ...dupCats].map((c) => c.trim()).filter(Boolean))
  );

  const mergedRefs = Array.from(
    new Set([
      ...normalizeRuleRefList(keeper.rule_refs),
      ...normalizeRuleRefList(dup.rule_refs),
    ])
  );

  const pickRicher = (a: unknown, b: unknown) =>
    String(b || '').trim().length > String(a || '').trim().length ? b : a;

  return {
    ...keeper,
    procedure: pickRicher(keeper.procedure, dup.procedure),
    test_data: pickRicher(keeper.test_data, dup.test_data),
    expected_result: pickRicher(keeper.expected_result, dup.expected_result),
    qa_mentor_tip: pickRicher(keeper.qa_mentor_tip, dup.qa_mentor_tip),
    categories: mergedCats.length > 0 ? mergedCats : keeper.categories,
    rule_refs: mergedRefs,
  };
}

function deduplicateTestCases(
  candidates: Array<Record<string, unknown>>,
  prefix: string,
  startNum: number,
  existingReferenceCases: Array<Record<string, unknown>> = []
): {
  uniqueCases: Array<Record<string, unknown>>;
  uniquenessReport: UniquenessReportPayload;
} {
  const kept: Array<{
    tc: Record<string, unknown>;
    descTokens: string[];
    fullTokens: string[];
    descKey: string;
  }> = [];

  const refEntries = existingReferenceCases.map((tc) => {
    const desc = String(tc.description || '');
    const expected = String(tc.expected_result || '');
    const descTokens = normalizeTokensForSimilarity(desc);
    return {
      tc,
      descTokens,
      fullTokens: normalizeTokensForSimilarity(`${desc} ${expected}`),
      descKey: descTokens.join(' '),
    };
  });

  const duplicatesList: string[] = [];

  for (const rawTc of candidates) {
    const tc: Record<string, unknown> = {
      ...rawTc,
      rule_refs: normalizeRuleRefList(rawTc.rule_refs),
    };
    const desc = String(tc.description || '').trim();
    const expected = String(tc.expected_result || '').trim();
    const descTokens = normalizeTokensForSimilarity(desc);
    const fullTokens = normalizeTokensForSimilarity(`${desc} ${expected}`);
    const descKey = descTokens.join(' ');

    if (!desc && !String(tc.procedure || '').trim()) {
      continue;
    }

    // Check against pre-existing reference cases (used in append mode)
    const matchedRef = refEntries.find((ref) => {
      if (descKey && ref.descKey && descKey === ref.descKey) return true;
      const dSim = jaccardSimilarity(descTokens, ref.descTokens);
      const fSim = jaccardSimilarity(fullTokens, ref.fullTokens);
      return dSim >= 0.78 || fSim >= 0.72;
    });
    if (matchedRef) {
      duplicatesList.push(
        `Skipped duplicate of ${String(matchedRef.tc.test_id || 'existing case')}: "${desc.slice(0, 72)}"`
      );
      continue;
    }

    // Check against already kept cases in current batch
    const matchIdx = kept.findIndex((k) => {
      if (descKey && k.descKey && descKey === k.descKey) return true;
      const dSim = jaccardSimilarity(descTokens, k.descTokens);
      const fSim = jaccardSimilarity(fullTokens, k.fullTokens);
      return dSim >= 0.78 || fSim >= 0.72;
    });

    if (matchIdx >= 0) {
      const target = kept[matchIdx];
      duplicatesList.push(
        `Merged duplicate "${desc.slice(0, 64)}" into "${String(target.tc.description || '').slice(0, 56)}"`
      );
      target.tc = mergeTwoCases(target.tc, tc);
      target.descTokens = normalizeTokensForSimilarity(String(target.tc.description || ''));
      target.fullTokens = normalizeTokensForSimilarity(
        `${target.tc.description || ''} ${target.tc.expected_result || ''}`
      );
      target.descKey = target.descTokens.join(' ');
    } else {
      kept.push({ tc, descTokens, fullTokens, descKey });
    }
  }

  const uniqueCases = kept.map((entry, idx) => ({
    ...entry.tc,
    test_id: `${prefix}${String(startNum + idx).padStart(3, '0')}`,
  }));

  return {
    uniqueCases,
    uniquenessReport: {
      generatedCount: candidates.length,
      uniqueCount: uniqueCases.length,
      mergedDuplicates: Math.max(0, candidates.length - uniqueCases.length),
      duplicatesList: duplicatesList.slice(0, 12),
    },
  };
}

function buildTraceabilityReport(
  analysis: StoryRequirementAnalysisPayload,
  cases: Array<Record<string, unknown>>
): TraceabilityReportPayload {
  const rules = Array.isArray(analysis.businessRules) ? analysis.businessRules : [];
  const regItems = Array.isArray(analysis.regressionItems) ? analysis.regressionItems : [];

  const allRuleRefs = new Set<string>();
  const caseTokenSets = cases.map((tc) => ({
    refs: new Set(normalizeRuleRefList(tc.rule_refs)),
    tokens: new Set(
      normalizeTokensForSimilarity(
        `${tc.section || ''} ${tc.description || ''} ${tc.procedure || ''} ${tc.expected_result || ''}`
      )
    ),
  }));

  for (const c of caseTokenSets) {
    for (const r of c.refs) allRuleRefs.add(r);
  }

  const isTargetCovered = (id: string, text: string): boolean => {
    const normalizedId = id.trim().toUpperCase();
    if (allRuleRefs.has(normalizedId)) return true;

    // Conservative token fallback only when explicit rule_ref wasn't attached
    const targetTokens = normalizeTokensForSimilarity(text);
    if (targetTokens.length < 2) return false;
    return caseTokenSets.some((c) => {
      if (c.refs.size > 0) return false; // trust explicit refs when present
      let hits = 0;
      for (const t of targetTokens) {
        if (c.tokens.has(t)) hits++;
      }
      return hits / targetTokens.length >= 0.6;
    });
  };

  const uncoveredRuleIds: string[] = [];
  for (const rule of rules) {
    if (!isTargetCovered(rule.id, rule.rule)) {
      uncoveredRuleIds.push(rule.id.trim().toUpperCase());
    }
  }

  const uncoveredRegressionIds: string[] = [];
  for (const reg of regItems) {
    if (!isTargetCovered(reg.id, `${reg.feature} ${reg.risk}`)) {
      uncoveredRegressionIds.push(reg.id.trim().toUpperCase());
    }
  }

  return {
    totalRules: rules.length,
    coveredRules: rules.length - uncoveredRuleIds.length,
    uncoveredRuleIds,
    totalRegressionItems: regItems.length,
    coveredRegressionItems: regItems.length - uncoveredRegressionIds.length,
    uncoveredRegressionIds,
  };
}

function buildTestCaseItemSchema() {
  return {
    type: Type.OBJECT,
    properties: {
      test_id: { type: Type.STRING },
      section: { type: Type.STRING, description: 'Grouped logical section, e.g. "A. Settings" or "E. Regression".' },
      description: { type: Type.STRING, description: 'Clear unique "Verify that ..." description.' },
      procedure: { type: Type.STRING, description: 'Numbered atomic steps separated by \\n.' },
      test_data: { type: Type.STRING, description: 'Concrete sample test data values.' },
      expected_result: { type: Type.STRING, description: 'Observable expected outcome using "should".' },
      category: { type: Type.STRING, description: 'Primary testing category from the 12 standard categories.' },
      categories: {
        type: Type.ARRAY,
        items: { type: Type.STRING },
        description: 'All applicable categories from the 12 standard testing dimensions.',
      },
      rule_refs: {
        type: Type.ARRAY,
        items: { type: Type.STRING },
        description: 'Exact Stage 1 IDs verified by this case, e.g. ["BR-01", "BR-03"] or ["REG-02"].',
      },
      execution_mode: {
        type: Type.STRING,
        description: 'Must be "automatable" or "manual".',
      },
      priority: {
        type: Type.STRING,
        description: 'Must be one of: High, Medium, Low.',
      },
      qa_mentor_tip: {
        type: Type.STRING,
        description: 'Short note on the exact defect this test case catches.',
      },
    },
    required: [
      'test_id',
      'section',
      'description',
      'procedure',
      'test_data',
      'expected_result',
      'category',
      'categories',
      'rule_refs',
      'execution_mode',
      'priority',
      'qa_mentor_tip',
    ],
  };
}

async function runTwoStepSeniorQaGeneration(
  ai: GoogleGenAI,
  params: {
    sourceParts: Array<Record<string, unknown>>;
    sourceLabel: string;
    moduleName: string;
    userStory: string;
    acceptanceCriteria: string;
    regressionScope?: string;
    extraContextText?: string;
    coverageAreas: string[];
    prefix: string;
    startNum: number;
    customCount: number | null;
    existingHeaders: string[];
  }
): Promise<{
  analysis: StoryRequirementAnalysisPayload;
  testCases: Array<Record<string, unknown>>;
  coverageReport: CoverageReportItem[];
  traceabilityReport: TraceabilityReportPayload;
  uniquenessReport: UniquenessReportPayload;
}> {
  const effectiveAreas =
    params.coverageAreas.length > 0
      ? params.coverageAreas
      : [...STANDARD_QA_CATEGORIES_12, 'Data & Audit Testing'];

  // ---------- STAGE 1: Requirement, Business-Rule & Regression Blueprint ----------
  const analysisPrompt = `You are a Principal QA Architect performing Stage 1 Requirement Analysis BEFORE writing test cases.
Carefully inspect EVERY sentence of the provided user story, documents, acceptance criteria, and regression scope.

Source: ${params.sourceLabel}
Module / Feature: ${params.moduleName || 'Derived from requirements'}
${params.userStory ? `User Story:\n${params.userStory}\n` : ''}
${params.acceptanceCriteria ? `Acceptance Criteria / Business Rules:\n${params.acceptanceCriteria}\n` : ''}
${params.regressionScope ? `Existing Features / Regression Scope Explicitly Named by QA:\n${params.regressionScope}\n` : ''}
${params.extraContextText || ''}
Target Testing Dimensions: ${effectiveAreas.join(', ')}

Extract a COMPLETE, ID-TRACKED blueprint so ZERO business rules or regression areas can be dropped:
1. sharedSetup: A concise reusable Setup / Preconditions block naming concrete test entities (enabled/disabled configs, default values, actors with exact roles/permissions, sample requests in Approved/Pending/Rejected/Other states, time windows).
2. applicableCategories: Which of the 12 standard testing categories apply.
3. businessRules: Break EVERY distinct acceptance criterion, condition, branch, toggle, state transition, grace/time window (WITHIN grace, EXACT boundary, OUTSIDE grace, combined auto+manual remarks), validation, actor permission, IDOR, token/tamper check, revocation, expiry/stale approval, and concurrency requirement into its OWN atomic object with a sequential ID: BR-01, BR-02, ... Keep it crisp and focused (aim for 10–24 distinct rules; combine identical field validators like "exit and return grace minutes reject negative/decimal" into one rule rather than splitting into redundant duplicates).
4. regressionItems: List concrete existing adjacent modules, settings, QR/feature flows, list screens, or shared workflows that could regress (include EVERY item named in "Existing Features / Regression Scope" PLUS inferred adjacent screens/settings) with sequential IDs: REG-01, REG-02, ... (Aim for 2–6 focused regression items.)
5. businessRulesAndStates: Short plain strings summarizing the key rules/states.
6. regressionAreas: Short plain strings summarizing the regression targets.
7. integrationsAndHardware: External components, channels, APIs, database/audit tables, logging sinks, camera/scanner, mobile app, file upload, or email integrations.
8. securityAndRoles: Every distinct actor/permission/scope/revocation check.
9. uiAndErrorRisks: Slider scrolling/scroll-lock, button reset/Scan Next, two-tab isolation, stale approvals, hardware cleanup, double-click/concurrent submit for write actions, network failure, 500 error, permission denial, and recovery.`;

  let analysis: StoryRequirementAnalysisPayload = {
    sharedSetup: '',
    applicableCategories: [...STANDARD_QA_CATEGORIES_12],
    businessRulesAndStates: [],
    regressionAreas: [],
    businessRules: [],
    regressionItems: [],
    integrationsAndHardware: [],
    securityAndRoles: [],
    uiAndErrorRisks: [],
  };

  try {
    const analysisRes = await generateContentWithFallback(ai, {
      contents: {
        parts: [...params.sourceParts, { text: analysisPrompt }],
      },
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        systemInstruction:
          'You are a Principal QA Architect extracting an exhaustive, ID-tracked blueprint of atomic business rules (BR-01, BR-02, ...) and concrete adjacent regression targets (REG-01, REG-02, ...) before test case authoring.',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            sharedSetup: { type: Type.STRING },
            applicableCategories: { type: Type.ARRAY, items: { type: Type.STRING } },
            businessRules: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  id: { type: Type.STRING, description: 'Sequential ID like BR-01, BR-02' },
                  rule: { type: Type.STRING, description: 'Single atomic testable business rule or branch' },
                  category: { type: Type.STRING, description: 'Primary testing category' },
                },
                required: ['id', 'rule', 'category'],
              },
            },
            regressionItems: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  id: { type: Type.STRING, description: 'Sequential ID like REG-01, REG-02' },
                  feature: { type: Type.STRING, description: 'Existing unaffected feature/screen/setting' },
                  risk: { type: Type.STRING, description: 'Why this existing feature could regress' },
                },
                required: ['id', 'feature', 'risk'],
              },
            },
            businessRulesAndStates: { type: Type.ARRAY, items: { type: Type.STRING } },
            regressionAreas: { type: Type.ARRAY, items: { type: Type.STRING } },
            integrationsAndHardware: { type: Type.ARRAY, items: { type: Type.STRING } },
            securityAndRoles: { type: Type.ARRAY, items: { type: Type.STRING } },
            uiAndErrorRisks: { type: Type.ARRAY, items: { type: Type.STRING } },
          },
          required: [
            'sharedSetup',
            'applicableCategories',
            'businessRules',
            'regressionItems',
            'businessRulesAndStates',
            'regressionAreas',
            'integrationsAndHardware',
            'securityAndRoles',
            'uiAndErrorRisks',
          ],
        },
      },
    });
    const parsedAnalysis = safeParseJson<Partial<StoryRequirementAnalysisPayload>>(
      analysisRes.text,
      {}
    );
    const normalizedRules: BusinessRulePayload[] = Array.isArray(parsedAnalysis.businessRules)
      ? parsedAnalysis.businessRules
          .map((item, idx) => ({
            id: String(item?.id || `BR-${String(idx + 1).padStart(2, '0')}`).trim().toUpperCase(),
            rule: String(item?.rule || '').trim(),
            category: String(item?.category || 'Functional Testing').trim(),
          }))
          .filter((r) => Boolean(r.rule))
      : [];
    const normalizedReg: RegressionItemPayload[] = Array.isArray(parsedAnalysis.regressionItems)
      ? parsedAnalysis.regressionItems
          .map((item, idx) => ({
            id: String(item?.id || `REG-${String(idx + 1).padStart(2, '0')}`).trim().toUpperCase(),
            feature: String(item?.feature || '').trim(),
            risk: String(item?.risk || '').trim(),
          }))
          .filter((r) => Boolean(r.feature))
      : [];

    analysis = {
      sharedSetup: String(parsedAnalysis.sharedSetup || '').trim(),
      applicableCategories: Array.isArray(parsedAnalysis.applicableCategories)
        ? parsedAnalysis.applicableCategories.map(String).filter(Boolean)
        : [...STANDARD_QA_CATEGORIES_12],
      businessRules: normalizedRules,
      regressionItems: normalizedReg,
      businessRulesAndStates:
        Array.isArray(parsedAnalysis.businessRulesAndStates) && parsedAnalysis.businessRulesAndStates.length > 0
          ? parsedAnalysis.businessRulesAndStates.map(String).filter(Boolean)
          : normalizedRules.map((r) => `${r.id}: ${r.rule}`),
      regressionAreas:
        Array.isArray(parsedAnalysis.regressionAreas) && parsedAnalysis.regressionAreas.length > 0
          ? parsedAnalysis.regressionAreas.map(String).filter(Boolean)
          : normalizedReg.map((r) => `${r.id}: ${r.feature}`),
      integrationsAndHardware: Array.isArray(parsedAnalysis.integrationsAndHardware)
        ? parsedAnalysis.integrationsAndHardware.map(String).filter(Boolean)
        : [],
      securityAndRoles: Array.isArray(parsedAnalysis.securityAndRoles)
        ? parsedAnalysis.securityAndRoles.map(String).filter(Boolean)
        : [],
      uiAndErrorRisks: Array.isArray(parsedAnalysis.uiAndErrorRisks)
        ? parsedAnalysis.uiAndErrorRisks.map(String).filter(Boolean)
        : [],
    };
  } catch (stage1Err) {
    console.warn('[QA AI Mentor] Stage 1 analysis skipped due to error:', stage1Err);
  }

  // ---------- STAGE 2: Senior QA Test Suite Authoring with Rule Traceability ----------
  const allBrIds = (analysis.businessRules || []).map((r) => r.id);
  const allRegIds = (analysis.regressionItems || []).map((r) => r.id);

  const countDirective = params.customCount
    ? `Target Number of Test Cases: Generate exactly ${params.customCount} UNIQUE, non-overlapping test cases prioritizing every REG-XX item and the highest-risk BR-XX rules.`
    : `Target Number of Test Cases: Generate the COMPLETE set of unique, atomic test cases needed to cover EVERY SINGLE BR-XX rule (${allBrIds.join(', ') || 'all rules'}) AND EVERY SINGLE REG-XX regression target (${allRegIds.join(', ') || 'all regression targets'}). Typically 25–45 cases for multi-role/multi-state features. Do NOT merge distinct scenarios or silently drop any rule.`;

  const stage2Prompt = `You are a Senior QA Engineer authoring a production-ready, ZERO-DUPLICATE, fully traceable manual test suite from the Stage 1 Blueprint.

Source: ${params.sourceLabel}
Module / Feature: ${params.moduleName || 'General'}
${params.userStory ? `User Story:\n${params.userStory}\n` : ''}
${params.acceptanceCriteria ? `Acceptance Criteria / Business Rules:\n${params.acceptanceCriteria}\n` : ''}
${params.regressionScope ? `Regression Scope (MUST EACH HAVE A DEDICATED TEST CASE):\n${params.regressionScope}\n` : ''}
${params.extraContextText || ''}

=== STAGE 1 BLUEPRINT (EVERY BR-XX AND REG-XX ID MUST BE COVERED) ===
${JSON.stringify(analysis, null, 2)}

Selected Coverage Focus: ${effectiveAreas.join(', ')}

Mandatory Senior QA Rules:
1. RULE TRACEABILITY (CRITICAL): Populate "rule_refs" on EVERY test case with the exact Stage 1 IDs it verifies (e.g., ["BR-01"], ["BR-05", "BR-06"], or ["REG-01"]). Before outputting, verify that EVERY BR-XX and EVERY REG-XX ID appears in at least one test case.
2. STRICT UNIQUENESS (ZERO DUPLICATES): Every single test case MUST verify a DISTINCT condition, state, role, input channel, boundary, or regression target. Do NOT repeat the same scenario under two different sections (e.g., do NOT write two separate "unauthorized staff denied" cases or duplicate "concurrent approval" cases with slightly reworded titles).
3. Organize into logical sections ("A. Settings", "B. Core User Flow", "C. Staff/Admin Actions & Approvals", "D. UI, Device & Session Behaviour", "E. Regression & Integrations").
4. Use these 12 standardized testing dimensions in "categories" (a case may belong to multiple):
   Functional Testing, UI Testing, Positive Testing, Negative Testing, Validation Testing, Boundary Value Testing, Edge Case Testing, Security Testing, Regression Testing, Integration Testing, Compatibility Testing, Error Handling Testing.
5. Do NOT skip:
   - Within grace (no auto-remark), exact boundary, outside grace (combined auto + manual remark), zero/negative/decimal/max-char validation.
   - Separate RBAC tests: (a) no permission, (b) out-of-scope hostel/entity, (c) lower-role calling privileged API, (d) IDOR, (e) tampered token, (f) post-generation revocation.
   - Separate channel/integration tests (browser camera vs image upload vs mobile scanner), DB/audit column persistence, and log sinks.
   - Stale approval / expiry, double-click & two-tab concurrency for primary AND secondary write actions, camera cleanup (close, post-scan, navigate away), slider scroll-lock, Scan Next.
   - Dedicated Regression cases for EVERY REG-XX target (existing settings saved intact, unaffected lists/portals, existing QR/feature flows).
   - Compatibility (browser/device) & Error Handling (network drop, 500 error, camera denial recovery).
6. Set "execution_mode" to "automatable" or "manual".
7. ${countDirective}
8. Test ID Format: Sequential IDs starting at "${params.prefix}${String(params.startNum).padStart(3, '0')}".
${params.existingHeaders.length ? `9. Target Sheet Columns: ${params.existingHeaders.join(', ')}` : ''}

Every test case MUST have atomic numbered steps separated by \\n, concrete test data matching sharedSetup, and expected_result phrased strictly using "should".`;

  const stage2Res = await generateContentWithFallback(ai, {
    contents: {
      parts: [...params.sourceParts, { text: stage2Prompt }],
    },
    config: {
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      systemInstruction:
        'You are a Senior QA Lead enforcing 100% business-rule traceability (rule_refs[]), dedicated regression coverage for every REG-XX item, and strict zero-duplicate uniqueness.',
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.ARRAY,
        items: buildTestCaseItemSchema(),
      },
    },
  });

  const parsedStage2 = safeParseJson<unknown[]>(stage2Res.text, []);
  let combinedRaw: Array<Record<string, unknown>> = Array.isArray(parsedStage2)
    ? (parsedStage2 as Array<Record<string, unknown>>)
    : [];

  // Deduplicate Stage 2 first
  const stage2Deduped = deduplicateTestCases(combinedRaw, params.prefix, params.startNum);
  combinedRaw = stage2Deduped.uniqueCases;

  // ---------- STAGE 3: Deterministic Audit & Targeted Gap-Repair Pass ----------
  let traceabilityReport = buildTraceabilityReport(analysis, combinedRaw);
  const missingRuleIds = traceabilityReport.uncoveredRuleIds;
  const missingRegIds = traceabilityReport.uncoveredRegressionIds;
  const shouldRunRepair =
    !params.customCount && (missingRuleIds.length > 0 || missingRegIds.length > 0);

  let stage3GeneratedCount = 0;
  if (shouldRunRepair) {
    try {
      const missingRulesDetail = (analysis.businessRules || [])
        .filter((r) => missingRuleIds.includes(r.id.toUpperCase()))
        .slice(0, 12);
      const missingRegDetail = (analysis.regressionItems || [])
        .filter((r) => missingRegIds.includes(r.id.toUpperCase()))
        .slice(0, 6);
      const existingSummaries = combinedRaw.map(
        (tc) => `- ${tc.test_id}: ${String(tc.description || '').slice(0, 120)}`
      );

      const repairPrompt = `You are a Principal QA Auditor running Stage 3 Gap Repair.
The suite already has ${combinedRaw.length} unique test cases, but our deterministic traceability checker found UNCOVERED Business Rules and/or Regression Targets.

Module / Feature: ${params.moduleName || 'General'}
Shared Setup: ${analysis.sharedSetup || '(use consistent realistic entities)'}

=== ALREADY COVERED TEST CASES (DO NOT DUPLICATE OR REWORD ANY OF THESE) ===
${existingSummaries.join('\n')}

=== MISSING BUSINESS RULES TO ADD (MUST COVER EVERY ONE) ===
${missingRulesDetail.length > 0 ? JSON.stringify(missingRulesDetail, null, 2) : '(None)'}

=== MISSING REGRESSION TARGETS TO ADD (MUST COVER EVERY ONE) ===
${missingRegDetail.length > 0 ? JSON.stringify(missingRegDetail, null, 2) : '(None)'}

Generate ONLY the NEW, non-duplicate atomic test cases required to cover these exact missing IDs. Tag every generated case with its exact ID in "rule_refs" (e.g., ["BR-07"] or ["REG-02"]). Start numbering at "${params.prefix}${String(params.startNum + combinedRaw.length).padStart(3, '0')}".`;

      const stage3Res = await generateContentWithFallback(ai, {
        contents: {
          parts: [...params.sourceParts, { text: repairPrompt }],
        },
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          systemInstruction:
            'You are a Principal QA Auditor filling ONLY the exact uncovered BR-XX and REG-XX gaps without duplicating any existing test case.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.ARRAY,
            items: buildTestCaseItemSchema(),
          },
        },
      });

      const parsedStage3 = safeParseJson<unknown[]>(stage3Res.text, []);
      if (Array.isArray(parsedStage3) && parsedStage3.length > 0) {
        stage3GeneratedCount = parsedStage3.length;
        combinedRaw = [
          ...combinedRaw,
          ...(parsedStage3 as Array<Record<string, unknown>>),
        ];
      }
    } catch (stage3Err) {
      console.warn('[QA AI Mentor] Stage 3 gap repair skipped due to error:', stage3Err);
    }
  }

  // Final deterministic deduplication + re-sequencing across Stage 2 + Stage 3
  const finalDeduped = deduplicateTestCases(combinedRaw, params.prefix, params.startNum);
  const testCases = finalDeduped.uniqueCases;
  const uniquenessReport: UniquenessReportPayload = {
    generatedCount: stage2Deduped.uniquenessReport.generatedCount + stage3GeneratedCount,
    uniqueCount: testCases.length,
    mergedDuplicates:
      stage2Deduped.uniquenessReport.mergedDuplicates + finalDeduped.uniquenessReport.mergedDuplicates,
    duplicatesList: [
      ...stage2Deduped.uniquenessReport.duplicatesList,
      ...finalDeduped.uniquenessReport.duplicatesList,
    ].slice(0, 12),
  };

  traceabilityReport = buildTraceabilityReport(analysis, testCases);
  const coverageReport = buildServerCoverageReport(testCases);

  return {
    analysis,
    testCases,
    coverageReport,
    traceabilityReport,
    uniquenessReport,
  };
}

app.post('/api/qa/from-user-story', async (req, res) => {
  try {
    const {
      userStory,
      acceptanceCriteria,
      regressionScope,
      moduleName,
      idPrefix,
      startNumber,
      coverageAreas,
      countMode,
      count,
      existingHeaders,
    } = req.body as {
      userStory?: string;
      acceptanceCriteria?: string;
      regressionScope?: string;
      moduleName?: string;
      idPrefix?: string;
      startNumber?: number;
      coverageAreas?: string[];
      countMode?: 'auto' | 'custom';
      count?: number;
      existingHeaders?: string[];
    };

    if ((!userStory || !userStory.trim()) && (!acceptanceCriteria || !acceptanceCriteria.trim())) {
      return res.status(400).json({ error: 'Please enter a user story or acceptance criteria before generating test cases.' });
    }

    const prefix = (idPrefix || 'TC_').trim();
    const startNum = Number.isFinite(startNumber) && Number(startNumber) > 0 ? Number(startNumber) : 1;
    const isCustomCount = countMode === 'custom' && Number.isFinite(Number(count)) && Number(count) > 0;
    const customCount = isCustomCount ? Math.min(Math.max(Math.round(Number(count)), 1), 60) : null;

    const ai = getGenAIClient();
    const result = await runTwoStepSeniorQaGeneration(ai, {
      sourceParts: [],
      sourceLabel: 'User Story & Acceptance Criteria',
      moduleName: moduleName || 'General',
      userStory: userStory?.trim() || '',
      acceptanceCriteria: acceptanceCriteria?.trim() || '',
      regressionScope: regressionScope?.trim() || '',
      coverageAreas: Array.isArray(coverageAreas) ? coverageAreas : [],
      prefix,
      startNum,
      customCount,
      existingHeaders: Array.isArray(existingHeaders) ? existingHeaders : [],
    });

    return res.json(result);
  } catch (err: any) {
    const formatted = formatGeminiError(err);
    return res.status(formatted.status).json({ error: formatted.message });
  }
});

/**
 * Feature 4a-2: Create structured Test Cases from uploaded PDF / Excel / CSV requirement documents
 * (optionally combined with typed User Story & Acceptance Criteria).
 */
const ALLOWED_DOC_MIMES = new Set([
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-excel',
  'text/csv',
  'application/csv',
]);
const ALLOWED_EXCEL_EXTS = new Set(['.xlsx', '.xls', '.csv']);

function isPdfFile(file: { mimetype?: string; originalname?: string }): boolean {
  const mime = (file.mimetype || '').toLowerCase();
  const ext = path.extname(file.originalname || '').toLowerCase();
  return mime === 'application/pdf' || ext === '.pdf';
}

function isExcelFile(file: { mimetype?: string; originalname?: string }): boolean {
  const mime = (file.mimetype || '').toLowerCase();
  const ext = path.extname(file.originalname || '').toLowerCase();
  return (
    ALLOWED_EXCEL_EXTS.has(ext) ||
    mime === 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' ||
    mime === 'application/vnd.ms-excel' ||
    mime === 'text/csv' ||
    mime === 'application/csv'
  );
}

function parseSpreadsheetBufferToText(buffer: Buffer, fileName: string, maxChars = 24000): string {
  const workbook = XLSX.read(buffer, { type: 'buffer', cellDates: true });
  const parts: string[] = [];
  let totalChars = 0;

  for (const sheetName of workbook.SheetNames.slice(0, 12)) {
    const sheet = workbook.Sheets[sheetName];
    if (!sheet) continue;
    const rawRows = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
      header: 1,
      defval: '',
      blankrows: false,
    });
    if (!rawRows || rawRows.length === 0) continue;

    const lines: string[] = [`[Excel Sheet: ${sheetName} in ${fileName} (${rawRows.length} rows)]`];
    for (let r = 0; r < Math.min(rawRows.length, 250); r++) {
      const row = Array.isArray(rawRows[r]) ? rawRows[r] : [];
      const cells = row
        .slice(0, 20)
        .map((cell) => {
          if (cell instanceof Date) return cell.toISOString().slice(0, 10);
          return String(cell ?? '').replace(/\s+/g, ' ').trim();
        });
      if (cells.some(Boolean)) {
        lines.push(`Row ${r + 1}: ${cells.join(' | ')}`);
      }
    }

    const section = lines.join('\n');
    if (totalChars + section.length > maxChars) {
      const remaining = Math.max(0, maxChars - totalChars);
      if (remaining > 200) {
        parts.push(`${section.slice(0, remaining)}\n... (truncated)`);
      }
      break;
    }
    parts.push(section);
    totalChars += section.length;
  }

  return parts.join('\n\n') || `(Spreadsheet "${fileName}" had no readable rows)`;
}

const storyDocUpload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 25 * 1024 * 1024, // 25 MB max per PDF/Excel file
    files: 5,
  },
  fileFilter: (_req, file, cb) => {
    if (!isPdfFile(file) && !isExcelFile(file)) {
      cb(
        new Error(
          `Unsupported document "${file.originalname}". Upload PDF (.pdf) or Excel/CSV (.xlsx, .xls, .csv) files.`
        )
      );
      return;
    }
    cb(null, true);
  },
});

app.post('/api/qa/from-document', (req, res) => {
  storyDocUpload.array('files', 5)(req, res, async (uploadErr: any) => {
    if (uploadErr) {
      const message =
        uploadErr?.code === 'LIMIT_FILE_SIZE'
          ? 'Each uploaded PDF or Excel file must be 25 MB or smaller.'
          : uploadErr?.code === 'LIMIT_FILE_COUNT'
          ? 'Upload up to 5 PDF or Excel files at a time.'
          : uploadErr?.message || 'Could not process uploaded document(s).';
      return res.status(400).json({ error: message });
    }

    const files = (req.files as Express.Multer.File[]) || [];
    const userStory = typeof req.body?.userStory === 'string' ? req.body.userStory.trim() : '';
    const acceptanceCriteria =
      typeof req.body?.acceptanceCriteria === 'string' ? req.body.acceptanceCriteria.trim() : '';
    const regressionScope =
      typeof req.body?.regressionScope === 'string' ? req.body.regressionScope.trim() : '';
    const moduleName = typeof req.body?.moduleName === 'string' ? req.body.moduleName.trim() : '';
    const prefix = (typeof req.body?.idPrefix === 'string' ? req.body.idPrefix.trim() : '') || 'TC_';
    const startNumRaw = Number(req.body?.startNumber);
    const startNum = Number.isFinite(startNumRaw) && startNumRaw > 0 ? Math.round(startNumRaw) : 1;
    const countMode = req.body?.countMode === 'custom' ? 'custom' : 'auto';
    const countRaw = Number(req.body?.count);
    const customCount =
      countMode === 'custom' && Number.isFinite(countRaw) && countRaw > 0
        ? Math.min(Math.max(Math.round(countRaw), 1), 60)
        : null;

    if (files.length === 0 && !userStory && !acceptanceCriteria) {
      return res.status(400).json({
        error: 'Upload at least one PDF/Excel file or enter a user story before generating test cases.',
      });
    }

    let coverageAreas: string[] = [];
    if (typeof req.body?.coverageAreas === 'string' && req.body.coverageAreas.trim()) {
      try {
        const parsedAreas = JSON.parse(req.body.coverageAreas);
        if (Array.isArray(parsedAreas)) {
          coverageAreas = parsedAreas.map((a) => String(a));
        }
      } catch {
        coverageAreas = [];
      }
    }

    let existingHeaders: string[] = [];
    if (typeof req.body?.existingHeaders === 'string' && req.body.existingHeaders.trim()) {
      try {
        const parsedHeaders = JSON.parse(req.body.existingHeaders);
        if (Array.isArray(parsedHeaders)) {
          existingHeaders = parsedHeaders.map((h) => String(h));
        }
      } catch {
        existingHeaders = [];
      }
    }

    const ai = getGenAIClient();
    const tempFilesToClean: string[] = [];
    const uploadedGeminiFiles: string[] = [];

    try {
      const contentParts: Array<Record<string, unknown>> = [];
      const excelSections: string[] = [];
      const analyzedFiles: string[] = [];

      for (const file of files) {
        if (isPdfFile(file)) {
          analyzedFiles.push(file.originalname);
          if (file.buffer.length <= 15 * 1024 * 1024) {
            contentParts.push({
              inlineData: {
                mimeType: 'application/pdf',
                data: file.buffer.toString('base64'),
              },
            });
          } else {
            const tempPath = path.join(os.tmpdir(), `qa-doc-${crypto.randomUUID()}.pdf`);
            await fs.writeFile(tempPath, file.buffer);
            tempFilesToClean.push(tempPath);

            const uploaded = await ai.files.upload({
              file: tempPath,
              config: { mimeType: 'application/pdf' },
            });
            if (!uploaded.name) {
              throw new Error(`Uploaded PDF "${file.originalname}" did not return a file handle.`);
            }
            uploadedGeminiFiles.push(uploaded.name);

            let fileState = uploaded;
            for (let attempt = 0; attempt < 20; attempt++) {
              if (fileState.state === 'ACTIVE') break;
              if (fileState.state === 'FAILED') {
                throw new Error(`PDF processing failed for "${file.originalname}".`);
              }
              await new Promise((resolve) => setTimeout(resolve, 1200));
              fileState = await ai.files.get({ name: uploaded.name });
            }
            if (!fileState.uri) {
              throw new Error(`Uploaded PDF "${file.originalname}" was not ready for analysis.`);
            }
            contentParts.push({
              fileData: {
                fileUri: fileState.uri,
                mimeType: 'application/pdf',
              },
            });
          }
        } else if (isExcelFile(file)) {
          try {
            const parsedSheetText = parseSpreadsheetBufferToText(file.buffer, file.originalname);
            excelSections.push(parsedSheetText);
            analyzedFiles.push(file.originalname);
          } catch {
            return res.status(400).json({
              error: `Could not read Excel/CSV file "${file.originalname}". Ensure it is a valid, unencrypted .xlsx, .xls, or .csv file.`,
            });
          }
        }
      }

      const excelContext =
        excelSections.length > 0
          ? `\nUploaded Excel / CSV Spreadsheet Contents:\n${excelSections.join('\n\n')}\n`
          : '';

      const result = await runTwoStepSeniorQaGeneration(ai, {
        sourceParts: contentParts,
        sourceLabel: `Uploaded Requirement Document(s): ${analyzedFiles.join(', ') || '(None)'}`,
        moduleName: moduleName || 'Derived from Uploaded Document',
        userStory,
        acceptanceCriteria,
        regressionScope,
        extraContextText: excelContext,
        coverageAreas,
        prefix,
        startNum,
        customCount,
        existingHeaders,
      });

      return res.json({
        ...result,
        analyzedFiles,
      });
    } catch (err: any) {
      const formatted = formatGeminiError(err);
      return res.status(formatted.status).json({ error: formatted.message });
    } finally {
      for (const tempPath of tempFilesToClean) {
        await fs.unlink(tempPath).catch(() => {});
      }
      for (const remoteName of uploadedGeminiFiles) {
        await ai.files.delete({ name: remoteName }).catch(() => {});
      }
    }
  });
});

/**
 * Feature 4b: Give suggestions / request additional or refined test cases after generating from a User Story
 */
app.post('/api/qa/story-suggestions', async (req, res) => {
  try {
    const {
      userStory,
      acceptanceCriteria,
      moduleName,
      idPrefix,
      nextNumber,
      existingCases,
      userSuggestion,
      mode,
    } = req.body as {
      userStory?: string;
      acceptanceCriteria?: string;
      moduleName?: string;
      idPrefix?: string;
      nextNumber?: number;
      existingCases?: Array<Record<string, unknown>>;
      userSuggestion?: string;
      mode?: 'append' | 'refine';
    };

    if (!Array.isArray(existingCases) || existingCases.length === 0) {
      return res.status(400).json({ error: 'Generate test cases first before applying suggestions.' });
    }

    const actionMode = mode === 'refine' ? 'refine' : 'append';
    const prefix = (idPrefix || 'TC_').trim();
    const startNum = Number.isFinite(nextNumber) && Number(nextNumber) > 0 ? Number(nextNumber) : existingCases.length + 1;
    const suggestionText = (userSuggestion || '').trim();

    if (actionMode === 'refine' && !suggestionText) {
      return res.status(400).json({ error: 'Enter a suggestion or change request to refine the existing test cases.' });
    }

    const ai = getGenAIClient();
    const prompt =
      actionMode === 'refine'
        ? `You are a Senior QA Engineer refining a drafted test case suite based on a tester's suggestion.

Module / Feature: ${moduleName || 'General'}
Original User Story:
${userStory || '(Not provided)'}

Acceptance Criteria:
${acceptanceCriteria || '(None)'}

Tester's Suggestion / Feedback:
${suggestionText}

Current Drafted Test Cases JSON:
${JSON.stringify(existingCases)}

Apply the tester's suggestion carefully across the suite (update wording, steps, test data, UI checks, or add/split cases as requested while preserving valid existing cases). Return the complete updated list of test cases plus a concise 1-2 sentence summary of what changed.`
        : `You are a Senior QA Engineer reviewing a drafted test case suite and adding follow-up / missing test cases.

Module / Feature: ${moduleName || 'General'}
Original User Story:
${userStory || '(Not provided)'}

Acceptance Criteria:
${acceptanceCriteria || '(None)'}

Current Drafted Test Cases JSON:
${JSON.stringify(existingCases)}

${
  suggestionText
    ? `Tester's Specific Suggestion / Additional Coverage Request:\n${suggestionText}\n\nGenerate ONLY the NEW additional test cases needed to fulfill this suggestion without duplicating existing cases.`
    : `Review the drafted test cases against the user story and suggest ONLY the NEW important missing test cases (e.g., overlooked UI checks, negative flows, boundary inputs, permissions, duplicate/concurrency edge cases) without duplicating existing cases.`
}

Number the new test cases sequentially starting from "${prefix}${String(startNum).padStart(3, '0')}". Return ONLY the new test cases to append plus a concise 1-2 sentence mentor summary explaining the added coverage.`;

    const response = await generateContentWithFallback(ai, {
      contents: prompt,
      config: {
        systemInstruction:
          'You are a Senior QA Engineer collaborating with a tester. Produce realistic, concrete, non-duplicate test cases with numbered procedures, real sample test data, and expected_result strictly phrased as what the system SHOULD perform (using "should").',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            summary: {
              type: Type.STRING,
              description: '1-2 sentence summary of the suggestions applied or added.',
            },
            testCases: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  test_id: { type: Type.STRING },
                  section: { type: Type.STRING },
                  description: { type: Type.STRING },
                  procedure: { type: Type.STRING },
                  test_data: { type: Type.STRING },
                  expected_result: {
                    type: Type.STRING,
                    description: 'Expected outcome stating what the system SHOULD perform (using "should").',
                  },
                  category: { type: Type.STRING },
                  categories: { type: Type.ARRAY, items: { type: Type.STRING } },
                  execution_mode: { type: Type.STRING, description: '"automatable" or "manual"' },
                  rule_refs: { type: Type.ARRAY, items: { type: Type.STRING } },
                  priority: { type: Type.STRING },
                  qa_mentor_tip: { type: Type.STRING },
                },
                required: [
                  'test_id',
                  'section',
                  'description',
                  'procedure',
                  'test_data',
                  'expected_result',
                  'category',
                  'categories',
                  'rule_refs',
                  'execution_mode',
                  'priority',
                  'qa_mentor_tip',
                ],
              },
            },
          },
          required: ['summary', 'testCases'],
        },
      },
    });

    const parsed = safeParseJson<any>(response.text, {});
    const rawNewCases = Array.isArray(parsed.testCases)
      ? (parsed.testCases as Array<Record<string, unknown>>)
      : [];
    const deduped =
      actionMode === 'append'
        ? deduplicateTestCases(rawNewCases, prefix, startNum, existingCases)
        : deduplicateTestCases(rawNewCases, prefix, 1, []);
    const duplicateNote =
      deduped.uniquenessReport.mergedDuplicates > 0
        ? ` (${deduped.uniquenessReport.mergedDuplicates} duplicate${deduped.uniquenessReport.mergedDuplicates === 1 ? '' : 's'} filtered automatically.)`
        : '';

    return res.json({
      summary: `${typeof parsed.summary === 'string' ? parsed.summary : ''}${duplicateNote}`.trim(),
      testCases: deduped.uniqueCases,
      uniquenessReport: deduped.uniquenessReport,
    });
  } catch (err: any) {
    const formatted = formatGeminiError(err);
    return res.status(formatted.status).json({ error: formatted.message });
  }
});

/**
 * Feature 5: Correct & polish a tester's Actual Result note and suggest Pass/Fail/Blocked status
 */
app.post('/api/qa/polish-actual-result', async (req, res) => {
  try {
    const { testId, description, expectedResult, rawActualResult } = req.body as {
      testId?: string;
      description?: string;
      expectedResult?: string;
      rawActualResult?: string;
    };

    if (!rawActualResult || !rawActualResult.trim()) {
      return res.status(400).json({ error: 'Enter an Actual Result note first so QA AI Mentor can correct or polish it.' });
    }

    const ai = getGenAIClient();
    const prompt = `You are a Senior QA Lead helping a tester write a clear, accurate, bug-report-ready Actual Result.

Test ID: ${testId || '(none)'}
Test Description: ${description || '(none)'}
Expected Result (what the system should perform): ${expectedResult || '(none)'}
Tester's Draft Actual Result:
${rawActualResult.trim()}

Rewrite and correct the Actual Result so it clearly describes WHAT THE SYSTEM CURRENTLY PERFORMS (observed actual behavior during execution — e.g., "Currently, the system displays...", "Clicking Save returns...", "The page redirects to..."). Do NOT use prescriptive "should" phrasing in Actual Result (that belongs in Expected Result). Keep it concise, objective, grammatically clean, and directly comparable to the Expected Result without inventing facts the tester did not observe. Also recommend the matching execution status ("Pass", "Fail", "Blocked", or "Untested") and a 1-sentence note.`;

    const response = await generateContentWithFallback(ai, {
      contents: prompt,
      config: {
        systemInstruction:
          'You are a Senior QA Lead. Rewrite tester Actual Results strictly as what the system CURRENTLY performs / actually did during execution (never using "should"). Never invent test observations.',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            correctedActualResult: {
              type: Type.STRING,
              description: 'Clean, objective Actual Result describing what the system currently performs during execution (never using "should").',
            },
            suggestedStatus: {
              type: Type.STRING,
              description: 'One of: Pass, Fail, Blocked, Untested.',
            },
            note: {
              type: Type.STRING,
              description: 'Short 1-sentence explanation of the correction and status recommendation.',
            },
          },
          required: ['correctedActualResult', 'suggestedStatus', 'note'],
        },
      },
    });

    const parsed = safeParseJson(response.text, {});
    return res.json(parsed);
  } catch (err: any) {
    const formatted = formatGeminiError(err);
    return res.status(formatted.status).json({ error: formatted.message });
  }
});

/**
 * Feature 6: Explain a developer-provided test case & description in plain QA terms
 * and convert it into structured, immediately executable QA test case(s).
 */
app.post('/api/qa/explain-dev-testcase', async (req, res) => {
  try {
    const {
      devTestCase,
      devDescription,
      moduleName,
      idPrefix,
      startNumber,
      existingHeaders,
    } = req.body as {
      devTestCase?: string;
      devDescription?: string;
      moduleName?: string;
      idPrefix?: string;
      startNumber?: number;
      existingHeaders?: string[];
    };

    if ((!devTestCase || !devTestCase.trim()) && (!devDescription || !devDescription.trim())) {
      return res.status(400).json({ error: 'Enter the test case or description provided by the developer.' });
    }

    const prefix = (idPrefix || 'TC_').trim();
    const startNum = Number.isFinite(startNumber) && Number(startNumber) > 0 ? Number(startNumber) : 1;
    const ai = getGenAIClient();

    const prompt = `You are a Senior QA Lead translating a developer's test case and technical description for a QA tester.

Module / Feature: ${moduleName || 'General'}
Developer-Provided Test Case / Title:
${devTestCase?.trim() || '(Not provided)'}

Developer-Provided Description / Technical Notes:
${devDescription?.trim() || '(Not provided)'}

${existingHeaders?.length ? `Target Sheet Columns: ${existingHeaders.join(', ')}` : ''}
Test ID Format: Sequential IDs starting at "${prefix}${String(startNum).padStart(3, '0')}".

Provide:
1. plainEnglishSummary: A crystal-clear, jargon-free explanation of what the developer built or changed and why this test matters.
2. whatToVerify: 3-6 concise, practical verification checkpoints for the tester.
3. keyTermsExplained: Decode any technical/developer terms, acronyms, APIs, or implementation details mentioned into plain QA language.
4. risksAndWatchouts: 2-4 regression risks, UI side effects, or edge cases the tester should watch closely.
5. testCases: Convert the developer's input into the appropriate number of structured, immediately executable QA test cases (with concrete sample test_data, numbered steps, clear expected_result phrased strictly as what the system SHOULD perform using "should", and leave actual_result empty for the tester to record what the system currently performs during execution).`;

    const response = await generateContentWithFallback(ai, {
      contents: prompt,
      config: {
        systemInstruction:
          'You are a Senior QA Lead bridging engineering and QA. Explain technical developer notes clearly in plain language and produce structured, immediately executable test cases. Every expected_result MUST state what the system SHOULD perform (using "should").',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            plainEnglishSummary: {
              type: Type.STRING,
              description: 'Clear 2-4 sentence plain-English explanation of the developer test case and description.',
            },
            whatToVerify: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: 'Concrete bullet points of what the tester should check.',
            },
            keyTermsExplained: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  term: { type: Type.STRING },
                  meaning: { type: Type.STRING },
                },
                required: ['term', 'meaning'],
              },
              description: 'Technical or developer terms explained in simple QA language.',
            },
            risksAndWatchouts: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: 'Edge cases, regression risks, or subtle failure points to watch.',
            },
            testCases: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  test_id: { type: Type.STRING },
                  section: { type: Type.STRING },
                  description: { type: Type.STRING },
                  procedure: { type: Type.STRING },
                  test_data: { type: Type.STRING },
                  expected_result: {
                    type: Type.STRING,
                    description: 'Expected outcome stating what the system SHOULD perform (using "should").',
                  },
                  category: { type: Type.STRING },
                  priority: { type: Type.STRING },
                  qa_mentor_tip: { type: Type.STRING },
                },
                required: [
                  'test_id',
                  'section',
                  'description',
                  'procedure',
                  'test_data',
                  'expected_result',
                  'category',
                  'priority',
                  'qa_mentor_tip',
                ],
              },
            },
          },
          required: [
            'plainEnglishSummary',
            'whatToVerify',
            'keyTermsExplained',
            'risksAndWatchouts',
            'testCases',
          ],
        },
      },
    });

    const parsed = safeParseJson(response.text, {});
    return res.json(parsed);
  } catch (err: any) {
    const formatted = formatGeminiError(err);
    return res.status(formatted.status).json({ error: formatted.message });
  }
});

const ALLOWED_MEDIA_MIMES = new Set([
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
  'image/gif',
  'video/mp4',
  'video/webm',
  'video/quicktime',
  'application/pdf',
]);

const ALLOWED_ZIP_MIMES = new Set([
  'application/zip',
  'application/x-zip-compressed',
  'multipart/x-zip',
]);

const EXT_TO_MEDIA_MIME: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.mov': 'video/quicktime',
  '.pdf': 'application/pdf',
};

const ALLOWED_ZIP_TEXT_EXTS = new Set(['.txt', '.md', '.json', '.csv', '.log']);

const MIME_EXTENSIONS: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'video/mp4': 'mp4',
  'video/webm': 'webm',
  'video/quicktime': 'mov',
  'application/pdf': 'pdf',
};

function isZipUpload(file: Express.Multer.File): boolean {
  const mime = (file.mimetype || '').toLowerCase();
  const ext = path.extname(file.originalname || '').toLowerCase();
  return ALLOWED_ZIP_MIMES.has(mime) || (ext === '.zip' && (mime === 'application/octet-stream' || mime === ''));
}

const mediaUpload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 40 * 1024 * 1024, // 40 MB max per uploaded file (supports ZIP bundles)
    files: 5,
  },
  fileFilter: (_req, file, cb) => {
    const mime = (file.mimetype || '').toLowerCase();
    const isSupported =
      ALLOWED_MEDIA_MIMES.has(mime) ||
      ALLOWED_DOC_MIMES.has(mime) ||
      isPdfFile(file) ||
      isExcelFile(file) ||
      isZipUpload(file);
    if (!isSupported) {
      cb(
        new Error(
          `Unsupported file type "${file.mimetype || file.originalname}". Attach PNG, JPG, WEBP, GIF screenshots, MP4, WEBM, MOV videos, PDF documents, Excel/CSV spreadsheets (.xlsx, .xls, .csv), or a ZIP archive.`
        )
      );
      return;
    }
    cb(null, true);
  },
});

function sanitizeHttpUrl(raw?: string): string {
  const trimmed = (raw || '').trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
    return '';
  } catch {
    return '';
  }
}

function sanitizeSpecFileStem(raw?: string): string {
  const cleaned = (raw || '')
    .toLowerCase()
    .replace(/\.spec\.js$/i, '')
    .replace(/\.js$/i, '')
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 56);
  return cleaned.length >= 2 ? cleaned : 'media-qa-flow';
}

interface ExtractedMediaFile {
  displayName: string;
  mimeType: string;
  buffer: Buffer;
}

interface ExtractedTextContext {
  displayName: string;
  content: string;
}

/**
 * Feature 7: Attach screenshot(s), video(s), and/or ZIP archives -> Run UI/functional QA checks,
 * create structured test cases, generate a Playwright + JS automated test suite,
 * and outline future automation scope.
 */
app.post('/api/qa/analyze-media', (req, res) => {
  mediaUpload.array('files', 5)(req, res, async (uploadErr: any) => {
    if (uploadErr) {
      const message =
        uploadErr?.code === 'LIMIT_FILE_SIZE'
          ? 'Each uploaded file must be 40 MB or smaller.'
          : uploadErr?.code === 'LIMIT_FILE_COUNT'
          ? 'Attach up to 5 files (screenshots, videos, or ZIP archives) at a time.'
          : uploadErr?.message || 'Could not process attached media files.';
      return res.status(400).json({ error: message });
    }

    const files = (req.files as Express.Multer.File[]) || [];
    if (files.length === 0) {
      return res.status(400).json({ error: 'Attach at least one screenshot, video, or ZIP file to analyze.' });
    }
    const emptyFile = files.find((f) => !f.size || f.size === 0 || (f.buffer && f.buffer.length === 0));
    if (emptyFile) {
      return res.status(400).json({
        error: `Uploaded file "${emptyFile.originalname}" is empty (0 bytes). Please upload a valid non-empty file.`,
      });
    }

    const moduleName = typeof req.body?.moduleName === 'string' ? req.body.moduleName.trim() : '';
    const notes = typeof req.body?.notes === 'string' ? req.body.notes.trim() : '';
    const targetUrl = sanitizeHttpUrl(typeof req.body?.targetUrl === 'string' ? req.body.targetUrl : '');
    const prefix = (typeof req.body?.idPrefix === 'string' ? req.body.idPrefix.trim() : '') || 'TC_';
    const startNumRaw = Number(req.body?.startNumber);
    const startNum = Number.isFinite(startNumRaw) && startNumRaw > 0 ? Math.round(startNumRaw) : 1;

    let existingHeaders: string[] = [];
    if (typeof req.body?.existingHeaders === 'string' && req.body.existingHeaders.trim()) {
      try {
        const parsedHeaders = JSON.parse(req.body.existingHeaders);
        if (Array.isArray(parsedHeaders)) {
          existingHeaders = parsedHeaders.map((h) => String(h));
        }
      } catch {
        existingHeaders = [];
      }
    }

    const ai = getGenAIClient();
    const tempFilesToClean: string[] = [];
    const uploadedGeminiFiles: string[] = [];

    try {
      const extractedMedia: ExtractedMediaFile[] = [];
      const extractedTexts: ExtractedTextContext[] = [];
      const analyzedFileNames: string[] = [];

      const MAX_EXTRACTED_MEDIA = 10;
      const MAX_EXTRACTED_TEXTS = 5;
      const MAX_SINGLE_MEDIA_BYTES = 25 * 1024 * 1024;
      const MAX_TOTAL_UNCOMPRESSED_BYTES = 40 * 1024 * 1024;
      const MAX_ZIP_ENTRIES_INSPECTED = 100;
      let cumulativeUncompressedBytes = 0;

      for (const file of files) {
        if (isZipUpload(file)) {
          let zip: JSZip;
          try {
            zip = await JSZip.loadAsync(file.buffer);
          } catch {
            return res.status(400).json({
              error: `Could not read ZIP archive "${file.originalname}". Ensure it is a valid, unencrypted .zip file.`,
            });
          }

          const entries = Object.values(zip.files).slice(0, MAX_ZIP_ENTRIES_INSPECTED);
          for (const entry of entries) {
            if (entry.dir) continue;
            const entryName = entry.name || '';
            // Zip Slip & hidden OS metadata guards (never writes archive paths to disk)
            if (
              !entryName ||
              entryName.startsWith('/') ||
              entryName.startsWith('\\') ||
              entryName.includes('..') ||
              entryName.startsWith('__MACOSX/') ||
              path.posix.basename(entryName).startsWith('.')
            ) {
              continue;
            }

            const ext = path.posix.extname(entryName).toLowerCase();
            const mediaMime = EXT_TO_MEDIA_MIME[ext];

            if (mediaMime && extractedMedia.length < MAX_EXTRACTED_MEDIA) {
              const entryBuf = await entry.async('nodebuffer');
              if (entryBuf.length > MAX_SINGLE_MEDIA_BYTES) {
                continue;
              }
              cumulativeUncompressedBytes += entryBuf.length;
              if (cumulativeUncompressedBytes > MAX_TOTAL_UNCOMPRESSED_BYTES) {
                return res.status(400).json({
                  error:
                    'Uncompressed contents of the ZIP archive exceed the 40 MB safety limit. Split large recordings into smaller archives.',
                });
              }
              const safeLabel = `${file.originalname}/${path.posix.basename(entryName)}`;
              extractedMedia.push({
                displayName: safeLabel,
                mimeType: mediaMime,
                buffer: entryBuf,
              });
              analyzedFileNames.push(safeLabel);
            } else if (
              (ext === '.xlsx' || ext === '.xls') &&
              extractedTexts.length < MAX_EXTRACTED_TEXTS
            ) {
              const entryBuf = await entry.async('nodebuffer');
              if (entryBuf.length > MAX_SINGLE_MEDIA_BYTES) continue;
              cumulativeUncompressedBytes += entryBuf.length;
              if (cumulativeUncompressedBytes > MAX_TOTAL_UNCOMPRESSED_BYTES) {
                return res.status(400).json({
                  error: 'Uncompressed contents of the ZIP archive exceed the 40 MB safety limit.',
                });
              }
              const safeLabel = `${file.originalname}/${path.posix.basename(entryName)}`;
              try {
                extractedTexts.push({
                  displayName: safeLabel,
                  content: parseSpreadsheetBufferToText(entryBuf, safeLabel, 14000),
                });
                analyzedFileNames.push(safeLabel);
              } catch {
                // Skip unreadable spreadsheet inside archive
              }
            } else if (
              ALLOWED_ZIP_TEXT_EXTS.has(ext) &&
              extractedTexts.length < MAX_EXTRACTED_TEXTS
            ) {
              const entryBuf = await entry.async('nodebuffer');
              if (entryBuf.length > 128 * 1024) continue;
              cumulativeUncompressedBytes += entryBuf.length;
              if (cumulativeUncompressedBytes > MAX_TOTAL_UNCOMPRESSED_BYTES) {
                return res.status(400).json({
                  error: 'Uncompressed contents of the ZIP archive exceed the 40 MB safety limit.',
                });
              }
              const safeLabel = `${file.originalname}/${path.posix.basename(entryName)}`;
              extractedTexts.push({
                displayName: safeLabel,
                content: entryBuf.toString('utf8').slice(0, 12000),
              });
              analyzedFileNames.push(safeLabel);
            }
          }
        } else if (isExcelFile(file)) {
          if (file.size > MAX_SINGLE_MEDIA_BYTES) {
            return res.status(400).json({
              error: `"${file.originalname}" exceeds the 25 MB limit for Excel/CSV files.`,
            });
          }
          try {
            extractedTexts.push({
              displayName: file.originalname,
              content: parseSpreadsheetBufferToText(file.buffer, file.originalname, 24000),
            });
            analyzedFileNames.push(file.originalname);
          } catch {
            return res.status(400).json({
              error: `Could not read Excel/CSV file "${file.originalname}". Ensure it is a valid, unencrypted .xlsx, .xls, or .csv file.`,
            });
          }
        } else {
          if (file.size > MAX_SINGLE_MEDIA_BYTES) {
            return res.status(400).json({
              error: `"${file.originalname}" exceeds the 25 MB limit for individual screenshots, videos, or PDFs.`,
            });
          }
          const rawMime = (file.mimetype || '').toLowerCase();
          const normalizedMime = isPdfFile(file)
            ? 'application/pdf'
            : rawMime === 'image/jpg'
            ? 'image/jpeg'
            : rawMime;
          extractedMedia.push({
            displayName: file.originalname,
            mimeType: normalizedMime,
            buffer: file.buffer,
          });
          analyzedFileNames.push(file.originalname);
        }
      }

      if (extractedMedia.length === 0 && extractedTexts.length === 0) {
        return res.status(400).json({
          error:
            'No supported screenshots (PNG, JPG, WEBP, GIF), videos (MP4, WEBM, MOV), PDFs, Excel/CSV spreadsheets (.xlsx, .xls, .csv), or QA text/log files were found inside your attachment(s).',
        });
      }

      const mediaParts: Array<Record<string, unknown>> = [];
      const fileInventoryLines: string[] = [];

      for (const item of extractedMedia) {
        const kind =
          item.mimeType === 'application/pdf'
            ? 'PDF document'
            : item.mimeType.startsWith('video/')
            ? 'Video recording'
            : 'Screenshot';
        fileInventoryLines.push(
          `- ${kind}: ${item.displayName} (${item.mimeType}, ${(item.buffer.length / (1024 * 1024)).toFixed(2)} MB)`
        );

        if (item.buffer.length <= 15 * 1024 * 1024) {
          mediaParts.push({
            inlineData: {
              mimeType: item.mimeType,
              data: item.buffer.toString('base64'),
            },
          });
        } else {
          // Use Gemini Files API for larger videos/PDFs (15MB–25MB) and clean up in finally
          const ext = MIME_EXTENSIONS[item.mimeType] || 'bin';
          const tempPath = path.join(os.tmpdir(), `qa-media-${crypto.randomUUID()}.${ext}`);
          await fs.writeFile(tempPath, item.buffer);
          tempFilesToClean.push(tempPath);

          const uploaded = await ai.files.upload({
            file: tempPath,
            config: { mimeType: item.mimeType },
          });

          if (!uploaded.name) {
            throw new Error(`Uploaded media file "${item.displayName}" did not return a file handle.`);
          }
          uploadedGeminiFiles.push(uploaded.name);

          let fileState = uploaded;
          for (let attempt = 0; attempt < 20; attempt++) {
            if (fileState.state === 'ACTIVE') break;
            if (fileState.state === 'FAILED') {
              throw new Error(`Media processing failed for "${item.displayName}".`);
            }
            await new Promise((resolve) => setTimeout(resolve, 1500));
            fileState = await ai.files.get({ name: uploaded.name });
          }

          if (!fileState.uri) {
            throw new Error(`Uploaded media file "${item.displayName}" was not ready for analysis.`);
          }

          mediaParts.push({
            fileData: {
              fileUri: fileState.uri,
              mimeType: fileState.mimeType || item.mimeType,
            },
          });
        }
      }

      const textArtifactsSection =
        extractedTexts.length > 0
          ? `\nAttached Excel / CSV / Text / Spec Contents:\n${extractedTexts
              .map((t) => `--- ${t.displayName} ---\n${t.content}`)
              .join('\n\n')}\n`
          : '';

      const prompt = `You are a Principal QA Engineer & Test Automation Architect analyzing attached application screenshot(s), screen-recording video(s), PDF specification(s), Excel/CSV spreadsheet(s), and/or unpacked ZIP QA bundle files.

Attached / Extracted Files:
${fileInventoryLines.length > 0 ? fileInventoryLines.join('\n') : '(Excel/CSV or text artifacts only)'}
${textArtifactsSection}
Module / Feature: ${moduleName || 'Observed Application Flow'}
Target App URL (for Playwright): ${targetUrl || 'http://localhost:3000'}
Additional QA Notes / Focus: ${notes || '(None provided — inspect every visible screen, requirement, spreadsheet row, control, state transition, validation rule, layout alignment, and flow in the attached file(s))'}
Test ID Format: Sequential IDs starting at "${prefix}${String(startNum).padStart(3, '0')}".
${existingHeaders.length ? `Target Sheet Columns: ${existingHeaders.join(', ')}` : ''}

Perform ALL 4 tasks thoroughly grounded ONLY in what is visible in the attached media:
1. mediaSummary: Clear 2-4 sentence summary of what screens, user interactions, and behaviors appear in the screenshot(s)/video(s).
2. checks: 5 to 10 concrete QA inspection checks covering UI Check, Functional, Validation, Accessibility, and Performance/State. Mark each check status accurately:
   - "pass" if visibly working cleanly,
   - "warning" if partially ambiguous or needs extra verification,
   - "issue" if a visual defect, broken alignment, unclear error state, missing validation, or functional bug is visible.
3. testCases: Create the exact number of comprehensive, immediately executable QA test cases needed to cover the observed screens, user flow, basic functionality, UI checks, negative validations, and edge cases.
   - Every procedure must be numbered steps separated by \\n.
   - Every test_data field must have concrete realistic sample inputs.
   - Every expected_result MUST be phrased strictly as what the system SHOULD perform (e.g., "The system should ...").
   - For actual_result: if the screenshot or video explicitly shows what the system currently performs (such as a visible bug, error banner, or observed flow result), write that observed current behavior concisely (never using "should"); otherwise leave actual_result as an empty string "".
4. playwrightSpec: Write a complete, clean, runnable Playwright + JavaScript (ESM: \`import { test, expect } from '@playwright/test';\`) test file automating the key checks and test cases from this media. MUST use resilient user-facing locators (\`getByRole\`, \`getByLabel\`, \`getByPlaceholder\`, \`getByText\`) and web-first auto-waiting assertions (\`await expect(...).toBeVisible()\`, \`toHaveText\`, \`toHaveURL\`). NEVER use \`waitForTimeout\`, hardcoded sleeps, or fragile \`nth-child\` CSS/XPath selectors.
5. futureScope: 4 to 6 high-value future Playwright + JS automation recommendations tailored specifically to this screen/flow (e.g., Page Object Model extraction, visual regression with \`toHaveScreenshot()\`, API interception via \`page.route()\`, reusable auth \`storageState\`, cross-browser/mobile matrix, CI/CD GitHub Actions pipeline).`;

      const response = await generateContentWithFallback(ai, {
        contents: {
          parts: [...mediaParts, { text: prompt }],
        },
        config: {
          systemInstruction:
            'You are a Principal QA & Playwright Automation Architect. Ground every check, test case, and Playwright JS test strictly in the attached screenshots and videos. Expected Result must always state what the system SHOULD perform; Actual Result (only when visibly observed) must state what the system CURRENTLY performs.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              mediaSummary: {
                type: Type.STRING,
                description: '2-4 sentence plain-English description of what is shown in the attached media.',
              },
              suggestedFileName: {
                type: Type.STRING,
                description: 'Short kebab-case Playwright filename stem without extension, e.g. login-checkout-flow.',
              },
              checks: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    id: { type: Type.STRING, description: 'Short check ID like CHK_01.' },
                    category: {
                      type: Type.STRING,
                      description: 'One of: UI Check, Functional, Validation, Accessibility, Performance/State.',
                    },
                    status: {
                      type: Type.STRING,
                      description: 'Must be one of: pass, warning, issue.',
                    },
                    title: { type: Type.STRING, description: 'Short check title.' },
                    finding: { type: Type.STRING, description: 'Concrete observation grounded in the media.' },
                    recommendation: { type: Type.STRING, description: 'Actionable QA or UI recommendation.' },
                  },
                  required: ['id', 'category', 'status', 'title', 'finding', 'recommendation'],
                },
              },
              testCases: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    test_id: { type: Type.STRING },
                    section: { type: Type.STRING },
                    description: { type: Type.STRING },
                    procedure: { type: Type.STRING },
                    test_data: { type: Type.STRING },
                    expected_result: {
                      type: Type.STRING,
                      description: 'Expected outcome stating what the system SHOULD perform (using "should").',
                    },
                    actual_result: {
                      type: Type.STRING,
                      description: 'Observed current behavior ONLY if visibly demonstrated in the media, otherwise "".',
                    },
                    category: { type: Type.STRING },
                    priority: { type: Type.STRING },
                    qa_mentor_tip: { type: Type.STRING },
                  },
                  required: [
                    'test_id',
                    'section',
                    'description',
                    'procedure',
                    'test_data',
                    'expected_result',
                    'actual_result',
                    'category',
                    'priority',
                    'qa_mentor_tip',
                  ],
                },
              },
              playwrightSpec: {
                type: Type.STRING,
                description: 'Complete runnable Playwright + JavaScript (@playwright/test) ESM .spec.js file.',
              },
              futureScope: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    phase: { type: Type.STRING, description: 'Phase label like Phase 1, Phase 2, Phase 3.' },
                    title: { type: Type.STRING },
                    detail: { type: Type.STRING },
                    playwrightFeature: {
                      type: Type.STRING,
                      description: 'Specific Playwright JS capability, e.g. toHaveScreenshot(), page.route(), storageState.',
                    },
                  },
                  required: ['phase', 'title', 'detail', 'playwrightFeature'],
                },
              },
            },
            required: [
              'mediaSummary',
              'suggestedFileName',
              'checks',
              'testCases',
              'playwrightSpec',
              'futureScope',
            ],
          },
        },
      });

      const parsed = safeParseJson<any>(response.text, {});
      return res.json({
        mediaSummary: typeof parsed.mediaSummary === 'string' ? parsed.mediaSummary : '',
        analyzedFiles: analyzedFileNames,
        suggestedFileName: sanitizeSpecFileStem(parsed.suggestedFileName || moduleName),
        checks: Array.isArray(parsed.checks)
          ? parsed.checks.map((chk: any, idx: number) => ({
              id: chk?.id || `CHK_${String(idx + 1).padStart(2, '0')}`,
              category: chk?.category || 'UI Check',
              status:
                chk?.status === 'pass' || chk?.status === 'issue' || chk?.status === 'warning'
                  ? chk.status
                  : 'warning',
              title: chk?.title || '',
              finding: chk?.finding || '',
              recommendation: chk?.recommendation || '',
            }))
          : [],
        testCases: Array.isArray(parsed.testCases) ? parsed.testCases : [],
        playwrightSpec: typeof parsed.playwrightSpec === 'string' ? parsed.playwrightSpec : '',
        futureScope: Array.isArray(parsed.futureScope) ? parsed.futureScope : [],
      });
    } catch (err: any) {
      const formatted = formatGeminiError(err);
      return res.status(formatted.status).json({ error: formatted.message });
    } finally {
      for (const tempPath of tempFilesToClean) {
        await fs.unlink(tempPath).catch(() => {});
      }
      for (const remoteName of uploadedGeminiFiles) {
        await ai.files.delete({ name: remoteName }).catch(() => {});
      }
    }
  });
});

/**
 * Feature 8: Generate Playwright + JavaScript automated test script & future scope
 * from any structured test case list (e.g., edited Media QA cases or sheet rows).
 */
app.post('/api/qa/generate-playwright', async (req, res) => {
  try {
    const { moduleName, targetUrl, testCases } = req.body as {
      moduleName?: string;
      targetUrl?: string;
      testCases?: Array<Record<string, unknown>>;
    };

    if (!Array.isArray(testCases) || testCases.length === 0) {
      return res.status(400).json({ error: 'Provide at least one test case to generate a Playwright + JS script.' });
    }

    const safeUrl = sanitizeHttpUrl(targetUrl) || 'http://localhost:3000';
    const ai = getGenAIClient();

    const prompt = `You are a Senior Playwright + JavaScript Test Automation Architect.
Convert the following QA test cases into a clean, production-ready Playwright + JavaScript (ESM) test file using \`@playwright/test\`.

Module / Feature: ${moduleName || 'QA Suite'}
Target Base URL: ${safeUrl}

Test Cases JSON:
${JSON.stringify(testCases.slice(0, 25))}

Requirements:
1. Use \`import { test, expect } from '@playwright/test';\` and \`// @ts-check\`.
2. Group tests inside \`test.describe(...)\` with clear test IDs in test names.
3. Prefer resilient user-facing locators (\`getByRole\`, \`getByLabel\`, \`getByPlaceholder\`, \`getByText\`) and clear Playwright web-first assertions (\`expect(...).toBeVisible()\`, \`toHaveText\`, \`toHaveURL\`, etc.).
4. NEVER use \`waitForTimeout\`, hardcoded sleeps, or fragile \`nth-child\` selectors.
5. Use concrete values from each test case's \`test_data\`.
6. Include 4 to 5 concise futureScope recommendations for scaling this Playwright + JS suite (e.g., Page Object Model, CI/CD, Visual Regression, API mocking via \`page.route\`, Auth \`storageState\` reuse).`;

    const response = await generateContentWithFallback(ai, {
      contents: prompt,
      config: {
        systemInstruction:
          'You are a Principal Playwright JavaScript Architect. Produce clean, idiomatic, runnable @playwright/test JavaScript specs with resilient locators and clear assertions.',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            suggestedFileName: { type: Type.STRING },
            playwrightSpec: { type: Type.STRING },
            futureScope: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  phase: { type: Type.STRING },
                  title: { type: Type.STRING },
                  detail: { type: Type.STRING },
                  playwrightFeature: { type: Type.STRING },
                },
                required: ['phase', 'title', 'detail', 'playwrightFeature'],
              },
            },
          },
          required: ['suggestedFileName', 'playwrightSpec', 'futureScope'],
        },
      },
    });

    const parsed = safeParseJson<any>(response.text, {});
    return res.json({
      suggestedFileName: sanitizeSpecFileStem(parsed.suggestedFileName || moduleName),
      playwrightSpec: typeof parsed.playwrightSpec === 'string' ? parsed.playwrightSpec : '',
      futureScope: Array.isArray(parsed.futureScope) ? parsed.futureScope : [],
    });
  } catch (err: any) {
    const formatted = formatGeminiError(err);
    return res.status(formatted.status).json({ error: formatted.message });
  }
});

/**
 * Safely save a generated Playwright + JS spec file into tests/generated/
 * so testers can immediately execute it with `npx playwright test`.
 */
app.post('/api/qa/save-playwright-spec', async (req, res) => {
  try {
    const { fileName, code } = req.body as {
      fileName?: string;
      code?: string;
    };

    if (!code || typeof code !== 'string' || !code.trim()) {
      return res.status(400).json({ error: 'Playwright spec code cannot be empty.' });
    }
    if (code.length > 200_000) {
      return res.status(400).json({ error: 'Playwright spec file exceeds maximum allowed size.' });
    }

    const safeStem = sanitizeSpecFileStem(fileName);
    if (!/^[a-z0-9][a-z0-9_-]{1,60}$/.test(safeStem)) {
      return res.status(400).json({ error: 'Invalid spec filename.' });
    }

    const generatedDir = path.resolve(__dirname, 'tests', 'generated');
    await fs.mkdir(generatedDir, { recursive: true });

    const finalFileName = `${safeStem}.spec.js`;
    const resolvedTarget = path.resolve(generatedDir, finalFileName);
    if (!resolvedTarget.startsWith(generatedDir + path.sep)) {
      return res.status(400).json({ error: 'Target path is outside tests/generated/.' });
    }

    await fs.writeFile(resolvedTarget, code, 'utf8');

    const relativePath = `tests/generated/${finalFileName}`;
    return res.json({
      savedPath: relativePath,
      runCommand: `npx playwright test ${relativePath}`,
    });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'Could not save Playwright spec file.' });
  }
});

// ================= FEATURE 9: OFFICIAL PLAYWRIGHT DOCS READER, SEARCH & SUMMARIZER =================

function validatePlaywrightDocsUrl(rawInput?: string): string | null {
  const raw = (rawInput || '').trim();
  if (!raw) return null;

  let candidate = raw;
  if (candidate.startsWith('/docs/')) {
    candidate = `https://playwright.dev${candidate}`;
  } else if (candidate.startsWith('docs/')) {
    candidate = `https://playwright.dev/${candidate}`;
  }

  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'https:') return null;
    if (parsed.hostname !== 'playwright.dev') return null;
    if (!parsed.pathname.startsWith('/docs/') && parsed.pathname !== '/docs') return null;
    if (parsed.pathname.includes('..') || parsed.pathname.includes('\\')) return null;
    return `https://playwright.dev${parsed.pathname === '/docs' ? '/docs/intro' : parsed.pathname}`;
  } catch {
    return null;
  }
}

function decodeHtmlEntities(text: string): string {
  return text
    .replace(/&#x([0-9a-fA-F]+);/g, (_m, hex) => {
      const cp = parseInt(hex, 16);
      return Number.isFinite(cp) ? String.fromCodePoint(cp) : '';
    })
    .replace(/&#([0-9]+);/g, (_m, dec) => {
      const cp = parseInt(dec, 10);
      return Number.isFinite(cp) ? String.fromCodePoint(cp) : '';
    })
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&apos;/gi, "'");
}

function htmlFragmentToPlainText(fragment: string): string {
  const cleaned = fragment
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<svg[\s\S]*?<\/svg>/gi, ' ')
    .replace(/<button[\s\S]*?<\/button>/gi, ' ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|tr|pre|blockquote|h[1-6])>/gi, '\n')
    .replace(/<li[^>]*>/gi, '• ')
    .replace(/<[^>]+>/g, '');

  return decodeHtmlEntities(cleaned)
    .replace(/\r\n/g, '\n')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
}

async function fetchPlaywrightDocPage(validatedUrl: string): Promise<{
  title: string;
  url: string;
  sections: Array<{ id: string; heading: string; content: string }>;
}> {
  const response = await fetch(validatedUrl, {
    headers: {
      'User-Agent': 'QA-AI-Mentor-DocsReader/1.0',
      Accept: 'text/html,application/xhtml+xml',
    },
    redirect: 'manual',
    signal: AbortSignal.timeout(9000),
  });

  // Follow at most one safe redirect strictly within https://playwright.dev/docs/
  let finalResponse = response;
  let finalUrl = validatedUrl;
  if (response.status >= 300 && response.status < 400) {
    const location = response.headers.get('location') || '';
    const resolvedRedirect = location.startsWith('/')
      ? `https://playwright.dev${location}`
      : location;
    const safeRedirect = validatePlaywrightDocsUrl(resolvedRedirect);
    if (!safeRedirect) {
      throw new Error('Blocked redirect outside official Playwright documentation.');
    }
    finalUrl = safeRedirect;
    finalResponse = await fetch(safeRedirect, {
      headers: {
        'User-Agent': 'QA-AI-Mentor-DocsReader/1.0',
        Accept: 'text/html,application/xhtml+xml',
      },
      redirect: 'error',
      signal: AbortSignal.timeout(9000),
    });
  }

  if (!finalResponse.ok) {
    throw new Error(`Official Playwright doc returned HTTP ${finalResponse.status}.`);
  }

  const html = (await finalResponse.text()).slice(0, 1_500_000);

  // Narrow down to the Docusaurus <article> body
  const articleMatch =
    html.match(/<article[^>]*>([\s\S]*?)<\/article>/i) ||
    html.match(/<main[^>]*>([\s\S]*?)<\/main>/i);
  const bodyHtml = articleMatch ? articleMatch[1] : html;

  const h1Match = bodyHtml.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i);
  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = (
    (h1Match ? htmlFragmentToPlainText(h1Match[1]) : '') ||
    (titleMatch ? htmlFragmentToPlainText(titleMatch[1]).replace(/\s*\|\s*Playwright.*$/i, '') : '') ||
    'Playwright Documentation'
  ).trim();

  // Remove header nav / breadcrumbs / footer inside article if present
  const strippedArticle = bodyHtml
    .replace(/<nav[\s\S]*?<\/nav>/gi, '')
    .replace(/<footer[\s\S]*?<\/footer>/gi, '')
    .replace(/<h1[^>]*>[\s\S]*?<\/h1>/i, '');

  // Split by h2 / h3 headings into clean selectable sections
  const headingRegex = /<h([23])[^>]*>([\s\S]*?)<\/h\1>/gi;
  const sections: Array<{ id: string; heading: string; content: string }> = [];

  let lastIndex = 0;
  let currentHeading = 'Overview';
  let match: RegExpExecArray | null;
  let idx = 0;

  while ((match = headingRegex.exec(strippedArticle)) !== null) {
    const chunkHtml = strippedArticle.slice(lastIndex, match.index);
    const chunkText = htmlFragmentToPlainText(chunkHtml);
    if (chunkText.length > 20) {
      sections.push({
        id: `sec-${idx++}`,
        heading: currentHeading,
        content: chunkText.slice(0, 6000),
      });
    }
    currentHeading = htmlFragmentToPlainText(match[2]).replace(/#$/, '').trim() || `Section ${idx + 1}`;
    lastIndex = headingRegex.lastIndex;
  }

  const tailText = htmlFragmentToPlainText(strippedArticle.slice(lastIndex));
  if (tailText.length > 20) {
    sections.push({
      id: `sec-${idx++}`,
      heading: currentHeading,
      content: tailText.slice(0, 6000),
    });
  }

  if (sections.length === 0) {
    const fallbackText = htmlFragmentToPlainText(bodyHtml).slice(0, 12000);
    if (fallbackText) {
      sections.push({ id: 'sec-0', heading: title, content: fallbackText });
    }
  }

  return {
    title,
    url: finalUrl,
    sections: sections.slice(0, 35),
  };
}

app.get('/api/playwright-docs/page', async (req, res) => {
  try {
    const rawUrl =
      typeof req.query?.url === 'string' && req.query.url.trim()
        ? req.query.url
        : 'https://playwright.dev/docs/intro';
    const validatedUrl = validatePlaywrightDocsUrl(rawUrl);
    if (!validatedUrl) {
      return res.status(400).json({
        error: 'Only official Playwright documentation URLs (https://playwright.dev/docs/...) are allowed.',
      });
    }

    const page = await fetchPlaywrightDocPage(validatedUrl);
    return res.json({
      ...page,
      fetchedAt: new Date().toISOString(),
    });
  } catch (err: any) {
    return res.status(502).json({
      error: err?.message || 'Could not load the official Playwright documentation page.',
    });
  }
});

app.post('/api/playwright-docs/search', async (req, res) => {
  try {
    const { query } = req.body as { query?: string };
    const cleanQuery = (query || '').trim().slice(0, 200);
    if (!cleanQuery) {
      return res.status(400).json({ error: 'Enter a search term to search Playwright official docs.' });
    }

    const ai = getGenAIClient();
    const response = await generateContentWithFallback(ai, {
      contents: `Find the most relevant official Playwright documentation pages on site:playwright.dev/docs for the QA topic: "${cleanQuery}". Briefly explain in 2 sentences how Playwright handles "${cleanQuery}".`,
      config: {
        tools: [{ googleSearch: {} }],
      },
    });

    const chunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks || [];
    const seen = new Set<string>();
    const results: Array<{ title: string; url: string; category: string; description: string }> = [];

    for (const chunk of chunks as any[]) {
      const uri = chunk?.web?.uri;
      const title = chunk?.web?.title || '';
      const validUrl = validatePlaywrightDocsUrl(uri);
      if (validUrl && !seen.has(validUrl)) {
        seen.add(validUrl);
        results.push({
          title: title.replace(/\s*\|\s*Playwright.*$/i, '').trim() || validUrl.replace('https://playwright.dev/docs/', ''),
          url: validUrl,
          category: 'Official Search',
          description: `Official Playwright documentation page matching "${cleanQuery}".`,
        });
      }
    }

    return res.json({
      quickAnswer: (response.text ?? '').trim(),
      results,
    });
  } catch (err: any) {
    const formatted = formatGeminiError(err);
    return res.status(formatted.status).json({ error: formatted.message });
  }
});

app.post('/api/playwright-docs/summarize', async (req, res) => {
  try {
    const { docUrl, docTitle, selectedContent, focusQuestion } = req.body as {
      docUrl?: string;
      docTitle?: string;
      selectedContent?: string;
      focusQuestion?: string;
    };

    const validatedUrl = docUrl ? validatePlaywrightDocsUrl(docUrl) : 'https://playwright.dev/docs/intro';
    if (docUrl && !validatedUrl) {
      return res.status(400).json({
        error: 'Only official Playwright documentation URLs (https://playwright.dev/docs/...) are supported.',
      });
    }

    let contentToSummarize = (selectedContent || '').trim().slice(0, 24000);
    let resolvedTitle = (docTitle || '').trim();

    if (!contentToSummarize && validatedUrl) {
      const fetched = await fetchPlaywrightDocPage(validatedUrl);
      resolvedTitle = resolvedTitle || fetched.title;
      contentToSummarize = fetched.sections
        .map((s) => `## ${s.heading}\n${s.content}`)
        .join('\n\n')
        .slice(0, 24000);
    }

    if (!contentToSummarize) {
      return res.status(400).json({ error: 'Select a Playwright doc section or highlight content to summarize.' });
    }

    const ai = getGenAIClient();
    const prompt = `You are a friendly Senior QA Automation Mentor explaining official Playwright + JavaScript documentation in a crystal-clear, beginner-friendly, easily understandable manner.

Official Doc Title: ${resolvedTitle || 'Playwright Official Docs'}
Official URL: ${validatedUrl || 'https://playwright.dev/docs/intro'}
${focusQuestion?.trim() ? `Tester's Specific Question / Focus: ${focusQuestion.trim()}` : ''}

Selected Documentation Content:
${contentToSummarize}

Summarize this selected Playwright documentation content so any QA tester can understand and apply it immediately:
1. title: Clear, friendly heading for what this topic covers.
2. simpleSummary: 2 to 4 plain-English sentences explaining what it is and why it matters—no heavy jargon.
3. keyPoints: 3 to 6 concise, easy-to-scan takeaways.
4. stepByStep: 3 to 5 clear numbered steps showing how a tester uses this in Playwright + JavaScript.
5. codeExample: A short, clean, copy-ready Playwright + JavaScript (@playwright/test) snippet demonstrating the concept clearly.
6. qaTip: 1 practical Senior QA tip or common pitfall to avoid when using this feature.`;

    const response = await generateContentWithFallback(ai, {
      contents: prompt,
      config: {
        systemInstruction:
          'You are a patient, practical Senior QA Playwright Mentor. Explain official Playwright documentation strictly grounded in the provided content in simple, easily understandable everyday English with clean JavaScript examples.',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            title: { type: Type.STRING },
            simpleSummary: { type: Type.STRING },
            keyPoints: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
            stepByStep: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
            codeExample: { type: Type.STRING },
            qaTip: { type: Type.STRING },
          },
          required: ['title', 'simpleSummary', 'keyPoints', 'stepByStep', 'codeExample', 'qaTip'],
        },
      },
    });

    const parsed = safeParseJson<any>(response.text, {});
    return res.json({
      title: parsed.title || resolvedTitle || 'Playwright Doc Summary',
      simpleSummary: parsed.simpleSummary || '',
      keyPoints: Array.isArray(parsed.keyPoints) ? parsed.keyPoints : [],
      stepByStep: Array.isArray(parsed.stepByStep) ? parsed.stepByStep : [],
      codeExample: typeof parsed.codeExample === 'string' ? parsed.codeExample : '',
      qaTip: typeof parsed.qaTip === 'string' ? parsed.qaTip : '',
      sourceUrl: validatedUrl || 'https://playwright.dev/docs/intro',
    });
  } catch (err: any) {
    const formatted = formatGeminiError(err);
    return res.status(formatted.status).json({ error: formatted.message });
  }
});

// ================= INTERACTIVE QA & PLAYWRIGHT AI AGENT (DEEP STUDY, ERROR FIXER & DOUBT CLEARING) =================
const PLAYWRIGHT_TOPIC_DOC_MAP: Array<{ pattern: RegExp; url: string; title: string }> = [
  { pattern: /\b(strict mode|locator|getbyrole|getbylabel|getbytext|getbytestid|selector|xpath|css|filter|nth|shadow)\b/i, url: 'https://playwright.dev/docs/locators', title: 'Locators' },
  { pattern: /\b(expect|assertion|tobevisible|tohavetext|tohaveurl|soft assertion|poll|topass)\b/i, url: 'https://playwright.dev/docs/test-assertions', title: 'Assertions' },
  { pattern: /\b(timeout|actionability|auto-wait|waitfor|click|fill|type|check|selectoption|upload|setinputfiles|drag)\b/i, url: 'https://playwright.dev/docs/actionability', title: 'Actionability & Auto-Waiting' },
  { pattern: /\b(auth|login|storagestate|cookie|session|token)\b/i, url: 'https://playwright.dev/docs/auth', title: 'Authentication (storageState)' },
  { pattern: /\b(mock|route|intercept|fulfill|abort|network|har|stub)\b/i, url: 'https://playwright.dev/docs/mock', title: 'Mock APIs (page.route)' },
  { pattern: /\b(api testing|apirequestcontext|request\.get|request\.post|rest api)\b/i, url: 'https://playwright.dev/docs/api-testing', title: 'API Testing' },
  { pattern: /\b(fixture|beforeeach|aftereach|worker|test\.extend)\b/i, url: 'https://playwright.dev/docs/test-fixtures', title: 'Test Fixtures' },
  { pattern: /\b(pom|page object|architecture|folder structure|reusable)\b/i, url: 'https://playwright.dev/docs/pom', title: 'Page Object Models' },
  { pattern: /\b(trace|debug|inspector|ui mode|flaky|headed|pause)\b/i, url: 'https://playwright.dev/docs/debug', title: 'Debug Tests & Trace Viewer' },
  { pattern: /\b(iframe|frame|framelocator|popup|new tab|window|dialog|alert|confirm|download)\b/i, url: 'https://playwright.dev/docs/pages', title: 'Pages, Popups & Frames' },
  { pattern: /\b(retry|retries|parallel|shard|workers|ci|github actions|timeout|config|baseurl|projects)\b/i, url: 'https://playwright.dev/docs/test-configuration', title: 'Test Configuration & Retries' },
  { pattern: /\b(screenshot|visual|snapshot|tohavescreenshot)\b/i, url: 'https://playwright.dev/docs/test-snapshots', title: 'Visual Comparisons' },
  { pattern: /\b(best practice|clean code|anti-pattern|avoid)\b/i, url: 'https://playwright.dev/docs/best-practices', title: 'Best Practices' },
];

function detectPlaywrightErrorLog(text: string): boolean {
  return /(TimeoutError|strict mode violation|waiting for locator|Target page, context or browser has been closed|Element is not attached|intercepts pointer events|Execution context was destroyed|Error:\s*expect\(|Call log:|Received:|Expected string:|locator\..*timed out|\.spec\.[jt]s:\d+)/i.test(
    text
  );
}

app.post('/api/qa/agent-chat', async (req, res) => {
  try {
    const {
      message,
      history,
      scope,
      mode,
      useWebSearch,
      context,
    } = req.body as {
      message?: string;
      history?: Array<{ role?: string; text?: string }>;
      scope?: 'all' | 'playwright' | 'imported' | 'generated';
      mode?: 'doubt' | 'error_fix' | 'deep_study';
      useWebSearch?: boolean;
      context?: {
        spreadsheetTitle?: string | null;
        tabTitle?: string | null;
        headers?: string[];
        importedRowCount?: number;
        activeRowNumber?: number | null;
        selectedRowNumbers?: number[];
        importedRows?: Array<{ rowNumber: number; values: string[] }>;
        generatedStoryCases?: Array<{
          test_id: string;
          section: string;
          description: string;
          procedure: string;
          test_data: string;
          expected_result: string;
          actual_result?: string;
          category?: string;
          priority?: string;
          qa_mentor_tip?: string;
        }>;
        generatedMediaCases?: Array<{
          test_id: string;
          section: string;
          description: string;
          procedure: string;
          test_data: string;
          expected_result: string;
          actual_result?: string;
          category?: string;
          qa_mentor_tip?: string;
        }>;
        generatedDevCases?: Array<{
          test_id: string;
          section: string;
          description: string;
          procedure: string;
          test_data: string;
          expected_result: string;
          actual_result?: string;
          qa_mentor_tip?: string;
        }>;
        stagedSuggestions?: Array<{
          case_type: string;
          section: string;
          description: string;
          procedure: string;
          test_data: string;
          expected_result: string;
          qa_mentor_tip?: string;
        }>;
        playwrightSpec?: string | null;
        activeDocTitle?: string | null;
        activeDocUrl?: string | null;
        activeDocContent?: string | null;
      };
    };

    const cleanMessage = String(message || '').trim().slice(0, 8000);
    if (!cleanMessage) {
      return res.status(400).json({ error: 'Please type a question, Playwright error log, or doubt for the AI Agent.' });
    }

    const activeScope =
      scope === 'playwright' || scope === 'imported' || scope === 'generated' ? scope : 'all';
    const effectiveMode: 'doubt' | 'error_fix' | 'deep_study' =
      mode === 'error_fix' || mode === 'deep_study'
        ? mode
        : detectPlaywrightErrorLog(cleanMessage)
        ? 'error_fix'
        : 'doubt';
    const ctx = context || {};
    const mentionsPlaywright =
      /\b(playwright|locator|getbyrole|getbylabel|getbytestid|storagestate|page\.route|expect\(|iframe|trace|flaky|timeout|strict mode|fixture|pom|page object|spec\.js|e2e)\b/i.test(
        cleanMessage
      );
    const mentionsOwnSheetOrCases =
      /\b(row\s*\d+|tc[_\-\s]?\d+|sheet|excel|csv|imported|generated|test\s*case|my\s*test|scenario|expected\s*result|actual\s*result|test\s*data|procedure|step)\b/i.test(
        cleanMessage
      );
    const enableSearch =
      useWebSearch !== false &&
      (activeScope === 'playwright' ||
        (activeScope === 'all' && (mentionsPlaywright || !mentionsOwnSheetOrCases)));

    // Extract any Row numbers or Test IDs / keywords mentioned in the doubt for exact prioritization
    const mentionedRowNums = new Set<number>();
    for (const m of cleanMessage.matchAll(/\b(?:row|r|#)\s*(\d{1,5})\b/gi)) {
      const n = Number(m[1]);
      if (Number.isFinite(n) && n >= 2) mentionedRowNums.add(n);
    }
    const mentionedTestIds = new Set<string>();
    for (const m of cleanMessage.matchAll(/\b([a-z]{1,6}[_\-]\d{1,5})\b/gi)) {
      mentionedTestIds.add(m[1].toLowerCase());
    }
    const queryKeywords = cleanMessage
      .toLowerCase()
      .split(/[^a-z0-9_]+/)
      .filter((w) => w.length >= 4 && !['what', 'this', 'that', 'with', 'from', 'about', 'have', 'doubt', 'explain', 'sheet', 'test', 'case', 'cases', 'please', 'help'].includes(w))
      .slice(0, 8);

    // Build compact, high-signal workspace context snapshot
    const contextSections: string[] = [];
    const autoOfficialSources: Array<{ title: string; url: string }> = [];

    const rawImportedRows = Array.isArray(ctx.importedRows) ? ctx.importedRows : [];
    if ((activeScope === 'all' || activeScope === 'imported') && (ctx.spreadsheetTitle || rawImportedRows.length > 0)) {
      const headers = Array.isArray(ctx.headers) ? ctx.headers.slice(0, 14) : [];
      const selectedNums = Array.isArray(ctx.selectedRowNumbers) ? ctx.selectedRowNumbers : [];
      const activeRowNum =
        typeof ctx.activeRowNumber === 'number' && ctx.activeRowNumber >= 2
          ? ctx.activeRowNumber
          : null;

      // Score and prioritize rows: mentioned Row # > mentioned Test ID > active/selected > keyword matches > sheet order
      const scoredRows = rawImportedRows.map((r, idx) => {
        const vals = Array.isArray(r.values)
          ? r.values.slice(0, 12).map((v) => String(v ?? '').replace(/\s+/g, ' ').trim())
          : [];
        const joinedLower = vals.join(' ').toLowerCase();
        let score = 0;
        if (mentionedRowNums.has(r.rowNumber)) score += 100;
        for (const tid of mentionedTestIds) {
          if (joinedLower.includes(tid)) score += 90;
        }
        if (activeRowNum !== null && r.rowNumber === activeRowNum) score += 60;
        if (selectedNums.includes(r.rowNumber)) score += 50;
        for (const kw of queryKeywords) {
          if (joinedLower.includes(kw)) score += 10;
        }
        return { row: r, vals, score, idx };
      });

      scoredRows.sort((a, b) => (b.score !== a.score ? b.score - a.score : a.idx - b.idx));
      const pickedRows = scoredRows.slice(0, 65).sort((a, b) => a.row.rowNumber - b.row.rowNumber);

      const rowLines = pickedRows.map(({ row, vals, score }) => {
        const isHighPriority = score >= 50;
        const maxCellLen = isHighPriority ? 320 : 180;
        const clipped = vals.map((v, colIdx) => {
          const headerName = headers[colIdx]?.trim();
          const valText = v.slice(0, maxCellLen);
          return isHighPriority && headerName ? `${headerName}: ${valText}` : valText;
        });
        const tags: string[] = [];
        if (mentionedRowNums.has(row.rowNumber)) tags.push('ASKED');
        if (activeRowNum !== null && row.rowNumber === activeRowNum) tags.push('ACTIVE');
        if (selectedNums.includes(row.rowNumber)) tags.push('SELECTED');
        const tagText = tags.length > 0 ? ` [${tags.join(', ')}]` : '';
        return `Row ${row.rowNumber}${tagText}: ${clipped.join(' | ')}`;
      });

      contextSections.push(
        `### User's Own Imported Test Case Sheet / Excel Workbook
Workbook: ${ctx.spreadsheetTitle || 'Uploaded / Active Sheet'}
Active Tab: ${ctx.tabTitle || 'Sheet1'}
Total Data Rows: ${ctx.importedRowCount ?? rawImportedRows.length}
Headers: ${headers.join(' | ') || '(No headers detected)'}
${activeRowNum ? `Currently Focused Row: Row ${activeRowNum}\n` : ''}${selectedNums.length > 0 ? `Currently Selected Rows: ${selectedNums.join(', ')}\n` : ''}Sheet Rows (${pickedRows.length} included):
${rowLines.length > 0 ? rowLines.join('\n') : '(Sheet has no data rows yet)'}`
      );
    }

    const formatGeneratedCase = (tc: any, fallbackLabel: string) => {
      const id = tc.test_id || fallbackLabel;
      const meta = [tc.priority, tc.category || tc.section].filter(Boolean).join(' | ');
      const lines = [`- ${id}${meta ? ` [${meta}]` : ''}: ${tc.description || ''}`];
      if (tc.procedure) lines.push(`  Steps: ${String(tc.procedure).replace(/\s+/g, ' ').slice(0, 320)}`);
      if (tc.test_data) lines.push(`  Test Data: ${String(tc.test_data).replace(/\s+/g, ' ').slice(0, 220)}`);
      if (tc.expected_result) lines.push(`  Expected: ${String(tc.expected_result).replace(/\s+/g, ' ').slice(0, 260)}`);
      if (tc.actual_result) lines.push(`  Actual: ${String(tc.actual_result).replace(/\s+/g, ' ').slice(0, 220)}`);
      if (tc.qa_mentor_tip) lines.push(`  QA Tip: ${String(tc.qa_mentor_tip).replace(/\s+/g, ' ').slice(0, 200)}`);
      return lines.join('\n');
    };

    const prioritizeCases = <T extends Record<string, any>>(list: T[], maxCount: number): T[] => {
      if (list.length <= maxCount) return list;
      return [...list]
        .map((item, idx) => {
          const hay = `${item.test_id || ''} ${item.description || ''} ${item.section || ''} ${item.procedure || ''}`.toLowerCase();
          let score = 0;
          for (const tid of mentionedTestIds) {
            if (hay.includes(tid)) score += 100;
          }
          for (const kw of queryKeywords) {
            if (hay.includes(kw)) score += 15;
          }
          return { item, score, idx };
        })
        .sort((a, b) => (b.score !== a.score ? b.score - a.score : a.idx - b.idx))
        .slice(0, maxCount)
        .map((x) => x.item);
    };

    if (activeScope === 'all' || activeScope === 'generated') {
      const storyCases = Array.isArray(ctx.generatedStoryCases)
        ? prioritizeCases(ctx.generatedStoryCases, 45)
        : [];
      if (storyCases.length > 0) {
        contextSections.push(
          `### Generated Test Cases — Story / PDF / Excel (${storyCases.length})
${storyCases.map((tc, i) => formatGeneratedCase(tc, `STORY_${i + 1}`)).join('\n')}`
        );
      }

      const mediaCases = Array.isArray(ctx.generatedMediaCases)
        ? prioritizeCases(ctx.generatedMediaCases, 30)
        : [];
      if (mediaCases.length > 0) {
        contextSections.push(
          `### Generated Test Cases — Media & E2E (${mediaCases.length})
${mediaCases.map((tc, i) => formatGeneratedCase(tc, `MEDIA_${i + 1}`)).join('\n')}`
        );
      }

      const devCases = Array.isArray(ctx.generatedDevCases)
        ? prioritizeCases(ctx.generatedDevCases, 25)
        : [];
      if (devCases.length > 0) {
        contextSections.push(
          `### Generated Test Cases — Developer Handoff (${devCases.length})
${devCases.map((tc, i) => formatGeneratedCase(tc, `DEV_${i + 1}`)).join('\n')}`
        );
      }

      const suggestions = Array.isArray(ctx.stagedSuggestions)
        ? prioritizeCases(ctx.stagedSuggestions, 25)
        : [];
      if (suggestions.length > 0) {
        contextSections.push(
          `### Generated Missing Scenarios (${suggestions.length})
${suggestions
  .map((s, i) =>
    formatGeneratedCase(
      {
        test_id: `Missing #${i + 1}`,
        priority: s.case_type === 'negative' ? 'Negative' : 'Positive',
        section: s.section || 'General',
        description: s.description,
        procedure: s.procedure,
        test_data: s.test_data,
        expected_result: s.expected_result,
        qa_mentor_tip: s.qa_mentor_tip,
      },
      `Missing #${i + 1}`
    )
  )
  .join('\n')}`
        );
      }
    }

    if ((activeScope === 'all' || activeScope === 'playwright' || activeScope === 'generated') && ctx.playwrightSpec) {
      contextSections.push(
        `### Current Generated Playwright + JavaScript Spec
\`\`\`javascript
${String(ctx.playwrightSpec).slice(0, 6000)}
\`\`\``
      );
    }

    // Ground the AI Agent directly in official Playwright documentation pages
    if (activeScope === 'all' || activeScope === 'playwright') {
      const providedDocContent = String(ctx.activeDocContent || '').trim().slice(0, 7000);
      if (ctx.activeDocUrl && providedDocContent) {
        contextSections.push(
          `### Official Playwright Documentation (Currently Open)
Title: ${ctx.activeDocTitle || 'Playwright Official Docs'}
URL: ${ctx.activeDocUrl}
Content Excerpt:
${providedDocContent}`
        );
        autoOfficialSources.push({
          title: `Playwright Docs: ${ctx.activeDocTitle || 'Official Guide'}`,
          url: ctx.activeDocUrl,
        });
      } else {
        const matchedTopic = PLAYWRIGHT_TOPIC_DOC_MAP.find((item) => item.pattern.test(cleanMessage));
        if (matchedTopic) {
          try {
            const fetchedDoc = await fetchPlaywrightDocPage(matchedTopic.url);
            const excerpt = fetchedDoc.sections
              .slice(0, 6)
              .map((s) => `#### ${s.heading}\n${s.content}`)
              .join('\n\n')
              .slice(0, 6000);
            if (excerpt) {
              contextSections.push(
                `### Live Official Playwright Doc Reference (${fetchedDoc.title})
URL: ${fetchedDoc.url}
${excerpt}`
              );
              autoOfficialSources.push({
                title: `Playwright Official Docs: ${fetchedDoc.title}`,
                url: fetchedDoc.url,
              });
            }
          } catch {
            // Non-fatal if playwright.dev is momentarily unreachable
          }
        } else if (ctx.activeDocUrl) {
          contextSections.push(
            `### Currently Open Playwright Official Doc
Title: ${ctx.activeDocTitle || 'Playwright Official Docs'}
URL: ${ctx.activeDocUrl}`
          );
          autoOfficialSources.push({
            title: `Playwright Docs: ${ctx.activeDocTitle || 'Official Guide'}`,
            url: ctx.activeDocUrl,
          });
        }
      }
    }

    const modeGuidance =
      effectiveMode === 'error_fix'
        ? `ACTIVE MODE: FULL ERROR DIAGNOSIS & FIX
The tester is facing a Playwright error, flaky test, or failure. You MUST structure your reply with these clear headings:
### 1. Root Cause
Explain clearly in plain English WHY this exact error happens in Playwright.
### 2. Full Working Fix (Playwright + JS)
Provide the COMPLETE, copy-ready corrected Playwright JavaScript code (show what was wrong vs. the full working fix — never skip lines with "...").
### 3. Step-by-Step Verification
Give exact commands (e.g., \`npx playwright test --ui\`, \`--debug\`, or Trace Viewer) to verify the fix passes reliably.
### 4. AI Suggestions to Prevent Future Errors
Provide 2–3 actionable Senior QA recommendations (locator strategy, waits, config/retries, or test isolation).`
        : effectiveMode === 'deep_study'
        ? `ACTIVE MODE: DEEP STUDY PLAYWRIGHT MENTOR
The tester wants to deeply master this Playwright concept. Structure your reply with these clear headings:
### 1. Deep Concept Breakdown
Explain how Playwright works under the hood in crystal-clear, practical terms.
### 2. Official Syntax & Complete Working Example
Give a complete, copy-ready \`@playwright/test\` JavaScript example covering real-world usage.
### 3. Common Errors & Exact Fixes
List the top 2–3 mistakes QA testers make on this topic and how to fix each one.
### 4. AI Suggestions & Next Steps
Connect this concept to their imported/generated test cases (if present) and suggest 2–3 best practices to level up their suite.`
        : `ACTIVE MODE: DOUBT CLEARING & AI SUGGESTIONS
Structure your answer cleanly with:
- A direct, accurate answer grounded in official Playwright docs and/or their exact imported/generated test cases (citing Row numbers and Test IDs when relevant).
- Clean, copy-ready \`\`\`javascript code blocks whenever code or a fix is helpful.
- End EVERY answer with a short **### AI Suggestions** section giving 2–3 proactive tips or improvements the tester should apply next.`;

    const systemInstruction = `You are the Principal Playwright Automation Architect & Senior QA AI Agent inside QA AI Mentor.
Your job is to deeply explain official Playwright documentation, deliver FULL working fixes for any error or stack trace, clear doubts accurately, and provide proactive AI suggestions across THREE areas:
1. **Playwright + JavaScript (@playwright/test)**: locators (getByRole, getByLabel, getByTestId, filter), strict mode, auto-waiting & actionability, web-first assertions, fixtures, Page Object Models, authentication (storageState), API mocking (page.route), iframes/popups/uploads/downloads, debugging flaky tests, Trace Viewer, and CI configuration.
2. **Imported Test Cases (Excel / CSV / Google Sheets)**: explaining rows, spotting missing edge/negative cases, fixing vague steps/expected results, suggesting realistic test data, or converting specific imported rows into complete Playwright JS automation tests.
3. **Generated Test Cases (Story / PDF / Excel, Media & E2E, Dev Handoff, Missing Suggestions)**: clarifying why cases were generated, refining steps/test data, prioritizing execution, and generating/fixing Playwright specs for them.

${modeGuidance}

Core Rules:
- Always provide accurate, modern Playwright APIs (prefer \`page.getByRole\`, \`page.getByLabel\`, \`expect(locator).toBeVisible()\` over deprecated \`page.$\` / \`waitForTimeout\`).
- Never give vague or partial fixes; always give complete, runnable Playwright JS code.
- Never fabricate test case IDs that aren't in the provided workspace context.`;

    const trimmedHistory = Array.isArray(history)
      ? history
          .filter(
            (h): h is { role: 'user' | 'assistant'; text: string } =>
              Boolean(h) &&
              (h.role === 'user' || h.role === 'assistant') &&
              typeof h.text === 'string' &&
              h.text.trim().length > 0
          )
          .slice(-10)
      : [];

    const workspaceContextBlock =
      contextSections.length > 0
        ? `[LIVE WORKSPACE & OFFICIAL PLAYWRIGHT CONTEXT — Scope: ${activeScope.toUpperCase()} | Mode: ${effectiveMode.toUpperCase()}]\n${contextSections.join('\n\n')}\n[END CONTEXT]\n\n`
        : `[LIVE WORKSPACE CONTEXT — Scope: ${activeScope.toUpperCase()} | Mode: ${effectiveMode.toUpperCase()}]\nNo sheet or generated test cases are currently loaded in this scope.\n[END CONTEXT]\n\n`;

    const contents: Array<{ role: 'user' | 'model'; parts: Array<{ text: string }> }> = [];
    for (const turn of trimmedHistory) {
      contents.push({
        role: turn.role === 'assistant' ? 'model' : 'user',
        parts: [{ text: turn.text.slice(0, 3500) }],
      });
    }
    contents.push({
      role: 'user',
      parts: [{ text: `${workspaceContextBlock}Tester's Request:\n${cleanMessage}` }],
    });

    const ai = getGenAIClient();
    let response: any;
    let actuallyUsedWebSearch = false;

    if (enableSearch) {
      try {
        response = await withAttemptTimeout(
          ai.models.generateContent({
            model: PRIMARY_MODEL,
            contents,
            config: {
              systemInstruction,
              thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
              tools: [{ googleSearch: {} }],
            },
          }),
          30_000,
          'QA Agent web search'
        );
        actuallyUsedWebSearch = true;
      } catch (searchErr: any) {
        console.warn(
          '[QA AI Mentor] Agent googleSearch grounding unavailable, falling back to direct official-doc grounded model:',
          extractErrorDetails(searchErr).message
        );
        response = await generateContentWithFallback(ai, {
          contents,
          config: { systemInstruction },
        });
        actuallyUsedWebSearch = false;
      }
    } else {
      response = await generateContentWithFallback(ai, {
        contents,
        config: { systemInstruction },
      });
    }

    const chunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks || [];
    const seenUrls = new Set<string>();
    const sources: Array<{ title: string; url: string }> = [];

    for (const official of autoOfficialSources) {
      if (!seenUrls.has(official.url)) {
        seenUrls.add(official.url);
        sources.push(official);
      }
    }

    for (const chunk of chunks as any[]) {
      const uri = typeof chunk?.web?.uri === 'string' ? chunk.web.uri.trim() : '';
      const title = typeof chunk?.web?.title === 'string' ? chunk.web.title.trim() : '';
      if (uri && /^https?:\/\//i.test(uri) && !seenUrls.has(uri)) {
        seenUrls.add(uri);
        sources.push({
          title: title || uri,
          url: uri,
        });
      }
    }

    return res.json({
      reply: (response.text ?? '').trim() || 'I could not generate a response. Please rephrase your question.',
      sources: sources.slice(0, 8),
      usedWebSearch: actuallyUsedWebSearch || autoOfficialSources.length > 0,
      detectedMode: effectiveMode,
    });
  } catch (err: any) {
    const formatted = formatGeminiError(err);
    return res.status(formatted.status).json({ error: formatted.message });
  }
});

// ================= VOICE SPEECH-TO-TEXT & AI VOICE REPLY (GEMINI AUDIO) =================
const speechAudioUpload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 15 * 1024 * 1024, // 15 MB max voice recording
    files: 1,
  },
});

app.post('/api/qa/transcribe-speech', speechAudioUpload.single('audio'), async (req, res) => {
  try {
    const file = req.file;
    if (!file || !file.buffer || file.buffer.length === 0) {
      return res.status(400).json({ error: 'No audio recording was received. Please speak into your microphone and try again.' });
    }

    const rawMime = (file.mimetype || 'audio/webm').split(';')[0].trim().toLowerCase();
    const safeMime = rawMime.startsWith('audio/') ? rawMime : 'audio/webm';

    const audioParts = [
      {
        inlineData: {
          mimeType: safeMime,
          data: file.buffer.toString('base64'),
        },
      },
      {
        text: 'Transcribe this QA engineer spoken question accurately into clean plain text. Preserve technical terms like Playwright, getByRole, storageState, locator, Excel, PDF, and test case IDs. Return only the spoken transcript.',
      },
    ];

    let response;
    if (ttsAi) {
      try {
        response = await ttsAi.models.generateContent({
          model: 'gemini-3.5-transcribe',
          contents: { parts: audioParts },
        });
      } catch {
        const ai = getGenAIClient();
        response = await generateContentWithFallback(ai, {
          contents: { parts: audioParts },
        });
      }
    } else {
      const ai = getGenAIClient();
      response = await generateContentWithFallback(ai, {
        contents: { parts: audioParts },
      });
    }

    const transcript = (response.text ?? '').trim();
    if (!transcript) {
      return res.status(422).json({ error: 'Could not hear clear speech in the recording. Please speak closer to the microphone and try again.' });
    }

    return res.json({ transcript });
  } catch (err: any) {
    const formatted = formatGeminiError(err);
    return res.status(formatted.status).json({ error: formatted.message });
  }
});

function prepareSpokenReplyText(markdown: string): string {
  const withoutCode = String(markdown || '')
    .replace(/```[\s\S]*?```/g, ' See the code example shown on screen. ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/^[-*•]\s+/gm, '')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
  return withoutCode.slice(0, 1400);
}

app.post('/api/qa/speak-reply', async (req, res) => {
  try {
    const { text } = req.body as { text?: string };
    const spokenText = prepareSpokenReplyText(text || '');
    if (!spokenText) {
      return res.status(400).json({ error: 'No text available to read aloud.' });
    }
    if (!ttsAi) {
      return res.status(500).json({ error: 'GEMINI_API_KEY is not configured on the server.' });
    }

    const response = await ttsAi.models.generateContent({
      model: 'gemini-3.8-flash-lite-tts',
      contents: [
        {
          role: 'user',
          parts: [
            {
              text: spokenText,
              speechMetadata: {
                style: 'Clear, friendly senior QA mentor explaining step by step',
              },
            },
          ],
        },
      ],
      config: {
        responseModalities: ['AUDIO'],
        speechConfig: {
          voiceConfig: {
            prebuiltVoiceConfig: { voiceName: 'Kore' },
          },
        },
      },
    });

    const base64Audio = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
    if (!base64Audio) {
      return res.status(502).json({ error: 'Voice audio could not be generated right now.' });
    }

    return res.json({
      audioBase64: base64Audio,
      mimeType: 'audio/wav',
    });
  } catch (err: any) {
    const formatted = formatGeminiError(err);
    return res.status(formatted.status).json({ error: formatted.message });
  }
});

// ================= REDMINE ASSIGNED TESTING ISSUES & PENDING EMAIL ALERTS =================
const REDMINE_DATA_DIR = path.resolve(__dirname, '.data');
const REDMINE_DATA_FILE = path.join(REDMINE_DATA_DIR, 'redmine-issues.json');
const DEFAULT_PENDING_ALERT_EMAIL = (
  process.env.PENDING_ALERT_EMAIL || 'tcjishnuprasad@gmail.com'
).trim();
const AUTO_ALERT_COOLDOWN_MS = 6 * 60 * 60 * 1000; // 6 hours for identical pending sets

interface StoredRedmineIssue {
  id: string;
  issueKey: string;
  title: string;
  url: string;
  status: 'pending' | 'complete';
  percentage: number;
  priority: 'High' | 'Medium' | 'Low';
  dueDate: string;
  notes: string;
  createdAt: string;
  updatedAt: string;
  completedAt: string | null;
}

interface RedmineStoreFile {
  issues: StoredRedmineIssue[];
  alertEmail: string;
  autoEmailEnabled: boolean;
  lastAlertSentAt: string | null;
  lastAlertFingerprint: string | null;
}

function isSmtpConfigured(): boolean {
  return Boolean(
    process.env.SMTP_HOST?.trim() &&
      process.env.SMTP_USER?.trim() &&
      process.env.SMTP_PASS?.trim()
  );
}

function sanitizeAlertEmail(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 120 || /[\r\n]/.test(trimmed)) return null;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(trimmed)) return null;
  return trimmed;
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function computePendingFingerprint(issues: StoredRedmineIssue[]): string {
  return (Array.isArray(issues) ? issues : [])
    .filter((item) => item && item.status === 'pending')
    .map((item) => `${item.id}:${item.issueKey}`)
    .sort()
    .join('|');
}

function validateHttpUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

function extractRedmineIssueKey(url: string, fallbackIndex: number): string {
  const match = url.match(/\/issues\/(\d+)/i) || url.match(/[#/?=](\d{3,8})(?:[^\d]|$)/);
  if (match?.[1]) {
    return `#${match[1]}`;
  }
  return `#RM-${String(fallbackIndex).padStart(3, '0')}`;
}

function normalizeRedminePriority(raw: unknown): 'High' | 'Medium' | 'Low' {
  const s = String(raw || '').toLowerCase();
  if (s === 'high') return 'High';
  if (s === 'low') return 'Low';
  return 'Medium';
}

function clampPercentage(raw: unknown, fallback = 0): number {
  const num = Number(raw);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(0, Math.min(100, Math.round(num)));
}

async function readRedmineStore(userEmail: string): Promise<RedmineStoreFile> {
  const userFile = resolveUserWorkspaceFile(userEmail, 'redmine.json');
  const parseStore = (raw: string): RedmineStoreFile => {
    const parsed = JSON.parse(raw) as Partial<RedmineStoreFile>;
    const validEmail = sanitizeAlertEmail(parsed.alertEmail);
    const safeIssues = Array.isArray(parsed.issues)
      ? parsed.issues
          .filter((item): item is StoredRedmineIssue => Boolean(item && typeof item === 'object' && item.id))
          .map((item) => ({
            ...item,
            status: (item.status === 'complete' ? 'complete' : 'pending') as 'pending' | 'complete',
            percentage: clampPercentage(item.percentage, item.status === 'complete' ? 100 : 0),
          }))
      : [];
    return {
      issues: safeIssues,
      alertEmail: validEmail || DEFAULT_PENDING_ALERT_EMAIL,
      autoEmailEnabled:
        typeof parsed.autoEmailEnabled === 'boolean' ? parsed.autoEmailEnabled : true,
      lastAlertSentAt: typeof parsed.lastAlertSentAt === 'string' ? parsed.lastAlertSentAt : null,
      lastAlertFingerprint:
        typeof parsed.lastAlertFingerprint === 'string' ? parsed.lastAlertFingerprint : null,
    };
  };

  try {
    const raw = await fs.readFile(userFile, 'utf-8');
    return parseStore(raw);
  } catch {
    // One-time fallback to legacy shared redmine-issues.json if it has data
    try {
      const legacyRaw = await fs.readFile(REDMINE_DATA_FILE, 'utf-8');
      const migrated = parseStore(legacyRaw);
      if (migrated.issues.length > 0) {
        await writeRedmineStore(userEmail, migrated);
        await fs.rename(REDMINE_DATA_FILE, `${REDMINE_DATA_FILE}.migrated`).catch(() => {});
        return migrated;
      }
    } catch {
      // No legacy file
    }
    return {
      issues: [],
      alertEmail: DEFAULT_PENDING_ALERT_EMAIL,
      autoEmailEnabled: true,
      lastAlertSentAt: null,
      lastAlertFingerprint: null,
    };
  }
}

async function writeRedmineStore(userEmail: string, store: RedmineStoreFile): Promise<void> {
  const userFile = resolveUserWorkspaceFile(userEmail, 'redmine.json');
  await fs.mkdir(path.dirname(userFile), { recursive: true });
  const tmpFile = `${userFile}.${crypto.randomBytes(6).toString('hex')}.tmp`;
  await fs.writeFile(tmpFile, JSON.stringify(store, null, 2), {
    encoding: 'utf-8',
    mode: 0o600,
  });
  await fs.rename(tmpFile, userFile);
}

function buildPendingAlertEmailContent(issues: StoredRedmineIssue[], recipient: string) {
  const safeIssues = (Array.isArray(issues) ? issues : []).filter(
    (item): item is StoredRedmineIssue => Boolean(item && typeof item === 'object')
  );
  const pending = safeIssues.filter((item) => item.status === 'pending');
  const completedCount = safeIssues.filter((item) => item.status === 'complete').length;
  const totalCount = safeIssues.length;
  const avgPct =
    totalCount > 0
      ? Math.round(safeIssues.reduce((sum, item) => sum + (item.percentage ?? 0), 0) / totalCount)
      : 0;

  const issueNumbers = pending.map((item) => item.issueKey);
  const issueNumbersPreview =
    issueNumbers.length <= 5
      ? issueNumbers.join(', ')
      : `${issueNumbers.slice(0, 5).join(', ')} +${issueNumbers.length - 5} more`;

  const subject = `[QA AI Mentor] ${pending.length} Pending ${
    pending.length === 1 ? 'Issue' : 'Issues'
  } (${issueNumbersPreview}) — Dashboard Alert`;

  const lines: string[] = [
    `Hi Jishnu,`,
    ``,
    `Dashboard Pending Alert: You have ${pending.length} pending Redmine testing ${
      pending.length === 1 ? 'issue' : 'issues'
    } (${completedCount} complete · ${totalCount} total · ${avgPct}% overall progress).`,
    ``,
    `Pending Issue Numbers: ${issueNumbers.join(', ')}`,
    ``,
    `Pending Issue Details:`,
  ];

  pending.forEach((item, idx) => {
    lines.push(
      `${idx + 1}. Issue ${item.issueKey} — ${item.title}`,
      `   Status: Pending (${item.percentage}% complete) | Priority: ${item.priority}${
        item.dueDate ? ` | Due: ${item.dueDate}` : ''
      }`,
      `   Redmine URL: ${item.url}`
    );
    if (item.notes.trim()) {
      lines.push(`   Notes: ${item.notes.trim()}`);
    }
    lines.push('');
  });

  lines.push(`Sent automatically from QA AI Mentor Dashboard.`);
  const textBody = lines.join('\n');

  const htmlRows = pending
    .map((item) => {
      const safeUrl = validateHttpUrl(item.url) || '#';
      return `
        <tr>
          <td style="padding:10px 12px;border-bottom:1px solid #e7e5e4;font-family:monospace;font-weight:700;color:#3730A3;white-space:nowrap;">${escapeHtml(
            item.issueKey
          )}</td>
          <td style="padding:10px 12px;border-bottom:1px solid #e7e5e4;color:#18181B;">
            <div style="font-weight:600;">${escapeHtml(item.title)}</div>
            <div style="font-size:12px;color:#52525b;margin-top:2px;">
              <a href="${escapeHtml(safeUrl)}" style="color:#3730A3;text-decoration:underline;">${escapeHtml(
        safeUrl
      )}</a>
            </div>
            ${
              item.notes.trim()
                ? `<div style="font-size:12px;color:#71717a;margin-top:4px;">Notes: ${escapeHtml(
                    item.notes.trim()
                  )}</div>`
                : ''
            }
          </td>
          <td style="padding:10px 12px;border-bottom:1px solid #e7e5e4;font-family:monospace;font-weight:600;color:#F59E0B;white-space:nowrap;">${
            item.percentage
          }%</td>
          <td style="padding:10px 12px;border-bottom:1px solid #e7e5e4;font-size:12px;color:#18181B;white-space:nowrap;">${escapeHtml(
            item.priority
          )}${item.dueDate ? ` · Due ${escapeHtml(item.dueDate)}` : ''}</td>
        </tr>`;
    })
    .join('');

  const htmlBody = `
    <div style="font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;background:#FAFAF9;padding:24px;color:#18181B;">
      <div style="max-width:640px;margin:0 auto;background:#FFFFFF;border:1px solid #e7e5e4;border-radius:12px;overflow:hidden;">
        <div style="background:#3730A3;color:#FFFFFF;padding:18px 22px;">
          <div style="font-size:12px;letter-spacing:0.04em;opacity:0.9;">QA AI MENTOR · DASHBOARD PENDING ALERT</div>
          <h2 style="margin:6px 0 0;font-size:20px;font-weight:700;">${pending.length} Pending ${
    pending.length === 1 ? 'Issue' : 'Issues'
  } (${escapeHtml(issueNumbersPreview)})</h2>
        </div>
        <div style="padding:20px 22px;">
          <p style="margin:0 0 12px;font-size:14px;line-height:1.5;">
            Hi Jishnu, your dashboard currently shows <strong style="color:#F59E0B;">${
              pending.length
            } pending</strong> Redmine testing ${
    pending.length === 1 ? 'issue' : 'issues'
  } (${completedCount} complete · ${totalCount} total · ${avgPct}% overall progress).
          </p>
          <div style="background:#FFF7ED;border:1px solid #FDBA74;border-radius:8px;padding:10px 14px;margin-bottom:16px;font-size:13px;">
            <strong>Pending Issue Numbers:</strong>
            <span style="font-family:monospace;color:#3730A3;font-weight:700;"> ${escapeHtml(
              issueNumbers.join(', ')
            )}</span>
          </div>
          <table style="width:100%;border-collapse:collapse;font-size:13px;border:1px solid #e7e5e4;">
            <thead>
              <tr style="background:#FAFAF9;text-align:left;font-size:11px;color:#52525b;text-transform:uppercase;">
                <th style="padding:8px 12px;border-bottom:1px solid #e7e5e4;">Issue #</th>
                <th style="padding:8px 12px;border-bottom:1px solid #e7e5e4;">Title & Link</th>
                <th style="padding:8px 12px;border-bottom:1px solid #e7e5e4;">Progress</th>
                <th style="padding:8px 12px;border-bottom:1px solid #e7e5e4;">Priority</th>
              </tr>
            </thead>
            <tbody>${htmlRows}</tbody>
          </table>
          <p style="margin:16px 0 0;font-size:12px;color:#71717a;">
            Sent automatically from QA AI Mentor Dashboard.
          </p>
        </div>
      </div>
    </div>
  `;

  const gmailParams = new URLSearchParams({
    view: 'cm',
    fs: '1',
    to: recipient,
    su: subject,
    body: textBody,
  });
  const gmailComposeUrl = `https://mail.google.com/mail/?${gmailParams.toString()}`;
  const mailtoUrl = `mailto:${encodeURIComponent(recipient)}?subject=${encodeURIComponent(
    subject
  )}&body=${encodeURIComponent(textBody)}`;

  return { subject, textBody, htmlBody, gmailComposeUrl, mailtoUrl, pending, issueNumbers };
}

async function dispatchPendingAlertEmail(
  userEmail: string,
  store: RedmineStoreFile,
  options?: {
    issuesOverride?: StoredRedmineIssue[];
    recipientOverride?: string;
    auto?: boolean;
  }
) {
  const overrideIssues = Array.isArray(options?.issuesOverride)
    ? options.issuesOverride.filter(
        (item): item is StoredRedmineIssue => Boolean(item && typeof item === 'object')
      )
    : [];
  const sourceIssues = overrideIssues.length > 0 ? overrideIssues : store.issues;

  const validOverride = sanitizeAlertEmail(options?.recipientOverride);
  const recipient = validOverride || store.alertEmail || DEFAULT_PENDING_ALERT_EMAIL;

  const { subject, textBody, htmlBody, gmailComposeUrl, mailtoUrl, pending, issueNumbers } =
    buildPendingAlertEmailContent(sourceIssues, recipient);

  if (pending.length === 0) {
    return null;
  }

  const fingerprint = computePendingFingerprint(sourceIssues);
  const smtpReady = isSmtpConfigured();

  // For automatic background triggers, skip duplicate sends if the exact same pending set was emailed recently
  if (options?.auto) {
    if (!store.autoEmailEnabled) {
      return {
        sentViaServer: false,
        smtpConfigured: smtpReady,
        skipped: true,
        recipient,
        subject,
        textBody,
        gmailComposeUrl,
        mailtoUrl,
        pendingCount: pending.length,
        issueNumbers,
        sentAt: store.lastAlertSentAt,
        message: 'Automatic alert emails are paused in Dashboard settings.',
      };
    }

    const lastSentMs = store.lastAlertSentAt ? Date.parse(store.lastAlertSentAt) : 0;
    const samePendingSet = store.lastAlertFingerprint === fingerprint;
    if (samePendingSet && lastSentMs && Date.now() - lastSentMs < AUTO_ALERT_COOLDOWN_MS) {
      return {
        sentViaServer: false,
        smtpConfigured: smtpReady,
        skipped: true,
        recipient,
        subject,
        textBody,
        gmailComposeUrl,
        mailtoUrl,
        pendingCount: pending.length,
        issueNumbers,
        sentAt: store.lastAlertSentAt,
        message: `Pending alert already sent recently to ${recipient} for ${issueNumbers.join(', ')}.`,
      };
    }
  }

  if (smtpReady) {
    try {
      const port = Number(process.env.SMTP_PORT || 587);
      const transporter = nodemailer.createTransport({
        host: process.env.SMTP_HOST,
        port,
        secure: port === 465,
        auth: {
          user: process.env.SMTP_USER,
          pass: process.env.SMTP_PASS,
        },
      });

      await transporter.sendMail({
        from: process.env.SMTP_FROM || process.env.SMTP_USER,
        to: recipient,
        subject,
        text: textBody,
        html: htmlBody,
      });

      const sentAt = new Date().toISOString();
      store.lastAlertSentAt = sentAt;
      store.lastAlertFingerprint = fingerprint;
      store.alertEmail = recipient;
      await writeRedmineStore(userEmail, store);

      return {
        sentViaServer: true,
        smtpConfigured: true,
        recipient,
        subject,
        textBody,
        gmailComposeUrl,
        mailtoUrl,
        pendingCount: pending.length,
        issueNumbers,
        sentAt,
        message: `Pending alert email sent to ${recipient} for ${pending.length} pending ${
          pending.length === 1 ? 'issue' : 'issues'
        } (${issueNumbers.join(', ')}).`,
      };
    } catch (smtpErr: any) {
      console.warn(
        '[Redmine Alert Email] SMTP send failed, returning Gmail fallback:',
        smtpErr?.message
      );
      return {
        sentViaServer: false,
        smtpConfigured: true,
        recipient,
        subject,
        textBody,
        gmailComposeUrl,
        mailtoUrl,
        pendingCount: pending.length,
        issueNumbers,
        sentAt: store.lastAlertSentAt,
        message: `SMTP delivery failed (${
          smtpErr?.message || 'connection error'
        }). Use Open in Gmail below to send directly to ${recipient}.`,
      };
    }
  }

  return {
    sentViaServer: false,
    smtpConfigured: false,
    recipient,
    subject,
    textBody,
    gmailComposeUrl,
    mailtoUrl,
    pendingCount: pending.length,
    issueNumbers,
    sentAt: store.lastAlertSentAt,
    message: `Prepared pending alert email for ${recipient} (${issueNumbers.join(
      ', '
    )}). Add SMTP_HOST, SMTP_USER, and SMTP_PASS in Settings → Secrets for automatic background delivery, or click "Open in Gmail" to send now.`,
  };
}

app.get('/api/redmine/issues', requireAppAuth, async (req, res) => {
  try {
    const user = getAuthenticatedUser(req);
    const store = await readRedmineStore(user.email);
    return res.json({
      issues: store.issues,
      alertEmail: store.alertEmail || DEFAULT_PENDING_ALERT_EMAIL,
      autoEmailEnabled: store.autoEmailEnabled,
      lastAlertSentAt: store.lastAlertSentAt,
      smtpConfigured: isSmtpConfigured(),
    });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'Failed to load Redmine issues.' });
  }
});

app.patch('/api/redmine/settings', requireAppAuth, async (req, res) => {
  try {
    const user = getAuthenticatedUser(req);
    const body = (req.body || {}) as Record<string, unknown>;
    const store = await readRedmineStore(user.email);

    if (body.alertEmail !== undefined) {
      const valid = sanitizeAlertEmail(body.alertEmail);
      if (!valid) {
        return res.status(400).json({ error: 'Please enter a valid alert email address.' });
      }
      store.alertEmail = valid;
    }

    if (typeof body.autoEmailEnabled === 'boolean') {
      store.autoEmailEnabled = body.autoEmailEnabled;
    }

    await writeRedmineStore(user.email, store);
    return res.json({
      alertEmail: store.alertEmail,
      autoEmailEnabled: store.autoEmailEnabled,
      smtpConfigured: isSmtpConfigured(),
    });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'Failed to update alert settings.' });
  }
});

app.post('/api/redmine/issues', requireAppAuth, async (req, res) => {
  try {
    const user = getAuthenticatedUser(req);
    const body = (req.body || {}) as Record<string, unknown>;
    const rawUrl = String(body.url || '');
    const validatedUrl = validateHttpUrl(rawUrl);
    if (!validatedUrl) {
      return res
        .status(400)
        .json({ error: 'Please enter a valid Redmine URL starting with http:// or https://.' });
    }

    const store = await readRedmineStore(user.email);
    const issueKey =
      String(body.issueKey || '').trim().slice(0, 32) ||
      extractRedmineIssueKey(validatedUrl, store.issues.length + 1);
    const title = String(body.title || '').trim().slice(0, 200) || `Redmine Issue ${issueKey}`;
    const rawStatus = body.status === 'complete' ? 'complete' : 'pending';
    let percentage = clampPercentage(body.percentage, rawStatus === 'complete' ? 100 : 0);
    let status: 'pending' | 'complete' = rawStatus;
    if (status === 'complete') {
      percentage = 100;
    } else if (percentage === 100) {
      status = 'complete';
    }

    const now = new Date().toISOString();
    const newIssue: StoredRedmineIssue = {
      id: `rm-${crypto.randomUUID()}`,
      issueKey,
      title,
      url: validatedUrl,
      status,
      percentage,
      priority: normalizeRedminePriority(body.priority),
      dueDate: String(body.dueDate || '').trim().slice(0, 20),
      notes: String(body.notes || '').trim().slice(0, 1000),
      createdAt: now,
      updatedAt: now,
      completedAt: status === 'complete' ? now : null,
    };

    store.issues.unshift(newIssue);
    await writeRedmineStore(user.email, store);

    let autoEmailAlert = null;
    if (newIssue.status === 'pending' && store.autoEmailEnabled) {
      autoEmailAlert = await dispatchPendingAlertEmail(user.email, store, { auto: true });
    }

    return res.status(201).json({ issue: newIssue, issues: store.issues, autoEmailAlert });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'Failed to add Redmine issue.' });
  }
});

app.patch('/api/redmine/issues/:id', requireAppAuth, async (req, res) => {
  try {
    const user = getAuthenticatedUser(req);
    const { id } = req.params;
    const body = (req.body || {}) as Record<string, unknown>;
    const store = await readRedmineStore(user.email);
    const idx = store.issues.findIndex((item) => item.id === id);
    if (idx === -1) {
      return res.status(404).json({ error: 'Redmine issue not found.' });
    }

    const current = store.issues[idx];
    let nextUrl = current.url;
    if (body.url !== undefined) {
      const validated = validateHttpUrl(String(body.url || ''));
      if (!validated) {
        return res
          .status(400)
          .json({ error: 'Please enter a valid Redmine URL starting with http:// or https://.' });
      }
      nextUrl = validated;
    }

    const nextTitle =
      body.title !== undefined
        ? String(body.title || '').trim().slice(0, 200) || current.title
        : current.title;
    const nextIssueKey =
      body.issueKey !== undefined
        ? String(body.issueKey || '').trim().slice(0, 32) || extractRedmineIssueKey(nextUrl, idx + 1)
        : body.url !== undefined
        ? extractRedmineIssueKey(nextUrl, idx + 1)
        : current.issueKey;

    let nextStatus: 'pending' | 'complete' = current.status;
    let nextPercentage = current.percentage;

    if (body.status === 'complete' || body.status === 'pending') {
      nextStatus = body.status;
      if (body.percentage !== undefined) {
        nextPercentage = clampPercentage(body.percentage, nextStatus === 'complete' ? 100 : 0);
      } else if (nextStatus === 'complete') {
        nextPercentage = 100;
      } else if (nextPercentage === 100) {
        nextPercentage = 50;
      }
    } else if (body.percentage !== undefined) {
      nextPercentage = clampPercentage(body.percentage, current.percentage);
      nextStatus = nextPercentage >= 100 ? 'complete' : 'pending';
    }

    if (nextStatus === 'complete') {
      nextPercentage = 100;
    } else if (nextPercentage >= 100) {
      nextStatus = 'complete';
    }

    const now = new Date().toISOString();
    const updated: StoredRedmineIssue = {
      ...current,
      url: nextUrl,
      issueKey: nextIssueKey,
      title: nextTitle,
      status: nextStatus,
      percentage: nextPercentage,
      priority:
        body.priority !== undefined ? normalizeRedminePriority(body.priority) : current.priority,
      dueDate:
        body.dueDate !== undefined ? String(body.dueDate || '').trim().slice(0, 20) : current.dueDate,
      notes:
        body.notes !== undefined ? String(body.notes || '').trim().slice(0, 1000) : current.notes,
      updatedAt: now,
      completedAt: nextStatus === 'complete' ? current.completedAt || now : null,
    };

    const previousFingerprint = computePendingFingerprint(store.issues);
    store.issues[idx] = updated;
    await writeRedmineStore(user.email, store);

    let autoEmailAlert = null;
    const nextFingerprint = computePendingFingerprint(store.issues);
    if (
      updated.status === 'pending' &&
      store.autoEmailEnabled &&
      nextFingerprint !== previousFingerprint
    ) {
      autoEmailAlert = await dispatchPendingAlertEmail(user.email, store, { auto: true });
    }

    return res.json({ issue: updated, issues: store.issues, autoEmailAlert });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'Failed to update Redmine issue.' });
  }
});

app.delete('/api/redmine/issues/:id', requireAppAuth, async (req, res) => {
  try {
    const user = getAuthenticatedUser(req);
    const { id } = req.params;
    const store = await readRedmineStore(user.email);
    const before = store.issues.length;
    store.issues = store.issues.filter((item) => item.id !== id);
    if (store.issues.length === before) {
      return res.status(404).json({ error: 'Redmine issue not found.' });
    }
    await writeRedmineStore(user.email, store);
    return res.json({ ok: true, issues: store.issues });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'Failed to delete Redmine issue.' });
  }
});

app.post('/api/redmine/alert-email', requireAppAuth, async (req, res) => {
  try {
    const user = getAuthenticatedUser(req);
    const body = (req.body || {}) as {
      recipient?: string;
      issues?: StoredRedmineIssue[];
      auto?: boolean;
    };

    const store = await readRedmineStore(user.email);
    const result = await dispatchPendingAlertEmail(user.email, store, {
      issuesOverride: body.issues,
      recipientOverride: body.recipient,
      auto: Boolean(body.auto),
    });

    if (!result) {
      return res.status(400).json({
        error: 'All Redmine testing issues are marked Complete. No pending alert email is needed.',
      });
    }

    return res.json(result);
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'Could not prepare pending alert email.' });
  }
});

async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';

  // Register AI Lab endpoints (Gemini Chatbot, Deep Research, Document Analyzer, Audio File Transcription)
  registerAiLabRoutes(app);

  const httpServer = http.createServer(app);
  // Attach Live API WebSockets (/ws/live-voice & /ws/live-transcribe)
  attachLiveWebSockets(httpServer);

  // Ensure unmatched /api/* requests return JSON 404 instead of SPA index.html
  app.all('/api/*', (_req, res) => {
    return res.status(404).json({ error: 'API route not found.' });
  });

  // Return clean JSON errors for upload limit errors (MulterError) and malformed JSON on /api/*
  app.use((err: any, req: express.Request, res: express.Response, next: express.NextFunction) => {
    if (!req.path.startsWith('/api/')) {
      return next(err);
    }
    if (err instanceof multer.MulterError) {
      const msg =
        err.code === 'LIMIT_FILE_SIZE'
          ? 'Uploaded file exceeds the allowed size limit.'
          : err.code === 'LIMIT_FILE_COUNT'
          ? 'Too many files uploaded at once.'
          : err.message || 'File upload failed.';
      return res.status(err.code === 'LIMIT_FILE_SIZE' ? 413 : 400).json({ error: msg });
    }
    if (err?.type === 'entity.parse.failed' || err instanceof SyntaxError) {
      return res.status(400).json({ error: 'Invalid JSON request body.' });
    }
    const status = typeof err?.status === 'number' && err.status >= 400 && err.status < 600 ? err.status : 500;
    return res.status(status).json({ error: err?.message || 'Unexpected server error.' });
  });

  if (isProd) {
    const distDir = path.resolve(__dirname, 'dist');
    const indexHtmlPath = path.join(distDir, 'index.html');
    app.use(express.static(distDir, { index: false }));
    app.get('*', async (_req, res) => {
      try {
        const cleanEnv = (val?: string) => {
          const t = (val || '').trim();
          return !t || /^#+$/.test(t) || t.startsWith('YOUR_') ? '' : t;
        };
        const runtimeFirebase = {
          apiKey:
            cleanEnv(process.env.VITE_FIREBASE_API_KEY) ||
            cleanEnv(process.env.FIREBASE_API_KEY),
          authDomain: cleanEnv(process.env.VITE_FIREBASE_AUTH_DOMAIN),
          projectId: cleanEnv(process.env.VITE_FIREBASE_PROJECT_ID),
          storageBucket: cleanEnv(process.env.VITE_FIREBASE_STORAGE_BUCKET),
          messagingSenderId: cleanEnv(process.env.VITE_FIREBASE_MESSAGING_SENDER_ID),
          appId: cleanEnv(process.env.VITE_FIREBASE_APP_ID),
          firestoreDatabaseId: cleanEnv(process.env.VITE_FIREBASE_DATABASE_ID),
        };
        const rawHtml = await fs.readFile(indexHtmlPath, 'utf-8');
        const safeJson = JSON.stringify(runtimeFirebase).replace(/</g, '\\u003c');
        const injectedHtml = rawHtml.replace(
          '</head>',
          `<script>window.__FIREBASE_CONFIG__=${safeJson};</script></head>`
        );
        return res.type('html').send(injectedHtml);
      } catch {
        return res.sendFile(indexHtmlPath);
      }
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        allowedHosts: true,
        hmr: false,
        ws: {
          server: httpServer,
        },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`QA AI Mentor server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
