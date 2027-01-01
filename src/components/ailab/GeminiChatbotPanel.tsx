import { useEffect, useRef, useState } from 'react';
import {
  Bot,
  Check,
  Copy,
  Loader2,
  Plus,
  Save,
  Send,
  Settings2,
  Sparkles,
  Trash2,
  User,
  AlertCircle,
} from 'lucide-react';
import type { AiLabRecord } from '../../types/qa';

export interface ChatTurn {
  id: string;
  role: 'user' | 'model';
  text: string;
  model?: string;
  timestamp: string;
}

interface GeminiChatbotPanelProps {
  onSaveRecord: (record: {
    id: string;
    kind: 'chat';
    title: string;
    model: string;
    summary: string;
    payloadJson: string;
  }) => Promise<void>;
  loadedRecord?: AiLabRecord | null;
}

const MODEL_OPTIONS = [
  {
    id: 'gemini-4-hydrogen',
    label: 'Gemini 4 Hydrogen',
    tag: 'General',
    hint: 'Balanced everyday reasoning & writing',
  },
  {
    id: 'gemini-3.5-flash-lite',
    label: 'Gemini 3.5 Flash Lite',
    tag: 'Fast',
    hint: 'Ultra-low latency quick answers',
  },
  {
    id: 'gemini-4-neon',
    label: 'Gemini 4 Neon',
    tag: 'Complex (Paid)',
    hint: 'Advanced coding, debugging & STEM',
  },
  {
    id: 'gemini-4-carbon',
    label: 'Gemini 4 Carbon',
    tag: 'Deep Reasoning (Paid)',
    hint: 'Maximum depth for root-cause analysis & architecture',
  },
] as const;

const ROLE_PRESETS = [
  {
    id: 'qa_mentor',
    label: 'Senior QA & Playwright Mentor',
    prompt:
      'You are a Principal QA Automation Engineer and Playwright mentor. Give crisp, practical answers with verified best practices, clear steps, and clean code examples.',
  },
  {
    id: 'general',
    label: 'General Assistant',
    prompt:
      'You are a helpful, clear, and accurate AI assistant. Format responses with clean structure and concise explanations.',
  },
  {
    id: 'code_reviewer',
    label: 'Code & Bug Debugger',
    prompt:
      'You are a senior software debugger. Identify root causes step-by-step, explain why bugs happen, and provide safe, minimal fixes.',
  },
  {
    id: 'test_strategist',
    label: 'Test Strategy Architect',
    prompt:
      'You are a QA Lead designing release test plans, risk matrices, edge-case coverage, and API/UI test strategies.',
  },
] as const;

