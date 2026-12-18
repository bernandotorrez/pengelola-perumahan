import { expect, test, type Page } from '@playwright/test';
import { expectNoA11yViolations } from './helpers/axe';
import { loginWithMfa, unenrollCurrentUserFactors } from './helpers/mfa';

const ADMIN_ROUTES = [
  '/admin', '/admin/warga', '/admin/warga/verifikasi', '/admin/warga/daftarkan', '/admin/struktur', '/admin/statistik',
  '/admin/tagihan', '/admin/tagihan/tarif', '/admin/tagihan/pengecualian', '/admin/tagihan/komponen', '/admin/tagihan/cicilan',
  '/admin/tagihan/verifikasi', '/admin/iuran',
  '/admin/kas', '/admin/kas/transaksi', '/admin/kas/laporan', '/admin/kepatuhan',
  '/admin/security/jadwal', '/admin/tamu', '/admin/panic', '/admin/cctv', '/admin/pengumuman',
  '/admin/kegiatan', '/admin/rapat', '/admin/voting', '/admin/laporan', '/admin/umkm',
  '/admin/aset', '/admin/fasilitas', '/admin/vendor', '/admin/dokumen', '/admin/maintenance',
  '/admin/pengaturan', '/admin/pengaturan/peran', '/admin/pengaturan/ai', '/admin/audit',
];

const ROLES = [
  'super_admin@kir2.test',
  'ketua_rw@kir2.test',
  'ketua_rt3@kir2.test',
  'bendahara@kir2.test',
  'sekretaris@kir2.test',
  'koordinator@kir2.test',
];

async function visibleMenuPaths(page: Page): Promise<Set<string>> {
  await page.goto('/admin');
  const nav = page.getByRole('navigation', { name: 'Menu utama' }).first();
  await expect(nav).toBeVisible();
  // Open every collapsed group so all links are in the DOM.
  const collapsed = nav.locator('button[aria-expanded="false"]');
  for (let n = await collapsed.count(); n > 0; n = await collapsed.count()) {
    await collapsed.first().click();
  }
  const hrefs = await nav.locator('a').evaluateAll((els) => els.map((el) => el.getAttribute('href') ?? ''));
  return new Set(hrefs);
}

test.describe('admin menu matches what each role may open', () => {
  test.skip(({ browserName, isMobile }) => browserName !== 'chromium' || isMobile, 'desktop sidebar');
  test.use({ viewport: { width: 1366, height: 820 } });
  test.setTimeout(240_000);

  for (const email of ROLES) {
    test(`${email}: every menu link opens, every hidden page redirects to 403`, async ({ page }) => {
      await loginWithMfa(page, email, '/admin');
      try {
        const menu = await visibleMenuPaths(page);
        const problems: string[] = [];
        for (const route of ADMIN_ROUTES) {
          await page.goto(route);
          await page.waitForLoadState('networkidle').catch(() => undefined);
          const onForbidden = new URL(page.url()).pathname === '/403';
          const shown = menu.has(route);
          if (shown && onForbidden) problems.push(`${route}: in menu but redirected to /403`);
          if (!shown && !onForbidden && route !== '/admin') problems.push(`${route}: hidden from menu but still opens`);
          if (shown && !onForbidden) {
            const body = (await page.locator('main').innerText()).toLowerCase();
            if (body.includes('tidak memiliki izin') || body.includes('akses ditolak')) {
              problems.push(`${route}: in menu but page says forbidden`);
            }
          }
        }
        expect(problems, `${email}\n${problems.join('\n')}`).toEqual([]);
      } finally {
        await unenrollCurrentUserFactors(page);
      }
    });
  }
});

test('shared pages keep the board menu until the user switches to the resident area', async ({
  page,
  isMobile,
}) => {
  await loginWithMfa(page, 'bendahara@kir2.test');
  const openMenu = async () => {
    if (isMobile) await page.getByRole('button', { name: 'Buka menu', exact: true }).click();
    return page.getByRole('navigation', { name: 'Menu utama', exact: true });
  };
  const breadcrumb = page.getByRole('navigation', { name: 'Jejak halaman' });
  const notifications = page.getByRole('banner').getByRole('link', { name: /^Notifikasi/ });

  try {
    await expect(breadcrumb).toContainText('Panel Pengurus');
    await notifications.click();
    await expect(page).toHaveURL(/\/notifikasi\?menu=pengurus$/);
    await expect(page.getByRole('heading', { name: 'Notifikasi', exact: true })).toBeVisible();
    await expect(breadcrumb).toContainText('Panel Pengurus');
    await page.reload();
    await expect(breadcrumb).toContainText('Panel Pengurus');
    await expectNoA11yViolations(page);

    const menu = await openMenu();
    await expect(menu.getByRole('link', { name: 'Dasbor', exact: true })).toBeVisible();
    await page.getByRole('link', { name: 'Bantuan', exact: true }).click();
    const main = page.getByRole('main');
    await main.getByRole('link', { name: 'Tampilan', exact: true }).click();
    await expect(main.getByRole('heading', { name: 'Tampilan & Ukuran Teks' })).toBeVisible();
    await expect(breadcrumb).toContainText('Panel Pengurus');
    await main.getByRole('link', { name: 'Kembali', exact: true }).click();
    await expect(main.getByRole('heading', { name: 'Akun', exact: true })).toBeVisible();
    await expect(breadcrumb).toContainText('Panel Pengurus');

    await openMenu();
    await page.getByRole('link', { name: 'Buka area warga', exact: true }).click();
    await expect(page).toHaveURL('/');
    await expect(breadcrumb).toContainText('Warga');
    await notifications.click();
    await expect(page).toHaveURL('/notifikasi');
    await expect(page.getByRole('heading', { name: 'Notifikasi', exact: true })).toBeVisible();
    await expect(breadcrumb).toContainText('Warga');
    await openMenu();
    await expect(menu.getByRole('link', { name: 'Beranda', exact: true })).toBeVisible();
  } finally {
    await unenrollCurrentUserFactors(page);
  }
});
