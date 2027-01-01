import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  Copy,
  ExternalLink,
  Globe,
  Loader2,
  Save,
  Search,
  Send,
  Sparkles,
  StopCircle,
} from 'lucide-react';
import type { AiLabRecord } from '../../types/qa';

interface ResearchSource {
  title: string;
  url: string;
}

interface FollowUpItem {
  id: string;
  question: string;
  answer: string;
}

interface DeepResearchPanelProps {
  onSaveRecord: (record: {
    id: string;
    kind: 'research';
    title: string;
    model: string;
    summary: string;
    payloadJson: string;
  }) => Promise<void>;
  loadedRecord?: AiLabRecord | null;
}

export function DeepResearchPanel({
  onSaveRecord,
  loadedRecord,
}: DeepResearchPanelProps) {
  const [prompt, setPrompt] = useState('');
  const [formatStyle, setFormatStyle] = useState<'comprehensive' | 'executive' | 'qa_deep_dive'>(
    'qa_deep_dive'
  );
  const [status, setStatus] = useState<'idle' | 'running' | 'completed' | 'failed'>('idle');
  const [interactionId, setInteractionId] = useState<string | null>(null);
  const [agentLabel, setAgentLabel] = useState<string>('deep-research-preview-04-2026');
  const [thoughts, setThoughts] = useState<string[]>([]);
  const [reportText, setReportText] = useState('');
  const [sources, setSources] = useState<ResearchSource[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [canUseFallback, setCanUseFallback] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);

  const [followUpInput, setFollowUpInput] = useState('');
  const [followUps, setFollowUps] = useState<FollowUpItem[]>([]);
  const [isFollowUpLoading, setIsFollowUpLoading] = useState(false);

  const [copied, setCopied] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);

  const pollTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const elapsedTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const stopPolling = () => {
    if (pollTimerRef.current) {
      clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
    if (elapsedTimerRef.current) {
      clearInterval(elapsedTimerRef.current);
      elapsedTimerRef.current = null;
    }
  };

  useEffect(() => {
    return () => stopPolling();
  }, []);

  useEffect(() => {
    if (!loadedRecord || loadedRecord.kind !== 'research') return;
    stopPolling();
    try {
      const parsed = JSON.parse(loadedRecord.payloadJson);
      setPrompt(parsed.prompt || loadedRecord.title);
      setReportText(parsed.reportText || '');
      setThoughts(Array.isArray(parsed.thoughts) ? parsed.thoughts : []);
      setSources(Array.isArray(parsed.sources) ? parsed.sources : []);
      setFollowUps(Array.isArray(parsed.followUps) ? parsed.followUps : []);
      setInteractionId(parsed.interactionId || null);
      setAgentLabel(loadedRecord.model || 'deep-research-preview-04-2026');
      setStatus('completed');
      setError(null);
      setCanUseFallback(false);
    } catch {
      // ignore malformed payload
    }
  }, [loadedRecord]);

  const startPolling = (id: string) => {
    stopPolling();
    setElapsedSec(0);
    elapsedTimerRef.current = setInterval(() => {
      setElapsedSec((prev) => prev + 1);
    }, 1000);

    const pollOnce = async () => {
      try {
        const res = await fetch(`/api/ailab/research/${encodeURIComponent(id)}`);
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(data?.error || 'Failed to poll research status.');
        }

        if (Array.isArray(data.thoughts) && data.thoughts.length > 0) {
          setThoughts(data.thoughts);
        }
        if (typeof data.reportText === 'string' && data.reportText) {
          setReportText(data.reportText);
        }
        if (Array.isArray(data.sources) && data.sources.length > 0) {
          setSources(data.sources);
        }

        if (data.status === 'completed') {
          setStatus('completed');
          stopPolling();
        } else if (data.status === 'failed' || data.error) {
          setStatus('failed');
          setError(data.error || 'Research run failed.');
          stopPolling();
        }
      } catch (err: any) {
        setStatus('failed');
        setError(err?.message || 'Lost connection while polling research.');
        stopPolling();
      }
    };

    void pollOnce();
    pollTimerRef.current = setInterval(() => {
      void pollOnce();
    }, 5000);
  };

  const handleStartResearch = async (overridePrompt?: string) => {
    const queryText = (overridePrompt ?? prompt).trim();
    if (!queryText || status === 'running') return;
    if (overridePrompt) setPrompt(overridePrompt);

    stopPolling();
    setStatus('running');
    setError(null);
    setCanUseFallback(false);
    setThoughts(['Starting autonomous Deep Research agent...']);
    setReportText('');
    setSources([]);
    setFollowUps([]);
    setSavedNotice(false);

    try {
      const res = await fetch('/api/ailab/research/start', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt: queryText, formatStyle }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setCanUseFallback(Boolean(data?.canUseGroundedFallback));
        throw new Error(data?.error || 'Could not start Deep Research.');
      }

      setInteractionId(data.interactionId);
      setAgentLabel(data.agent || 'deep-research-preview-04-2026');
      startPolling(data.interactionId);
    } catch (err: any) {
      setStatus('failed');
      setError(err?.message || 'Failed to start Deep Research.');
    }
  };

  const handleRunGroundedResearch = async () => {
    const queryText = prompt.trim();
    if (!queryText || status === 'running') return;

    stopPolling();
    setStatus('running');
    setError(null);
    setCanUseFallback(false);
    setThoughts(['Searching live web sources with Google Search grounding...']);
    setReportText('');
    setSources([]);
    setFollowUps([]);
    setElapsedSec(0);
    elapsedTimerRef.current = setInterval(() => setElapsedSec((p) => p + 1), 1000);

    try {
      const res = await fetch('/api/ailab/research/grounded-fallback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt: queryText, formatStyle }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data?.error || 'Grounded web research failed.');
      }
      setInteractionId(data.interactionId);
      setAgentLabel(data.agent || 'gemini-4-hydrogen (Web Grounded)');
      setThoughts(Array.isArray(data.thoughts) ? data.thoughts : []);
      setReportText(data.reportText || '');
      setSources(Array.isArray(data.sources) ? data.sources : []);
      setStatus('completed');
    } catch (err: any) {
      setStatus('failed');
      setError(err?.message || 'Grounded web research failed.');
    } finally {
      stopPolling();
    }
  };

  const handleAskFollowUp = async () => {
    const q = followUpInput.trim();
    if (!q || isFollowUpLoading) return;
    setIsFollowUpLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/ailab/research/followup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          previousInteractionId: interactionId,
          question: q,
          reportContext: reportText,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || 'Follow-up failed.');
      if (data.interactionId) setInteractionId(data.interactionId);
      setFollowUps((prev) => [
        ...prev,
        { id: `fu-${Date.now()}`, question: q, answer: data.answer || '' },
      ]);
      setFollowUpInput('');
    } catch (err: any) {
      setError(err?.message || 'Could not answer follow-up question.');
    } finally {
      setIsFollowUpLoading(false);
    }
  };

  const handleSaveReport = async () => {
    if (!reportText || isSaving) return;
    setIsSaving(true);
    try {
      await onSaveRecord({
        id: `res-${Date.now()}`,
        kind: 'research',
        title: prompt.slice(0, 140) || 'Deep Research Report',
        model: agentLabel,
        summary: reportText.slice(0, 400),
        payloadJson: JSON.stringify({
          prompt,
          interactionId,
          thoughts,
          reportText: reportText.slice(0, 90000),
          sources,
          followUps,
        }),
      });
      setSavedNotice(true);
      setTimeout(() => setSavedNotice(false), 2500);
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="flex flex-col h-full bg-white rounded-xl border border-stone-200 overflow-hidden">
      {/* Header */}
      <div className="px-4 py-3 border-b border-stone-200 bg-[#FAFAF9] flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-[#3730A3] text-white flex items-center justify-center shrink-0">
            <Globe className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-sm font-semibold text-zinc-900">Deep Research Agent</h2>
            <p className="text-[11px] text-zinc-500">
              Autonomous multi-step web research with live reasoning trace and cited sources
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <select
            aria-label="Report format"
            value={formatStyle}
            onChange={(e) => setFormatStyle(e.target.value as any)}
            className="text-xs font-medium bg-white border border-stone-200 rounded-md px-2.5 py-1.5 text-zinc-800 focus:outline-none focus:border-[#3730A3]"
          >
            <option value="qa_deep_dive">QA & Engineering Deep Dive</option>
            <option value="executive">Executive Brief + Table</option>
            <option value="comprehensive">Comprehensive Open Report</option>
          </select>

          {reportText && (
            <>
              <button
                type="button"
                onClick={() => {
                  void navigator.clipboard.writeText(reportText);
                  setCopied(true);
                  setTimeout(() => setCopied(false), 1800);
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md bg-white border border-stone-200 text-zinc-700 hover:bg-stone-50 cursor-pointer"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                {copied ? 'Copied' : 'Copy'}
              </button>
              <button
                type="button"
                onClick={handleSaveReport}
                disabled={isSaving}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md bg-white border border-stone-200 text-zinc-700 hover:bg-stone-50 cursor-pointer"
              >
                {isSaving ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : savedNotice ? (
                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                ) : (
                  <Save className="w-3.5 h-3.5" />
                )}
                {savedNotice ? 'Saved' : 'Save'}
              </button>
            </>
          )}
        </div>
      </div>

      {/* Research Input Bar */}
      <div className="p-4 border-b border-stone-200 bg-white space-y-2.5">
        <div className="flex flex-col sm:flex-row gap-2">
          <input
            type="text"
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void handleStartResearch();
            }}
            placeholder="e.g. Compare Playwright vs Cypress vs WebdriverIO performance, sharding, and CI costs in 2026"
            className="flex-1 text-sm bg-[#FAFAF9] border border-stone-200 rounded-lg px-3.5 py-2 text-zinc-900 focus:outline-none focus:border-[#3730A3] focus:bg-white"
          />
          {status === 'running' ? (
            <button
              type="button"
              onClick={() => {
                stopPolling();
                setStatus('idle');
              }}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-red-600 text-white text-xs font-semibold hover:bg-red-700 cursor-pointer"
            >
              <StopCircle className="w-4 h-4" />
              Stop ({elapsedSec}s)
            </button>
          ) : (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void handleStartResearch()}
                disabled={!prompt.trim()}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-[#3730A3] text-white text-xs font-semibold hover:bg-indigo-800 disabled:opacity-40 cursor-pointer whitespace-nowrap"
              >
                <Sparkles className="w-3.5 h-3.5" />
                Run Deep Research
              </button>
              <button
                type="button"
                onClick={() => void handleRunGroundedResearch()}
                disabled={!prompt.trim()}
                title="Fast Google Search grounded research using Gemini 4 Hydrogen"
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-white border border-stone-200 text-zinc-700 text-xs font-medium hover:bg-stone-50 disabled:opacity-40 cursor-pointer whitespace-nowrap"
              >
                <Search className="w-3.5 h-3.5" />
                Quick Web Report
              </button>
            </div>
          )}
        </div>

        {/* Starter Prompts */}
        {status === 'idle' && !reportText && (
          <div className="flex flex-wrap gap-1.5">
            {[
              'Playwright CI sharding, trace viewer, and flake reduction best practices',
              'OWASP API Security Top 10 automated QA test checklist',
              'WCAG 2.2 accessibility testing automation strategies with axe-core & Playwright',
            ].map((sample) => (
              <button
                key={sample}
                type="button"
                onClick={() => setPrompt(sample)}
                className="text-[11px] px-2.5 py-1 rounded-md bg-[#FAFAF9] border border-stone-200 text-zinc-600 hover:border-indigo-300 hover:text-[#3730A3] cursor-pointer"
              >
                {sample}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Main Output Area */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {error && (
          <div className="rounded-lg bg-amber-50 border border-amber-200 px-3.5 py-3 text-xs text-amber-900 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" />
              <span>{error}</span>
            </div>
            {canUseFallback && (
              <button
                type="button"
                onClick={() => void handleRunGroundedResearch()}
                className="px-3 py-1.5 rounded-md bg-[#3730A3] text-white font-medium hover:bg-indigo-800 cursor-pointer"
              >
                Run Instant Web-Grounded Report Instead
              </button>
            )}
          </div>
        )}

        {/* Live Progress Timeline */}
        {(status === 'running' || thoughts.length > 0) && (
          <div className="rounded-lg border border-stone-200 bg-[#FAFAF9] p-3.5 space-y-2">
            <div className="flex items-center justify-between text-xs font-semibold text-zinc-700">
              <span className="inline-flex items-center gap-2">
                {status === 'running' ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-[#3730A3]" />
                ) : (
                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                )}
                Research Progress ({thoughts.length} step{thoughts.length === 1 ? '' : 's'})
              </span>
              {status === 'running' && (
                <span className="text-[11px] font-mono text-zinc-500">{elapsedSec}s elapsed</span>
              )}
            </div>
            <ul className="space-y-1.5 text-xs text-zinc-600 max-h-40 overflow-y-auto">
              {thoughts.map((t, idx) => (
                <li key={idx} className="flex items-start gap-2">
                  <span className="text-[10px] font-mono text-zinc-400 mt-0.5">
                    {String(idx + 1).padStart(2, '0')}
                  </span>
                  <span>{t}</span>
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* Synthesized Report */}
        {reportText && (
          <div className="rounded-xl border border-stone-200 bg-white p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-stone-100 pb-2.5">
              <h3 className="text-sm font-semibold text-zinc-900">Research Findings</h3>
              <span className="text-[11px] text-zinc-400">{agentLabel}</span>
            </div>
            <div className="text-sm text-zinc-800 leading-relaxed whitespace-pre-wrap break-words">
              {reportText}
            </div>
          </div>
        )}

        {/* Cited Sources */}
        {sources.length > 0 && (
          <div className="rounded-xl border border-stone-200 bg-[#FAFAF9] p-4 space-y-2.5">
            <h4 className="text-xs font-semibold uppercase tracking-wide text-zinc-600">
              Cited Sources ({sources.length})
            </h4>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
              {sources.map((src) => (
                <a
                  key={src.url}
                  href={src.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-white border border-stone-200 hover:border-indigo-300 text-xs text-zinc-700 hover:text-[#3730A3] transition-colors"
                >
                  <span className="truncate">{src.title}</span>
                  <ExternalLink className="w-3.5 h-3.5 shrink-0 text-zinc-400" />
                </a>
              ))}
            </div>
          </div>
        )}

        {/* Follow-Up Q&A */}
        {status === 'completed' && reportText && (
          <div className="rounded-xl border border-stone-200 bg-white p-4 space-y-3">
            <h4 className="text-xs font-semibold uppercase tracking-wide text-zinc-600">
              Follow-Up Questions
            </h4>
            {followUps.map((fu) => (
              <div key={fu.id} className="space-y-1.5 border-b border-stone-100 pb-3">
                <p className="text-xs font-semibold text-[#3730A3]">Q: {fu.question}</p>
                <p className="text-xs text-zinc-700 whitespace-pre-wrap leading-relaxed">
                  {fu.answer}
                </p>
              </div>
            ))}
            <div className="flex gap-2">
              <input
                type="text"
                value={followUpInput}
                onChange={(e) => setFollowUpInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') void handleAskFollowUp();
                }}
                placeholder="Ask a follow-up question about this research..."
                className="flex-1 text-xs bg-[#FAFAF9] border border-stone-200 rounded-lg px-3 py-2 text-zinc-800 focus:outline-none focus:border-[#3730A3]"
              />
              <button
                type="button"
                onClick={() => void handleAskFollowUp()}
                disabled={isFollowUpLoading || !followUpInput.trim()}
                className="inline-flex items-center gap-1 px-3 py-2 rounded-lg bg-[#3730A3] text-white text-xs font-semibold hover:bg-indigo-800 disabled:opacity-40 cursor-pointer"
              >
                {isFollowUpLoading ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Send className="w-3.5 h-3.5" />
                )}
                Ask
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
