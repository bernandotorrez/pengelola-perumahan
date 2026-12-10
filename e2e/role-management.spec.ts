import { expect, test } from '@playwright/test';
import { expectNoA11yViolations } from './helpers/axe';
import { loginWithMfa, unenrollCurrentUserFactors } from './helpers/mfa';

test('super admin can invite a non-resident staff member and manage their role', async ({
  page,
  request,
}) => {
  await loginWithMfa(page, 'super_admin@kir2.test', '/admin/pengaturan/peran');
  try {
    await expect(page.getByRole('heading', { name: 'Manajemen peran', exact: true })).toBeVisible();
    await expectNoA11yViolations(page);
    const suffix = Date.now().toString();
    const email = `staf.${suffix}@kir2.test`;
    const name = `Staf uji ${suffix}`;
    const invite = page.getByRole('region', { name: 'Undang staf non-warga' });
    await invite.getByLabel(/Email/).fill(email);
    await invite.getByLabel(/Nama lengkap/).fill(name);
    await invite.getByRole('button', { name: 'Kirim undangan' }).click();
    await expect(invite.getByRole('status')).toHaveText('Undangan staf dikirim.', {
      timeout: 15_000,
    });
    await expect
      .poll(async () => {
        const response = await request.get('http://127.0.0.1:54324/api/v1/messages');
        const result: { messages: { To: { Address: string }[] }[] } = await response.json();
        return result.messages.some((message) =>
          message.To.some(({ Address }) => Address === email),
        );
      })
      .toBe(true);

    const existing = page.getByRole('region', { name: 'Peran akun terdaftar' });
    await existing.getByLabel('Cari nama akun').fill(name);
    await existing.getByRole('combobox', { name: 'Akun', exact: true }).click();
    await page.getByRole('option', { name, exact: true }).click();
    await expect(existing.getByText('Security', { exact: true }).first()).toBeVisible();
    await existing.getByRole('button', { name: 'Cabut peran Security', exact: true }).click();
    await page
      .getByRole('dialog')
      .getByRole('button', { name: 'Cabut peran', exact: true })
      .click();
    await expect(existing.getByText('Belum ada peran pengurus atau petugas.')).toBeVisible();
    await existing.getByRole('button', { name: 'Beri peran', exact: true }).click();
    await expect(existing.getByRole('button', { name: 'Cabut peran Security' })).toBeVisible();

    await page.goto('/admin/pengaturan');
    await expect(page.getByLabel('Nomor Pos Security')).toHaveValue('6281200000001');
    await expectNoA11yViolations(page);
  } finally {
    await unenrollCurrentUserFactors(page);
  }
});
