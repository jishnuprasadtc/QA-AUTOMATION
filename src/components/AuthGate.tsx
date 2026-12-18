import { useState, type FormEvent } from 'react';
import {
  AlertCircle,
  Eye,
  EyeOff,
  Lock,
  Mail,
  Phone,
  User,
  UserPlus,
  LogIn,
} from 'lucide-react';
import { GoogleSignInButton } from './GoogleSignInButton';

interface AuthGateProps {
  onRegister: (payload: {
    name: string;
    email: string;
    mobile: string;
    password: string;
  }) => Promise<void>;
  onLogin: (payload: { email: string; password: string }) => Promise<void>;
  onGoogleSignIn: (useLoginHint: boolean) => void;
  isSubmittingAuth: boolean;
  isSigningInGoogle: boolean;
  error: string | null;
  onClearError: () => void;
}

const CAPABILITIES = [
  {
    index: '01',
    title: 'Dynamic QA Dashboard & Redmine Tracker',
    description:
      'Track company-assigned Redmine testing URLs, update Complete or Pending statuses and completion percentages, view live dashboard totals, and trigger pending alerts.',
    output: 'Live KPI counts · Pending mail alerts',
  },
  {
    index: '02',
    title: 'Senior QA Row Review',
    description:
      'Select any rows in your spreadsheet to receive 10-point scores for Clarity, Readability, and Senior QA Quality alongside specific gaps, rewrites, and coaching tips.',
    output: 'Inline review panel · Copyable rewrites',
  },
  {
    index: '03',
    title: 'Create Test Cases from User Story',
    description:
      'Paste a user story and acceptance criteria to author structured, executable test cases covering functional, UI, negative, boundary, and role checks before saving to an active tab, custom tab, or brand-new Google Sheet.',
    output: 'Editable staging · CSV/PDF & Sheets sync',
  },
  {
    index: '04',
    title: 'Media QA (Video, Screenshots & ZIP) + Playwright JS',
    description:
      'Attach screen recordings, UI screenshots, or ZIP evidence bundles to generate visual/functional QA checks, structured test cases, and runnable Playwright + JavaScript automation specs.',
    output: 'Playwright .spec.js · Future scope roadmap',
  },
  {
    index: '05',
    title: 'Official Playwright Docs & Developer Handoff',
    description:
      'Search official playwright.dev guides with plain-English summaries, or translate technical developer tickets and PR notes into clear QA explanations and test cases.',
    output: 'Live playwright.dev docs · Dev handoff',
  },
  {
    index: '06',
    title: 'Missing Scenarios & Fill Test Data',
    description:
      'Audit existing sheets for uncovered edge cases with live coverage stats, write approved rows to AI_Suggestions, or generate realistic multi-line test data for any single row.',
    output: 'AI_Suggestions tab · #C6EFCE cell highlighting',
  },
];

type AuthMode = 'login' | 'register';

