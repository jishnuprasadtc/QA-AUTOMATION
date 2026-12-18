// @ts-check
import { test, expect } from '@playwright/test';

test.describe('QA AI Mentor Workbench - Smoke & Health Checks', () => {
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

  test('TC_E2E_003: Unauthenticated users should see Google sign-in gate', async ({ page }) => {
    await page.goto('/');
    const signInButton = page.getByRole('button', { name: /continue with google|sign in/i });
    await expect(signInButton).toBeVisible();
  });
});
