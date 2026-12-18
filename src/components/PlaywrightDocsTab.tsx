import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  Bot,
  Bug,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  ExternalLink,
  GraduationCap,
  Loader2,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import type {
  PlaywrightDocPage,
  PlaywrightDocSummary,
  PlaywrightDocTopic,
  QAAgentMessage,
  QAAgentMode,
  QAAgentScope,
  QAAgentWorkspaceContext,
} from '../types/qa';
import {
  requestPlaywrightDocPage,
  requestSearchPlaywrightDocs,
  requestSummarizePlaywrightDoc,
} from '../lib/qaApi';
import {
  PLAYWRIGHT_COMMON_ERROR_FIXES,
  PLAYWRIGHT_DEEP_STUDY_CHAPTERS,
} from '../data/playwrightDeepStudy';
import { QAAgentTab } from './QAAgentTab';

const OFFICIAL_PLAYWRIGHT_TOPICS: PlaywrightDocTopic[] = [
  {
    title: 'Installation & Intro',
    url: 'https://playwright.dev/docs/intro',
    category: 'Getting Started',
    description: 'Install Playwright, run the example test, and inspect HTML reports.',
  },
  {
    title: 'Writing Tests',
    url: 'https://playwright.dev/docs/writing-tests',
    category: 'Getting Started',
    description: 'Actions, navigation, web-first assertions, and test isolation.',
  },
  {
    title: 'Generating Tests (Codegen)',
    url: 'https://playwright.dev/docs/codegen-intro',
    category: 'Getting Started',
    description: 'Record browser interactions and auto-generate Playwright JS tests.',
  },
  {
    title: 'Running & Debugging Tests',
    url: 'https://playwright.dev/docs/running-tests',
    category: 'Getting Started',
    description: 'Run tests in headless/headed mode, UI mode, and Playwright Inspector.',
  },
  {
    title: 'Trace Viewer',
    url: 'https://playwright.dev/docs/trace-viewer-intro',
    category: 'Getting Started',
    description: 'Time-travel debugging with DOM snapshots, network logs, and videos.',
  },
  {
    title: 'Locators',
    url: 'https://playwright.dev/docs/locators',
    category: 'Core Concepts',
    description: 'getByRole, getByLabel, getByText, filtering, and auto-waiting.',
  },
  {
    title: 'Assertions',
    url: 'https://playwright.dev/docs/test-assertions',
    category: 'Core Concepts',
    description: 'Auto-retrying expect() assertions for visibility, text, URL, and API.',
  },
  {
    title: 'Actions & Input',
    url: 'https://playwright.dev/docs/input',
    category: 'Core Concepts',
    description: 'Clicking, typing, checkboxes, selects, file uploads, and drag & drop.',
  },
  {
    title: 'Best Practices',
    url: 'https://playwright.dev/docs/best-practices',
    category: 'Guides',
    description: 'User-facing locators, isolated tests, avoiding brittle waits.',
  },
  {
    title: 'Page Object Models',
    url: 'https://playwright.dev/docs/pom',
    category: 'Guides',
    description: 'Organize large Playwright JS test suites into reusable page classes.',
  },
  {
    title: 'Authentication (storageState)',
    url: 'https://playwright.dev/docs/auth',
    category: 'Guides',
    description: 'Log in once and reuse signed-in browser state across tests.',
  },
  {
    title: 'Mock APIs (page.route)',
    url: 'https://playwright.dev/docs/mock',
    category: 'Guides',
    description: 'Intercept, modify, and mock network requests for negative testing.',
  },
  {
    title: 'API Testing',
    url: 'https://playwright.dev/docs/api-testing',
    category: 'Guides',
    description: 'Test REST endpoints directly with Playwright request context.',
  },
  {
    title: 'Visual Comparisons',
    url: 'https://playwright.dev/docs/test-snapshots',
    category: 'Guides',
    description: 'Screenshot visual regression testing using toHaveScreenshot().',
  },
  {
    title: 'Test Fixtures',
    url: 'https://playwright.dev/docs/test-fixtures',
    category: 'Guides',
    description: 'Share reusable setup and teardown logic across test files.',
  },
  {
    title: 'Test Configuration',
    url: 'https://playwright.dev/docs/test-configuration',
    category: 'Configuration',
    description: 'Configure baseURL, retries, timeouts, projects, and reporters.',
  },
  {
    title: 'Setting up CI',
    url: 'https://playwright.dev/docs/ci-intro',
    category: 'Configuration',
    description: 'Run Playwright automatically in GitHub Actions and CI pipelines.',
  },
  {
    title: 'Debug Tests',
    url: 'https://playwright.dev/docs/debug',
    category: 'Debugging',
    description: 'Step through tests with Playwright Inspector, VS Code, and UI mode.',
  },
];

