import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Bot,
  Bug,
  Check,
  Copy,
  ExternalLink,
  FileSpreadsheet,
  Globe,
  GraduationCap,
  Loader2,
  MessageSquare,
  Mic,
  Send,
  Sparkles,
  Square,
  Trash2,
  User,
  Volume2,
  X,
} from 'lucide-react';
import type {
  QAAgentMessage,
  QAAgentMode,
  QAAgentScope,
  QAAgentWorkspaceContext,
} from '../types/qa';
import {
  requestQAAgentChat,
  requestSpeakReply,
  requestTranscribeSpeech,
} from '../lib/qaApi';

interface QAAgentTabProps {
  messages: QAAgentMessage[];
  onMessagesChange: (updater: (prev: QAAgentMessage[]) => QAAgentMessage[]) => void;
  workspaceContext: QAAgentWorkspaceContext;
  prefillPrompt?: {
    text: string;
    scope?: QAAgentScope;
    mode?: QAAgentMode;
    autoSend?: boolean;
    nonce: number;
  } | null;
  onConsumePrefill?: () => void;
}

interface ParsedBlock {
  type: 'code' | 'text';
  lang?: string;
  content: string;
}

function splitMarkdownBlocks(raw: string): ParsedBlock[] {
  const blocks: ParsedBlock[] = [];
  const regex = /```([a-zA-Z0-9_-]*)\n([\s\S]*?)```/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(raw)) !== null) {
    if (match.index > lastIndex) {
      const textChunk = raw.slice(lastIndex, match.index).trim();
      if (textChunk) {
        blocks.push({ type: 'text', content: textChunk });
      }
    }
    blocks.push({
      type: 'code',
      lang: match[1] || 'javascript',
      content: match[2].replace(/\n$/, ''),
    });
    lastIndex = match.index + match[0].length;
  }

  if (lastIndex < raw.length) {
    const remaining = raw.slice(lastIndex).trim();
    if (remaining) {
      blocks.push({ type: 'text', content: remaining });
    }
  }

  return blocks.length > 0 ? blocks : [{ type: 'text', content: raw }];
}

