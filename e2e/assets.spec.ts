import { expect, test } from '@playwright/test';
import { formatInTimeZone } from 'date-fns-tz';
import { expectNoA11yViolations } from './helpers/axe';
import { loginWithMfa, unenrollCurrentUserFactors } from './helpers/mfa';

test('a 50-chair asset keeps ten chairs available when forty are approved', async ({ page, browser }, testInfo) => {
  test.setTimeout(90_000);
  const name = `Kursi uji ${testInfo.project.name} ${Date.now()}`;
  const purpose = `Peminjaman 40 kursi ${name}`;
  const timezone = 'Asia/Jakarta';
  const start = formatInTimeZone(Date.now() + 86_400_000, timezone, "yyyy-MM-dd'T'HH:mm");
  const end = formatInTimeZone(Date.now() + 90_000_000, timezone, "yyyy-MM-dd'T'HH:mm");
  const context = await browser.newContext({
    baseURL: testInfo.project.use.baseURL,
    viewport: testInfo.project.use.viewport,
    isMobile: testInfo.project.use.isMobile,
    hasTouch: testInfo.project.use.hasTouch,
  });
  const resident = await context.newPage();
  let assetUrl: string | undefined;
  let registered = false;
  let loanRequested = false;

  try {
    await loginWithMfa(page, 'sekretaris@kir2.test', '/admin/aset');
    await page.getByRole('button', { name: 'Tambah aset' }).click();
    await page.getByLabel(/Nama aset/).fill(name);
    await page.getByLabel(/Jumlah total/).fill('50');
    await page.getByLabel('Lokasi simpan').fill('Gudang uji');
    await page.getByLabel('Biaya sewa per peminjaman').fill('50000');
    await expectNoA11yViolations(page);
    await page.getByRole('button', { name: 'Simpan', exact: true }).click();
    await expect(page.getByRole('heading', { name })).toBeVisible();
    registered = true;

    await resident.goto('/masuk?redirect=%2Faset');
    await resident.getByLabel(/Email/).fill('warga.c12@kir2.test');
    await resident.getByLabel(/Kata sandi/).fill('Password123!');
    await resident.getByRole('button', { name: 'Masuk' }).click();
    const asset = resident.getByRole('link', { name: new RegExp(name) });
    await expect(asset).toBeVisible();
    await expectNoA11yViolations(resident);
    await asset.click();
    assetUrl = resident.url();
    await expect(resident.getByRole('heading', { name })).toBeVisible();
    await expect(resident.getByText('Gudang uji')).toBeVisible();
    await expectNoA11yViolations(resident);

    await resident.getByLabel(/Jumlah dipinjam/).fill('40');
    await resident.getByLabel(/Mulai pinjam/).fill(start);
    await resident.getByLabel(/Batas pengembalian/).fill(end);
    await resident.getByLabel(/Keperluan/).fill(purpose);
    await resident.getByRole('button', { name: 'Kirim pengajuan' }).click();
    await expect(resident.getByRole('heading', { name: 'Pinjaman saya' })).toBeVisible();
    await expect(resident.getByText(purpose, { exact: true })).toBeVisible();
    loanRequested = true;
    await expectNoA11yViolations(resident);

    await page.getByRole('link', { name: 'Pinjaman aset' }).click();
    const loan = page.getByRole('listitem').filter({ has: page.getByRole('heading', { name, exact: true }) });
    await loan.getByRole('button', { name: 'Setujui pinjaman' }).click();
    const dialog = page.getByRole('dialog');
    await expectNoA11yViolations(page);
    await dialog.getByRole('button', { name: 'Setujui pinjaman' }).click();
    await expect(loan.getByText('Disetujui', { exact: true })).toBeVisible();

    await resident.reload();
    const ownLoan = resident.getByRole('listitem').filter({ has: resident.getByRole('heading', { name, exact: true }) });
    await expect(ownLoan.getByRole('link', { name: /Tagihan sewa.*50.000/ })).toBeVisible();
    await resident.goto(assetUrl);
    await expect(resident.getByText(/40 unit terpakai/).first()).toBeVisible();
    await resident.getByLabel(/Jumlah dipinjam/).fill('20');
    await resident.getByLabel(/Mulai pinjam/).fill(start);
    await resident.getByLabel(/Batas pengembalian/).fill(end);
    await resident.getByLabel(/Keperluan/).fill('Peminjaman 20 kursi pada jadwal yang sama');
    await resident.getByRole('button', { name: 'Kirim pengajuan' }).click();
    await expect(resident.getByRole('alert').filter({ hasText: /Tersedia 10 unit/ })).toBeVisible();
  } finally {
    try {
      if (loanRequested) {
        await resident.goto('/aset/pinjaman');
        const ownLoan = resident.getByRole('listitem').filter({ has: resident.getByRole('heading', { name, exact: true }) });
        await ownLoan.getByRole('button', { name: 'Batalkan pinjaman' }).click();
        await resident.getByRole('dialog').getByRole('button', { name: 'Batalkan pinjaman' }).click();
        await expect(ownLoan.getByText('Dibatalkan', { exact: true }).first()).toBeVisible();
      }
      if (registered) {
        await page.goto('/admin/aset');
        await page.getByRole('button', { name: `Ubah aset ${name}` }).click();
        await page.getByRole('checkbox', { name: 'Tampil di katalog' }).uncheck();
        await page.getByRole('button', { name: 'Simpan', exact: true }).click();
        const card = page.getByRole('listitem').filter({ has: page.getByRole('heading', { name, exact: true }) });
        await expect(card.getByText('Nonaktif', { exact: true })).toBeVisible();
      }
    } finally {
      await context.close();
      await unenrollCurrentUserFactors(page);
    }
  }
});
