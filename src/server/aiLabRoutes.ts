import type http from 'node:http';
import crypto from 'node:crypto';
import type express from 'express';
import JSZip from 'jszip';
import multer from 'multer';
import * as XLSX from 'xlsx';
import { WebSocketServer, type WebSocket } from 'ws';
import {
  GoogleGenAI,
  Modality,
  ThinkingLevel,
  Type,
  type LiveServerMessage,
} from '@google/genai';

// Module-scope Gemini clients (never instantiate per-request or per-WS-connection)
const aiClient = process.env.GEMINI_API_KEY
  ? new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    })
  : null;

// Live API (BidiGenerateContent) and gemini-3.5-transcribe require v1beta (SDK 3.x defaults to v1)
const liveAiClient = process.env.GEMINI_API_KEY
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

function requireAi(): GoogleGenAI {
  if (!aiClient) {
    throw new Error('GEMINI_API_KEY is not configured on the server.');
  }
  return aiClient;
}

function requireLiveAi(): GoogleGenAI {
  if (!liveAiClient) {
    throw new Error('GEMINI_API_KEY is not configured on the server.');
  }
  return liveAiClient;
}

function parseGeminiError(err: any): { status: number; message: string; needsPaidKey: boolean } {
  let status =
    typeof err?.status === 'number'
      ? err.status
      : typeof err?.statusCode === 'number'
      ? err.statusCode
      : 500;
  let message =
    typeof err?.message === 'string' && err.message.trim()
      ? err.message.trim()
      : 'Unexpected error communicating with Gemini.';

  const trimmed = message.trim();
  if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
    try {
      const parsed = JSON.parse(trimmed);
      const inner = parsed?.error ?? parsed;
      if (typeof inner?.code === 'number') status = inner.code;
      if (typeof inner?.message === 'string' && inner.message.trim()) {
        message = inner.message.trim();
      }
    } catch {
      // keep raw message
    }
  }

  const lower = message.toLowerCase();
  const needsPaidKey =
    status === 403 ||
    lower.includes('billing') ||
    lower.includes('paid') ||
    lower.includes('free tier') ||
    lower.includes('limit: 0') ||
    lower.includes('permission') ||
    lower.includes('not enabled') ||
    lower.includes('tier') ||
    (status === 400 && lower.includes('key'));

  return { status: status >= 400 && status < 600 ? status : 500, message, needsPaidKey };
}

function isTransientHighDemandError(err: any): boolean {
  const { status, message } = parseGeminiError(err);
  const lower = message.toLowerCase();
  return (
    status === 503 ||
    status === 429 ||
    status === 502 ||
    status === 504 ||
    lower.includes('high demand') ||
    lower.includes('unavailable') ||
    lower.includes('overloaded') ||
    lower.includes('resource_exhausted')
  );
}

function isQuotaError(err: any): boolean {
  const { status, message } = parseGeminiError(err);
  const lower = message.toLowerCase();
  return (
    status === 429 ||
    lower.includes('exceeded your current quota') ||
    lower.includes('resource_exhausted')
  );
}

function withAiLabTimeout<T>(promise: Promise<T>, timeoutMs: number, label: string): Promise<T> {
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

async function generateWithResilience(params: {
  model: string;
  contents: any;
  config?: Record<string, any>;
  allowFallbackToLite?: boolean;
}): Promise<{ response: any; modelUsed: string }> {
  const ai = requireAi();
  const tryRun = async (model: string, config?: Record<string, any>, maxAttempts = 2, timeoutMs = 60_000) => {
    let lastErr: unknown;
    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      try {
        const res = await withAiLabTimeout(
          ai.models.generateContent({
            model,
            contents: params.contents,
            config: config && Object.keys(config).length > 0 ? config : undefined,
          }),
          timeoutMs,
          `Gemini ${model}`
        );
        return res;
      } catch (err) {
        lastErr = err;
        if (model !== 'gemini-3.5-flash-lite' && isQuotaError(err)) {
          throw err;
        }
        if (!isTransientHighDemandError(err) || attempt === maxAttempts - 1) {
          throw err;
        }
        await new Promise((r) => setTimeout(r, 650));
      }
    }
    throw lastErr;
  };

  try {
    const response = await tryRun(params.model, params.config, 2, 45_000);
    return { response, modelUsed: params.model };
  } catch (err) {
    if (
      params.allowFallbackToLite !== false &&
      params.model !== 'gemini-3.5-flash-lite' &&
      isTransientHighDemandError(err)
    ) {
      const liteConfig = params.config ? { ...params.config } : {};
      // Strip primary-model thinkingConfig when falling back so flash-lite stays fast and compatible
      if ('thinkingConfig' in liteConfig) {
        delete liteConfig.thinkingConfig;
      }
      const response = await tryRun('gemini-3.5-flash-lite', liteConfig, 3, 75_000);
      return { response, modelUsed: 'gemini-3.5-flash-lite' };
    }
    throw err;
  }
}

// ---------- Deep Research Helpers ----------

