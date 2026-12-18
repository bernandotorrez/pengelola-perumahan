import { expect, test } from '@playwright/test';
import { expectNoA11yViolations } from './helpers/axe';
import { loginWithMfa, unenrollCurrentUserFactors } from './helpers/mfa';

// T1.33 (D63): a Ketua RT registers a resident, sends the one-time link, and the resident sets a password.
// Needs the local stack with Edge Functions (supabase functions serve); each run uses a fresh e-mail address.
test('ketua RT registers a resident and the resident activates the account from the one-time link', async ({
  page,
  browser,
  isMobile,
}) => {
  test.skip(isMobile, 'desktop flow; the activation page is covered at both sizes below');
  test.setTimeout(120_000);
  const email = `warga.${Date.now()}@kir2.test`;

  await loginWithMfa(page, 'ketua_rt3@kir2.test', '/admin/warga/daftarkan');
  let link: string;
  try {
    const main = page.getByRole('main');
    await expect(main.getByRole('heading', { level: 1, name: 'Daftarkan Warga' })).toBeVisible();
    await expectNoA11yViolations(page);

    // The dialog hands the message to WhatsApp through window.open; capture it instead of opening a tab.
    await page.addInitScript(() => {
      (window as unknown as { __opened: string[] }).__opened = [];
      window.open = (url) => {
        (window as unknown as { __opened: string[] }).__opened.push(String(url));
        return null;
      };
    });
    await page.reload();

    await main.getByRole('combobox', { name: /Rumah/ }).click();
    await page.getByRole('option', { name: 'C-5', exact: true }).click();
    await main.getByLabel(/Nama kepala keluarga/).fill('Warga Uji Daftar');
    await main.getByLabel(/^Email/).fill(email);
    await main.getByLabel(/Nomor WhatsApp/).fill('081234567891');
    await main.getByRole('button', { name: /Daftarkan dan buat tautan/ }).click();

    const dialog = page.getByRole('dialog');
    await expect(dialog.getByRole('heading', { name: 'Akun warga dibuat' })).toBeVisible({ timeout: 20_000 });
    link = await dialog.getByLabel('Tautan atur kata sandi').inputValue();
    expect(link).toMatch(/\/aktivasi#t=[A-Za-z0-9_-]{43}$/);
    await expectNoA11yViolations(page);

    await dialog.getByRole('button', { name: /Kirim lewat WhatsApp/ }).click();
    const opened = await page.evaluate(() => (window as unknown as { __opened: string[] }).__opened);
    expect(opened).toHaveLength(1);
    const wa = new URL(opened[0] ?? '');
    expect(wa.origin + wa.pathname).toBe('https://wa.me/6281234567891');
    expect(wa.searchParams.get('text')).toContain(link);
    await page.keyboard.press('Escape');

    await expect(main.getByText(/C-5 · Warga Uji Daftar/)).toBeVisible();
  } finally {
    await unenrollCurrentUserFactors(page);
  }

  // The resident: no session, opens the link from WhatsApp.
  const context = await browser.newContext();
  const resident = await context.newPage();
  try {
    await resident.goto(link);
    await expect(resident.getByRole('heading', { level: 1, name: 'Atur Kata Sandi' })).toBeVisible();
    await expect(resident.getByLabel(/^Kata sandi baru/)).toBeVisible({ timeout: 15_000 });
    expect(new URL(resident.url()).hash).toBe('');
    await expectNoA11yViolations(resident);

    await resident.getByLabel(/^Kata sandi baru/).fill('Rahasia-Warga-2027');
    await resident.getByLabel(/Ulangi kata sandi baru/).fill('Rahasia-Warga-2027');
    await resident.getByRole('button', { name: 'Simpan dan masuk' }).click();
    await expect(resident.getByText('Centang persetujuan untuk melanjutkan.')).toBeVisible();
    await resident.getByRole('checkbox').click();
    await resident.getByRole('button', { name: 'Simpan dan masuk' }).click();
    await resident.waitForURL((url) => !url.pathname.startsWith('/aktivasi'), { timeout: 20_000 });

    // The link is one-time: a second visit shows the invalid-link state.
    await resident.goto(link);
    await expect(resident.getByText('Tautan tidak berlaku')).toBeVisible({ timeout: 15_000 });
  } finally {
    await context.close();
  }
});

test('the activation page explains a missing or malformed link and passes axe', async ({ page }) => {
  await page.goto('/aktivasi');
  await expect(page.getByText('Tautan tidak berlaku')).toBeVisible();
  await expectNoA11yViolations(page);
  // A fresh document load, as when the link is opened from WhatsApp (a hash-only change would not remount).
  await page.goto('about:blank');
  await page.goto(`/aktivasi#t=${'z'.repeat(43)}`);
  await expect(page.getByText('Tautan tidak berlaku')).toBeVisible({ timeout: 15_000 });
  expect(new URL(page.url()).hash).toBe('');
});

test('the registration page is closed to roles that cannot register residents', async ({ page }) => {
  await loginWithMfa(page, 'bendahara@kir2.test', '/admin');
  try {
    await page.goto('/admin/warga/daftarkan');
    await expect(page).toHaveURL(/\/403$/);
  } finally {
    await unenrollCurrentUserFactors(page);
  }
});
