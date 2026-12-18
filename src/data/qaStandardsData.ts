export interface CoverageCategory {
  id: number;
  category: string;
  coreScenarios: string;
  missedExamples: string;
}

export interface ModuleChecklistItem {
  id: string;
  label: string;
  type: 'positive' | 'negative' | 'boundary' | 'state' | 'security' | 'ui';
}

export interface ModuleChecklist {
  id: string;
  module: string;
  summary: string;
  items: ModuleChecklistItem[];
}

export interface GoodVsBadExample {
  id: string;
  topic: string;
  bad: {
    title: string;
    steps: string;
    testData: string;
    expected: string;
    actual: string;
    flaw: string;
  };
  good: {
    testId: string;
    title: string;
    preconditions: string;
    steps: string[];
    testData: string;
    expected: string;
    actual: string;
    priority: string;
    severity: string;
  };
}

export interface PlaywrightComparisonSnippet {
  id: string;
  title: string;
  summary: string;
  pythonCode: string;
  tsCode: string;
}

export interface PreReviewItem {
  id: string;
  text: string;
  category: string;
}

export const COVERAGE_MATRIX_10: CoverageCategory[] = [
  {
    id: 1,
    category: 'Smoke & Sanity',
    coreScenarios:
      'App loads without console/5xx errors; navigation links work; primary CRUD actions execute end-to-end.',
    missedExamples: 'Broken redirect after login; blank screen on deep link.',
  },
  {
    id: 2,
    category: 'Positive (Happy Path)',
    coreScenarios:
      'Valid required fields only; valid required + optional fields; standard end-to-end business workflow.',
    missedExamples: 'Submitting with optional fields left blank causes unexpected error.',
  },
  {
    id: 3,
    category: 'Negative & Error Handling',
    coreScenarios:
      'Missing required fields; wrong data types; invalid formats; unauthorized action; invalid ID/URL.',
    missedExamples:
      'Clear, actionable error message shown; form keeps valid entered values instead of wiping them.',
  },
  {
    id: 4,
    category: 'Boundary Value & Equivalence Partitioning',
    coreScenarios:
      'Min - 1, Min, Min + 1, Max - 1, Max, Max + 1 for lengths, counts, amounts, dates, and file sizes.',
    missedExamples:
      '0, negative numbers, decimals where integers expected, leap-year/past/future dates, 1 char over limit.',
  },
  {
    id: 5,
    category: 'Format & Special Characters',
    coreScenarios:
      "Leading/trailing whitespace; unicode/accents; emojis; SQL/HTML-like characters (', \", <script>); copy-pasted text with spaces.",
    missedExamples: 'Spaces-only input bypassing "required" check; broken rendering of < or &.',
  },
  {
    id: 6,
    category: 'Duplicate & Idempotency',
    coreScenarios:
      'Double-clicking Submit; pressing Enter twice; re-submitting duplicate unique fields (email, code, username); refreshing right after POST.',
    missedExamples: 'Duplicate records created in the database or double payments/submissions.',
  },
  {
    id: 7,
    category: 'State, Persistence & Navigation',
    coreScenarios:
      'Hard page refresh (F5); browser Back/Forward after submit; Cancel/Reset button; edit then discard changes; pagination, sort, and search combined.',
    missedExamples: 'Filter resets on pagination; edited value reverts on reload; Back button re-submits form.',
  },
  {
    id: 8,
    category: 'Auth, Roles & Security Basics',
    coreScenarios:
      "Logged-out access to protected URL; Role A trying Role B's URL/action (horizontal & vertical access); session timeout; password masking & copy-paste; logout invalidates Back button.",
    missedExamples:
      'Protected page accessible by pasting URL; sensitive data left in URL query params or browser console.',
  },
  {
    id: 9,
    category: 'UI, Responsive & Cross-Browser',
    coreScenarios:
      'Desktop, tablet, mobile breakpoints; long text overflow/truncation; empty states ("No records found"); loading spinners; keyboard Tab/Enter order; basic contrast & labels.',
    missedExamples: 'Button clipped on mobile; table overflows off-screen; stuck spinner on API failure.',
  },
  {
    id: 10,
    category: 'Integration, API & File Handling',
    coreScenarios:
      'Network slow/offline; API returns 400/401/403/404/500; file upload wrong extension, oversized, 0-byte, corrupt, valid; email/notification triggers; date/timezone display.',
    missedExamples: 'UI hangs forever on 500 error; 0-byte file accepted; UTC vs. local timezone mismatch.',
  },
  {
    id: 11,
    category: 'API Contracts & Schema Validation',
    coreScenarios:
      'OpenAPI/JSON schema match, required vs. nullable keys, unexpected extra fields (mass assignment), wrong Content-Type, pagination cursors, and strict HTTP status codes (201 vs 200, 422 vs 500).',
    missedExamples: 'Backend returns 200 OK with an error body; frontend crashes when an optional array is null instead of [].',
  },
  {
    id: 12,
    category: 'Concurrency & Race Conditions',
    coreScenarios:
      'Two tabs editing the same record simultaneously, stale cache overwriting newer saves, rapid filter/search typing causing out-of-order responses, and parallel bulk actions.',
    missedExamples: 'Slow earlier search response overwrites newer search results; last write silently wipes a teammate’s edit.',
  },
  {
    id: 13,
    category: 'Accessibility (WCAG 2.2 AA)',
    coreScenarios:
      'Keyboard-only Tab/Shift+Tab/Escape flow, visible focus rings not obscured by sticky headers (2.4.11), 24×24px min touch targets (2.5.8), password copy-paste & accessible auth (3.3.7), redundant entry avoidance (3.3.8), screen-reader labels & role="alert".',
    missedExamples: 'Modal traps focus after closing; sticky bar hides focused button; OTP input blocks paste from password managers.',
  },
  {
    id: 14,
    category: 'Performance & Core Web Vitals',
    coreScenarios:
      'LCP ≤ 2.5s, INP ≤ 200ms, CLS ≤ 0.1; large lists (1,000+ rows), slow 3G throttling, image lazy-loading, reserved skeleton dimensions, and repeated-action memory leaks.',
    missedExamples: 'Table freezes UI on 500+ rows; late-loading banner shifts Submit button under cursor causing wrong clicks.',
  },
  {
    id: 15,
    category: 'Localization (i18n), Dates & Currencies',
    coreScenarios:
      'UTC vs. local timezone boundaries, DST switch days, Feb 29 leap years, decimal/thousands separators (1,000.50 vs 1.000,50), multi-currency rounding, non-Latin scripts (Hindi/Tamil/Arabic/CJK), and RTL layout mirroring.',
    missedExamples: 'Due date shifts back 1 day for UTC+5:30 / UTC-8 users; currency rounds to 3 decimals or overflows column.',
  },
  {
    id: 16,
    category: 'Compatibility & Environment Matrix (ISO 25010)',
    coreScenarios:
      'Chrome, Firefox, Safari/WebKit, Edge; iOS Safari & Android Chrome; zoom levels 100% / 125% / 200%; browser dark mode / reduced-motion preference; ad-blocker & third-party cookie restrictions.',
    missedExamples: 'Date picker breaks only on Safari WebKit; layout overlaps at 150%–200% browser zoom.',
  },
  {
    id: 17,
    category: 'Reliability, Fault Tolerance & Recovery (ISO 25010)',
    coreScenarios:
      'Offline/reconnect mid-submission, partial batch failures, graceful retry/backoff, draft auto-save recovery after tab crash, and safe rollback when a downstream step fails.',
    missedExamples: 'Half-saved parent record left orphaned when step 2 API fails; user loses a long form on brief Wi-Fi drop.',
  },
  {
    id: 18,
    category: 'Notifications, Emails & Deep Links',
    coreScenarios:
      'Transactional email delivery, deduplication (no spam loops), valid/expired deep-link targets, sender/subject accuracy, HTML rendering across clients, and unsubscribe/mute preferences.',
    missedExamples: 'Same pending alert email sent on every page reload; deep link opens a 404 when signed out.',
  },
  {
    id: 19,
    category: 'Data Privacy, PII & Audit Compliance',
    coreScenarios:
      'No passwords/tokens/PII in URL query strings, browser console, or error stack traces; CSV/export sanitization (formula injection =cmd|); account deletion / data export accuracy; audit trail timestamps.',
    missedExamples: 'Reset token leaks via Referer header; CSV cell starting with "=" executes in Excel.',
  },
  {
    id: 20,
    category: 'Observability, Logging & Error Diagnostics',
    coreScenarios:
      'Unique request/error IDs shown on 500 banners, clean structured logs without secrets, zero uncaught console errors or failed asset 404s, accurate analytics/status counters, and rollback smoke checks.',
    missedExamples: 'Generic "Something went wrong" with no retry or correlation ID; broken favicon/font 404s masked in prod.',
  },
];