function extractInteractionOutput(interaction: any): {
  reportText: string;
  thoughts: string[];
  sources: Array<{ title: string; url: string }>;
} {
  let reportText = '';
  const thoughts: string[] = [];
  const sourceMap = new Map<string, { title: string; url: string }>();

  const steps = Array.isArray(interaction?.steps) ? interaction.steps : [];
  for (const step of steps) {
    if (!step || typeof step !== 'object') continue;

    if (step.type === 'thought') {
      const summaryText = Array.isArray(step.summary)
        ? step.summary
            .map((item: any) => (typeof item === 'string' ? item : item?.text || ''))
            .filter(Boolean)
            .join(' ')
            .trim()
        : typeof step.summary === 'string'
        ? step.summary.trim()
        : typeof step.text === 'string'
        ? step.text.trim()
        : '';
      if (summaryText) {
        thoughts.push(summaryText);
      }
    }

    if (step.type === 'model_output') {
      const contents = Array.isArray(step.content) ? step.content : [];
      for (const item of contents) {
        if (item?.type === 'text' && typeof item.text === 'string') {
          reportText += (reportText ? '\n\n' : '') + item.text;
        }
        if (Array.isArray(item?.annotations)) {
          for (const ann of item.annotations) {
            const url = ann?.url || ann?.source || ann?.uri;
            if (typeof url === 'string' && /^https?:\/\//i.test(url)) {
              sourceMap.set(url, {
                title: String(ann?.title || url).slice(0, 140),
                url,
              });
            }
          }
        }
      }
    }

    if (step.type === 'google_search_result' && Array.isArray(step.result)) {
      for (const r of step.result) {
        const url = r?.url || r?.uri;
        if (typeof url === 'string' && /^https?:\/\//i.test(url)) {
          sourceMap.set(url, {
            title: String(r?.title || url).slice(0, 140),
            url,
          });
        }
      }
    }
  }

  // Fallback check on interaction.outputs for newer/alternate interaction shapes
  if (!reportText && Array.isArray(interaction?.outputs)) {
    for (const out of interaction.outputs) {
      if (typeof out?.text === 'string' && out.text.trim()) {
        reportText += (reportText ? '\n\n' : '') + out.text.trim();
      }
    }
  }

  // Extract markdown links [Title](https://...) from reportText if sources list is sparse
  const mdLinkRegex = /\[([^\]]{2,140})\]\((https?:\/\/[^\s)]+)\)/g;
  let match: RegExpExecArray | null;
  while ((match = mdLinkRegex.exec(reportText)) !== null) {
    const title = match[1].trim();
    const url = match[2].trim();
    if (!sourceMap.has(url)) {
      sourceMap.set(url, { title, url });
    }
  }

  return {
    reportText: reportText.trim(),
    thoughts,
    sources: Array.from(sourceMap.values()).slice(0, 30),
  };
}

// ---------- Document Analysis Helpers ----------

const DOC_MIME_BY_EXT: Record<string, string> = {
  '.pdf': 'application/pdf',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  '.csv': 'text/csv',
  '.txt': 'text/plain',
  '.md': 'text/plain',
};

function resolveDocumentMime(fileName: string, incomingMime?: string): string | null {
  const lower = fileName.toLowerCase();
  for (const [ext, mime] of Object.entries(DOC_MIME_BY_EXT)) {
    if (lower.endsWith(ext)) return mime;
  }
  const cleanMime = (incomingMime || '').split(';')[0].trim().toLowerCase();
  if (Object.values(DOC_MIME_BY_EXT).includes(cleanMime)) {
    return cleanMime;
  }
  return null;
}

async function extractTextFallbackFromOfficeOrText(
  buffer: Buffer,
  fileName: string,
  mimeType: string
): Promise<string> {
  const lower = fileName.toLowerCase();

  if (mimeType === 'text/plain' || mimeType === 'text/csv' || lower.endsWith('.txt') || lower.endsWith('.md') || lower.endsWith('.csv')) {
    return buffer.toString('utf8').slice(0, 90000);
  }

  if (lower.endsWith('.xlsx') || mimeType.includes('spreadsheetml')) {
    const wb = XLSX.read(buffer, { type: 'buffer' });
    const parts: string[] = [];
    for (const sheetName of wb.SheetNames.slice(0, 8)) {
      const sheet = wb.Sheets[sheetName];
      const csv = XLSX.utils.sheet_to_csv(sheet);
      parts.push(`=== Sheet: ${sheetName} ===\n${csv.slice(0, 20000)}`);
    }
    return parts.join('\n\n').slice(0, 90000);
  }

  if (lower.endsWith('.docx') || mimeType.includes('wordprocessingml')) {
    const zip = await JSZip.loadAsync(buffer);
    const xml = await zip.file('word/document.xml')?.async('string');
    if (xml) {
      return xml
        .replace(/<w:p[^>]*>/g, '\n')
        .replace(/<[^>]+>/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 90000);
    }
  }

  if (lower.endsWith('.pptx') || mimeType.includes('presentationml')) {
    const zip = await JSZip.loadAsync(buffer);
    const slideNames = Object.keys(zip.files)
      .filter((name) => /^ppt\/slides\/slide\d+\.xml$/i.test(name))
      .sort((a, b) => {
        const na = parseInt(a.match(/\d+/)?.[0] || '0', 10);
        const nb = parseInt(b.match(/\d+/)?.[0] || '0', 10);
        return na - nb;
      });
    const slides: string[] = [];
    for (const sName of slideNames.slice(0, 40)) {
      const xml = await zip.file(sName)?.async('string');
      if (xml) {
        const text = xml
          .replace(/<a:p[^>]*>/g, '\n')
          .replace(/<[^>]+>/g, ' ')
          .replace(/\s+/g, ' ')
          .trim();
        if (text) slides.push(`--- ${sName} ---\n${text}`);
      }
    }
    return slides.join('\n\n').slice(0, 90000);
  }

  return '';
}

