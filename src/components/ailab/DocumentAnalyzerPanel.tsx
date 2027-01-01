import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  FileSearch,
  FileText,
  Loader2,
  Save,
  Send,
  Sparkles,
  Table2,
  Upload,
} from 'lucide-react';
import type { AiLabRecord } from '../../types/qa';

interface DocAnalysisData {
  title: string;
  documentType: string;
  executiveSummary: string;
  keyPoints: string[];
  extractedFields: Array<{ label: string; value: string }>;
  tables: Array<{ title: string; headers: string[]; rows: string[][] }>;
  suggestedQuestions: string[];
}

interface DocQATurn {
  id: string;
  role: 'user' | 'model';
  text: string;
}

interface DocumentAnalyzerPanelProps {
  onSaveRecord: (record: {
    id: string;
    kind: 'doc';
    title: string;
    model: string;
    summary: string;
    payloadJson: string;
  }) => Promise<void>;
  loadedRecord?: AiLabRecord | null;
}

export function DocumentAnalyzerPanel({
  onSaveRecord,
  loadedRecord,
}: DocumentAnalyzerPanelProps) {
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [instructions, setInstructions] = useState('');
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [docSessionId, setDocSessionId] = useState<string | null>(null);
  const [fileName, setFileName] = useState<string>('');
  const [analysis, setAnalysis] = useState<DocAnalysisData | null>(null);

  const [qaHistory, setQaHistory] = useState<DocQATurn[]>([]);
  const [qaInput, setQaInput] = useState('');
  const [isAsking, setIsAsking] = useState(false);

  const [isSaving, setIsSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!loadedRecord || loadedRecord.kind !== 'doc') return;
    try {
      const parsed = JSON.parse(loadedRecord.payloadJson);
      setDocSessionId(parsed.docSessionId || null);
      setFileName(parsed.fileName || loadedRecord.title);
      setAnalysis(parsed.analysis || null);
      setQaHistory(Array.isArray(parsed.qaHistory) ? parsed.qaHistory : []);
      setError(null);
    } catch {
      // ignore malformed payload
    }
  }, [loadedRecord]);

  const handleAnalyze = async () => {
    if (!selectedFile || isAnalyzing) return;
    setError(null);
    setIsAnalyzing(true);
    setSavedNotice(false);

    try {
      const formData = new FormData();
      formData.append('file', selectedFile);
      if (instructions.trim()) {
        formData.append('instructions', instructions.trim());
      }

      const res = await fetch('/api/ailab/docs/analyze', {
        method: 'POST',
        body: formData,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || 'Document analysis failed.');

      setDocSessionId(data.docSessionId);
      setFileName(data.fileName || selectedFile.name);
      setAnalysis(data.analysis);
      setQaHistory([]);
    } catch (err: any) {
      setError(err?.message || 'Could not analyze uploaded document.');
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleAsk = async (overrideQ?: string) => {
    const q = (overrideQ ?? qaInput).trim();
    if (!q || isAsking || !analysis) return;

    const userTurn: DocQATurn = { id: `u-${Date.now()}`, role: 'user', text: q };
    const nextHistory = [...qaHistory, userTurn];
    setQaHistory(nextHistory);
    if (!overrideQ) setQaInput('');
    setIsAsking(true);
    setError(null);

    try {
      const res = await fetch('/api/ailab/docs/ask', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          docSessionId,
          question: q,
          fallbackSummary: `${analysis.title}\n${analysis.executiveSummary}\n${analysis.keyPoints.join('\n')}`,
          history: qaHistory,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || 'Could not answer question.');

      setQaHistory([
        ...nextHistory,
        { id: `m-${Date.now()}`, role: 'model', text: data.answer || '' },
      ]);
    } catch (err: any) {
      setError(err?.message || 'Document Q&A failed.');
    } finally {
      setIsAsking(false);
    }
  };

  const handleSave = async () => {
    if (!analysis || isSaving) return;
    setIsSaving(true);
    try {
      await onSaveRecord({
        id: `doc-${Date.now()}`,
        kind: 'doc',
        title: (analysis.title || fileName || 'Document Analysis').slice(0, 140),
        model: 'gemini-4-hydrogen',
        summary: analysis.executiveSummary.slice(0, 400),
        payloadJson: JSON.stringify({
          docSessionId,
          fileName,
          analysis,
          qaHistory: qaHistory.slice(-20),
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
            <FileSearch className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-sm font-semibold text-zinc-900">Analyze Docs & Files</h2>
            <p className="text-[11px] text-zinc-500">
              Upload PDF, Word (.docx), Excel (.xlsx), or PowerPoint (.pptx) for structured
              extraction & grounded Q&A
            </p>
          </div>
        </div>

        {analysis && (
          <button
            type="button"
            onClick={() => void handleSave()}
            disabled={isSaving}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md bg-white border border-stone-200 text-zinc-700 hover:bg-stone-50 cursor-pointer"
          >
            {isSaving ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : savedNotice ? (
              <Check className="w-3.5 h-3.5 text-emerald-600" />
            ) : (
              <Save className="w-3.5 h-3.5" />
            )}
            {savedNotice ? 'Saved' : 'Save Analysis'}
          </button>
        )}
      </div>

      {/* Upload Bar */}
      <div className="p-4 border-b border-stone-200 bg-white space-y-2.5">
        <div className="flex flex-col sm:flex-row gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept=".pdf,.docx,.xlsx,.pptx,.csv,.txt,.md"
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
            className="inline-flex items-center justify-center gap-2 px-3.5 py-2 rounded-lg bg-[#FAFAF9] border border-dashed border-stone-300 hover:border-[#3730A3] text-xs font-medium text-zinc-700 cursor-pointer shrink-0"
          >
            <Upload className="w-4 h-4 text-[#3730A3]" />
            {selectedFile
              ? `${selectedFile.name} (${(selectedFile.size / 1024).toFixed(0)} KB)`
              : 'Upload PDF, DOCX, XLSX, PPTX'}
          </button>

          <input
            type="text"
            value={instructions}
            onChange={(e) => setInstructions(e.target.value)}
            placeholder="Optional focus (e.g., Extract QA acceptance criteria, requirements, and risk areas)"
            className="flex-1 text-xs bg-[#FAFAF9] border border-stone-200 rounded-lg px-3 py-2 text-zinc-800 focus:outline-none focus:border-[#3730A3]"
          />

          <button
            type="button"
            onClick={() => void handleAnalyze()}
            disabled={!selectedFile || isAnalyzing}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-[#3730A3] text-white text-xs font-semibold hover:bg-indigo-800 disabled:opacity-40 cursor-pointer whitespace-nowrap"
          >
            {isAnalyzing ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Sparkles className="w-3.5 h-3.5" />
            )}
            {isAnalyzing ? 'Analyzing...' : 'Analyze Document'}
          </button>
        </div>

        {error && (
          <div className="rounded-lg bg-red-50 border border-red-200 px-3.5 py-2.5 text-xs text-red-700 flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}
      </div>

      {/* Results & Grounded Q&A */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {!analysis ? (
          <div className="text-center py-12 space-y-2">
            <FileText className="w-9 h-9 text-stone-300 mx-auto" />
            <p className="text-xs text-zinc-500">
              Upload a specification PDF, Word PRD, Excel test matrix, or PowerPoint deck to
              summarize, extract data, and ask grounded questions.
            </p>
          </div>
        ) : (
          <>
            {/* Executive Summary */}
            <div className="rounded-xl border border-stone-200 bg-[#FAFAF9] p-4 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-zinc-900">{analysis.title}</h3>
                <span className="text-[11px] font-medium px-2 py-0.5 rounded bg-indigo-50 text-[#3730A3]">
                  {analysis.documentType}
                </span>
              </div>
              <p className="text-xs text-zinc-700 leading-relaxed whitespace-pre-wrap">
                {analysis.executiveSummary}
              </p>
            </div>

            {/* Key Takeaways & Extracted Structured Fields */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {analysis.keyPoints.length > 0 && (
                <div className="rounded-xl border border-stone-200 bg-white p-4 space-y-2">
                  <h4 className="text-xs font-semibold uppercase tracking-wide text-zinc-600">
                    Key Points
                  </h4>
                  <ul className="space-y-1.5 text-xs text-zinc-700 list-disc pl-4">
                    {analysis.keyPoints.map((pt, idx) => (
                      <li key={idx} className="leading-relaxed">
                        {pt}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {analysis.extractedFields.length > 0 && (
                <div className="rounded-xl border border-stone-200 bg-white p-4 space-y-2">
                  <h4 className="text-xs font-semibold uppercase tracking-wide text-zinc-600">
                    Extracted Structured Data
                  </h4>
                  <dl className="divide-y divide-stone-100 text-xs">
                    {analysis.extractedFields.map((field, idx) => (
                      <div key={idx} className="py-1.5 flex justify-between gap-3">
                        <dt className="font-medium text-zinc-500">{field.label}</dt>
                        <dd className="text-zinc-900 text-right font-medium">{field.value}</dd>
                      </div>
                    ))}
                  </dl>
                </div>
              )}
            </div>

            {/* Extracted Tables */}
            {analysis.tables.length > 0 && (
              <div className="space-y-3">
                {analysis.tables.map((tbl, tIdx) => (
                  <div
                    key={tIdx}
                    className="rounded-xl border border-stone-200 bg-white overflow-hidden"
                  >
                    <div className="px-4 py-2 bg-[#FAFAF9] border-b border-stone-200 flex items-center gap-2 text-xs font-semibold text-zinc-700">
                      <Table2 className="w-3.5 h-3.5 text-[#3730A3]" />
                      {tbl.title || `Extracted Table ${tIdx + 1}`}
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs text-left">
                        <thead className="bg-stone-50 text-zinc-600 border-b border-stone-200">
                          <tr>
                            {(tbl.headers || []).map((h, hi) => (
                              <th key={hi} className="px-3 py-2 font-semibold whitespace-nowrap">
                                {h}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-stone-100">
                          {(tbl.rows || []).slice(0, 20).map((row, ri) => (
                            <tr key={ri} className="hover:bg-stone-50/50">
                              {(row || []).map((cell, ci) => (
                                <td key={ci} className="px-3 py-2 text-zinc-700">
                                  {cell}
                                </td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Grounded Q&A */}
            <div className="rounded-xl border border-stone-200 bg-white p-4 space-y-3">
              <h4 className="text-xs font-semibold uppercase tracking-wide text-zinc-600">
                Ask Grounded Questions About This File
              </h4>

              {analysis.suggestedQuestions.length > 0 && qaHistory.length === 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {analysis.suggestedQuestions.map((sq, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => void handleAsk(sq)}
                      className="text-[11px] px-2.5 py-1 rounded-md bg-[#FAFAF9] border border-stone-200 text-zinc-700 hover:border-indigo-300 hover:text-[#3730A3] cursor-pointer"
                    >
                      {sq}
                    </button>
                  ))}
                </div>
              )}

              {qaHistory.length > 0 && (
                <div className="space-y-2.5 max-h-64 overflow-y-auto pr-1">
                  {qaHistory.map((turn) => (
                    <div
                      key={turn.id}
                      className={`rounded-lg px-3 py-2 text-xs leading-relaxed whitespace-pre-wrap ${
                        turn.role === 'user'
                          ? 'bg-indigo-50 text-[#3730A3] font-medium'
                          : 'bg-[#FAFAF9] border border-stone-200 text-zinc-800'
                      }`}
                    >
                      {turn.text}
                    </div>
                  ))}
                </div>
              )}

              <div className="flex gap-2">
                <input
                  type="text"
                  value={qaInput}
                  onChange={(e) => setQaInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') void handleAsk();
                  }}
                  placeholder={`Ask anything grounded in ${fileName || 'this document'}...`}
                  className="flex-1 text-xs bg-[#FAFAF9] border border-stone-200 rounded-lg px-3 py-2 text-zinc-800 focus:outline-none focus:border-[#3730A3]"
                />
                <button
                  type="button"
                  onClick={() => void handleAsk()}
                  disabled={isAsking || !qaInput.trim()}
                  className="inline-flex items-center gap-1 px-3.5 py-2 rounded-lg bg-[#3730A3] text-white text-xs font-semibold hover:bg-indigo-800 disabled:opacity-40 cursor-pointer"
                >
                  {isAsking ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Send className="w-3.5 h-3.5" />
                  )}
                  Ask
                </button>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
