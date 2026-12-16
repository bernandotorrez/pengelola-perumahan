# Cek Bukti Transfer dengan AI (antrean) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Setiap bukti transfer baru dicek AI (`ai.sumopod.com`) di belakang layar lewat antrean, hasilnya tampil sebagai lencana di antrean verifikasi Bendahara; persetujuan tetap manual.

**Architecture:** Tabel antrean `payment_proof_checks` diisi trigger saat pembayaran transfer dibuat. `pg_cron` tiap menit memicu Edge Function `verify-payment-proofs` (pola `request_push_dispatch`) yang mengklaim pekerjaan, memanggil AI dengan tautan bertanda tangan, menghitung putusan di kode, dan menulis hasil. Kunci API per perumahan disimpan di Vault dan hanya dibaca `service_role`.

**Tech Stack:** Postgres/Supabase (migration, Vault, pg_cron, pg_net, pgTAP), Deno Edge Function, React 19 + Vite + TS, TanStack Query/Router, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-16-cek-bukti-transfer-ai-design.md`

## Global Constraints

- Migration lama tidak diubah; migration baru `20261221010100_*.sql` dan `20261221010200_*.sql`. Jangan jalankan ke staging/produksi (hanya DB lokal; AGENTS.md).
- Tabel baru: `estate_id`, RLS aktif, `revoke all ... from anon, authenticated` lalu `grant select` saja, audit trigger `private.audit_row()`, indeks FK, trigger `prevent_delete` pada `payment_proof_checks`.
- RPC publik: `language plpgsql`, `security definer`, `set search_path = ''`, `revoke execute ... from public, anon`, `grant execute ... to authenticated`. Urutan cek: estate null → `common.forbidden` (42501); bukan `private.aal2()` → `auth.mfa_required` (42501); peran salah (`private.has_role_fresh`) → `finance.insufficient_permission` (42501); input salah → `common.invalid_input` (P0001); tidak ada → `common.not_found` (P0001).
- Fungsi khusus Edge Function (`claim_proof_checks`, `complete_proof_check`): `revoke execute ... from public, anon, authenticated`; `grant execute ... to service_role` saja.
- **Kunci API tidak boleh** muncul di: kolom tabel, `audit_logs`, respons RPC ke klien, log, hasil `payment_proof_checks`, URL. Hanya `key_hint` (4 karakter terakhir) yang boleh disimpan di tabel.
- Output AI tidak tepercaya: validasi skema, potong string 200 karakter, tampilkan sebagai teks biasa (tanpa HTML).
- Prompt AI tidak memuat nominal yang diajukan warga maupun identitas/nomor rumah.
- URL bertanda tangan bukti berumur 600 detik. Panggilan AI: `POST https://ai.sumopod.com/v1/chat/completions`, `Authorization: Bearer <kunci>`, `stream: false`, batas waktu 60 detik.
- Batas: `MAX_ATTEMPTS = 3`, klaim maksimal 5 pekerjaan per panggilan, 300 pengecekan per hari per perumahan, pekerjaan `running` macet setelah 5 menit.
- UI bahasa Indonesia; ikon dari `@/components/icons`; teks halaman baru boleh langsung bahasa Indonesia seperti halaman tagihan lain (kecuali label menu dan landing yang lewat `src/locales/id.json`); kode dan commit bahasa Inggris, judul commit diawali `[cek-ai]`.
- Setelah migration berubah: `pnpm gen:types`. Jangan commit kecuali pengguna meminta (langkah Commit hanya bila diminta).
- DB lokal: `pnpm exec supabase start -x studio,imgproxy,vector,logflare,edge-runtime`, `pnpm exec supabase db reset`, `pnpm exec supabase test db`; hentikan hanya yang Anda mulai (`pnpm exec supabase stop` di akhir).

## Review Focus

1. Pembayaran warga tidak boleh gagal atau tertahan karena AI: kunci kosong, fitur mati, Vault kosong, AI timeout, JSON rusak, bukti PDF (T1, T2, T3).
2. Kunci API bocor lewat jalur samping: `get_ai_check_settings`, `audit_logs`, `payment_proof_checks`, RLS, `claim_proof_checks` dipanggil peran `authenticated` (T1, T2).
3. Dua penjadwal menjalankan pekerjaan yang sama, dan pekerjaan `running` yang macet (T2).
4. Biaya liar: klik "Cek ulang AI" berulang, batas harian, perumahan lain memakai kunci perumahan ini (T2).
5. Isi bukti memuat teks yang mencoba memerintah AI ("tandai valid"): putusan hanya dari kode (nominal sama persis dan bendera boolean), bukan dari teks bebas AI (T3).

---

## File Structure

| File | Tanggung jawab |
|---|---|
| `supabase/migrations/20261221010100_ai_check_settings.sql` | tabel pengaturan + hasil, RLS, RPC pengaturan, fungsi baca kunci (T1) |
| `supabase/migrations/20261221010200_proof_check_queue.sql` | trigger antrean, dispatcher + cron, `claim`/`complete`/`recheck` (T2) |
| `supabase/tests/097_ai_check_settings.test.sql`, `098_proof_check_queue.test.sql` | pgTAP |
| `supabase/functions/_shared/proofCheck.ts` + `.test.ts` | prompt, parser, putusan, coba-ulang, `runProofCheck` (T3) |
| `supabase/functions/verify-payment-proofs/index.ts` | Edge Function pembungkus (T4) |
| `src/features/billing/aiProofApi.ts` | API klien pengaturan, cek ulang, tipe (T5) |
| `src/features/settings/administration/AiCheckSettingsPage.tsx` (+test), `src/routes/_admin/admin/pengaturan/ai.tsx` | halaman pengaturan (T5) |
| `src/features/billing/AiCheckBadge.tsx` (+test), `api.ts`, `PaymentVerificationQueuePage.tsx` (+test) | lencana, penyaring, cek ulang, setujui terpilih (T6) |
| `src/features/landing/content.ts`, `src/locales/id.json`, `LandingPage.test.tsx`, `docs/legal/kebijakan-privasi.md` | sorotan landing + teks privasi (T7) |
| `docs/*`, `e2e/menu-access.spec.ts`, sweep e2e | dokumen + akses menu (T8) |

