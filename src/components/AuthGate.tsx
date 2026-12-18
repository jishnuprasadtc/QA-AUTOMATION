import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  Lock,
  LogIn,
  Mail,
  Phone,
  ShieldCheck,
  User,
  UserPlus,
  X,
} from 'lucide-react';
import { GoogleSignInButton } from './GoogleSignInButton';
import { requestPasswordReset } from '../lib/firebaseAuth';
import {
  COVERAGE_MATRIX_10,
  PRE_REVIEW_CHECKLIST_10,
} from '../data/qaStandardsData';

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

type AuthMode = 'login' | 'register' | 'forgot';
type FieldKey = 'name' | 'mobile' | 'email' | 'password' | 'confirmPassword';
type LegalModalType = 'privacy' | 'terms' | null;

function evaluatePasswordStrength(pw: string): {
  score: number;
  label: string;
  barClass: string;
} {
  if (!pw) {
    return { score: 0, label: '', barClass: 'bg-stone-200' };
  }
  let score = 0;
  if (pw.length >= 8) score += 1;
  if (pw.length >= 12) score += 1;
  if (/[A-Z]/.test(pw) && /[a-z]/.test(pw)) score += 1;
  if (/\d/.test(pw) || /[^A-Za-z0-9]/.test(pw)) score += 1;

  if (score <= 1) return { score: 1, label: 'Weak', barClass: 'bg-[#EF4444]' };
  if (score === 2) return { score: 2, label: 'Fair', barClass: 'bg-[#F59E0B]' };
  if (score === 3) return { score: 3, label: 'Good', barClass: 'bg-[#3730A3]' };
  return { score: 4, label: 'Strong', barClass: 'bg-[#10B981]' };
}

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
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<FieldKey, string>>>({});
  const [resetStatus, setResetStatus] = useState<{
    tone: 'success' | 'info' | 'error';
    text: string;
  } | null>(null);
  const [isSendingReset, setIsSendingReset] = useState(false);
  const [legalModal, setLegalModal] = useState<LegalModalType>(null);

  const errorBannerRef = useRef<HTMLDivElement | null>(null);

  const isBusy = isSubmittingAuth || isSigningInGoogle || isSendingReset;
  const activeError = localError || error;
  const pwStrength = useMemo(() => evaluatePasswordStrength(password), [password]);

  useEffect(() => {
    if (activeError && errorBannerRef.current) {
      errorBannerRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [activeError]);

  const clearFieldError = (key: FieldKey) => {
    setFieldErrors((prev) => {
      if (!prev[key]) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
    if (localError) setLocalError(null);
    if (error) onClearError();
  };

  const switchMode = (nextMode: AuthMode) => {
    setMode(nextMode);
    setLocalError(null);
    setFieldErrors({});
    setResetStatus(null);
    onClearError();
    if (nextMode !== 'forgot') {
      setPassword('');
      setConfirmPassword('');
      setShowPassword(false);
      setShowConfirmPassword(false);
    }
  };

  const handleForgotSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    setFieldErrors({});
    setResetStatus(null);
    onClearError();

    const trimmedEmail = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(trimmedEmail) || trimmedEmail.length > 120) {
      const msg = 'Please enter a valid email address.';
      setFieldErrors({ email: msg });
      setLocalError(msg);
      return;
    }

    setIsSendingReset(true);
    try {
      const outcome = await requestPasswordReset(trimmedEmail);
      if (outcome === 'local_only') {
        setResetStatus({
          tone: 'info',
          text: 'Password reset emails require Google/Firebase Auth to be configured. For local server accounts, contact your workspace administrator or sign in with Google.',
        });
      } else {
        setResetStatus({
          tone: 'success',
          text: 'If an account matches this email, a password reset link has been sent. Please check your inbox and spam folder.',
        });
      }
    } catch (err: any) {
      const code = err?.code || '';
      if (code === 'auth/user-not-found') {
        // Privacy-preserving message: never reveal whether an email exists
        setResetStatus({
          tone: 'success',
          text: 'If an account matches this email, a password reset link has been sent. Please check your inbox and spam folder.',
        });
      } else if (code === 'auth/too-many-requests') {
        setResetStatus({
          tone: 'error',
          text: 'Too many reset requests. Please wait a few minutes and try again.',
        });
      } else {
        setResetStatus({
          tone: 'error',
          text: err?.message || 'Unable to send reset link right now. Please try again later.',
        });
      }
    } finally {
      setIsSendingReset(false);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    setFieldErrors({});
    setResetStatus(null);
    onClearError();

    const trimmedEmail = email.trim().toLowerCase();
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

    if (mode === 'register') {
      const trimmedName = name.trim();
      const trimmedMobile = mobile.trim();
      const mobileDigits = trimmedMobile.replace(/\D/g, '');
      const mobilePattern = /^[+\d\s()-]{7,24}$/;

      const nextErrors: Partial<Record<FieldKey, string>> = {};

      // Validate strictly in top-to-bottom visual field order
      if (trimmedName.length < 2 || trimmedName.length > 80) {
        nextErrors.name = 'Please enter your full name (2 to 80 characters).';
      }
      if (!mobilePattern.test(trimmedMobile) || mobileDigits.length < 7 || mobileDigits.length > 15) {
        nextErrors.mobile = 'Please enter a valid mobile number (7–15 digits).';
      }
      if (!emailRegex.test(trimmedEmail) || trimmedEmail.length > 120) {
        nextErrors.email = 'Please enter a valid email address.';
      }
      if (password.length < 8 || password.length > 128) {
        nextErrors.password = 'Password must be between 8 and 128 characters.';
      }
      if (!confirmPassword || password !== confirmPassword) {
        nextErrors.confirmPassword = 'Passwords do not match. Please re-enter your password.';
      }

      const firstError =
        nextErrors.name ||
        nextErrors.mobile ||
        nextErrors.email ||
        nextErrors.password ||
        nextErrors.confirmPassword;

      if (firstError) {
        setFieldErrors(nextErrors);
        setLocalError(firstError);
        return;
      }

      await onRegister({
        name: trimmedName,
        email: trimmedEmail,
        mobile: trimmedMobile,
        password,
      });
    } else {
      const nextErrors: Partial<Record<FieldKey, string>> = {};
      if (!emailRegex.test(trimmedEmail) || trimmedEmail.length > 120) {
        nextErrors.email = 'Please enter a valid email address.';
      }
      if (!password) {
        nextErrors.password = 'Please enter your password to sign in.';
      }

      const firstError = nextErrors.email || nextErrors.password;
      if (firstError) {
        setFieldErrors(nextErrors);
        setLocalError(firstError);
        return;
      }

      await onLogin({
        email: trimmedEmail,
        password,
      });
    }
  };

  const inputClass = (hasError: boolean) =>
    `w-full pl-9 py-2.5 min-h-[44px] text-sm bg-[#FAFAF9] border rounded-lg text-[#18181B] placeholder:text-zinc-400 focus:outline-none focus:bg-white transition-colors ${
      hasError
        ? 'border-[#EF4444] focus:border-[#EF4444] bg-[#EF4444]/[0.03]'
        : 'border-stone-200 focus:border-[#3730A3]'
    }`;

  return (
    <div className="min-h-dvh bg-[#FAFAF9] text-[#18181B] flex flex-col">
      {/* Top Bar Contract: 3 clean zones */}
      <header className="w-full bg-white border-b border-stone-200 sticky top-0 z-20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-14 sm:h-16 flex items-center justify-between gap-3 sm:gap-8">
          <a
            href="#top"
            className="font-display text-base sm:text-lg font-bold tracking-tight text-[#3730A3] whitespace-nowrap shrink-0"
          >
            QA AI Mentor
          </a>

          <nav
            aria-label="Landing page navigation"
            className="hidden md:flex items-center gap-6 text-sm font-medium text-zinc-600"
          >
            <a href="#workflows" className="hover:text-[#3730A3] transition-colors whitespace-nowrap shrink-0">
              Workflows
            </a>
            <a href="#qa-standards" className="hover:text-[#3730A3] transition-colors whitespace-nowrap shrink-0">
              QA Matrix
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
              onClick={() => switchMode(mode === 'register' ? 'login' : 'register')}
              disabled={isBusy}
              className="px-3.5 sm:px-4 py-2 min-h-[40px] text-xs sm:text-sm font-semibold text-white bg-[#3730A3] rounded-lg hover:bg-[#312E81] transition-colors whitespace-nowrap shrink-0 disabled:opacity-60 cursor-pointer"
            >
              {mode === 'register' ? 'Sign In' : 'Create Account'}
            </button>
          </div>
        </div>
      </header>

      {/* Main Asymmetric Split */}
      <main id="top" className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 py-7 sm:py-12 space-y-12 sm:space-y-16">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-start">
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
              className="scroll-mt-20 bg-white border border-stone-200 rounded-xl p-4 sm:p-6 space-y-5 shadow-xs"
            >
              {/* Mode Switcher Tabs */}
              {mode !== 'forgot' ? (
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
              ) : (
                <div className="flex items-center justify-between border-b border-stone-200 pb-3">
                  <h2 className="font-display text-sm font-semibold text-[#18181B]">
                    Reset your password
                  </h2>
                  <button
                    type="button"
                    onClick={() => switchMode('login')}
                    className="inline-flex items-center gap-1 text-xs font-medium text-[#3730A3] hover:underline cursor-pointer"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    <span>Back to Sign In</span>
                  </button>
                </div>
              )}

              {activeError && (
                <div
                  ref={errorBannerRef}
                  role="alert"
                  className="scroll-mt-24 flex items-start gap-2.5 p-3.5 rounded-lg bg-[#EF4444]/10 border border-[#EF4444]/30 text-sm text-[#B91C1C]"
                >
                  <AlertCircle className="w-4 h-4 mt-0.5 shrink-0 text-[#EF4444]" />
                  <span>{activeError}</span>
                </div>
              )}

              {resetStatus && (
                <div
                  role={resetStatus.tone === 'error' ? 'alert' : 'status'}
                  className={`flex items-start gap-2.5 p-3.5 rounded-lg border text-xs leading-relaxed ${
                    resetStatus.tone === 'success'
                      ? 'bg-[#10B981]/10 border-[#10B981]/30 text-[#065F46]'
                      : resetStatus.tone === 'error'
                      ? 'bg-[#EF4444]/10 border-[#EF4444]/30 text-[#B91C1C]'
                      : 'bg-[#EEF2FF] border-[#3730A3]/25 text-[#312E81]'
                  }`}
                >
                  {resetStatus.tone === 'success' ? (
                    <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0 text-[#10B981]" />
                  ) : (
                    <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
                  )}
                  <span>{resetStatus.text}</span>
                </div>
              )}

              {mode === 'forgot' ? (
                <form onSubmit={handleForgotSubmit} className="space-y-4" noValidate>
                  <p className="text-xs text-zinc-600 leading-relaxed">
                    Enter your registered email address and we will send you a password reset link if your account uses Firebase Authentication.
                  </p>
                  <div className="space-y-1.5">
                    <label
                      htmlFor="auth-reset-email"
                      className="block text-xs font-semibold text-[#18181B]"
                    >
                      Email ID
                    </label>
                    <div className="relative">
                      <Mail className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        id="auth-reset-email"
                        type="email"
                        autoComplete="email"
                        inputMode="email"
                        maxLength={120}
                        required
                        aria-invalid={Boolean(fieldErrors.email)}
                        aria-describedby={fieldErrors.email ? 'err-reset-email' : undefined}
                        value={email}
                        onChange={(e) => {
                          setEmail(e.target.value);
                          clearFieldError('email');
                        }}
                        placeholder="name@company.com"
                        disabled={isBusy}
                        className={`${inputClass(Boolean(fieldErrors.email))} pr-3`}
                      />
                    </div>
                    {fieldErrors.email && (
                      <p id="err-reset-email" className="text-xs text-[#B91C1C]">
                        {fieldErrors.email}
                      </p>
                    )}
                  </div>

                  <button
                    type="submit"
                    disabled={isBusy}
                    className="w-full py-2.5 px-4 min-h-[46px] text-sm font-semibold text-white bg-[#3730A3] hover:bg-[#312E81] rounded-lg transition-colors cursor-pointer disabled:opacity-60"
                  >
                    {isSendingReset ? 'Sending Reset Link...' : 'Send Password Reset Link'}
                  </button>
                </form>
              ) : (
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
                            maxLength={80}
                            required
                            aria-invalid={Boolean(fieldErrors.name)}
                            aria-describedby={fieldErrors.name ? 'err-auth-name' : undefined}
                            value={name}
                            onChange={(e) => {
                              setName(e.target.value);
                              clearFieldError('name');
                            }}
                            placeholder="e.g., Priya Nair"
                            disabled={isBusy}
                            className={`${inputClass(Boolean(fieldErrors.name))} pr-3`}
                          />
                        </div>
                        {fieldErrors.name && (
                          <p id="err-auth-name" className="text-xs text-[#B91C1C]">
                            {fieldErrors.name}
                          </p>
                        )}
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
                            maxLength={24}
                            pattern="[-+0-9 ()]{7,24}"
                            required
                            aria-invalid={Boolean(fieldErrors.mobile)}
                            aria-describedby={fieldErrors.mobile ? 'err-auth-mobile' : undefined}
                            value={mobile}
                            onChange={(e) => {
                              setMobile(e.target.value);
                              clearFieldError('mobile');
                            }}
                            placeholder="e.g., +91 98765 43210"
                            disabled={isBusy}
                            className={`${inputClass(Boolean(fieldErrors.mobile))} pr-3`}
                          />
                        </div>
                        {fieldErrors.mobile && (
                          <p id="err-auth-mobile" className="text-xs text-[#B91C1C]">
                            {fieldErrors.mobile}
                          </p>
                        )}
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
                        maxLength={120}
                        required
                        aria-invalid={Boolean(fieldErrors.email)}
                        aria-describedby={fieldErrors.email ? 'err-auth-email' : undefined}
                        value={email}
                        onChange={(e) => {
                          setEmail(e.target.value);
                          clearFieldError('email');
                        }}
                        placeholder="name@company.com"
                        disabled={isBusy}
                        className={`${inputClass(Boolean(fieldErrors.email))} pr-3`}
                      />
                    </div>
                    {fieldErrors.email && (
                      <p id="err-auth-email" className="text-xs text-[#B91C1C]">
                        {fieldErrors.email}
                      </p>
                    )}
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <label
                        htmlFor="auth-password"
                        className="block text-xs font-semibold text-[#18181B]"
                      >
                        Password
                      </label>
                      {mode === 'login' && (
                        <button
                          type="button"
                          onClick={() => switchMode('forgot')}
                          className="text-[11px] font-medium text-[#3730A3] hover:underline cursor-pointer"
                        >
                          Forgot password?
                        </button>
                      )}
                    </div>
                    <div className="relative">
                      <Lock className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        id="auth-password"
                        type={showPassword ? 'text' : 'password'}
                        autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
                        required
                        minLength={mode === 'register' ? 8 : undefined}
                        maxLength={128}
                        aria-invalid={Boolean(fieldErrors.password)}
                        aria-describedby={fieldErrors.password ? 'err-auth-password' : undefined}
                        value={password}
                        onChange={(e) => {
                          setPassword(e.target.value);
                          clearFieldError('password');
                        }}
                        placeholder={
                          mode === 'register'
                            ? 'Create a password (8–128 characters)'
                            : 'Enter your password'
                        }
                        disabled={isBusy}
                        className={`${inputClass(Boolean(fieldErrors.password))} pr-11`}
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
                    {mode === 'register' && password.length > 0 && (
                      <div className="space-y-1 pt-0.5" aria-live="polite">
                        <div className="grid grid-cols-4 gap-1">
                          {[1, 2, 3, 4].map((step) => (
                            <span
                              key={step}
                              className={`h-1 rounded-full transition-colors ${
                                pwStrength.score >= step ? pwStrength.barClass : 'bg-stone-200'
                              }`}
                            />
                          ))}
                        </div>
                        <p className="text-[11px] text-zinc-500">
                          Password strength:{' '}
                          <span className="font-semibold text-[#18181B]">{pwStrength.label}</span>
                          <span className="ml-1.5 text-zinc-400">
                            (Use 12+ chars with mixed case &amp; numbers/symbols)
                          </span>
                        </p>
                      </div>
                    )}
                    {fieldErrors.password && (
                      <p id="err-auth-password" className="text-xs text-[#B91C1C]">
                        {fieldErrors.password}
                      </p>
                    )}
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
                          maxLength={128}
                          aria-invalid={Boolean(fieldErrors.confirmPassword)}
                          aria-describedby={
                            fieldErrors.confirmPassword ? 'err-auth-confirm-password' : undefined
                          }
                          value={confirmPassword}
                          onChange={(e) => {
                            setConfirmPassword(e.target.value);
                            clearFieldError('confirmPassword');
                          }}
                          placeholder="Re-enter your password"
                          disabled={isBusy}
                          className={`${inputClass(Boolean(fieldErrors.confirmPassword))} pr-11`}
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
                      {fieldErrors.confirmPassword && (
                        <p id="err-auth-confirm-password" className="text-xs text-[#B91C1C]">
                          {fieldErrors.confirmPassword}
                        </p>
                      )}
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
              )}

              {/* Quick Mode Switch Link */}
              {mode !== 'forgot' && (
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
              )}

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

            <div id="sync-rules" className="scroll-mt-20 pt-1 space-y-2 text-sm text-zinc-600">
              <h3 className="font-display text-sm font-semibold text-[#18181B]">
                Safe, spreadsheet-native write-back
              </h3>
              <p className="leading-relaxed">
                Every write to Google Sheets shows an explicit confirmation dialog listing the target tab, row range, and cell coordinates first. AI-authored cells and rows are highlighted in soft green (<span className="font-mono text-xs text-[#18181B] bg-[#C6EFCE] px-1.5 py-0.5 rounded">#C6EFCE</span>) with wrapped text so reviewers can verify changes immediately.
              </p>
            </div>
          </section>

          {/* Right Column: Structured Capability Ledger + Trust & QA Gate Card */}
          <div className="lg:col-span-7 space-y-6">
            <section
              id="workflows"
              className="scroll-mt-20 bg-white border border-stone-200 rounded-xl divide-y divide-stone-200"
            >
              <div className="px-4 sm:px-6 py-4 flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-display text-sm font-semibold text-[#18181B]">
                  Six Integrated QA Mentor Workflows
                </h2>
                <span className="text-xs text-[#3730A3] font-mono tabular-nums font-medium">
                  06 Modules · Redmine + Sheets
                </span>
              </div>

              {CAPABILITIES.map((item) => (
                <div key={item.index} className="px-4 sm:px-6 py-4 sm:py-5">
                  <div className="flex items-start gap-3">
                    <span className="w-7 shrink-0 font-mono text-xs text-[#F97316] pt-0.5 tabular-nums font-semibold">
                      {item.index}.
                    </span>
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-1 sm:gap-4">
                        <h3 className="font-display text-sm sm:text-base font-semibold text-[#18181B] leading-snug">
                          {item.title}
                        </h3>
                        <span className="text-xs text-zinc-500 whitespace-nowrap hidden sm:inline shrink-0">
                          {item.output}
                        </span>
                      </div>
                      <p className="text-xs sm:text-sm text-zinc-600 leading-relaxed">
                        {item.description}
                      </p>
                    </div>
                  </div>
                </div>
              ))}
            </section>

            {/* Trust, Security & 10-Point QA Gate Summary (balances column height cleanly) */}
            <section className="bg-white border border-stone-200 rounded-xl p-5 sm:p-6 space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-[#10B981] shrink-0" />
                  <h2 className="font-display text-sm font-semibold text-[#18181B]">
                    Senior QA Readiness &amp; Data Protection
                  </h2>
                </div>
                <span className="font-mono text-[11px] text-zinc-500 tabular-nums shrink-0">
                  10-Point Gate
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {PRE_REVIEW_CHECKLIST_10.slice(0, 6).map((item) => (
                  <div
                    key={item.id}
                    className="flex items-start gap-2 p-2.5 rounded-lg bg-[#FAFAF9] border border-stone-200/80 text-xs text-zinc-700 leading-snug"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5 text-[#10B981] shrink-0 mt-0.5" />
                    <span>
                      <strong className="font-semibold text-[#18181B]">{item.category}:</strong>{' '}
                      {item.text}
                    </span>
                  </div>
                ))}
              </div>

              <div className="pt-2 border-t border-stone-100 flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-600">
                <span>
                  OAuth access tokens stay strictly in memory. Playwright specs enforce role-based locators &amp; zero <code className="font-mono text-[11px] bg-stone-100 px-1 py-0.5 rounded">waitForTimeout</code>.
                </span>
                <a
                  href="#qa-standards"
                  className="font-semibold text-[#3730A3] hover:underline whitespace-nowrap shrink-0"
                >
                  View 10-Category Matrix →
                </a>
              </div>
            </section>
          </div>
        </div>

        {/* Public Preview: 10-Category Core Manual Testing Coverage Matrix */}
        <section
          id="qa-standards"
          className="scroll-mt-20 bg-white border border-stone-200 rounded-xl overflow-hidden"
        >
          <div className="px-4 sm:px-6 py-4 border-b border-stone-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-sm sm:text-base font-semibold text-[#18181B]">
                Core Manual Testing Coverage Matrix ({COVERAGE_MATRIX_10.length} Mandatory Categories)
              </h2>
              <p className="text-xs text-zinc-600 mt-0.5">
                Every workflow in QA AI Mentor checks these categories. Sign in to unlock interactive Module Checklists, RTM Gap Checker, Practice Sandbox, and Python/TS Playwright Hub.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                switchMode('register');
                document.getElementById('account-card')?.scrollIntoView({ behavior: 'smooth' });
              }}
              className="px-3.5 py-2 text-xs font-semibold text-[#3730A3] bg-[#EEF2FF] border border-[#3730A3]/20 rounded-lg hover:bg-[#3730A3]/15 transition-colors cursor-pointer whitespace-nowrap shrink-0 self-start sm:self-auto"
            >
              Open Full QA Hub After Sign-In
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-[#FAFAF9] border-b border-stone-200 text-[#18181B]">
                  <th className="py-2.5 px-4 font-semibold whitespace-nowrap">Category</th>
                  <th className="py-2.5 px-4 font-semibold min-w-[260px]">Core Scenarios to Always Include</th>
                  <th className="py-2.5 px-4 font-semibold min-w-[220px]">Common Missed Examples</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {COVERAGE_MATRIX_10.map((row) => (
                  <tr key={row.id} className="hover:bg-[#FAFAF9]/70 transition-colors">
                    <td className="py-2.5 px-4 font-semibold text-[#18181B] whitespace-nowrap align-top">
                      <span className="font-mono text-[#F97316] mr-1.5 tabular-nums">
                        {String(row.id).padStart(2, '0')}.
                      </span>
                      {row.category}
                    </td>
                    <td className="py-2.5 px-4 text-zinc-700 leading-relaxed align-top">
                      {row.coreScenarios}
                    </td>
                    <td className="py-2.5 px-4 text-zinc-500 leading-relaxed align-top">
                      {row.missedExamples}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </main>

      {/* Compact Footer with Privacy Policy & Terms */}
      <footer className="w-full bg-white border-t border-stone-200 mt-10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-5 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-zinc-500">
          <div className="flex items-center gap-2">
            <span className="font-display font-semibold text-[#3730A3]">QA AI Mentor</span>
            <span aria-hidden="true">·</span>
            <span>Manual QA &amp; Playwright Automation Workbench</span>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-4">
            <a href="#workflows" className="hover:text-[#3730A3] transition-colors">
              Workflows
            </a>
            <a href="#qa-standards" className="hover:text-[#3730A3] transition-colors">
              QA Matrix
            </a>
            <button
              type="button"
              onClick={() => setLegalModal('privacy')}
              className="hover:text-[#3730A3] transition-colors cursor-pointer"
            >
              Privacy Policy
            </button>
            <button
              type="button"
              onClick={() => setLegalModal('terms')}
              className="hover:text-[#3730A3] transition-colors cursor-pointer"
            >
              Terms of Service
            </button>
          </div>
        </div>
      </footer>

      {/* Inline Privacy / Terms Modal */}
      {legalModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="legal-modal-title"
          className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setLegalModal(null)}
        >
          <div
            className="bg-white border border-stone-200 rounded-xl max-w-lg w-full p-5 sm:p-6 space-y-4 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3 border-b border-stone-200 pb-3">
              <h2 id="legal-modal-title" className="font-display text-base font-semibold text-[#18181B]">
                {legalModal === 'privacy' ? 'Privacy Policy & Data Handling' : 'Terms of Service'}
              </h2>
              <button
                type="button"
                onClick={() => setLegalModal(null)}
                aria-label="Close modal"
                className="p-1.5 text-zinc-400 hover:text-[#18181B] rounded-md cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {legalModal === 'privacy' ? (
              <div className="space-y-3 text-xs text-zinc-700 leading-relaxed">
                <p>
                  <strong className="font-semibold text-[#18181B]">Google Sheets &amp; OAuth Tokens:</strong>{' '}
                  Google Sheets access tokens are kept strictly in browser memory during your active session and are never persisted in <code className="font-mono">localStorage</code> or <code className="font-mono">sessionStorage</code>. Every spreadsheet write requires your explicit confirmation.
                </p>
                <p>
                  <strong className="font-semibold text-[#18181B]">Account &amp; Workspace Storage:</strong>{' '}
                  Accounts authenticated with Google store Redmine issues, workspace preferences, and saved QA outputs in your scoped Firebase Firestore profile. Email/password accounts created locally are ephemeral to the active server instance.
                </p>
                <p>
                  <strong className="font-semibold text-[#18181B]">Uploaded QA Evidence:</strong>{' '}
                  Uploaded screenshots, videos, PDFs, and ZIP archives are processed safely in memory with path-traversal guards. Zero-byte and oversized files are rejected before analysis.
                </p>
              </div>
            ) : (
              <div className="space-y-3 text-xs text-zinc-700 leading-relaxed">
                <p>
                  QA AI Mentor is a productivity and learning workbench for software testers. AI-generated test cases, reviews, and Playwright scripts should always be verified by a human tester before execution against production systems.
                </p>
                <p>
                  Do not upload sensitive customer passwords, payment card data, or confidential production secrets into test stories, media uploads, or practice sandbox forms.
                </p>
                <p>
                  You retain ownership of your spreadsheets, test cases, and exported Playwright scripts. By using email alert features, you confirm you have permission to notify the configured recipient address.
                </p>
              </div>
            )}

            <div className="pt-2 flex justify-end">
              <button
                type="button"
                onClick={() => setLegalModal(null)}
                className="px-4 py-2 text-xs font-semibold text-white bg-[#3730A3] hover:bg-[#312E81] rounded-lg cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
