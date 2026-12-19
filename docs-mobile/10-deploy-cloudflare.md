# 10 — Runbook Deploy Cloudflare (Worker `satupagar-edge` + Pages)

Langkah bertanda 👤 dikerjakan pengurus/pemilik akun (membuat akun, menyetujui syarat, memasukkan kredensial produksi), sesuai `AGENTS.md`. Agent boleh menyiapkan perintah dan konfigurasi, tidak menjalankan langkah 👤.

## 1. Biaya

| Layanan | Paket | Batas yang relevan | Cukup untuk |
|---|---|---|---|
| Workers | Gratis | 100.000 request/hari, 10 ms CPU per request, 50 subrequest per request | 1 perumahan ±2.500 akun: config dibaca saat start (cache 5 menit) + push uji sesekali |
| Workers | Paid ($5/bulan) | request tak terbatas (berbayar per juta), CPU default 30 s | bila banyak perumahan atau perlu log lebih lama |
| Workers KV | ikut Workers | gratis: 100.000 baca & 1.000 tulis/hari | cache token FCM (1 tulis/50 menit) + rate limit push uji |
| Pages | Gratis | sudah dipakai web (D28) | `assetlinks.json` + halaman unduh |

Angka mengikuti halaman batas Cloudflare saat dokumen ditulis; periksa ulang sebelum go-live.

Kenapa CPU 10 ms cukup: tanda tangan RSA token Google memakai Web Crypto native (bukan WebAssembly) dan hanya terjadi ±sekali per 50 menit (token di-cache di KV); waktu menunggu jaringan tidak dihitung sebagai CPU.

## 2. Prasyarat

- Node.js (sudah ada untuk web) dan pnpm.
- 👤 Akun Cloudflare organisasi dengan 2FA; zona `satupagar.web.id` sudah di Cloudflare (dipakai Pages).
- 👤 Proyek Firebase per lingkungan (staging, prod) dan **service account khusus Worker** dengan peran "Firebase Cloud Messaging API Admin" saja. Unduh JSON kuncinya ke pengelola rahasia, bukan ke repo.
- URL + anon key Supabase per lingkungan (anon key publik; tetap disimpan sebagai secret agar repo bebas nilai lingkungan).

## 3. Pasang & uji lokal

```bash
pnpm --dir workers/edge install --ignore-workspace
```

```bash
pnpm --dir workers/edge test
```

```bash
cp workers/edge/.dev.vars.example workers/edge/.dev.vars
```

Isi `.dev.vars` dengan Supabase **lokal/staging** dan service account Firebase **uji**, lalu:

```bash
pnpm --dir workers/edge dev
```

```bash
curl -s http://localhost:8787/v1/app/config
```

`wrangler dev` mensimulasikan KV secara lokal, jadi ID KV placeholder tidak masalah di tahap ini.

## 4. Deploy staging

1. 👤 Login:
   ```bash
   pnpm --dir workers/edge exec wrangler login
   ```
2. Buat KV staging, salin `id` ke `env.staging.kv_namespaces[0].id` di `wrangler.jsonc`:
   ```bash
   pnpm --dir workers/edge exec wrangler kv namespace create EDGE_KV --env staging
   ```
3. 👤 Isi secret (nilai diketik di prompt, tidak masuk riwayat shell):
   ```bash
   pnpm --dir workers/edge exec wrangler secret put SUPABASE_URL --env staging
   ```
   ```bash
   pnpm --dir workers/edge exec wrangler secret put SUPABASE_ANON_KEY --env staging
   ```
   ```bash
   pnpm --dir workers/edge exec wrangler secret put FCM_SERVICE_ACCOUNT_JSON --env staging
   ```
4. Deploy:
   ```bash
   pnpm --dir workers/edge deploy:staging
   ```
5. Domain: buka komentar `routes` staging (`edge-staging.satupagar.web.id`, `custom_domain: true`), deploy ulang. Sebelum itu alamatnya `https://satupagar-edge-staging.<subdomain-akun>.workers.dev`.
6. Cek:
   ```bash
   curl -s https://edge-staging.satupagar.web.id/healthz
   ```

## 5. Deploy produksi

Sama dengan §4 tanpa `--env staging` (KV produksi → `kv_namespaces[0].id`, secret produksi, `pnpm --dir workers/edge deploy`). Hanya dari tag rilis dengan persetujuan manual (CI) atau oleh pengurus.

**Jangan pernah** menjalankan `wrangler secret put SUPABASE_SERVICE_ROLE_KEY` untuk Worker ini.

## 6. Mengubah versi minimum / mode pemeliharaan

Ubah `vars` di `wrangler.jsonc` (mis. `"MIN_ANDROID_VERSION_CODE": "12"` atau `"MAINTENANCE_MESSAGE": "Pemeliharaan sampai pukul 23.30"`), commit, deploy. Aplikasi melihat perubahan ≤ 5 menit (cache). Kosongkan `MAINTENANCE_MESSAGE` untuk mengakhiri.

## 7. Pages: App Links

1. 👤 Ambil sidik SHA-256 **kunci Play App Signing** (Play Console → Integritas aplikasi) dan kunci upload/debug untuk staging.
2. Tambahkan `public/.well-known/assetlinks.json` di web (disajikan untuk setiap host `*.satupagar.web.id` karena satu build Pages):
   ```json
   [{
     "relation": ["delegate_permission/common.handle_all_urls"],
     "target": {
       "namespace": "android_app",
       "package_name": "id.satupagar.app",
       "sha256_cert_fingerprints": ["<SHA-256 Play App Signing>"]
     }
   }]
   ```
3. Pastikan `public/_headers` menyajikannya dengan `Content-Type: application/json` dan tidak dialihkan ke `index.html`.
4. Intent filter di aplikasi: `android:autoVerify="true"`, `scheme=https`, `host=*.satupagar.web.id`, path `/atur-sandi`, `/undangan`, `/lupa-sandi`.

## 8. CI (GitHub Actions)

Tambahkan ke `deploy-staging.yml` setelah langkah Supabase:

```yaml
- name: Deploy edge worker (staging)
  working-directory: workers/edge
  run: |
    pnpm install --ignore-workspace --frozen-lockfile
    pnpm exec wrangler deploy --env staging
  env:
    CLOUDFLARE_API_TOKEN: ${{ secrets.CLOUDFLARE_API_TOKEN }}
    CLOUDFLARE_ACCOUNT_ID: ${{ secrets.CLOUDFLARE_ACCOUNT_ID }}
```

👤 Token API Cloudflare dibatasi izin "Workers Scripts: Edit" + "Workers KV Storage: Edit" untuk akun itu saja. Secret Worker tetap diisi lewat `wrangler secret put`, bukan dari CI. Jalankan `pnpm install --ignore-workspace` sekali secara lokal untuk membuat `workers/edge/pnpm-lock.yaml` sebelum memakai `--frozen-lockfile`.

## 9. Pemantauan & insiden

- `pnpm --dir workers/edge tail` (atau `--env staging`) untuk log langsung; Workers Observability aktif di `wrangler.jsonc`.
- Bila Worker mati, aplikasi tetap berjalan (config gagal-terbuka); push sungguhan tidak terpengaruh karena dikirim dari Supabase.
- Rotasi kunci FCM Worker: buat kunci baru di Google Cloud → `wrangler secret put FCM_SERVICE_ACCOUNT_JSON` → hapus kunci lama → token cache di KV kedaluwarsa sendiri ≤ 50 menit. Tambahkan bagian ini ke `docs/runbooks/rotasi-kunci.md`.