export const ATOMIC_SCHEMA_FIELDS = [
  { field: 'Test Case ID', rule: 'Unique, module-prefixed ID (e.g., AUTH-TC-001).' },
  { field: 'Requirement / Story ID', rule: 'Linked ticket, Redmine ID, or acceptance criterion (e.g., REQ-AUTH-01).' },
  { field: 'Module / Feature', rule: 'Exact screen or functional area.' },
  { field: 'Coverage Category', rule: 'Tag from the 20-category matrix (e.g., BVA, BOLA Security, WCAG 2.2, Concurrency).' },
  {
    field: 'Test Title',
    rule: 'Concise action + condition (e.g., "Verify login fails with valid email and empty password").',
  },
  { field: 'Preconditions', rule: 'Exact starting state (user role, logged-in status, seed data).' },
  { field: 'Test Steps', rule: 'Numbered, atomic, unambiguous actions — one action per step.' },
  {
    field: 'Test Data',
    rule: 'Concrete values (never write "enter valid data" — write test.user@example.com or 256 chars).',
  },
  {
    field: 'Expected Result',
    rule: 'Measurable, observable outcome (UI message, HTTP status, DB/list state, URL change).',
  },
  {
    field: 'Actual Result',
    rule: 'Left blank before execution; recorded strictly from observation during testing (do not pre-fill).',
  },
  {
    field: 'Priority vs. Severity',
    rule: 'Priority (P1/P2/P3): Business urgency. Severity (Critical/High/Medium/Low): Technical impact.',
  },
  { field: 'Environment / Browser', rule: 'Device, OS, browser, viewport, and build version (e.g., Chrome 131 · 390×844).' },
  { field: 'Execution Status', rule: 'Not Run, Pass, Fail, Blocked, Skipped.' },
  { field: 'Bug ID / Reference', rule: 'Link to defect report when failed.' },
  { field: 'Last Executed & Owner', rule: 'Owner and execution date for auditability.' },
];

