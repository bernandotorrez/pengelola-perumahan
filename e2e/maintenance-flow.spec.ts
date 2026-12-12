import { expect, test } from '@playwright/test';
import { loginWithMfa, unenrollCurrentUserFactors } from './helpers/mfa';

test.use({ actionTimeout: 10_000 });
test('admin adds a facility and a vendor, then opens a maintenance ticket for them', async ({ page }) => {
  test.setTimeout(120_000);
  const suffix = Date.now().toString().slice(-6);
  const facility = `Lampu Jalan Uji ${suffix}`;
  const vendor = `Vendor Uji ${suffix}`;
  const ticket = `Ganti lampu ${suffix}`;

  await loginWithMfa(page, 'super_admin@kir2.test', '/admin/fasilitas');
  try {
    await page.getByRole('button', { name: 'Tambah fasilitas' }).click();
    const facilityDialog = page.getByRole('dialog');
    await facilityDialog.getByLabel(/Nama fasilitas/).fill(facility);
    await facilityDialog.getByRole('button', { name: 'Simpan' }).click();
    await expect(page.getByText('Fasilitas disimpan.')).toBeVisible({ timeout: 10_000 });
    await expect(page.getByRole('main').getByText(facility)).toBeVisible();

    await page.goto('/admin/vendor');
    await page.getByRole('button', { name: 'Tambah vendor' }).click();
    const vendorDialog = page.getByRole('dialog');
    await vendorDialog.getByLabel(/Nama vendor/).fill(vendor);
    await vendorDialog.getByRole('button', { name: 'Simpan' }).click();
    await expect(page.getByText('Vendor disimpan.')).toBeVisible({ timeout: 10_000 });
    await expect(page.getByRole('main').getByText(vendor)).toBeVisible();

    await page.goto('/admin/maintenance');
    await page.getByRole('button', { name: 'Tiket baru' }).click();
    const ticketDialog = page.getByRole('dialog');
    await ticketDialog.getByLabel(/Judul/).fill(ticket);
    await ticketDialog.getByLabel(/Uraian/).fill('Lampu mati, perlu diganti.');
    await ticketDialog.getByLabel(/Fasilitas/).selectOption({ label: facility });
    await ticketDialog.getByRole('button', { name: 'Simpan' }).click();
    await expect(page.getByText('Tiket dibuat.')).toBeVisible({ timeout: 10_000 });
    await expect(page.getByRole('main').getByText(ticket).first()).toBeVisible();
  } finally {
    await unenrollCurrentUserFactors(page);
  }
});