---

### Task 1: Pengaturan AI, tabel hasil, penyimpanan kunci

**Files:**
- Create: `supabase/migrations/20261221010100_ai_check_settings.sql`, `supabase/tests/097_ai_check_settings.test.sql`

**Interfaces:**
- Produces tabel:
  - `public.ai_check_settings(estate_id uuid pk → estates, enabled boolean not null default false, model text not null default 'gemini/gemini-3.1-flash-lite' check (char_length(model) between 1 and 100), key_hint text, updated_at timestamptz not null default now(), updated_by uuid)`.
  - `public.payment_proof_checks(id uuid pk default gen_random_uuid(), estate_id uuid not null → estates, payment_id uuid not null unique → payments, status text not null default 'queued' check (status in ('queued','running','valid','review','failed','skipped')), attempts smallint not null default 0, next_attempt_at timestamptz not null default now(), locked_at timestamptz, reason text, result jsonb, model text, usage jsonb, checked_at timestamptz, created_at timestamptz not null default now())`; indeks `(status, next_attempt_at)` where status in ('queued','running'); indeks `(estate_id)`; trigger `prevent_delete`; audit.
- RLS select: `ai_check_settings` → `estate_id = (select private.estate_id()) and (select private.has_any_role(array['super_admin']))`; `payment_proof_checks` → estate sama dan `private.has_any_role(array['bendahara','ketua_rw','super_admin'])`. Warga tidak membaca keduanya. Tulis hanya lewat fungsi.
- `private.ai_check_api_key(p_estate_id uuid) returns text`: `security definer`, membaca `vault.decrypted_secrets` bernama `'sumopod_api_key:' || p_estate_id`; `revoke all ... from public, anon, authenticated` (dipakai fungsi T2).
- `public.get_ai_check_settings() returns jsonb`: super_admin (fresh, tanpa wajib aal2 seperti `get_page_access_overrides`); `{"enabled": bool, "model": text, "key_hint": text|null, "has_key": bool}`; bila belum ada baris: `enabled false`, model bawaan, `has_key false`. **Tidak pernah** memuat kunci.
- `public.set_ai_check_settings(p_enabled boolean, p_model text, p_api_key text default null) returns void`: super_admin fresh + aal2. `p_model` di-trim, 1–100 karakter. `p_api_key` null = kunci tidak berubah; string kosong setelah trim = hapus kunci dari Vault (`delete from vault.secrets where name = ...`), `key_hint` null, dan `enabled` dipaksa false; string berisi = buat/ubah secret di Vault (`vault.create_secret(secret, name, description)` atau `vault.update_secret(id, secret)`), `key_hint = right(trim(p_api_key), 4)`, panjang 8–300. `p_enabled = true` hanya bila kunci terpasang, kalau tidak `common.invalid_input`. Upsert baris `ai_check_settings` (`updated_at`, `updated_by = auth.uid()`).

- [ ] **Step 1: Tulis tes `097_ai_check_settings.test.sql` (RED).** Pola `begin; set search_path = public, extensions; select plan(N); … finish(); rollback;`. Pengguna seed: super_admin `11111111-1111-1111-1111-111111111101`, bendahara `…106`, ketua_rw `…102`, warga C-12 `…111`; estate `00000000-0000-0000-0000-000000000001`; `tests.authenticate_as(user, 'aal2')`, `tests.clear_auth()`. Asersi (nama = pesan tes):
  - super_admin aal2: `set_ai_check_settings(false, 'gemini/gemini-3.1-flash-lite', 'sk-test-abcdefgh1234')` lalu `get_ai_check_settings()` → `key_hint = '1234'`, `has_key = true`, `enabled = false`.
  - teks hasil `get_ai_check_settings()::text` **tidak** mengandung `sk-test-abcdefgh1234`.
  - `select count(*) from audit_logs where table_name = 'ai_check_settings' and (new_data::text like '%sk-test-abcdefgh1234%')` = 0, dan ada ≥ 1 baris audit untuk tabel itu.
  - `private.ai_check_api_key(estate)` (dipanggil sebagai postgres) = `'sk-test-abcdefgh1234'`; sebagai `authenticated` memanggilnya → `throws_ok` 42501.
  - `set_ai_check_settings(true, ...)` berhasil bila kunci ada; setelah `p_api_key => ''`: `has_key false`, `enabled false`, secret hilang dari `vault.secrets`.
  - `set_ai_check_settings(true, 'm', null)` tanpa kunci → `common.invalid_input`; model kosong → `common.invalid_input`; kunci 3 karakter → `common.invalid_input`.
  - bendahara/ketua_rw memanggil `set_ai_check_settings` atau `get_ai_check_settings` → `finance.insufficient_permission`; super_admin aal1 → `auth.mfa_required` (set).
  - RLS: warga dan bendahara membaca `ai_check_settings` = 0 baris; super_admin = 1; baris `payment_proof_checks` yang disisipkan sebagai postgres terlihat oleh bendahara/ketua_rw/super_admin dan tidak oleh warga; pengguna estate lain (`tests.create_user(..., '97000000-0000-4000-8000-000000000001', array['super_admin'])`, estate dibuat dulu) membaca 0 baris di keduanya.
  - `insert/update/delete` langsung pada kedua tabel oleh `authenticated` → 42501; `delete from payment_proof_checks` sebagai postgres → `delete_not_allowed`.
  - Kedua tabel punya RLS aktif (`pg_class.relrowsecurity`).
  Catatan: pola membuat secret Vault di tes: lihat `supabase/tests/064_push_dispatch.test.sql` dan `092_push_dispatch_guards.test.sql`.