export const MODULE_CHECKLISTS: ModuleChecklist[] = [
  {
    id: 'auth',
    module: 'Login / Signup',
    summary: 'Authentication, password rules, session persistence, and recovery flows.',
    items: [
      { id: 'auth-1', label: 'Valid credentials sign in and redirect to expected landing route', type: 'positive' },
      { id: 'auth-2', label: 'Empty & whitespace-only required fields trigger inline errors in top-to-bottom order', type: 'negative' },
      { id: 'auth-3', label: 'Password min-1 (7 chars), min (8 chars), max (128 chars), and max+1 (129 chars)', type: 'boundary' },
      { id: 'auth-4', label: 'Duplicate email registration returns clear error without leaking internal stack', type: 'negative' },
      { id: 'auth-5', label: 'Password masking toggle works and password never appears in URL or console logs', type: 'security' },
      { id: 'auth-6', label: 'Forgot/reset password flow handles valid and unknown emails safely', type: 'state' },
      { id: 'auth-7', label: 'Hard refresh (F5) preserves valid session; logout invalidates Back button', type: 'state' },
      { id: 'auth-8', label: 'Mobile (390px) & keyboard Tab/Enter navigation work without overlap', type: 'ui' },
    ],
  },
  {
    id: 'forms',
    module: 'Forms & Validation',
    summary: 'Required fields, BVA/EP, special characters, and double-submit safety.',
    items: [
      { id: 'form-1', label: 'Submit with required fields only (optional fields blank) succeeds', type: 'positive' },
      { id: 'form-2', label: 'Invalid email, phone (<7 or >15 digits), and malformed URL rejected with clear copy', type: 'negative' },
      { id: 'form-3', label: 'Form preserves valid entered values when one field fails validation', type: 'ui' },
      { id: 'form-4', label: 'Exact Min-1, Min, Max, Max+1 tested on text lengths, numbers, and dates', type: 'boundary' },
      { id: 'form-5', label: "Special characters (', \", <script>, &, emojis, Unicode) safely escaped", type: 'negative' },
      { id: 'form-6', label: 'Double-click Submit or pressing Enter twice does not create duplicate records', type: 'state' },
      { id: 'form-7', label: 'Cancel/Reset restores initial state without unintended save', type: 'state' },
      { id: 'form-8', label: 'Error alerts carry role="alert" and inputs set aria-invalid="true"', type: 'ui' },
    ],
  },
  {
    id: 'search',
    module: 'Search, Filter & Sort',
    summary: 'Query accuracy, combined filters, pagination, and empty states.',
    items: [
      { id: 'srch-1', label: 'Exact, partial, and case-insensitive search queries return expected rows', type: 'positive' },
      { id: 'srch-2', label: 'No-results search shows clear empty state ("No records found") and reset action', type: 'ui' },
      { id: 'srch-3', label: 'Leading/trailing spaces and special characters (% _ < > & \') do not break query', type: 'negative' },
      { id: 'srch-4', label: 'Search + Filter + Sort remain intact when switching pagination pages', type: 'state' },
      { id: 'srch-5', label: 'Numeric and date columns sort numerically/chronologically (not alphabetically)', type: 'boundary' },
      { id: 'srch-6', label: 'Clearing search restores full list cleanly without stale spinner', type: 'state' },
    ],
  },
  {
    id: 'crud',
    module: 'CRUD Tables',
    summary: 'Create, Read, Update, Delete integrity and reload persistence.',
    items: [
      { id: 'crud-1', label: 'Create record → appears in list → persists after hard refresh (F5)', type: 'state' },
      { id: 'crud-2', label: 'Edit record → save → updated values persist after reload and re-login', type: 'state' },
      { id: 'crud-3', label: 'Edit record → cancel/discard → original values stay untouched', type: 'negative' },
      { id: 'crud-4', label: 'Delete shows explicit confirmation dialog and removes record cleanly', type: 'security' },
      { id: 'crud-5', label: 'Zero records state renders 0% progress (no NaN%) and friendly CTA', type: 'boundary' },
      { id: 'crud-6', label: 'Long cell text truncates/wraps without pushing table buttons off-screen', type: 'ui' },
    ],
  },
  {
    id: 'upload',
    module: 'File Upload & ZIP',
    summary: 'Extensions, zero-byte files, oversized limits, corrupt files, and Zip Slip safety.',
    items: [
      { id: 'upl-1', label: 'Supported file formats upload and preview/parse cleanly', type: 'positive' },
      { id: 'upl-2', label: 'Unsupported extensions (.exe, .sh, renamed fake .png) rejected clearly', type: 'negative' },
      { id: 'upl-3', label: '0-byte empty file rejected with clear validation message', type: 'boundary' },
      { id: 'upl-4', label: 'Oversized file (Max + 1 byte) fails gracefully without hanging UI', type: 'boundary' },
      { id: 'upl-5', label: 'Corrupt or password-protected ZIP shows readable error', type: 'negative' },
      { id: 'upl-6', label: 'ZIP path-traversal entries (../../evil) skipped/blocked safely', type: 'security' },
    ],
  },
  {
    id: 'checkout',
    module: 'Checkout / Payments',
    summary: 'Totals, coupons, rounding, idempotency, and declined/timeout handling.',
    items: [
      { id: 'pay-1', label: 'Subtotal, tax, discount, and grand total match exact decimal rounding', type: 'positive' },
      { id: 'pay-2', label: 'Double-clicking Pay Now / refreshing confirmation page never charges twice', type: 'state' },
      { id: 'pay-3', label: 'Quantity 0, negative, decimal, and stock max+1 rejected cleanly', type: 'boundary' },
      { id: 'pay-4', label: 'Expired, invalid, and already-used coupon codes show actionable errors', type: 'negative' },
      { id: 'pay-5', label: 'Gateway timeout / 500 error rolls back order state and preserves cart', type: 'state' },
    ],
  },
  {
    id: 'rbac',
    module: 'Permissions / RBAC',
    summary: 'Horizontal/vertical access guards and session revocation.',
    items: [
      { id: 'rbac-1', label: 'Logged-out user pasting protected deep link redirects to Sign In', type: 'security' },
      { id: 'rbac-2', label: 'Standard user cannot view/call Admin routes or API endpoints (403)', type: 'security' },
      { id: 'rbac-3', label: 'User A cannot read/edit/delete User B records by modifying ID in URL/API', type: 'security' },
      { id: 'rbac-4', label: 'Expired token triggers non-destructive re-auth without wiping unsaved work', type: 'state' },
      { id: 'rbac-5', label: 'Mass-assignment attempt (sending role: "admin" in JSON body) is ignored/rejected', type: 'security' },
    ],
  },
  {
    id: 'api',
    module: 'REST API & Contracts',
    summary: 'OWASP API Security Top 10, schema rules, status codes, rate limits, and idempotency.',
    items: [
      { id: 'api-1', label: 'Valid payload matches OpenAPI/JSON schema, types, and expected status (200/201/204)', type: 'positive' },
      { id: 'api-2', label: 'Malformed JSON, missing Content-Type, and invalid field types return 400/422 (never 500)', type: 'negative' },
      { id: 'api-3', label: 'Unauthenticated call returns 401; wrong role or other user resource ID returns 403/404 (BOLA)', type: 'security' },
      { id: 'api-4', label: 'Invalid or unknown resource ID returns clean 404 without internal stack trace', type: 'negative' },
      { id: 'api-5', label: 'Pagination boundaries tested: limit=0, limit=max+1, negative offset, empty page', type: 'boundary' },
      { id: 'api-6', label: 'Repeated POST with same Idempotency-Key / unique key does not duplicate records', type: 'state' },
      { id: 'api-7', label: 'CORS headers, CSP, and rate-limiting (429 Too Many Requests) behave safely', type: 'security' },
    ],
  },
  {
    id: 'a11y',
    module: 'WCAG 2.2 Accessibility',
    summary: 'Inclusive navigation, focus visibility, pointer targets, and accessible authentication.',
    items: [
      { id: 'a11y-1', label: 'Full core flow completable via keyboard only (Tab, Shift+Tab, Enter, Space, Esc)', type: 'ui' },
      { id: 'a11y-2', label: 'Focused control is never hidden behind sticky headers, cookie bars, or modals (2.4.11)', type: 'ui' },
      { id: 'a11y-3', label: 'Interactive buttons and icons meet minimum 24×24 CSS px target size (2.5.8)', type: 'boundary' },
      { id: 'a11y-4', label: 'Login/OTP fields allow paste and password managers without cognitive puzzles (3.3.7)', type: 'security' },
      { id: 'a11y-5', label: 'Multi-step forms avoid re-asking previously entered data in the same flow (3.3.8)', type: 'state' },
      { id: 'a11y-6', label: 'Text contrast >= 4.5:1 (3:1 large text); errors use role="alert" and clear wording', type: 'ui' },
    ],
  },
  {
    id: 'perf',
    module: 'Performance & Core Web Vitals',
    summary: 'Google CWV thresholds (LCP, INP, CLS), throttling, and large-dataset stability.',
    items: [
      { id: 'perf-1', label: 'Largest Contentful Paint (LCP) stays <= 2.5s on initial view load', type: 'positive' },
      { id: 'perf-2', label: 'Interaction to Next Paint (INP) stays <= 200ms during search, filter, and modal clicks', type: 'ui' },
      { id: 'perf-3', label: 'Cumulative Layout Shift (CLS) stays <= 0.1 when async API cards/banners load', type: 'ui' },
      { id: 'perf-4', label: 'Large datasets (500–1,000 rows) paginate/render smoothly without freezing main thread', type: 'boundary' },
      { id: 'perf-5', label: 'Slow 3G throttling displays skeletons/spinners and recovers cleanly on timeout', type: 'state' },
      { id: 'perf-6', label: 'Rapidly changing filters/searches cancels or ignores stale out-of-order responses', type: 'negative' },
    ],
  },
  {
    id: 'i18n',
    module: 'Localization & Timezones',
    summary: 'Date boundaries, UTC/local offsets, currencies, Unicode, and text expansion.',
    items: [
      { id: 'i18n-1', label: 'Dates stored in UTC display correctly across UTC-8, UTC+0, and UTC+5:30 timezones', type: 'boundary' },
      { id: 'i18n-2', label: 'Leap-year date (Feb 29), month-end (30/31), and past/future limits handled cleanly', type: 'boundary' },
      { id: 'i18n-3', label: 'Non-Latin scripts (Hindi, Tamil, Arabic, CJK) and accents save and render accurately', type: 'positive' },
      { id: 'i18n-4', label: 'Currency decimals, negative amounts, and thousands separators round accurately', type: 'boundary' },
      { id: 'i18n-5', label: 'Long translated labels (+30–40% length) wrap without clipping primary CTA buttons', type: 'ui' },
    ],
  },
  {
    id: 'notify',
    module: 'Notifications & Emails',
    summary: 'Trigger accuracy, deduplication, deep links, and CSV/export data hygiene.',
    items: [
      { id: 'not-1', label: 'Expected alert/email triggers once when condition is met (no duplicate spam)', type: 'state' },
      { id: 'not-2', label: 'Deep links inside emails/notifications route cleanly when signed out and signed in', type: 'positive' },
      { id: 'not-3', label: 'Sensitive data (passwords, full tokens, PII) never appears in email subject or URL params', type: 'security' },
      { id: 'not-4', label: 'Exported CSV escapes formula prefixes (=, +, -, @) to prevent spreadsheet injection', type: 'security' },
      { id: 'not-5', label: 'Failed email/notification provider degrades gracefully without breaking primary save', type: 'negative' },
    ],
  },
];

