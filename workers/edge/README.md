# satupagar-edge (Cloudflare Worker, TypeScript)

Lapisan tipis untuk aplikasi Android SatuPagar (Flutter). Backend utama tetap **Supabase** (Postgres + RLS + RPC + Edge Functions + pg_cron). Worker ini hanya menangani hal yang butuh server di luar database dan **tidak pernah** memegang kunci `service_role`.

| Rute | Auth | Fungsi |
|---|---|---|
| `GET /healthz` | publik | cek hidup |
| `GET /v1/app/config` | publik (cache 5 menit) | versi minimum APK, versi terbaru, mode pemeliharaan, versi kontrak kanal notifikasi |
| `POST /v1/push/test` | JWT Supabase pengguna | kirim push uji ke HP Android milik pemanggil di kanal tertentu, untuk mengecek bunyi dan getar |

Kontrak lengkap: [`docs-mobile/07-api-backend-mobile.md`](../../docs-mobile/07-api-backend-mobile.md). Langkah deploy: [`docs-mobile/10-deploy-cloudflare.md`](../../docs-mobile/10-deploy-cloudflare.md).

## Perintah

Folder ini bukan bagian workspace pnpm root, jadi pasang dependensinya dengan `--ignore-workspace`:

```bash
pnpm --dir workers/edge install --ignore-workspace
```

```bash
pnpm --dir workers/edge test
```

```bash
pnpm --dir workers/edge typecheck
```

```bash
pnpm --dir workers/edge dev
```

```bash
pnpm --dir workers/edge deploy:staging
```

Test worker juga ikut berjalan di `pnpm test` root (Vitest root mengambil `workers/edge/src/*.test.ts`).

## Struktur

```
src/
  index.ts       entry Worker (export default { fetch })
  handler.ts     routing + tiga rute di atas
  channels.ts    kontrak kanal notifikasi Android (ID, pola getar) — sama dengan Flutter
  fcm.ts         FCM HTTP v1: tanda tangan OAuth (Web Crypto), cache token di KV, payload per kanal
  supabase.ts    panggil Supabase Auth/PostgREST dengan JWT pengguna + anon key (RLS berlaku)
  rateLimit.ts   batas lunak berbasis KV
  kv.ts, env.ts  tipe binding + KV memori untuk test
```