export function GeminiChatbotPanel({
  onSaveRecord,
  loadedRecord,
}: GeminiChatbotPanelProps) {
  const [sessionId, setSessionId] = useState<string>(() => `chat-${Date.now()}`);
  const [model, setModel] = useState<string>('gemini-4-hydrogen');
  const [rolePresetId, setRolePresetId] = useState<string>('qa_mentor');
  const [systemInstruction, setSystemInstruction] = useState<string>(ROLE_PRESETS[0].prompt);
  const [showSettings, setShowSettings] = useState(false);
  const [messages, setMessages] = useState<ChatTurn[]>([]);
  const [input, setInput] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [needsPaidKey, setNeedsPaidKey] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);

  const threadEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!loadedRecord || loadedRecord.kind !== 'chat') return;
    try {
      const parsed = JSON.parse(loadedRecord.payloadJson);
      setSessionId(loadedRecord.id);
      if (typeof parsed.model === 'string') setModel(parsed.model);
      if (typeof parsed.systemInstruction === 'string') {
        setSystemInstruction(parsed.systemInstruction);
      }
      if (Array.isArray(parsed.messages)) {
        setMessages(parsed.messages);
      }
      setError(null);
      setNeedsPaidKey(false);
    } catch {
      // ignore malformed payload
    }
  }, [loadedRecord]);

  useEffect(() => {
    threadEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isSending]);

  const handleSelectPreset = (id: string) => {
    setRolePresetId(id);
    const preset = ROLE_PRESETS.find((p) => p.id === id);
    if (preset) setSystemInstruction(preset.prompt);
  };

  const handleNewChat = () => {
    setSessionId(`chat-${Date.now()}`);
    setMessages([]);
    setError(null);
    setNeedsPaidKey(false);
    setSavedNotice(false);
  };

  const handleSend = async (overrideText?: string, overrideModel?: string) => {
    const text = (overrideText ?? input).trim();
    if (!text || isSending) return;
    const activeModel = overrideModel ?? model;

    const userTurn: ChatTurn = {
      id: `u-${Date.now()}`,
      role: 'user',
      text,
      timestamp: new Date().toISOString(),
    };

    const nextHistory = [...messages, userTurn];
    setMessages(nextHistory);
    if (!overrideText) setInput('');
    setIsSending(true);
    setError(null);
    setNeedsPaidKey(false);

    try {
      const res = await fetch('/api/ailab/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: activeModel,
          systemInstruction,
          history: messages.map((m) => ({ role: m.role, text: m.text })),
          message: text,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setNeedsPaidKey(Boolean(data?.needsPaidKey));
        throw new Error(data?.error || 'Failed to get response from Gemini.');
      }

      const aiTurn: ChatTurn = {
        id: `m-${Date.now()}`,
        role: 'model',
        text: data.reply,
        model: data.modelUsed || activeModel,
        timestamp: new Date().toISOString(),
      };
      setMessages([...nextHistory, aiTurn]);
    } catch (err: any) {
      setError(err?.message || 'Chat request failed.');
    } finally {
      setIsSending(false);
    }
  };

  const handleSaveThread = async () => {
    if (messages.length === 0 || isSaving) return;
    setIsSaving(true);
    try {
      const firstUser = messages.find((m) => m.role === 'user')?.text || 'Gemini Chat Thread';
      const lastModel = [...messages].reverse().find((m) => m.role === 'model')?.text || '';
      await onSaveRecord({
        id: sessionId,
        kind: 'chat',
        title: firstUser.slice(0, 120),
        model,
        summary: lastModel.slice(0, 300) || `${messages.length} messages`,
        payloadJson: JSON.stringify({
          model,
          systemInstruction,
          messages: messages.slice(-40),
        }),
      });
      setSavedNotice(true);
      setTimeout(() => setSavedNotice(false), 2500);
    } finally {
      setIsSaving(false);
    }
  };

  const handleCopy = (id: string, text: string) => {
    void navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1800);
  };

  const activeModelMeta = MODEL_OPTIONS.find((m) => m.id === model) || MODEL_OPTIONS[0];

  return (
    <div className="flex flex-col h-full bg-white rounded-xl border border-stone-200 overflow-hidden">
      {/* Top Toolbar */}
      <div className="px-4 py-3 border-b border-stone-200 bg-[#FAFAF9] flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-[#3730A3] text-white flex items-center justify-center shrink-0">
            <Sparkles className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-sm font-semibold text-zinc-900">Gemini Multi-Turn Chatbot</h2>
            <p className="text-[11px] text-zinc-500">{activeModelMeta.hint}</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Select Gemini model"
            value={model}
            onChange={(e) => {
              setModel(e.target.value);
              setNeedsPaidKey(false);
            }}
            className="text-xs font-medium bg-white border border-stone-200 rounded-md px-2.5 py-1.5 text-zinc-800 focus:outline-none focus:border-[#3730A3]"
          >
            {MODEL_OPTIONS.map((opt) => (
              <option key={opt.id} value={opt.id}>
                {opt.label} — {opt.tag}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => setShowSettings((prev) => !prev)}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md border transition-colors cursor-pointer ${
              showSettings
                ? 'bg-indigo-50 border-indigo-200 text-[#3730A3]'
                : 'bg-white border-stone-200 text-zinc-700 hover:bg-stone-50'
            }`}
          >
            <Settings2 className="w-3.5 h-3.5" />
            Role & Prompt
          </button>

          <button
            type="button"
            onClick={handleSaveThread}
            disabled={messages.length === 0 || isSaving}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md bg-white border border-stone-200 text-zinc-700 hover:bg-stone-50 disabled:opacity-40 cursor-pointer"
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

          <button
            type="button"
            onClick={handleNewChat}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md bg-white border border-stone-200 text-zinc-700 hover:bg-stone-50 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            New
          </button>
        </div>
      </div>

      {/* System Instruction & Role Drawer */}
      {showSettings && (
        <div className="px-4 py-3 bg-indigo-50/40 border-b border-indigo-100 space-y-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-zinc-500">
              Persona:
            </span>
            {ROLE_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => handleSelectPreset(preset.id)}
                className={`px-2.5 py-1 text-xs rounded-md border transition-colors cursor-pointer ${
                  rolePresetId === preset.id
                    ? 'bg-[#3730A3] text-white border-[#3730A3]'
                    : 'bg-white text-zinc-700 border-stone-200 hover:border-indigo-300'
                }`}
              >
                {preset.label}
              </button>
            ))}
          </div>
          <textarea
            value={systemInstruction}
            onChange={(e) => setSystemInstruction(e.target.value)}
            rows={2}
            placeholder="Custom system instructions for Gemini..."
            className="w-full text-xs bg-white border border-stone-200 rounded-md px-3 py-2 text-zinc-800 focus:outline-none focus:border-[#3730A3]"
          />
        </div>
      )}

      {/* Scrollable Message Thread */}
      <div className="flex-1 overflow-y-auto px-4 py-4 space-y-4">
        {messages.length === 0 ? (
          <div className="max-w-xl mx-auto text-center py-10 space-y-4">
            <div className="w-11 h-11 rounded-xl bg-indigo-50 text-[#3730A3] flex items-center justify-center mx-auto">
              <Bot className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-semibold text-zinc-900">
                Start a conversation with {activeModelMeta.label}
              </h3>
              <p className="text-xs text-zinc-500 mt-1">
                Maintains full multi-turn memory. Switch models anytime between Fast, General,
                Complex, and Deep Reasoning.
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-left">
              {[
                'Design a flaky-free Playwright authentication fixture using storageState',
                'Compare API testing vs UI testing strategy for a payment checkout flow',
                'Help me write a clean bug report template with severity guidelines',
                'Explain how to mock GraphQL and REST responses in Playwright route()',
              ].map((starter) => (
                <button
                  key={starter}
                  type="button"
                  onClick={() => void handleSend(starter)}
                  className="p-3 text-xs text-zinc-700 bg-[#FAFAF9] hover:bg-indigo-50/50 border border-stone-200 hover:border-indigo-200 rounded-lg transition-colors cursor-pointer"
                >
                  {starter}
                </button>
              ))}
            </div>
          </div>
        ) : (
          messages.map((turn) => (
            <div
              key={turn.id}
              className={`flex gap-3 ${turn.role === 'user' ? 'justify-end' : 'justify-start'}`}
            >
              {turn.role === 'model' && (
                <div className="w-7 h-7 rounded-lg bg-indigo-50 text-[#3730A3] flex items-center justify-center shrink-0 mt-0.5">
                  <Bot className="w-4 h-4" />
                </div>
              )}

              <div
                className={`max-w-[82%] rounded-xl px-3.5 py-2.5 text-sm leading-relaxed ${
                  turn.role === 'user'
                    ? 'bg-[#3730A3] text-white'
                    : 'bg-[#FAFAF9] border border-stone-200 text-zinc-800'
                }`}
              >
                <div className="whitespace-pre-wrap break-words">{turn.text}</div>
                {turn.role === 'model' && (
                  <div className="mt-2 pt-1.5 border-t border-stone-200/70 flex items-center justify-between gap-3 text-[11px] text-zinc-400">
                    <span>{turn.model || model}</span>
                    <button
                      type="button"
                      onClick={() => handleCopy(turn.id, turn.text)}
                      className="inline-flex items-center gap-1 text-zinc-500 hover:text-[#3730A3] cursor-pointer"
                    >
                      {copiedId === turn.id ? (
                        <>
                          <Check className="w-3 h-3 text-emerald-600" /> Copied
                        </>
                      ) : (
                        <>
                          <Copy className="w-3 h-3" /> Copy
                        </>
                      )}
                    </button>
                  </div>
                )}
              </div>

              {turn.role === 'user' && (
                <div className="w-7 h-7 rounded-lg bg-zinc-200 text-zinc-700 flex items-center justify-center shrink-0 mt-0.5">
                  <User className="w-4 h-4" />
                </div>
              )}
            </div>
          ))
        )}

        {isSending && (
          <div className="flex items-center gap-2.5 text-xs text-zinc-500">
            <div className="w-7 h-7 rounded-lg bg-indigo-50 text-[#3730A3] flex items-center justify-center">
              <Loader2 className="w-4 h-4 animate-spin" />
            </div>
            <span>{activeModelMeta.label} is thinking...</span>
          </div>
        )}

        {error && (
          <div className="rounded-lg bg-red-50 border border-red-200 px-3.5 py-2.5 text-xs text-red-700 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
            {needsPaidKey && model !== 'gemini-4-hydrogen' && (
              <button
                type="button"
                onClick={() => {
                  setModel('gemini-4-hydrogen');
                  setError(null);
                  setNeedsPaidKey(false);
                }}
                className="px-2.5 py-1 rounded-md bg-white border border-red-200 text-red-800 font-medium hover:bg-red-100 cursor-pointer"
              >
                Switch to Gemini 4 Hydrogen
              </button>
            )}
          </div>
        )}

        <div ref={threadEndRef} />
      </div>

      {/* Composer */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void handleSend();
        }}
        className="p-3 border-t border-stone-200 bg-[#FAFAF9] flex items-end gap-2"
      >
        <textarea
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              void handleSend();
            }
          }}
          rows={2}
          placeholder="Message Gemini... (Enter to send, Shift+Enter for new line)"
          className="flex-1 resize-none text-sm bg-white border border-stone-200 rounded-lg px-3 py-2 text-zinc-900 focus:outline-none focus:border-[#3730A3]"
        />
        {messages.length > 0 && (
          <button
            type="button"
            onClick={handleNewChat}
            title="Clear chat"
            className="p-2.5 rounded-lg border border-stone-200 bg-white text-zinc-500 hover:text-red-600 hover:border-red-200 cursor-pointer"
          >
            <Trash2 className="w-4 h-4" />
          </button>
        )}
        <button
          type="submit"
          disabled={isSending || !input.trim()}
          className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-[#3730A3] text-white text-xs font-semibold hover:bg-indigo-800 disabled:opacity-40 cursor-pointer"
        >
          {isSending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
          Send
        </button>
      </form>
    </div>
  );
}