export const GOOD_VS_BAD_EXAMPLES: GoodVsBadExample[] = [
  {
    id: 'ex-login',
    topic: 'Login Validation (Negative)',
    bad: {
      title: 'Check login error',
      steps: 'Try invalid login and verify error.',
      testData: 'Enter wrong password',
      expected: 'It works properly / shows error',
      actual: 'Error shown (pre-filled before running)',
      flaw: 'Vague title, non-atomic steps, no concrete test data, ambiguous expected result, pre-filled actual result.',
    },
    good: {
      testId: 'AUTH-TC-004',
      title: 'Verify login fails with valid email and empty password',
      preconditions: 'User is signed out and on /login.',
      steps: [
        'Enter registered email address into the Email ID field.',
        'Leave the Password field empty.',
        'Click the "Sign In with Password" button.',
      ],
      testData: 'Email ID: qa.mentor@example.com | Password: "" (empty)',
      expected:
        'The system should remain on /login, set aria-invalid="true" on Password, and display inline error "Please enter your password to sign in." without clearing Email ID.',
      actual: '',
      priority: 'P1',
      severity: 'High',
    },
  },
  {
    id: 'ex-bva',
    topic: 'Registration Name Boundary (BVA)',
    bad: {
      title: 'Test name field',
      steps: 'Enter short name and click Register.',
      testData: 'bad name',
      expected: 'Name is invalid',
      actual: 'Fail',
      flaw: 'Doesn’t test exact Min-1 boundary, doesn’t specify rule (min 2 chars), doesn’t mention whitespace-only handling.',
    },
    good: {
      testId: 'REG-TC-002',
      title: 'Verify Full Name rejects 1-character and whitespace-only values (Min - 1)',
      preconditions: 'User is on the Register tab with blank form fields.',
      steps: [
        'Enter "A" into the Full Name field.',
        'Enter valid Mobile Number, Email ID, Password, and Confirm Password.',
        'Click "Register & Open Workspace".',
        'Repeat step 1 with "   " (3 spaces only).',
      ],
      testData: 'Full Name: "A" (1 char), then "   " (whitespace only) | Mobile: +91 98765 43210 | Email: test.qa@example.com',
      expected:
        'The system should block submission in both attempts, highlight Full Name with an inline error "Please enter your full name (2 to 80 characters).", and create no account.',
      actual: '',
      priority: 'P2',
      severity: 'Medium',
    },
  },
  {
    id: 'ex-persist',
    topic: 'CRUD State & Persistence',
    bad: {
      title: 'Update Redmine status',
      steps: 'Change status to Complete and see toast.',
      testData: 'Any issue',
      expected: 'Status updates to Complete.',
      actual: 'Toast appeared',
      flaw: 'Verifies only the UI toast — skips hard refresh (F5), completion % sync, and pending alert count update.',
    },
    good: {
      testId: 'RM-TC-007',
      title: 'Verify status change to Complete persists after hard refresh and updates KPI count',
      preconditions: 'Signed in user has 1 Pending Redmine issue (#RM-101, 50%).',
      steps: [
        'Open Redmine Tracker and mark issue #RM-101 as Complete.',
        'Verify completion percentage automatically updates to 100% and pending badge decrements by 1.',
        'Press F5 (hard page refresh) and re-open Redmine Tracker and Dashboard.',
      ],
      testData: 'Issue: #RM-101 | Initial: Pending (50%) → Target: Complete (100%)',
      expected:
        'The system should persist Complete (100%) after F5 reload, show 0 pending alerts on Dashboard, and prevent duplicate pending alert emails for #RM-101.',
      actual: '',
      priority: 'P1',
      severity: 'High',
    },
  },
  {
    id: 'ex-bola',
    topic: 'API Authorization / BOLA (OWASP)',
    bad: {
      title: 'Check security on issues API',
      steps: 'Try calling API with another account.',
      testData: 'Different user token',
      expected: 'Access denied',
      actual: '',
      flaw: 'Doesn’t specify exact endpoint, HTTP status code (403/404), response body safety, or confirm data wasn’t modified.',
    },
    good: {
      testId: 'SEC-API-003',
      title: 'Verify User B cannot read or delete User A Redmine issue by ID (BOLA)',
      preconditions: 'User A owns issue id="rm-101". User B is signed in with a valid standard account token.',
      steps: [
        'Send GET /api/redmine/issues/rm-101 with User B Authorization Bearer token.',
        'Send DELETE /api/redmine/issues/rm-101 with User B Authorization Bearer token.',
        'Re-query GET /api/redmine/issues/rm-101 as User A.',
      ],
      testData: 'Target ID: rm-101 | Actor: qa.userB@example.com (non-owner)',
      expected:
        'Both User B requests return HTTP 403 or 404 with no record fields leaked in JSON, and User A still reads rm-101 intact.',
      actual: '',
      priority: 'P1',
      severity: 'Critical',
    },
  },
  {
    id: 'ex-wcag',
    topic: 'Accessibility — WCAG 2.2 Auth & Targets',
    bad: {
      title: 'Check accessibility on mobile',
      steps: 'Look at login page on phone and verify it looks accessible.',
      testData: 'Phone',
      expected: 'Looks good',
      actual: '',
      flaw: 'Subjective visual check with no keyboard flow, paste test, target size measurement, or WCAG criterion reference.',
    },
    good: {
      testId: 'ACC-AUTH-002',
      title: 'Verify login allows password paste and meets 24×24px minimum target size (WCAG 2.2)',
      preconditions: 'User opens /login at 390×844 viewport (mobile profile).',
      steps: [
        'Copy a password string to clipboard and paste it into the Password field (Ctrl/Cmd+V).',
        'Press Tab through Email, Password, Show/Hide toggle, and Sign In button.',
        'Measure bounding box height and width of the Show/Hide toggle button.',
      ],
      testData: 'Viewport: 390×844 | Pasted value: "TestPass#2026"',
      expected:
        'Paste succeeds (WCAG 3.3.7), every control shows a visible unobscured focus ring (WCAG 2.4.11), and icon button bounding box is at least 24×24 CSS px (WCAG 2.5.8).',
      actual: '',
      priority: 'P2',
      severity: 'Medium',
    },
  },
];