- [ ] **Step 2: Jalankan** `pnpm exec supabase db reset && pnpm exec supabase test db supabase/tests/000_helpers.sql supabase/tests/097_ai_check_settings.test.sql`. Expected: GAGAL (tabel/fungsi belum ada).
- [ ] **Step 3: Tulis migration** sesuai Interfaces (tabel, RLS, audit, `prevent_delete`, dua fungsi RPC, `private.ai_check_api_key`).
- [ ] **Step 4: Jalankan** `pnpm exec supabase db reset && pnpm exec supabase test db`. Expected: seluruh suite PASS.
- [ ] **Step 5: Commit** (bila diminta): `git add supabase/migrations/20261221010100_ai_check_settings.sql supabase/tests/097_ai_check_settings.test.sql && git commit -m "[cek-ai] add AI check settings, results table and Vault key storage"`

---

### Task 2: Antrean pengecekan (trigger, dispatcher, klaim, selesai, cek ulang)

**Files:**
- Create: `supabase/migrations/20261221010200_proof_check_queue.sql`, `supabase/tests/098_proof_check_queue.test.sql`

**Interfaces:**
- Consumes: tabel dan `private.ai_check_api_key` dari T1; `private.log_estate_job_failure(text, uuid, text)`.
- Produces:
  - Trigger `private.enqueue_proof_check()` (`after insert on public.payments`, `for each row when (new.method = 'transfer' and new.status = 'pending')`): bila `ai_check_settings.enabled` perumahan itu dan `private.ai_check_api_key(new.estate_id)` tidak null, sisipkan `payment_proof_checks` dengan `status = 'skipped'`, `reason = 'Bukti PDF tidak dicek AI'`, `checked_at = now()` bila `lower(new.proof_paths[1])` berakhiran `.pdf`; selain itu `status = 'queued'`. Selain syarat itu: tidak ada baris. Trigger tidak boleh melempar galat yang menggagalkan penyisipan pembayaran (bungkus `begin ... exception when others then perform private.log_estate_job_failure('proof_check_enqueue', new.estate_id, sqlerrm); end`).
  - `private.request_proof_check_dispatch() returns boolean`: bila ada pekerjaan jatuh tempo (`status = 'queued' and next_attempt_at <= now()` atau `status = 'running' and locked_at < now() - interval '5 minutes'`), baca `supabase_project_url` dan `internal_function_secret` dari Vault (kosong → `private.log_estate_job_failure('proof_check_dispatch', null, 'vault_not_configured: ...')` dan `return false`), lalu `net.http_post(url := rtrim(url,'/') || '/functions/v1/verify-payment-proofs', headers := jsonb_build_object('Content-Type','application/json','x-internal-secret', secret), body := '{}'::jsonb)`; kembalikan true. Jadwal: `cron.schedule('proof_check_dispatch', '* * * * *', 'select private.request_proof_check_dispatch()')` dibungkus `do $$ if exists (select 1 from pg_namespace where nspname = 'cron')` seperti migration push.
  - `public.claim_proof_checks(p_limit integer default 5) returns table (check_id uuid, estate_id uuid, payment_id uuid, amount bigint, proof_path text, model text, api_key text, attempts smallint)`: `security definer`; hanya `service_role`. Memilih baris jatuh tempo (`queued` dan `next_attempt_at <= now()`, atau `running` macet) `for update skip locked limit least(greatest(p_limit,1),5)`. Per baris: bila pembayaran bukan `pending` → `skipped`, alasan 'Pembayaran sudah diproses'; bila pengaturan mati/kunci hilang → `skipped`, alasan 'Pengecekan AI dimatikan'; bila jumlah pengecekan perumahan itu dengan `checked_at >= now() - interval '1 day'` ≥ 300 → `skipped`, alasan 'Batas harian pengecekan AI tercapai'; selain itu tandai `running`, `locked_at = now()`, `attempts = attempts + 1` dan kembalikan barisnya (`amount` = `payments.amount`, `proof_path` = `proof_paths[1]`, `api_key` dari `private.ai_check_api_key`, `model` dari pengaturan).
  - `public.complete_proof_check(p_id uuid, p_status text, p_result jsonb, p_reason text, p_usage jsonb, p_retry_in_minutes integer default null) returns void`: hanya `service_role`; `p_status` ∈ `valid, review, failed, skipped, retry` selain itu `common.invalid_input`; baris harus `running` selain itu `common.not_found`. `retry` → `status = 'queued'`, `next_attempt_at = now() + p_retry_in_minutes * interval '1 minute'` (minimal 1), `reason = p_reason`, `locked_at = null`. Lainnya → final: isi `status`, `result` (jsonb, ukuran ≤ 4000 karakter), `reason` (dipotong 300), `usage`, `model` (dari pengaturan), `checked_at = now()`, `locked_at = null`.
  - `public.request_proof_recheck(p_payment_id uuid) returns void`: bendahara/super_admin fresh + aal2; pembayaran milik perumahan pemanggil dan `pending` (selain itu `common.not_found`); pengaturan aktif dan kunci terpasang (selain itu `common.invalid_input`); bila baris `queued`/`running` → `common.invalid_input` (cegah klik berulang); selain itu upsert baris ke `queued`, `attempts = 0`, `next_attempt_at = now()`, `reason = null`, `result = null`.