export function AuthGate({
  onRegister,
  onLogin,
  onGoogleSignIn,
  isSubmittingAuth,
  isSigningInGoogle,
  error,
  onClearError,
}: AuthGateProps) {
  const [mode, setMode] = useState<AuthMode>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [mobile, setMobile] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  const isBusy = isSubmittingAuth || isSigningInGoogle;
  const activeError = localError || error;

  const switchMode = (nextMode: AuthMode) => {
    setMode(nextMode);
    setLocalError(null);
    onClearError();
    setPassword('');
    setConfirmPassword('');
    setShowPassword(false);
    setShowConfirmPassword(false);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    onClearError();

    const trimmedEmail = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setLocalError('Please enter a valid email address.');
      return;
    }

    if (mode === 'register') {
      const trimmedName = name.trim();
      const trimmedMobile = mobile.trim();
      const mobileDigits = trimmedMobile.replace(/\D/g, '');

      if (trimmedName.length < 2) {
        setLocalError('Please enter your full name (at least 2 characters).');
        return;
      }
      if (mobileDigits.length < 7 || mobileDigits.length > 15) {
        setLocalError('Please enter a valid mobile number (7–15 digits).');
        return;
      }
      if (password.length < 8) {
        setLocalError('Password must be at least 8 characters long.');
        return;
      }
      if (password !== confirmPassword) {
        setLocalError('Passwords do not match. Please re-enter your password.');
        return;
      }

      await onRegister({
        name: trimmedName,
        email: trimmedEmail,
        mobile: trimmedMobile,
        password,
      });
    } else {
      if (!password) {
        setLocalError('Please enter your password to sign in.');
        return;
      }
      await onLogin({
        email: trimmedEmail,
        password,
      });
    }
  };

  return (
    <div className="min-h-dvh bg-[#FAFAF9] text-[#18181B] flex flex-col">
      {/* Top Bar Contract: 3 clean zones */}
      <header className="w-full bg-white border-b border-stone-200 sticky top-0 z-20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-14 sm:h-16 flex items-center justify-between gap-3 sm:gap-8">
          <span className="font-display text-base sm:text-lg font-bold tracking-tight text-[#3730A3] whitespace-nowrap shrink-0">
            QA AI Mentor
          </span>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-zinc-600">
            <a href="#workflows" className="hover:text-[#3730A3] transition-colors whitespace-nowrap shrink-0">
              Workflows
            </a>
            <a href="#sync-rules" className="hover:text-[#3730A3] transition-colors whitespace-nowrap shrink-0">
              Sheet Sync
            </a>
            <a href="#account-card" className="hover:text-[#3730A3] transition-colors whitespace-nowrap shrink-0">
              Account Access
            </a>
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => switchMode(mode === 'login' ? 'register' : 'login')}
              disabled={isBusy}
              className="px-3.5 sm:px-4 py-2 min-h-[40px] text-xs sm:text-sm font-semibold text-white bg-[#3730A3] rounded-lg hover:bg-[#312E81] transition-colors whitespace-nowrap shrink-0 disabled:opacity-60 cursor-pointer"
            >
              {mode === 'login' ? 'Create Account' : 'Sign In'}
            </button>
          </div>
        </div>
      </header>

      {/* Main Asymmetric Split */}
      <main className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 py-7 sm:py-12 lg:py-16 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-start">
        {/* Left Column: Hero + Registration / Login Card */}
        <section className="lg:col-span-5 space-y-6 sm:space-y-7">
          <div className="space-y-3 sm:space-y-4">
            <p className="text-xs font-semibold text-[#F97316] tracking-wide">
              Warm Guidance · QA Coaching & Testing Workbench
            </p>
            <h1 className="font-display text-2xl sm:text-3xl lg:text-4xl font-bold tracking-tight text-[#18181B] leading-tight">
              Track Redmine testing progress and review Google Sheets test cases with Senior QA guidance
            </h1>
            <p className="text-sm sm:text-base text-zinc-600 leading-relaxed max-w-lg">
              Create your account with your name, email, mobile number, and password to monitor assigned Redmine issues, audit test cases, and coach QA workflows.
            </p>
          </div>

          <div
            id="account-card"
            className="bg-white border border-stone-200 rounded-xl p-4 sm:p-6 space-y-5 shadow-xs"
          >
            {/* Mode Switcher Tabs */}
            <div
              className="grid grid-cols-2 p-1 bg-[#FAFAF9] border border-stone-200 rounded-lg"
              role="tablist"
              aria-label="Account access mode"
            >
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'login'}
                onClick={() => switchMode('login')}
                disabled={isBusy}
                className={`inline-flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-md text-xs sm:text-sm font-semibold transition-colors cursor-pointer ${
                  mode === 'login'
                    ? 'bg-[#3730A3] text-white shadow-xs'
                    : 'text-zinc-600 hover:text-[#18181B]'
                }`}
              >
                <LogIn className="w-4 h-4 shrink-0" />
                <span>Sign In</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'register'}
                onClick={() => switchMode('register')}
                disabled={isBusy}
                className={`inline-flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-md text-xs sm:text-sm font-semibold transition-colors cursor-pointer ${
                  mode === 'register'
                    ? 'bg-[#3730A3] text-white shadow-xs'
                    : 'text-zinc-600 hover:text-[#18181B]'
                }`}
              >
                <UserPlus className="w-4 h-4 shrink-0" />
                <span>Register</span>
              </button>
            </div>

            {activeError && (
              <div
                role="alert"
                className="flex items-start gap-2.5 p-3.5 rounded-lg bg-[#EF4444]/10 border border-[#EF4444]/30 text-sm text-[#EF4444]"
              >
                <AlertCircle className="w-4 h-4 mt-0.5 shrink-0 text-[#EF4444]" />
                <span>{activeError}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-3.5" noValidate>
              {mode === 'register' && (
                <>
                  <div className="space-y-1.5">
                    <label
                      htmlFor="auth-full-name"
                      className="block text-xs font-semibold text-[#18181B]"
                    >
                      Full Name
                    </label>
                    <div className="relative">
                      <User className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        id="auth-full-name"
                        type="text"
                        autoComplete="name"
                        required
                        value={name}
                        onChange={(e) => {
                          setName(e.target.value);
                          if (localError) setLocalError(null);
                        }}
                        placeholder="e.g., Priya Nair"
                        disabled={isBusy}
                        className="w-full pl-9 pr-3 py-2.5 min-h-[44px] text-sm bg-[#FAFAF9] border border-stone-200 rounded-lg text-[#18181B] placeholder:text-zinc-400 focus:outline-none focus:bg-white focus:border-[#3730A3] transition-colors"
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="auth-mobile"
                      className="block text-xs font-semibold text-[#18181B]"
                    >
                      Mobile Number
                    </label>
                    <div className="relative">
                      <Phone className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        id="auth-mobile"
                        type="tel"
                        autoComplete="tel"
                        inputMode="tel"
                        required
                        value={mobile}
                        onChange={(e) => {
                          setMobile(e.target.value);
                          if (localError) setLocalError(null);
                        }}
                        placeholder="e.g., +91 98765 43210"
                        disabled={isBusy}
                        className="w-full pl-9 pr-3 py-2.5 min-h-[44px] text-sm bg-[#FAFAF9] border border-stone-200 rounded-lg text-[#18181B] placeholder:text-zinc-400 focus:outline-none focus:bg-white focus:border-[#3730A3] transition-colors"
                      />
                    </div>
                  </div>
                </>
              )}

              <div className="space-y-1.5">
                <label
                  htmlFor="auth-email"
                  className="block text-xs font-semibold text-[#18181B]"
                >
                  Email ID
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="auth-email"
                    type="email"
                    autoComplete="email"
                    inputMode="email"
                    required
                    value={email}
                    onChange={(e) => {
                      setEmail(e.target.value);
                      if (localError) setLocalError(null);
                    }}
                    placeholder="name@company.com"
                    disabled={isBusy}
                    className="w-full pl-9 pr-3 py-2.5 min-h-[44px] text-sm bg-[#FAFAF9] border border-stone-200 rounded-lg text-[#18181B] placeholder:text-zinc-400 focus:outline-none focus:bg-white focus:border-[#3730A3] transition-colors"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="auth-password"
                  className="block text-xs font-semibold text-[#18181B]"
                >
                  Password
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="auth-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
                    required
                    minLength={mode === 'register' ? 8 : undefined}
                    value={password}
                    onChange={(e) => {
                      setPassword(e.target.value);
                      if (localError) setLocalError(null);
                    }}
                    placeholder={
                      mode === 'register'
                        ? 'Create a password (min. 8 characters)'
                        : 'Enter your password'
                    }
                    disabled={isBusy}
                    className="w-full pl-9 pr-11 py-2.5 min-h-[44px] text-sm bg-[#FAFAF9] border border-stone-200 rounded-lg text-[#18181B] placeholder:text-zinc-400 focus:outline-none focus:bg-white focus:border-[#3730A3] transition-colors"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-1.5 top-1/2 -translate-y-1/2 p-2 text-zinc-400 hover:text-[#18181B] cursor-pointer"
                  >
                    {showPassword ? (
                      <EyeOff className="w-4 h-4" />
                    ) : (
                      <Eye className="w-4 h-4" />
                    )}
                  </button>
                </div>
              </div>

              {mode === 'register' && (
                <div className="space-y-1.5">
                  <label
                    htmlFor="auth-confirm-password"
                    className="block text-xs font-semibold text-[#18181B]"
                  >
                    Confirm Password
                  </label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="auth-confirm-password"
                      type={showConfirmPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      required
                      minLength={8}
                      value={confirmPassword}
                      onChange={(e) => {
                        setConfirmPassword(e.target.value);
                        if (localError) setLocalError(null);
                      }}
                      placeholder="Re-enter your password"
                      disabled={isBusy}
                      className="w-full pl-9 pr-11 py-2.5 min-h-[44px] text-sm bg-[#FAFAF9] border border-stone-200 rounded-lg text-[#18181B] placeholder:text-zinc-400 focus:outline-none focus:bg-white focus:border-[#3730A3] transition-colors"
                    />
                    <button
                      type="button"
                      onClick={() => setShowConfirmPassword((v) => !v)}
                      aria-label={showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'}
                      className="absolute right-1.5 top-1/2 -translate-y-1/2 p-2 text-zinc-400 hover:text-[#18181B] cursor-pointer"
                    >
                      {showConfirmPassword ? (
                        <EyeOff className="w-4 h-4" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>
              )}

              <button
                type="submit"
                disabled={isBusy}
                className="w-full py-2.5 px-4 min-h-[46px] text-sm font-semibold text-white bg-[#F97316] hover:bg-[#EA580C] rounded-lg transition-colors cursor-pointer disabled:opacity-60 mt-1"
              >
                {isSubmittingAuth
                  ? mode === 'register'
                    ? 'Creating Account...'
                    : 'Signing In...'
                  : mode === 'register'
                  ? 'Register & Open Workspace'
                  : 'Sign In with Password'}
              </button>
            </form>

            {/* Quick Mode Switch Link */}
            <p className="text-xs text-center text-zinc-600">
              {mode === 'login' ? (
                <>
                  New to QA AI Mentor?{' '}
                  <button
                    type="button"
                    onClick={() => switchMode('register')}
                    className="font-semibold text-[#3730A3] hover:underline cursor-pointer"
                  >
                    Register an account
                  </button>
                </>
              ) : (
                <>
                  Already have an account?{' '}
                  <button
                    type="button"
                    onClick={() => switchMode('login')}
                    className="font-semibold text-[#3730A3] hover:underline cursor-pointer"
                  >
                    Sign in with password
                  </button>
                </>
              )}
            </p>

            {/* Permanent Cloud Sync via Google Sign-In */}
            <div className="relative py-1">
              <div className="absolute inset-0 flex items-center" aria-hidden="true">
                <div className="w-full border-t border-stone-200" />
              </div>
              <div className="relative flex justify-center">
                <span className="bg-white px-2.5 text-[11px] font-medium text-[#3730A3]">
                  Recommended · Permanent cloud save & Google Sheets
                </span>
              </div>
            </div>

            <div className="w-full [&>button]:w-full">
              <GoogleSignInButton
                onClick={() => onGoogleSignIn(false)}
                disabled={isBusy}
                label={isSigningInGoogle ? 'Signing in...' : 'Sign in with Google'}
              />
            </div>

            <div className="pt-3 border-t border-stone-100 text-[11px] text-zinc-500 space-y-1 leading-relaxed">
              <p>
                <strong className="font-semibold text-[#18181B]">Sign in with Google</strong> permanently saves your Redmine issues, uploaded media, and alert settings in Firebase cloud storage across server restarts.
              </p>
              <p>
                Email &amp; password accounts are stored locally on the active server instance and reset when the preview server restarts.
              </p>
            </div>
          </div>

          <div id="sync-rules" className="pt-1 space-y-2 text-sm text-zinc-600">
            <h3 className="font-display text-sm font-semibold text-[#18181B]">
              Safe, spreadsheet-native write-back
            </h3>
            <p className="leading-relaxed">
              Every write to Google Sheets shows an explicit confirmation dialog listing the target tab, row range, and cell coordinates first. AI-authored cells and rows are highlighted in soft green (<span className="font-mono text-xs text-[#18181B] bg-[#C6EFCE] px-1.5 py-0.5 rounded">#C6EFCE</span>) with wrapped text so reviewers can verify changes immediately.
            </p>
          </div>
        </section>

        {/* Right Column: Structured Capability Ledger */}
        <section id="workflows" className="lg:col-span-7 bg-white border border-stone-200 rounded-xl divide-y divide-stone-200">
          <div className="px-4 sm:px-6 py-4 flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display text-sm font-semibold text-[#18181B]">
              Six Integrated QA Mentor Workflows
            </h2>
            <span className="text-xs text-[#3730A3] font-mono tabular-nums font-medium">
              06 Modules · Redmine + Sheets
            </span>
          </div>

          {CAPABILITIES.map((item) => (
            <div key={item.index} className="px-4 sm:px-6 py-4 sm:py-5 space-y-1.5 sm:space-y-2">
              <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-1 sm:gap-4">
                <h3 className="font-display text-sm sm:text-base font-semibold text-[#18181B]">
                  <span className="font-mono text-xs text-[#F97316] mr-2 sm:mr-2.5 tabular-nums font-semibold">
                    {item.index}.
                  </span>
                  {item.title}
                </h3>
                <span className="text-xs text-zinc-500 whitespace-nowrap hidden sm:inline">
                  {item.output}
                </span>
              </div>
              <p className="text-xs sm:text-sm text-zinc-600 leading-relaxed sm:pl-7">
                {item.description}
              </p>
            </div>
          ))}
        </section>
      </main>
    </div>
  );
}