export const PLAYWRIGHT_SNIPPETS: PlaywrightComparisonSnippet[] = [
  {
    id: 'pw-forms',
    title: 'Forms, Role-Based Locators & Web-First Assertions',
    summary: 'Zero waitForTimeout — uses user-facing getByLabel/getByRole and auto-retrying expect().',
    pythonCode: `from playwright.sync_api import Page, expect

def test_login_shows_error_for_empty_password(page: Page):
    page.goto("https://your-app.example.com/login")
    page.get_by_label("Email ID").fill("qa.user@example.com")
    page.get_by_role("button", name="Sign In with Password").click()

    # Auto-waiting assertion (no time.sleep / wait_for_timeout)
    expect(page.get_by_role("alert").first).to_contain_text("password")
    expect(page).to_have_url("https://your-app.example.com/login")`,
    tsCode: `import { test, expect } from '@playwright/test';

test('login shows error for empty password', async ({ page }) => {
  await page.goto('/login');
  await page.getByLabel('Email ID').fill('qa.user@example.com');
  await page.getByRole('button', { name: /sign in with password/i }).click();

  // Auto-waiting web-first assertion (no waitForTimeout)
  await expect(page.getByRole('alert').first()).toContainText(/password/i);
  await expect(page).toHaveURL(/login/);
});`,
  },
  {
    id: 'pw-param',
    title: 'Parameterized Boundary & Negative Tests',
    summary: 'Cover empty, whitespace, max+1, and malformed inputs without duplicating test code.',
    pythonCode: `import pytest
from playwright.sync_api import Page, expect

@pytest.mark.parametrize("bad_email, expected_error", [
    ("", "valid email"),
    ("   ", "valid email"),
    ("a" * 121 + "@example.com", "valid email"),
    ("invalid-email", "valid email"),
])
def test_email_validation(page: Page, bad_email: str, expected_error: str):
    page.goto("https://your-app.example.com")
    page.get_by_role("tab", name="Register").click()
    page.get_by_label("Full Name").fill("Priya Nair")
    page.get_by_label("Mobile Number").fill("+91 98765 43210")
    page.get_by_label("Email ID").fill(bad_email)
    page.get_by_role("button", name="Register & Open Workspace").click()
    expect(page.get_by_role("alert").first).to_contain_text(expected_error)`,
    tsCode: `import { test, expect } from '@playwright/test';

const invalidEmails = ['', '   ', 'invalid-email', \`\${'a'.repeat(121)}@example.com\`];

for (const badEmail of invalidEmails) {
  test(\`rejects invalid email: "\${badEmail.slice(0, 20)}"\`, async ({ page }) => {
    await page.goto('/');
    await page.getByRole('tab', { name: /register/i }).click();
    await page.getByLabel('Full Name').fill('Priya Nair');
    await page.getByLabel('Mobile Number').fill('+91 98765 43210');
    await page.getByLabel('Email ID').fill(badEmail);
    await page.getByRole('button', { name: /register & open workspace/i }).click();
    await expect(page.getByRole('alert').first()).toContainText(/valid email/i);
  });
}`,
  },
  {
    id: 'pw-mock',
    title: 'Network Mocking (500 Error & Empty State)',
    summary: 'Deterministically verify error banners and empty states via page.route().',
    pythonCode: `from playwright.sync_api import Page, expect

def test_handles_500_api_error_gracefully(page: Page):
    page.route("**/api/redmine/issues", lambda route: route.fulfill(
        status=500,
        content_type="application/json",
        body='{"error": "Internal server error"}'
    ))
    page.goto("https://your-app.example.com")
    expect(page.get_by_role("alert")).to_be_visible()`,
    tsCode: `import { test, expect } from '@playwright/test';

test('handles 500 API error gracefully', async ({ page }) => {
  await page.route('**/api/redmine/issues', async (route) => {
    await route.fulfill({
      status: 500,
      contentType: 'application/json',
      body: JSON.stringify({ error: 'Internal server error' }),
    });
  });

  await page.goto('/');
  await expect(page.getByRole('alert')).toBeVisible();
});`,
  },
  {
    id: 'pw-auth',
    title: 'Reusable Auth State (storageState) & Isolation',
    summary: 'Sign in once in setup, reuse session cookies/storage across parallel workers.',
    pythonCode: `# auth_setup.py — run once before tests
def test_save_auth_state(page):
    page.goto("https://your-app.example.com")
    page.get_by_label("Email ID").fill("qa@example.com")
    page.get_by_label("Password").fill("StrongPass#123")
    page.get_by_role("button", name="Sign In with Password").click()
    page.wait_for_url("**/dashboard")
    page.context.storage_state(path="playwright/.auth/user.json")`,
    tsCode: `// tests/auth.setup.js
import { test as setup, expect } from '@playwright/test';

const authFile = 'playwright/.auth/user.json';

setup('authenticate once', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('Email ID').fill(process.env.QA_EMAIL || '');
  await page.getByLabel('Password').fill(process.env.QA_PASSWORD || '');
  await page.getByRole('button', { name: /sign in with password/i }).click();
  await expect(page.getByRole('heading', { name: /dashboard/i })).toBeVisible();
  await page.context().storageState({ path: authFile });
});`,
  },
  {
    id: 'pw-table',
    title: 'Dynamic Tables, Filtering & Responsive Overflow',
    summary: 'Verify combined search/sort rows and zero horizontal overflow on mobile viewports.',
    pythonCode: `def test_table_filter_and_mobile_layout(page):
    page.set_viewport_size({"width": 390, "height": 844})
    page.goto("https://your-app.example.com")
    has_overflow = page.evaluate(
        "() => document.documentElement.scrollWidth > document.documentElement.clientWidth"
    )
    assert not has_overflow, "Unexpected horizontal overflow at 390px"`,
    tsCode: `import { test, expect } from '@playwright/test';

test('no horizontal overflow on mobile 390x844', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth > document.documentElement.clientWidth
  );
  expect(overflow).toBe(false);
});`,
  },
  {
    id: 'pw-api-bola',
    title: 'API Contract & Health / Auth Guard Checks',
    summary: 'Test HTTP status codes, JSON shapes, and 401/403 guards directly with the request fixture.',
    pythonCode: `def test_api_health_and_unauth_guard(playwright):
    api = playwright.request.new_context(base_url="https://your-app.example.com")
    health = api.get("/api/health")
    assert health.status == 200
    assert health.json().get("ok") is True

    # Unauthenticated call to protected route must fail with 401/403
    res = api.get("/api/admin/users")
    assert res.status in (401, 403)`,
    tsCode: `import { test, expect } from '@playwright/test';

test('health endpoint returns 200 and protected API rejects unauth', async ({ request }) => {
  const health = await request.get('/api/health');
  expect(health.status()).toBe(200);

  const protectedRes = await request.get('/api/admin/users');
  expect([401, 403]).toContain(protectedRes.status());
});`,
  },
  {
    id: 'pw-a11y-cwv',
    title: 'Accessibility Target Size & Console Error Gate',
    summary: 'Catch uncaught console errors and WCAG 2.2 minimum 24×24px targets on every run.',
    pythonCode: `def test_zero_console_errors_and_target_size(page):
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto("https://your-app.example.com")

    btn = page.get_by_role("button").first
    box = btn.bounding_box()
    assert box is not None and box["width"] >= 24 and box["height"] >= 24
    assert len(errors) == 0, f"Uncaught page errors: {errors}"`,
    tsCode: `import { test, expect } from '@playwright/test';

test('zero page errors and WCAG 2.2 target size >= 24px', async ({ page }) => {
  const pageErrors: string[] = [];
  page.on('pageerror', (err) => pageErrors.push(err.message));

  await page.goto('/');
  const box = await page.getByRole('button').first().boundingBox();
  expect(box).not.toBeNull();
  expect(box!.width).toBeGreaterThanOrEqual(24);
  expect(box!.height).toBeGreaterThanOrEqual(24);
  expect(pageErrors).toEqual([]);
});`,
  },
];

