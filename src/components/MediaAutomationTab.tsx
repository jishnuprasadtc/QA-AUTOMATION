import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  Bot,
  Check,
  Copy,
  Download,
  FileArchive,
  FileCode2,
  FileSpreadsheet,
  FileText,
  Film,
  Image as ImageIcon,
  Loader2,
  Plus,
  RefreshCw,
  Save,
  Send,
  Terminal,
  Trash2,
  Upload,
  Wand2,
  X,
} from 'lucide-react';
import type {
  FutureAutomationItem,
  MediaQAAnalysisResult,
  SavedMediaUploadEntry,
  StagedStoryTestCase,
} from '../types/qa';
import { exportStoryCasesToCsv, exportStoryCasesToPdf } from '../lib/exportUtils';

interface AttachedMediaItem {
  id: string;
  file: File;
  previewUrl: string | null;
  kind: 'image' | 'video' | 'pdf' | 'excel' | 'zip';
}

interface MediaAutomationTabProps {
  activeSheetTitle: string | null;
  defaultIdPrefix: string;
  defaultStartNumber: number;
  mediaResult: MediaQAAnalysisResult | null;
  isMediaLoading: boolean;
  mediaError: string | null;
  isRegeneratingSpec: boolean;
  savedSpecPath: string | null;
  onAnalyzeMedia: (params: {
    files: File[];
    moduleName: string;
    targetUrl: string;
    notes: string;
    idPrefix: string;
    startNumber: number;
  }) => void;
  onUpdateMediaCase: (localId: string, patch: Partial<StagedStoryTestCase>) => void;
  onRemoveMediaCase: (localId: string) => void;
  onAddBlankMediaCase: () => void;
  onToggleAllMediaCases: (selected: boolean) => void;
  onCommitMediaCases: (
    destination: 'active' | 'new_tab' | 'new_sheet',
    customTabTitle: string,
    newSpreadsheetTitle?: string
  ) => void;
  onPolishMediaActualResult: (tc: StagedStoryTestCase) => Promise<void>;
  onUpdatePlaywrightSpec: (code: string, fileName?: string) => void;
  onRegeneratePlaywright: (params: { moduleName: string; targetUrl: string }) => void;
  onSavePlaywrightSpec: (fileName: string, code: string) => Promise<void>;
  uploadedMediaHistory?: SavedMediaUploadEntry[];
  activeMediaUploadId?: string | null;
  onSelectSavedUpload?: (entry: SavedMediaUploadEntry) => void;
  onDeleteSavedUpload?: (id: string) => void;
  onOpenPlaywrightDocs?: () => void;
  onOpenSidebar?: () => void;
  onAskAgentAboutCase?: (prompt: string) => void;
}

const PLATFORM_FUTURE_SCOPE: FutureAutomationItem[] = [
  {
    phase: 'Phase 1',
    title: 'Page Object Model & Reusable Fixtures',
    detail: 'Extract repeated screen selectors and login helpers into tests/pages/*.js so UI edits only need a single update.',
    playwrightFeature: 'test.extend() fixtures',
  },
  {
    phase: 'Phase 2',
    title: 'Visual Regression & Layout Snapshots',
    detail: 'Catch unintended CSS shifts, broken alignment, and responsive regressions automatically against baseline screenshots.',
    playwrightFeature: 'expect(page).toHaveScreenshot()',
  },
  {
    phase: 'Phase 3',
    title: 'API Interception & Deterministic Mocking',
    detail: 'Stub error responses (HTTP 500, timeouts, empty datasets) to verify negative test cases without brittle backend data.',
    playwrightFeature: 'page.route() + request context',
  },
  {
    phase: 'Phase 4',
    title: 'Authenticated Session Reuse',
    detail: 'Log in once during global setup and share signed-in cookies/tokens across parallel workers for faster test runs.',
    playwrightFeature: 'storageState + setup project',
  },
  {
    phase: 'Phase 5',
    title: 'Cross-Browser, Mobile & CI/CD Pipeline',
    detail: 'Run Chromium, Firefox, WebKit, and Pixel 7 suites automatically on every pull request with HTML traces and failure videos.',
    playwrightFeature: 'playwright.config.js projects + CI HTML report',
  },
];

