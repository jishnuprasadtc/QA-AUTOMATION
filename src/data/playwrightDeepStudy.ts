export interface PlaywrightStudyChapter {
  id: string;
  number: string;
  title: string;
  level: 'Core' | 'Intermediate' | 'Advanced';
  docUrl: string;
  summary: string;
  howItWorks: string[];
  commonError: string;
  wrongCode: string;
  correctCode: string;
  seniorQaTip: string;
}

export interface PlaywrightErrorFixRecipe {
  id: string;
  errorTitle: string;
  errorSignature: string;
  whyItHappens: string;
  fullFixCode: string;
  preventionTip: string;
  docUrl: string;
}

export const PLAYWRIGHT_DEEP_STUDY_CHAPTERS: PlaywrightStudyChapter[] = [
  {
    id: 'locators-strict-mode',
    number: '01',
    title: 'Locators, Filtering & Strict Mode Mastery',
    level: 'Core',
    docUrl: 'https://playwright.dev/docs/locators',
    summary:
      'Playwright locators are lazy queries that re-evaluate on every action and enforce strict mode—throwing an error if more than one element matches.',
    howItWorks: [
      'Always prioritize user-facing locators in order: getByRole() -> getByLabel() -> getByPlaceholder() -> getByText() -> getByTestId().',
      'Narrow duplicate elements inside tables or cards using .filter({ hasText }) or chaining a parent container locator instead of brittle CSS/XPath indexes.',
      'Locators automatically pierce open Shadow DOM without extra selectors.',
    ],
    commonError: 'Error: strict mode violation: getByRole("button", { name: "Delete" }) resolved to 4 elements',
    wrongCode: `// Fragile CSS + strict mode crash when multiple rows exist
await page.locator('.btn-delete').click();`,
    correctCode: `// Scope to the exact row first, then click Delete cleanly
const targetRow = page.getByRole('row', { name: /TC-004/i });
await targetRow.getByRole('button', { name: 'Delete' }).click();`,
    seniorQaTip:
      'Run `npx playwright codegen <url>` to inspect recommended getByRole locators live, then refine them with .filter({ hasText }) for dynamic lists.',
  },
  {
    id: 'auto-waiting-assertions',
    number: '02',
    title: 'Auto-Waiting, Actionability & Web-First Assertions',
    level: 'Core',
    docUrl: 'https://playwright.dev/docs/test-assertions',
    summary:
      'Before clicking or typing, Playwright automatically verifies the element is attached, visible, stable, enabled, and receives pointer events. Web-first expect() assertions retry automatically until timeout.',
    howItWorks: [
      'Never use page.waitForTimeout(3000) — hard sleeps cause flaky tests in CI and slow down every run.',
      'Always use async web-first assertions like await expect(locator).toBeVisible() or await expect(page).toHaveURL(/dashboard/) instead of reading textContent() synchronously.',
      'Use expect.poll() or expect(async () => ...).toPass() when waiting on background API status changes.',
    ],
    commonError: 'AssertionError: expect(received).toBe(expected) — Expected "Saved", Received "" (missing auto-retry)',
    wrongCode: `// Synchronous read fails before API response renders
const msg = await page.locator('.toast').textContent();
expect(msg).toBe('Saved');`,
    correctCode: `// Web-first assertion auto-retries until text appears or times out
await expect(page.getByRole('status')).toContainText('Saved');`,
    seniorQaTip:
      'Use `expect.soft()` when validating multiple fields on a form so one mismatch does not hide the remaining UI errors in the same test.',
  },
  {
    id: 'pom-and-fixtures',
    number: '03',
    title: 'Page Object Models (POM) & Reusable Fixtures',
    level: 'Intermediate',
    docUrl: 'https://playwright.dev/docs/pom',
    summary:
      'Keep locators and business actions inside clean Page classes, and inject them via custom test.extend() fixtures so every test stays short, isolated, and readable.',
    howItWorks: [
      'Define locators once in the Page Object constructor; expose intent-based methods like loginAs(email, pass) or submitOrder().',
      'Keep assertions inside your .spec.js test files (or dedicated verify* methods) so failures clearly show which test requirement broke.',
      'Use test.extend() fixtures to initialize Page Objects and clean up created test data automatically after each test.',
    ],
    commonError: 'Duplicate selectors scattered across 20 specs — one UI label rename breaks the entire suite',
    wrongCode: `// Repeated raw selectors across multiple spec files
await page.fill('#email-input', 'qa@example.com');
await page.fill('#pass-input', 'Pass@123');
await page.click('#submit-btn');`,
    correctCode: `// Reusable Page Object + custom fixture
export class LoginPage {
  constructor(page) {
    this.page = page;
    this.email = page.getByLabel('Email');
    this.password = page.getByLabel('Password');
    this.submit = page.getByRole('button', { name: 'Sign in' });
  }
  async login(email, password) {
    await this.email.fill(email);
    await this.password.fill(password);
    await this.submit.click();
  }
}`,
    seniorQaTip:
      'Never share mutable state between tests in top-level `let` variables; let Playwright create a fresh browser context per test for 100% parallel safety.',
  },
  {
    id: 'auth-storage-state',
    number: '04',
    title: 'Authentication & storageState Reuse',
    level: 'Intermediate',
    docUrl: 'https://playwright.dev/docs/auth',
    summary:
      'Authenticate once in a setup project, save cookies and localStorage to a JSON file, and reuse that signed-in state across all specs without repeating UI login.',
    howItWorks: [
      'Create an `auth.setup.js` file that logs in and calls `await page.context().storageState({ path: authFile })`.',
      'Declare a `setup` project in `playwright.config.js` and set `dependencies: ["setup"]` + `use: { storageState: authFile }` on browser projects.',
      'Add `playwright/.auth/` to `.gitignore` so session cookies are never committed to Git.',
    ],
    commonError: 'Tests fail with 401 redirect to /login or time out logging in before every single test',
    wrongCode: `// Logging in via UI inside beforeEach for 100 tests wastes minutes & triggers rate limits
test.beforeEach(async ({ page }) => {
  await page.goto('/login');
  await page.getByLabel('Email').fill('qa@example.com');
  await page.getByRole('button', { name: 'Sign in' }).click();
});`,
    correctCode: `// auth.setup.js — runs once, saves cookies/localStorage for all tests
import { test as setup, expect } from '@playwright/test';
const authFile = 'playwright/.auth/user.json';

setup('authenticate once', async ({ page }) => {
  await page.goto('/login');
  await page.getByLabel('Email').fill(process.env.QA_EMAIL);
  await page.getByLabel('Password').fill(process.env.QA_PASSWORD);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/dashboard/);
  await page.context().storageState({ path: authFile });
});`,
    seniorQaTip:
      'For role-based QA (Admin vs. Regular User), create two storageState files (`admin.json` and `user.json`) and switch per test file with `test.use({ storageState })`.',
  },
  {
    id: 'network-mock-api',
    number: '05',
    title: 'Network Interception (page.route) & API Testing',
    level: 'Intermediate',
    docUrl: 'https://playwright.dev/docs/mock',
    summary:
      'Register page.route() before navigation to test error banners (500/403), empty states, and slow loading spinners deterministically—and use the `request` fixture for direct REST API verification.',
    howItWorks: [
      'Always register `await page.route(...)` BEFORE `page.goto()` or clicking the button that triggers the request.',
      'Use `route.fulfill({ status: 500, json: { error: "Server down" } })` to verify negative UI handling without breaking staging servers.',
      'Use `Promise.all([page.waitForResponse(...), button.click()])` to assert backend API status codes triggered by UI clicks.',
    ],
    commonError: 'page.waitForResponse timed out because the request already finished before waitForResponse started',
    wrongCode: `// Race condition: response arrives before waitForResponse starts listening
await page.getByRole('button', { name: 'Save' }).click();
const res = await page.waitForResponse('/api/orders');`,
    correctCode: `// Start waiting BEFORE clicking so the response is never missed
const responsePromise = page.waitForResponse(
  (res) => res.url().includes('/api/orders') && res.request().method() === 'POST'
);
await page.getByRole('button', { name: 'Save' }).click();
const response = await responsePromise;
expect(response.status()).toBe(201);`,
    seniorQaTip:
      'Combine API setup (`request.post("/api/items")`) with UI assertions to seed test records in milliseconds instead of clicking through 5 setup screens.',
  },
  {
    id: 'frames-popups-files',
    number: '06',
    title: 'Iframes, Popups, Dialogs, Uploads & Downloads',
    level: 'Advanced',
    docUrl: 'https://playwright.dev/docs/pages',
    summary:
      'Handle complex browser interactions cleanly using frameLocator(), waitForEvent("popup"), waitForEvent("download"), and setInputFiles() without brittle OS dialogs.',
    howItWorks: [
      'Use `page.frameLocator("iframe#checkout").getByRole(...)` for embedded iframes (Stripe, payment widgets, embedded editors).',
      'Capture newly opened tabs by starting `page.waitForEvent("popup")` BEFORE clicking the link.',
      'Upload files directly onto `<input type="file">` with `await locator.setInputFiles("tests/fixtures/sample.pdf")`.',
    ],
    commonError: 'TimeoutError: waiting for locator inside iframe OR missing newly opened browser tab',
    wrongCode: `// Searching main page cannot see elements inside an iframe
await page.getByLabel('Card Number').fill('4242...');`,
    correctCode: `// Target the iframe with frameLocator + handle new popup tab
const paymentFrame = page.frameLocator('iframe[title*="Payment"]');
await paymentFrame.getByLabel('Card Number').fill('4242424242424242');

// Handling a new tab/popup cleanly:
const [popup] = await Promise.all([
  page.waitForEvent('popup'),
  page.getByRole('link', { name: 'Open Report' }).click(),
]);
await popup.waitForLoadState();
await expect(popup).toHaveTitle(/Report/);`,
    seniorQaTip:
      'Playwright automatically dismisses `alert()`/`confirm()` dialogs unless you attach `page.once("dialog", d => d.accept())` BEFORE the click that opens the dialog.',
  },
  {
    id: 'debugging-trace-flaky',
    number: '07',
    title: 'Debugging Flaky Tests, UI Mode & Trace Viewer',
    level: 'Advanced',
    docUrl: 'https://playwright.dev/docs/trace-viewer-intro',
    summary:
      'Eliminate guesswork on failed CI runs by recording full DOM snapshots, network payloads, console logs, and screenshots on first retry using Playwright Trace Viewer.',
    howItWorks: [
      'Set `trace: "on-first-retry"`, `screenshot: "only-on-failure"`, and `video: "retain-on-failure"` in `playwright.config.js`.',
      'Run `npx playwright test --ui` locally for live watch mode, time-travel snapshots, and instant locator picking.',
      'Reproduce intermittent flakiness locally with `npx playwright test --repeat-each=10` before merging.',
    ],
    commonError: 'Test passes on local laptop but fails randomly in CI with TimeoutError',
    wrongCode: `// Clicking while page is still hydrating or animation overlaps element
await page.goto('/settings');
await page.click('.save-btn', { force: true }); // masks real UI bugs!`,
    correctCode: `// Wait for meaningful UI readiness + enable traces on retry in config
// playwright.config.js: use: { trace: 'on-first-retry', actionTimeout: 10000 }
await page.goto('/settings');
await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible();
const saveBtn = page.getByRole('button', { name: 'Save Changes' });
await expect(saveBtn).toBeEnabled();
await saveBtn.click();`,
    seniorQaTip:
      'Avoid `{ force: true }` unless intentionally testing an obscured element—it bypasses Playwright actionability checks and can hide genuine overlapping-modal bugs.',
  },
];

