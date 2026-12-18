import { expect, test } from '@playwright/test';
import { formatInTimeZone } from 'date-fns-tz';
import { expectNoA11yViolations } from './helpers/axe';
import { loginWithMfa, unenrollCurrentUserFactors } from './helpers/mfa';

const timezone = 'Asia/Jakarta';
const local = (offsetMs: number) =>
  formatInTimeZone(Date.now() + offsetMs, timezone, "yyyy-MM-dd'T'HH:mm");

test('the secretary schedules a board meeting, invites a member, and cancels it', async ({ page }, testInfo) => {
  test.setTimeout(90_000);
  const title = `Rapat uji ${testInfo.project.name} ${Date.now()}`;
  let created = false;
  try {
    await loginWithMfa(page, 'sekretaris@kir2.test', '/admin/rapat');
    await page.getByRole('button', { name: 'Jadwalkan rapat' }).click();
    await page.getByLabel('Judul rapat').fill(title);
    await page.getByLabel('Agenda (satu poin per baris)').fill('Anggaran 2027\nJadwal kerja bakti');
    await page.getByLabel('Lokasi').fill('Balai warga');
    await page.getByLabel('Mulai').fill(local(2 * 86_400_000));
    await page.getByLabel('Selesai').fill(local(2 * 86_400_000 + 7_200_000));
    await expectNoA11yViolations(page);
    await page.getByRole('button', { name: 'Simpan', exact: true }).click();
    await expect(page.getByRole('heading', { name: title, level: 2 })).toBeVisible();
    created = true;

    await page.getByText('Undang peserta').click();
    await page.getByLabel('Pak Hendra Bendahara').check();
    await expectNoA11yViolations(page);
    await page.getByRole('button', { name: 'Kirim 1 undangan' }).click();
    await expect(page.getByText('1 undangan dikirim.')).toBeVisible();
    await expect(page.getByRole('listitem').filter({ hasText: 'Pak Hendra Bendahara' })).toContainText(
      'Belum merespons',
    );
  } finally {
    if (created) {
      await page.getByRole('button', { name: 'Batalkan rapat' }).first().click();
      await page.getByLabel('Alasan pembatalan').fill('Pengujian otomatis');
      await page.getByRole('button', { name: 'Batalkan rapat' }).last().click();
      await expect(page.getByText('Rapat dibatalkan').first()).toBeVisible();
    }
    await unenrollCurrentUserFactors(page);
  }
});

test('the secretary drafts a poll and cancels it with a reason', async ({ page }, testInfo) => {
  test.setTimeout(90_000);
  const title = `Voting uji ${testInfo.project.name} ${Date.now()}`;
  let created = false;
  try {
    await loginWithMfa(page, 'sekretaris@kir2.test', '/admin/voting');
    await page.getByRole('button', { name: 'Buat voting' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('button', { name: 'Simpan draf' }).click();
    await expect(dialog.getByRole('alert')).toHaveText('Judul voting minimal 5 karakter.');
    await expect(dialog.getByLabel('Judul voting')).toBeFocused();
    await dialog.getByLabel('Judul voting').fill(title);
    await dialog.getByRole('textbox', { name: 'Opsi 1', exact: true }).fill('Sabtu');
    await dialog.getByRole('textbox', { name: 'Opsi 2', exact: true }).fill('Minggu');
    await dialog.getByLabel('Waktu buka').fill(local(86_400_000));
    await dialog.getByLabel('Batas waktu').fill(local(2 * 86_400_000));
    await expectNoA11yViolations(page);
    await dialog.getByRole('button', { name: 'Simpan draf' }).click();
    await expect(page.getByText('Draf voting tersimpan.')).toBeVisible();
    const item = page.getByRole('listitem').filter({ has: page.getByRole('heading', { name: title }) });
    await expect(item.getByText('Draf', { exact: true })).toBeVisible();
    created = true;
    await expectNoA11yViolations(page);

    await item.getByRole('button', { name: 'Batalkan voting' }).click();
    await page.getByRole('dialog').getByLabel('Alasan').fill('Pengujian otomatis');
    await page.getByRole('dialog').getByRole('button', { name: 'Batalkan voting' }).click();
    await expect(page.getByText('Voting telah dibatalkan.')).toBeVisible();
    created = false;
  } finally {
    if (created) {
      await page.goto('/admin/voting');
    }
    await unenrollCurrentUserFactors(page);
  }
});

test('the super admin switches the voting right to owners and back', async ({ page }) => {
  test.setTimeout(90_000);
  let changed = false;
  try {
    await loginWithMfa(page, 'super_admin@kir2.test', '/admin/pengaturan');
    const owner = page.getByRole('radio', { name: 'Pemilik rumah' });
    await expect(owner).toBeVisible();
    await expectNoA11yViolations(page);
    await owner.check();
    await page.getByRole('button', { name: 'Simpan hak suara' }).click();
    await expect(page.getByText('Pengaturan hak suara disimpan.').first()).toBeVisible();
    changed = true;
    await page.reload();
    await expect(page.getByRole('radio', { name: 'Pemilik rumah' })).toBeChecked();
  } finally {
    if (changed) {
      await page.getByRole('radio', { name: 'Penghuni rumah' }).check();
      await page.getByRole('button', { name: 'Simpan hak suara' }).click();
      await expect(page.getByRole('radio', { name: 'Penghuni rumah' })).toBeChecked();
      await expect(page.getByRole('button', { name: 'Simpan hak suara' })).toBeDisabled();
    }
    await unenrollCurrentUserFactors(page);
  }
});