function formatFileSize(bytes: number): string {
  if (bytes < 1024 * 1024) {
    return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function CheckStatusLabel({ status }: { status: 'pass' | 'warning' | 'issue' }) {
  if (status === 'pass') {
    return <span className="text-[11px] font-semibold text-[#10B981]">Pass</span>;
  }
  if (status === 'issue') {
    return <span className="text-[11px] font-semibold text-[#EF4444]">Issue</span>;
  }
  return <span className="text-[11px] font-semibold text-[#F59E0B]">Warning</span>;
}

export function MediaAutomationTab({
  activeSheetTitle,
  defaultIdPrefix,
  defaultStartNumber,
  mediaResult,
  isMediaLoading,
  mediaError,
  isRegeneratingSpec,
  savedSpecPath,
  onAnalyzeMedia,
  onUpdateMediaCase,
  onRemoveMediaCase,
  onAddBlankMediaCase,
  onToggleAllMediaCases,
  onCommitMediaCases,
  onPolishMediaActualResult,
  onUpdatePlaywrightSpec,
  onRegeneratePlaywright,
  onSavePlaywrightSpec,
  uploadedMediaHistory = [],
  activeMediaUploadId = null,
  onSelectSavedUpload,
  onDeleteSavedUpload,
  onOpenPlaywrightDocs,
  onOpenSidebar,
  onAskAgentAboutCase,
}: MediaAutomationTabProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [attachments, setAttachments] = useState<AttachedMediaItem[]>([]);
  const [attachmentNotice, setAttachmentNotice] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const [moduleName, setModuleName] = useState('');
  const [targetUrl, setTargetUrl] = useState('http://localhost:3000');
  const [notes, setNotes] = useState('');
  const [destination, setDestination] = useState<'active' | 'new_tab' | 'new_sheet'>('active');
  const [newTabTitle, setNewTabTitle] = useState('Media_QA_Test_Cases');
  const [newSheetTitle, setNewSheetTitle] = useState('');

  const effectiveDestination: 'active' | 'new_tab' | 'new_sheet' = activeSheetTitle
    ? destination
    : 'new_sheet';

  const [activeSubView, setActiveSubView] = useState<'checks' | 'cases' | 'playwright'>('checks');
  const [polishingLocalId, setPolishingLocalId] = useState<string | null>(null);
  const [copiedSpec, setCopiedSpec] = useState(false);
  const [isSavingSpec, setIsSavingSpec] = useState(false);

  // Clean up object URLs on unmount
  const attachmentsRef = useRef<AttachedMediaItem[]>([]);
  attachmentsRef.current = attachments;
  useEffect(() => {
    return () => {
      for (const item of attachmentsRef.current) {
        if (item.previewUrl) URL.revokeObjectURL(item.previewUrl);
      }
    };
  }, []);

  const addFiles = (incoming: FileList | File[]) => {
    setAttachmentNotice(null);
    const list = Array.from(incoming);
    if (list.length === 0) return;

    const acceptedMediaTypes = new Set([
      'image/png',
      'image/jpeg',
      'image/jpg',
      'image/webp',
      'image/gif',
      'video/mp4',
      'video/webm',
      'video/quicktime',
    ]);
    const acceptedZipTypes = new Set([
      'application/zip',
      'application/x-zip-compressed',
      'multipart/x-zip',
    ]);
    const acceptedExcelTypes = new Set([
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'application/vnd.ms-excel',
      'text/csv',
      'application/csv',
    ]);

    const nextItems: AttachedMediaItem[] = [];
    const errors: string[] = [];

    for (const file of list) {
      if (attachments.length + nextItems.length >= 5) {
        errors.push('Maximum 5 files can be attached at once.');
        break;
      }
      const mime = (file.type || '').toLowerCase();
      const lowerName = file.name.toLowerCase();
      const isZip = acceptedZipTypes.has(mime) || lowerName.endsWith('.zip');
      const isPdf = mime === 'application/pdf' || lowerName.endsWith('.pdf');
      const isExcel =
        acceptedExcelTypes.has(mime) ||
        lowerName.endsWith('.xlsx') ||
        lowerName.endsWith('.xls') ||
        lowerName.endsWith('.csv');
      const isMedia = acceptedMediaTypes.has(mime);

      if (!isMedia && !isZip && !isPdf && !isExcel) {
        errors.push(
          `"${file.name}" skipped (use PDF, Excel/CSV, PNG, JPG, WEBP, GIF, MP4, WEBM, MOV, or ZIP).`
        );
        continue;
      }
      const maxBytes = isZip ? 40 * 1024 * 1024 : 25 * 1024 * 1024;
      if (file.size > maxBytes) {
        errors.push(`"${file.name}" exceeds the ${isZip ? '40 MB ZIP' : '25 MB file'} limit.`);
        continue;
      }
      const kind: AttachedMediaItem['kind'] = isZip
        ? 'zip'
        : isPdf
        ? 'pdf'
        : isExcel
        ? 'excel'
        : mime.startsWith('video/')
        ? 'video'
        : 'image';
      nextItems.push({
        id: `media-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        file,
        previewUrl: isMedia ? URL.createObjectURL(file) : null,
        kind,
      });
    }

    if (nextItems.length > 0) {
      setAttachments((prev) => [...prev, ...nextItems]);
    }
    if (errors.length > 0) {
      setAttachmentNotice(errors.join(' '));
    }
  };

  const removeAttachment = (id: string) => {
    setAttachments((prev) => {
      const target = prev.find((item) => item.id === id);
      if (target?.previewUrl) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((item) => item.id !== id);
    });
  };

  const handleAnalyzeSubmit = () => {
    if (attachments.length === 0 || isMediaLoading) return;
    onAnalyzeMedia({
      files: attachments.map((a) => a.file),
      moduleName: moduleName.trim(),
      targetUrl: targetUrl.trim(),
      notes: notes.trim(),
      idPrefix: defaultIdPrefix,
      startNumber: defaultStartNumber,
    });
  };

  const handleCopySpec = () => {
    if (!mediaResult?.playwrightSpec) return;
    navigator.clipboard.writeText(mediaResult.playwrightSpec).catch(() => {});
    setCopiedSpec(true);
    setTimeout(() => setCopiedSpec(false), 1800);
  };

  const handleDownloadSpec = () => {
    if (!mediaResult?.playwrightSpec) return;
    const stem = mediaResult.suggestedFileName || 'media-qa-flow';
    const blob = new Blob([mediaResult.playwrightSpec], { type: 'text/javascript;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${stem}.spec.js`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleSaveSpec = async () => {
    if (!mediaResult?.playwrightSpec.trim()) return;
    setIsSavingSpec(true);
    try {
      await onSavePlaywrightSpec(
        mediaResult.suggestedFileName || 'media-qa-flow',
        mediaResult.playwrightSpec
      );
    } finally {
      setIsSavingSpec(false);
    }
  };

  const handlePolishInline = async (tc: StagedStoryTestCase) => {
    if (!tc.actual_result.trim()) return;
    setPolishingLocalId(tc.localId);
    try {
      await onPolishMediaActualResult(tc);
    } finally {
      setPolishingLocalId((prev) => (prev === tc.localId ? null : prev));
    }
  };

  const checks = Array.isArray(mediaResult?.checks)
    ? mediaResult.checks.filter((c) => Boolean(c && typeof c === 'object'))
    : [];
  const passCount = checks.filter((c) => c?.status === 'pass').length;
  const warningCount = checks.filter((c) => c?.status === 'warning').length;
  const issueCount = checks.filter((c) => c?.status === 'issue').length;

  const mediaCases = mediaResult?.testCases || [];
  const selectedCount = mediaCases.filter((tc) => tc.selected).length;
  const roadmapItems =
    mediaResult?.futureScope && mediaResult.futureScope.length > 0
      ? mediaResult.futureScope
      : PLATFORM_FUTURE_SCOPE;

  return (
    <div className="space-y-5">
      <div>
        <h2 className="font-display text-base font-semibold text-slate-900">
          PDF, Excel, Screenshot, Video & ZIP QA + Playwright JS
        </h2>
        <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
          Upload PDFs, Excel/CSV spreadsheets, screenshots, screen recordings, or ZIP bundles to inspect QA checks, create executable test cases, and generate runnable Playwright + JavaScript specs.
        </p>
      </div>

      {/* Attachment Dropzone */}
      <div className="space-y-3 border border-slate-200 rounded-lg p-4 bg-slate-50/70">
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setIsDragging(false);
            if (e.dataTransfer.files?.length) {
              addFiles(e.dataTransfer.files);
            }
          }}
          className={`border border-dashed rounded-lg p-4 text-center transition-colors ${
            isDragging
              ? 'border-slate-900 bg-white'
              : 'border-slate-300 bg-white hover:border-slate-400'
          }`}
        >
          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept=".pdf,.xlsx,.xls,.csv,application/pdf,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel,text/csv,image/png,image/jpeg,image/webp,image/gif,video/mp4,video/webm,video/quicktime,application/zip,application/x-zip-compressed,.zip"
            onChange={(e) => {
              if (e.target.files?.length) {
                addFiles(e.target.files);
              }
              e.target.value = '';
            }}
            className="hidden"
          />
          <div className="flex flex-col items-center gap-1.5">
            <Upload className="w-5 h-5 text-slate-500" />
            <div className="text-xs font-medium text-slate-800">
              Drop PDF, Excel/CSV, screenshots, videos, or a ZIP archive here
            </div>
            <p className="text-[11px] text-slate-500">
              PDF, XLSX, XLS, CSV, PNG, JPG, WEBP, GIF, MP4, WEBM, MOV, or ZIP · Up to 5 files (25 MB / 40 MB ZIP)
            </p>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="mt-1.5 inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-800 bg-slate-100 border border-slate-200 rounded-md hover:bg-slate-200/70 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Upload PDF, Excel, Media or ZIP</span>
            </button>
          </div>
        </div>

        {attachmentNotice && (
          <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded px-2.5 py-1.5">
            {attachmentNotice}
          </p>
        )}

        {/* Attached Media Previews */}
        {attachments.length > 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {attachments.map((item) => (
              <div
                key={item.id}
                className="border border-slate-200 rounded-md bg-white overflow-hidden flex flex-col"
              >
                <div className="relative h-28 bg-slate-100 flex items-center justify-center overflow-hidden">
                  {item.kind === 'image' && item.previewUrl ? (
                    <img
                      src={item.previewUrl}
                      alt={item.file.name}
                      className="w-full h-full object-contain"
                    />
                  ) : item.kind === 'video' && item.previewUrl ? (
                    <video
                      src={item.previewUrl}
                      controls
                      muted
                      className="w-full h-full object-contain bg-slate-950"
                    />
                  ) : item.kind === 'pdf' ? (
                    <div className="flex flex-col items-center justify-center gap-1 px-3 text-center">
                      <FileText className="w-7 h-7 text-[#EF4444]" />
                      <span className="text-[11px] font-medium text-slate-700">
                        PDF Document
                      </span>
                      <span className="text-[10px] text-slate-500">
                        Extracts requirements, tables & UI flows
                      </span>
                    </div>
                  ) : item.kind === 'excel' ? (
                    <div className="flex flex-col items-center justify-center gap-1 px-3 text-center">
                      <FileSpreadsheet className="w-7 h-7 text-[#10B981]" />
                      <span className="text-[11px] font-medium text-slate-700">
                        Excel / CSV Spreadsheet
                      </span>
                      <span className="text-[10px] text-slate-500">
                        Reads all tabs, headers & test rows
                      </span>
                    </div>
                  ) : (
                    <div className="flex flex-col items-center justify-center gap-1 px-3 text-center">
                      <FileArchive className="w-7 h-7 text-slate-500" />
                      <span className="text-[11px] font-medium text-slate-700">
                        ZIP QA Bundle
                      </span>
                      <span className="text-[10px] text-slate-500">
                        Unpacks PDFs, Excel, media & logs
                      </span>
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={() => removeAttachment(item.id)}
                    aria-label={`Remove ${item.file.name}`}
                    className="absolute top-1.5 right-1.5 p-1 rounded bg-white/90 text-slate-600 hover:text-red-600 border border-slate-200 cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
                <div className="px-2.5 py-1.5 flex items-center justify-between gap-2 text-[11px] border-t border-slate-100">
                  <div className="flex items-center gap-1.5 min-w-0">
                    {item.kind === 'pdf' ? (
                      <FileText className="w-3.5 h-3.5 text-[#EF4444] shrink-0" />
                    ) : item.kind === 'excel' ? (
                      <FileSpreadsheet className="w-3.5 h-3.5 text-[#10B981] shrink-0" />
                    ) : item.kind === 'zip' ? (
                      <FileArchive className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                    ) : item.kind === 'video' ? (
                      <Film className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                    ) : (
                      <ImageIcon className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                    )}
                    <span className="truncate text-slate-800 font-medium">{item.file.name}</span>
                  </div>
                  <span className="font-mono text-slate-500 tabular-nums shrink-0">
                    {formatFileSize(item.file.size)}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Context Metadata */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <div>
            <label htmlFor="media-module-name" className="block text-xs font-medium text-slate-700 mb-1">
              Module / Screen Name
            </label>
            <input
              id="media-module-name"
              type="text"
              value={moduleName}
              onChange={(e) => setModuleName(e.target.value)}
              placeholder="e.g. Student Fee Checkout"
              className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-md text-slate-900 focus:outline-none focus:border-slate-400"
            />
          </div>
          <div>
            <label htmlFor="media-target-url" className="block text-xs font-medium text-slate-700 mb-1">
              Target App URL (Playwright)
            </label>
            <input
              id="media-target-url"
              type="url"
              value={targetUrl}
              onChange={(e) => setTargetUrl(e.target.value)}
              placeholder="http://localhost:3000/login"
              className="w-full px-2.5 py-1.5 text-xs font-mono bg-white border border-slate-200 rounded-md text-slate-900 focus:outline-none focus:border-slate-400"
            />
          </div>
        </div>

        <div>
          <label htmlFor="media-qa-notes" className="block text-xs font-medium text-slate-700 mb-1">
            Focus Notes <span className="text-slate-400 font-normal">(optional)</span>
          </label>
          <textarea
            id="media-qa-notes"
            rows={2}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Describe what to verify or any suspected bug shown in the video/screenshot..."
            className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-md text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-slate-400 leading-relaxed"
          />
        </div>

        <button
          type="button"
          onClick={handleAnalyzeSubmit}
          disabled={attachments.length === 0 || isMediaLoading}
          className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#3730A3] rounded-md hover:bg-[#312E81] transition-colors cursor-pointer disabled:opacity-40 whitespace-nowrap"
        >
          {isMediaLoading ? (
            <>
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              <span>Analyzing Media, Checks & Playwright Spec...</span>
            </>
          ) : (
            <>
              <Wand2 className="w-3.5 h-3.5" />
              <span>
                Analyze {attachments.length > 0 ? `${attachments.length} File${attachments.length === 1 ? '' : 's'}` : 'Media'} & Create Checks + Test Cases
              </span>
            </>
          )}
        </button>
      </div>

      {/* Saved Uploaded Media History (persisted per user across logout & refresh) */}
      {uploadedMediaHistory.length > 0 && (
        <div className="border border-stone-200 rounded-lg bg-white divide-y divide-stone-100">
          <div className="px-3.5 py-2.5 flex items-center justify-between gap-2 bg-[#FAFAF9] rounded-t-lg">
            <span className="font-display text-xs font-semibold text-[#18181B]">
              Saved Uploaded Media ({uploadedMediaHistory.length})
            </span>
            <span className="text-[11px] text-zinc-500">
              Saved to your account
            </span>
          </div>
          <div className="divide-y divide-stone-100 max-h-52 overflow-y-auto">
            {uploadedMediaHistory.map((entry) => {
              const isCurrent = activeMediaUploadId === entry.id;
              const fileNames = entry.files.map((f) => f.name).join(', ');
              return (
                <div
                  key={entry.id}
                  className={`px-3.5 py-2.5 flex items-center justify-between gap-2.5 text-xs ${
                    isCurrent ? 'bg-[#EEF2FF]/60' : 'hover:bg-[#FAFAF9]'
                  }`}
                >
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="font-semibold text-[#18181B] truncate">
                        {entry.moduleName || 'Uploaded Media QA'}
                      </span>
                      {isCurrent && (
                        <span className="text-[10px] font-semibold text-[#3730A3] shrink-0">
                          · Active
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-zinc-600 truncate" title={fileNames}>
                      {fileNames || 'Uploaded evidence'}
                    </p>
                    <p className="text-[10px] font-mono text-zinc-500 tabular-nums">
                      {entry.result.checks.length} checks · {entry.result.testCases.length} cases ·{' '}
                      {new Date(entry.uploadedAt).toLocaleDateString(undefined, {
                        month: 'short',
                        day: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {onSelectSavedUpload && (
                      <button
                        type="button"
                        onClick={() => {
                          setModuleName(entry.moduleName);
                          setTargetUrl(entry.targetUrl || 'http://localhost:3000');
                          setNotes(entry.notes || '');
                          onSelectSavedUpload(entry);
                        }}
                        className={`px-2.5 py-1 text-[11px] font-semibold rounded-md transition-colors cursor-pointer ${
                          isCurrent
                            ? 'bg-[#3730A3] text-white'
                            : 'bg-[#EEF2FF] text-[#3730A3] hover:bg-[#3730A3] hover:text-white'
                        }`}
                      >
                        {isCurrent ? 'Loaded' : 'Open'}
                      </button>
                    )}
                    {onDeleteSavedUpload && (
                      <button
                        type="button"
                        onClick={() => onDeleteSavedUpload(entry.id)}
                        title="Remove saved upload"
                        aria-label={`Remove saved upload ${entry.moduleName}`}
                        className="p-1 text-zinc-400 hover:text-[#EF4444] rounded cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {mediaError && (
        <div className="flex items-start gap-2 p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
          <span>{mediaError}</span>
        </div>
      )}

      {isMediaLoading && (
        <div className="space-y-3 py-2">
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-24 bg-slate-100 rounded-lg animate-pulse" />
          ))}
        </div>
      )}

      {/* Analyzed Output: Checks, Staged Test Cases, and Playwright + JS Suite */}
      {!isMediaLoading && mediaResult && (
        <div className="space-y-4">
          {/* Plain-English Media Summary + Check Totals */}
          <div className="border border-slate-200 rounded-lg bg-white overflow-hidden">
            <div className="grid grid-cols-3 divide-x divide-slate-200 bg-slate-50/70">
              <div className="px-3.5 py-2.5">
                <div className="text-[11px] font-medium text-slate-500">Checks passed</div>
                <div className="mt-0.5 font-mono text-lg font-semibold tabular-nums text-emerald-700">
                  {passCount}
                </div>
              </div>
              <div className="px-3.5 py-2.5">
                <div className="text-[11px] font-medium text-slate-500">Warnings</div>
                <div className="mt-0.5 font-mono text-lg font-semibold tabular-nums text-amber-700">
                  {warningCount}
                </div>
              </div>
              <div className="px-3.5 py-2.5">
                <div className="text-[11px] font-medium text-slate-500">Issues found</div>
                <div className="mt-0.5 font-mono text-lg font-semibold tabular-nums text-red-700">
                  {issueCount}
                </div>
              </div>
            </div>
            {mediaResult.mediaSummary && (
              <div className="px-4 py-3 border-t border-slate-200 text-xs text-slate-700 leading-relaxed space-y-1.5">
                <p>{mediaResult.mediaSummary}</p>
                {mediaResult.analyzedFiles && mediaResult.analyzedFiles.length > 0 && (
                  <p className="text-[11px] font-mono text-slate-500">
                    Analyzed ({mediaResult.analyzedFiles.length}): {mediaResult.analyzedFiles.join(' · ')}
                  </p>
                )}
              </div>
            )}
          </div>

          {/* Sub-View Switcher */}
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {(
              [
                ['checks', `QA Checks (${checks.length})`],
                ['cases', `Test Cases (${mediaCases.length})`],
                ['playwright', 'Playwright + JS'],
              ] as Array<['checks' | 'cases' | 'playwright', string]>
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setActiveSubView(id)}
                className={`flex-1 px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  activeSubView === id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {/* SUB-VIEW 1: UI & FUNCTIONAL CHECKS */}
          {activeSubView === 'checks' && (
            <div className="space-y-2.5">
              {checks.map((chk) => (
                <div
                  key={chk.id}
                  className="border border-slate-200 rounded-lg p-3.5 bg-white space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-[11px] text-slate-500 min-w-0">
                      <span className="font-mono text-slate-700 shrink-0">{chk.id}</span>
                      <span aria-hidden="true">·</span>
                      <span className="truncate">{chk.category}</span>
                    </div>
                    <CheckStatusLabel
                      status={
                        chk?.status === 'pass' || chk?.status === 'issue' ? chk.status : 'warning'
                      }
                    />
                  </div>
                  <div className="text-xs font-semibold text-slate-900">{chk.title}</div>
                  <p className="text-xs text-slate-700 leading-relaxed">{chk.finding}</p>
                  {chk.recommendation && (
                    <p className="text-[11px] text-[#18181B] bg-[#FFF7ED] border border-[#F97316]/30 rounded px-2.5 py-1.5">
                      <span className="font-semibold text-[#F97316]">Recommendation: </span>
                      {chk.recommendation}
                    </p>
                  )}
                </div>
              ))}
            </div>
          )}

          {/* SUB-VIEW 2: GENERATED TEST CASES STAGING */}
          {activeSubView === 'cases' && (
            <div className="space-y-3.5">
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5 text-xs text-slate-600">
                    <span className="font-mono tabular-nums">
                      {selectedCount} of {mediaCases.length} selected
                    </span>
                    <button
                      type="button"
                      onClick={() => onToggleAllMediaCases(selectedCount < mediaCases.length)}
                      className="text-[11px] font-medium text-emerald-700 hover:text-emerald-900 cursor-pointer whitespace-nowrap"
                    >
                      {selectedCount < mediaCases.length ? 'Select all' : 'Deselect all'}
                    </button>
                  </div>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <button
                      type="button"
                      onClick={() => {
                        const chosen = mediaCases.filter((tc) => tc.selected);
                        const list = chosen.length > 0 ? chosen : mediaCases;
                        exportStoryCasesToCsv(list, `${moduleName || 'media_qa'}_test_cases`);
                      }}
                      className="inline-flex items-center gap-1 px-2 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <Download className="w-3.5 h-3.5 text-slate-500" />
                      <span>CSV</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const chosen = mediaCases.filter((tc) => tc.selected);
                        const list = chosen.length > 0 ? chosen : mediaCases;
                        exportStoryCasesToPdf(
                          list,
                          moduleName ? `${moduleName} — Media QA Test Cases` : 'Media QA Test Cases',
                          mediaResult.mediaSummary,
                          `${moduleName || 'media_qa'}_test_cases`
                        );
                      }}
                      className="inline-flex items-center gap-1 px-2 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <FileText className="w-3.5 h-3.5 text-slate-500" />
                      <span>PDF</span>
                    </button>
                    <button
                      type="button"
                      onClick={onAddBlankMediaCase}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Add</span>
                    </button>
                    <button
                      type="button"
                      disabled={selectedCount === 0}
                      onClick={() =>
                        onCommitMediaCases(
                          effectiveDestination,
                          newTabTitle,
                          newSheetTitle.trim() ||
                            (moduleName.trim()
                              ? `${moduleName.trim()} — Media QA Cases`
                              : 'Media QA Test Cases')
                        )
                      }
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#3730A3] rounded-md hover:bg-[#312E81] transition-colors cursor-pointer disabled:opacity-40 whitespace-nowrap shrink-0"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>
                        {effectiveDestination === 'new_sheet'
                          ? `Create Sheet & Save ${selectedCount}`
                          : `Save ${selectedCount} to Sheet`}
                      </span>
                    </button>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-slate-200/80 text-xs">
                  <span className="text-slate-500">Destination:</span>
                  <label
                    className={`inline-flex items-center gap-1.5 ${
                      activeSheetTitle ? 'text-slate-700 cursor-pointer' : 'text-slate-400 cursor-not-allowed'
                    }`}
                  >
                    <input
                      type="radio"
                      name="media-destination"
                      disabled={!activeSheetTitle}
                      checked={effectiveDestination === 'active'}
                      onChange={() => setDestination('active')}
                      className="text-slate-900 cursor-pointer disabled:cursor-not-allowed"
                    />
                    <span>Active tab ({activeSheetTitle || 'none'})</span>
                  </label>
                  <label
                    className={`inline-flex items-center gap-1.5 ${
                      activeSheetTitle ? 'text-slate-700 cursor-pointer' : 'text-slate-400 cursor-not-allowed'
                    }`}
                  >
                    <input
                      type="radio"
                      name="media-destination"
                      disabled={!activeSheetTitle}
                      checked={effectiveDestination === 'new_tab'}
                      onChange={() => setDestination('new_tab')}
                      className="text-slate-900 cursor-pointer disabled:cursor-not-allowed"
                    />
                    <span>Custom tab</span>
                  </label>
                  <label className="inline-flex items-center gap-1.5 text-slate-700 cursor-pointer">
                    <input
                      type="radio"
                      name="media-destination"
                      checked={effectiveDestination === 'new_sheet'}
                      onChange={() => setDestination('new_sheet')}
                      className="text-slate-900 cursor-pointer"
                    />
                    <span>New Google Sheet</span>
                  </label>
                </div>

                {effectiveDestination === 'new_sheet' && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <div className="flex items-center gap-2">
                      <label htmlFor="media-new-sheet-name" className="text-xs text-slate-600 whitespace-nowrap">
                        Sheet name:
                      </label>
                      <input
                        id="media-new-sheet-name"
                        type="text"
                        value={newSheetTitle}
                        onChange={(e) => setNewSheetTitle(e.target.value)}
                        placeholder={
                          moduleName.trim()
                            ? `${moduleName.trim()} — Media QA Cases`
                            : 'Media QA Test Cases'
                        }
                        className="flex-1 min-w-0 px-2.5 py-1 text-xs bg-white border border-slate-200 rounded text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-slate-400"
                      />
                    </div>
                    <div className="flex items-center gap-2">
                      <label htmlFor="media-tab-name" className="text-xs text-slate-600 whitespace-nowrap">
                        Tab name:
                      </label>
                      <input
                        id="media-tab-name"
                        type="text"
                        value={newTabTitle}
                        onChange={(e) => setNewTabTitle(e.target.value)}
                        className="flex-1 min-w-0 px-2.5 py-1 text-xs font-mono bg-white border border-slate-200 rounded text-slate-900 focus:outline-none focus:border-slate-400"
                      />
                    </div>
                  </div>
                )}

                {effectiveDestination === 'new_tab' && (
                  <div className="flex items-center gap-2">
                    <label htmlFor="media-tab-name" className="text-xs text-slate-600 whitespace-nowrap">
                      Tab name:
                    </label>
                    <input
                      id="media-tab-name"
                      type="text"
                      value={newTabTitle}
                      onChange={(e) => setNewTabTitle(e.target.value)}
                      className="flex-1 px-2.5 py-1 text-xs font-mono bg-white border border-slate-200 rounded text-slate-900 focus:outline-none focus:border-slate-400"
                    />
                  </div>
                )}

                {!activeSheetTitle && (
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-200/80 text-[11px] text-slate-600">
                    <span>
                      No existing spreadsheet selected — saving will create a new Google Sheet in your Drive.
                    </span>
                    {onOpenSidebar && (
                      <button
                        type="button"
                        onClick={onOpenSidebar}
                        className="text-emerald-700 hover:text-emerald-900 font-medium cursor-pointer whitespace-nowrap"
                      >
                        Or pick an existing sheet
                      </button>
                    )}
                  </div>
                )}
              </div>

              <div className="space-y-3">
                {mediaCases.map((tc) => (
                  <div
                    key={tc.localId}
                    className={`border rounded-lg p-3.5 space-y-2.5 transition-colors ${
                      tc.selected
                        ? 'border-slate-200 bg-white'
                        : 'border-slate-200/70 bg-slate-50/70 opacity-65'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <input
                          type="checkbox"
                          checked={tc.selected}
                          onChange={(e) =>
                            onUpdateMediaCase(tc.localId, { selected: e.target.checked })
                          }
                          className="rounded border-slate-300 text-slate-900 cursor-pointer"
                        />
                        <input
                          type="text"
                          value={tc.test_id}
                          onChange={(e) =>
                            onUpdateMediaCase(tc.localId, { test_id: e.target.value })
                          }
                          aria-label="Test ID"
                          className="w-24 px-2 py-1 text-xs font-mono font-semibold bg-slate-50 border border-slate-200 rounded text-slate-900"
                        />
                        <span className="text-[11px] text-slate-500 truncate">
                          {tc.category} · {tc.priority}
                        </span>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        {onAskAgentAboutCase && (
                          <button
                            type="button"
                            onClick={() =>
                              onAskAgentAboutCase(
                                `I have a doubt about generated test case ${tc.test_id || 'this media test case'} ("${tc.description}"): please explain the steps, test data, expected result, and suggest any improvements or Playwright automation tips.`
                              )
                            }
                            title={`Ask AI a doubt about ${tc.test_id || 'this test case'}`}
                            className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold text-[#3730A3] bg-[#EEF2FF] border border-[#3730A3]/20 rounded hover:bg-[#3730A3]/15 cursor-pointer"
                          >
                            <Bot className="w-3 h-3 text-[#F97316]" />
                            <span>Ask AI</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onRemoveMediaCase(tc.localId)}
                          title="Remove test case"
                          className="p-1 text-slate-400 hover:text-red-600 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-2 text-xs">
                      <input
                        type="text"
                        value={tc.description}
                        onChange={(e) =>
                          onUpdateMediaCase(tc.localId, { description: e.target.value })
                        }
                        placeholder="Verify that ..."
                        className="w-full px-2.5 py-1.5 text-xs font-medium bg-white border border-slate-200 rounded text-slate-900"
                      />
                      <textarea
                        rows={3}
                        value={tc.procedure}
                        onChange={(e) =>
                          onUpdateMediaCase(tc.localId, { procedure: e.target.value })
                        }
                        placeholder="1. Step one..."
                        className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded text-slate-700 leading-relaxed"
                      />
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <textarea
                          rows={2}
                          value={tc.test_data}
                          onChange={(e) =>
                            onUpdateMediaCase(tc.localId, { test_data: e.target.value })
                          }
                          placeholder="Test Data"
                          className="w-full px-2.5 py-1.5 text-xs font-mono bg-slate-50 border border-slate-200 rounded text-slate-800"
                        />
                        <textarea
                          rows={2}
                          value={tc.expected_result}
                          onChange={(e) =>
                            onUpdateMediaCase(tc.localId, { expected_result: e.target.value })
                          }
                          placeholder="Expected Result (what it should perform, e.g. System should...)"
                          className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded text-slate-800"
                        />
                      </div>
                      <div className="space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-medium text-slate-600">
                            Actual Result (what it currently performs)
                          </span>
                          <button
                            type="button"
                            disabled={!tc.actual_result.trim() || polishingLocalId === tc.localId}
                            onClick={() => void handlePolishInline(tc)}
                            className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700 hover:text-emerald-900 cursor-pointer disabled:opacity-40"
                          >
                            {polishingLocalId === tc.localId ? (
                              <>
                                <Loader2 className="w-3 h-3 animate-spin" />
                                <span>Correcting...</span>
                              </>
                            ) : (
                              <>
                                <Wand2 className="w-3 h-3" />
                                <span>Correct with AI</span>
                              </>
                            )}
                          </button>
                        </div>
                        <textarea
                          rows={2}
                          value={tc.actual_result}
                          onChange={(e) =>
                            onUpdateMediaCase(tc.localId, { actual_result: e.target.value })
                          }
                          placeholder="Enter what the system currently performs when executed..."
                          className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded text-slate-800 placeholder:text-slate-400"
                        />
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* SUB-VIEW 3: PLAYWRIGHT + JS AUTOMATION SCRIPT */}
          {activeSubView === 'playwright' && (
            <div className="space-y-3.5">
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <FileCode2 className="w-4 h-4 text-slate-600 shrink-0" />
                    <input
                      type="text"
                      value={mediaResult.suggestedFileName}
                      onChange={(e) =>
                        onUpdatePlaywrightSpec(mediaResult.playwrightSpec, e.target.value)
                      }
                      aria-label="Playwright spec filename"
                      className="w-44 px-2 py-1 text-xs font-mono bg-white border border-slate-200 rounded text-slate-900"
                    />
                    <span className="text-xs font-mono text-slate-500">.spec.js</span>
                  </div>

                  <div className="flex items-center gap-1.5 flex-wrap">
                    <button
                      type="button"
                      disabled={mediaCases.length === 0 || isRegeneratingSpec}
                      onClick={() =>
                        onRegeneratePlaywright({
                          moduleName: moduleName.trim() || 'Media QA Flow',
                          targetUrl: targetUrl.trim() || 'http://localhost:3000',
                        })
                      }
                      className="inline-flex items-center gap-1 px-2 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 cursor-pointer disabled:opacity-40 whitespace-nowrap shrink-0"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${isRegeneratingSpec ? 'animate-spin' : ''}`} />
                      <span>Sync from Cases</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleCopySpec}
                      className="inline-flex items-center gap-1 px-2 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 cursor-pointer whitespace-nowrap shrink-0"
                    >
                      {copiedSpec ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-700" />
                          <span>Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5 text-slate-500" />
                          <span>Copy JS</span>
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={handleDownloadSpec}
                      className="inline-flex items-center gap-1 px-2 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <Download className="w-3.5 h-3.5 text-slate-500" />
                      <span>.spec.js</span>
                    </button>
                    <button
                      type="button"
                      disabled={!mediaResult.playwrightSpec.trim() || isSavingSpec}
                      onClick={() => void handleSaveSpec()}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#3730A3] rounded-md hover:bg-[#312E81] cursor-pointer disabled:opacity-40 whitespace-nowrap shrink-0"
                    >
                      {isSavingSpec ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Save className="w-3.5 h-3.5" />
                      )}
                      <span>Save to tests/</span>
                    </button>
                  </div>
                </div>

                {savedSpecPath && (
                  <div className="text-[11px] font-mono text-[#18181B] bg-[#10B981]/10 border border-[#10B981]/30 rounded px-2.5 py-1.5">
                    Saved: {savedSpecPath} · Run with: npx playwright test {savedSpecPath}
                  </div>
                )}
              </div>

              <textarea
                rows={16}
                value={mediaResult.playwrightSpec}
                onChange={(e) => onUpdatePlaywrightSpec(e.target.value)}
                spellCheck={false}
                aria-label="Playwright JavaScript test code"
                className="w-full p-3.5 text-xs font-mono bg-[#18181B] text-stone-100 rounded-lg border border-zinc-800 focus:outline-none leading-relaxed"
              />
            </div>
          )}
        </div>
      )}

      {/* Playwright + JS Automation Setup & Future Scope Roadmap */}
      <div className="border border-stone-200 rounded-lg bg-white overflow-hidden">
        <div className="px-4 py-3 bg-[#FAFAF9] border-b border-stone-200 flex items-center justify-between gap-2">
          <div>
            <h3 className="text-xs font-semibold text-[#18181B]">
              Playwright + JS Automation & Future Scope
            </h3>
            <p className="text-[11px] text-zinc-500 mt-0.5">
              Configured in <span className="font-mono text-zinc-700">playwright.config.js</span> &{' '}
              <span className="font-mono text-zinc-700">tests/qa-workbench.spec.js</span>
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {onOpenPlaywrightDocs && (
              <button
                type="button"
                onClick={onOpenPlaywrightDocs}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-semibold text-[#3730A3] bg-white border border-[#3730A3]/25 rounded-md hover:bg-[#EEF2FF] transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <BookOpen className="w-3.5 h-3.5" />
                <span>Official Docs</span>
              </button>
            )}
            <Terminal className="w-4 h-4 text-zinc-400 shrink-0" />
          </div>
        </div>

        <div className="px-4 py-3 border-b border-stone-200 bg-[#18181B] text-stone-100 font-mono text-[11px] space-y-1">
          <div>
            <span className="text-zinc-400">$</span> npm run test:e2e:install{' '}
            <span className="text-zinc-400"># Install browser binaries once</span>
          </div>
          <div>
            <span className="text-zinc-400">$</span> npm run test:e2e{' '}
            <span className="text-zinc-400"># Run headless Playwright JS suite</span>
          </div>
          <div>
            <span className="text-zinc-400">$</span> npm run test:e2e:ui{' '}
            <span className="text-zinc-400"># Interactive Playwright UI Runner</span>
          </div>
        </div>

        <div className="divide-y divide-stone-100">
          {roadmapItems.map((item, idx) => (
            <div key={`${item.phase}-${idx}`} className="px-4 py-3 space-y-1">
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                <span className="font-semibold text-[#18181B]">
                  {item.phase} · {item.title}
                </span>
                <span className="font-mono text-[#3730A3] font-medium">{item.playwrightFeature}</span>
              </div>
              <p className="text-xs text-zinc-600 leading-relaxed">{item.detail}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
