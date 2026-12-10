import { expect, test, type Page } from '@playwright/test';
import { expectNoA11yViolations } from './helpers/axe';
import { loginWithMfa } from './helpers/mfa';

const SUPABASE_URL = 'http://127.0.0.1:54321';
const SUPABASE_ANON_KEY =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6ImFub24iLCJleHAiOjE5ODM4MTI5OTZ9.CRXP1A7WOeoJeXxjNni43kdQwgnWNReilDMblYTn_I0';

async function signInBasic(page: Page, email: string, password = 'Password123!') {
  await page.goto('/masuk');
  await page.getByLabel(/Email/).fill(email);
  await page.getByLabel(/Kata sandi/).fill(password);
  await page.getByRole('button', { name: 'Masuk' }).click();
  await page.waitForURL((url) => !url.pathname.startsWith('/masuk'), { timeout: 15_000 });
}

async function unenrollCurrentUserFactors(page: Page) {
  await page.evaluate(
    async ({ url, key }) => {
      const storageKey = Object.keys(localStorage).find((k) => k.endsWith('-auth-token'));
      if (!storageKey) return;
      const raw = localStorage.getItem(storageKey);
      if (!raw) return;
      const session = JSON.parse(raw) as { access_token?: string };
      if (!session.access_token) return;

      const res = await fetch(`${url}/auth/v1/user`, {
        headers: { Authorization: `Bearer ${session.access_token}`, apikey: key },
      });
      if (!res.ok) return;
      const user = (await res.json()) as { factors?: Array<{ id: string }> };
      for (const f of user.factors ?? []) {
        await fetch(`${url}/auth/v1/factors/${f.id}`, {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${session.access_token}`, apikey: key },
        });
      }
    },
    { url: SUPABASE_URL, key: SUPABASE_ANON_KEY },
  );
}

async function assertReflowAndFocusClear(page: Page) {
  const scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth);
  const clientWidth = await page.evaluate(() => document.documentElement.clientWidth);
  expect(scrollWidth).toBeLessThanOrEqual(clientWidth);

  const mainOverflow = await page.evaluate(() => {
    const main = document.getElementById('main');
    if (!main) return 0;
    return main.scrollWidth - main.clientWidth;
  });
  expect(mainOverflow).toBeLessThanOrEqual(0);

  const mainInteractive = page.locator('main a, main button, main input, main [tabindex="0"]').first();
  if ((await mainInteractive.count()) > 0) {
    await mainInteractive.focus();
    const obscured = await mainInteractive.evaluate((el) => {
      const rect = el.getBoundingClientRect();
      const nav = document.querySelector('nav[aria-label="Navigasi utama"], nav[aria-label="Menu utama"]');
      if (!nav) return false;
      const navRect = nav.getBoundingClientRect();
      const navStyle = window.getComputedStyle(nav);
      if (navStyle.position !== 'fixed') return false;
      return rect.bottom > navRect.top && rect.top < navRect.bottom;
    });
    expect(obscured).toBe(false);
  }
}

test('320px reflow at 125% text scale and dark theme across resident, security, and admin routes', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 640 });

  await page.addInitScript(() => {
    if (!window.localStorage.getItem('wk.appearance')) {
      window.localStorage.setItem('wk.appearance', JSON.stringify({ theme: 'light', textScale: 1.25 }));
    }
  });

  // 1. Resident routes
  await signInBasic(page, 'warga.c12@kir2.test');
  for (const route of ['/', '/tagihan', '/akun/tampilan']) {
    await page.goto(route);
    await expect(page.locator('main h1').first()).toBeVisible({ timeout: 15_000 });
    await page.waitForTimeout(250);
    await assertReflowAndFocusClear(page);
    await expectNoA11yViolations(page);
  }

  // Toggle dark mode on /akun/tampilan and verify contrast & reflow
  await page.getByLabel('Gelap').click();
  await page.waitForTimeout(250);
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await assertReflowAndFocusClear(page);
  await expectNoA11yViolations(page);

  // 2. Security route
  await page.evaluate(() => localStorage.clear());
  await signInBasic(page, 'security1@kir2.test');
  await page.goto('/security');
  await expect(page.locator('main h1').first()).toBeVisible({ timeout: 15_000 });
  await page.waitForTimeout(250);
  await assertReflowAndFocusClear(page);
  await expectNoA11yViolations(page);

  // 3. Admin route with MFA cleanup
  await page.evaluate(() => localStorage.clear());
  await loginWithMfa(page, 'super_admin@kir2.test', '/admin');
  await page.waitForTimeout(250);
  await assertReflowAndFocusClear(page);
  await expectNoA11yViolations(page);
  await unenrollCurrentUserFactors(page);
});
