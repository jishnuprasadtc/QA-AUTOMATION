import { useEffect, useState } from 'react';
import { X, Wand2, Loader2, Send, AlertCircle } from 'lucide-react';
import type { ActualResultDraft } from '../types/qa';

interface ActualResultModalProps {
  draft: ActualResultDraft | null;
  sheetTitle: string | null;
  onChange: (patch: Partial<ActualResultDraft>) => void;
  onPolishWithAI: () => Promise<void>;
  onSaveToSheet: () => void;
  onClose: () => void;
}

const STATUS_CHOICES = ['Pass', 'Fail', 'Blocked', 'Untested'];

export function ActualResultModal({
  draft,
  sheetTitle,
  onChange,
  onPolishWithAI,
  onSaveToSheet,
  onClose,
}: ActualResultModalProps) {
  const [isPolishing, setIsPolishing] = useState(false);
  const [polishError, setPolishError] = useState<string | null>(null);

  useEffect(() => {
    setPolishError(null);
    setIsPolishing(false);
  }, [draft?.rowIndex, draft?.targetA1]);

  if (!draft) return null;

  const handlePolish = async () => {
    setIsPolishing(true);
    setPolishError(null);
    try {
      await onPolishWithAI();
    } catch (err: any) {
      setPolishError(err?.message || 'Could not polish Actual Result.');
    } finally {
      setIsPolishing(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-slate-900/40 p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="actual-result-modal-title"
    >
      <div className="w-full max-w-xl max-h-[90dvh] flex flex-col bg-white border border-slate-200 rounded-xl shadow-lg overflow-hidden">
        {/* Header */}
        <div className="px-4 sm:px-6 py-3.5 sm:py-4 border-b border-slate-200 flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <h2
              id="actual-result-modal-title"
              className="font-display text-sm sm:text-base font-semibold text-slate-900"
            >
              Enter or Correct Actual Result
            </h2>
            <p className="text-xs text-slate-500 font-mono tabular-nums mt-0.5 truncate">
              Row {draft.rowIndex} · {draft.testId || 'No ID'} · Target {sheetTitle}!{draft.targetA1}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close actual result editor"
            className="min-h-[36px] min-w-[36px] sm:min-h-0 sm:min-w-0 p-1.5 inline-flex items-center justify-center text-slate-400 hover:text-slate-700 rounded-md cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="px-4 sm:px-6 py-4 sm:py-5 space-y-4 flex-1 overflow-y-auto">
          {/* Context summary */}
          <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg space-y-2 text-xs">
            <div>
              <span className="font-medium text-slate-500">Description: </span>
              <span className="text-slate-800">{draft.description || '(Empty)'}</span>
            </div>
            <div>
              <span className="font-medium text-slate-500">Expected Result (should perform): </span>
              <span className="text-slate-800">{draft.expectedResult || '(Empty)'}</span>
            </div>
          </div>

          {/* Editable Actual Result */}
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label
                htmlFor="modal-actual-result"
                className="text-xs font-semibold text-slate-800"
              >
                Actual Result — what it currently performs ({draft.targetA1})
              </label>
              <button
                type="button"
                disabled={!draft.editedActualResult.trim() || isPolishing}
                onClick={() => void handlePolish()}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors cursor-pointer disabled:opacity-40 whitespace-nowrap"
              >
                {isPolishing ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Correcting...</span>
                  </>
                ) : (
                  <>
                    <Wand2 className="w-3.5 h-3.5 text-[#F97316]" />
                    <span>Correct & Polish with AI</span>
                  </>
                )}
              </button>
            </div>

            <textarea
              id="modal-actual-result"
              rows={5}
              value={draft.editedActualResult}
              onChange={(e) => onChange({ editedActualResult: e.target.value })}
              placeholder="Describe what the system currently performs when you run this test (e.g., Currently, clicking Save returns HTTP 500 and shows no validation error)..."
              className="w-full p-3 text-xs bg-white border border-stone-200 rounded-lg text-[#18181B] placeholder:text-zinc-400 focus:outline-none focus:border-[#3730A3] leading-relaxed"
            />

            {draft.correctionNote && (
              <p className="text-[11px] text-[#18181B] bg-[#FFF7ED] border border-[#F97316]/30 rounded px-2.5 py-1.5">
                {draft.correctionNote}
              </p>
            )}

            {polishError && (
              <div className="flex items-start gap-2 p-2.5 rounded-md bg-red-50 border border-red-200 text-xs text-red-800">
                <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-red-600" />
                <span>{polishError}</span>
              </div>
            )}
          </div>

          {/* Optional Status Sync */}
          {draft.statusColIndex !== null && draft.statusA1 && (
            <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg flex flex-wrap items-center justify-between gap-3">
              <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={draft.updateStatusToo}
                  onChange={(e) => onChange({ updateStatusToo: e.target.checked })}
                  className="rounded border-slate-300 text-slate-900 cursor-pointer"
                />
                <span>
                  Also update Status cell{' '}
                  <span className="font-mono text-slate-900">{draft.statusA1}</span>
                </span>
              </label>

              <div className="flex items-center gap-1 p-0.5 bg-slate-200/80 rounded-md">
                {STATUS_CHOICES.map((st) => (
                  <button
                    key={st}
                    type="button"
                    disabled={!draft.updateStatusToo}
                    onClick={() => onChange({ editedStatus: st })}
                    className={`px-2.5 py-1 text-xs font-medium rounded transition-colors cursor-pointer disabled:opacity-40 ${
                      draft.editedStatus === st
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {st}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-4 sm:px-6 py-3.5 sm:py-4 bg-[#FAFAF9] border-t border-stone-200 flex items-center justify-end gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2.5 sm:py-2 text-xs font-medium text-zinc-700 bg-white border border-stone-200 rounded-md hover:bg-[#FAFAF9] cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onSaveToSheet}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 sm:py-2 text-xs font-semibold text-white bg-[#3730A3] rounded-md hover:bg-[#312E81] transition-colors cursor-pointer whitespace-nowrap"
          >
            <Send className="w-3.5 h-3.5" />
            <span>Save to {draft.targetA1}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