export const PLAYWRIGHT_SUITE_CHECKLIST = [
  'Page Object Model (POM): Separate locators & actions from assertions.',
  'Test Isolation & Fixtures: Each test creates/cleans its own data for parallel runs.',
  'Reusable Auth State (storageState): Log in once in setup to keep suites fast.',
  'Negative & Network Mocking (page.route): Simulate 500s, timeouts, and empty payloads.',
  'Parameterized Boundary Tests: Cover empty, whitespace, min-1, max+1, and special chars.',
  'API Contract & Auth Checks: Verify status codes (200/400/401/403/404) via request fixture.',
  'Accessibility Smoke (@axe-core/playwright): Automate WCAG 2.2 AA contrast, label, and role rules.',
  'Visual Regression (toHaveScreenshot): Protect critical layouts and charts against CSS drift.',
  'Console & Pageerror Gate: Fail tests on uncaught exceptions or unexpected 5xx responses.',
  'Cross-Browser & Mobile Projects: Chromium, Firefox, WebKit, and Pixel 7 / mobile viewport.',
  'Soft Assertions (expect.soft): Collect non-blocking UI checks without hiding later failures.',
  'Debugging Artifacts: trace="on-first-retry", screenshot="only-on-failure", video="retain-on-failure".',
  'CI/CD & Reporting: GitHub Actions on PRs/pushes with published HTML reports.',
  'Zero Flaky Anti-Patterns: No hardcoded sleep() / waitForTimeout, no nth-child CSS selectors.',
];

export const PRE_REVIEW_CHECKLIST_10: PreReviewItem[] = [
  { id: 'pr-1', category: 'Traceability', text: 'Every requirement / acceptance criterion maps to at least one test case (happy + negative).' },
  { id: 'pr-2', category: 'Validation', text: 'All mandatory fields have empty, whitespace-only, and invalid-format cases.' },
  { id: 'pr-3', category: 'Boundaries', text: 'Numeric, text-length, date, and file-size fields include exact boundary values (min-1, min, max, max+1).' },
  { id: 'pr-4', category: 'Idempotency', text: 'Duplicate submit / double-click / refresh-after-submit behavior is tested.' },
  { id: 'pr-5', category: 'Persistence', text: 'Persistence is verified after hard refresh (F5) and re-login.' },
  { id: 'pr-6', category: 'Security', text: 'Unauthorized / wrong-role / logged-out direct URL access is tested.' },
  { id: 'pr-7', category: 'API & BOLA', text: 'REST/API status codes (400/401/403/404/429/500), schema contracts, and cross-user ID access (BOLA) are covered.' },
  { id: 'pr-8', category: 'Error States', text: 'Error messages, empty states, and loading states are verified (including 4xx/5xx API failures).' },
  { id: 'pr-9', category: 'Concurrency', text: 'Rapid filter/search race conditions, two-tab edits, and offline/retry recovery are checked.' },
  { id: 'pr-10', category: 'Accessibility', text: 'WCAG 2.2 AA basics checked: keyboard flow, focus not obscured, 24×24px targets, paste-friendly login, ARIA alerts.' },
  { id: 'pr-11', category: 'Performance', text: 'Core Web Vitals thresholds considered (LCP <= 2.5s, INP <= 200ms, CLS <= 0.1) plus large-list sanity.' },
  { id: 'pr-12', category: 'Localization', text: 'UTC vs. local timezone, leap-year dates, currencies, and Unicode / non-Latin input are tested.' },
  { id: 'pr-13', category: 'Privacy & Exports', text: 'No PII/passwords/tokens leaked in URL/console/logs; CSV exports neutralize formula injection.' },
  { id: 'pr-14', category: 'Responsive', text: 'Responsive viewports (desktop + tablet + mobile) and at least two browsers are checked.' },
  { id: 'pr-15', category: 'Test Schema', text: 'Test data is concrete and specific; steps are atomic; Expected vs. Actual Results are separate.' },
  { id: 'pr-16', category: 'Automation', text: 'Core smoke, API, and validation paths are covered in Playwright with role-based locators and zero hardcoded sleeps.' },
];

export const ACCESSIBILITY_PERF_BASICS = [
  { title: 'Keyboard Navigation', detail: 'Every interactive button, tab, link, and modal must be reachable via Tab/Shift+Tab and activated with Enter/Space.' },
  { title: 'Focus Not Obscured (WCAG 2.4.11)', detail: 'Sticky headers, cookie banners, and session-timeout popups must never completely hide the currently focused element.' },
  { title: 'Target Size Minimum (WCAG 2.5.8)', detail: 'Interactive buttons, checkboxes, and icon controls keep at least a 24×24 CSS pixel hit area (44×44px recommended on mobile).' },
  { title: 'Accessible Auth (WCAG 3.3.7)', detail: 'Allow password copy-paste, password managers, and non-puzzle MFA alternatives so users aren’t blocked by cognitive barriers.' },
  { title: 'Dragging Alternatives & Redundant Entry (2.5.7 / 3.3.8)', detail: 'Provide click alternatives to drag sliders/CAPTCHAs and auto-populate previously entered data in multi-step forms.' },
  { title: 'Form Labels & Error Linking', detail: 'Every input has an explicit <label htmlFor>, sets aria-invalid="true" on error, and links inline copy via aria-describedby.' },
  { title: 'Color Contrast & Focus Rings', detail: 'Body text maintains >= 4.5:1 contrast; focus-visible outlines are clearly visible on dark and light surfaces.' },
  { title: 'LCP <= 2.5s (Loading Speed)', detail: 'Keep initial main content fast via indexed API queries, caching headers, and compressed/lazy-loaded images.' },
  { title: 'INP <= 200ms (Responsiveness)', detail: 'Avoid blocking the main thread on button clicks, searches, or large JSON parses; show immediate pending feedback.' },
  { title: 'CLS <= 0.1 (Visual Stability)', detail: 'Reserve explicit dimensions for async API cards, tables, and alert banners so layout never jumps while loading.' },
];

