import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Loader2,
  Mail,
  X,
} from 'lucide-react';
import type { RedmineAlertEmailResult, RedmineIssue } from '../types/qa';

interface PendingAlertModalProps {
  isOpen: boolean;
  pendingIssues: RedmineIssue[];
  alertEmail: string;
  autoEmailEnabled: boolean;
  smtpConfigured: boolean;
  lastAlertSentAt: string | null;
  onSendAlertEmail: () => Promise<RedmineAlertEmailResult>;
  onGoToRedmine: () => void;
  onClose: () => void;
}

export function PendingAlertModal({
  isOpen,
  pendingIssues,
  alertEmail,
  autoEmailEnabled,
  smtpConfigured,
  lastAlertSentAt,
  onSendAlertEmail,
  onGoToRedmine,
  onClose,
}: PendingAlertModalProps) {
  const [isSending, setIsSending] = useState(false);
  const [emailResult, setEmailResult] = useState<RedmineAlertEmailResult | null>(null);
  const [sendError, setSendError] = useState<string | null>(null);
  const [copiedBody, setCopiedBody] = useState(false);

  useEffect(() => {
    if (!isOpen) {
      setEmailResult(null);
      setSendError(null);
      setCopiedBody(false);
    }
  }, [isOpen]);

  if (!isOpen || pendingIssues.length === 0) return null;

  const handleSend = async () => {
    setIsSending(true);
    setSendError(null);
    try {
      const res = await onSendAlertEmail();
      setEmailResult(res);
    } catch (err: any) {
      setSendError(err?.message || 'Could not prepare pending alert email.');
    } finally {
      setIsSending(false);
    }
  };

  const handleCopyBody = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedBody(true);
      setTimeout(() => setCopiedBody(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/45 p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pending-alert-title"
    >
      <div className="w-full max-w-xl max-h-[90dvh] flex flex-col bg-white border border-stone-200 rounded-xl shadow-lg overflow-hidden">
        {/* Header */}
        <div className="px-4 sm:px-6 py-3.5 sm:py-4 border-b border-stone-200 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <AlertTriangle className="w-4 h-4 text-[#F59E0B] shrink-0" />
            <h2
              id="pending-alert-title"
              className="font-display text-sm sm:text-base font-semibold text-[#18181B] truncate"
            >
              Pending Redmine Alert ({pendingIssues.length})
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close pending alert dialog"
            className="min-h-[36px] min-w-[36px] sm:min-h-0 sm:min-w-0 p-1.5 inline-flex items-center justify-center text-zinc-400 hover:text-[#18181B] rounded-md cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="px-4 sm:px-6 py-4 sm:py-5 space-y-4 flex-1 overflow-y-auto">
          <div className="space-y-2.5">
            <div className="text-sm text-zinc-700 leading-relaxed">
              Your dashboard has{' '}
              <strong className="font-semibold text-[#18181B]">
                {pendingIssues.length} pending Redmine testing{' '}
                {pendingIssues.length === 1 ? 'case' : 'cases'}
              </strong>
              . Alert recipient:{' '}
              <span className="font-mono text-xs font-semibold text-[#3730A3]">{alertEmail}</span>.
            </div>

            <div className="p-2.5 rounded-lg bg-[#FFF7ED] border border-[#F97316]/30 text-xs text-[#18181B] flex flex-wrap items-center gap-1.5">
              <span className="font-semibold text-[#F97316]">Pending Issue Numbers:</span>
              <span className="font-mono font-semibold text-[#3730A3]">
                {pendingIssues.map((item) => item.issueKey).join(', ')}
              </span>
            </div>

            {autoEmailEnabled && !smtpConfigured && (
              <p className="text-[11px] text-zinc-500 leading-relaxed">
                For silent background auto-mail, add{' '}
                <span className="font-mono text-[#18181B]">SMTP_HOST</span>,{' '}
                <span className="font-mono text-[#18181B]">SMTP_USER</span>, and{' '}
                <span className="font-mono text-[#18181B]">SMTP_PASS</span> in Settings → Secrets.
                You can also send right now using the button below.
              </p>
            )}
          </div>

          {/* Pending Issues List */}
          <ul className="border border-stone-200 rounded-lg divide-y divide-stone-100 max-h-56 overflow-y-auto bg-[#FAFAF9]">
            {pendingIssues.map((item) => (
              <li
                key={item.id}
                className="px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs"
              >
                <div className="min-w-0 flex-1 space-y-0.5">
                  <div className="flex items-center gap-2 text-zinc-500">
                    <span className="font-mono font-semibold text-[#3730A3]">
                      {item.issueKey}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="text-[#F59E0B] font-semibold">Pending</span>
                    <span aria-hidden="true">·</span>
                    <span>{item.priority}</span>
                  </div>
                  <p className="font-medium text-[#18181B] truncate">{item.title}</p>
                </div>

                <div className="flex items-center gap-2.5 shrink-0">
                  <span className="font-mono font-semibold tabular-nums text-[#F59E0B]">
                    {item.percentage}%
                  </span>
                  <a
                    href={item.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    title={`Open ${item.url}`}
                    className="p-1 text-[#3730A3] hover:bg-[#EEF2FF] rounded"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                </div>
              </li>
            ))}
          </ul>

          {/* Email Send Result / Gmail Direct Send */}
          {emailResult && (
            <div
              className={`p-3.5 rounded-lg border text-xs space-y-2.5 ${
                emailResult.sentViaServer
                  ? 'bg-[#10B981]/10 border-[#10B981]/30 text-[#18181B]'
                  : 'bg-[#FFF7ED] border-[#F97316]/30 text-[#18181B]'
              }`}
            >
              <div className="flex items-start gap-2">
                {emailResult.sentViaServer ? (
                  <CheckCircle2 className="w-4 h-4 text-[#10B981] shrink-0 mt-0.5" />
                ) : (
                  <Mail className="w-4 h-4 text-[#F97316] shrink-0 mt-0.5" />
                )}
                <p className="leading-relaxed">{emailResult.message}</p>
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-1">
                <a
                  href={emailResult.gmailComposeUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#F97316] rounded-md hover:bg-[#EA580C] transition-colors whitespace-nowrap"
                >
                  <Mail className="w-3.5 h-3.5" />
                  <span>Open in Gmail ({emailResult.recipient})</span>
                  <ExternalLink className="w-3 h-3" />
                </a>

                <a
                  href={emailResult.mailtoUrl}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#18181B] bg-white border border-stone-200 rounded-md hover:bg-[#FAFAF9] transition-colors whitespace-nowrap"
                >
                  <span>Default Mail App</span>
                </a>

                <button
                  type="button"
                  onClick={() => void handleCopyBody(emailResult.textBody)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#3730A3] bg-white border border-stone-200 rounded-md hover:bg-[#EEF2FF] transition-colors cursor-pointer whitespace-nowrap"
                >
                  {copiedBody ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-[#10B981]" />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>Copy Report</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          )}

          {sendError && (
            <div className="p-3 rounded-lg bg-[#EF4444]/10 border border-[#EF4444]/30 text-xs text-[#EF4444]">
              {sendError}
            </div>
          )}

          {lastAlertSentAt && !emailResult && (
            <p className="text-[11px] text-zinc-500 font-mono tabular-nums">
              Last server alert sent: {new Date(lastAlertSentAt).toLocaleString()}
            </p>
          )}
        </div>

        {/* Footer */}
        <div className="px-4 sm:px-6 py-3.5 sm:py-4 bg-[#FAFAF9] border-t border-stone-200 flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-2.5 shrink-0">
          <div className="flex items-center justify-between sm:justify-start gap-2">
            <button
              type="button"
              onClick={() => {
                onClose();
                onGoToRedmine();
              }}
              className="flex-1 sm:flex-initial px-3.5 py-2.5 sm:py-2 text-xs font-semibold text-[#3730A3] bg-white border border-stone-200 rounded-lg hover:bg-[#EEF2FF] transition-colors cursor-pointer whitespace-nowrap"
            >
              Open Redmine Tracker
            </button>

            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2.5 sm:py-2 text-xs font-medium text-zinc-600 hover:text-[#18181B] cursor-pointer whitespace-nowrap"
            >
              Dismiss
            </button>
          </div>

          <button
            type="button"
            disabled={isSending}
            onClick={() => void handleSend()}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-2.5 sm:py-2 min-h-[42px] sm:min-h-0 text-xs font-semibold text-white bg-[#F97316] rounded-lg hover:bg-[#EA580C] transition-colors cursor-pointer disabled:opacity-50"
          >
            {isSending ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                <span>Sending Alert...</span>
              </>
            ) : (
              <>
                <Mail className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">Send Mail to {alertEmail}</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