interface CachedDocSession {
  id: string;
  fileName: string;
  mimeType: string;
  base64Data?: string;
  extractedText?: string;
  summary: string;
  createdAt: number;
}

const docSessionCache = new Map<string, CachedDocSession>();
const MAX_DOC_SESSIONS = 20;
const DOC_SESSION_TTL_MS = 45 * 60 * 1000;

function saveDocSession(session: CachedDocSession) {
  const now = Date.now();
  for (const [key, item] of docSessionCache.entries()) {
    if (now - item.createdAt > DOC_SESSION_TTL_MS) {
      docSessionCache.delete(key);
    }
  }
  while (docSessionCache.size >= MAX_DOC_SESSIONS) {
    const oldestKey = docSessionCache.keys().next().value;
    if (!oldestKey) break;
    docSessionCache.delete(oldestKey);
  }
  docSessionCache.set(session.id, session);
}

// ---------- Audio File Transcription Helpers ----------

const AUDIO_MIME_BY_EXT: Record<string, string> = {
  '.mp3': 'audio/mp3',
  '.wav': 'audio/wav',
  '.webm': 'audio/webm',
  '.m4a': 'audio/mp4',
  '.mp4': 'audio/mp4',
  '.ogg': 'audio/ogg',
  '.flac': 'audio/flac',
  '.aac': 'audio/aac',
};

function resolveAudioMime(fileName: string, incomingMime?: string): string {
  const cleanMime = (incomingMime || '').split(';')[0].trim().toLowerCase();
  if (cleanMime.startsWith('audio/')) {
    return cleanMime === 'audio/mpeg' ? 'audio/mp3' : cleanMime;
  }
  const lower = fileName.toLowerCase();
  for (const [ext, mime] of Object.entries(AUDIO_MIME_BY_EXT)) {
    if (lower.endsWith(ext)) return mime;
  }
  return 'audio/webm';
}

// ---------- Chatbot Allowed Models ----------

const ALLOWED_CHAT_MODELS = new Set([
  'gemini-4-hydrogen',
  'gemini-3.5-flash-lite',
  'gemini-4-neon',
  'gemini-4-carbon',
]);

const ALLOWED_LIVE_VOICES = new Set([
  'Zephyr',
  'Puck',
  'Charon',
  'Kore',
  'Fenrir',
  'Aoede',
  'Leda',
  'Orus',
]);

// ---------- Express Route Registration ----------