export const TEST_DESIGN_TECHNIQUES = [
  {
    name: 'Equivalence Partitioning (EP — ISTQB v4.0)',
    when: 'Input falls into valid and invalid groups that behave identically. Test invalid partitions one at a time to prevent defect masking.',
    example: 'Mobile digits (7–15): Invalid low ("12345"), Valid ("9876543210"), Invalid high ("12345678901234567").',
  },
  {
    name: 'Boundary Value Analysis (2- & 3-Point BVA)',
    when: 'Most off-by-one bugs hide at edges of lengths, dates, counts, or file sizes.',
    example: 'Password (8–128 chars): Test 7 (Min-1), 8 (Min), 9 (Min+1), 127 (Max-1), 128 (Max), 129 (Max+1).',
  },
  {
    name: 'Decision Table Testing',
    when: 'Multiple boolean conditions combine to produce different outcomes or business rules.',
    example: 'Email Verified × Role (Admin/User) × Plan Status → exact permission/redirect matrix.',
  },
  {
    name: 'State Transition Testing',
    when: 'Records move through defined lifecycle states and invalid transitions must be blocked.',
    example: 'Redmine Issue: Pending (0–99%) ↔ Complete (100%) → Alert Sent (deduplicated) → Reopened.',
  },
  {
    name: 'Pairwise / Combinatorial Testing',
    when: 'Testing every Browser × OS × Role × Locale combination is impossible; cover every 2-factor pair instead.',
    example: 'Reduce 48 combinations down to ~12 high-signal pairs across Chrome/Safari/Firefox + Mobile/Desktop + Admin/User.',
  },
  {
    name: 'Use Case Testing',
    when: 'Validating realistic end-to-end actor journeys across screens, APIs, and exception paths.',
    example: 'New Tester Onboarding: Register → Verify Email → Connect Sheet → Add Redmine Issue → Reload → Sign Out.',
  },
  {
    name: 'Error Guessing (Experience-Based)',
    when: 'Supplementing specs with high-probability defects seen in past releases.',
    example: '0-byte upload, spaces-only string, double-click Pay, Feb 29 date, CSV "=SUM()" injection, back-button resubmit.',
  },
  {
    name: 'Exploratory Charters (SBTM)',
    when: 'Time-boxed 30–60 min unscripted discovery guided by a clear mission and heuristics (SFDPOT / CRUD).',
    example: 'Charter: "Explore Search + Sort + Pagination under Slow 3G to uncover stale states or overflow defects."',
  },
];

export const SEVERITY_PRIORITY_GUIDE: SeverityGuideItem[] = [
  { level: 'P1 / Critical', example: 'App blank screen on launch, data loss, auth bypass (BOLA), or double billing.' },
  { level: 'P1 / High', example: 'Core login/submit fails for valid inputs with no workaround.' },
  { level: 'P1 / Low (edge)', example: 'Typo in company name or broken logo right on a public launch landing page.' },
  { level: 'P2 / Medium', example: 'Validation clears user input, filter resets on pagination, or mobile text clips.' },
  { level: 'P3 / High (edge)', example: 'Crash triggered only by a rare legacy browser setting or unused admin import screen.' },
  { level: 'P3 / Low', example: 'Minor alignment tweak, non-blocking typo, or cosmetic hover state.' },
];

export interface AtomicSchemaField {
  field: string;
  rule: string;
}

export interface SeverityGuideItem {
  level: string;
  example: string;
}

export interface TestDesignTechnique {
  name: string;
  when: string;
  example: string;
}

export interface A11yPerfItem {
  title: string;
  detail: string;
}

export interface RtmRow {
  id: string;
  reqId: string;
  requirement: string;
  happyIds: string;
  negativeIds: string;
  boundaryIds: string;
}

export type SeniorSuggestionStatus = 'Open' | 'In Progress' | 'Resolved';
export type SeniorSuggestionPriority = 'High' | 'Medium' | 'Low';
export type SeniorSuggestionCategory =
  | 'Coverage Gap'
  | 'Boundary / BVA'
  | 'Steps Clarity'
  | 'Expected Result'
  | 'Negative Case'
  | 'Automation / Locator'
  | 'UI / Responsive'
  | 'Security';

export interface SeniorSuggestion {
  id: string;
  testCaseRef: string;
  reviewerName: string;
  category: SeniorSuggestionCategory;
  priority: SeniorSuggestionPriority;
  suggestion: string;
  status: SeniorSuggestionStatus;
  resolutionNote: string;
  createdAt: string;
  updatedAt: string;
}

export type SeniorUpdateType =
  | 'New Guideline'
  | 'Test Case Update'
  | 'Release Note'
  | 'Blocker / Alert';