interface PlaywrightDocsTabProps {
  agentMessages: QAAgentMessage[];
  onAgentMessagesChange: (updater: (prev: QAAgentMessage[]) => QAAgentMessage[]) => void;
  agentWorkspaceContext: QAAgentWorkspaceContext;
  agentPrefill?: { text: string; scope?: QAAgentScope; nonce: number } | null;
  onConsumeAgentPrefill?: () => void;
  onAskAgent?: (prompt: string, docTitle?: string, docUrl?: string) => void;
}

export function PlaywrightDocsTab({
  agentMessages,
  onAgentMessagesChange,
  agentWorkspaceContext,
  agentPrefill = null,
  onConsumeAgentPrefill,
  onAskAgent,
}: PlaywrightDocsTabProps) {
  const [subView, setSubView] = useState<'agent' | 'study' | 'docs'>('agent');
  const [studyFilter, setStudyFilter] = useState('');
  const [expandedChapterId, setExpandedChapterId] = useState<string>(
    PLAYWRIGHT_DEEP_STUDY_CHAPTERS[0]?.id || ''
  );
  const [copiedStudyKey, setCopiedStudyKey] = useState<string | null>(null);
  const [localPrefill, setLocalPrefill] = useState<{
    text: string;
    scope?: QAAgentScope;
    mode?: QAAgentMode;
    autoSend?: boolean;
    nonce: number;
  } | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [isSearchingWeb, setIsSearchingWeb] = useState(false);
  const [webSearchResults, setWebSearchResults] = useState<PlaywrightDocTopic[]>([]);
  const [webQuickAnswer, setWebQuickAnswer] = useState<string | null>(null);
  const [searchError, setSearchError] = useState<string | null>(null);

  const [activeUrl, setActiveUrl] = useState('https://playwright.dev/docs/intro');
  const [docPage, setDocPage] = useState<PlaywrightDocPage | null>(null);
  const [isLoadingPage, setIsLoadingPage] = useState(false);
  const [pageError, setPageError] = useState<string | null>(null);

  const [inPageQuery, setInPageQuery] = useState('');
  const [selectedSectionIds, setSelectedSectionIds] = useState<Set<string>>(new Set());
  const [highlightedText, setHighlightedText] = useState('');
  const [focusQuestion, setFocusQuestion] = useState('');

  const [summary, setSummary] = useState<PlaywrightDocSummary | null>(null);
  const [isSummarizing, setIsSummarizing] = useState(false);
  const [summaryError, setSummaryError] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);

  const activeDocExcerpt = useMemo(() => {
    if (!docPage || docPage.sections.length === 0) return null;
    return docPage.sections
      .slice(0, 6)
      .map((s) => `## ${s.heading}\n${s.content}`)
      .join('\n\n')
      .slice(0, 6500);
  }, [docPage]);

  const enrichedAgentContext = useMemo<QAAgentWorkspaceContext>(
    () => ({
      ...agentWorkspaceContext,
      activeDocTitle: docPage?.title || agentWorkspaceContext.activeDocTitle || null,
      activeDocUrl: docPage?.url || activeUrl || agentWorkspaceContext.activeDocUrl || null,
      activeDocContent: activeDocExcerpt || agentWorkspaceContext.activeDocContent || null,
    }),
    [agentWorkspaceContext, docPage?.title, docPage?.url, activeUrl, activeDocExcerpt]
  );

  const filteredChapters = useMemo(() => {
    const q = studyFilter.trim().toLowerCase();
    if (!q) return PLAYWRIGHT_DEEP_STUDY_CHAPTERS;
    return PLAYWRIGHT_DEEP_STUDY_CHAPTERS.filter(
      (ch) =>
        ch.title.toLowerCase().includes(q) ||
        ch.summary.toLowerCase().includes(q) ||
        ch.commonError.toLowerCase().includes(q) ||
        ch.howItWorks.some((h) => h.toLowerCase().includes(q))
    );
  }, [studyFilter]);

  const filteredErrorFixes = useMemo(() => {
    const q = studyFilter.trim().toLowerCase();
    if (!q) return PLAYWRIGHT_COMMON_ERROR_FIXES;
    return PLAYWRIGHT_COMMON_ERROR_FIXES.filter(
      (e) =>
        e.errorTitle.toLowerCase().includes(q) ||
        e.errorSignature.toLowerCase().includes(q) ||
        e.whyItHappens.toLowerCase().includes(q)
    );
  }, [studyFilter]);

  const handleCopyStudySnippet = (key: string, code: string) => {
    navigator.clipboard.writeText(code).catch(() => {});
    setCopiedStudyKey(key);
    setTimeout(() => setCopiedStudyKey(null), 1800);
  };

  const loadDocPage = async (url: string) => {
    setIsLoadingPage(true);
    setPageError(null);
    setActiveUrl(url);
    setSelectedSectionIds(new Set());
    setHighlightedText('');
    setInPageQuery('');
    try {
      const page = await requestPlaywrightDocPage(url);
      setDocPage(page);
      // Pre-select the first section so users can summarize right away or refine selection
      if (page.sections.length > 0) {
        setSelectedSectionIds(new Set([page.sections[0].id]));
      }
    } catch (err: any) {
      setPageError(err?.message || 'Could not load official Playwright doc page.');
      setDocPage(null);
    } finally {
      setIsLoadingPage(false);
    }
  };

  // Load https://playwright.dev/docs/intro automatically on first open
  useEffect(() => {
    void loadDocPage('https://playwright.dev/docs/intro');
  }, []);

  const filteredTopics = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const combined: PlaywrightDocTopic[] = [...OFFICIAL_PLAYWRIGHT_TOPICS];
    const seen = new Set(combined.map((t) => t.url));
    for (const item of webSearchResults) {
      if (!seen.has(item.url)) {
        seen.add(item.url);
        combined.unshift(item);
      }
    }
    if (!q) return combined;
    return combined.filter(
      (t) =>
        t.title.toLowerCase().includes(q) ||
        t.description.toLowerCase().includes(q) ||
        t.category.toLowerCase().includes(q) ||
        t.url.toLowerCase().includes(q)
    );
  }, [searchQuery, webSearchResults]);

  const handleRunSearch = async () => {
    const q = searchQuery.trim();
    if (!q) return;

    // If user pasted an official playwright.dev/docs URL directly, open it right away
    if (q.startsWith('https://playwright.dev/docs') || q.startsWith('/docs/')) {
      const normalized = q.startsWith('/docs/') ? `https://playwright.dev${q}` : q;
      void loadDocPage(normalized);
      return;
    }

    setIsSearchingWeb(true);
    setSearchError(null);
    try {
      const res = await requestSearchPlaywrightDocs(q);
      setWebSearchResults(res.results || []);
      setWebQuickAnswer(res.quickAnswer || null);
    } catch (err: any) {
      setSearchError(err?.message || 'Could not search Playwright docs.');
    } finally {
      setIsSearchingWeb(false);
    }
  };

  const visibleSections = useMemo(() => {
    if (!docPage) return [];
    const q = inPageQuery.trim().toLowerCase();
    if (!q) return docPage.sections;
    return docPage.sections.filter(
      (s) => s.heading.toLowerCase().includes(q) || s.content.toLowerCase().includes(q)
    );
  }, [docPage, inPageQuery]);

  const toggleSection = (id: string) => {
    setSelectedSectionIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const handleCaptureSelection = () => {
    const sel = window.getSelection()?.toString().trim() || '';
    if (sel.length >= 12) {
      setHighlightedText(sel.slice(0, 12000));
    }
  };

  const effectiveSelectedContent = useMemo(() => {
    if (highlightedText.trim()) {
      return highlightedText.trim();
    }
    if (!docPage) return '';
    const picked = docPage.sections.filter((s) => selectedSectionIds.has(s.id));
    if (picked.length === 0) return '';
    return picked.map((s) => `## ${s.heading}\n${s.content}`).join('\n\n');
  }, [highlightedText, docPage, selectedSectionIds]);

  const handleSummarize = async (overrideContent?: string) => {
    const content = (overrideContent ?? effectiveSelectedContent).trim();
    if (!content && !activeUrl) return;

    setIsSummarizing(true);
    setSummaryError(null);
    try {
      const res = await requestSummarizePlaywrightDoc({
        docUrl: docPage?.url || activeUrl,
        docTitle: docPage?.title || 'Playwright Official Docs',
        selectedContent: content,
        focusQuestion: focusQuestion.trim() || undefined,
      });
      setSummary(res);
    } catch (err: any) {
      setSummaryError(err?.message || 'Could not summarize the selected Playwright doc content.');
    } finally {
      setIsSummarizing(false);
    }
  };

  const handleCopyCode = () => {
    if (!summary?.codeExample) return;
    navigator.clipboard.writeText(summary.codeExample).catch(() => {});
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 1800);
  };

  return (
    <div className="space-y-4">
      {/* Sub-navigation directly inside PW Docs: AI Agent & Error Fixer | Deep Study Guide | Official Docs */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-stone-200">
        <div className="inline-flex flex-wrap items-center gap-1 p-0.5 bg-stone-100 rounded-md">
          <button
            type="button"
            onClick={() => setSubView('agent')}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
              subView === 'agent'
                ? 'bg-white text-[#3730A3] shadow-xs font-semibold'
                : 'text-zinc-600 hover:text-[#18181B]'
            }`}
          >
            <Bot className="w-3.5 h-3.5" />
            <span>AI Agent & Fixer</span>
            {agentMessages.length > 0 && (
              <span className="font-mono text-[10px] text-[#F97316] font-semibold tabular-nums">
                {agentMessages.length}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => setSubView('study')}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
              subView === 'study'
                ? 'bg-white text-[#3730A3] shadow-xs font-semibold'
                : 'text-zinc-600 hover:text-[#18181B]'
            }`}
          >
            <GraduationCap className="w-3.5 h-3.5" />
            <span>Deep Study & Fixes</span>
          </button>
          <button
            type="button"
            onClick={() => setSubView('docs')}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
              subView === 'docs'
                ? 'bg-white text-[#3730A3] shadow-xs font-semibold'
                : 'text-zinc-600 hover:text-[#18181B]'
            }`}
          >
            <BookOpen className="w-3.5 h-3.5" />
            <span>Official Docs</span>
          </button>
        </div>

        <a
          href="https://playwright.dev/docs/intro"
          target="_blank"
          rel="noopener noreferrer"
          className="hidden sm:inline-flex items-center gap-1 font-mono text-[11px] text-zinc-500 hover:text-[#3730A3] hover:underline shrink-0"
        >
          <span>playwright.dev</span>
          <ExternalLink className="w-3 h-3" />
        </a>
      </div>

      {subView === 'agent' ? (
        <QAAgentTab
          messages={agentMessages}
          onMessagesChange={onAgentMessagesChange}
          workspaceContext={enrichedAgentContext}
          prefillPrompt={localPrefill || agentPrefill}
          onConsumePrefill={() => {
            setLocalPrefill(null);
            onConsumeAgentPrefill?.();
          }}
        />
      ) : subView === 'study' ? (
        <div className="space-y-5">
          {/* Deep Study Header & Search */}
          <div className="space-y-2.5">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="font-display text-base font-semibold text-[#18181B]">
                  Playwright Deep Study & Error Fix Handbook
                </h2>
                <p className="text-xs text-zinc-500 mt-0.5 leading-relaxed">
                  Master Playwright + JavaScript concepts deeply with wrong-vs-correct fixes, common error solutions, and 1-click AI deep dives.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setLocalPrefill({
                    text: '',
                    scope: 'playwright',
                    mode: 'error_fix',
                    nonce: Date.now(),
                  });
                  setSubView('agent');
                }}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold text-white bg-[#F97316] rounded-md hover:bg-[#EA580C] transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <Bug className="w-3.5 h-3.5" />
                <span>Paste Error to Fix</span>
              </button>
            </div>

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={studyFilter}
                onChange={(e) => setStudyFilter(e.target.value)}
                placeholder="Filter chapters or errors (strict mode, timeout, iframe, storageState, mock, flaky)..."
                className="w-full pl-8 pr-7 py-1.5 text-xs bg-white border border-stone-200 rounded-md text-[#18181B] placeholder:text-zinc-400 focus:outline-none focus:border-[#3730A3]"
              />
              {studyFilter && (
                <button
                  type="button"
                  onClick={() => setStudyFilter('')}
                  aria-label="Clear filter"
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-[#18181B] cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          {/* 7 Deep Study Mastery Chapters */}
          <div className="space-y-2.5">
            <div className="text-[11px] font-semibold uppercase tracking-wide text-zinc-500">
              Deep Study Chapters ({filteredChapters.length})
            </div>
            <div className="space-y-2">
              {filteredChapters.map((ch) => {
                const isOpen = expandedChapterId === ch.id;
                return (
                  <div
                    key={ch.id}
                    className="border border-stone-200 rounded-lg bg-white overflow-hidden"
                  >
                    <button
                      type="button"
                      onClick={() => setExpandedChapterId(isOpen ? '' : ch.id)}
                      className="w-full px-3.5 py-3 flex items-center justify-between gap-2 text-left hover:bg-[#FAFAF9] transition-colors cursor-pointer"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="font-mono text-[11px] font-semibold text-[#3730A3] shrink-0">
                          {ch.number}
                        </span>
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-[#18181B] truncate">
                            {ch.title}
                          </div>
                          <div className="text-[11px] text-zinc-500 truncate mt-0.5">
                            {ch.level} · {ch.summary}
                          </div>
                        </div>
                      </div>
                      {isOpen ? (
                        <ChevronDown className="w-4 h-4 text-zinc-400 shrink-0" />
                      ) : (
                        <ChevronRight className="w-4 h-4 text-zinc-400 shrink-0" />
                      )}
                    </button>

                    {isOpen && (
                      <div className="px-3.5 pb-4 pt-2 border-t border-stone-100 space-y-3.5 text-xs">
                        <p className="text-zinc-700 leading-relaxed">{ch.summary}</p>

                        <div className="space-y-1.5">
                          <div className="text-[11px] font-semibold text-[#18181B]">
                            Key Mechanics & Best Practices
                          </div>
                          <ul className="space-y-1 list-disc pl-4 text-zinc-700 leading-relaxed">
                            {ch.howItWorks.map((item, idx) => (
                              <li key={idx}>{item}</li>
                            ))}
                          </ul>
                        </div>

                        <div className="p-2.5 rounded-md bg-red-50/70 border border-red-200/80 space-y-1">
                          <div className="text-[11px] font-semibold text-red-900">
                            Common Failure Pattern
                          </div>
                          <p className="font-mono text-[11px] text-red-800 break-words">
                            {ch.commonError}
                          </p>
                        </div>

                        <div className="grid grid-cols-1 gap-2.5">
                          <div className="space-y-1">
                            <span className="text-[11px] font-semibold text-red-700">
                              Avoid (Causes Flakiness / Errors)
                            </span>
                            <pre className="p-2.5 rounded-md bg-stone-100 border border-stone-200 font-mono text-[11px] text-zinc-700 overflow-x-auto leading-relaxed">
                              <code>{ch.wrongCode}</code>
                            </pre>
                          </div>

                          <div className="space-y-1">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-[11px] font-semibold text-[#10B981]">
                                Full Correct Playwright JS Pattern
                              </span>
                              <button
                                type="button"
                                onClick={() => handleCopyStudySnippet(ch.id, ch.correctCode)}
                                className="inline-flex items-center gap-1 text-[11px] font-medium text-zinc-600 hover:text-[#3730A3] cursor-pointer"
                              >
                                {copiedStudyKey === ch.id ? (
                                  <>
                                    <Check className="w-3 h-3 text-[#10B981]" />
                                    <span>Copied</span>
                                  </>
                                ) : (
                                  <>
                                    <Copy className="w-3 h-3" />
                                    <span>Copy JS</span>
                                  </>
                                )}
                              </button>
                            </div>
                            <pre className="p-3 rounded-md bg-[#18181B] text-stone-100 font-mono text-[11px] overflow-x-auto leading-relaxed">
                              <code>{ch.correctCode}</code>
                            </pre>
                          </div>
                        </div>

                        <div className="p-2.5 rounded-md bg-[#FFF7ED] border border-[#F97316]/30 text-[11px] text-[#18181B] leading-relaxed">
                          <span className="font-semibold text-[#F97316]">Senior QA Suggestion: </span>
                          {ch.seniorQaTip}
                        </div>

                        <div className="flex flex-wrap items-center gap-2 pt-1">
                          <button
                            type="button"
                            onClick={() => {
                              setLocalPrefill({
                                text: `Give me a deep study breakdown of "${ch.title}" in Playwright JS, with real-world edge cases, common error fixes, and how to apply it to my imported/generated test cases.`,
                                scope: 'all',
                                mode: 'deep_study',
                                autoSend: true,
                                nonce: Date.now(),
                              });
                              setSubView('agent');
                            }}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#3730A3] rounded-md hover:bg-[#312E81] transition-colors cursor-pointer"
                          >
                            <Bot className="w-3.5 h-3.5" />
                            <span>Deep Study with AI Agent</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              setSubView('docs');
                              void loadDocPage(ch.docUrl);
                            }}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-zinc-700 bg-white border border-stone-200 rounded-md hover:border-[#3730A3] hover:text-[#3730A3] transition-colors cursor-pointer"
                          >
                            <BookOpen className="w-3.5 h-3.5" />
                            <span>Open Official Doc</span>
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Common Playwright Errors & Instant Full Fixes */}
          <div className="space-y-2.5 pt-2 border-t border-stone-200">
            <div className="text-[11px] font-semibold uppercase tracking-wide text-zinc-500">
              Top Playwright Errors & Full Fixes ({filteredErrorFixes.length})
            </div>
            <div className="space-y-2.5">
              {filteredErrorFixes.map((errItem) => (
                <div
                  key={errItem.id}
                  className="border border-stone-200 rounded-lg bg-white p-3.5 space-y-2.5 text-xs"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-semibold text-[#18181B] flex items-center gap-1.5">
                        <Bug className="w-3.5 h-3.5 text-[#F97316] shrink-0" />
                        <span>{errItem.errorTitle}</span>
                      </div>
                      <p className="font-mono text-[10px] text-red-700 mt-1 break-words">
                        {errItem.errorSignature}
                      </p>
                    </div>
                  </div>

                  <p className="text-zinc-600 leading-relaxed">
                    <strong className="font-semibold text-[#18181B]">Why it happens: </strong>
                    {errItem.whyItHappens}
                  </p>

                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold text-[#10B981]">
                        Complete Fix (Playwright + JS)
                      </span>
                      <button
                        type="button"
                        onClick={() => handleCopyStudySnippet(errItem.id, errItem.fullFixCode)}
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-zinc-600 hover:text-[#3730A3] cursor-pointer"
                      >
                        {copiedStudyKey === errItem.id ? (
                          <>
                            <Check className="w-3 h-3 text-[#10B981]" />
                            <span>Copied</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3 h-3" />
                            <span>Copy Fix</span>
                          </>
                        )}
                      </button>
                    </div>
                    <pre className="p-3 rounded-md bg-[#18181B] text-stone-100 font-mono text-[11px] overflow-x-auto leading-relaxed">
                      <code>{errItem.fullFixCode}</code>
                    </pre>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                    <span className="text-[11px] text-zinc-500">
                      <strong className="font-medium text-zinc-700">Tip: </strong>
                      {errItem.preventionTip}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setLocalPrefill({
                          text: `I am getting this Playwright error:\n${errItem.errorSignature}\n\nPlease give me a full fix customized for my test case / spec and suggest how to prevent it.`,
                          scope: 'playwright',
                          mode: 'error_fix',
                          nonce: Date.now(),
                        });
                        setSubView('agent');
                      }}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#3730A3] hover:underline cursor-pointer shrink-0"
                    >
                      <Bot className="w-3 h-3" />
                      <span>Customize Fix in AI Agent</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      ) : (
        <div className="space-y-5">
      {/* Header */}
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="font-display text-base font-semibold text-slate-900">
            Playwright Official Docs
          </h2>
          <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
            Search official guides from{' '}
            <a
              href="https://playwright.dev/docs/intro"
              target="_blank"
              rel="noopener noreferrer"
              className="font-mono text-slate-700 underline hover:text-slate-900 inline-flex items-center gap-0.5"
            >
              <span>playwright.dev/docs/intro</span>
              <ExternalLink className="w-3 h-3" />
            </a>
            , select sections or highlight text, and get a plain-English summary.
          </p>
        </div>
      </div>

      {/* Search Bar */}
      <div className="space-y-2.5 border border-slate-200 rounded-lg p-3.5 bg-slate-50/70">
        <div className="flex items-center gap-2">
          <div className="relative flex-1 min-w-0">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  void handleRunSearch();
                }
              }}
              placeholder="Search Playwright docs (locators, assertions, trace, auth) or paste URL..."
              className="w-full pl-8 pr-7 py-1.5 text-xs bg-white border border-slate-200 rounded-md text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-slate-400"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setWebSearchResults([]);
                  setWebQuickAnswer(null);
                  setSearchError(null);
                }}
                aria-label="Clear search"
                className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={() => void handleRunSearch()}
            disabled={!searchQuery.trim() || isSearchingWeb}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#3730A3] rounded-md hover:bg-[#312E81] transition-colors cursor-pointer disabled:opacity-40 whitespace-nowrap shrink-0"
          >
            {isSearchingWeb ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Searching...</span>
              </>
            ) : (
              <span>Search Docs</span>
            )}
          </button>
        </div>

        {searchError && (
          <p className="text-[11px] text-red-700">{searchError}</p>
        )}

        {webQuickAnswer && (
          <div className="p-2.5 bg-white border border-slate-200 rounded-md text-xs text-slate-700 leading-relaxed">
            <div className="text-[11px] font-semibold text-slate-900 mb-1">
              Quick Answer from Official Docs
            </div>
            <p>{webQuickAnswer}</p>
          </div>
        )}

        {/* Official Topic Directory */}
        <div className="max-h-40 overflow-y-auto divide-y divide-slate-200/70 border border-slate-200 rounded-md bg-white">
          {filteredTopics.length === 0 ? (
            <div className="p-3 text-xs text-slate-500 text-center">
              No local match. Click <strong className="font-medium text-slate-800">Search Docs</strong> to search all of playwright.dev/docs.
            </div>
          ) : (
            filteredTopics.map((topic) => {
              const isCurrent = activeUrl === topic.url;
              return (
                <button
                  key={topic.url}
                  type="button"
                  onClick={() => void loadDocPage(topic.url)}
                  className={`w-full text-left px-3 py-2 flex items-start justify-between gap-2 transition-colors cursor-pointer ${
                    isCurrent ? 'bg-slate-100' : 'hover:bg-slate-50'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="text-xs font-medium text-slate-900 truncate">
                      {topic.title}
                    </div>
                    <div className="text-[11px] text-slate-500 truncate mt-0.5">
                      {topic.category} · {topic.description}
                    </div>
                  </div>
                  <span className="font-mono text-[10px] text-slate-400 shrink-0 mt-0.5">
                    {topic.url.replace('https://playwright.dev', '')}
                  </span>
                </button>
              );
            })
          )}
        </div>
      </div>

      {/* Easy-to-Understand Summary Output (placed right above reader when generated) */}
      {summaryError && (
        <div className="flex items-start gap-2 p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
          <span>{summaryError}</span>
        </div>
      )}

      {isSummarizing && (
        <div className="border border-slate-200 rounded-lg p-4 bg-white space-y-2.5 animate-pulse">
          <div className="h-4 w-48 bg-slate-200 rounded" />
          <div className="h-12 bg-slate-100 rounded" />
          <div className="h-20 bg-slate-100 rounded" />
        </div>
      )}

      {!isSummarizing && summary && (
        <div className="border border-[#3730A3]/25 rounded-lg bg-white overflow-hidden">
          <div className="px-4 py-3 bg-[#EEF2FF] border-b border-[#3730A3]/15 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-xs font-semibold text-[#18181B] truncate">
                Easy Summary · {summary.title}
              </div>
              <a
                href={summary.sourceUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="text-[11px] font-mono text-[#3730A3] hover:underline inline-flex items-center gap-1"
              >
                <span>{summary.sourceUrl}</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            </div>
            <button
              type="button"
              onClick={() => setSummary(null)}
              aria-label="Close summary"
              className="p-1 text-zinc-400 hover:text-[#18181B] cursor-pointer shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="p-4 space-y-4 text-xs">
            {/* Simple Plain-English Explanation */}
            <p className="text-[#18181B] leading-relaxed">{summary.simpleSummary}</p>

            {/* Key Takeaways */}
            {summary.keyPoints.length > 0 && (
              <div className="space-y-1.5">
                <div className="text-[11px] font-semibold text-[#18181B]">Key Takeaways</div>
                <ul className="space-y-1 list-disc pl-4 text-zinc-700 leading-relaxed">
                  {summary.keyPoints.map((pt, i) => (
                    <li key={i}>{pt}</li>
                  ))}
                </ul>
              </div>
            )}

            {/* Step-by-step usage */}
            {summary.stepByStep.length > 0 && (
              <div className="space-y-1.5">
                <div className="text-[11px] font-semibold text-[#18181B]">
                  How to Use It Step by Step
                </div>
                <ol className="space-y-1 list-decimal pl-4 text-zinc-700 leading-relaxed">
                  {summary.stepByStep.map((step, i) => (
                    <li key={i}>{step}</li>
                  ))}
                </ol>
              </div>
            )}

            {/* Copy-ready Playwright JS example */}
            {summary.codeExample && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold text-[#18181B]">
                    Playwright + JS Example
                  </span>
                  <button
                    type="button"
                    onClick={handleCopyCode}
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-zinc-600 hover:text-[#3730A3] cursor-pointer"
                  >
                    {copiedCode ? (
                      <>
                        <Check className="w-3 h-3 text-[#10B981]" />
                        <span>Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3 h-3" />
                        <span>Copy JS</span>
                      </>
                    )}
                  </button>
                </div>
                <pre className="p-3 rounded-md bg-[#18181B] text-stone-100 font-mono text-[11px] overflow-x-auto leading-relaxed">
                  <code>{summary.codeExample}</code>
                </pre>
              </div>
            )}

            {/* QA Mentor Tip (Warm Coral #F97316) */}
            {summary.qaTip && (
              <div className="p-2.5 rounded-md bg-[#FFF7ED] border border-[#F97316]/30 text-[11px] text-[#18181B] leading-relaxed">
                <span className="font-semibold text-[#F97316]">QA Mentor Tip: </span>
                {summary.qaTip}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Official Doc Content Viewer & Content Selector */}
      <div className="border border-stone-200 rounded-lg bg-white overflow-hidden">
        <div className="px-4 py-3 bg-[#FAFAF9] border-b border-stone-200 space-y-2.5">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <BookOpen className="w-3.5 h-3.5 text-[#3730A3] shrink-0" />
                <h3 className="text-xs font-semibold text-[#18181B] truncate">
                  {docPage?.title || 'Loading Official Documentation...'}
                </h3>
              </div>
              <a
                href={docPage?.url || activeUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="text-[11px] font-mono text-zinc-500 hover:text-[#3730A3] hover:underline inline-flex items-center gap-1 mt-0.5"
              >
                <span className="truncate">{docPage?.url || activeUrl}</span>
                <ExternalLink className="w-3 h-3 shrink-0" />
              </a>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => {
                  const prompt = `I have a doubt about Playwright "${docPage?.title || 'Official Docs'}" (${docPage?.url || activeUrl}). Can you explain it simply and show how to apply it to my imported or generated test cases?`;
                  setLocalPrefill({ text: prompt, scope: 'playwright', nonce: Date.now() });
                  setSubView('agent');
                  onAskAgent?.(prompt, docPage?.title, docPage?.url || activeUrl);
                }}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-[#3730A3] bg-white border border-[#3730A3]/30 rounded-md hover:bg-[#EEF2FF] transition-colors cursor-pointer whitespace-nowrap"
              >
                <Bot className="w-3.5 h-3.5" />
                <span>Ask Agent</span>
              </button>
              <button
                type="button"
                onClick={() => void handleSummarize()}
                disabled={isSummarizing || isLoadingPage || (!effectiveSelectedContent && !docPage)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#F97316] rounded-md hover:bg-[#EA580C] transition-colors cursor-pointer disabled:opacity-40 whitespace-nowrap shrink-0"
              >
                {isSummarizing ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Summarizing...</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>Summarize Selected</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Selection Controls & In-Page Search */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-[11px] text-slate-600">
              <button
                type="button"
                disabled={!docPage}
                onClick={() => {
                  if (!docPage) return;
                  setHighlightedText('');
                  setSelectedSectionIds(new Set(docPage.sections.map((s) => s.id)));
                }}
                className="font-medium text-slate-700 hover:text-slate-900 underline cursor-pointer disabled:opacity-40"
              >
                Select all
              </button>
              <span aria-hidden="true">·</span>
              <button
                type="button"
                onClick={() => {
                  setHighlightedText('');
                  setSelectedSectionIds(new Set());
                }}
                className="font-medium text-slate-700 hover:text-slate-900 underline cursor-pointer"
              >
                Clear
              </button>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums text-slate-500">
                {highlightedText
                  ? `${highlightedText.length} chars highlighted`
                  : `${selectedSectionIds.size}/${docPage?.sections.length || 0} sections`}
              </span>
            </div>

            <input
              type="text"
              value={inPageQuery}
              onChange={(e) => setInPageQuery(e.target.value)}
              placeholder="Filter text in page..."
              className="w-44 px-2 py-1 text-[11px] bg-white border border-slate-200 rounded text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-slate-400"
            />
          </div>

          {/* Optional Specific Question about Selected Content */}
          <input
            type="text"
            value={focusQuestion}
            onChange={(e) => setFocusQuestion(e.target.value)}
            placeholder="Optional focus (e.g., Explain for a manual QA tester, or show a login example)..."
            className="w-full px-2.5 py-1.5 text-[11px] bg-white border border-slate-200 rounded text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-slate-400"
          />

          {/* Highlighted Text Banner */}
          {highlightedText && (
            <div className="p-2.5 bg-amber-50 border border-amber-200 rounded-md flex items-start justify-between gap-2 text-[11px]">
              <div className="min-w-0">
                <span className="font-semibold text-amber-900">Highlighted text selected: </span>
                <span className="text-amber-950 line-clamp-2">{highlightedText}</span>
              </div>
              <button
                type="button"
                onClick={() => setHighlightedText('')}
                className="text-amber-700 hover:text-amber-950 font-medium underline shrink-0 cursor-pointer"
              >
                Clear highlight
              </button>
            </div>
          )}
        </div>

        {/* Loading / Error / Sections Reader */}
        <div
          onMouseUp={handleCaptureSelection}
          className="max-h-[420px] overflow-y-auto divide-y divide-slate-100"
        >
          {isLoadingPage && (
            <div className="p-4 space-y-3 animate-pulse">
              <div className="h-4 w-40 bg-slate-200 rounded" />
              <div className="h-16 bg-slate-100 rounded" />
              <div className="h-4 w-52 bg-slate-200 rounded" />
              <div className="h-16 bg-slate-100 rounded" />
            </div>
          )}

          {!isLoadingPage && pageError && (
            <div className="p-4 text-xs text-red-700 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{pageError}</span>
            </div>
          )}

          {!isLoadingPage && !pageError && visibleSections.length === 0 && (
            <div className="p-4 text-xs text-slate-500 text-center">
              No matching sections on this page.
            </div>
          )}

          {!isLoadingPage &&
            !pageError &&
            visibleSections.map((sec) => {
              const checked = selectedSectionIds.has(sec.id);
              return (
                <div
                  key={sec.id}
                  className={`p-3.5 space-y-1.5 transition-colors ${
                    checked && !highlightedText ? 'bg-[#EEF2FF]/45' : 'bg-white'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <label className="inline-flex items-center gap-2 text-xs font-semibold text-[#18181B] cursor-pointer min-w-0">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => {
                          setHighlightedText('');
                          toggleSection(sec.id);
                        }}
                        className="rounded border-stone-300 text-[#3730A3] cursor-pointer shrink-0"
                      />
                      <span className="truncate">{sec.heading}</span>
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        setHighlightedText('');
                        setSelectedSectionIds(new Set([sec.id]));
                        void handleSummarize(`## ${sec.heading}\n${sec.content}`);
                      }}
                      className="text-[11px] font-medium text-[#3730A3] hover:text-[#312E81] whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      Summarize section
                    </button>
                  </div>
                  <p className="text-xs text-slate-600 leading-relaxed whitespace-pre-wrap select-text pl-6">
                    {sec.content}
                  </p>
                </div>
              );
            })}
          </div>
      </div>
        </div>
      )}
    </div>
  );
}
