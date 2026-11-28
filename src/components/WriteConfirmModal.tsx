import { useState } from 'react';
import { AlertTriangle, X, Loader2, Check } from 'lucide-react';
import type { WriteConfirmationPayload } from '../types/qa';

interface WriteConfirmModalProps {
  payload: WriteConfirmationPayload | null;
  onClose: () => void;
}

export function WriteConfirmModal({ payload, onClose }: WriteConfirmModalProps) {
  const [isWriting, setIsWriting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!payload) return null;

  const handleConfirm = async () => {
    setIsWriting(true);
    setError(null);
    try {
      await payload.onConfirm();
      onClose();
    } catch (err: any) {
      setError(err?.message || 'Failed to write to Google Sheets.');
    } finally {
      setIsWriting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="write-confirm-title"
    >
      <div className="w-full max-w-lg bg-white border border-slate-200 rounded-xl shadow-lg overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
            <h2
              id="write-confirm-title"
              className="font-display text-base font-semibold text-slate-900"
            >
              {payload.title}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isWriting}
            aria-label="Close confirmation dialog"
            className="p-1.5 text-slate-400 hover:text-slate-700 rounded-md transition-colors cursor-pointer disabled:opacity-40"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="px-6 py-5 space-y-4">
          <p className="text-sm text-slate-600 leading-relaxed">
            {payload.description}
          </p>

          <dl className="bg-slate-50 border border-slate-200 rounded-lg divide-y divide-slate-200 text-sm">
            <div className="px-4 py-2.5 flex items-center justify-between gap-4">
              <dt className="text-slate-500 shrink-0">Spreadsheet</dt>
              <dd className="font-medium text-slate-900 truncate">{payload.spreadsheetTitle}</dd>
            </div>
            <div className="px-4 py-2.5 flex items-center justify-between gap-4">
              <dt className="text-slate-500 shrink-0">Target Tab</dt>
              <dd className="font-mono text-xs font-medium text-slate-900 truncate">
                {payload.targetTab}
              </dd>
            </div>
            <div className="px-4 py-2.5 flex items-center justify-between gap-4">
              <dt className="text-slate-500 shrink-0">Affected Range</dt>
              <dd className="font-mono text-xs font-medium text-slate-900 tabular-nums">
                {payload.targetSummary}
              </dd>
            </div>
            <div className="px-4 py-2.5 flex items-center justify-between gap-4">
              <dt className="text-slate-500 shrink-0">Sheet Formatting</dt>
              <dd className="text-xs text-emerald-800 font-medium text-right">
                {payload.formattingSummary}
              </dd>
            </div>
          </dl>

          {payload.previewItems.length > 0 && (
            <div className="space-y-1.5">
              <p className="text-xs font-medium text-slate-500">
                Items to write ({payload.previewItems.length})
              </p>
              <ul className="max-h-36 overflow-y-auto border border-slate-200 rounded-lg divide-y divide-slate-100 text-xs text-slate-700 bg-white">
                {payload.previewItems.map((line, i) => (
                  <li key={i} className="px-3 py-2 truncate">
                    {line}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {error && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800">
              {error}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-4 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={onClose}
            disabled={isWriting}
            className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleConfirm}
            disabled={isWriting}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 transition-colors cursor-pointer disabled:opacity-60 whitespace-nowrap"
          >
            {isWriting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Writing to Sheet...</span>
              </>
            ) : (
              <>
                <Check className="w-4 h-4" />
                <span>{payload.confirmLabel}</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
