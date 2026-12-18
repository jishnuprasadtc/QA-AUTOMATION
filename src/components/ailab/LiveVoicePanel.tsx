import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Headphones,
  Loader2,
  Mic,
  MicOff,
  PhoneOff,
  Send,
  Volume2,
} from 'lucide-react';
import {
  buildWsUrl,
  computeRmsLevel,
  float32ToPcm16Base64,
  GaplessPcm24kPlayer,
  resampleFloat32To16k,
} from '../../lib/liveAudioUtils';

interface LiveTranscriptItem {
  id: string;
  speaker: 'user' | 'assistant';
  text: string;
}

const VOICE_OPTIONS = [
  { id: 'Zephyr', desc: 'Warm, clear (Default)' },
  { id: 'Puck', desc: 'Energetic, conversational' },
  { id: 'Kore', desc: 'Calm, articulate' },
  { id: 'Charon', desc: 'Deep, measured' },
  { id: 'Fenrir', desc: 'Crisp, direct' },
  { id: 'Aoede', desc: 'Bright, expressive' },
];

export function LiveVoicePanel() {
  const [status, setStatus] = useState<'idle' | 'connecting' | 'connected'>('idle');
  const [voice, setVoice] = useState<string>('Zephyr');
  const [systemPrompt, setSystemPrompt] = useState<string>(
    'You are a friendly Senior QA & Playwright AI voice coach. Keep spoken answers concise, practical, and natural.'
  );
  const [isMuted, setIsMuted] = useState(false);
  const [micLevel, setMicLevel] = useState(0);
  const [aiSpeaking, setAiSpeaking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [transcripts, setTranscripts] = useState<LiveTranscriptItem[]>([]);
  const [textNudge, setTextNudge] = useState('');

  // Refs used inside audio/WS callbacks to avoid stale closures
  const wsRef = useRef<WebSocket | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const inputCtxRef = useRef<AudioContext | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const playerRef = useRef<GaplessPcm24kPlayer | null>(null);
  const mutedRef = useRef<boolean>(false);
  const endRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    mutedRef.current = isMuted;
  }, [isMuted]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [transcripts]);

  const stopSession = () => {
    if (processorRef.current) {
      try {
        processorRef.current.onaudioprocess = null;
        processorRef.current.disconnect();
      } catch {
        // ignore
      }
      processorRef.current = null;
    }

    if (inputCtxRef.current) {
      if (inputCtxRef.current.state !== 'closed') {
        void inputCtxRef.current.close();
      }
      inputCtxRef.current = null;
    }

    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      mediaStreamRef.current = null;
    }

    if (playerRef.current) {
      playerRef.current.close();
      playerRef.current = null;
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

    setStatus('idle');
    setMicLevel(0);
    setAiSpeaking(false);
  };

  useEffect(() => {
    return () => stopSession();
  }, []);

  const appendTranscript = (speaker: 'user' | 'assistant', chunk: string) => {
    const clean = chunk.trim();
    if (!clean) return;
    setTranscripts((prev) => {
      const last = prev[prev.length - 1];
      if (last && last.speaker === speaker) {
        const next = [...prev];
        next[next.length - 1] = {
          ...last,
          text: `${last.text} ${clean}`.replace(/\s+/g, ' ').trim(),
        };
        return next;
      }
      return [...prev, { id: `${speaker}-${Date.now()}-${Math.random()}`, speaker, text: clean }];
    });
  };

  const startSession = async () => {
    if (status !== 'idle') return;
    setError(null);
    setStatus('connecting');
    setIsMuted(false);
    mutedRef.current = false;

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
      mediaStreamRef.current = stream;

      const player = new GaplessPcm24kPlayer();
      playerRef.current = player;

      const wsUrl = buildWsUrl('/ws/live-voice', {
        voice,
        system: systemPrompt.slice(0, 800),
      });
      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data);
          if (msg.type === 'ready') {
            setStatus('connected');
            return;
          }
          if (msg.type === 'audio' && typeof msg.audio === 'string') {
            setAiSpeaking(true);
            playerRef.current?.enqueueBase64Pcm(msg.audio);
            return;
          }
          if (msg.type === 'interrupted') {
            playerRef.current?.interrupt();
            setAiSpeaking(false);
            return;
          }
          if (msg.type === 'turnComplete') {
            setAiSpeaking(false);
            return;
          }
          if (msg.type === 'inputTranscript' && typeof msg.text === 'string') {
            appendTranscript('user', msg.text);
            return;
          }
          if (msg.type === 'outputTranscript' && typeof msg.text === 'string') {
            appendTranscript('assistant', msg.text);
            return;
          }
          if (msg.type === 'error') {
            setError(msg.message || 'Live voice error.');
            stopSession();
            return;
          }
          if (msg.type === 'closed') {
            stopSession();
          }
        } catch {
          // ignore malformed frames
        }
      };

      ws.onerror = () => {
        setError('Could not connect to the live voice WebSocket server.');
        stopSession();
      };

      ws.onclose = () => {
        if (wsRef.current === ws) {
          stopSession();
        }
      };

      // Capture 16kHz PCM audio from microphone and stream over WebSocket
      const inputCtx = new AudioContext({ sampleRate: 16000 });
      inputCtxRef.current = inputCtx;
      if (inputCtx.state === 'suspended') {
        await inputCtx.resume();
      }
      const source = inputCtx.createMediaStreamSource(stream);
      const processor = inputCtx.createScriptProcessor(4096, 1, 1);
      processorRef.current = processor;

      // Silent gain node keeps processor active without playing mic echo
      const silentGain = inputCtx.createGain();
      silentGain.gain.value = 0;

      source.connect(processor);
      processor.connect(silentGain);
      silentGain.connect(inputCtx.destination);

      processor.onaudioprocess = (e) => {
        const activeWs = wsRef.current;
        if (!activeWs || activeWs.readyState !== WebSocket.OPEN) return;
        const inputData = e.inputBuffer.getChannelData(0);
        if (mutedRef.current) {
          setMicLevel(0);
          return;
        }
        setMicLevel(computeRmsLevel(inputData));
        const pcm16k = resampleFloat32To16k(inputData, inputCtx.sampleRate);
        const base64 = float32ToPcm16Base64(pcm16k);
        activeWs.send(JSON.stringify({ audio: base64 }));
      };
    } catch (err: any) {
      setError(err?.message || 'Could not start live voice conversation.');
      stopSession();
    }
  };

  const handleSendTextNudge = () => {
    const clean = textNudge.trim();
    if (!clean || !wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) return;
    wsRef.current.send(JSON.stringify({ text: clean }));
    appendTranscript('user', clean);
    setTextNudge('');
  };

  return (
    <div className="flex flex-col h-full bg-white rounded-xl border border-stone-200 overflow-hidden">
      {/* Header */}
      <div className="px-4 py-3 border-b border-stone-200 bg-[#FAFAF9] flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-[#3730A3] text-white flex items-center justify-center shrink-0">
            <Headphones className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-sm font-semibold text-zinc-900">Live Voice Conversation</h2>
            <p className="text-[11px] text-zinc-500">
              Real-time bidirectional voice with Gemini 4 Live — interrupt anytime while speaking
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <select
            aria-label="Voice preset"
            value={voice}
            disabled={status !== 'idle'}
            onChange={(e) => setVoice(e.target.value)}
            className="text-xs font-medium bg-white border border-stone-200 rounded-md px-2.5 py-1.5 text-zinc-800 disabled:opacity-50"
          >
            {VOICE_OPTIONS.map((v) => (
              <option key={v.id} value={v.id}>
                {v.id} — {v.desc}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Voice Controls & Live Visualizer */}
      <div className="p-5 border-b border-stone-200 bg-gradient-to-b from-[#FAFAF9] to-white flex flex-col items-center gap-4">
        <div className="w-full max-w-xl">
          <label className="block text-[11px] font-semibold uppercase tracking-wide text-zinc-500 mb-1">
            Voice Coach Instructions
          </label>
          <input
            type="text"
            value={systemPrompt}
            disabled={status !== 'idle'}
            onChange={(e) => setSystemPrompt(e.target.value)}
            className="w-full text-xs bg-white border border-stone-200 rounded-lg px-3 py-2 text-zinc-800 disabled:opacity-60 focus:outline-none focus:border-[#3730A3]"
          />
        </div>

        <div className="flex flex-col items-center gap-3">
          {/* Interactive Mic Ring */}
          <div
            className={`w-24 h-24 rounded-full flex items-center justify-center transition-all duration-150 ${
              status === 'connected'
                ? aiSpeaking
                  ? 'bg-emerald-50 border-4 border-emerald-400 shadow-lg shadow-emerald-100'
                  : 'bg-indigo-50 border-4 border-[#3730A3] shadow-lg shadow-indigo-100'
                : 'bg-stone-100 border-2 border-stone-200'
            }`}
          >
            {status === 'connecting' ? (
              <Loader2 className="w-9 h-9 text-[#3730A3] animate-spin" />
            ) : status === 'connected' ? (
              aiSpeaking ? (
                <Volume2 className="w-9 h-9 text-emerald-600 animate-pulse" />
              ) : isMuted ? (
                <MicOff className="w-9 h-9 text-zinc-400" />
              ) : (
                <Mic className="w-9 h-9 text-[#3730A3]" />
              )
            ) : (
              <Headphones className="w-9 h-9 text-zinc-400" />
            )}
          </div>

          {/* Live Mic Meter Bar */}
          {status === 'connected' && (
            <div className="w-48 h-1.5 bg-stone-200 rounded-full overflow-hidden">
              <div
                className="h-full bg-[#3730A3] transition-all duration-75"
                style={{ width: `${Math.round(micLevel * 100)}%` }}
              />
            </div>
          )}

          <p className="text-xs font-medium text-zinc-600">
            {status === 'idle' && 'Click Start Live Call to speak naturally with Gemini'}
            {status === 'connecting' && 'Connecting microphone and Gemini 4 Live...'}
            {status === 'connected' &&
              (aiSpeaking
                ? 'Gemini is speaking — start talking anytime to interrupt'
                : isMuted
                ? 'Microphone muted'
                : 'Listening — speak naturally now')}
          </p>

          {/* Action Buttons */}
          <div className="flex items-center gap-2.5">
            {status === 'idle' ? (
              <button
                type="button"
                onClick={() => void startSession()}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#3730A3] text-white text-xs font-semibold hover:bg-indigo-800 cursor-pointer shadow-sm"
              >
                <Mic className="w-4 h-4" />
                Start Live Call
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => setIsMuted((prev) => !prev)}
                  className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold border cursor-pointer ${
                    isMuted
                      ? 'bg-amber-50 border-amber-300 text-amber-800'
                      : 'bg-white border-stone-200 text-zinc-700 hover:bg-stone-50'
                  }`}
                >
                  {isMuted ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                  {isMuted ? 'Unmute Mic' : 'Mute Mic'}
                </button>
                <button
                  type="button"
                  onClick={stopSession}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-red-600 text-white text-xs font-semibold hover:bg-red-700 cursor-pointer"
                >
                  <PhoneOff className="w-4 h-4" />
                  End Call
                </button>
              </>
            )}
          </div>
        </div>

        {error && (
          <div className="w-full max-w-xl rounded-lg bg-red-50 border border-red-200 px-3.5 py-2.5 text-xs text-red-700 flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}
      </div>

      {/* Live Conversation Transcript */}
      <div className="flex-1 overflow-y-auto p-4 space-y-2.5">
        {transcripts.length === 0 ? (
          <p className="text-xs text-zinc-400 text-center py-8">
            Live spoken transcripts from you and Gemini will appear here during your call.
          </p>
        ) : (
          transcripts.map((item) => (
            <div
              key={item.id}
              className={`flex ${item.speaker === 'user' ? 'justify-end' : 'justify-start'}`}
            >
              <div
                className={`max-w-[80%] rounded-xl px-3.5 py-2 text-xs leading-relaxed ${
                  item.speaker === 'user'
                    ? 'bg-[#3730A3] text-white'
                    : 'bg-[#FAFAF9] border border-stone-200 text-zinc-800'
                }`}
              >
                <span className="block text-[10px] font-semibold opacity-75 mb-0.5">
                  {item.speaker === 'user' ? 'You' : `Gemini (${voice})`}
                </span>
                {item.text}
              </div>
            </div>
          ))
        )}
        <div ref={endRef} />
      </div>

      {/* Optional Text Input During Live Call */}
      {status === 'connected' && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleSendTextNudge();
          }}
          className="px-4 py-2.5 border-t border-stone-200 bg-[#FAFAF9] flex gap-2"
        >
          <input
            type="text"
            value={textNudge}
            onChange={(e) => setTextNudge(e.target.value)}
            placeholder="Optional: type a quick prompt or error snippet into the live voice session..."
            className="flex-1 text-xs bg-white border border-stone-200 rounded-lg px-3 py-2 text-zinc-800 focus:outline-none focus:border-[#3730A3]"
          />
          <button
            type="submit"
            disabled={!textNudge.trim()}
            className="inline-flex items-center gap-1 px-3 py-2 rounded-lg bg-[#3730A3] text-white text-xs font-semibold hover:bg-indigo-800 disabled:opacity-40 cursor-pointer"
          >
            <Send className="w-3.5 h-3.5" />
            Send
          </button>
        </form>
      )}
    </div>
  );
}