export const PLAYWRIGHT_COMMON_ERROR_FIXES: PlaywrightErrorFixRecipe[] = [
  {
    id: 'err-strict-mode',
    errorTitle: 'Strict Mode Violation (Resolved to N elements)',
    errorSignature: 'Error: locator.click: Error: strict mode violation: locator(...) resolved to 3 elements',
    whyItHappens:
      'Your locator matches multiple elements on the page. Playwright refuses to guess which one to click so tests stay deterministic.',
    fullFixCode: `// Scope inside the specific row/section or filter by unique text
const row = page.getByRole('row', { name: /Order #1042/i });
await row.getByRole('button', { name: 'Edit' }).click();

// Or if intentionally picking the first match:
await page.getByRole('button', { name: 'Edit' }).first().click();`,
    preventionTip: 'Prefer scoping via parent containers (row, dialog, form) over `.nth(0)` which breaks if sort order changes.',
    docUrl: 'https://playwright.dev/docs/locators#strictness',
  },
  {
    id: 'err-timeout-locator',
    errorTitle: 'TimeoutError: waiting for locator(...)',
    errorSignature: 'TimeoutError: locator.click: Timeout 30000ms exceeded. waiting for locator(...)',
    whyItHappens:
      'Element never appeared, is inside an iframe, has a changed label/role, or failed an API call before rendering.',
    fullFixCode: `// 1. Check if the element is inside an iframe:
// await page.frameLocator('iframe').getByRole('button', { name: 'Submit' }).click();

// 2. Verify navigation & API finished before interacting:
await expect(page).toHaveURL(/checkout/);
const submitBtn = page.getByRole('button', { name: /Submit/i });
await expect(submitBtn).toBeVisible({ timeout: 15000 });
await submitBtn.click();`,
    preventionTip: 'Open the trace (`npx playwright show-trace trace.zip`) to inspect the exact DOM snapshot and Network tab at the moment of timeout.',
    docUrl: 'https://playwright.dev/docs/actionability',
  },
  {
    id: 'err-intercepts-pointer',
    errorTitle: 'Element Intercepts Pointer Events',
    errorSignature: 'locator.click: <div class="overlay"> intercepts pointer events',
    whyItHappens:
      'A loading spinner, toast notification, sticky header, or modal backdrop is covering the button when Playwright tries to click it.',
    fullFixCode: `// Wait for the loading overlay / toast to disappear cleanly
await expect(page.getByTestId('loading-spinner')).toBeHidden();
await page.getByRole('button', { name: 'Confirm' }).click();`,
    preventionTip: 'Do not use `{ force: true }` as a quick bandaid—wait for the blocking overlay to close just like a real user must.',
    docUrl: 'https://playwright.dev/docs/actionability',
  },
  {
    id: 'err-target-closed',
    errorTitle: 'Target page, context or browser has been closed',
    errorSignature: 'Error: locator.click: Target page, context or browser has been closed',
    whyItHappens:
      'Either a missing `await` let the test finish while an async action was still running, the global test timeout (30s) expired, or a popup/redirect closed the tab.',
    fullFixCode: `// Ensure EVERY Playwright call has 'await' and extend timeout for slow E2E flows
test('long checkout flow', async ({ page }) => {
  test.setTimeout(60000); // increase if multi-step flow legitimately takes >30s
  await page.goto('/checkout');
  await page.getByRole('button', { name: 'Pay Now' }).click();
  await expect(page.getByText('Order Confirmed')).toBeVisible();
});`,
    preventionTip: 'Enable ESLint rule `@typescript-eslint/no-floating-promises` so missing `await` keywords are caught immediately.',
    docUrl: 'https://playwright.dev/docs/test-timeouts',
  },
  {
    id: 'err-detached-dom',
    errorTitle: 'Element is not attached to the DOM / Execution context destroyed',
    errorSignature: 'Error: Execution context was destroyed, most likely because of a navigation',
    whyItHappens:
      'You stored an ElementHandle (`page.$`) or interacted right as the page reloaded/redirected, destroying the old DOM node.',
    fullFixCode: `// Always use Locator (auto-re-queries DOM) + await navigation URL first
await page.getByRole('button', { name: 'Login' }).click();
await expect(page).toHaveURL(/dashboard/);
await page.getByRole('heading', { name: 'Welcome' }).waitFor();`,
    preventionTip: 'Replace all legacy `page.$()` / `page.$$()` calls with modern `page.locator()` / `page.getByRole()` APIs.',
    docUrl: 'https://playwright.dev/docs/locators',
  },
];
