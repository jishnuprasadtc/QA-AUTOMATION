import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  AudioLines,
  Bot,
  Check,
  Copy,
  FileAudio,
  Loader2,
  Mic,
  Save,
  Square,
  Trash2,
  Upload,
} from 'lucide-react';
import type { AiLabRecord } from '../../types/qa';
import {
  buildWsUrl,
  computeRmsLevel,
  float32ToPcm16Base64,
  resampleFloat32To16k,
} from '../../lib/liveAudioUtils';

interface AudioTranscribePanelProps {
  onSaveRecord: (record: {
    id: string;
    kind: 'transcript';
    title: string;
    model: string;
    summary: string;
    payloadJson: string;
  }) => Promise<void>;
  onSendToQAAgent?: (question: string) => void;
  loadedRecord?: AiLabRecord | null;
}

const LANGUAGE_OPTIONS = [
  { code: 'auto', label: 'Auto-detect language' },
  { code: 'en-US', label: 'English (US)' },
  { code: 'en-IN', label: 'English (India)' },
  { code: 'ml-IN', label: 'Malayalam' },
  { code: 'hi-IN', label: 'Hindi' },
  { code: 'ta-IN', label: 'Tamil' },
  { code: 'es-ES', label: 'Spanish' },
  { code: 'fr-FR', label: 'French' },
  { code: 'de-DE', label: 'German' },
];