export interface SeniorUpdate {
  id: string;
  title: string;
  type: SeniorUpdateType;
  body: string;
  author: string;
  pinned: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface QaHubContentData {
  coverageMatrix: CoverageCategory[];
  atomicSchema: AtomicSchemaField[];
  rtmRows: RtmRow[];
  moduleChecklists: ModuleChecklist[];
  goodVsBad: GoodVsBadExample[];
  severityGuide: SeverityGuideItem[];
  designTechniques: TestDesignTechnique[];
  playwrightChecklist: string[];
  a11yBasics: A11yPerfItem[];
  playwrightSnippets: PlaywrightComparisonSnippet[];
  preReviewItems: PreReviewItem[];
  checkedModuleIds: string[];
  checkedPreIds: string[];
  seniorSuggestions: SeniorSuggestion[];
  seniorUpdates: SeniorUpdate[];
}

export const DEFAULT_RTM_ROWS: RtmRow[] = [
  {
    id: 'rtm-1',
    reqId: 'REQ-AUTH-01',
    requirement: 'User can register with name, mobile, email, and password.',
    happyIds: 'REG-TC-001',
    negativeIds: 'REG-TC-003, REG-TC-004',
    boundaryIds: 'REG-TC-002, REG-TC-005',
  },
  {
    id: 'rtm-2',
    reqId: 'REQ-RM-02',
    requirement: 'Redmine tracker prevents duplicate URLs and persists status after F5.',
    happyIds: 'RM-TC-001',
    negativeIds: '',
    boundaryIds: '',
  },
  {
    id: 'rtm-3',
    reqId: 'REQ-API-03',
    requirement: 'Protected API routes enforce BOLA ownership and return 401/403.',
    happyIds: 'API-TC-001',
    negativeIds: 'SEC-API-003',
    boundaryIds: 'API-TC-005',
  },
  {
    id: 'rtm-4',
    reqId: 'REQ-ACC-04',
    requirement: 'Login and forms meet WCAG 2.2 AA (paste, focus, 24×24px target size).',
    happyIds: 'ACC-AUTH-001',
    negativeIds: 'ACC-AUTH-002',
    boundaryIds: 'ACC-UI-003',
  },
];

export const DEFAULT_SENIOR_SUGGESTIONS: SeniorSuggestion[] = [
  {
    id: 'sug-1',
    testCaseRef: 'REG-TC-002',
    reviewerName: 'Senior QA Lead',
    category: 'Boundary / BVA',
    priority: 'High',
    suggestion:
      'Add explicit Min-1 (1 char), whitespace-only ("   "), and Max+1 (81 chars) test data values instead of a single invalid name case.',
    status: 'Open',
    resolutionNote: '',
    createdAt: '2026-12-18T08:00:00.000Z',
    updatedAt: '2026-12-18T08:00:00.000Z',
  },
  {
    id: 'sug-2',
    testCaseRef: 'RM-TC-007',
    reviewerName: 'Senior QA Lead',
    category: 'Expected Result',
    priority: 'Medium',
    suggestion:
      'Verify persistence after a hard refresh (F5) and confirm the KPI pending alert counter decrements instead of checking only the success toast.',
    status: 'In Progress',
    resolutionNote: 'Updating step 3 and expected result to verify F5 reload state.',
    createdAt: '2026-12-18T08:30:00.000Z',
    updatedAt: '2026-12-18T08:45:00.000Z',
  },
];

export const DEFAULT_SENIOR_UPDATES: SeniorUpdate[] = [
  {
    id: 'upd-1',
    title: 'Mandatory 10-Category Check Before Test Case Sign-Off',
    type: 'New Guideline',
    body: 'Starting this sprint, every module test suite must cover all 10 Core Manual Testing categories — including whitespace, duplicate submit, F5 persistence, and 0-byte file uploads — before requesting Senior QA review.',
    author: 'Senior QA Lead',
    pinned: true,
    createdAt: '2026-12-18T07:30:00.000Z',
    updatedAt: '2026-12-18T07:30:00.000Z',
  },
];

export function createDefaultQaHubData(): QaHubContentData {
  return {
    coverageMatrix: COVERAGE_MATRIX_10.map((r) => ({ ...r })),
    atomicSchema: ATOMIC_SCHEMA_FIELDS.map((r) => ({ ...r })),
    rtmRows: DEFAULT_RTM_ROWS.map((r) => ({ ...r })),
    moduleChecklists: MODULE_CHECKLISTS.map((m) => ({
      ...m,
      items: m.items.map((i) => ({ ...i })),
    })),
    goodVsBad: GOOD_VS_BAD_EXAMPLES.map((ex) => ({
      ...ex,
      bad: { ...ex.bad },
      good: { ...ex.good, steps: [...ex.good.steps] },
    })),
    severityGuide: SEVERITY_PRIORITY_GUIDE.map((s) => ({ ...s })),
    designTechniques: TEST_DESIGN_TECHNIQUES.map((t) => ({ ...t })),
    playwrightChecklist: [...PLAYWRIGHT_SUITE_CHECKLIST],
    a11yBasics: ACCESSIBILITY_PERF_BASICS.map((a) => ({ ...a })),
    playwrightSnippets: PLAYWRIGHT_SNIPPETS.map((s) => ({ ...s })),
    preReviewItems: PRE_REVIEW_CHECKLIST_10.map((p) => ({ ...p })),
    checkedModuleIds: [],
    checkedPreIds: [],
    seniorSuggestions: DEFAULT_SENIOR_SUGGESTIONS.map((s) => ({ ...s })),
    seniorUpdates: DEFAULT_SENIOR_UPDATES.map((u) => ({ ...u })),
  };
}

/**
 * Counts how many built-in default coverage items are missing from an existing user hub
 * (for example after new standards like API/BOLA, WCAG 2.2, or Core Web Vitals are added).
 */
export function countMissingDefaultHubItems(current: QaHubContentData): number {
  const defaults = createDefaultQaHubData();
  const matrixIds = new Set(current.coverageMatrix.map((c) => c.id));
  const schemaFields = new Set(current.atomicSchema.map((s) => s.field.toLowerCase()));
  const modIds = new Set(current.moduleChecklists.map((m) => m.id));
  const exIds = new Set(current.goodVsBad.map((e) => e.id));
  const pwIds = new Set(current.playwrightSnippets.map((p) => p.id));
  const preIds = new Set(current.preReviewItems.map((p) => p.id));
  const techNames = new Set(current.designTechniques.map((t) => t.name.toLowerCase()));
  const a11yTitles = new Set(current.a11yBasics.map((a) => a.title.toLowerCase()));

  let count = 0;
  count += defaults.coverageMatrix.filter((c) => !matrixIds.has(c.id)).length;
  count += defaults.atomicSchema.filter((s) => !schemaFields.has(s.field.toLowerCase())).length;
  count += defaults.moduleChecklists.filter((m) => !modIds.has(m.id)).length;
  count += defaults.goodVsBad.filter((e) => !exIds.has(e.id)).length;
  count += defaults.playwrightSnippets.filter((p) => !pwIds.has(p.id)).length;
  count += defaults.preReviewItems.filter((p) => !preIds.has(p.id)).length;
  count += defaults.designTechniques.filter((t) => !techNames.has(t.name.toLowerCase())).length;
  count += defaults.a11yBasics.filter((a) => !a11yTitles.has(a.title.toLowerCase())).length;
  return count;
}

/**
 * Non-destructively merges newly introduced default QA standards into a user's existing hub
 * without removing custom edits, checked progress, Senior QA suggestions, or updates.
 */
export function mergeNewDefaultHubItems(current: QaHubContentData): QaHubContentData {
  const defaults = createDefaultQaHubData();
  const matrixIds = new Set(current.coverageMatrix.map((c) => c.id));
  const schemaFields = new Set(current.atomicSchema.map((s) => s.field.toLowerCase()));
  const modIds = new Set(current.moduleChecklists.map((m) => m.id));
  const exIds = new Set(current.goodVsBad.map((e) => e.id));
  const pwLines = new Set(current.playwrightChecklist.map((l) => l.toLowerCase()));
  const pwIds = new Set(current.playwrightSnippets.map((p) => p.id));
  const preIds = new Set(current.preReviewItems.map((p) => p.id));
  const techNames = new Set(current.designTechniques.map((t) => t.name.toLowerCase()));
  const a11yTitles = new Set(current.a11yBasics.map((a) => a.title.toLowerCase()));
  const sevLevels = new Set(current.severityGuide.map((s) => s.level.toLowerCase()));

  return {
    ...current,
    coverageMatrix: [
      ...current.coverageMatrix,
      ...defaults.coverageMatrix.filter((c) => !matrixIds.has(c.id)),
    ].slice(0, 40),
    atomicSchema: [
      ...current.atomicSchema,
      ...defaults.atomicSchema.filter((s) => !schemaFields.has(s.field.toLowerCase())),
    ].slice(0, 40),
    moduleChecklists: [
      ...current.moduleChecklists,
      ...defaults.moduleChecklists.filter((m) => !modIds.has(m.id)),
    ].slice(0, 30),
    goodVsBad: [
      ...current.goodVsBad,
      ...defaults.goodVsBad.filter((e) => !exIds.has(e.id)),
    ].slice(0, 40),
    severityGuide: [
      ...current.severityGuide,
      ...defaults.severityGuide.filter((s) => !sevLevels.has(s.level.toLowerCase())),
    ].slice(0, 25),
    designTechniques: [
      ...current.designTechniques,
      ...defaults.designTechniques.filter((t) => !techNames.has(t.name.toLowerCase())),
    ].slice(0, 25),
    playwrightChecklist: [
      ...current.playwrightChecklist,
      ...defaults.playwrightChecklist.filter((l) => !pwLines.has(l.toLowerCase())),
    ].slice(0, 40),
    a11yBasics: [
      ...current.a11yBasics,
      ...defaults.a11yBasics.filter((a) => !a11yTitles.has(a.title.toLowerCase())),
    ].slice(0, 30),
    playwrightSnippets: [
      ...current.playwrightSnippets,
      ...defaults.playwrightSnippets.filter((p) => !pwIds.has(p.id)),
    ].slice(0, 30),
    preReviewItems: [
      ...current.preReviewItems,
      ...defaults.preReviewItems.filter((p) => !preIds.has(p.id)),
    ].slice(0, 40),
  };
}


