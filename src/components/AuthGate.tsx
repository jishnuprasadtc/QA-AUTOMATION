import { AlertCircle, ArrowRight } from 'lucide-react';
import { GoogleSignInButton } from './GoogleSignInButton';
import { PREFERRED_LOGIN_HINT } from '../lib/firebaseAuth';

interface AuthGateProps {
  onSignIn: (useLoginHint: boolean) => void;
  isSigningIn: boolean;
  error: string | null;
}

const CAPABILITIES = [
  {
    index: '01',
    title: 'Senior QA Row Review',
    description:
      'Select any rows in your spreadsheet to receive 10-point scores for Clarity, Readability, and Senior QA Quality alongside specific gaps, rewrites, and coaching tips.',
    output: 'Inline review panel · Copyable rewrites',
  },
  {
    index: '02',
    title: 'Create Test Cases from User Story',
    description:
      'Paste a user story and acceptance criteria to author structured, executable test cases covering functional, negative, boundary, and role checks before saving to your sheet.',
    output: 'Editable staging grid · Active or new tab sync',
  },
  {
    index: '03',
    title: 'Missing Scenarios & Edge Cases',
    description:
      'Analyze up to 80 rows of an existing test suite to uncover 6–10 missing edge cases, edit them in staging, and commit them to an AI_Suggestions tab highlighted in green.',
    output: 'AI_Suggestions tab · #C6EFCE row formatting',
  },
  {
    index: '04',
    title: 'Fill Test Data for Active Row',
    description:
      'Generate concrete, copy-paste-ready multi-line test data for a single selected test case and write it directly into the mapped Test Data column with green highlighting.',
    output: 'Exact cell target · Confirmed write-back',
  },
];

export function AuthGate({ onSignIn, isSigningIn, error }: AuthGateProps) {
  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      {/* Top Bar Contract: 3 clean zones */}
      <header className="w-full bg-white border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <span className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
            QA AI Mentor
          </span>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
            <a href="#workflows" className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0">
              Workflows
            </a>
            <a href="#sync-rules" className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0">
              Sheet Sync
            </a>
            <a href="#permissions" className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0">
              Permissions
            </a>
          </nav>

          <div className="shrink-0">
            <button
              type="button"
              onClick={() => onSignIn(true)}
              disabled={isSigningIn}
              className="px-4 py-2 text-sm font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 disabled:opacity-60 cursor-pointer"
            >
              {isSigningIn ? 'Connecting...' : 'Connect Sheets'}
            </button>
          </div>
        </div>
      </header>

      {/* Main Asymmetric Split */}
      <main className="flex-1 w-full max-w-7xl mx-auto px-6 py-12 lg:py-16 grid grid-cols-1 lg:grid-cols-12 gap-12 items-start">
        {/* Left Column: Hero + Sign-in CTA */}
        <section className="lg:col-span-5 space-y-8">
          <div className="space-y-4">
            <p className="text-xs font-medium text-emerald-700 tracking-wide">
              Google Sheets QA Workbench
            </p>
            <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-slate-900 leading-tight">
              Senior QA test case reviews and authoring, directly inside your Google Sheets
            </h1>
            <p className="text-base text-slate-600 leading-relaxed max-w-lg">
              Connect your live test suites to audit selected rows, generate complete test cases from user stories, stage missing coverage scenarios, and populate realistic test data with full write confirmation.
            </p>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
            <div className="space-y-1.5">
              <h2 className="font-display text-base font-semibold text-slate-900">
                Sign in to access your spreadsheets
              </h2>
              <p className="text-sm text-slate-600">
                Account chooser defaults to{' '}
                <span className="font-mono text-slate-800">{PREFERRED_LOGIN_HINT}</span>. You can also select any other Google account.
              </p>
            </div>

            {error && (
              <div
                role="alert"
                className="flex items-start gap-2.5 p-3.5 rounded-lg bg-red-50 border border-red-200 text-sm text-red-800"
              >
                <AlertCircle className="w-4 h-4 mt-0.5 shrink-0 text-red-600" />
                <span>{error}</span>
              </div>
            )}

            <div className="flex flex-col sm:flex-row sm:items-center gap-3">
              <GoogleSignInButton
                onClick={() => onSignIn(true)}
                disabled={isSigningIn}
                label={isSigningIn ? 'Signing in...' : 'Sign in with Google'}
              />
              <button
                type="button"
                onClick={() => onSignIn(false)}
                disabled={isSigningIn}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-sm font-medium text-slate-600 hover:text-slate-900 transition-colors whitespace-nowrap cursor-pointer disabled:opacity-50"
              >
                <span>Choose another account</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            <div id="permissions" className="pt-4 border-t border-slate-100 text-xs text-slate-500 space-y-1.5">
              <p>
                Session tokens are held strictly in browser memory and cleared on sign-out.
              </p>
              <p>
                Requested access: Google Sheets (read/write test cases) · Drive metadata (list recent spreadsheets).
              </p>
            </div>
          </div>

          <div id="sync-rules" className="pt-2 space-y-2 text-sm text-slate-600">
            <h3 className="font-display text-sm font-semibold text-slate-900">
              Safe, spreadsheet-native write-back
            </h3>
            <p className="leading-relaxed">
              Every write to Google Sheets shows an explicit confirmation dialog listing the target tab, row range, and cell coordinates first. AI-authored cells and rows are highlighted in soft green (<span className="font-mono text-xs text-emerald-800 bg-[#C6EFCE] px-1.5 py-0.5 rounded">#C6EFCE</span>) with wrapped text so reviewers can verify changes immediately.
            </p>
          </div>
        </section>

        {/* Right Column: Structured Capability Ledger */}
        <section id="workflows" className="lg:col-span-7 bg-white border border-slate-200 rounded-xl divide-y divide-slate-200">
          <div className="px-6 py-4 flex items-center justify-between">
            <h2 className="font-display text-sm font-semibold text-slate-900">
              Four Integrated QA Mentor Workflows
            </h2>
            <span className="text-xs text-slate-500 font-mono tabular-nums">
              04 Modules · Live Sheets Sync
            </span>
          </div>

          {CAPABILITIES.map((item) => (
            <div key={item.index} className="px-6 py-5 space-y-2">
              <div className="flex items-baseline justify-between gap-4">
                <h3 className="font-display text-base font-semibold text-slate-900">
                  <span className="font-mono text-xs text-slate-400 mr-2.5 tabular-nums">
                    {item.index}.
                  </span>
                  {item.title}
                </h3>
                <span className="text-xs text-slate-500 whitespace-nowrap hidden sm:inline">
                  {item.output}
                </span>
              </div>
              <p className="text-sm text-slate-600 leading-relaxed pl-7">
                {item.description}
              </p>
            </div>
          ))}
        </section>
      </main>
    </div>
  );
}