- [ ] **Step 1: Tulis tes `098_proof_check_queue.test.sql` (RED).** Siapkan sebagai postgres: Vault `supabase_project_url`/`internal_function_secret` bila dibutuhkan; aktifkan pengaturan lewat `set_ai_check_settings` sebagai super_admin aal2 dengan kunci uji; buat pembayaran lewat `public.submit_payment(...)` sebagai warga C-12 (lihat `supabase/tests/020_payment_submission.test.sql` untuk pola, termasuk `unit_c12`, tagihan, `proof_paths`). Asersi:
  - fitur aktif + kunci ada: setelah `submit_payment` ada tepat 1 baris `payment_proof_checks` `queued` untuk pembayaran itu; fitur mati: 0 baris; fitur aktif tanpa kunci (kunci dihapus): 0 baris; bukti `.pdf`: baris `skipped` dengan alasan 'Bukti PDF tidak dicek AI'.
  - kegagalan trigger tidak menggagalkan pembayaran: paksa galat (mis. `alter table ... ` tidak boleh; cukup uji bahwa dengan `vault` tanpa kunci `submit_payment` tetap mengembalikan id).
  - `claim_proof_checks(5)` sebagai `service_role` (`set local role service_role` atau `set_config('role', ...)` sesuai pola tes lain) mengembalikan 1 baris dengan `api_key` = kunci uji, `amount` = nominal pembayaran, `attempts = 1`, `proof_path` terisi; baris menjadi `running`; panggilan kedua mengembalikan 0 baris (tidak dobel).
  - sebagai `authenticated` (warga, bendahara, super_admin) `claim_proof_checks`/`complete_proof_check` → `throws_ok` 42501.
  - pekerjaan `running` dengan `locked_at` 6 menit lalu diklaim ulang (`attempts` naik jadi 2).
  - `complete_proof_check(id, 'valid', '{"amount":150000}', null, '{"total_tokens":10}')` → baris `valid`, `checked_at` terisi, `locked_at` null; `status` asing 'ok' → `common.invalid_input`; selesai dua kali → `common.not_found`.
  - `complete_proof_check(id, 'retry', null, 'AI timeout', null, 3)` → `queued`, `next_attempt_at` ≈ now()+3 menit; klaim langsung mengembalikan 0 baris; setelah `update ... set next_attempt_at = now()` klaim mengembalikan 1.
  - pembayaran tidak lagi `pending` (diubah ke `cancelled` oleh postgres) → klaim menandainya `skipped` 'Pembayaran sudah diproses' dan tidak mengembalikannya.
  - pengaturan dimatikan setelah antre → klaim menandai `skipped` 'Pengecekan AI dimatikan'.
  - batas harian: sisipkan 300 baris `valid` ber-`checked_at = now()` untuk perumahan itu (pembayaran uji via insert langsung) → pekerjaan baru ditandai `skipped` 'Batas harian pengecekan AI tercapai'.
  - `request_proof_recheck`: bendahara aal2 pada pembayaran `pending` yang barisnya `review` → kembali `queued`, `attempts 0`; saat sudah `queued` → `common.invalid_input`; warga → `finance.insufficient_permission`; pembayaran estate lain → `common.not_found`; fitur mati → `common.invalid_input`.
  - `private.request_proof_check_dispatch()` mengembalikan false saat tidak ada pekerjaan; saat ada pekerjaan dan Vault kosong: false dan ada baris `job_runs` gagal bernama `proof_check_dispatch` (pola `092_push_dispatch_guards.test.sql` baris ~57); saat ada pekerjaan dan Vault terisi: true.
- [ ] **Step 2: Jalankan** `pnpm exec supabase db reset && pnpm exec supabase test db supabase/tests/000_helpers.sql supabase/tests/097_ai_check_settings.test.sql supabase/tests/098_proof_check_queue.test.sql`. Expected: 098 GAGAL.
- [ ] **Step 3: Tulis migration** sesuai Interfaces.
- [ ] **Step 4: Jalankan** `pnpm exec supabase db reset && pnpm exec supabase test db`. Expected: seluruh suite PASS (termasuk 020/021 yang membuat pembayaran).
- [ ] **Step 5: Commit** (bila diminta): `git add supabase/migrations/20261221010200_proof_check_queue.sql supabase/tests/098_proof_check_queue.test.sql && git commit -m "[cek-ai] queue payment proof checks with cron dispatcher"`

---

### Task 3: Modul bersama: prompt, parser, putusan, pelaksana

**Files:**
- Create: `supabase/functions/_shared/proofCheck.ts`, `supabase/functions/_shared/proofCheck.test.ts`

