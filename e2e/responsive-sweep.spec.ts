import { expect, test, type Page } from '@playwright/test';
import { loginWithMfa, unenrollCurrentUserFactors } from './helpers/mfa';
import { loginPlatformAdmin } from './helpers/platform';

const VIEWPORTS = [
  { name: '320', width: 320, height: 700 },
  { name: '768', width: 768, height: 900 },
  { name: '1366', width: 1366, height: 820 },
];

const RESIDENT_ROUTES = [
  '/', '/akun', '/akun/keamanan', '/akun/privasi', '/akun/tampilan', '/aset', '/aset/pinjaman',
  '/cctv', '/darurat', '/dokumen', '/info', '/kas', '/kegiatan', '/keluarga', '/keluarga/undang',
  '/lapor', '/lapor/baru', '/notifikasi', '/tagihan', '/tagihan/bayar', '/tagihan/riwayat',
  '/tamu', '/tamu/baru', '/umkm', '/umkm/usaha-saya', '/voting',
];

const ADMIN_ROUTES = [
  '/admin', '/admin/warga', '/admin/warga/verifikasi', '/admin/warga/daftarkan', '/admin/struktur', '/admin/statistik',
  '/admin/tagihan', '/admin/tagihan/tarif', '/admin/tagihan/pengecualian', '/admin/tagihan/komponen',
  '/admin/tagihan/verifikasi', '/admin/iuran',
  '/admin/kas', '/admin/kas/transaksi', '/admin/kas/laporan', '/admin/kepatuhan',
  '/admin/security/jadwal', '/admin/tamu', '/admin/panic', '/admin/cctv', '/admin/pengumuman',
  '/admin/kegiatan', '/admin/rapat', '/admin/voting', '/admin/laporan', '/admin/umkm',
  '/admin/aset', '/admin/fasilitas', '/admin/vendor', '/admin/dokumen', '/admin/maintenance',
  '/admin/pengaturan', '/admin/pengaturan/peran', '/admin/pengaturan/ai', '/admin/audit',
];

const SECURITY_ROUTES = ['/security', '/security/jadwal', '/security/perawatan', '/security/scan', '/security/tamu', '/security/tamu/baru'];

async function overflowOf(page: Page): Promise<string | null> {
  return page.evaluate(() => {
    const doc = document.documentElement;
    if (doc.scrollWidth > doc.clientWidth + 1) {
      const culprits: string[] = [];
      document.querySelectorAll('main *').forEach((el) => {
        const r = el.getBoundingClientRect();
        if (r.right > doc.clientWidth + 1 && r.width > 0 && culprits.length < 3) {
          culprits.push(`${el.tagName.toLowerCase()}.${String(el.className).slice(0, 50)}`);
        }
      });
      return `page ${doc.scrollWidth}>${doc.clientWidth} ${culprits.join(' | ')}`;
    }
    const main = document.getElementById('main');
    if (main && main.scrollWidth > main.clientWidth + 1) return `main ${main.scrollWidth}>${main.clientWidth}`;
    return null;
  });
}

async function sweep(page: Page, routes: string[], label: string) {
  const problems: string[] = [];
  for (const vp of VIEWPORTS) {
    await page.setViewportSize({ width: vp.width, height: vp.height });
    for (const route of routes) {
      await page.goto(route);
      await page.locator('main').first().waitFor({ state: 'visible', timeout: 15_000 }).catch(() => undefined);
      await page.waitForLoadState('networkidle').catch(() => undefined);
      await page.waitForTimeout(500);
      const issue = await overflowOf(page);
      if (issue) problems.push(`${label} ${vp.name}px ${route}: ${issue}`);
      if (process.env.SWEEP_SHOTS) {
        const file = `${process.env.SWEEP_SHOTS}/${label}-${vp.name}-${route.replace(/\//g, '_') || 'root'}.png`;
        await page.screenshot({ path: file });
      }
    }
  }
  expect(problems, problems.join('\n')).toEqual([]);
}

test.describe('responsive sweep (320 / 768 / 1366)', () => {
  test.skip(({ browserName, isMobile }) => browserName !== 'chromium' || isMobile, 'viewports are set explicitly');
  test.setTimeout(420_000);

  test('resident routes never scroll sideways', async ({ page }) => {
    await page.goto('/masuk');
    await page.getByLabel(/Email/).fill('warga.c12@kir2.test');
    await page.getByLabel(/Kata sandi/).fill('Password123!');
    await page.getByRole('button', { name: 'Masuk' }).click();
    await page.waitForURL((u) => !u.pathname.startsWith('/masuk'));
    await sweep(page, RESIDENT_ROUTES, 'warga');
  });

  test('security routes never scroll sideways', async ({ page }) => {
    await page.goto('/masuk');
    await page.getByLabel(/Email/).fill('security1@kir2.test');
    await page.getByLabel(/Kata sandi/).fill('Password123!');
    await page.getByRole('button', { name: 'Masuk' }).click();
    await page.waitForURL((u) => !u.pathname.startsWith('/masuk'));
    await sweep(page, SECURITY_ROUTES, 'security');
  });

  test('admin routes never scroll sideways', async ({ page }) => {
    await loginWithMfa(page, 'super_admin@kir2.test', '/admin');
    try {
      await sweep(page, ADMIN_ROUTES, 'admin');
    } finally {
      await unenrollCurrentUserFactors(page);
    }
  });

  test('platform console never scrolls sideways', async ({ page }) => {
    await loginPlatformAdmin(page);
    try {
      await sweep(page, ['/platform'], 'platform');
    } finally {
      await unenrollCurrentUserFactors(page);
    }
  });
});
