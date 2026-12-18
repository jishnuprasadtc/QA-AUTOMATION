import { useCallback, useEffect, useState } from 'react';
import {
  AudioLines,
  FileSearch,
  Globe,
  Headphones,
  History,
  MessageSquare,
  Trash2,
} from 'lucide-react';
import type { AiLabRecord, AiLabRecordKind, AiLabSubTab } from '../../types/qa';
import {
  deleteAiLabRecordInFirestore,
  loadAiLabRecordsFromFirestore,
  saveAiLabRecordInFirestore,
} from '../../lib/firestoreStore';
import { GeminiChatbotPanel } from './GeminiChatbotPanel';
import { DeepResearchPanel } from './DeepResearchPanel';
import { LiveVoicePanel } from './LiveVoicePanel';
import { AudioTranscribePanel } from './AudioTranscribePanel';
import { DocumentAnalyzerPanel } from './DocumentAnalyzerPanel';

const LOCAL_RECORDS_KEY = 'qa_ai_mentor_ailab_records_v1';

interface AILabWorkspaceProps {
  firebaseUid: string | null;
  initialTab?: AiLabSubTab;
  onSendToQAAgent?: (question: string) => void;
}

const LAB_TABS: Array<{
  id: AiLabSubTab;
  label: string;
  icon: typeof MessageSquare;
  description: string;
}> = [
  { id: 'chat', label: 'Gemini Chatbot', icon: MessageSquare, description: 'Multi-turn models' },
  { id: 'research', label: 'Deep Research', icon: Globe, description: 'Autonomous web agent' },
  { id: 'voice', label: 'Live Voice', icon: Headphones, description: 'Real-time voice call' },
  { id: 'transcribe', label: 'Transcribe Audio', icon: AudioLines, description: 'Live mic & files' },
  { id: 'docs', label: 'Analyze Docs', icon: FileSearch, description: 'PDF, DOCX, XLSX, PPTX' },
];