export function AudioTranscribePanel({
  onSaveRecord,
  onSendToQAAgent,
  loadedRecord,
}: AudioTranscribePanelProps) {
  const [mode, setMode] = useState<'live' | 'file'>('live');
  const [language, setLanguage] = useState('auto');

  // Live streaming state
  const [liveStatus, setLiveStatus] = useState<'idle' | 'connecting' | 'streaming'>('idle');
  const [micLevel, setMicLevel] = useState(0);
  const [finalSegments, setFinalSegments] = useState<string[]>([]);
  const [interimText, setInterimText] = useState('');

  // Uploaded file state
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [includeSummary, setIncludeSummary] = useState(true);
  const [isTranscribingFile, setIsTranscribingFile] = useState(false);
  const [fileTranscript, setFileTranscript] = useState('');
  const [fileSummary, setFileSummary] = useState('');
  const [modelUsed, setModelUsed] = useState('gemini-3.5-transcribe-live');

  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);

  const wsRef = useRef<WebSocket | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const stopLiveStreaming = () => {
    if (processorRef.current) {
      try {
        processorRef.current.onaudioprocess = null;
        processorRef.current.disconnect();
      } catch {
        // ignore
      }
      processorRef.current = null;
    }
    if (audioCtxRef.current) {
      if (audioCtxRef.current.state !== 'closed') {
        void audioCtxRef.current.close();
      }
      audioCtxRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (wsRef.current) {
      const ws = wsRef.current;
      wsRef.current = null;
      if (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING) {
        try {
          ws.close();
        } catch {
          // ignore
        }
      }
    }
    setLiveStatus('idle');
    setMicLevel(0);
    setInterimText('');
  };

  useEffect(() => {
    return () => stopLiveStreaming();
  }, []);

  useEffect(() => {
    if (!loadedRecord || loadedRecord.kind !== 'transcript') return;
    stopLiveStreaming();
    try {
      const parsed = JSON.parse(loadedRecord.payloadJson);
      setMode('file');
      setFileTranscript(parsed.transcript || '');
      setFileSummary(parsed.summary || '');
      setModelUsed(loadedRecord.model || 'gemini-3.5-transcribe');
      setError(null);
    } catch {
      // ignore malformed payload
    }
  }, [loadedRecord]);

  const startLiveStreaming = async () => {
    if (liveStatus !== 'idle') return;
    setError(null);
    setLiveStatus('connecting');
    setModelUsed('gemini-3.5-transcribe-live');

    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error('Microphone access is not supported in this browser.');
      }

      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: 1,
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      streamRef.current = stream;

      const wsUrl = buildWsUrl('/ws/live-transcribe', { lang: language });
      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data);
          if (msg.type === 'ready') {
            setLiveStatus('streaming');
            return;
          }
          if (msg.type === 'interimTranscript' && typeof msg.text === 'string') {
            setInterimText(msg.text);
            return;
          }
          if (msg.type === 'transcript' && typeof msg.text === 'string') {
            const clean = msg.text.trim();
            if (clean) {
              setFinalSegments((prev) => [...prev, clean]);
            }
            setInterimText('');
            return;
          }
          if (msg.type === 'error') {
            setError(msg.message || 'Live transcription error.');
            stopLiveStreaming();
            return;
          }
          if (msg.type === 'closed') {
            stopLiveStreaming();
          }
        } catch {
          // ignore
        }
      };

      ws.onerror = () => {
        setError('Could not connect to live transcription stream.');
        stopLiveStreaming();
      };

      ws.onclose = () => {
        if (wsRef.current === ws) {
          stopLiveStreaming();
        }
      };

      const audioCtx = new AudioContext({ sampleRate: 16000 });
      audioCtxRef.current = audioCtx;
      if (audioCtx.state === 'suspended') {
        await audioCtx.resume();
      }
      const source = audioCtx.createMediaStreamSource(stream);
      const processor = audioCtx.createScriptProcessor(4096, 1, 1);
      processorRef.current = processor;

      const silentGain = audioCtx.createGain();
      silentGain.gain.value = 0;
      source.connect(processor);
      processor.connect(silentGain);
      silentGain.connect(audioCtx.destination);

      processor.onaudioprocess = (e) => {
        const activeWs = wsRef.current;
        if (!activeWs || activeWs.readyState !== WebSocket.OPEN) return;
        const inputData = e.inputBuffer.getChannelData(0);
        setMicLevel(computeRmsLevel(inputData));
        const pcm16k = resampleFloat32To16k(inputData, audioCtx.sampleRate);
        const base64 = float32ToPcm16Base64(pcm16k);
        activeWs.send(JSON.stringify({ audio: base64 }));
      };
    } catch (err: any) {
      setError(err?.message || 'Could not start live microphone transcription.');
      stopLiveStreaming();
    }
  };

  const handleTranscribeFile = async () => {
    if (!selectedFile || isTranscribingFile) return;
    setError(null);
    setIsTranscribingFile(true);
    setFileTranscript('');
    setFileSummary('');
    setSavedNotice(false);

    try {
      const formData = new FormData();
      formData.append('audio', selectedFile);
      if (language !== 'auto') formData.append('language', language);
      formData.append('includeSummary', String(includeSummary));

      const res = await fetch('/api/ailab/audio/transcribe-file', {
        method: 'POST',
        body: formData,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || 'Audio file transcription failed.');

      setFileTranscript(data.transcript || '');
      setFileSummary(data.summary || '');
      setModelUsed(data.modelUsed || 'gemini-3.5-transcribe');
    } catch (err: any) {
      setError(err?.message || 'Failed to transcribe uploaded audio file.');
    } finally {
      setIsTranscribingFile(false);
    }
  };

  const activeTranscript =
    mode === 'live'
      ? `${finalSegments.join(' ')}${interimText ? ` ${interimText}` : ''}`.trim()
      : fileTranscript.trim();

  const handleSaveTranscript = async () => {
    if (!activeTranscript || isSaving) return;
    setIsSaving(true);
    try {
      await onSaveRecord({
        id: `tr-${Date.now()}`,
        kind: 'transcript',
        title:
          mode === 'file' && selectedFile
            ? selectedFile.name.slice(0, 140)
            : activeTranscript.slice(0, 100),
        model: modelUsed,
        summary: (fileSummary || activeTranscript).slice(0, 400),
        payloadJson: JSON.stringify({
          mode,
          language,
          transcript: activeTranscript.slice(0, 90000),
          summary: fileSummary,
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
            <AudioLines className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-sm font-semibold text-zinc-900">Audio Transcription</h2>
            <p className="text-[11px] text-zinc-500">
              Live microphone streaming (Gemini 3.5 Transcribe Live) or uploaded audio files
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-stone-200 bg-white p-0.5">
            <button
              type="button"
              onClick={() => {
                setMode('live');
                setError(null);
              }}
              className={`px-3 py-1 text-xs font-medium rounded-md cursor-pointer ${
                mode === 'live'
                  ? 'bg-[#3730A3] text-white'
                  : 'text-zinc-600 hover:text-zinc-900'
              }`}
            >
              Live Mic Stream
            </button>
            <button
              type="button"
              onClick={() => {
                stopLiveStreaming();
                setMode('file');
                setError(null);
              }}
              className={`px-3 py-1 text-xs font-medium rounded-md cursor-pointer ${
                mode === 'file'
                  ? 'bg-[#3730A3] text-white'
                  : 'text-zinc-600 hover:text-zinc-900'
              }`}
            >
              Upload Audio File
            </button>
          </div>

          <select
            aria-label="Transcription language"
            value={language}
            disabled={liveStatus !== 'idle'}
            onChange={(e) => setLanguage(e.target.value)}
            className="text-xs bg-white border border-stone-200 rounded-md px-2.5 py-1.5 text-zinc-800 disabled:opacity-50"
          >
            {LANGUAGE_OPTIONS.map((opt) => (
              <option key={opt.code} value={opt.code}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Controls Area */}
      <div className="p-4 border-b border-stone-200 bg-white space-y-3">
        {mode === 'live' ? (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              {liveStatus === 'idle' ? (
                <button
                  type="button"
                  onClick={() => void startLiveStreaming()}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#3730A3] text-white text-xs font-semibold hover:bg-indigo-800 cursor-pointer"
                >
                  <Mic className="w-4 h-4" />
                  Start Live Transcription
                </button>
              ) : (
                <button
                  type="button"
                  onClick={stopLiveStreaming}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-red-600 text-white text-xs font-semibold hover:bg-red-700 cursor-pointer"
                >
                  <Square className="w-3.5 h-3.5 fill-current" />
                  Stop Streaming
                </button>
              )}

              {liveStatus === 'connecting' && (
                <span className="inline-flex items-center gap-1.5 text-xs text-zinc-500">
                  <Loader2 className="w-3.5 h-3.5 animate-spin" /> Connecting...
                </span>
              )}

              {liveStatus === 'streaming' && (
                <div className="flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-red-500 animate-pulse" />
                  <div className="w-28 h-1.5 bg-stone-200 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-[#3730A3] transition-all duration-75"
                      style={{ width: `${Math.round(micLevel * 100)}%` }}
                    />
                  </div>
                </div>
              )}
            </div>

            {finalSegments.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setFinalSegments([]);
                  setInterimText('');
                }}
                className="inline-flex items-center gap-1 text-xs text-zinc-500 hover:text-red-600 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Clear
              </button>
            )}
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <input
                ref={fileInputRef}
                type="file"
                accept=".mp3,.wav,.webm,.m4a,.mp4,.ogg,.flac,.aac,audio/*"
                onChange={(e) => {
                  const file = e.target.files?.[0] || null;
                  setSelectedFile(file);
                  setError(null);
                }}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#FAFAF9] border border-stone-200 text-xs font-medium text-zinc-700 hover:bg-stone-100 cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" />
                {selectedFile ? selectedFile.name : 'Choose Audio File (.mp3, .wav, .m4a, .webm)'}
              </button>

              <label className="inline-flex items-center gap-1.5 text-xs text-zinc-600 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeSummary}
                  onChange={(e) => setIncludeSummary(e.target.checked)}
                  className="rounded border-stone-300 text-[#3730A3]"
                />
                Generate summary & action items
              </label>
            </div>

            <button
              type="button"
              onClick={() => void handleTranscribeFile()}
              disabled={!selectedFile || isTranscribingFile}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#3730A3] text-white text-xs font-semibold hover:bg-indigo-800 disabled:opacity-40 cursor-pointer"
            >
              {isTranscribingFile ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <FileAudio className="w-3.5 h-3.5" />
              )}
              {isTranscribingFile ? 'Transcribing...' : 'Transcribe Audio'}
            </button>
          </div>
        )}

        {error && (
          <div className="rounded-lg bg-red-50 border border-red-200 px-3.5 py-2.5 text-xs text-red-700 flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}
      </div>

      {/* Transcript Output */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {activeTranscript ? (
          <>
            <div className="rounded-xl border border-stone-200 bg-[#FAFAF9] p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-200 pb-2">
                <span className="text-xs font-semibold text-zinc-700">
                  Transcript ({modelUsed})
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      void navigator.clipboard.writeText(activeTranscript);
                      setCopied(true);
                      setTimeout(() => setCopied(false), 1800);
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-xs rounded-md bg-white border border-stone-200 text-zinc-700 hover:bg-stone-50 cursor-pointer"
                  >
                    {copied ? (
                      <Check className="w-3.5 h-3.5 text-emerald-600" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    {copied ? 'Copied' : 'Copy'}
                  </button>

                  <button
                    type="button"
                    onClick={() => void handleSaveTranscript()}
                    disabled={isSaving}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-xs rounded-md bg-white border border-stone-200 text-zinc-700 hover:bg-stone-50 cursor-pointer"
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

                  {onSendToQAAgent && (
                    <button
                      type="button"
                      onClick={() => onSendToQAAgent(activeTranscript)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-xs rounded-md bg-[#3730A3] text-white hover:bg-indigo-800 cursor-pointer"
                    >
                      <Bot className="w-3.5 h-3.5" />
                      Ask QA Agent
                    </button>
                  )}
                </div>
              </div>

              <div className="text-sm text-zinc-800 leading-relaxed whitespace-pre-wrap">
                {mode === 'live' ? (
                  <>
                    <span>{finalSegments.join(' ')}</span>
                    {interimText && (
                      <span className="text-indigo-600 italic"> {interimText}</span>
                    )}
                  </>
                ) : (
                  fileTranscript
                )}
              </div>
            </div>

            {fileSummary && (
              <div className="rounded-xl border border-indigo-100 bg-indigo-50/40 p-4 space-y-1.5">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-[#3730A3]">
                  Summary & Action Items
                </h3>
                <div className="text-xs text-zinc-800 whitespace-pre-wrap leading-relaxed">
                  {fileSummary}
                </div>
              </div>
            )}
          </>
        ) : (
          <div className="text-center py-12 space-y-2">
            <AudioLines className="w-9 h-9 text-stone-300 mx-auto" />
            <p className="text-xs text-zinc-500">
              {mode === 'live'
                ? 'Click Start Live Transcription to stream real-time speech to text.'
                : 'Select a recorded meeting, bug walk-through, or voice memo to transcribe.'}
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
