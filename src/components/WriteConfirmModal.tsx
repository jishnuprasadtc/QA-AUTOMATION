import { useEffect, useState } from 'react';
import { AlertTriangle, X, Loader2, Check, RefreshCw } from 'lucide-react';
import type { WriteConfirmationPayload } from '../types/qa';
import { WorkspaceAuthError } from '../lib/googleWorkspace';

interface WriteConfirmModalProps {
  payload: WriteConfirmationPayload | null;
  onClose: () => void;
  hasGoogleSheetsAccess?: boolean;
  onReconnect?: (forceConsent?: boolean) => Promise<boolean>;
  isReconnecting?: boolean;
}

export function WriteConfirmModal({
  payload,
  onClose,
  hasGoogleSheetsAccess = true,
  onReconnect,
  isReconnecting = false,
}: WriteConfirmModalProps) {
  const [isWriting, setIsWriting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isAuthError, setIsAuthError] = useState(false);
  const [needsConsentPrompt, setNeedsConsentPrompt] = useState(false);

  useEffect(() => {
    setError(null);
    setIsAuthError(false);
    setNeedsConsentPrompt(false);
    setIsWriting(false);
  }, [payload]);

  if (!payload) return null;

  const runWrite = async () => {
    setIsWriting(true);
    setError(null);
    setIsAuthError(false);
    try {
      await payload.onConfirm();
      onClose();
    } catch (err: any) {
      const msg = err?.message || 'Failed to write to Google Sheets.';
      const looksLikeAuth =
        err instanceof WorkspaceAuthError ||
        /session expired|sign in again|reconnect google|missing google sheets permission/i.test(msg);
      const isPermissionScopeError =
        (err instanceof WorkspaceAuthError && err.status === 403) ||
        /missing google sheets permission|insufficient|scope/i.test(msg);
      setIsAuthError(looksLikeAuth);
      setNeedsConsentPrompt(isPermissionScopeError);
      setError(msg);
    } finally {
      setIsWriting(false);
    }
  };

  const handleConfirm = async () => {
    if (!hasGoogleSheetsAccess && onReconnect) {
      setError(null);
      setIsAuthError(false);
      const connected = await onReconnect(false);
      if (!connected) {
        return;
      }
    }
    await runWrite();
  };

  const handleReconnectClick = async () => {
    if (!onReconnect) return;
    const ok = await onReconnect(needsConsentPrompt || true);
    if (ok) {
      setError(null);
      setIsAuthError(false);
      setNeedsConsentPrompt(false);
      await runWrite();
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="write-confirm-title"
    >
      <div className="w-full max-w-lg max-h-[90dvh] flex flex-col bg-white border border-slate-200 rounded-xl shadow-lg overflow-hidden">
        {/* Header */}
        <div className="px-4 sm:px-6 py-3.5 sm:py-4 border-b border-stone-200 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <AlertTriangle className="w-4 h-4 text-[#F59E0B] shrink-0" />
            <h2
              id="write-confirm-title"
              className="font-display text-sm sm:text-base font-semibold text-[#18181B] truncate"
            >
              {payload.title}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isWriting || isReconnecting}
            aria-label="Close confirmation dialog"
            className="min-h-[36px] min-w-[36px] sm:min-h-0 sm:min-w-0 p-1.5 inline-flex items-center justify-center text-zinc-400 hover:text-[#18181B] rounded-md transition-colors cursor-pointer disabled:opacity-40 shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="px-4 sm:px-6 py-4 sm:py-5 space-y-4 flex-1 overflow-y-auto">
          <p className="text-sm text-zinc-600 leading-relaxed">
            {payload.description}
          </p>

          <dl className="bg-[#FAFAF9] border border-stone-200 rounded-lg divide-y divide-stone-200 text-sm">
            <div className="px-4 py-2.5 flex items-center justify-between gap-4">
              <dt className="text-zinc-500 shrink-0">Spreadsheet</dt>
              <dd className="font-medium text-[#18181B] truncate">{payload.spreadsheetTitle}</dd>
            </div>
            <div className="px-4 py-2.5 flex items-center justify-between gap-4">
              <dt className="text-zinc-500 shrink-0">Target Tab</dt>
              <dd className="font-mono text-xs font-medium text-[#18181B] truncate">
                {payload.targetTab}
              </dd>
            </div>
            <div className="px-4 py-2.5 flex items-center justify-between gap-4">
              <dt className="text-zinc-500 shrink-0">Affected Range</dt>
              <dd className="font-mono text-xs font-medium text-[#18181B] tabular-nums">
                {payload.targetSummary}
              </dd>
            </div>
            <div className="px-4 py-2.5 flex items-center justify-between gap-4">
              <dt className="text-zinc-500 shrink-0">Sheet Formatting</dt>
              <dd className="text-xs text-[#3730A3] font-medium text-right">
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
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800 space-y-2.5">
              <p className="leading-relaxed">{error}</p>
              {isAuthError && onReconnect && (
                <div className="flex items-center justify-between gap-2 pt-1 border-t border-red-200/70">
                  <span className="text-[11px] text-red-700">
                    Your staged test cases are safe. Reconnect and click save again.
                  </span>
                  <button
                    type="button"
                    onClick={() => void handleReconnectClick()}
                    disabled={isReconnecting || isWriting}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#3730A3] rounded-md hover:bg-[#312E81] transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${isReconnecting ? 'animate-spin' : ''}`} />
                    <span>{isReconnecting ? 'Reconnecting...' : 'Reconnect Google'}</span>
                  </button>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-4 sm:px-6 py-3.5 sm:py-4 bg-[#FAFAF9] border-t border-stone-200 flex items-center justify-end gap-2.5 sm:gap-3 shrink-0">
          <button
            type="button"
            onClick={onClose}
            disabled={isWriting || isReconnecting}
            className="px-4 py-2.5 sm:py-2 text-xs sm:text-sm font-medium text-zinc-700 bg-white border border-stone-200 rounded-lg hover:bg-[#FAFAF9] transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => void handleConfirm()}
            disabled={isWriting || isReconnecting}
            className="inline-flex items-center gap-2 px-4 py-2.5 sm:py-2 text-xs sm:text-sm font-semibold text-white bg-[#3730A3] rounded-lg hover:bg-[#312E81] transition-colors cursor-pointer disabled:opacity-60 whitespace-nowrap"
          >
            {isReconnecting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Connecting Google...</span>
              </>
            ) : isWriting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Writing to Sheet...</span>
              </>
            ) : (
              <>
                <Check className="w-4 h-4" />
                <span>
                  {!hasGoogleSheetsAccess && onReconnect
                    ? `Connect Google & ${payload.confirmLabel}`
                    : payload.confirmLabel}
                </span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
