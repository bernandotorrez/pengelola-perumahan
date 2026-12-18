import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { writeFileSync } from 'node:fs';
import { loginWithMfa, unenrollCurrentUserFactors } from './helpers/mfa';
import { loginPlatformAdmin } from './helpers/platform';

const RESIDENT_ROUTES = [
  '/', '/akun', '/akun/keamanan', '/akun/privasi', '/akun/tampilan', '/aset', '/aset/pinjaman',
  '/cctv', '/darurat', '/dokumen', '/info', '/kas', '/kegiatan', '/keluarga', '/keluarga/undang',
  '/lapor', '/lapor/baru', '/notifikasi', '/tagihan', '/tagihan/bayar', '/tagihan/riwayat',
  '/tamu', '/tamu/baru', '/umkm', '/umkm/usaha-saya', '/voting',
];
const SECURITY_ROUTES = [
  '/security', '/security/jadwal', '/security/scan', '/security/tamu', '/security/tamu/baru',
  '/security/perawatan',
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
const PUBLIC_ROUTES = ['/masuk', '/daftar', '/lupa-sandi', '/kebijakan-privasi', '/syarat-penggunaan'];

interface Row { route: string; viewport: string; id: string; impact: string; nodes: number; target: string }
const rows: Row[] = [];
const viewports = [
  { name: 'desktop', width: 1366, height: 820 },
  { name: 'mobile', width: 390, height: 800 },
];

async function audit(page: Page, routes: string[], label: string) {
  for (const vp of viewports) {
    await page.setViewportSize({ width: vp.width, height: vp.height });
    for (const route of routes) {
      if (process.env.A11Y_ONLY && !new RegExp(process.env.A11Y_ONLY).test(route)) continue;
      await page.goto(route);
      await page.locator('main').first().waitFor({ state: 'visible', timeout: 15_000 }).catch(() => undefined);
      await page.waitForLoadState('networkidle', { timeout: 10_000 }).catch(() => undefined);
      await page.waitForTimeout(700);
      const result = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
        .analyze();
      for (const v of result.violations) {
        rows.push({ route: `${label} ${route}`, viewport: vp.name, id: v.id, impact: v.impact ?? 'minor', nodes: v.nodes.length, target: v.nodes[0]?.target.join(' ') ?? '' });
      }
    }
  }
}

test.describe('axe sweep over every route', () => {
  test.skip(({ browserName, isMobile }) => browserName !== 'chromium' || isMobile, 'viewports set explicitly');
  test.setTimeout(600_000);

  test.afterAll(() => {
    if (process.env.A11Y_REPORT) writeFileSync(process.env.A11Y_REPORT, JSON.stringify(rows, null, 2));
  });

  test('public routes', async ({ page }) => {
    await audit(page, PUBLIC_ROUTES, 'publik');
  });

  test('resident routes', async ({ page }) => {
    await page.goto('/masuk');
    await page.getByLabel(/Email/).fill('warga.c12@kir2.test');
    await page.getByLabel(/Kata sandi/).fill('Password123!');
    await page.getByRole('button', { name: 'Masuk' }).click();
    await page.waitForURL((u) => !u.pathname.startsWith('/masuk'));
    await audit(page, RESIDENT_ROUTES, 'warga');
  });

  test('security routes', async ({ page }) => {
    await page.goto('/masuk');
    await page.getByLabel(/Email/).fill('security1@kir2.test');
    await page.getByLabel(/Kata sandi/).fill('Password123!');
    await page.getByRole('button', { name: 'Masuk' }).click();
    await page.waitForURL((u) => !u.pathname.startsWith('/masuk'));
    await audit(page, SECURITY_ROUTES, 'security');
  });

  test('admin routes', async ({ page }) => {
    await loginWithMfa(page, 'super_admin@kir2.test', '/admin');
    try {
      await audit(page, ADMIN_ROUTES, 'admin');
    } finally {
      await unenrollCurrentUserFactors(page);
    }
  });

  test('platform console', async ({ page }) => {
    await loginPlatformAdmin(page);
    try {
      await audit(page, ['/platform'], 'platform');
    } finally {
      await unenrollCurrentUserFactors(page);
    }
  });

  test('no serious or critical violations anywhere', () => {
    const bad = rows.filter((r) => r.impact === 'serious' || r.impact === 'critical');
    expect(bad.map((r) => `${r.route} [${r.viewport}] ${r.id} (${r.impact}) x${r.nodes} ${r.target}`)).toEqual([]);
  });
});
