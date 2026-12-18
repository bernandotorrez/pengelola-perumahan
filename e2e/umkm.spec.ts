import { expect as playwrightExpect, test } from '@playwright/test';
import { expectNoA11yViolations } from './helpers/axe';
import { loginWithMfa, unenrollCurrentUserFactors } from './helpers/mfa';

const expect = playwrightExpect.configure({ timeout: 15_000 });

test('resident submits a catalog, receives a moderation decision, and shares the approved listing', async ({
  page,
  browser,
}, testInfo) => {
  test.setTimeout(90_000);
  const name = `Dapur Melati ${Date.now()}`;
  const reason = 'Tambahkan jam buka agar warga tahu kapan dapat memesan.';
  if (testInfo.project.name === 'pixel-7') await page.setViewportSize({ width: 320, height: 780 });
  await page.goto('/masuk?redirect=%2Fumkm%2Fusaha-saya');
  await page.getByLabel(/Email/).fill('warga.c12@kir2.test');
  await page.getByLabel(/Kata sandi/).fill('Password123!');
  await page.getByRole('button', { name: 'Masuk' }).click();

  await page.getByRole('button', { name: 'Tambah usaha' }).click();
  const form = page.getByRole('dialog');
  await form.getByLabel(/Nama usaha/).fill(name);
  await form.getByLabel(/Kategori/).selectOption('food_beverage');
  await form.getByLabel('Deskripsi usaha').fill('Makanan rumahan siap antar.');
  await form.getByLabel(/Nomor WhatsApp/).fill('081200000000');
  await form.getByLabel('Melayani antar').check();
  await expectNoA11yViolations(page);
  await form.getByRole('button', { name: 'Simpan draf' }).click();
  await expect(page.getByRole('heading', { name })).toBeVisible();

  await page.getByRole('button', { name: 'Kelola foto' }).click();
  await form
    .getByRole('group', { name: 'Logo usaha' })
    .locator('input[type=file]')
    .setInputFiles({
      name: 'logo-uji.png',
      mimeType: 'image/png',
      buffer: Buffer.from(
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAACklEQVR4nGMAAQAABQABDQottAAAAABJRU5ErkJggg==',
        'base64',
      ),
    });
  await form.getByRole('button', { name: 'Simpan', exact: true }).click();
  await expect(form).toBeHidden();

  await page.getByRole('button', { name: 'Tambah produk' }).click();
  await form.getByLabel(/Nama produk/).fill('Nasi uduk');
  await form.getByLabel('Deskripsi produk').fill('Nasi uduk dengan telur dan sambal kacang.');
  await form.getByLabel('Harga (Rp)').fill('15.000');
  await form.getByLabel('Harga mulai dari').check();
  await form.getByRole('button', { name: 'Simpan', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Nasi uduk' })).toBeVisible();

  const submit = async () => {
    await page.getByRole('button', { name: 'Ajukan moderasi' }).click();
    await form.getByRole('button', { name: 'Ajukan moderasi' }).click();
    await expect(page.getByText('Menunggu moderasi', { exact: true })).toBeVisible();
  };
  await submit();
  await page.goto('/umkm');
  await page.getByLabel('Cari usaha').fill(name);
  await expect(page.getByText('Tidak ada usaha yang cocok.')).toBeVisible();

  const adminContext = await browser.newContext();
  const admin = await adminContext.newPage();
  let loggedIn = false;
  try {
    await loginWithMfa(admin, 'ketua_rw@kir2.test', '/admin/umkm');
    loggedIn = true;
    await admin.getByLabel('Usaha menunggu moderasi').selectOption({ label: name });
    await expect(admin.getByRole('heading', { name: 'Nasi uduk' })).toBeVisible();
    await expect(admin.getByRole('img', { name: `${name}, foto 1 dari 1` })).toBeVisible();
    await admin.getByRole('button', { name: 'Tolak usaha' }).click();
    const review = admin.getByRole('dialog');
    await expect(review.getByRole('button', { name: 'Tolak usaha' })).toBeDisabled();
    await review.getByLabel(/Alasan penolakan/).fill(reason);
    await expectNoA11yViolations(admin);
    await review.getByRole('button', { name: 'Tolak usaha' }).click();
    await expect(review).toBeHidden();

    await page.goto('/umkm/usaha-saya');
    await expect(page.getByText(reason)).toBeVisible();
    await page.getByRole('button', { name: 'Ubah data usaha' }).click();
    await form.getByLabel('Jam buka').fill('06.00–12.00');
    await form.getByRole('button', { name: 'Simpan', exact: true }).click();
    await expect(form).toBeHidden();
    await submit();

    await admin.reload();
    await admin.getByLabel('Usaha menunggu moderasi').selectOption({ label: name });
    await admin.getByRole('button', { name: 'Setujui usaha' }).click();
    await review.getByRole('button', { name: 'Setujui usaha' }).click();
    await expect(review).toBeHidden();
  } finally {
    if (loggedIn && !admin.isClosed()) await unenrollCurrentUserFactors(admin);
    await adminContext.close();
  }

  await page.goto('/umkm');
  await page.getByLabel('Cari usaha').fill(name);
  await page.getByLabel('Kategori').selectOption('services');
  await expect(page.getByText('Tidak ada usaha yang cocok.')).toBeVisible();
  await page.getByLabel('Kategori').selectOption('food_beverage');
  await page.getByRole('link', { name }).click();

  await expect(page.getByRole('img', { name: `${name}, foto 1 dari 1` })).toBeVisible();
  await expect(page.getByText(/Mulai dari Rp\s?15\.000/)).toBeVisible();
  await expect(page.getByText('Nasi uduk dengan telur dan sambal kacang.')).toBeVisible();
  const productOrder = await page
    .getByRole('link', { name: 'Pesan Nasi uduk via WhatsApp' })
    .getAttribute('href');
  expect(new URL(productOrder!).searchParams.get('text')).toBe(
    `Halo, saya warga C-12 dari aplikasi SatuPagar, mau pesan Nasi uduk dari ${name}.`,
  );
  await expect(page.getByText('06.00–12.00')).toBeVisible();
  const whatsapp = await page
    .getByRole('link', { name: 'Pesan via WhatsApp' })
    .getAttribute('href');
  expect(whatsapp).toBeTruthy();
  const messageUrl = new URL(whatsapp!);
  expect(messageUrl.origin + messageUrl.pathname).toBe('https://wa.me/6281200000000');
  expect(messageUrl.searchParams.get('text')).toBe(
    `Halo, saya warga C-12 dari aplikasi SatuPagar, mau tanya tentang ${name}.`,
  );
  await expectNoA11yViolations(page);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
    page.viewportSize()!.width,
  );

  await page.goto('/umkm/usaha-saya');
  await page.getByRole('button', { name: 'Nonaktifkan usaha' }).click();
  await form.getByRole('button', { name: 'Nonaktifkan usaha' }).click();
  await expect(page.getByText('Nonaktif', { exact: true })).toBeVisible();
});