export function registerAiLabRoutes(app: express.Express) {
  const docUpload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 25 * 1024 * 1024, files: 1 },
  });

  const audioFileUpload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 25 * 1024 * 1024, files: 1 },
  });

  // 1. Multi-Turn Gemini Chatbot
  app.post('/api/ailab/chat', async (req, res) => {
    try {
      const ai = requireAi();
      const body = (req.body || {}) as {
        model?: string;
        systemInstruction?: string;
        history?: Array<{ role?: string; text?: string }>;
        message?: string;
      };

      const message = String(body.message || '').trim();
      if (!message) {
        return res.status(400).json({ error: 'Please enter a message.' });
      }

      const requestedModel = String(body.model || 'gemini-4-hydrogen').trim();
      const model = ALLOWED_CHAT_MODELS.has(requestedModel)
        ? requestedModel
        : 'gemini-4-hydrogen';

      const systemInstruction = String(body.systemInstruction || '').trim().slice(0, 4000);
      const rawHistory = Array.isArray(body.history) ? body.history.slice(-24) : [];

      const contents: Array<{ role: 'user' | 'model'; parts: Array<{ text: string }> }> = [];
      for (const item of rawHistory) {
        const text = String(item?.text || '').trim();
        if (!text) continue;
        const role: 'user' | 'model' = item?.role === 'model' || item?.role === 'assistant' ? 'model' : 'user';
        contents.push({ role, parts: [{ text: text.slice(0, 12000) }] });
      }
      contents.push({ role: 'user', parts: [{ text: message.slice(0, 16000) }] });

      const config: Record<string, any> = {};
      if (systemInstruction) {
        config.systemInstruction = systemInstruction;
      }

      // Per Gemini 4 rules: never pass temperature/top_p/top_k or ThinkingLevel.MINIMAL to Gemini 4 models
      if (model === 'gemini-4-hydrogen') {
        config.thinkingConfig = { thinkingLevel: ThinkingLevel.LOW };
      } else if (model === 'gemini-4-neon') {
        config.thinkingConfig = { thinkingLevel: ThinkingLevel.MEDIUM };
      } else if (model === 'gemini-4-carbon') {
        config.thinkingConfig = { thinkingLevel: ThinkingLevel.HIGH };
      } else if (model === 'gemini-3.5-flash-lite') {
        config.thinkingConfig = { thinkingLevel: ThinkingLevel.MINIMAL };
      }

      const { response, modelUsed } = await generateWithResilience({
        model,
        contents,
        config,
        allowFallbackToLite: model === 'gemini-4-hydrogen',
      });

      const reply = (response.text || '').trim();
      if (!reply) {
        return res.status(502).json({ error: 'Gemini returned an empty response. Please try again.' });
      }

      return res.json({
        reply,
        modelUsed,
      });
    } catch (err: any) {
      const parsed = parseGeminiError(err);
      return res.status(parsed.status).json({
        error: parsed.message,
        needsPaidKey: parsed.needsPaidKey,
        suggestedModel: parsed.needsPaidKey ? 'gemini-4-hydrogen' : undefined,
      });
    }
  });

  // 2A. Deep Research Start (Interactions API: deep-research-preview-04-2026 requires v1beta)
  app.post('/api/ailab/research/start', async (req, res) => {
    try {
      const betaAi = requireLiveAi();
      const body = (req.body || {}) as {
        prompt?: string;
        formatStyle?: string;
      };

      const rawPrompt = String(body.prompt || '').trim();
      if (!rawPrompt) {
        return res.status(400).json({ error: 'Please enter a research topic or question.' });
      }

      const formatStyle = String(body.formatStyle || 'comprehensive').trim();
      const steeredPrompt =
        formatStyle === 'executive'
          ? `${rawPrompt}\n\nFormat the output as an executive brief with: 1) Executive Summary, 2) Key Findings with Citations, 3) Comparison Table, 4) Actionable Recommendations.`
          : formatStyle === 'qa_deep_dive'
          ? `${rawPrompt}\n\nFormat as a technical QA & engineering research report with: 1) Summary, 2) Technical Analysis & Root Causes, 3) Best Practices & Code/Workflow Recommendations, 4) Risks & Trade-offs, 5) Cited Sources.`
          : rawPrompt;

      const interaction = await (betaAi as any).interactions.create({
        input: steeredPrompt.slice(0, 8000),
        agent: 'deep-research-preview-04-2026',
        background: true,
        agent_config: {
          type: 'deep-research',
          thinking_summaries: 'auto',
        },
      });

      return res.json({
        interactionId: interaction.id,
        status: interaction.status || 'in_progress',
        agent: 'deep-research-preview-04-2026',
      });
    } catch (err: any) {
      const parsed = parseGeminiError(err);
      return res.status(parsed.status).json({
        error: parsed.message,
        needsPaidKey: parsed.needsPaidKey,
        canUseGroundedFallback: true,
      });
    }
  });

  // 2B. Deep Research Poll Status
  app.get('/api/ailab/research/:id', async (req, res) => {
    try {
      const betaAi = requireLiveAi();
      const id = String(req.params.id || '').trim();
      if (!id) {
        return res.status(400).json({ error: 'Missing research interaction ID.' });
      }

      const interaction = await (betaAi as any).interactions.get(id);
      const extracted = extractInteractionOutput(interaction);

      return res.json({
        interactionId: interaction.id || id,
        status: interaction.status || 'in_progress',
        error: interaction.error ? String(interaction.error) : null,
        thoughts: extracted.thoughts,
        reportText: extracted.reportText,
        sources: extracted.sources,
      });
    } catch (err: any) {
      const parsed = parseGeminiError(err);
      return res.status(parsed.status).json({ error: parsed.message });
    }
  });

  // 2C. Deep Research Follow-up Question
  app.post('/api/ailab/research/followup', async (req, res) => {
    try {
      const betaAi = requireLiveAi();
      const body = (req.body || {}) as {
        previousInteractionId?: string;
        question?: string;
        reportContext?: string;
      };

      const question = String(body.question || '').trim();
      if (!question) {
        return res.status(400).json({ error: 'Please enter a follow-up question.' });
      }

      const prevId = String(body.previousInteractionId || '').trim();
      if (prevId && !prevId.startsWith('grounded-')) {
        try {
          const interaction = await (betaAi as any).interactions.create({
            input: question.slice(0, 4000),
            model: 'gemini-4-hydrogen',
            previous_interaction_id: prevId,
          });
          const extracted = extractInteractionOutput(interaction);
          if (extracted.reportText) {
            return res.json({
              answer: extracted.reportText,
              interactionId: interaction.id,
              sources: extracted.sources,
            });
          }
        } catch {
          // Fall through to grounded context reply if previous interaction expired
        }
      }

      const reportContext = String(body.reportContext || '').slice(0, 40000);
      const { response } = await generateWithResilience({
        model: 'gemini-4-hydrogen',
        contents: `Based on this research report:\n\n${reportContext}\n\nAnswer the user's follow-up question clearly and concisely:\n${question}`,
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          tools: [{ googleSearch: {} }],
        },
      });

      return res.json({
        answer: (response.text || '').trim() || 'No answer returned.',
        interactionId: prevId || `grounded-${Date.now()}`,
        sources: [],
      });
    } catch (err: any) {
      const parsed = parseGeminiError(err);
      return res.status(parsed.status).json({ error: parsed.message });
    }
  });

  // 2D. Web-Grounded Instant Research (safe fallback when paid Deep Research key is unavailable)
  app.post('/api/ailab/research/grounded-fallback', async (req, res) => {
    try {
      const body = (req.body || {}) as { prompt?: string; formatStyle?: string };
      const rawPrompt = String(body.prompt || '').trim();
      if (!rawPrompt) {
        return res.status(400).json({ error: 'Please enter a research topic.' });
      }

      let response: any;
      let modelUsed = 'gemini-4-hydrogen';
      let usedWebGrounding = true;

      try {
        const resWithSearch = await generateWithResilience({
          model: 'gemini-4-hydrogen',
          contents: `Conduct a thorough, well-structured web-grounded research report on the following topic. Use clear Markdown headings, bullet points, comparison tables where helpful, and cite authoritative sources.\n\nTopic: ${rawPrompt}`,
          config: {
            thinkingConfig: { thinkingLevel: ThinkingLevel.MEDIUM },
            tools: [{ googleSearch: {} }],
          },
        });
        response = resWithSearch.response;
        modelUsed = resWithSearch.modelUsed;
      } catch {
        // If Google Search grounding tool hits free-tier quota or high demand, synthesize cleanly with gemini-3.5-flash-lite
        usedWebGrounding = false;
        const resNoSearch = await generateWithResilience({
          model: 'gemini-3.5-flash-lite',
          contents: `Write a comprehensive, structured technical research report on the following topic. Include Executive Summary, Key Concepts, Best Practices, Trade-offs, and Practical Recommendations.\n\nTopic: ${rawPrompt}`,
          config: {
            thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
          },
          allowFallbackToLite: false,
        });
        response = resNoSearch.response;
        modelUsed = resNoSearch.modelUsed;
      }

      const reportText = (response.text || '').trim();
      const sourceMap = new Map<string, { title: string; url: string }>();
      const chunks =
        (response as any)?.candidates?.[0]?.groundingMetadata?.groundingChunks || [];
      for (const ch of chunks) {
        const uri = ch?.web?.uri;
        if (typeof uri === 'string' && /^https?:\/\//i.test(uri)) {
          sourceMap.set(uri, {
            title: String(ch?.web?.title || uri).slice(0, 140),
            url: uri,
          });
        }
      }

      return res.json({
        interactionId: `grounded-${crypto.randomUUID()}`,
        status: 'completed',
        agent: usedWebGrounding
          ? `${modelUsed} (Google Search Grounded)`
          : `${modelUsed} (Knowledge Synthesis)`,
        thoughts: usedWebGrounding
          ? [
              'Searched live web sources via Google Search grounding.',
              'Synthesized findings and citations into a structured report.',
            ]
          : [
              'Live web search quota unavailable on current API tier; switched automatically to structured synthesis.',
              'Generated structured technical report.',
            ],
        reportText,
        sources: Array.from(sourceMap.values()).slice(0, 20),
      });
    } catch (err: any) {
      const parsed = parseGeminiError(err);
      return res.status(parsed.status).json({ error: parsed.message });
    }
  });

  // 3A. Analyze Document & Files (.pdf, .docx, .xlsx, .pptx, .csv, .txt)
  app.post('/api/ailab/docs/analyze', docUpload.single('file'), async (req, res) => {
    try {
      const ai = requireAi();
      const file = req.file;
      if (!file || !file.buffer || file.buffer.length === 0) {
        return res.status(400).json({ error: 'Please upload a PDF, DOCX, XLSX, PPTX, CSV, or TXT file.' });
      }

      const fileName = file.originalname || 'document';
      const mimeType = resolveDocumentMime(fileName, file.mimetype);
      if (!mimeType) {
        return res.status(400).json({
          error: 'Unsupported file type. Please upload .pdf, .docx, .xlsx, .pptx, .csv, or .txt.',
        });
      }

      const customPrompt = String(req.body?.instructions || '').trim().slice(0, 1500);

      const analysisSchema = {
        type: Type.OBJECT,
        properties: {
          title: { type: Type.STRING, description: 'Clear document title' },
          documentType: { type: Type.STRING, description: 'Short label like PDF Report, Excel Workbook, Word Spec, Slide Deck' },
          executiveSummary: { type: Type.STRING, description: 'Clear multi-sentence summary of the document' },
          keyPoints: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
            description: '5 to 10 concrete key takeaways grounded strictly in the document',
          },
          extractedFields: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                label: { type: Type.STRING },
                value: { type: Type.STRING },
              },
              required: ['label', 'value'],
            },
            description: 'Important structured facts, metrics, dates, totals, or metadata extracted from the document',
          },
          tables: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                title: { type: Type.STRING },
                headers: { type: Type.ARRAY, items: { type: Type.STRING } },
                rows: {
                  type: Type.ARRAY,
                  items: { type: Type.ARRAY, items: { type: Type.STRING } },
                },
              },
              required: ['title', 'headers', 'rows'],
            },
            description: 'Up to 3 compact extracted data tables if present in the document (empty array if none)',
          },
          suggestedQuestions: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
            description: '4 useful follow-up Q&A questions the user can ask about this document',
          },
        },
        required: [
          'title',
          'documentType',
          'executiveSummary',
          'keyPoints',
          'extractedFields',
          'tables',
          'suggestedQuestions',
        ],
      };

      const analysisInstruction = `Analyze the attached file "${fileName}" thoroughly and return accurate JSON grounded ONLY in the file content. Do not invent facts.${
        customPrompt ? `\n\nUser focus instructions: ${customPrompt}` : ''
      }`;

      const base64Data = file.buffer.toString('base64');
      let extractedText = '';
      let response: any;

      try {
        // Primary path: standard MIME inlineData directly to gemini-4-hydrogen (with 503 resilience)
        const result = await generateWithResilience({
          model: 'gemini-4-hydrogen',
          contents: [
            {
              role: 'user',
              parts: [
                { inlineData: { data: base64Data, mimeType } },
                { text: analysisInstruction },
              ],
            },
          ],
          config: {
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            responseMimeType: 'application/json',
            responseSchema: analysisSchema,
          },
        });
        response = result.response;
      } catch (inlineErr: any) {
        // Safe fallback for Office XML or plain text files if inline MIME is rejected
        extractedText = await extractTextFallbackFromOfficeOrText(file.buffer, fileName, mimeType);
        if (!extractedText) {
          throw inlineErr;
        }
        const fallbackResult = await generateWithResilience({
          model: 'gemini-4-hydrogen',
          contents: `${analysisInstruction}\n\n--- EXTRACTED DOCUMENT CONTENT (${fileName}) ---\n${extractedText}`,
          config: {
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            responseMimeType: 'application/json',
            responseSchema: analysisSchema,
          },
        });
        response = fallbackResult.response;
      }

      let parsed: any = null;
      try {
        parsed = JSON.parse((response.text || '').trim());
      } catch {
        parsed = {
          title: fileName,
          documentType: mimeType,
          executiveSummary: (response.text || '').trim().slice(0, 4000),
          keyPoints: [],
          extractedFields: [],
          tables: [],
          suggestedQuestions: ['Summarize the main points', 'What are the key risks or action items?'],
        };
      }

      const docSessionId = `doc-${crypto.randomUUID()}`;
      if (!extractedText && mimeType !== 'application/pdf') {
        try {
          extractedText = await extractTextFallbackFromOfficeOrText(file.buffer, fileName, mimeType);
        } catch {
          // optional
        }
      }

      saveDocSession({
        id: docSessionId,
        fileName,
        mimeType,
        base64Data: file.buffer.length <= 16 * 1024 * 1024 ? base64Data : undefined,
        extractedText: extractedText || undefined,
        summary: String(parsed?.executiveSummary || '').slice(0, 4000),
        createdAt: Date.now(),
      });

      return res.json({
        docSessionId,
        fileName,
        fileSize: file.size,
        mimeType,
        analysis: {
          title: String(parsed?.title || fileName),
          documentType: String(parsed?.documentType || 'Document'),
          executiveSummary: String(parsed?.executiveSummary || ''),
          keyPoints: Array.isArray(parsed?.keyPoints) ? parsed.keyPoints.slice(0, 12).map(String) : [],
          extractedFields: Array.isArray(parsed?.extractedFields)
            ? parsed.extractedFields.slice(0, 25).map((f: any) => ({
                label: String(f?.label || ''),
                value: String(f?.value || ''),
              }))
            : [],
          tables: Array.isArray(parsed?.tables) ? parsed.tables.slice(0, 3) : [],
          suggestedQuestions: Array.isArray(parsed?.suggestedQuestions)
            ? parsed.suggestedQuestions.slice(0, 5).map(String)
            : [],
        },
      });
    } catch (err: any) {
      const parsed = parseGeminiError(err);
      return res.status(parsed.status).json({ error: parsed.message });
    }
  });

  // 3B. Document Grounded Q&A
  app.post('/api/ailab/docs/ask', async (req, res) => {
    try {
      const body = (req.body || {}) as {
        docSessionId?: string;
        question?: string;
        fallbackSummary?: string;
        history?: Array<{ role?: string; text?: string }>;
      };

      const question = String(body.question || '').trim();
      if (!question) {
        return res.status(400).json({ error: 'Please enter a question about the document.' });
      }

      const session = body.docSessionId ? docSessionCache.get(body.docSessionId) : undefined;
      const historyText = Array.isArray(body.history)
        ? body.history
            .slice(-8)
            .map((h) => `${h.role === 'model' ? 'Assistant' : 'User'}: ${String(h.text || '').slice(0, 1200)}`)
            .join('\n')
        : '';

      const promptText = `Answer the user's question strictly grounded in the uploaded document. If a detail is not in the document, say so clearly.\n${
        historyText ? `\nRecent Q&A:\n${historyText}\n` : ''
      }\nUser Question: ${question}`;

      let response: any;
      if (session?.base64Data) {
        try {
          const result = await generateWithResilience({
            model: 'gemini-4-hydrogen',
            contents: [
              {
                role: 'user',
                parts: [
                  { inlineData: { data: session.base64Data, mimeType: session.mimeType } },
                  { text: promptText },
                ],
              },
            ],
            config: {
              thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            },
          });
          response = result.response;
        } catch {
          // Fallback to extracted text if inline MIME fails
          const fallbackCtx = session.extractedText || session.summary || String(body.fallbackSummary || '');
          const result = await generateWithResilience({
            model: 'gemini-4-hydrogen',
            contents: `Document (${session.fileName}):\n${fallbackCtx}\n\n${promptText}`,
            config: { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } },
          });
          response = result.response;
        }
      } else {
        const ctx = session?.extractedText || session?.summary || String(body.fallbackSummary || '').slice(0, 20000);
        if (!ctx) {
          return res.status(404).json({
            error: 'Document session expired. Please re-upload the document to ask new questions.',
          });
        }
        const result = await generateWithResilience({
          model: 'gemini-4-hydrogen',
          contents: `Document Context:\n${ctx}\n\n${promptText}`,
          config: { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } },
        });
        response = result.response;
      }

      return res.json({
        answer: (response.text || '').trim() || 'Could not answer from the document.',
      });
    } catch (err: any) {
      const parsed = parseGeminiError(err);
      return res.status(parsed.status).json({ error: parsed.message });
    }
  });

  // 4. Pre-recorded Audio File Transcription (gemini-3.5-transcribe on v1beta)
  app.post('/api/ailab/audio/transcribe-file', audioFileUpload.single('audio'), async (req, res) => {
    try {
      const liveAi = requireLiveAi();
      const ai = requireAi();
      const file = req.file;
      if (!file || !file.buffer || file.buffer.length === 0) {
        return res.status(400).json({ error: 'Please upload an audio file (.mp3, .wav, .webm, .m4a, .ogg, .flac).' });
      }

      const fileName = file.originalname || 'recording.webm';
      const mimeType = resolveAudioMime(fileName, file.mimetype);
      const languageHint = String(req.body?.language || '').trim();
      const includeSummary = req.body?.includeSummary === 'true' || req.body?.includeSummary === true;
      const base64Audio = file.buffer.toString('base64');

      const prompt = languageHint
        ? `Transcribe this audio verbatim with accurate punctuation. Spoken language hint: ${languageHint}. Return only the clean transcript text.`
        : 'Transcribe this audio verbatim with accurate punctuation and natural paragraph breaks. Return only the clean transcript text.';

      let transcript = '';
      let modelUsed = 'gemini-3.5-transcribe';

      try {
        const response = await liveAi.models.generateContent({
          model: 'gemini-3.5-transcribe',
          contents: [
            {
              role: 'user',
              parts: [
                { inlineData: { data: base64Audio, mimeType } },
                { text: prompt },
              ],
            },
          ],
        });
        transcript = (response.text || '').trim();
      } catch (primaryErr: any) {
        console.warn('[AI Lab] gemini-3.5-transcribe fallback to gemini-4-hydrogen:', primaryErr?.message);
        modelUsed = 'gemini-4-hydrogen';
        const fallbackResp = await ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: [
            {
              role: 'user',
              parts: [
                { inlineData: { data: base64Audio, mimeType } },
                { text: prompt },
              ],
            },
          ],
          config: { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } },
        });
        transcript = (fallbackResp.text || '').trim();
      }

      let summary = '';
      if (includeSummary && transcript.length > 40) {
        try {
          const sumResp = await ai.models.generateContent({
            model: 'gemini-4-hydrogen',
            contents: `Provide a concise 3-bullet summary and any action items from this transcript:\n\n${transcript.slice(0, 30000)}`,
            config: { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } },
          });
          summary = (sumResp.text || '').trim();
        } catch {
          // Summary is optional
        }
      }

      return res.json({
        transcript,
        summary,
        fileName,
        mimeType,
        modelUsed,
      });
    } catch (err: any) {
      const parsed = parseGeminiError(err);
      return res.status(parsed.status).json({ error: parsed.message });
    }
  });
}