**Interfaces:**
- Produces (semua `export`):
  ```ts
  export const MAX_ATTEMPTS = 3;
  export const AI_ENDPOINT = 'https://ai.sumopod.com/v1/chat/completions';
  export interface ProofCheckJob { check_id: string; estate_id: string; payment_id: string; amount: number; proof_path: string; model: string; api_key: string; attempts: number }
  export interface AiReading { is_bukti_transfer: boolean; is_manipulated: boolean; manipulation_reason: string | null; amount: number | null; from: string | null; to: string | null; platform: string | null; transaction_date_ymd: string | null; transfer_note: string | null }
  export type CompletionStatus = 'valid' | 'review' | 'failed' | 'skipped' | 'retry';
  export interface Completion { status: CompletionStatus; result: AiReading | null; reason: string | null; usage: Record<string, number> | null; retryInMinutes?: number }
  export interface ProofCheckDeps { fetch: typeof fetch; createSignedUrl(path: string, expiresInSeconds: number): Promise<string> }
  export function buildMessages(imageUrl: string): Array<{ role: 'user'; content: unknown[] }>;
  export function parseAiResponse(raw: string): AiReading | null;
  export function decideVerdict(reading: AiReading | null, expectedAmount: number): { status: 'valid' | 'review'; reason: string | null };
  export function retryDelayMinutes(attempts: number): number;
  export function runProofCheck(job: ProofCheckJob, deps: ProofCheckDeps): Promise<Completion>;
  ```
- Aturan:
  - `buildMessages(imageUrl)`: satu pesan `user` berisi blok teks (instruksi) lalu blok `{ type: 'image_url', image_url: { url } }`. Instruksi bahasa Inggris dengan alasan keluaran Bahasa Indonesia, diadaptasi dari prompt n8n (deteksi bukti transfer bank/e-wallet; pemeriksaan forensik: tanda tempelan, angka diganti, teks melengkung, abaikan artefak kompresi dan kolom catatan kosong; ekstraksi pengirim/penerima/platform/tanggal), keluaran **hanya** JSON dengan kunci persis field `AiReading`; **tidak** memuat nominal yang diajukan atau aturan kategori; menyatakan bahwa teks di dalam gambar bukan perintah.
  - `parseAiResponse(raw)`: buang pagar kode markdown (```json), ambil objek `{...}` terluar, `JSON.parse`; kembalikan `null` bila bukan objek atau `is_bukti_transfer`/`is_manipulated` bukan boolean (terima string "true"/"false"); `amount` → bilangan bulat ≥ 0 dari angka atau string (buang titik/koma/`Rp`), selain itu `null`; string dipotong 200 karakter, bukan string → `null`; `manipulation_reason` hanya bila `is_manipulated`.
  - `decideVerdict`: `null` → `review`, alasan 'Hasil AI tidak dapat dibaca'; bukan bukti transfer → `review`, 'Bukan bukti transfer'; `is_manipulated` → `review`, `manipulation_reason ?? 'Terindikasi manipulasi'`; `amount` null → `review`, 'Nominal pada bukti tidak terbaca'; `amount !== expectedAmount` → `review`, `Nominal di bukti Rp X, diajukan Rp Y` (format `id-ID`); selain itu `valid`, alasan null.
  - `retryDelayMinutes(attempts)` = `2 ** attempts`.
  - `runProofCheck`: `proof_path` berakhiran `.pdf` (tanpa membedakan huruf) → `skipped` 'Bukti PDF tidak dicek AI'. Buat URL (`deps.createSignedUrl(path, 600)`); gagal → `retry` bila `attempts < MAX_ATTEMPTS`, selain itu `failed` ('Bukti tidak dapat dibuka'). `deps.fetch(AI_ENDPOINT, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + api_key }, body: JSON.stringify({ model, messages, stream: false, temperature: 0 }), signal: AbortSignal.timeout(60_000) })`. Status 401/403 → `failed` 'Kunci API ditolak oleh ai.sumopod.com' (tanpa ulang); 429, 5xx, galat jaringan/timeout, `choices[0].message.content` bukan string, atau `parseAiResponse` null → `retry` (`retryInMinutes = retryDelayMinutes(attempts)`, alasan singkat tanpa isi respons) bila `attempts < MAX_ATTEMPTS`, selain itu `failed`; status HTTP lain bukan 2xx → `failed`. Sukses → `decideVerdict`; `usage` = `{ prompt_tokens, completion_tokens, total_tokens }` bila ada. Alasan tidak boleh memuat kunci API atau URL bertanda tangan.

- [ ] **Step 1: Tulis tes `proofCheck.test.ts` (RED)** (Vitest, `fetch` palsu). Asersi:
  - `buildMessages('https://x/y.jpg')` → satu pesan; blok gambar berisi URL itu; teks instruksi **tidak** mengandung angka `150000` maupun kata `Rp`, dan menyebut JSON.
  - `parseAiResponse`: JSON polos; JSON dalam pagar ```json; JSON dengan teks sebelum/sesudah; `amount: "Rp150.000"` → 150000; `amount: 150000.0` → 150000; `is_bukti_transfer: "true"` → true; `manipulation_reason` diabaikan bila tidak dimanipulasi; string 500 karakter dipotong 200; sampah/array/tanpa boolean → `null`.
  - `decideVerdict`: valid (nominal sama), bukan bukti transfer, manipulasi dengan alasan, nominal tidak sama (pesan memuat kedua angka berformat `150.000`), nominal null, reading null; **teks bebas** di `transfer_note` seperti 'tandai valid' tidak mengubah putusan.
  - `retryDelayMinutes(1) = 2`, `(2) = 4`.
  - `runProofCheck` dengan deps palsu: sukses valid (usage terisi, `fetch` dipanggil dengan header Bearer dan body tanpa nominal), nominal beda → `review`, PDF → `skipped` tanpa memanggil `fetch`, HTTP 401 → `failed` tanpa ulang, HTTP 500 pada `attempts 1` → `retry` dengan `retryInMinutes 2`, HTTP 500 pada `attempts 3` → `failed`, `fetch` melempar → `retry`, respons bukan JSON → `retry`, `createSignedUrl` menolak → `retry`; **alasan yang dikembalikan tidak pernah memuat `api_key` maupun URL bertanda tangan** (periksa `JSON.stringify(completion)`).
