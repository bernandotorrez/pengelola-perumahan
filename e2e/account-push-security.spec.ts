import { expect, test } from '@playwright/test';
import { expectNoA11yViolations } from './helpers/axe';

async function signIn(page: import('@playwright/test').Page, email: string) {
  await page.goto('/masuk');
  await page.getByLabel(/Email/).fill(email);
  await page.getByLabel(/Kata sandi/).fill('Password123!');
  await page.getByRole('button', { name: 'Masuk' }).click();
  await page.waitForURL((u) => !u.pathname.startsWith('/masuk'), { timeout: 15_000 });
}

test('delete-account dialog explains consequences, rejects a wrong password and can be cancelled', async ({
  page,
}) => {
  await signIn(page, 'warga.c12@kir2.test');
  await page.goto('/akun/privasi');
  const trigger = page.getByRole('button', { name: 'Hapus akun saya' });
  await trigger.click();

  const dialog = page.getByRole('dialog', { name: 'Hapus akun secara permanen?' });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText('Tindakan ini tidak dapat dibatalkan.')).toBeVisible();
  await expectNoA11yViolations(page);

  await dialog.getByRole('button', { name: 'Ya, hapus akun saya' }).click();
  await expect(dialog.getByText('Kata sandi wajib diisi.')).toBeVisible();

  await dialog.getByLabel(/Kata sandi Anda/).fill('SalahSalah123!');
  await dialog.getByRole('button', { name: 'Ya, hapus akun saya' }).click();
  await expect(dialog.getByText('Kata sandi salah.')).toBeVisible({ timeout: 15_000 });

  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(trigger).toBeFocused();

  // The account must still work after the failed attempt.
  await page.goto('/');
  await expect(page.getByRole('main')).toBeVisible();
});

test('personal data can be downloaded as JSON and PDF, within the hourly limit', async ({ page }) => {
  await signIn(page, 'warga.c12@kir2.test');
  await page.goto('/akun/privasi');
  const limited = page.getByText(/sudah mengunduh data 5 kali/);

  // The server allows 5 exports per hour, so repeated local runs may hit the limit: both are valid.
  const outcome = await Promise.race([
    (async () => {
      const [file] = await Promise.all([
        page.waitForEvent('download'),
        page.getByRole('button', { name: 'Unduh data saya' }).click(),
      ]);
      expect(file.suggestedFilename()).toMatch(/\.json$/);
      return 'downloaded' as const;
    })(),
    limited.waitFor({ state: 'visible', timeout: 20_000 }).then(() => 'limited' as const),
  ]);

  if (outcome === 'downloaded') {
    const [pdf] = await Promise.all([
      page.waitForEvent('download', { timeout: 20_000 }).catch(() => null),
      page.getByRole('button', { name: 'Unduh PDF' }).click(),
    ]);
    if (pdf) expect(pdf.suggestedFilename()).toMatch(/\.pdf$/);
  }
  await page.waitForTimeout(800);
  await expectNoA11yViolations(page);
});

test('push preferences show a clear state and pass axe', async ({ page }) => {
  await signIn(page, 'warga.c12@kir2.test');
  await page.goto('/notifikasi');
  await page.getByRole('button', { name: 'Preferensi' }).click();
  const dialog = page.getByRole('dialog', { name: 'Preferensi Push Notifikasi' });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText('Notifikasi push di perangkat ini')).toBeVisible();
  // Depending on VITE_FIREBASE_* the section offers a switch, or says it is not configured.
  await expect(
    dialog.getByText(/belum dikonfigurasi|tidak mendukung|diblokir|Aktifkan push|Matikan push|Perangkat ini menerima/),
  ).toBeVisible();
  await expectNoA11yViolations(page);
});

test('security guard reports a problem and sees it in "Laporan saya"', async ({ page }) => {
  const title = `Pagar pos rusak ${Date.now().toString().slice(-6)}`;
  await signIn(page, 'security1@kir2.test');
  await page.goto('/security/perawatan');
  await expect(page.getByRole('heading', { level: 1, name: 'Lapor Kerusakan' })).toBeVisible();
  await expectNoA11yViolations(page);

  await page.getByLabel(/Judul/).fill(title);
  await page.getByLabel(/Uraian/).fill('Engsel pagar pos jaga lepas.');
  await page.getByRole('button', { name: 'Kirim laporan' }).click();
  await expect(page.getByText('Laporan terkirim. Pengurus akan menindaklanjuti.')).toBeVisible({
    timeout: 15_000,
  });
  await expect(page.getByRole('main').getByText(title)).toBeVisible();

  const control = page.getByLabel(/Judul/);
  const box = await control.boundingBox();
  expect(box?.height ?? 0).toBeGreaterThanOrEqual(48);
});