// ---------- Live API WebSocket Handlers (/ws/live-voice & /ws/live-transcribe) ----------

function safeWsSend(ws: WebSocket, payload: Record<string, unknown>) {
  if (ws.readyState === ws.OPEN) {
    try {
      ws.send(JSON.stringify(payload));
    } catch {
      // ignore closed socket race
    }
  }
}

export function attachLiveWebSockets(httpServer: http.Server) {
  const voiceWss = new WebSocketServer({ noServer: true });
  const transcribeWss = new WebSocketServer({ noServer: true });

  httpServer.on('upgrade', (request, socket, head) => {
    try {
      const urlObj = new URL(request.url || '/', 'http://localhost');
      if (urlObj.pathname === '/ws/live-voice') {
        voiceWss.handleUpgrade(request, socket, head, (ws) => {
          voiceWss.emit('connection', ws, request);
        });
        return;
      }
      if (urlObj.pathname === '/ws/live-transcribe') {
        transcribeWss.handleUpgrade(request, socket, head, (ws) => {
          transcribeWss.emit('connection', ws, request);
        });
        return;
      }
      const wsProtocol = request.headers['sec-websocket-protocol'];
      if (wsProtocol === 'vite-hmr' || wsProtocol === 'vite-ping') {
        return;
      }
      socket.destroy();
    } catch {
      socket.destroy();
    }
  });

  // 1. Live Voice Conversation (gemini-4-live)
  voiceWss.on('connection', async (clientWs, request) => {
    let liveSession: any = null;
    let isClosed = false;

    const cleanup = () => {
      if (isClosed) return;
      isClosed = true;
      if (liveSession) {
        try {
          liveSession.close();
        } catch {
          // ignore
        }
        liveSession = null;
      }
    };

    clientWs.on('close', cleanup);
    clientWs.on('error', cleanup);

    try {
      const liveAi = requireLiveAi();
      const urlObj = new URL(request.url || '/ws/live-voice', 'http://localhost');
      const requestedVoice = urlObj.searchParams.get('voice') || 'Zephyr';
      const voiceName = ALLOWED_LIVE_VOICES.has(requestedVoice) ? requestedVoice : 'Zephyr';
      const customSystem = (urlObj.searchParams.get('system') || '').trim().slice(0, 1200);
      const systemInstruction =
        customSystem ||
        'You are a friendly, expert QA Engineering & Playwright AI voice mentor. Keep spoken answers clear, natural, and concise unless asked to go deeper.';

      const sessionPromise = liveAi.live.connect({
        model: 'gemini-4-live',
        config: {
          responseModalities: [Modality.AUDIO],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName },
            },
          },
          inputAudioTranscription: {},
          outputAudioTranscription: {},
          systemInstruction,
        },
        callbacks: {
          onopen: () => {
            safeWsSend(clientWs, { type: 'ready', model: 'gemini-4-live', voice: voiceName });
          },
          onmessage: (message: LiveServerMessage) => {
            const content = message.serverContent;
            if (!content) return;

            if (content.inputTranscription?.text) {
              safeWsSend(clientWs, {
                type: 'inputTranscript',
                text: content.inputTranscription.text,
              });
            }
            if (content.outputTranscription?.text) {
              safeWsSend(clientWs, {
                type: 'outputTranscript',
                text: content.outputTranscription.text,
              });
            }
            for (const part of content.modelTurn?.parts ?? []) {
              if (part.inlineData?.data) {
                safeWsSend(clientWs, {
                  type: 'audio',
                  audio: part.inlineData.data,
                });
              }
            }
            if (content.interrupted) {
              safeWsSend(clientWs, { type: 'interrupted' });
            }
            if (content.turnComplete) {
              safeWsSend(clientWs, { type: 'turnComplete' });
            }
          },
          onerror: (err: any) => {
            safeWsSend(clientWs, {
              type: 'error',
              message: err?.message || 'Live voice session error.',
            });
          },
          onclose: () => {
            safeWsSend(clientWs, { type: 'closed' });
            if (clientWs.readyState === clientWs.OPEN) {
              clientWs.close();
            }
          },
        },
      });

      liveSession = await sessionPromise;
      if (isClosed) {
        try {
          liveSession.close();
        } catch {
          // ignore
        }
        return;
      }

      clientWs.on('message', (raw) => {
        if (isClosed || !liveSession) return;
        try {
          const msg = JSON.parse(raw.toString());
          if (typeof msg.audio === 'string' && msg.audio.length > 0) {
            liveSession.sendRealtimeInput({
              audio: { data: msg.audio, mimeType: 'audio/pcm;rate=16000' },
            });
          } else if (typeof msg.text === 'string' && msg.text.trim()) {
            liveSession.sendRealtimeInput({ text: msg.text.trim() });
          } else if (msg.audioStreamEnd) {
            liveSession.sendRealtimeInput({ audioStreamEnd: true });
          }
        } catch {
          // ignore malformed client frame
        }
      });
    } catch (err: any) {
      const parsed = parseGeminiError(err);
      safeWsSend(clientWs, { type: 'error', message: parsed.message });
      cleanup();
      if (clientWs.readyState === clientWs.OPEN) {
        clientWs.close();
      }
    }
  });

  // 2. Live Audio Transcription (gemini-3.5-transcribe-live)
  transcribeWss.on('connection', async (clientWs, request) => {
    let liveSession: any = null;
    let isClosed = false;

    const cleanup = () => {
      if (isClosed) return;
      isClosed = true;
      if (liveSession) {
        try {
          liveSession.close();
        } catch {
          // ignore
        }
        liveSession = null;
      }
    };

    clientWs.on('close', cleanup);
    clientWs.on('error', cleanup);

    try {
      const liveAi = requireLiveAi();
      const urlObj = new URL(request.url || '/ws/live-transcribe', 'http://localhost');
      const langParam = (urlObj.searchParams.get('lang') || '').trim();
      const languageCodes =
        langParam && langParam !== 'auto' && /^[a-zA-Z-]{2,12}$/.test(langParam)
          ? [langParam]
          : [];

      const sessionPromise = liveAi.live.connect({
        model: 'gemini-3.5-transcribe-live',
        config: {
          responseModalities: [Modality.TEXT],
          inputAudioTranscription: {
            languageCodes,
          },
        },
        callbacks: {
          onopen: () => {
            safeWsSend(clientWs, {
              type: 'ready',
              model: 'gemini-3.5-transcribe-live',
            });
          },
          onmessage: (message: LiveServerMessage) => {
            const content = message.serverContent as any;
            if (!content) return;
            if (content.interimInputTranscription?.text) {
              safeWsSend(clientWs, {
                type: 'interimTranscript',
                text: content.interimInputTranscription.text,
              });
            }
            if (content.inputTranscription?.text) {
              safeWsSend(clientWs, {
                type: 'transcript',
                text: content.inputTranscription.text,
              });
            }
          },
          onerror: (err: any) => {
            safeWsSend(clientWs, {
              type: 'error',
              message: err?.message || 'Live transcription session error.',
            });
          },
          onclose: () => {
            safeWsSend(clientWs, { type: 'closed' });
            if (clientWs.readyState === clientWs.OPEN) {
              clientWs.close();
            }
          },
        },
      });

      liveSession = await sessionPromise;
      if (isClosed) {
        try {
          liveSession.close();
        } catch {
          // ignore
        }
        return;
      }

      clientWs.on('message', (raw) => {
        if (isClosed || !liveSession) return;
        try {
          const msg = JSON.parse(raw.toString());
          if (typeof msg.audio === 'string' && msg.audio.length > 0) {
            liveSession.sendRealtimeInput({
              audio: { data: msg.audio, mimeType: 'audio/pcm;rate=16000' },
            });
          } else if (msg.audioStreamEnd) {
            liveSession.sendRealtimeInput({ audioStreamEnd: true });
          }
        } catch {
          // ignore malformed client frame
        }
      });
    } catch (err: any) {
      const parsed = parseGeminiError(err);
      safeWsSend(clientWs, { type: 'error', message: parsed.message });
      cleanup();
      if (clientWs.readyState === clientWs.OPEN) {
        clientWs.close();
      }
    }
  });
}