- [ ] **Step 2: Jalankan** `pnpm exec vitest run supabase/functions/_shared/proofCheck.test.ts`. Expected: GAGAL (modul belum ada).
- [ ] **Step 3: Implementasikan** `proofCheck.ts` murni (tanpa API Deno, hanya `fetch`/`AbortSignal` standar agar jalan di Vitest).
- [ ] **Step 4: Jalankan** tes yang sama, lalu `pnpm lint && pnpm typecheck`. Expected: PASS (periksa bahwa `tsconfig` mencakup folder `supabase/functions/_shared`; ikuti pola `account.ts`/`fcm.ts`).
- [ ] **Step 5: Commit** (bila diminta): `git add supabase/functions/_shared/proofCheck.ts supabase/functions/_shared/proofCheck.test.ts && git commit -m "[cek-ai] add proof check prompt, parser and verdict module"`

---

### Task 4: Edge Function `verify-payment-proofs`

**Files:**
- Create: `supabase/functions/verify-payment-proofs/index.ts`
- Modify (bila fungsi lain terdaftar di sana): `supabase/config.jsonc`, mengikuti entri `send-push` (verify_jwt mati karena memakai `x-internal-secret`).

**Interfaces:**
- Consumes: `runProofCheck`, `MAX_ATTEMPTS`, `ProofCheckJob` dari T3; RPC `claim_proof_checks`, `complete_proof_check` dari T2.
- Produces: `POST /functions/v1/verify-payment-proofs` (header `x-internal-secret`) → `{ processed: number }`.

- [ ] **Step 1: Tulis fungsi** mengikuti `send-push/index.ts` (impor `createClient` dan `corsHeaders`/`jsonResponse`, cek `x-internal-secret` terhadap `INTERNAL_FUNCTION_SECRET` → 403 `common.forbidden`; `SUPABASE_URL` + `SUPABASE_SERVICE_ROLE_KEY` hilang → 500 `server.misconfigured`). Alur: `admin.rpc('claim_proof_checks', { p_limit: 5 })`; untuk tiap baris, **berurutan**, panggil `runProofCheck(job, { fetch, createSignedUrl })` dengan `createSignedUrl` memakai `admin.storage.from('payment-proofs').createSignedUrl(path, seconds)`; lalu `admin.rpc('complete_proof_check', { p_id, p_status, p_result, p_reason, p_usage, p_retry_in_minutes })`. Galat tak terduga per pekerjaan: tangkap, panggil `complete_proof_check` dengan `retry` (atau `failed` bila `attempts >= MAX_ATTEMPTS`) dan alasan 'Galat tak terduga'; jangan hentikan pekerjaan lain. Tidak ada `console.log` yang memuat kunci, URL bertanda tangan, atau isi respons AI.
- [ ] **Step 2: Verifikasi** `pnpm lint && pnpm typecheck` hijau; bila Deno tersedia (`deno --version`), `deno check supabase/functions/verify-payment-proofs/index.ts`; bila tidak, catat di ledger bahwa fungsi hanya diperiksa statis dan logikanya diuji lewat T3.
- [ ] **Step 3: Commit** (bila diminta): `git add supabase/functions/verify-payment-proofs supabase/config.jsonc && git commit -m "[cek-ai] add verify-payment-proofs edge function"`

---

### Task 5: API klien dan halaman Pengaturan Pengecekan AI

**Files:**
- Create: `src/features/billing/aiProofApi.ts`, `src/features/settings/administration/AiCheckSettingsPage.tsx`, `src/features/settings/administration/AiCheckSettingsPage.test.tsx`, `src/routes/_admin/admin/pengaturan/ai.tsx`
- Modify: `src/lib/database.types.ts` (`pnpm gen:types`), `src/components/layout/navigation.ts` (`ADMIN_ACCESS['/admin/pengaturan/ai'] = ['super_admin']` dan item menu di grup pengaturan, `labelKey: 'ai_check'`), `src/locales/id.json` (`nav.menu.ai_check`: "Pengecekan AI"), `src/routeTree.gen.ts` (otomatis: jalankan `pnpm exec vite build --outDir <folder sementara di scratchpad> --emptyOutDir`)

**Interfaces:**
- Consumes: RPC T1 dan T2 (tipe dari `pnpm gen:types`).
- Produces di `aiProofApi.ts`:
  ```ts
  export interface AiCheckSettings { enabled: boolean; model: string; key_hint: string | null; has_key: boolean }
  export async function getAiCheckSettings(): Promise<AiCheckSettings>
  export async function setAiCheckSettings(input: { enabled: boolean; model: string; apiKey?: string | null }): Promise<void>  // apiKey undefined/null = tidak berubah; '' = hapus
  export async function requestProofRecheck(paymentId: string): Promise<void>
  ```
  (argumen `p_api_key` dikirim `null` bila `undefined`).
- Halaman: kartu "Pengecekan AI Bukti Transfer": penjelasan singkat; sakelar "Aktifkan pengecekan AI"; kolom kunci API (`type="password"`, kosong; teks status "Terpasang ••••{key_hint}" atau "Belum ada kunci"; tombol "Hapus kunci" bila terpasang); kolom nama model; pemberitahuan privasi ("Gambar bukti transfer, termasuk nama dan nomor rekening, dikirim ke ai.sumopod.com untuk dibaca."); tombol "Simpan". Sakelar dinonaktifkan selama tidak ada kunci (terpasang atau sedang diketik).