function readLocalRecords(): AiLabRecord[] {
  try {
    const raw = localStorage.getItem(LOCAL_RECORDS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeLocalRecords(records: AiLabRecord[]) {
  try {
    localStorage.setItem(LOCAL_RECORDS_KEY, JSON.stringify(records.slice(0, 30)));
  } catch {
    // ignore quota errors
  }
}

export function AILabWorkspace({
  firebaseUid,
  initialTab = 'chat',
  onSendToQAAgent,
}: AILabWorkspaceProps) {
  const [activeTab, setActiveTab] = useState<AiLabSubTab>(initialTab);
  const [records, setRecords] = useState<AiLabRecord[]>([]);
  const [showHistory, setShowHistory] = useState(false);
  const [loadedRecord, setLoadedRecord] = useState<AiLabRecord | null>(null);

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      if (firebaseUid) {
        try {
          const cloudRecords = await loadAiLabRecordsFromFirestore(firebaseUid);
          if (!cancelled) {
            setRecords(cloudRecords);
            writeLocalRecords(cloudRecords);
            return;
          }
        } catch {
          // Fall back cleanly to local cache if unavailable
        }
      }
      if (!cancelled) {
        setRecords(readLocalRecords());
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [firebaseUid]);

  const handleSaveRecord = useCallback(
    async (record: {
      id: string;
      kind: AiLabRecordKind;
      title: string;
      model: string;
      summary: string;
      payloadJson: string;
    }) => {
      const now = new Date().toISOString();
      const entry: AiLabRecord = {
        ...record,
        createdAt: now,
        updatedAt: now,
      };
      setRecords((prev) => {
        const filtered = prev.filter((r) => r.id !== entry.id);
        const next = [entry, ...filtered].slice(0, 40);
        writeLocalRecords(next);
        return next;
      });
      if (firebaseUid) {
        try {
          await saveAiLabRecordInFirestore(firebaseUid, record);
        } catch {
          // Already cached locally and logged via handleFirestoreError
        }
      }
    },
    [firebaseUid]
  );

  const handleDeleteRecord = async (recordId: string) => {
    setRecords((prev) => {
      const next = prev.filter((r) => r.id !== recordId);
      writeLocalRecords(next);
      return next;
    });
    if (firebaseUid) {
      try {
        await deleteAiLabRecordInFirestore(firebaseUid, recordId);
      } catch {
        // ignore
      }
    }
  };

  const handleOpenSavedRecord = (record: AiLabRecord) => {
    setLoadedRecord({ ...record });
    if (record.kind === 'chat') setActiveTab('chat');
    else if (record.kind === 'research') setActiveTab('research');
    else if (record.kind === 'doc') setActiveTab('docs');
    else if (record.kind === 'transcript') setActiveTab('transcribe');
    setShowHistory(false);
  };

  return (
    <div className="flex-1 flex flex-col min-h-0 bg-[#FAFAF9] overflow-hidden">
      {/* Sub-Navigation Bar */}
      <div className="px-4 sm:px-6 py-2.5 bg-white border-b border-stone-200 flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-1.5 overflow-x-auto">
          {LAB_TABS.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-[#3730A3] text-white shadow-xs'
                    : 'text-zinc-600 hover:bg-stone-100 hover:text-zinc-900'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={() => setShowHistory((prev) => !prev)}
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer shrink-0 ${
            showHistory
              ? 'bg-indigo-50 border-indigo-200 text-[#3730A3]'
              : 'bg-white border-stone-200 text-zinc-700 hover:bg-stone-50'
          }`}
        >
          <History className="w-3.5 h-3.5" />
          <span>Saved History ({records.length})</span>
        </button>
      </div>

      {/* Main Split Workspace */}
      <div className="flex-1 flex min-h-0 overflow-hidden p-3 sm:p-5 gap-4">
        <div className="flex-1 min-w-0 h-full">
          {activeTab === 'chat' && (
            <GeminiChatbotPanel
              onSaveRecord={handleSaveRecord}
              loadedRecord={loadedRecord?.kind === 'chat' ? loadedRecord : null}
            />
          )}
          {activeTab === 'research' && (
            <DeepResearchPanel
              onSaveRecord={handleSaveRecord}
              loadedRecord={loadedRecord?.kind === 'research' ? loadedRecord : null}
            />
          )}
          {activeTab === 'voice' && <LiveVoicePanel />}
          {activeTab === 'transcribe' && (
            <AudioTranscribePanel
              onSaveRecord={handleSaveRecord}
              onSendToQAAgent={onSendToQAAgent}
              loadedRecord={loadedRecord?.kind === 'transcript' ? loadedRecord : null}
            />
          )}
          {activeTab === 'docs' && (
            <DocumentAnalyzerPanel
              onSaveRecord={handleSaveRecord}
              loadedRecord={loadedRecord?.kind === 'doc' ? loadedRecord : null}
            />
          )}
        </div>

        {/* Saved History Sidebar */}
        {showHistory && (
          <aside className="w-72 sm:w-80 shrink-0 bg-white rounded-xl border border-stone-200 flex flex-col overflow-hidden">
            <div className="px-3.5 py-3 border-b border-stone-200 bg-[#FAFAF9] flex items-center justify-between">
              <h3 className="text-xs font-semibold text-zinc-800">Saved AI Lab Sessions</h3>
              <span className="text-[11px] text-zinc-400">{records.length} saved</span>
            </div>
            <div className="flex-1 overflow-y-auto divide-y divide-stone-100">
              {records.length === 0 ? (
                <p className="p-4 text-xs text-zinc-400 text-center">
                  Save any chatbot thread, Deep Research report, document analysis, or transcript
                  to revisit it later.
                </p>
              ) : (
                records.map((rec) => (
                  <div
                    key={rec.id}
                    className="p-3 hover:bg-[#FAFAF9] transition-colors flex items-start justify-between gap-2"
                  >
                    <button
                      type="button"
                      onClick={() => handleOpenSavedRecord(rec)}
                      className="flex-1 text-left min-w-0 cursor-pointer"
                    >
                      <span className="inline-block text-[10px] font-semibold uppercase tracking-wide text-[#3730A3] mb-0.5">
                        {rec.kind}
                      </span>
                      <p className="text-xs font-semibold text-zinc-900 truncate">{rec.title}</p>
                      <p className="text-[11px] text-zinc-500 line-clamp-2 mt-0.5">{rec.summary}</p>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDeleteRecord(rec.id)}
                      title="Delete saved record"
                      className="p-1 text-zinc-400 hover:text-red-600 cursor-pointer shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))
              )}
            </div>
          </aside>
        )}
      </div>
    </div>
  );
}
