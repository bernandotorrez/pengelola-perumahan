import { expect, test } from '@playwright/test';
import { expectNoA11yViolations } from './helpers/axe';
import { loginWithMfa, unenrollCurrentUserFactors } from './helpers/mfa';

test('the RT head resolves a report and the resident rates the response', async ({
  browser,
  page,
}) => {
  const title = `Saluran tersumbat ${Date.now()}`;
  await page.goto('/masuk?redirect=%2Flapor%2Fbaru');
  await page.getByLabel(/Email/).fill('warga.c12@kir2.test');
  await page.getByLabel(/Kata sandi/).fill('Password123!');
  await page.getByRole('button', { name: 'Masuk', exact: true }).click();
  await page.getByLabel(/Kategori/).selectOption('drainage');
  await page.getByLabel(/Judul laporan/).fill(title);
  await page.getByLabel(/Uraian kejadian/).fill('Saluran uji di depan taman.');
  await page.getByRole('button', { name: 'Kirim laporan' }).click();
  await expect(page.getByRole('heading', { name: title })).toBeVisible();

  const adminSession = await browser.newContext();
  const admin = await adminSession.newPage();
  try {
    await loginWithMfa(admin, 'ketua_rt3@kir2.test', '/admin/laporan');
    await admin.getByLabel('Kategori').selectOption('drainage');
    await admin.getByLabel('Status', { exact: true }).selectOption('new');
    await admin.getByRole('link', { name: title }).click();
    await expect(admin.getByRole('heading', { name: title })).toBeVisible();
    await admin.getByLabel('Penanggung jawab').selectOption({ label: 'Pak Rudi RT 03' });
    await admin.getByRole('button', { name: 'Simpan penugasan' }).click();
    await expect(admin.getByText('Penanggung jawab: Pak Rudi RT 03')).toBeVisible();
    await admin.getByLabel(/Tulis komentar/).fill('Catatan internal sintetis');
    await admin.getByLabel('Komentar internal pengurus').check();
    await admin.getByRole('button', { name: 'Kirim komentar' }).click();
    await expect(admin.getByText('Catatan internal sintetis')).toBeVisible();
    await expectNoA11yViolations(admin);
    await admin.getByRole('button', { name: 'Simpan status' }).click();
    await expect(admin.getByLabel('Status berikutnya')).toHaveValue('resolved');
    await admin.getByLabel(/Catatan penanganan/).fill('Saluran dibersihkan.');
    await admin.getByRole('button', { name: 'Simpan status' }).click();
    await expect(admin.getByText('Catatan penyelesaian: Saluran dibersihkan.')).toBeVisible();
  } finally {
    await unenrollCurrentUserFactors(admin);
    await adminSession.close();
  }

  await page.reload();
  await expect(page.getByText('Catatan penyelesaian: Saluran dibersihkan.')).toBeVisible();
  await expect(page.getByText('Catatan internal sintetis')).toHaveCount(0);
  await page.getByLabel(/Nilai 1 sampai 5/).selectOption('5');
  await page.getByRole('button', { name: 'Simpan penilaian' }).click();
  await expect(page.getByText('Penilaian tersimpan: 5 dari 5')).toBeVisible();
});