function renderInlineFormatting(line: string, keyPrefix: string) {
  const parts: Array<string | { kind: 'bold' | 'code'; value: string }> = [];
  const regex = /(\*\*[^*]+\*\*|`[^`]+`)/g;
  let lastIdx = 0;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(line)) !== null) {
    if (match.index > lastIdx) {
      parts.push(line.slice(lastIdx, match.index));
    }
    const token = match[0];
    if (token.startsWith('**') && token.endsWith('**')) {
      parts.push({ kind: 'bold', value: token.slice(2, -2) });
    } else if (token.startsWith('`') && token.endsWith('`')) {
      parts.push({ kind: 'code', value: token.slice(1, -1) });
    }
    lastIdx = match.index + token.length;
  }

  if (lastIdx < line.length) {
    parts.push(line.slice(lastIdx));
  }

  return parts.map((part, idx) => {
    if (typeof part === 'string') {
      return <span key={`${keyPrefix}-t-${idx}`}>{part}</span>;
    }
    if (part.kind === 'bold') {
      return (
        <strong key={`${keyPrefix}-b-${idx}`} className="font-semibold text-[#18181B]">
          {part.value}
        </strong>
      );
    }
    return (
      <code
        key={`${keyPrefix}-c-${idx}`}
        className="px-1 py-0.5 rounded bg-stone-100 border border-stone-200 font-mono text-[11px] text-[#3730A3]"
      >
        {part.value}
      </code>
    );
  });
}

function FormattedAgentReply({
  text,
  copiedBlockId,
  onCopyCode,
  messageId,
}: {
  text: string;
  copiedBlockId: string | null;
  onCopyCode: (blockId: string, code: string) => void;
  messageId: string;
}) {
  const blocks = useMemo(() => splitMarkdownBlocks(text), [text]);

  return (
    <div className="space-y-2.5 text-xs text-zinc-700 leading-relaxed">
      {blocks.map((block, bIdx) => {
        if (block.type === 'code') {
          const blockId = `${messageId}-code-${bIdx}`;
          const isCopied = copiedBlockId === blockId;
          return (
            <div
              key={blockId}
              className="rounded-md overflow-hidden border border-zinc-800 bg-[#18181B]"
            >
              <div className="px-3 py-1.5 bg-zinc-900 border-b border-zinc-800 flex items-center justify-between gap-2">
                <span className="font-mono text-[10px] uppercase tracking-wide text-zinc-400">
                  {block.lang || 'javascript'}
                </span>
                <button
                  type="button"
                  onClick={() => onCopyCode(blockId, block.content)}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-zinc-300 hover:text-white cursor-pointer"
                >
                  {isCopied ? (
                    <>
                      <Check className="w-3 h-3 text-[#10B981]" />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3 h-3" />
                      <span>Copy</span>
                    </>
                  )}
                </button>
              </div>
              <pre className="p-3 overflow-x-auto font-mono text-[11px] text-stone-100 leading-relaxed">
                <code>{block.content}</code>
              </pre>
            </div>
          );
        }

        const lines = block.content.split('\n');
        return (
          <div key={`${messageId}-txt-${bIdx}`} className="space-y-1.5">
            {lines.map((rawLine, lIdx) => {
              const line = rawLine.trim();
              if (!line) return null;

              if (line.startsWith('### ') || line.startsWith('## ') || line.startsWith('# ')) {
                const headingText = line.replace(/^#{1,3}\s+/, '');
                return (
                  <h4
                    key={`${bIdx}-h-${lIdx}`}
                    className="font-display text-xs font-semibold text-[#18181B] pt-1"
                  >
                    {renderInlineFormatting(headingText, `${bIdx}-h-${lIdx}`)}
                  </h4>
                );
              }

              if (/^[-*•]\s+/.test(line)) {
                return (
                  <div key={`${bIdx}-ul-${lIdx}`} className="flex items-start gap-2 pl-1">
                    <span className="text-[#3730A3] font-bold leading-5 shrink-0">•</span>
                    <div className="min-w-0">
                      {renderInlineFormatting(line.replace(/^[-*•]\s+/, ''), `${bIdx}-ul-${lIdx}`)}
                    </div>
                  </div>
                );
              }

              const orderedMatch = line.match(/^(\d+)\.\s+(.*)$/);
              if (orderedMatch) {
                return (
                  <div key={`${bIdx}-ol-${lIdx}`} className="flex items-start gap-2 pl-1">
                    <span className="font-mono text-[11px] font-semibold text-[#3730A3] shrink-0">
                      {orderedMatch[1]}.
                    </span>
                    <div className="min-w-0">
                      {renderInlineFormatting(orderedMatch[2], `${bIdx}-ol-${lIdx}`)}
                    </div>
                  </div>
                );
              }

              return (
                <p key={`${bIdx}-p-${lIdx}`}>
                  {renderInlineFormatting(line, `${bIdx}-p-${lIdx}`)}
                </p>
              );
            })}
          </div>
        );
      })}
    </div>
  );
}

const SCOPE_OPTIONS: Array<{ id: QAAgentScope; label: string }> = [
  { id: 'all', label: 'All Context' },
  { id: 'playwright', label: 'Playwright' },
  { id: 'imported', label: 'Imported Sheet' },
  { id: 'generated', label: 'Generated Cases' },
];

const MODE_OPTIONS: Array<{ id: QAAgentMode; label: string; icon: typeof MessageSquare }> = [
  { id: 'doubt', label: 'Ask Doubt', icon: MessageSquare },
  { id: 'error_fix', label: 'Fix Error', icon: Bug },
  { id: 'deep_study', label: 'Deep Study', icon: GraduationCap },
];

export function QAAgentTab({
  messages,
  onMessagesChange,
  workspaceContext,
  prefillPrompt,
  onConsumePrefill,
}: QAAgentTabProps) {
  const [scope, setScope] = useState<QAAgentScope>('all');
  const [mode, setMode] = useState<QAAgentMode>('doubt');
  const [useWebSearch, setUseWebSearch] = useState(true);
  const [input, setInput] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedBlockId, setCopiedBlockId] = useState<string | null>(null);
  const [isRecording, setIsRecording] = useState(false);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [micLevel, setMicLevel] = useState(0);
  const [livePreviewText, setLivePreviewText] = useState('');
  const [autoSendVoice, setAutoSendVoice] = useState(true);
  const [autoSpeakReplies, setAutoSpeakReplies] = useState(false);
  const [speakingMessageId, setSpeakingMessageId] = useState<string | null>(null);
  const [loadingAudioMessageId, setLoadingAudioMessageId] = useState<string | null>(null);

  const transcriptEndRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const levelRafRef = useRef<number | null>(null);
  const recognitionRef = useRef<any>(null);
  const liveTranscriptRef = useRef('');
  const speechOnlyModeRef = useRef(false);
  const audioChunksRef = useRef<Blob[]>([]);
  const recordTimerRef = useRef<number | null>(null);
  const audioPlayerRef = useRef<HTMLAudioElement | null>(null);
  const cancelRecordingRef = useRef(false);
  const autoSendVoiceRef = useRef(autoSendVoice);
  const autoSpeakRepliesRef = useRef(autoSpeakReplies);

  useEffect(() => {
    autoSendVoiceRef.current = autoSendVoice;
  }, [autoSendVoice]);

  useEffect(() => {
    autoSpeakRepliesRef.current = autoSpeakReplies;
  }, [autoSpeakReplies]);

  const importedCount = workspaceContext.importedRowCount ?? 0;
  const selectedCount = workspaceContext.selectedRowNumbers?.length ?? 0;
  const generatedTotal =
    (workspaceContext.generatedStoryCases?.length ?? 0) +
    (workspaceContext.generatedMediaCases?.length ?? 0) +
    (workspaceContext.generatedDevCases?.length ?? 0) +
    (workspaceContext.stagedSuggestions?.length ?? 0);
  const hasPlaywrightSpec = Boolean(workspaceContext.playwrightSpec?.trim());

  useEffect(() => {
    transcriptEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.length, isSending]);

  useEffect(() => {
    if (!prefillPrompt) return;
    if (prefillPrompt.scope) {
      setScope(prefillPrompt.scope);
    }
    if (prefillPrompt.mode) {
      setMode(prefillPrompt.mode);
    }
    if (prefillPrompt.autoSend) {
      void handleSendRef.current(prefillPrompt.text, prefillPrompt.scope, prefillPrompt.mode);
    } else {
      setInput(prefillPrompt.text);
      textareaRef.current?.focus();
    }
    onConsumePrefill?.();
  }, [prefillPrompt, onConsumePrefill]);

  const starterPrompts = useMemo(() => {
    const prompts: Array<{ label: string; scope: QAAgentScope; mode: QAAgentMode }> = [];

    if (mode === 'error_fix') {
      prompts.push(
        {
          label:
            'Fix: Error: strict mode violation: getByRole("button", { name: "Submit" }) resolved to 3 elements',
          scope: 'playwright',
          mode: 'error_fix',
        },
        {
          label:
            'Fix: TimeoutError: locator.click: Timeout 30000ms exceeded — waiting for locator inside dynamic modal/iframe',
          scope: 'playwright',
          mode: 'error_fix',
        },
        {
          label:
            'Fix: Target page, context or browser has been closed during async Playwright test execution',
          scope: 'playwright',
          mode: 'error_fix',
        }
      );
      return prompts;
    }

    if (mode === 'deep_study') {
      prompts.push(
        {
          label:
            'Deep study: Playwright auto-waiting, actionability checks, and web-first assertions with complete JS examples',
          scope: 'playwright',
          mode: 'deep_study',
        },
        {
          label:
            'Deep study: Page Object Model (POM) + custom test.extend() fixtures + auth storageState architecture',
          scope: 'playwright',
          mode: 'deep_study',
        },
        {
          label:
            'Deep study: Mocking APIs with page.route(), waiting for API responses, and testing error states',
          scope: 'playwright',
          mode: 'deep_study',
        }
      );
      return prompts;
    }

    if (importedCount > 0) {
      prompts.push({
        label:
          selectedCount > 0
            ? `Review my ${selectedCount} selected imported row${selectedCount === 1 ? '' : 's'} — explain gaps and suggest Playwright locators`
            : `Review my imported "${workspaceContext.tabTitle || 'sheet'}" test cases — what negative or edge cases are missing?`,
        scope: 'imported',
        mode: 'doubt',
      });
    }

    if (generatedTotal > 0) {
      prompts.push({
        label: `Check my ${generatedTotal} generated test cases — which are highest priority and how can I improve them?`,
        scope: 'generated',
        mode: 'doubt',
      });
    }

    if (hasPlaywrightSpec) {
      prompts.push({
        label: 'Inspect my generated Playwright spec and suggest stronger locators & assertions',
        scope: 'playwright',
        mode: 'doubt',
      });
    }

    prompts.push({
      label: 'How do I fix flaky locators and strict mode violations in Playwright JS?',
      scope: 'playwright',
      mode: 'error_fix',
    });

    prompts.push({
      label:
        importedCount > 0 || generatedTotal > 0
          ? 'Convert my current test cases into a clean Playwright Page Object + test file'
          : 'Suggest a Playwright JS folder structure with fixtures and auth storageState',
      scope: 'all',
      mode: 'doubt',
    });

    return prompts.slice(0, 4);
  }, [mode, importedCount, selectedCount, generatedTotal, hasPlaywrightSpec, workspaceContext.tabTitle]);

  const handleCopyCode = (blockId: string, code: string) => {
    navigator.clipboard.writeText(code).catch(() => {});
    setCopiedBlockId(blockId);
    setTimeout(() => setCopiedBlockId(null), 1800);
  };

  const formatRecordingTime = (totalSeconds: number) => {
    const mins = Math.floor(totalSeconds / 60);
    const secs = totalSeconds % 60;
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  const stopAudioPlayback = () => {
    if (audioPlayerRef.current) {
      audioPlayerRef.current.pause();
      audioPlayerRef.current.currentTime = 0;
      audioPlayerRef.current = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignore speechSynthesis cleanup errors
      }
    }
    setSpeakingMessageId(null);
    setLoadingAudioMessageId(null);
  };

  const cleanupRecordingResources = () => {
    if (recordTimerRef.current !== null) {
      window.clearInterval(recordTimerRef.current);
      recordTimerRef.current = null;
    }
    if (levelRafRef.current !== null) {
      window.cancelAnimationFrame(levelRafRef.current);
      levelRafRef.current = null;
    }
    if (recognitionRef.current) {
      try {
        recognitionRef.current.onresult = null;
        recognitionRef.current.onerror = null;
        recognitionRef.current.onend = null;
        recognitionRef.current.stop();
      } catch {
        // ignore stop errors
      }
      recognitionRef.current = null;
    }
    if (audioContextRef.current) {
      audioContextRef.current.close().catch(() => {});
      audioContextRef.current = null;
    }
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((track) => track.stop());
      mediaStreamRef.current = null;
    }
    mediaRecorderRef.current = null;
    speechOnlyModeRef.current = false;
    setMicLevel(0);
  };

  useEffect(() => {
    return () => {
      cancelRecordingRef.current = true;
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        try {
          mediaRecorderRef.current.stop();
        } catch {
          // ignore cleanup stop errors
        }
      }
      cleanupRecordingResources();
      if (audioPlayerRef.current) {
        audioPlayerRef.current.pause();
        audioPlayerRef.current = null;
      }
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        try {
          window.speechSynthesis.cancel();
        } catch {
          // ignore
        }
      }
    };
  }, []);

  const speakWithBrowserFallback = (messageId: string, text: string): boolean => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      return false;
    }
    const clean = text
      .replace(/```[\s\S]*?```/g, ' See the code example on screen. ')
      .replace(/[`*#]/g, '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 1200);
    if (!clean) return false;
    try {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(clean);
      utter.rate = 1.0;
      utter.onend = () => setSpeakingMessageId(null);
      utter.onerror = () => setSpeakingMessageId(null);
      setSpeakingMessageId(messageId);
      window.speechSynthesis.speak(utter);
      return true;
    } catch {
      return false;
    }
  };

  const handleSpeakMessage = async (messageId: string, text: string) => {
    if (speakingMessageId === messageId || loadingAudioMessageId === messageId) {
      stopAudioPlayback();
      return;
    }

    stopAudioPlayback();
    setError(null);
    setLoadingAudioMessageId(messageId);

    try {
      const { audioBase64, mimeType } = await requestSpeakReply(text);
      const audio = new Audio(`data:${mimeType};base64,${audioBase64}`);
      audioPlayerRef.current = audio;

      audio.onended = () => {
        if (audioPlayerRef.current === audio) {
          audioPlayerRef.current = null;
        }
        setSpeakingMessageId(null);
      };

      audio.onerror = () => {
        if (audioPlayerRef.current === audio) {
          audioPlayerRef.current = null;
        }
        setSpeakingMessageId(null);
        if (!speakWithBrowserFallback(messageId, text)) {
          setError('Could not play the spoken audio reply in this browser.');
        }
      };

      setLoadingAudioMessageId(null);
      setSpeakingMessageId(messageId);
      await audio.play();
    } catch (err: any) {
      setLoadingAudioMessageId(null);
      setSpeakingMessageId(null);
      if (err?.name === 'NotAllowedError') {
        setError('Browser blocked automatic audio playback. Click the Listen button on the reply to play it.');
        return;
      }
      if (!speakWithBrowserFallback(messageId, text)) {
        setError(err?.message || 'Could not generate spoken audio for this answer.');
      }
    }
  };

  const handleSend = async (
    overrideText?: string,
    overrideScope?: QAAgentScope,
    overrideMode?: QAAgentMode
  ) => {
    const cleanText = (overrideText ?? input).trim();
    if (!cleanText || isSending) return;

    const effectiveScope = overrideScope ?? scope;
    const effectiveMode = overrideMode ?? mode;
    if (overrideScope) {
      setScope(overrideScope);
    }
    if (overrideMode) {
      setMode(overrideMode);
    }

    const userMsg: QAAgentMessage = {
      id: `agent-u-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      role: 'user',
      text: cleanText,
      scope: effectiveScope,
      mode: effectiveMode,
      timestamp: new Date().toISOString(),
    };

    const historyForApi = messages.slice(-10).map((m) => ({
      role: m.role,
      text: m.text,
    }));

    onMessagesChange((prev) => [...prev, userMsg]);
    setInput('');
    setError(null);
    setIsSending(true);

    try {
      const res = await requestQAAgentChat({
        message: cleanText,
        history: historyForApi,
        scope: effectiveScope,
        mode: effectiveMode,
        useWebSearch,
        context: workspaceContext,
      });

      const assistantMsg: QAAgentMessage = {
        id: `agent-a-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        role: 'assistant',
        text: res.reply,
        sources: res.sources,
        scope: effectiveScope,
        mode: res.detectedMode || effectiveMode,
        usedWebSearch: res.usedWebSearch,
        timestamp: new Date().toISOString(),
      };
      onMessagesChange((prev) => [...prev, assistantMsg]);

      if (autoSpeakRepliesRef.current) {
        void handleSpeakMessage(assistantMsg.id, assistantMsg.text);
      }
    } catch (err: any) {
      setError(err?.message || 'AI Agent could not answer right now. Please try again.');
    } finally {
      setIsSending(false);
    }
  };

  const handleSendRef = useRef(handleSend);
  handleSendRef.current = handleSend;

  const deliverTranscript = (rawTranscript: string) => {
    const clean = rawTranscript.trim();
    if (!clean) {
      setError('Could not detect clear speech. Please check your microphone and speak clearly.');
      return;
    }
    if (autoSendVoiceRef.current) {
      void handleSendRef.current(clean);
    } else {
      setInput((prev) => (prev.trim() ? `${prev.trim()} ${clean}` : clean));
      textareaRef.current?.focus();
    }
  };

  const stopRecording = (cancel = false) => {
    cancelRecordingRef.current = cancel;
    if (speechOnlyModeRef.current) {
      const captured = liveTranscriptRef.current.trim();
      cleanupRecordingResources();
      setIsRecording(false);
      setRecordingSeconds(0);
      setLivePreviewText('');
      liveTranscriptRef.current = '';
      if (!cancel) {
        deliverTranscript(captured);
      }
      return;
    }

    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      try {
        mediaRecorderRef.current.requestData();
      } catch {
        // ignore if unsupported before stop
      }
      mediaRecorderRef.current.stop();
    } else {
      cleanupRecordingResources();
      setIsRecording(false);
      setRecordingSeconds(0);
      setLivePreviewText('');
      liveTranscriptRef.current = '';
    }
  };

  const startLiveSpeechRecognition = (asPrimaryFallback: boolean): boolean => {
    const SpeechRecCtor =
      typeof window !== 'undefined'
        ? (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition
        : null;
    if (!SpeechRecCtor) return false;

    try {
      const recognition = new SpeechRecCtor();
      recognition.continuous = true;
      recognition.interimResults = true;
      recognition.lang = navigator.language || 'en-US';
      liveTranscriptRef.current = '';
      setLivePreviewText('');

      recognition.onresult = (event: any) => {
        let combined = '';
        for (let i = 0; i < event.results.length; i++) {
          const piece = event.results[i]?.[0]?.transcript || '';
          if (piece) combined += piece + ' ';
        }
        const trimmed = combined.trim();
        liveTranscriptRef.current = trimmed;
        setLivePreviewText(trimmed);
      };

      recognition.onerror = (event: any) => {
        if (asPrimaryFallback && event?.error === 'not-allowed') {
          cleanupRecordingResources();
          setIsRecording(false);
          setError(
            'Microphone access is blocked. Allow microphone permission in your browser bar (or open the app in a standalone tab) and try again.'
          );
        }
      };

      recognition.start();
      recognitionRef.current = recognition;
      return true;
    } catch {
      return false;
    }
  };

  const startRecording = async () => {
    if (isRecording || isTranscribing || isSending) return;

    stopAudioPlayback();
    setError(null);
    setLivePreviewText('');
    liveTranscriptRef.current = '';
    cancelRecordingRef.current = false;

    const canRecordMedia =
      Boolean(navigator.mediaDevices?.getUserMedia) && typeof MediaRecorder !== 'undefined';

    if (!canRecordMedia) {
      if (startLiveSpeechRecognition(true)) {
        speechOnlyModeRef.current = true;
        setIsRecording(true);
        setRecordingSeconds(0);
        recordTimerRef.current = window.setInterval(() => {
          setRecordingSeconds((prev) => {
            if (prev + 1 >= 90) {
              stopRecording(false);
              return 90;
            }
            return prev + 1;
          });
        }, 1000);
        return;
      }
      setError('Microphone recording is not supported in this browser. Try Chrome or Edge.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      mediaStreamRef.current = stream;

      // Live mic level meter so the user immediately sees their voice being detected
      try {
        const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
        if (AudioCtx) {
          const ctx = new AudioCtx();
          audioContextRef.current = ctx;
          const source = ctx.createMediaStreamSource(stream);
          const analyser = ctx.createAnalyser();
          analyser.fftSize = 256;
          source.connect(analyser);
          const dataArray = new Uint8Array(analyser.frequencyBinCount);
          const tickLevel = () => {
            if (!audioContextRef.current) return;
            analyser.getByteTimeDomainData(dataArray);
            let sum = 0;
            for (let i = 0; i < dataArray.length; i++) {
              const norm = (dataArray[i] - 128) / 128;
              sum += norm * norm;
            }
            const rms = Math.sqrt(sum / dataArray.length);
            setMicLevel(Math.min(100, Math.round(rms * 380)));
            levelRafRef.current = window.requestAnimationFrame(tickLevel);
          };
          levelRafRef.current = window.requestAnimationFrame(tickLevel);
        }
      } catch {
        // Non-fatal if AudioContext is unavailable
      }

      // Start live browser captions in parallel for real-time feedback + fallback
      startLiveSpeechRecognition(false);

      const candidateTypes = [
        'audio/webm;codecs=opus',
        'audio/webm',
        'audio/mp4',
        'audio/ogg;codecs=opus',
      ];
      const chosenMimeType =
        candidateTypes.find((type) => MediaRecorder.isTypeSupported(type)) || '';

      const recorder = chosenMimeType
        ? new MediaRecorder(stream, { mimeType: chosenMimeType, audioBitsPerSecond: 64000 })
        : new MediaRecorder(stream);

      mediaRecorderRef.current = recorder;
      audioChunksRef.current = [];

      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          audioChunksRef.current.push(event.data);
        }
      };

      recorder.onstop = async () => {
        const wasCancelled = cancelRecordingRef.current;
        cancelRecordingRef.current = false;

        const fallbackLiveText = liveTranscriptRef.current.trim();
        const mimeType = recorder.mimeType || chosenMimeType || 'audio/webm';
        const chunks = [...audioChunksRef.current];
        audioChunksRef.current = [];

        cleanupRecordingResources();
        setIsRecording(false);
        setRecordingSeconds(0);
        setLivePreviewText('');
        liveTranscriptRef.current = '';

        if (wasCancelled) return;

        const audioBlob = new Blob(chunks, { type: mimeType });
        if (audioBlob.size < 200) {
          if (fallbackLiveText) {
            deliverTranscript(fallbackLiveText);
            return;
          }
          setError('No voice audio was captured. Tap Speak & Ask, speak clearly, then click Stop & Ask.');
          return;
        }

        setIsTranscribing(true);
        let finalTranscript = '';
        try {
          finalTranscript = await requestTranscribeSpeech(audioBlob);
        } catch (err: any) {
          if (fallbackLiveText) {
            finalTranscript = fallbackLiveText;
          } else {
            setIsTranscribing(false);
            setError(err?.message || 'Speech transcription failed. Please try again.');
            return;
          }
        } finally {
          setIsTranscribing(false);
        }

        deliverTranscript(finalTranscript || fallbackLiveText);
      };

      recorder.start();
      setIsRecording(true);
      setRecordingSeconds(0);

      recordTimerRef.current = window.setInterval(() => {
        setRecordingSeconds((prev) => {
          if (prev + 1 >= 120) {
            stopRecording(false);
            return 120;
          }
          return prev + 1;
        });
      }, 1000);
    } catch (err: any) {
      cleanupRecordingResources();
      setIsRecording(false);
      if (err?.name === 'NotAllowedError' || err?.name === 'PermissionDeniedError') {
        setError(
          'Microphone permission was blocked. Click the lock/mic icon in your browser address bar to allow Microphone (or open the app in a new browser tab) and try again.'
        );
      } else if (err?.name === 'NotFoundError' || err?.name === 'DevicesNotFoundError') {
        setError('No microphone device was found. Connect a microphone and try again.');
      } else if (err?.name === 'NotReadableError') {
        setError('Your microphone is currently in use by another app. Close the other app and try again.');
      } else {
        setError(err?.message || 'Could not start microphone recording.');
      }
    }
  };

  return (
    <div className="flex flex-col h-full min-h-[520px] space-y-3.5">
      {/* Header */}
      <div className="flex items-start justify-between gap-2">
        <div>
          <h2 className="font-display text-base font-semibold text-[#18181B]">
            Playwright & QA AI Agent
          </h2>
          <p className="text-xs text-zinc-500 mt-0.5 leading-relaxed">
            Type or speak your question to search official Playwright docs, fix errors, or clear doubts about your imported sheets and generated test cases.
          </p>
        </div>
        {messages.length > 0 && (
          <button
            type="button"
            onClick={() => {
              stopAudioPlayback();
              onMessagesChange(() => []);
              setError(null);
            }}
            title="Clear chat conversation"
            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium text-zinc-600 bg-white border border-stone-200 rounded-md hover:text-red-700 hover:border-red-200 transition-colors cursor-pointer shrink-0"
          >
            <Trash2 className="w-3 h-3" />
            <span>Clear</span>
          </button>
        )}
      </div>

      {/* Live Workspace Context Summary */}
      <div className="grid grid-cols-3 gap-2 text-[11px]">
        <div className="px-2.5 py-2 rounded-md border border-stone-200 bg-[#FAFAF9]">
          <div className="flex items-center gap-1 text-zinc-500">
            <FileSpreadsheet className="w-3 h-3 text-[#3730A3] shrink-0" />
            <span className="truncate">Imported</span>
          </div>
          <div className="font-mono font-semibold text-[#18181B] mt-0.5 truncate">
            {importedCount > 0
              ? `${importedCount} row${importedCount === 1 ? '' : 's'}${
                  selectedCount > 0
                    ? ` (${selectedCount} sel)`
                    : workspaceContext.activeRowNumber
                    ? ` (R${workspaceContext.activeRowNumber})`
                    : ''
                }`
              : 'None loaded'}
          </div>
        </div>

        <div className="px-2.5 py-2 rounded-md border border-stone-200 bg-[#FAFAF9]">
          <div className="flex items-center gap-1 text-zinc-500">
            <Sparkles className="w-3 h-3 text-[#F97316] shrink-0" />
            <span className="truncate">Generated</span>
          </div>
          <div className="font-mono font-semibold text-[#18181B] mt-0.5 truncate">
            {generatedTotal > 0 ? `${generatedTotal} case${generatedTotal === 1 ? '' : 's'}` : '0 cases'}
          </div>
        </div>

        <div className="px-2.5 py-2 rounded-md border border-stone-200 bg-[#FAFAF9]">
          <div className="flex items-center gap-1 text-zinc-500">
            <Globe className="w-3 h-3 text-[#10B981] shrink-0" />
            <span className="truncate">Playwright</span>
          </div>
          <div className="font-mono font-semibold text-[#18181B] mt-0.5 truncate">
            {hasPlaywrightSpec ? 'Spec + Docs' : useWebSearch ? 'Live Docs' : 'Offline QA'}
          </div>
        </div>
      </div>

      {/* Mode Selector (Ask Doubt | Fix Error | Deep Study) + Scope + Live Search */}
      <div className="space-y-2 pb-2 border-b border-stone-200">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex items-center gap-1 bg-stone-100 p-0.5 rounded-md">
            {MODE_OPTIONS.map((opt) => {
              const Icon = opt.icon;
              const active = mode === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setMode(opt.id)}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded transition-colors whitespace-nowrap cursor-pointer ${
                    active
                      ? opt.id === 'error_fix'
                        ? 'bg-white text-[#F97316] shadow-xs font-semibold'
                        : 'bg-white text-[#3730A3] shadow-xs font-semibold'
                      : 'text-zinc-600 hover:text-[#18181B]'
                  }`}
                >
                  <Icon className="w-3 h-3" />
                  <span>{opt.label}</span>
                </button>
              );
            })}
          </div>

          <label className="inline-flex items-center gap-1.5 text-[11px] text-zinc-600 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={useWebSearch}
              onChange={(e) => setUseWebSearch(e.target.checked)}
              className="rounded border-stone-300 text-[#3730A3] cursor-pointer"
            />
            <span>Official Docs Grounding</span>
          </label>
        </div>

        <div className="flex items-center gap-1 overflow-x-auto">
          <span className="text-[10px] font-medium uppercase tracking-wide text-zinc-400 mr-1 shrink-0">
            Scope:
          </span>
          {SCOPE_OPTIONS.map((opt) => {
            const active = scope === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => setScope(opt.id)}
                className={`px-2 py-0.5 text-[11px] font-medium rounded border transition-colors whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-[#EEF2FF] text-[#3730A3] border-[#3730A3]/30 font-semibold'
                    : 'bg-white text-zinc-600 border-stone-200 hover:text-[#18181B]'
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Chat Transcript */}
      <div className="flex-1 min-h-[260px] max-h-[520px] overflow-y-auto space-y-3 pr-1">
        {messages.length === 0 ? (
          <div className="border border-stone-200 rounded-lg p-4 bg-[#FAFAF9] space-y-3">
            <div className="flex items-start gap-2.5">
              <div
                className={`w-7 h-7 rounded-md text-white flex items-center justify-center shrink-0 ${
                  mode === 'error_fix' ? 'bg-[#F97316]' : 'bg-[#3730A3]'
                }`}
              >
                {mode === 'error_fix' ? (
                  <Bug className="w-4 h-4" />
                ) : mode === 'deep_study' ? (
                  <GraduationCap className="w-4 h-4" />
                ) : (
                  <Bot className="w-4 h-4" />
                )}
              </div>
              <div className="space-y-1 text-xs">
                <p className="font-semibold text-[#18181B]">
                  {mode === 'error_fix'
                    ? 'Paste any Playwright error log or failing snippet for a full fix'
                    : mode === 'deep_study'
                    ? 'Deep-study any Playwright concept with complete JS examples'
                    : 'Ask any doubt about Playwright, imported Excel/Sheets, or generated test cases'}
                </p>
                <p className="text-zinc-600 leading-relaxed">
                  {mode === 'error_fix'
                    ? 'You will get the exact root cause, complete corrected Playwright JS code, verification steps, and AI suggestions to prevent future flakiness.'
                    : mode === 'deep_study'
                    ? 'Get an under-the-hood concept breakdown, official syntax, common mistakes with fixes, and how to apply it to your test cases.'
                    : 'Paste Playwright errors, ask how to automate any row from your imported sheet, or get AI suggestions on your generated test cases.'}
                </p>
              </div>
            </div>

            <div className="space-y-1.5 pt-1">
              <div className="text-[11px] font-medium text-zinc-500">
                {mode === 'error_fix'
                  ? 'Try common error fixes'
                  : mode === 'deep_study'
                  ? 'Deep study topics'
                  : 'Suggested questions'}
              </div>
              <div className="space-y-1.5">
                {starterPrompts.map((item, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => void handleSend(item.label, item.scope, item.mode)}
                    disabled={isSending}
                    className="w-full text-left px-3 py-2 text-xs text-zinc-700 bg-white border border-stone-200 rounded-md hover:border-[#3730A3] hover:text-[#3730A3] transition-colors cursor-pointer disabled:opacity-50"
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        ) : (
          messages.map((msg) => {
            const isUser = msg.role === 'user';
            return (
              <div
                key={msg.id}
                className={`rounded-lg border p-3.5 space-y-2 ${
                  isUser
                    ? 'bg-[#EEF2FF]/65 border-[#3730A3]/20 ml-5'
                    : 'bg-white border-stone-200 mr-2'
                }`}
              >
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <div className="flex items-center gap-1.5 font-semibold text-[#18181B]">
                    {isUser ? (
                      <>
                        <User className="w-3.5 h-3.5 text-[#3730A3]" />
                        <span>You</span>
                      </>
                    ) : (
                      <>
                        <Bot className="w-3.5 h-3.5 text-[#F97316]" />
                        <span>QA & Playwright Agent</span>
                      </>
                    )}
                  </div>
                  <div className="flex items-center gap-2 text-[10px] font-mono text-zinc-400">
                    {msg.mode === 'error_fix' && (
                      <span className="uppercase text-[#F97316] font-semibold">Error Fix</span>
                    )}
                    {msg.mode === 'deep_study' && (
                      <span className="uppercase text-[#3730A3] font-semibold">Deep Study</span>
                    )}
                    {msg.scope && msg.scope !== 'all' && (
                      <span className="uppercase text-zinc-500">{msg.scope}</span>
                    )}
                    {!isUser && msg.usedWebSearch && (
                      <span className="inline-flex items-center gap-0.5 text-[#10B981]">
                        <Globe className="w-2.5 h-2.5" />
                        <span>Docs</span>
                      </span>
                    )}
                    {!isUser && (
                      <button
                        type="button"
                        onClick={() => void handleSpeakMessage(msg.id, msg.text)}
                        title={
                          speakingMessageId === msg.id
                            ? 'Stop speaking'
                            : 'Listen to this answer'
                        }
                        className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border font-sans text-[11px] font-medium transition-colors cursor-pointer ${
                          speakingMessageId === msg.id
                            ? 'bg-[#EEF2FF] text-[#3730A3] border-[#3730A3]/30'
                            : 'bg-white text-zinc-600 border-stone-200 hover:border-[#3730A3] hover:text-[#3730A3]'
                        }`}
                      >
                        {loadingAudioMessageId === msg.id ? (
                          <>
                            <Loader2 className="w-3 h-3 animate-spin" />
                            <span>Loading</span>
                          </>
                        ) : speakingMessageId === msg.id ? (
                          <>
                            <Square className="w-2.5 h-2.5 fill-current" />
                            <span>Stop</span>
                          </>
                        ) : (
                          <>
                            <Volume2 className="w-3 h-3" />
                            <span>Listen</span>
                          </>
                        )}
                      </button>
                    )}
                  </div>
                </div>

                {isUser ? (
                  <p className="text-xs text-[#18181B] whitespace-pre-wrap leading-relaxed">
                    {msg.text}
                  </p>
                ) : (
                  <FormattedAgentReply
                    text={msg.text}
                    copiedBlockId={copiedBlockId}
                    onCopyCode={handleCopyCode}
                    messageId={msg.id}
                  />
                )}

                {/* Grounded Official Sources */}
                {!isUser && msg.sources && msg.sources.length > 0 && (
                  <div className="pt-2 border-t border-stone-100 space-y-1">
                    <div className="text-[10px] font-semibold uppercase tracking-wide text-zinc-400">
                      Sources
                    </div>
                    <div className="flex flex-wrap gap-x-3 gap-y-1">
                      {msg.sources.map((src, sIdx) => (
                        <a
                          key={`${msg.id}-src-${sIdx}`}
                          href={src.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-[11px] font-medium text-[#3730A3] hover:underline max-w-full truncate"
                        >
                          <span className="truncate max-w-[220px]">{src.title}</span>
                          <ExternalLink className="w-2.5 h-2.5 shrink-0" />
                        </a>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            );
          })
        )}

        {isSending && (
          <div className="rounded-lg border border-stone-200 bg-white p-3.5 mr-2 flex items-center gap-2.5 text-xs text-zinc-600">
            <Loader2 className="w-4 h-4 animate-spin text-[#3730A3] shrink-0" />
            <span>
              {useWebSearch && (scope === 'all' || scope === 'playwright')
                ? 'Searching Playwright docs & analyzing your test cases...'
                : 'Analyzing your test cases & preparing suggestions...'}
            </span>
          </div>
        )}

        <div ref={transcriptEndRef} />
      </div>

      {error && (
        <div className="flex items-start gap-2 p-2.5 rounded-md bg-red-50 border border-red-200 text-xs text-red-800">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
          <span>{error}</span>
        </div>
      )}

      {/* Composer */}
      <div className="border border-stone-300 rounded-lg bg-white p-2 focus-within:border-[#3730A3] transition-colors space-y-1.5">
        {isRecording && (
          <div className="px-2.5 py-2 rounded-md bg-red-50 border border-red-200 text-xs text-red-800 space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span className="w-2 h-2 rounded-full bg-red-600 animate-pulse shrink-0" />
                <span className="font-semibold">Listening...</span>
                <span className="font-mono text-[11px] text-red-700">
                  {formatRecordingTime(recordingSeconds)}
                </span>
                {/* Live microphone volume bars */}
                <div className="flex items-end gap-0.5 h-3.5 pl-1" aria-label="Microphone level">
                  {[
                    { threshold: 15, h: 'h-1.5' },
                    { threshold: 30, h: 'h-2' },
                    { threshold: 50, h: 'h-2.5' },
                    { threshold: 70, h: 'h-3' },
                    { threshold: 88, h: 'h-3.5' },
                  ].map((bar, barIdx) => (
                    <span
                      key={barIdx}
                      className={`w-1 rounded-xs transition-all ${bar.h} ${
                        micLevel >= bar.threshold ? 'bg-red-600' : 'bg-red-200'
                      }`}
                    />
                  ))}
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => stopRecording(true)}
                  className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-zinc-700 bg-white border border-stone-200 rounded hover:text-red-700 cursor-pointer"
                >
                  <X className="w-3 h-3" />
                  <span>Cancel</span>
                </button>
                <button
                  type="button"
                  onClick={() => stopRecording(false)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-white bg-red-600 hover:bg-red-700 rounded cursor-pointer"
                >
                  <Square className="w-2.5 h-2.5 fill-current" />
                  <span>{autoSendVoice ? 'Stop & Ask' : 'Stop & Fill'}</span>
                </button>
              </div>
            </div>
            {livePreviewText && (
              <div className="text-[11px] text-red-900/90 bg-white/80 border border-red-200/70 rounded px-2 py-1 italic truncate">
                “{livePreviewText}”
              </div>
            )}
          </div>
        )}

        {isTranscribing && (
          <div className="flex items-center gap-2 px-2.5 py-2 rounded-md bg-[#EEF2FF] border border-[#3730A3]/20 text-xs text-[#3730A3]">
            <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
            <span className="font-medium">
              {autoSendVoice
                ? 'Transcribing your voice and asking the AI...'
                : 'Transcribing your voice into text...'}
            </span>
          </div>
        )}

        <textarea
          ref={textareaRef}
          rows={3}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              void handleSend();
            }
          }}
          placeholder={
            mode === 'error_fix'
              ? 'Paste your Playwright error message, stack trace, or tap Speak & Ask to explain the issue by voice...'
              : mode === 'deep_study'
              ? 'Type or speak any Playwright topic to study deeply (e.g., storageState auth, page.route mocking, fixtures)...'
              : "Type or click Speak & Ask to ask a Playwright doubt, paste an error log, or ask about your imported / generated test cases..."
          }
          className="w-full resize-none bg-transparent px-1.5 py-1 text-xs text-[#18181B] placeholder:text-zinc-400 focus:outline-none leading-relaxed"
        />

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-stone-100">
          <div className="flex flex-wrap items-center gap-3 text-[11px] text-zinc-500">
            <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={autoSendVoice}
                onChange={(e) => setAutoSendVoice(e.target.checked)}
                className="rounded border-stone-300 text-[#3730A3] cursor-pointer"
              />
              <span>Auto-send voice</span>
            </label>
            <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={autoSpeakReplies}
                onChange={(e) => {
                  const next = e.target.checked;
                  setAutoSpeakReplies(next);
                  if (!next) stopAudioPlayback();
                }}
                className="rounded border-stone-300 text-[#3730A3] cursor-pointer"
              />
              <span>Auto-speak reply</span>
            </label>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => (isRecording ? stopRecording(false) : void startRecording())}
              disabled={isSending || isTranscribing}
              title={
                isRecording
                  ? autoSendVoice
                    ? 'Stop recording and ask the AI'
                    : 'Stop recording and insert text'
                  : 'Speak your question using the microphone'
              }
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold rounded-md border transition-colors cursor-pointer disabled:opacity-40 whitespace-nowrap ${
                isRecording
                  ? 'bg-red-600 text-white border-red-600 hover:bg-red-700'
                  : 'bg-white text-[#18181B] border-stone-300 hover:border-[#3730A3] hover:text-[#3730A3]'
              }`}
            >
              {isTranscribing ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-[#3730A3]" />
                  <span>Transcribing...</span>
                </>
              ) : isRecording ? (
                <>
                  <Square className="w-3 h-3 fill-current" />
                  <span>{autoSendVoice ? 'Stop & Ask' : 'Stop'}</span>
                </>
              ) : (
                <>
                  <Mic className="w-3.5 h-3.5 text-[#F97316]" />
                  <span>Speak & Ask</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => void handleSend()}
              disabled={!input.trim() || isSending || isRecording || isTranscribing}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white rounded-md transition-colors cursor-pointer disabled:opacity-40 whitespace-nowrap ${
                mode === 'error_fix'
                  ? 'bg-[#F97316] hover:bg-[#EA580C]'
                  : 'bg-[#3730A3] hover:bg-[#312E81]'
              }`}
            >
              {isSending ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>{mode === 'error_fix' ? 'Diagnosing...' : 'Thinking...'}</span>
                </>
              ) : (
                <>
                  <Send className="w-3.5 h-3.5" />
                  <span>
                    {mode === 'error_fix'
                      ? 'Get Full Fix'
                      : mode === 'deep_study'
                      ? 'Study Topic'
                      : 'Ask Agent'}
                  </span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
