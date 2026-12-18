// @ts-check
import { test, expect } from '@playwright/test';

test.describe('QA AI Mentor Workbench - Smoke & Landing Audit Checks', () => {
  test('TC_E2E_001: API health endpoint should return ok status', async ({ request }) => {
    const response = await request.get('/api/health');
    expect(response.status()).toBe(200);

    const payload = await response.json();
    expect(payload).toMatchObject({ ok: true });
    expect(typeof payload.model).toBe('string');
  });

  test('TC_E2E_002: Application should load and display QA AI Mentor title', async ({ page }) => {
    await page.goto('/');
    await expect(page).toHaveTitle(/QA AI Mentor/i);
    await expect(page.getByText('QA AI Mentor').first()).toBeVisible();
  });

  test('TC_E2E_003: Unauthenticated users visiting protected routes should see Sign In gate', async ({ page }) => {
    await page.goto('/dashboard');
    await expect(page.getByRole('tab', { name: /sign in/i })).toBeVisible();
    await expect(page.getByRole('button', { name: /sign in with google/i })).toBeVisible();
  });

  test('TC_E2E_004: Anchor navigation should keep section headings visible below sticky header', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.goto('/');

    const headerBox = await page.locator('header').boundingBox();
    const headerBottom = headerBox ? headerBox.y + headerBox.height : 64;

    for (const target of [
      { label: 'Workflows', selector: '#workflows' },
      { label: 'QA Matrix', selector: '#qa-standards' },
      { label: 'Sheet Sync', selector: '#sync-rules' },
      { label: 'Account Access', selector: '#account-card' },
    ]) {
      await page.getByRole('navigation', { name: /landing page navigation/i }).getByRole('link', { name: target.label }).click();
      await expect.poll(async () => {
        const box = await page.locator(target.selector).boundingBox();
        return box ? box.y : -1;
      }).toBeGreaterThanOrEqual(headerBottom - 4);
    }
  });

  test('TC_E2E_005: Empty Sign In submission validates Email then Password with aria-invalid', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: /sign in with password/i }).click();

    await expect(page.getByRole('alert').first()).toContainText(/valid email/i);
    await expect(page.getByLabel('Email ID')).toHaveAttribute('aria-invalid', 'true');
    await expect(page.getByLabel('Password')).toHaveAttribute('aria-invalid', 'true');
  });

  test('TC_E2E_006: Register form validates fields top-to-bottom with inline errors and boundary caps', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('tab', { name: /^register$/i }).click();

    // Empty submit flags Full Name FIRST (visual top-to-bottom order)
    await page.getByRole('button', { name: /register & open workspace/i }).click();
    await expect(page.getByRole('alert').first()).toContainText(/full name/i);
    await expect(page.getByLabel('Full Name')).toHaveAttribute('aria-invalid', 'true');
    await expect(page.getByLabel('Full Name')).toHaveAttribute('maxlength', '80');
    await expect(page.getByLabel('Mobile Number')).toHaveAttribute('maxlength', '24');
    await expect(page.getByLabel('Password')).toHaveAttribute('maxlength', '128');

    // Boundary checks: 1-char name, short mobile, invalid email, short password, mismatch confirm
    await page.getByLabel('Full Name').fill('A');
    await page.getByLabel('Mobile Number').fill('12345');
    await page.getByLabel('Email ID').fill('not-an-email');
    await page.getByLabel('Password').fill('short');
    await page.getByLabel('Confirm Password').fill('different');
    await page.getByRole('button', { name: /register & open workspace/i }).click();

    await expect(page.getByText(/full name \(2 to 80 characters\)/i)).toBeVisible();
    await expect(page.getByText(/7–15 digits/i)).toBeVisible();
    await expect(page.getByText(/valid email address/i)).toBeVisible();
    await expect(page.getByText(/8 and 128 characters/i)).toBeVisible();
    await expect(page.getByText(/passwords do not match/i)).toBeVisible();
  });

  test('TC_E2E_007: Forgot Password flow renders recovery form and privacy/terms modals open', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: /forgot password\?/i }).click();
    await expect(page.getByRole('heading', { name: /reset your password/i })).toBeVisible();
    await page.getByRole('button', { name: /back to sign in/i }).click();

    await page.getByRole('button', { name: /privacy policy/i }).click();
    await expect(page.getByRole('dialog')).toContainText(/Privacy Policy/i);
    await page.getByRole('button', { name: /^close$/i }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
  });

  test('TC_E2E_008: Zero horizontal overflow at desktop (1280x720) and mobile (390x844)', async ({ page }) => {
    for (const viewport of [
      { width: 1280, height: 720 },
      { width: 390, height: 844 },
    ]) {
      await page.setViewportSize(viewport);
      await page.goto('/');
      const hasOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth > document.documentElement.clientWidth
      );
      expect(hasOverflow, `Overflow detected at ${viewport.width}x${viewport.height}`).toBe(false);
    }
  });
});