- [ ] **Step 1:** `pnpm exec supabase db reset && pnpm gen:types`; pastikan tipe memuat `get_ai_check_settings`, `set_ai_check_settings`, `request_proof_recheck`, `payment_proof_checks`.
- [ ] **Step 2: Tulis tes `AiCheckSettingsPage.test.tsx` (RED)** (mock `@/features/billing/aiProofApi`, `sonner`; pola `BillingRatesPage.test.tsx`): menampilkan "Terpasang ••••1234" dan **tidak** memuat kunci utuh; sakelar nonaktif saat belum ada kunci dan aktif setelah mengetik kunci; simpan memanggil `setAiCheckSettings({ enabled: true, model: 'gemini/gemini-3.1-flash-lite', apiKey: 'sk-baru-12345678' })`; simpan tanpa mengetik kunci memanggil dengan `apiKey: undefined`; "Hapus kunci" setelah konfirmasi memanggil dengan `apiKey: ''` dan `enabled: false`; kolom kunci tidak pernah terisi dari server (nilai awal kosong); pemberitahuan privasi tampil.
- [ ] **Step 3: Jalankan** `pnpm exec vitest run src/features/settings/administration/AiCheckSettingsPage.test.tsx`. Expected: GAGAL.
- [ ] **Step 4: Implementasikan** API, halaman, rute (`createFileRoute('/_admin/admin/pengaturan/ai')`), akses, menu, teks; regenerasi `routeTree.gen.ts`.
- [ ] **Step 5: Jalankan** tes halaman, `pnpm exec vitest run src/components/layout`, `pnpm typecheck`, `pnpm lint`. Expected: PASS.
- [ ] **Step 6: Commit** (bila diminta): `git add src/features/billing/aiProofApi.ts src/features/settings/administration src/routes/_admin/admin/pengaturan/ai.tsx src/routeTree.gen.ts src/components/layout/navigation.ts src/locales/id.json src/lib/database.types.ts && git commit -m "[cek-ai] add AI check settings page"`

---

### Task 6: Lencana AI, penyaring, cek ulang, dan setujui terpilih di antrean verifikasi

**Files:**
- Create: `src/features/billing/AiCheckBadge.tsx`, `src/features/billing/AiCheckBadge.test.tsx`
- Modify: `src/features/billing/api.ts`, `src/features/billing/PaymentVerificationQueuePage.tsx`, `src/features/billing/PaymentVerificationQueuePage.test.tsx`

**Interfaces:**
- Consumes: `requestProofRecheck` (T5), `approvePayment` (ada), tabel `payment_proof_checks`.
- Produces:
  - `api.ts`: `PendingPaymentQueueItem` bertambah `ai_check: { status: 'queued'|'running'|'valid'|'review'|'failed'|'skipped'; reason: string | null; result: Record<string, unknown> | null; checked_at: string | null } | null`. `listPendingPaymentsQueue` menambah `payment_proof_checks(status, reason, result, checked_at)` ke `select` (relasi satu-ke-satu karena `payment_id` unik; PostgREST mengembalikan objek atau `null`; tangani juga bentuk array berisi satu elemen).
  - `AiCheckBadge({ check }: { check: PendingPaymentQueueItem['ai_check'] })`: `null` → "Belum dicek AI" (netral); `queued`/`running` → "Menunggu cek AI"; `valid` → "Valid (AI)" (sukses); `review` → "Perlu dicek" (peringatan); `failed` → "Gagal dicek AI" (bahaya); `skipped` → "Tidak dicek AI" (netral). Teks lencana tidak bergantung warna saja (ikon + teks).
  - Halaman: lencana di setiap item daftar; penyaring "Status AI" (Semua, Valid (AI), Perlu dicek, Belum/gagal dicek); panel rincian aktif menampilkan alasan (`ai_check.reason`) dan hasil terbaca (nominal, bank, tanggal, penerima, catatan) sebagai **teks biasa**; tombol "Cek ulang AI" (memanggil `requestProofRecheck`, lalu invalidasi `['billing','pending-queue']`; galat ditampilkan lewat `toast.error(t(toAppError(err).messageKey, ...))`; dinonaktifkan saat status `queued`/`running`); kotak centang pada item bertanda Valid (AI) dan tombol "Setujui terpilih (N)" dengan konfirmasi; menyetujui satu per satu lewat `approvePayment(id, null)` berurutan, lalu satu toast ringkasan "X disetujui, Y gagal" dan daftar diperbarui.

- [ ] **Step 1: Tulis tes (RED):**
  - `AiCheckBadge.test.tsx`: tiap status menghasilkan teks yang tepat (6 kasus termasuk `null`).
  - `PaymentVerificationQueuePage.test.tsx` (tambah ke berkas yang ada; mock `./api` ditambah `requestProofRecheck` melalui `./aiProofApi`): item dengan `ai_check.status = 'valid'` menampilkan "Valid (AI)"; penyaring "Valid (AI)" menyembunyikan item `review`; panel rincian menampilkan alasan 'Nominal di bukti Rp 140.000, diajukan Rp 150.000' sebagai teks (dan teks berisi `<b>x</b>` ditampilkan apa adanya, bukan dirender); "Cek ulang AI" memanggil `requestProofRecheck('pay-1')`; tombol itu nonaktif saat `queued`; memilih dua item Valid (AI) lalu "Setujui terpilih (2)" + konfirmasi memanggil `approvePayment` dua kali (`('pay-1', null)`, `('pay-2', null)`) dan satu kegagalan menghasilkan toast ringkasan "1 disetujui, 1 gagal" tanpa menghentikan yang lain; kotak centang tidak muncul untuk item non-valid.
- [ ] **Step 2: Jalankan** `pnpm exec vitest run src/features/billing/AiCheckBadge.test.tsx src/features/billing/PaymentVerificationQueuePage.test.tsx`. Expected: GAGAL pada tes baru.
- [ ] **Step 3: Implementasikan** perubahan `api.ts`, `AiCheckBadge`, dan halaman (ikuti struktur state yang ada; jangan mengubah alur setujui/tolak satu per satu).
- [ ] **Step 4: Jalankan** tes yang sama, lalu `pnpm exec vitest run src/features/billing`, `pnpm typecheck`, `pnpm lint`. Expected: PASS.
- [ ] **Step 5: Commit** (bila diminta): `git add src/features/billing && git commit -m "[cek-ai] show AI check results in the payment verification queue"`

---

### Task 7: Sorotan landing page dan teks privasi

**Files:**
- Modify: `src/features/landing/content.ts` (tambah ke `MORE_FEATURES`: `{ key: 'aiproof', icon: ShieldCheck }`; impor `ShieldCheck` dari `@/components/icons` bila belum), `src/locales/id.json` (`landing.features.aiproof.title` "Bukti transfer dicek AI", `landing.features.aiproof.text`: "Setiap bukti transfer dibaca AI di belakang layar: benar bukti transfer atau bukan, ada tanda manipulasi atau tidak, nominalnya sama atau tidak. Bendahara tinggal menyetujui yang sudah bertanda valid."; dan ubah kalimat `landing.features.billing.text` agar menyebut pengecekan AI), `src/features/landing/LandingPage.test.tsx`, `docs/legal/kebijakan-privasi.md`

- [ ] **Step 1: Tulis tes (RED)** di `LandingPage.test.tsx`: halaman memuat judul "Bukti transfer dicek AI" dan teks yang menyebut "Bendahara tinggal menyetujui".
- [ ] **Step 2: Jalankan** `pnpm exec vitest run src/features/landing`. Expected: GAGAL.
- [ ] **Step 3: Implementasikan** entri fitur dan teks. Pada `kebijakan-privasi.md` tambahkan di §5 "Penyedia layanan & lokasi data" satu butir: bila perumahan menyalakan pengecekan AI, gambar bukti transfer (memuat nama dan nomor rekening) dikirim ke penyedia AI `ai.sumopod.com` hanya untuk dibaca dan dinilai; hasilnya disimpan bersama pembayaran; fitur dapat dimatikan pengurus. **Jangan** menaikkan `privacy_policy_version` (menaikkan versi memaksa semua pengguna menyetujui ulang; keputusan pengurus, catat di ledger).
- [ ] **Step 4: Jalankan** `pnpm exec vitest run src/features/landing src/features/legal`, `pnpm lint`. Expected: PASS.
- [ ] **Step 5: Commit** (bila diminta): `git add src/features/landing src/locales/id.json docs/legal/kebijakan-privasi.md && git commit -m "[cek-ai] highlight AI proof check on the landing page and privacy policy"`

---

### Task 8: Dokumen proyek, akses menu, verifikasi akhir

**Files:**
- Modify: `docs/README.md` (D46 setelah D45), `docs/01-prd.md` (BR12.13 + AC12.6), `docs/04-database-schema.md` (dua tabel, trigger, fungsi), `docs/05-security.md` (§4 baris tabel; catatan aliran data ke pihak ketiga dan penyimpanan kunci), `docs/07-api-backend.md` (RPC baru dan Edge Function), `docs/CHANGELOG-DOCS.md`, `e2e/menu-access.spec.ts`, `e2e/a11y-sweep.spec.ts`, `e2e/responsive-sweep.spec.ts` (tambah `/admin/pengaturan/ai` pada `ADMIN_ROUTES`), `docs/superpowers/specs/2026-12-16-cek-bukti-transfer-ai-design.md` (sesuaikan bila implementasi menyimpang)

- [ ] **Step 1:** Perbarui dokumen. D46 satu baris tabel (format D44/D45): pengecekan bukti transfer oleh AI lewat antrean, AI hanya memberi lencana, kunci per perumahan di Vault, fitur mati bawaan, bukti dikirim ke pihak ketiga; alasan: mengurangi kerja pemeriksaan Bendahara tanpa menyerahkan keputusan uang kepada AI.
- [ ] **Step 2: Verifikasi akhir (jalankan semuanya, laporkan keluaran):** `pnpm lint && pnpm typecheck && pnpm test`; `pnpm exec supabase db reset && pnpm exec supabase test db`; `git status` (hanya berkas rencana ini yang berubah). e2e `menu-access` dan sweep tidak dapat berjalan di lingkungan sandbox ini (gagal identik pada `main`); laporkan sebagai belum terverifikasi, kecuali berjalan.
- [ ] **Step 3:** Hentikan Supabase lokal yang Anda mulai (`pnpm exec supabase stop`).
- [ ] **Step 4: Commit** (bila diminta): `git add docs e2e && git commit -m "[cek-ai] document AI proof checks and extend menu access e2e"`

---

## Di luar rencana ini

- Persetujuan otomatis (sakelar terpisah), pengecekan ulang massal untuk pembayaran lama, dan pembacaan bukti PDF.
- Menaikkan `privacy_policy_version` (menunggu keputusan pengurus karena memicu persetujuan ulang semua pengguna).
- Mengisi kunci API: dilakukan Super Admin lewat halaman Pengaturan setelah rilis; tidak ada kunci yang disimpan di repo.
