# 05 — Keamanan & Privasi

> Dokumen dengan prioritas tertinggi (lihat `README.md` §3). Setiap perubahan pada tabel/RPC wajib memenuhi dokumen ini dan disertai test pgTAP.

## 1. Model Ancaman (ringkas)

| # | Aktor/ancaman | Aset berisiko | Mitigasi utama |
|---|---|---|---|
| T1 | Warga penasaran melihat data rumah lain lewat API langsung (anon key publik) | Data KK, tagihan, tamu | RLS ketat per `estate_id` + kepemilikan rumah; tidak ada tabel tanpa policy |
| T2 | Ketua RT melihat data RT lain | Data warga, NIK | Cakupan `rt_scopes` di klaim + cek ulang di RPC sensitif |
| T3 | Akun pengurus dibajak (password bocor) | Uang (verifikasi palsu), NIK | MFA wajib `aal2`, leaked-password protection, audit log, notifikasi login baru |
| T4 | Orang luar membuat akun warga palsu | Akses data, voting | Kode undangan rumah ber-hash + rate limit + verifikasi Ketua RT; jalur pengurus: hanya Admin Sistem/Ketua RT (fresh, aal2), akun langsung terverifikasi karena pendaftarnya verifikator |
| T5 | Bocornya basis data / backup | NIK, No. KK | Enkripsi kolom (pgcrypto + kunci di Vault), HMAC untuk pencarian, masking |
| T6 | Manipulasi suara voting / membuka rahasia pilihan | Integritas musyawarah | Pemisahan `poll_voters`/`poll_ballots`, RPC tunggal `cast_vote`, tanpa SELECT ballot |
| T7 | Alarm panic palsu / spam | Kepercayaan, kelelahan alarm | Tahan 3 s, jendela batal, rate limit 3/jam, pelaporan alarm palsu |
| T8a | Tebakan kode manual tamu | Akses gerbang | 6 angka acak, unik per perumahan selama berlaku, tabel privat `private.visitor_manual_codes`, hanya RPC petugas untuk pemeriksaan, 20 permintaan per menit per akun. Halaman publik memerlukan token panjang. |
| T8 | Penyalahgunaan QR tamu (menebak token) | Akses gerbang | Token pseudorandom 128-bit dari HMAC dengan kunci khusus di Vault dan UUID acak kartu, hanya hash disimpan di kartu, masa berlaku, sekali pakai |
| T9 | XSS lewat pengumuman/markdown/komentar | Sesi pengguna | `rehype-sanitize`, CSP ketat, tanpa `dangerouslySetInnerHTML` |
| T10 | Unggahan berbahaya (file berisi skrip, ukuran raksasa) | Storage, pengguna lain | Allowlist MIME + ekstensi, batas ukuran bucket, kompres ulang gambar di klien, unduh via `Content-Disposition: attachment` untuk non-gambar |
| T11 | Bendahara curang (setujui tanpa uang masuk / hapus transaksi) | Kas | Tidak ada DELETE, void wajib alasan, tutup buku, persetujuan ketua_rw untuk pengeluaran besar & pembebasan tagihan, audit log, laporan terbuka untuk warga |
| T12 | Kebocoran `service_role` key | Semua | Hanya di secret Edge Functions; rotasi bila curiga; secret scanning di CI |
| T13 | Operator platform (atau akunnya yang dibajak) melihat data warga atau keuangan perumahan lain | Semua data semua perumahan | Peran `platform_admin` terpisah dari peran perumahan, tanpa `estate_id` di JWT, hanya RPC agregat, MFA `aal2`, audit; dibuktikan pgTAP 079 (§3.4) |
| T14 | Admin perumahan mengubah slug/zona waktu perumahannya, atau perumahan lain membajak subdomain | Subdomain, jadwal cron | `UPDATE` pada `estates` hanya untuk kolom `name, address, city, logo_path`; slug dicek DNS-safe dan kata cadangan (`www, app, admin, api, platform, mail, static, assets, auth, supabase`) oleh constraint `estates_slug_not_reserved` |
| T15 | Admin Sistem (atau akunnya yang dibajak) menaikkan hak lewat peran kustom, mis. membuat paket berisi `super_admin` atau merusak peran pemegang lain | Hak akses seluruh perumahan | Paket tidak boleh berisi `super_admin` (RPC + constraint tabel), semua RPC `super_admin` fresh + `aal2`, hanya perumahan sendiri, audit `rpc:*_estate_role`, perlindungan Admin Sistem terakhir tidak berubah; dibuktikan pgTAP 084–089 (§3.5) |
| T16 | Menyembunyikan menu dianggap melindungi data (rasa aman palsu) | Data yang masih terbaca lewat API oleh peran yang menunya disembunyikan | Penolakan halaman didokumentasikan sebagai pembatasan UI saja; data hanya dilindungi RLS/RPC; halaman Peran & Akses menampilkan peringatan ini (§3.5) |

## 2. Autentikasi

- Supabase Auth email + password; konfirmasi email wajib.
- Kebijakan password: min 8 karakter, leaked-password protection ON, tanpa aturan komposisi aneh (sesuai NIST 800-63B). Boleh tempel & password manager.
- **MFA TOTP**: wajib untuk akun yang punya peran apa pun selain warga/security (`super_admin, ketua_rw, ketua_rt, bendahara, sekretaris, koordinator_security`) **dan untuk admin platform** (setiap RPC `platform_*` menolak sesi `aal1`). Security dianjurkan (opsional) karena berganti perangkat di pos — perangkat security dikunci PIN/biometrik Android.
- Sesi: JWT 1 jam (default), refresh token rotation ON, reuse interval 10 s. Area admin: logout otomatis setelah 30 menit tanpa aktivitas (peringatan 2 menit sebelumnya).
- Rate limit auth Supabase: default + CAPTCHA **tidak** dipakai (aksesibilitas); gantinya rate limit IP pada Edge Function `invite-redeem`.
- **Akun staf non-warga** (security outsourcing, pengurus yang tidak tinggal di perumahan): tidak memakai kode rumah. super_admin (aal2) membuat **undangan staf** lewat Edge Function `invite-staff` (`auth.admin.inviteUserByEmail` → set `profiles.estate_id` + `user_roles`). Staf tidak mendapat peran `warga`.
- **Akun warga yang didaftarkan pengurus (D63, T1.33).** Admin Sistem atau Ketua RT (RT rumah itu; `private.assert_resident_registrar`: peran *fresh* + `aal2`, sama dengan `verify_household`) memanggil Edge Function `register-resident`, yang menjalankan RPC `prepare_resident_registration` → `auth.admin.createUser` (kata sandi acak yang dibuang, `email_confirm`) → RPC `finish_resident_registration` sebagai pemanggil; bila langkah terakhir gagal akun dihapus kembali. Pengurus **tidak pernah** menetapkan atau melihat kata sandi. Warga mengatur kata sandi lewat **token aktivasi buatan sendiri**: 32 byte acak (`gen_random_bytes`), hanya SHA-256-nya yang disimpan, berlaku 72 jam, sekali pakai (`update … where used_at is null returning` atomik), pembuatan ulang mencabut tautan lama. Bukan tautan invite/recovery Supabase karena GET pratinjau WhatsApp akan menghabiskannya. Tautan `…/aktivasi#t=<token>` memuat token di *fragment* (tidak dikirim ke server, tidak masuk log akses/CDN/`Referer`); halaman `/aktivasi` menghapus fragment dari URL, `Cache-Control: no-store`, `Referrer-Policy: no-referrer`, `X-Robots-Tag: noindex`; Sentry menyaring pola `/aktivasi#t=…`; fungsi Edge tidak mencatat isi permintaan; token hanya ada di state dialog pengurus dan tidak di cache/penyimpanan. Edge Function publik `resident-activate` (`verify_jwt=false`) satu-satunya yang memakai service role untuk ini: `peek`/`consume`/`release_resident_activation` hanya untuk `service_role`, batas 20 percobaan per menit per IP (`private.rate_limits`), semua kegagalan token menjawab sama (`invalid`). Pesan WhatsApp memuat tautan itu, jadi keamanan bertumpu pada kedaluwarsa dan sekali pakai; kebocoran tautan sebelum dipakai memungkinkan pengambilalihan akun itu, maka pengurus diminta membuat ulang tautan bila ragu.
- "Login baru di perangkat baru" untuk akun pengurus/security/super_admin: dideteksi cron `login_device_scan` dari `auth.sessions` dan diberitahukan lewat notifikasi aplikasi/push, bukan email (rancangan dan batasnya di §10).

## 3. Otorisasi (RBAC + Klaim JWT)

### 3.1 Custom Access Token Hook
Fungsi `private.custom_access_token_hook(event jsonb) returns jsonb` (grant execute ke `supabase_auth_admin`) menambahkan ke `claims`:

```json
{
  "estate_id": "uuid|null",
  "roles": ["warga","ketua_rt","bendahara"],
  "rt_scopes": ["uuid-rt-03"],
  "household_id": "uuid|null",
  "household_move_in": "2026-03-01|null",
  "occupied_unit_ids": ["uuid-unit"],
  "owned_unit_ids": ["uuid-unit-lain"],
  "is_household_head": true,
  "claims_version": 7
}
```
- `roles` berisi `warga` bila pengguna punya `residents` aktif di household `verified`; ditambah semua `user_roles` aktif; `security` dari `user_roles`.
- `rt_scopes` = `rt_id` dari peran `ketua_rt`. (Bendahara selalu tingkat perumahan — D24.)
- `occupied_unit_ids` = unit dari household **verified** tempat pengguna menjadi resident aktif (biasanya 1); `household_move_in` = `households.move_in_date` (atau `verified_at::date` jika kosong).
- `owned_unit_ids` = unit di `unit_owners` dengan `user_id` = pengguna dan `until is null`.
- **Prinsip akses rumah (D29):** *penghuni* melihat urusan rumah **sejak tanggal mereka masuk** (tagihan, pembayaran, kuitansi, deposit) dan urusan hunian (KK, tamu, panic); *pemilik* melihat **urusan keuangan** rumahnya (semua tagihan, pembayaran, kuitansi, deposit) tetapi **tidak** melihat KK, tamu, atau panic penghuni penyewa; *siapa pun* tetap melihat pembayaran & kuitansi **yang ia kirim sendiri** (`submitted_by`) meski sudah pindah (BR01.5). Tunggakan melekat ke rumah; penghuni baru tidak melihat tagihan sebelum tanggal masuknya (penagihan tunggakan lama ke pemilik/penghuni lama oleh bendahara).

### 3.2 Fungsi Helper (schema `private`, `stable`, `security definer`, `set search_path = ''`)

```sql
create or replace function private.estate_id() returns uuid language sql stable as
$$ select nullif((select auth.jwt()) ->> 'estate_id', '')::uuid $$;

create or replace function private.has_role(r text) returns boolean language sql stable as
$$ select coalesce(((select auth.jwt()) -> 'roles') ? r, false) $$;

create or replace function private.has_any_role(rs text[]) returns boolean language sql stable as
$$ select coalesce(((select auth.jwt()) -> 'roles') ?| rs, false) $$;

create or replace function private.is_board() returns boolean language sql stable as
$$ select private.has_any_role(array['super_admin','ketua_rw','ketua_rt','bendahara','sekretaris','koordinator_security']) $$;

create or replace function private.rt_scopes() returns uuid[] language sql stable as
$$ select coalesce(array(select jsonb_array_elements_text((select auth.jwt()) -> 'rt_scopes'))::uuid[], '{}') $$;

create or replace function private.my_occupied_unit_ids() returns uuid[] language sql stable as
$$ select coalesce(array(select jsonb_array_elements_text((select auth.jwt()) -> 'occupied_unit_ids'))::uuid[], '{}') $$;

create or replace function private.my_owned_unit_ids() returns uuid[] language sql stable as
$$ select coalesce(array(select jsonb_array_elements_text((select auth.jwt()) -> 'owned_unit_ids'))::uuid[], '{}') $$;

create or replace function private.my_unit_ids() returns uuid[] language sql stable as   -- gabungan
$$ select private.my_occupied_unit_ids() || private.my_owned_unit_ids() $$;

create or replace function private.my_move_in() returns date language sql stable as
$$ select nullif((select auth.jwt()) ->> 'household_move_in', '')::date $$;

create or replace function private.my_household_id() returns uuid language sql stable as
$$ select nullif((select auth.jwt()) ->> 'household_id', '')::uuid $$;

create or replace function private.is_household_head() returns boolean language sql stable as
$$ select coalesce(((select auth.jwt()) ->> 'is_household_head')::boolean, false) $$;

create or replace function private.aal2() returns boolean language sql stable as
$$ select coalesce((select auth.jwt()) ->> 'aal', '') = 'aal2' $$;

-- Pengecekan SEGAR (tidak dari JWT) untuk operasi sensitif
create or replace function private.is_rt_head_of_fresh(p_rt uuid) returns boolean language sql stable security definer set search_path = '' as
$$ select exists (select 1 from public.user_roles
   where user_id = auth.uid() and role = 'ketua_rt' and rt_id = p_rt and revoked_at is null) $$;

create or replace function private.has_role_fresh(r public.app_role) returns boolean language sql stable security definer set search_path = '' as
$$ select exists (select 1 from public.user_roles
   where user_id = auth.uid() and role = r and revoked_at is null and estate_id = private.estate_id()) $$;
```

**Pola wajib di policy:** bungkus panggilan fungsi dalam `(select …)` agar dievaluasi sekali per query (optimasi initPlan), mis. `estate_id = (select private.estate_id())`.

### 3.3 Kebaruan Klaim
- Klaim JWT bisa usang ≤ 1 jam setelah peran dicabut. Mitigasi: (a) trigger `bump_claims_version` + Realtime/notifikasi memaksa klien `refreshSession()`; (b) **semua RPC yang memindahkan uang, membuka NIK, mengubah peran, menyetujui pembayaran, memverifikasi KK** memakai pemeriksaan *fresh* (`private.has_role_fresh`, `private.is_rt_head_of_fresh`) — bukan klaim JWT; (c) pencabutan peran oleh super_admin juga memanggil `auth.admin.signOut(user_id, 'others')` lewat Edge Function bila darurat.

### 3.4 Peran Platform (D41) dan Perumahan Nonaktif (D42)

`platform_admin` bukan `app_role` dan bukan baris `user_roles`. Ia adalah anggota tabel `public.platform_admins (user_id, created_at, created_by)`:

- **Tabel tertutup untuk API.** RLS aktif + `force`, **tanpa policy**, tanpa grant ke `anon`/`authenticated`. Keanggotaan dikelola pemilik platform lewat `scripts/bootstrap-platform-admin.ts` (psql sebagai pemilik database) dan dibaca lewat `public.is_platform_admin()` (security definer, hanya `authenticated`). Trigger `platform_admins_guard` menolak akun yang sudah punya `profiles.estate_id` atau peran perumahan aktif (`platform.admin_has_estate`).
- **Tanpa `estate_id` di JWT.** Custom access token hook mengosongkan `estate_id` dan `roles` bagi anggota `platform_admins` (juga bila profilnya masih menyebut perumahan). Karena setiap policy domain memfilter `estate_id = private.estate_id()`, tidak ada policy yang cocok: admin platform membaca **nol baris** dari `residents`, `households`, `bills`, `payments`, `cash_transactions`, `documents`, `user_roles`, `units`, `profiles` orang lain, `audit_logs` — termasuk bila profilnya sengaja diarahkan ke sebuah perumahan (pgTAP 079).
- **Satu-satunya jalur data adalah RPC**, semuanya `security definer`, memakai `private.require_platform_admin()` (anggota *segar* di tabel + `aal2`; error `42501` `common.forbidden` atau `auth.mfa_required`) dan menulis `audit_logs` (`rpc:platform_*`, `actor_id` = admin platform; tanpa email di `new_data`):

| RPC | Fungsi | Yang dikembalikan |
|---|---|---|
| `platform_list_estates()` | daftar perumahan | `id, slug, name, city, timezone, is_active, created_at, units_count, active_households_count` — hanya jumlah |
| `platform_create_estate(p_slug, p_name, p_city, p_timezone)` | buat perumahan + isi awal (`private.seed_estate_defaults`) | ringkasan perumahan; menolak slug tidak valid/kata cadangan/ganda |
| `platform_set_estate_active(p_estate_id, p_active)` | (non)aktifkan | status baru; menaikkan `claims_version` profil perumahan itu |
| `platform_grant_first_admin(p_estate_id, p_user_id)` | mengangkat `super_admin` **pertama** | `granted` true/false; menolak bila perumahan sudah punya Admin Sistem aktif, akun milik perumahan lain, akun anonim/terhapus/dibanned, atau akun admin platform |

- Admin platform **tidak** dapat memberi dirinya peran perumahan (`platform.admin_cannot_be_estate_admin`), dan Admin Sistem berikutnya ditambah oleh Admin Sistem perumahan itu sendiri lewat `grant_role`.
- Edge Function `platform-invite-admin` (JWT admin platform, `aal2` diperiksa dua kali: klaim sebelum membuat akun, RPC di dalam transaksi) memakai service role **hanya** untuk mengirim undangan; pengangkatan dijalankan sebagai pemanggil.
- **Batas yang jujur:** pemegang `service_role`/superuser database tetap dapat membaca semuanya; admin platform yang dibajak dan lolos MFA dapat membuat perumahan kosong, menonaktifkan perumahan (gangguan layanan, bukan kebocoran data), dan mengangkat Admin Sistem pertama pada perumahan **yang belum punya** Admin Sistem dari akun yang belum terikat perumahan mana pun. Pemantauan: baris `rpc:platform_*` di `audit_logs`.

**Perumahan nonaktif (D42).** Hook tidak memberi `estate_id`/`roles` bagi pengguna perumahan dengan `is_active = false` dan menambahkan klaim `estate_inactive: true`. `get_estate_public(slug)` (anon + authenticated) hanya mengembalikan `{slug, name, city, is_active}` atau `null` (slug divalidasi ketat; tabel `estates` tetap tertutup untuk `anon`). `get_my_estate_slug()` memberi slug perumahan pemanggil (jatuh ke `profiles.estate_id` bila klaim kosong) agar UI dapat mengarahkan pengguna ke subdomain yang benar.

**Subdomain bukan batas keamanan.** Frontend menurunkan perumahan dari host (`<slug>.satupagar.web.id`), tetapi hak akses selalu dari JWT. Pengguna yang membuka subdomain perumahan lain tidak mendapat data apa pun karena `estate_id` di JWT-nya berbeda; UI mengarahkannya ke subdomainnya sendiri.

### 3.5 RBAC per Perumahan: Peran Kustom dan Penolakan Halaman (D43)

**Model.** Penegakan hak tetap hanya memeriksa tujuh nilai enum `app_role` (`super_admin, ketua_rw, ketua_rt, bendahara, sekretaris, koordinator_security, security`) plus `warga` yang diturunkan dari KK terverifikasi. Hak bawaan tiap peran **tidak berubah** (tidak ada peran kustom dan tidak ada penolakan setelah seed; pgTAP 084). Admin Sistem perumahan boleh:

1. **Membuat peran kustom** (`estate_roles`): nama unik per perumahan (tanpa membedakan huruf besar/kecil), 1–6 peran sistem berbeda sebagai paket (`base_roles`), maks. 30 per perumahan. Contoh: "Wakil Bendahara" = `[bendahara]`, "Bendahara & Sekretaris" = `[bendahara, sekretaris]`.
2. **Menetapkan peran kustom ke seorang warga** (`estate_role_assignments`). Penetapan **menciptakan baris `user_roles` biasa** untuk tiap peran dalam paket, ditandai `source_estate_role_id`. Karena baris itu identik dengan pemberian langsung, seluruh RLS/RPC/hook klaim berlaku tanpa perubahan dan **penegakan tetap di server**; `claims_version` naik dan pemegang diberi notifikasi agar token disegarkan.
3. **Menyembunyikan halaman admin untuk sebuah peran** (`estate_page_denies`), hanya menyempitkan.

**Aturan sinkronisasi** (`private.sync_estate_role_user`, dijalankan di bawah kunci baris `estates` yang sama dengan `grant_role`):
- Baris tanpa tag = pemberian langsung: tidak pernah digandakan, tidak pernah dicabut oleh peran kustom (indeks unik `user_roles_active_uidx` tetap berlaku).
- Mengubah paket menambah atau mencabut **hanya** baris bertag untuk semua pemegang dalam satu transaksi; menghapus peran kustom mencabut baris bertag-nya (riwayat baris tercabut tetap, tag-nya dilepas).
- Dua peran kustom yang berbagi peran sistem tidak saling mencabut: baris dipindah tag ke penetapan lain yang masih menghasilkannya.
- `grant_role` di atas baris bertag melepas tag (jadi pemberian langsung); `revoke_role` pada baris bertag ditolak `rbac.managed_by_estate_role`; setelah mencabut baris langsung, peran kustom yang masih menghasilkan peran itu menuliskannya kembali sebagai baris bertag.
- Paket berisi `ketua_rt` mewajibkan `rt_id` saat penetapan; hanya baris `ketua_rt` yang ber-RT (constraint `user_roles` lama tetap). Menambah `ketua_rt` ke paket yang pemegangnya belum punya RT ditolak (`rbac.rt_required_for_holders`).
- Akun yang dianonimkan tidak mendapat peran kembali; penetapannya dibersihkan saat sinkronisasi berikutnya.

**Yang tidak bisa dilakukan (sengaja).**
- Tidak ada `super_admin` dalam paket (RPC `rbac.super_admin_not_allowed` + constraint tabel), sehingga tidak ada kenaikan hak ke tingkat Admin Sistem lewat paket. `warga` bukan nilai enum dan tidak dapat ditetapkan.
- Peran kustom **tidak** menciptakan hak baru: paket hanya menggabungkan hak bawaan peran sistem. Hak baru untuk satu peran memerlukan migration RLS/RPC.
- Tidak bisa memberi satu peran akses halaman di luar tabel bawaan `ADMIN_ACCESS` (penolakan hanya mengurangi), tidak bisa menolak `super_admin`, `/admin`, atau `/admin/pengaturan/peran` (Admin Sistem tidak dapat mengunci dirinya sendiri dari pengelolaan peran).
- Perlindungan Admin Sistem terakhir tidak berubah (`roles.last_super_admin`); paket tidak dapat menghasilkan Admin Sistem lain yang meloloskan pencabutan terakhir.
- Tidak mengubah hak platform_admin (D41): admin platform tidak memiliki `estate_id` sehingga semua RPC ini menolaknya (pgTAP 084).

**Batas penolakan halaman (jujur).** `estate_page_denies` adalah pembatasan **UI/rute**: menu, breadcrumb, dan guard rute mengikutinya, tetapi **RLS dan RPC tidak membacanya**. Peran yang halamannya disembunyikan masih dapat memanggil API yang sama selama ia memegang peran sistem itu (pgTAP 088 membuktikan bendahara yang halamannya ditolak tetap lulus RPC keuangan). Jadi penolakan adalah kerapian/least-privilege di UI, **bukan** perlindungan data. Untuk benar-benar mencabut kemampuan, cabut peran atau ubah paket. Aturan efektif untuk UI: seorang pengguna boleh membuka halaman bila **ada** peran yang ia pegang yang termasuk dalam `ADMIN_ACCESS[path]` dan pasangan (peran itu, path) tidak ditolak; `super_admin` selalu lolos.

**Catatan ancaman.**
- Pembajak akun Admin Sistem (lolos MFA) dapat membuat paket dan menetapkannya ke akun lain di perumahannya, tetapi **tidak** dapat melampaui hak yang sudah dimilikinya sebagai Admin Sistem, tidak dapat menyentuh perumahan lain, dan semua tindakan tercatat (`rpc:create_estate_role`, `rpc:update_estate_role`, `rpc:delete_estate_role`, `rpc:assign_estate_role`, `rpc:revoke_estate_role`, `rpc:set_page_access`, `rpc:reset_page_access`; baris `user_roles` yang tercipta juga diaudit oleh trigger `audit`). Pantau `audit_logs` seperti untuk `grant_role`.
- Memberi peran kustom bertipe keuangan ke akun yang tidak tepat adalah risiko organisasi, bukan teknis: tinjau daftar pemegang di halaman Peran & Akses.
- Klaim JWT berlaku seperti §3.3: RPC pengubah peran memakai pemeriksaan segar; efek ke pemegang paling lama selama umur JWT kecuali token disegarkan (notifikasi `refresh_claims`).
- `get_page_access_overrides()` dapat dibaca setiap peran pengurus (daftar (peran, path) bukan rahasia) dan tidak memerlukan `aal2`; penulisannya hanya Admin Sistem fresh + `aal2`.

**Matriks peran bawaan.** Dua tabel berikut adalah acuan bawaan (frontend merendernya sebagai matriks default). Tabel pertama diambil dari `docs/01-prd.md` §2.3 (kemampuan data; K = kelola, S = setujui, L = lihat, Ls = milik sendiri, *(RT)* = dibatasi RT). Tabel kedua diambil dari `ADMIN_ACCESS` di `src/components/layout/navigation.ts` (akses halaman admin; ✓ = boleh membuka). Peran `security` dan `warga` tidak memakai halaman `/admin`.

*Kemampuan data bawaan (PRD §2.3, kolom pengurus):*

| Modul | `super_admin` | `ketua_rw` | `ketua_rt` | `bendahara` | `sekretaris` | `koordinator_security` | `security` |
|---|---|---|---|---|---|---|---|
| Struktur RT/Blok/Rumah | K | L | L (RT) | L | L | L | L (nama blok/nomor) |
| Data warga & KK | K (tanpa NIK) | L | S + K (RT) | L (nama/unit) | L | — | L (nama & unit, utk tamu) |
| Buka NIK/No. KK | — | — | ✅ (RT, ber-log) | — | — | — | — |
| Tagihan & pembayaran | L | L | L (RT) | K + S | — | — | — |
| Kas & laporan | L | L | L ringkas | K | L | — | — |
| Dasbor kepatuhan | L | L | L (RT) | L | — | — | — |
| Laporan warga | K | K | K (RT) | — | K | — | L (kategori keamanan) |
| Aset & peminjaman | K | S | S | — | K | — | — |
| CCTV | K | L | L | L | L | L | L |
| UMKM | K | S | — | — | S | — | — |
| Panic | L + tutup | L + tutup | Terima (RT) | — | — | L + tutup | Terima + tangani |
| Pengumuman | K | K | K (audiens RT) | — | K | K (kategori keamanan) | L |
| Jadwal security | L | L | — | — | — | K | Ls + absen + tukar |

*Dasbor `/admin`:* angka dan grafiknya hanya memanggil sumber yang boleh dibaca peran itu (`get_compliance_dashboard`, `get_cash_summary`, `get_population_stats`, `get_admin_dashboard_summary`, tabel antrean lewat RLS). `get_admin_dashboard_summary` (security definer, hanya hitungan, tanpa PII) mengembalikan `null` untuk bagian yang tidak boleh dibaca pemanggil; laporan dan panic memerlukan `aal2`. Menyembunyikan widget di klien hanya merapikan tampilan, bukan perlindungan data.
| Rapat pengurus | K | K | L/RSVP | L/RSVP | K | L/RSVP | — |
| Kegiatan warga | K | K | K (RT) | — | K | — | L |
| Tamu | L | L | L (RT) | — | — | L | K (check-in/out) |
| Maintenance & fasilitas | K | S | Buat tiket | L biaya | K | — | Buat tiket |
| Vendor | K | L | — | L | K | — | — |
| Voting | K | K | Buat (RT) | — | K | — | — |
| Dokumen | K | L | L sesuai akses | L sesuai akses | K | — | — |
| Pengaturan & peran | K | L | — | Tarif IPL | — | — | — |

*Akses halaman admin bawaan (`ADMIN_ACCESS`):*

| Halaman | Path | `super_admin` | `ketua_rw` | `ketua_rt` | `bendahara` | `sekretaris` | `koordinator_security` |
|---|---|---|---|---|---|---|---|
| Dasbor | `/admin` | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Data Warga | `/admin/warga` | ✓ | ✓ | ✓ | — | ✓ | — |
| RT, Blok & Rumah | `/admin/struktur` | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Tarif IPL | `/admin/tagihan/tarif` | ✓ | — | — | ✓ | — | — |
| Iuran Insidental | `/admin/iuran` | ✓ | — | ✓ | ✓ | — | — |
| Kas & Rekening | `/admin/kas` | ✓ | ✓ | — | ✓ | ✓ | — |
| Aset & Peminjaman | `/admin/aset` | ✓ | ✓ | ✓ | — | ✓ | — |
| Fasilitas | `/admin/fasilitas` | ✓ | ✓ | — | — | ✓ | — |
| Vendor | `/admin/vendor` | ✓ | ✓ | — | ✓ | ✓ | — |
| Verifikasi KK | `/admin/warga/verifikasi` | ✓ | ✓ | ✓ | — | ✓ | — |
| Statistik Warga | `/admin/statistik` | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Verifikasi Pembayaran | `/admin/tagihan/verifikasi` | ✓ | ✓ | — | ✓ | — | — |
| Persetujuan | `/admin/persetujuan` | ✓ | ✓ | — | ✓ | ✓ | — |
| Matriks Persetujuan | `/admin/pengaturan/persetujuan` | ✓ (ubah) | ✓ (baca) | — | ✓ (baca) | ✓ (baca) | — |
| Tagihan IPL | `/admin/tagihan` | ✓ | ✓ | ✓ | ✓ | — | — |
| Transaksi Kas | `/admin/kas/transaksi` | ✓ | ✓ | — | ✓ | ✓ | — |
| Laporan Keuangan | `/admin/kas/laporan` | ✓ | ✓ | — | ✓ | ✓ | — |
| Kepatuhan Bayar | `/admin/kepatuhan` | ✓ | ✓ | ✓ | ✓ | — | — |
| Jadwal Security | `/admin/security/jadwal` | ✓ | ✓ | — | — | — | ✓ |
| Tamu | `/admin/tamu` | ✓ | ✓ | ✓ | — | — | ✓ |
| Riwayat Darurat | `/admin/panic` | ✓ | ✓ | ✓ | — | — | ✓ |
| CCTV | `/admin/cctv` | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Pengumuman | `/admin/pengumuman` | ✓ | ✓ | ✓ | — | ✓ | ✓ |
| Kegiatan Warga | `/admin/kegiatan` | ✓ | ✓ | ✓ | — | ✓ | — |
| Rapat Pengurus | `/admin/rapat` | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Voting | `/admin/voting` | ✓ | ✓ | ✓ | — | ✓ | — |
| Laporan Warga | `/admin/laporan` | ✓ | ✓ | ✓ | — | ✓ | ✓ |
| UMKM | `/admin/umkm` | ✓ | ✓ | — | — | ✓ | — |
| Dokumen | `/admin/dokumen` | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Perawatan | `/admin/maintenance` | ✓ | ✓ | ✓ | ✓ | ✓ | — |
| Pengaturan Perumahan | `/admin/pengaturan` | ✓ | — | — | — | — | — |
| Peran & Akses | `/admin/pengaturan/peran` | ✓ | — | — | — | — | — |
| Log Audit | `/admin/audit` | ✓ | ✓ | — | — | — | — |

*Daftar yang sama dalam bentuk teks (path: peran yang boleh), untuk uji konsistensi:*
```text
/admin: super_admin, ketua_rw, ketua_rt, bendahara, sekretaris, koordinator_security
/admin/warga: super_admin, ketua_rw, ketua_rt, sekretaris
/admin/struktur: super_admin, ketua_rw, ketua_rt, bendahara, sekretaris, koordinator_security
/admin/tagihan/tarif: super_admin, bendahara
/admin/iuran: super_admin, bendahara, ketua_rt
/admin/kas: super_admin, bendahara, ketua_rw, sekretaris
/admin/aset: super_admin, ketua_rw, ketua_rt, sekretaris
/admin/fasilitas: super_admin, ketua_rw, sekretaris
/admin/vendor: super_admin, ketua_rw, bendahara, sekretaris
/admin/warga/verifikasi: super_admin, ketua_rw, ketua_rt, sekretaris
/admin/statistik: super_admin, ketua_rw, ketua_rt, bendahara, sekretaris, koordinator_security
/admin/tagihan/verifikasi: super_admin, bendahara, ketua_rw
/admin/tagihan: super_admin, bendahara, ketua_rw, ketua_rt
/admin/kas/transaksi: super_admin, bendahara, ketua_rw, sekretaris
/admin/kas/laporan: super_admin, bendahara, ketua_rw, sekretaris
/admin/kepatuhan: super_admin, bendahara, ketua_rw, ketua_rt
/admin/security/jadwal: super_admin, ketua_rw, koordinator_security
/admin/tamu: super_admin, ketua_rw, ketua_rt, koordinator_security
/admin/panic: super_admin, ketua_rw, ketua_rt, koordinator_security
/admin/cctv: super_admin, ketua_rw, ketua_rt, bendahara, sekretaris, koordinator_security
/admin/pengumuman: super_admin, ketua_rw, ketua_rt, sekretaris, koordinator_security
/admin/kegiatan: super_admin, ketua_rw, ketua_rt, sekretaris
/admin/rapat: super_admin, ketua_rw, ketua_rt, bendahara, sekretaris, koordinator_security
/admin/voting: super_admin, ketua_rw, ketua_rt, sekretaris
/admin/laporan: super_admin, ketua_rw, ketua_rt, sekretaris, koordinator_security
/admin/umkm: super_admin, ketua_rw, sekretaris
/admin/dokumen: super_admin, ketua_rw, ketua_rt, bendahara, sekretaris, koordinator_security
/admin/maintenance: super_admin, ketua_rw, ketua_rt, bendahara, sekretaris
/admin/pengaturan: super_admin
/admin/pengaturan/peran: super_admin
/admin/audit: super_admin, ketua_rw
```
Tabel halaman bawaan adalah salinan `ADMIN_ACCESS` pada saat D43; bila `ADMIN_ACCESS` berubah, perbarui tabel ini dalam PR yang sama. Beberapa baris `ADMIN_ACCESS` lebih sempit atau berbeda dari PRD §2.3 karena divalidasi terhadap RLS (D40); yang berlaku untuk menu adalah `ADMIN_ACCESS`.

## 4. Row Level Security per Tabel

Aturan umum:
- `alter table … enable row level security;` + `force row level security` untuk tabel sensitif (households, residents, payments, bills, cash_transactions, poll_*).
- `anon` **tidak punya** grant pada tabel mana pun. Halaman publik (QR tamu, verifikasi kuitansi) dilayani Edge Function dengan service role yang mengembalikan field minimal.
- Notasi: `E` = `estate_id = (select private.estate_id())`; `BOARD` = `(select private.is_board())`; `ROLE(x)` = `(select private.has_role('x'))`; `RT_SCOPE(col)` = `col = any((select private.rt_scopes()))`; `MY_UNIT(col)` = `col = any((select private.my_unit_ids()))` (penghuni ∪ pemilik); `OCC(col)` = `col = any((select private.my_occupied_unit_ids()))`; `OWN(col)` = `col = any((select private.my_owned_unit_ids()))`; `SINCE_MOVE_IN(ts)` = `ts >= (select private.my_move_in())`; `FIN` = `(select private.has_any_role(array['bendahara','ketua_rw','super_admin']))`.
- Tulis (INSERT/UPDATE) untuk tabel keuangan & alur bisnis **tidak** diberikan langsung; hanya lewat RPC `security definer` (kolom "Tulis" = "RPC").

| Tabel | SELECT | INSERT | UPDATE | DELETE |
|---|---|---|---|---|
| estates | `id = private.estate_id()` | — (RPC `platform_create_estate`) | super_admin & `id = E`, **hanya kolom `name, address, city, logo_path`** (slug, short_code, timezone, `is_active` hanya platform); biasanya lewat RPC `update_estate_contact` | — |
| platform_admins | — (tanpa policy; hanya `is_platform_admin()`) | skrip bootstrap (pemilik database) | — | — |
| estate_settings | E | — | super_admin (semua kolom), bendahara (kolom keuangan via RPC `update_finance_settings`) | — |
| rts, blocks | E | super_admin | super_admin | — |
| units | E and (BOARD or ROLE(security) or MY_UNIT(id)) | super_admin | super_admin; ketua_rt (RT_SCOPE(rt_id)) kolom `occupancy_status, notes` via RPC | — |
| unit_owners | E and (BOARD or user_id = auth.uid()) | super_admin, ketua_rt (RT) | sama | — |
| profiles | `id = auth.uid()` or (E and BOARD) or (E and ROLE(security)); nama tampilan untuk warga lain via RPC `get_display_names` | via trigger `on auth.users insert` | `id = auth.uid()` (kolom non-klaim saja; `claims_version`, `estate_id`, `anonymized_at` hanya RPC) | — |
| user_roles | E and (user_id = auth.uid() or BOARD); `source_estate_role_id` ikut terbaca | RPC `grant_role` (super_admin, aal2); RPC peran kustom (baris bertag) | RPC `revoke_role`; RPC peran kustom | — |
| estate_roles, estate_role_assignments, estate_page_denies (D43) | E and super_admin fresh and aal2 (pengurus lain membaca penolakan halaman lewat RPC `get_page_access_overrides`) | RPC `create_estate_role`, `assign_estate_role`, `set_page_access` | RPC `update_estate_role`, `assign_estate_role` | RPC `delete_estate_role`, `revoke_estate_role`, `set_page_access`, `reset_page_access` |
| households | E and (id = private.my_household_id() or ROLE(super_admin) or ROLE(ketua_rw) or RT_SCOPE(rt_id) or ROLE(sekretaris)) | RPC `submit_household` | kepala KK (kolom non-status, non-enc) via RPC `update_household`; delegasi hak suara (`voting_delegate_resident_id`) hanya oleh kepala KK dari KK terverifikasi, bukan oleh pengurus; status via RPC `verify_household` | — |
| residents | E and (household_id = private.my_household_id() or BOARD-terbatas*) | kepala KK via RPC `upsert_resident` | sama | — (nonaktifkan: `is_active=false`) |
| household_invites | kepala KK pemilik household | RPC | RPC | — |
| invite_attempts | — (tidak ada) | RPC | — | — |
| device_tokens | `user_id = auth.uid()` | `user_id = auth.uid()` | `user_id = auth.uid()` | `user_id = auth.uid()` |
| notifications | `user_id = auth.uid()` | sistem (RPC/trigger) | `user_id = auth.uid()` hanya kolom `read_at` | — |
| notification_preferences | `user_id = auth.uid()` | sama | sama | sama |
| audit_logs | E and (super_admin or ketua_rw) | trigger | — | — |
| sensitive_access_logs | E and (super_admin or ketua_rw or actor_id = auth.uid()) | RPC | — | — |
| data_export_logs | E and super_admin and aal2 (peran fresh) | RPC `log_data_export` (peran pengurus) | — | — (trigger menolak) |
| job_runs | E and super_admin (hanya baris `estate_id` perumahan sendiri; baris job global tidak terlihat oleh admin perumahan) | sistem | sistem | — (retensi 90 hari lewat job `job_runs_retention`) |
| app_config | semua authenticated | — | — (service role) | — |
| cash_accounts | E and (BOARD or account `is_payment_destination`) | bendahara (aal2) | bendahara (aal2) | — |
| cash_categories | E | bendahara | bendahara (non-system) | — |
| billing_rates | E | RPC `set_billing_rates` | — | — |
| ai_check_settings | E and super_admin | RPC `set_ai_check_settings` (super_admin fresh, aal2); kunci API di Vault, tidak di tabel | RPC `set_ai_check_settings` | — |
| payment_proof_checks | E and (bendahara or ketua_rw or super_admin) | trigger `enqueue_proof_check`, RPC `request_proof_recheck`, `service_role` (Edge Function) | `service_role` lewat `claim_proof_checks`/`complete_proof_check` | — (trigger `prevent_delete`) |
| billing_components | E | RPC `upsert_billing_component` (bendahara/super_admin, aal2) | RPC `upsert_billing_component` | — (dinonaktifkan, tidak dihapus) |
| unit_component_exemptions | E and (bendahara or ketua_rw or super_admin) | RPC `add_unit_component_exemption` (bendahara/super_admin, aal2) | RPC `revoke_unit_component_exemption` | — (trigger `prevent_delete`) |
| bill_items | E and bill induknya terlihat (RLS `bills`) | sistem (`generate_monthly_bills`, `create_advance_bills`) | — | — (trigger `prevent_delete`) |
| levies | E and (BOARD or status = 'published') | bendahara | bendahara (draft saja) | — |
| bills | E and (OWN(unit_id) or (OCC(unit_id) and SINCE_MOVE_IN(coalesce(period, created_at::date))) or FIN or RT_SCOPE(rt_id)) | RPC/cron | RPC | — |
| payments | E and (submitted_by = auth.uid() or OWN(unit_id) or (OCC(unit_id) and SINCE_MOVE_IN(created_at::date)) or FIN or RT_SCOPE(rt_id)) | RPC `submit_payment` | RPC `approve_payment`/`reject_payment`/`cancel_payment` | — |
| bill_installment_plans | sama dengan `bills` (policy `exists` ke tagihan yang terlihat) | RPC `submit_payment` | RPC `cancel_installment_plan`, `approve_payment` (selesai) | — (tanpa policy tulis; hak tabel dicabut) |
| payment_allocations | lewat join payments (policy `exists` ke payments yang terlihat) | RPC | — | — |
| unit_credits | E and (MY_UNIT(unit_id) or FIN) | RPC | — | — |
| number_sequences | — | RPC | RPC | — |
| receipts | E and (OWN(unit_id) or (OCC(unit_id) and SINCE_MOVE_IN(issued_at::date)) or exists(payments p where p.id = payment_id and p.submitted_by = auth.uid()) or FIN) | RPC | RPC `void_receipt` | — |
| cash_transactions | E and BOARD (warga: **tidak ada** SELECT langsung — lihat **) | bendahara (aal2) via RPC `record_cash_transaction` | RPC (`void_cash_transaction`, `approve_cash_transaction`) | — |
| finance_periods | E | RPC `close_finance_period` | — | — |
| reports | E and (reporter_id = auth.uid() or visibility='public' or ROLE(super_admin) or ROLE(ketua_rw) or ROLE(sekretaris) or RT_SCOPE(rt_id) or (ROLE(koordinator_security) and category='security') or (ROLE(security) and category='security')) | authenticated warga: `reporter_id = auth.uid()` and E and status='new' | pelapor: rating saja; pengurus via RPC `update_report_status` | — |
| report_comments | ikut reports; `is_internal` hanya BOARD | pelapor & pengurus | — | — |
| report_events | ikut reports | trigger/RPC | — | — |
| assets | E | sekretaris, super_admin | sama | — |
| asset_loans | E and (borrower_id = auth.uid() or BOARD) | RPC `request_asset_loan` | RPC `decide_asset_loan`, `handover_asset`, `return_asset`, `cancel_asset_loan` | — |
| — kalender ketersediaan | RPC `get_asset_availability` (tanpa nama peminjam) | | | |
| cctv_cameras | E and (BOARD or ROLE(security)); warga via RPC `list_cameras()` (hanya `visibility='public'`, tanpa `device_serial`) | super_admin, sekretaris | sama | sama |
| businesses | E and ((warga terverifikasi and (status='active' or owner_id = auth.uid())) or moderator MFA) | warga terverifikasi: rumah hunian sendiri, owner_id = auth.uid(), status draft | owner: kolom konten pada usaha draft/rejected/inactive; perubahan status via RPC | owner (status draft) |
| business_products | ikut businesses | owner (usaha dapat diedit) | owner (usaha dapat diedit atau hanya ubah ketersediaan saat aktif) | owner (usaha dapat diedit) |
| panic_events | E and (triggered_by = auth.uid() or BOARD or ROLE(security) or exists(panic_recipients where user_id = auth.uid())) | RPC `trigger_panic` | RPC (`set_panic_type`, `cancel_panic`, `acknowledge_panic`, `resolve_panic`) | — |
| panic_recipients | user_id = auth.uid() or BOARD or ROLE(security) | sistem | penerima: `seen_at` | — |
| panic_event_logs | ikut panic_events | RPC | — | — |
| announcements | E and ((status='published' and (expires_at is null or expires_at > now()) and private.in_audience(audience_type, audience_rt_ids, audience_block_ids, audience_roles)) or ROLE(sekretaris) or ROLE(ketua_rw) or ROLE(super_admin) or author_id = auth.uid()) | sekretaris, ketua_rw, super_admin, ketua_rt (audience ⊆ RT_SCOPE), koordinator_security (kategori security) | penulis/sekretaris/super_admin | — (arsip) |
| announcement_reads | user_id = auth.uid() or (penulis/BOARD untuk hitung via RPC `get_announcement_read_stats`) | user_id = auth.uid() | — | — |
| security_posts, shift_templates | E and (BOARD or ROLE(security)) | koordinator_security, super_admin | sama | — |
| security_shifts | E and (user_id = auth.uid() or ROLE(koordinator_security) or ROLE(super_admin) or ROLE(ketua_rw)) ; jadwal rekan via RPC `get_security_roster` | koordinator | koordinator; petugas: check-in/out via RPC | — (status cancelled) |
| shift_swap_requests | pihak terkait + koordinator | petugas (requester = auth.uid()) | RPC | — |
| event_series, events | E and (kind='community_activity' and in_audience(...)) or (kind='board_meeting' and (BOARD or exists invite)) | sekretaris, ketua_rw, super_admin; ketua_rt (community, audiens RT) | pembuat/sekretaris | — (cancelled) |
| event_attendees | user_id = auth.uid() or BOARD | user_id = auth.uid() (RSVP) ; pengurus (undang) | sama | — |
| meeting_minutes, meeting_action_items | BOARD (notulen terbit juga lewat documents, tindak lanjut sendiri lewat RPC) | sekretaris via RPC | sekretaris via RPC; penanggung jawab lewat `complete_action_item` | — |
| meeting_attachments | mengikuti `events` rapat (undangan atau BOARD) | pembuat/sekretaris, rapat masih `scheduled` | — | — |
| visitor_passes | E and (host_id = auth.uid() or OCC(unit_id) or ROLE(security) or ROLE(koordinator_security) or ROLE(super_admin)) | RPC `create_visitor_pass` | RPC `cancel_visitor_pass` | — |
| visitor_logs | E and (OCC(unit_id) or ROLE(security) or ROLE(koordinator_security) or ROLE(super_admin) or ROLE(ketua_rw) or RT_SCOPE(rt_id)) | RPC (`visitor_check_in`, `visitor_walk_in`, `visitor_courier`) | RPC (`visitor_host_decide`, `visitor_check_out`) | — |
| visitor_watchlist | ROLE(security), koordinator, super_admin | koordinator, super_admin | sama | — |
| facilities, maintenance_schedules | BOARD or ROLE(security) | sekretaris, super_admin | sama | — |
| maintenance_tickets, ticket_events | BOARD or (ROLE(security) and created_by = auth.uid()) | RPC `create_maintenance_ticket`/`convert_report_to_ticket` (BOARD aal2, security) | RPC `update_maintenance_ticket`, `update_ticket_status` (penanggung jawab, sekretaris, ketua_rw, super_admin; aal2). Tidak ada INSERT/UPDATE langsung | — |
| vendors, vendor_contracts, vendor_ratings | BOARD (rekening: tabel `vendor_bank_accounts`, SELECT hanya FIN + aal2 dengan peran segar; `vendors.bank_account_masked` tersamar untuk semua) | sekretaris, super_admin (aal2); rating lewat RPC `rate_vendor` (BOARD aal2); rekening lewat RPC `set_vendor_bank_account` (tulis-saja) | sama | — |
| vendor_bank_accounts | E and FIN, aal2 | RPC `set_vendor_bank_account` | RPC | — (hapus lewat RPC) |
| polls, poll_options | E and status <> 'draft' and (audience kosong or unit di audiens) or pembuat/BOARD | sekretaris, ketua_rw, super_admin; ketua_rt (audiens ⊆ RT) | pembuat saat draft; status via RPC | pembuat (draft) |
| poll_eligible_units | BOARD | RPC `open_poll` | — | — |
| poll_voters | `unit_id = any(my_unit_ids)` (untuk tahu "rumah saya sudah memilih") or BOARD (daftar rumah yang sudah memilih — tanpa pilihan) | RPC `cast_vote` | — | — |
| **poll_ballots** | **tidak ada policy SELECT** (tertutup untuk semua role) | RPC `cast_vote` | — | — |
| poll_comments, poll_comment_flags | ikut polls (is_hidden → hanya BOARD & penulis) | warga eligible | penulis (5 menit pertama); moderator `is_hidden` via RPC | — |
| document_folders | E | sekretaris, super_admin | sama | — |
| documents, document_versions | E and (access_level='residents' or (access_level='board' and BOARD) or (access_level='restricted' and (select auth.jwt()->'roles') ?\| access_roles::text[])) | sekretaris, super_admin, bendahara (folder finance) — lewat RPC `create_document` / `add_document_version` yang memeriksa visibilitas dokumen | sama (`update_document`) | — (arsip lewat `archive_document`, pemulihan lewat `restore_document`; baris terarsip hanya terbaca lewat RPC `list_archived_documents` untuk penulis) |

\* **residents untuk pengurus**: `RT_SCOPE(rt_id)` (ketua_rt), `ROLE(super_admin)`, `ROLE(ketua_rw)`, `ROLE(sekretaris)` → akses tabel penuh. Ciphertext & hash NIK/KK **tidak ada** di tabel `public` — tersimpan di `private.resident_identities` / `private.household_identities` yang tidak bisa dijangkau API sama sekali; tabel publik hanya memuat `nik_masked`/`kk_number_masked`. Bendahara & security tidak membaca `residents`; mereka memakai view `v_unit_directory` (label rumah + nama kepala KK) melalui RPC `search_units`.
\** Warga melihat kas **hanya** lewat RPC `get_cash_summary` (security definer): saldo per kas, total per kategori per bulan, dan daftar pengeluaran (tanggal, kategori, deskripsi, nominal) — **tanpa** lampiran nota, tanpa identitas pembayar IPL, tanpa transaksi reklasifikasi.

Fungsi audiens:
```sql
create or replace function private.in_audience(t public.audience_type, rts uuid[], blocks uuid[], roles public.app_role[])
returns boolean language sql stable security definer set search_path = '' as $$
  select case t
    when 'all'    then true
    when 'rts'    then exists (select 1 from public.units u where u.id = any(private.my_occupied_unit_ids()) and u.rt_id = any(rts))
                       or private.rt_scopes() && rts
    when 'blocks' then exists (select 1 from public.units u where u.id = any(private.my_occupied_unit_ids()) and u.block_id = any(blocks))
    when 'roles'  then ((select auth.jwt()) -> 'roles') ?| (roles::text[])
  end
$$;
```

### 4.1 Contoh Policy (pola acuan)

```sql
alter table public.bills enable row level security;
alter table public.bills force row level security;

create policy bills_select on public.bills for select to authenticated using (
  estate_id = (select private.estate_id())
  and (
    unit_id = any((select private.my_unit_ids()))
    or (select private.has_any_role(array['bendahara','ketua_rw','super_admin']))
    or rt_id = any((select private.rt_scopes()))
  )
);
-- tidak ada policy insert/update/delete: hanya RPC security definer

-- grant tabel (setelah revoke default di migration pertama, lihat 04 §1)
grant select on public.bills to authenticated;
```

### 4.2 Pola RPC aman
```sql
create or replace function public.approve_payment(p_payment_id uuid, p_allocations jsonb default null)
returns public.receipts
language plpgsql security definer set search_path = '' as $$
declare v_pay public.payments; v_receipt public.receipts;
begin
  if not private.aal2() then raise exception 'auth.mfa_required' using errcode = 'P0001'; end if;
  select * into v_pay from public.payments where id = p_payment_id for update;
  if v_pay is null or v_pay.estate_id <> private.estate_id() then raise exception 'common.not_found' using errcode = 'P0001'; end if;
  if not private.has_role_fresh('bendahara') then raise exception 'common.forbidden' using errcode = '42501'; end if;
  if v_pay.status <> 'pending' then raise exception 'billing.payment_not_pending' using errcode = 'P0001'; end if;
  -- ... alokasi, update bills, unit_credits, receipts, cash_transactions, notifikasi (lihat 07-api-backend)
  return v_receipt;
end $$;
revoke execute on function public.approve_payment from public, anon;
grant execute on function public.approve_payment to authenticated;
```
Aturan: `security definer` + `set search_path = ''` + nama fully-qualified + cek `estate_id` + cek peran segar + `for update` pada baris yang diubah + `revoke … from public, anon`.

## 5. Enkripsi NIK & No. KK

**Tujuan:** bila tabel/backup bocor, NIK tidak terbaca; hanya Ketua RT terkait yang bisa membuka, dengan jejak audit.

- Kunci di **Supabase Vault**: `identity_encryption_key` (32 byte acak, base64) dan `identity_hmac_key` (32 byte). Dibuat sekali via SQL Editor oleh super_admin teknis: `select vault.create_secret(encode(gen_random_bytes(32),'base64'), 'identity_encryption_key');`
- Penyimpanan: `private.resident_identities (resident_id, nik_enc, nik_hash, is_active)` dan `private.household_identities` (lihat `04` §5a) — schema `private` tidak diekspos API; tabel `public` hanya menyimpan versi tersamar.
- Enkripsi: `extensions.pgp_sym_encrypt(nik, key, 'cipher-algo=aes256')` → `bytea`. (Catatan: pgsodium/TCE Supabase sudah *deprecated*; jangan dipakai.)
- Hash pencarian/uniknya: `encode(extensions.hmac(nik, hmac_key, 'sha256'), 'hex')`.
- Masking: `left(nik,4) || '••••••••' || right(nik,4)`.
- **Versi kunci & rotasi:** nama secret aktif = `identity_encryption_key` / `identity_hmac_key` + sufiks dari `app_config.identity_key_version` (kosong = tanpa sufiks); flag `app_config.identity_maintenance = true` membuat semua RPC identitas menolak dengan `identity.maintenance`; fungsi `private.reencrypt_identities(p_old_suffix, p_new_suffix)` mengenkripsi ulang. Prosedur: `docs/runbooks/rotasi-kunci.md`.

RPC:
```sql
-- Tulis (kepala KK untuk anggota KK-nya, atau Ketua RT untuk RT-nya). NIK null = hapus.
public.set_resident_identity(p_resident_id uuid, p_nik text) returns text  -- mengembalikan nik_masked
--   validasi ^[0-9]{16}$; cek kepemilikan; upsert private.resident_identities + residents.nik_masked; unique violation → 'residents.nik_duplicate'
public.set_household_kk_number(p_household_id uuid, p_kk text) returns text

-- Baca (HANYA Ketua RT dari RT resident, sesi aal2, alasan wajib)
-- Mengembalikan jsonb {ok: boolean, value?: text, error?: text} agar log gagal tetap commit tanpa rollback
public.reveal_resident_identity(p_resident_id uuid, p_reason_code text, p_reason_text text default null) returns jsonb
--   1) cek private.aal2()  2) cek private.is_rt_head_of_fresh(resident.rt_id)
--   3) rate limit: maks 30 reveal / jam / aktor  4) insert sensitive_access_logs (success true/false)
--   5) return {ok: true, value: pgp_sym_decrypt(...)} atau {ok: false, error: '...'}
public.reveal_household_kk_number(p_household_id uuid, p_reason_code text, p_reason_text text default null) returns jsonb
```
- Frontend menampilkan hasil reveal 60 detik (bisa diperpanjang), tidak menyimpannya di cache TanStack Query (`gcTime: 0`), tidak di-log, tidak dikirim ke Sentry.
- **Batas jaminan (jujur):** pemegang `service_role`/superuser database dapat membaca Vault dan mendekripsi. Mitigasi organisasi: maksimal 2 orang memegang akses dashboard Supabase production, MFA wajib pada akun Supabase, aktivitas dashboard dipantau.

## 6. Storage Policy

Semua bucket privat. Policy di `storage.objects` memakai path `{estate_id}/...` (segmen pertama) dan lookup tabel:

| Bucket | Baca | Tulis |
|---|---|---|
| payment-proofs | `exists (select 1 from public.payments p where p.id = segmen 3)` — RLS `payments` berlaku di dalamnya (pengirim, pemilik, penghuni sejak masuk, FIN). Sebelum `submit_payment`, pengunggah membaca miliknya via `owner_id = auth.uid()::text` | warga untuk unit sendiri (segmen 2 ∈ my_unit_ids), segmen 3 = `payment_id` yang dibuat klien (UUID), hanya `insert` |
| report-photos | sesuai akses laporan (lookup `reports.id` = segmen 2) | pelapor/pengurus |
| announcement-files | semua warga estate | penulis pengumuman |
| documents | sesuai `documents.access_level` (lookup `documents.id` = segmen 2, RLS `documents` berlaku; semua versi satu dokumen berada di folder yang sama sehingga versi lama mengikuti akses yang sama). Dokumen `restricted` tidak terbaca oleh peran di luar daftar, termasuk super_admin. Dokumen diarsipkan → berkas tidak terbaca. Lampiran kas di `{estate}/cash-tx/…` hanya BOARD. Pengunggah dapat membaca/menghapus berkasnya sendiri selama belum dipakai dokumen/versi (`private.document_file_in_use`) | sekretaris, super_admin, bendahara (aal2); RPC memverifikasi path `{estate}/{document_id}/{nama}.{ext}`, pemilik objek, MIME, dan ukuran |
| media | foto UMKM yang terpasang mengikuti akses usaha. Pemilik dapat melihat unggahannya yang belum terpasang. Media modul lain mengikuti akses entitas | pemilik entitas (UMKM, avatar) / pengurus (aset, kegiatan) |
| meeting-attachments | mengikuti akses rapat (`meeting_attachments`), berkas PDF atau gambar ≤ 10 MB | pembuat/sekretaris, path `{estate_id}/{event_id}/{uuid}.{ext}` |
| security-attendance | security pemilik + koordinator + super_admin | security |

Contoh:
```sql
create policy proofs_read on storage.objects for select to authenticated using (
  bucket_id = 'payment-proofs'
  and (storage.foldername(name))[1]::uuid = (select private.estate_id())
  and ( owner_id = (select auth.uid())::text
        or exists (select 1 from public.payments p
                   where p.id = (storage.foldername(name))[3]::uuid) )   -- RLS payments berlaku
);
```
- Validasi MIME di bucket (`allowed_mime_types`) + `file_size_limit`.
- Nama file selalu UUID baru (bukan nama asli) — nama asli disimpan di kolom bila perlu.

## 7. Kerahasiaan Voting

- `cast_vote(p_poll_id, p_option_ids uuid[])` — `security definer`:
  1. Cek poll `open` & dalam waktu, unit pemilih ∈ `poll_eligible_units`, pengguna berhak (kepala KK atau delegasi; mode `owner` → `unit_owners.user_id`).
  2. `insert into poll_voters` (PK `(poll_id, unit_id)` mencegah suara ganda).
  3. `insert into poll_ballots (poll_id, option_id)` untuk tiap opsi (validasi jumlah ≤ `max_choices`).
  4. Tidak menulis audit_logs untuk ballot; audit hanya "rumah X memilih di poll Y".
- `poll_ballots`: tanpa SELECT policy; `revoke all` dari `authenticated`, `anon`; hasil via `get_poll_results(p_poll_id)` yang hanya mengembalikan agregat dan **hanya** bila (`results_visibility='live'`) atau poll `closed`, dan **minimal 3 suara** masuk (mencegah dedukasi pada voting sangat kecil).
- **Batas jaminan:** pengurus & admin aplikasi tidak dapat menghubungkan pilihan dengan rumah. Pemegang akses superuser database secara teoretis dapat mencoba mengorelasikan urutan fisik baris (`ctid`) antara `poll_voters` dan `poll_ballots`. Mitigasi tambahan (wajib): ballots disisipkan **bukan langsung**, melainkan ke tabel antre `private.ballot_buffer` lalu job pg_cron tiap 10 menit memindahkan isi buffer ke `poll_ballots` dalam urutan acak (`order by random()`) dan menghapus buffer — memutus korelasi urutan & waktu. Hasil "live" menghitung `poll_ballots` + buffer secara agregat.

## 8. Keamanan Aplikasi (Frontend & Edge)

- **Peta GPS darurat** dimuat saat detail kejadian mengembalikan koordinat bagi akun tersebut. Leaflet meminta ubin dari `tile.openstreetmap.org`. Permintaan memuat indeks ubin dan origin aplikasi. Titik GPS digambar di perangkat.
- **CSP** (header Cloudflare Pages `_headers`):
  `default-src 'self'; script-src 'self' 'wasm-unsafe-eval' https://challenges.cloudflare.com; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https://*.supabase.co https://tile.openstreetmap.org; connect-src 'self' data: https://*.supabase.co wss://*.supabase.co https://fcmregistrations.googleapis.com https://firebaseinstallations.googleapis.com https://*.sentry.io https://challenges.cloudflare.com; frame-src blob: https:; object-src 'none'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'`
  `frame-src https:` ada untuk tayangan langsung CCTV (D57): alamat kamera diatur pengurus dan hanya HTTPS yang bisa disimpan. Bingkai dibuat hanya saat dialog "Lihat langsung" dibuka, dengan `sandbox="allow-scripts allow-same-origin allow-popups"` (tanpa `allow-top-navigation`, jadi halaman kamera tidak dapat mengalihkan aplikasi) dan `referrerpolicy="no-referrer"`. Kata sandi kamera tidak disimpan di alamat; alamat yang memuat `@`, spasi, atau `#` ditolak oleh database.
  `/player.html` (pemutar HLS CCTV, D58) punya kebijakan sendiri di `_headers` (`connect-src https:`, `media-src blob: https:`, `frame-ancestors 'self'`) dan kebijakan umum dicabut untuk halaman itu saja. Pemutar hanya dibuka dalam iframe `sandbox="allow-scripts"` (tanpa `allow-same-origin`: asal-usul buram, tanpa akses ke sesi dan penyimpanan aplikasi) dan menolak berjalan bila dibuka langsung. Verifikasi setelah deploy: `curl -sI <domain>/player.html` harus menampilkan tepat satu header `Content-Security-Policy`, yaitu milik pemutar.
  Generator PDF klien (`@react-pdf/renderer`) memakai mesin tata letak Yoga. `connect-src data:` mengizinkan pembacaan modul WASM yang tertanam di bundel, dan `script-src 'wasm-unsafe-eval'` mengizinkan kompilasi WebAssembly di peramban.
  Validasi Zod di frontend memakai parser tanpa kompilasi JavaScript (`jitless`).
- Header lain: `Strict-Transport-Security: max-age=31536000; includeSubDomains`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy: camera=(self), geolocation=(self), microphone=()`.
- Markdown: `react-markdown` + `rehype-sanitize` (schema default, tautan `rel="noopener noreferrer"` `target="_blank"`), tanpa HTML mentah.
- Tidak menyimpan token selain yang dikelola supabase-js (localStorage di web, `@capacitor/preferences` + Android Keystore-backed storage adapter di APK).
- Edge Functions: verifikasi JWT (default) kecuali fungsi publik (`visitor-pass-public`, `receipt-verify-public`, `payment-webhook`) yang memakai validasi token/signature sendiri + rate limit per IP (tabel `private.rate_limits` atau Upstash bila tersedia).
- Fungsi yang dipanggil cron/trigger memeriksa header `x-internal-secret` = `INTERNAL_FUNCTION_SECRET`.
- Dependabot/Renovate + `npm audit` di CI; secret scanning (gitleaks) di CI.
- APK: `android:allowBackup="false"`, `usesCleartextTraffic=false`, ProGuard/R8 aktif, Network Security Config default (tanpa user CA).

## 9. Kepatuhan UU PDP (UU No. 27 Tahun 2022)

| Kewajiban | Implementasi |
|---|---|
| Dasar pemrosesan & persetujuan | Layar persetujuan saat daftar (teks ringkas + tautan Kebijakan Privasi lengkap); simpan versi & waktu. Data anak diisi oleh kepala KK (orang tua/wali) — persetujuan kepala KK mencakup anggota keluarganya. |
| Minimisasi data | Tidak ada unggah KTP/KK; NIK & No. KK opsional; agama & pekerjaan opsional. |
| Transparansi | Halaman `/akun/privasi`: data apa yang disimpan, siapa yang bisa melihat, untuk apa, berapa lama (tabel retensi `04` §22). |
| Hak akses & portabilitas | Tombol "Unduh data saya" (JSON) dan "Unduh PDF" — Edge Function `export-my-data` memanggil RPC `export_my_data()`; berkas JSON dikirim langsung ke peramban dan tidak disimpan di server. Versi PDF dibuat **di peramban** dari JSON yang sama (`@react-pdf/renderer`, dimuat malas): tidak ada salinan di server, bagian tanpa data ditandai "Tidak ada data", ID teknis disembunyikan, dan pembangun PDF menolak kunci/angka 16 digit mentah sebagai pertahanan berlapis. NIK/No. KK tidak pernah disertakan (hanya versi tersamar), begitu pula pilihan voting (tidak pernah terhubung ke pemilih). Daftar perangkat login (label peramban + OS, tanpa IP/user agent mentah) ikut diekspor. **Batas 5 ekspor per pengguna per jam** (JSON dan PDF masing-masing memanggil fungsi sekali): dihitung dari `audit_logs(action='account.export')` di dalam RPC (kunci advisory per pengguna mencegah balapan); lewat batas → error `privacy_tools.export_rate_limited` dan Edge Function menjawab **HTTP 429** dengan `Retry-After`. |
| Hak koreksi | Kepala KK mengedit langsung; anggota meminta via kepala KK atau Ketua RT. |
| Hak hapus | "Hapus akun" = **soft delete** (D31): akun auth di-*ban* permanen dan email diganti alamat acak tak terpakai (`auth.admin.updateUserById`), sesi dicabut, `profiles` dianonimkan (`full_name='Pengguna dihapus'`, HP/avatar null, `anonymized_at`), `device_tokens` dihapus, resident milik sendiri dinonaktifkan + identitas di `private.resident_identities` dihapus. Baris `auth.users` **tidak** dihapus karena banyak FK riwayat (laporan, panic, voting, pembayaran) merujuknya. Nama pada kuitansi (`receipts.snapshot`) tetap untuk audit keuangan — dijelaskan di kebijakan. Pengguna harus memasukkan ulang kata sandi (diperiksa server) dan, bila memiliki faktor MFA, berada pada sesi aal2; Admin Sistem terakhir ditolak (`roles.last_super_admin`). Notifikasi dan preferensi pengguna dihapus, KK yang kehilangan semua anggota aktif ditutup (`moved_out`) dan nomor KK-nya dihapus, kartu tamu aktif dibatalkan. Snapshot `audit_logs` (retensi 5 tahun, append-only) tetap memuat nilai lama baris yang dianonimkan; hanya baris data hidup yang dianonimkan. |
| Keamanan | Dokumen ini. |
| Pejabat Pelindungan Data | Pengurus menunjuk satu orang (mis. sekretaris) sebagai kontak privasi; tercantum di Kebijakan Privasi. |
| Notifikasi kegagalan pelindungan | Prosedur: deteksi → super_admin + kontak privasi menilai → pemberitahuan tertulis ke warga terdampak **≤ 3×24 jam** (prosedur & templat: `docs/runbooks/insiden-data.md`). |
| Pengecekan bukti oleh AI (D46) | Fitur mati bawaan; hanya Super Admin yang menyalakannya. Gambar bukti (memuat nama dan nomor rekening) dikirim ke `ai.sumopod.com` lewat URL bertanda tangan 10 menit; diungkapkan di Kebijakan Privasi (§5). Kunci API per perumahan di Vault, dibaca hanya oleh `service_role` dan tidak pernah di tabel, audit, log, atau respons klien. Keluaran AI diperlakukan tidak tepercaya (skema divalidasi, ditampilkan sebagai teks); AI tidak memutuskan uang. |
| Lokasi data | Supabase region Singapura (transfer lintas negara: diungkapkan di kebijakan privasi; Singapura memiliki PDPA setara). |

## 10. Audit & Pemantauan
- `audit_logs` untuk perubahan baris sensitif (trigger), `sensitive_access_logs` untuk buka NIK.
- Halaman `/admin/audit` (super_admin, ketua_rw): filter aktor/tabel/aksi/tanggal, paginasi keyset, lewat RPC `list_audit_logs` (hanya nama kolom yang berubah, tanpa nilai). Panel peringatan anomali hanya untuk super_admin (`list_security_alerts`).
- Peringatan otomatis (notifikasi `security.alert` ke super_admin, cron `security_alerts` tiap 30 menit): > 10 reveal NIK/hari oleh satu aktor; ≥ 3 reveal gagal/hari; pembayaran transfer disetujui oleh akun yang sama dengan pengunggah; void transaksi > 3/hari; ≥ 3 alarm panic dibatalkan/hari oleh satu pengguna; **ekspor massal** (`bulk_export`: > 5 ekspor atau > 3.000 baris oleh satu aktor dalam sehari); **login dari perangkat baru** (`new_device`).
- **Ekspor massal.** Ekspor Excel/PDF dibuat di peramban, jadi klien melaporkan setiap unduhan lewat RPC `log_data_export(kind, row_count)` (kind: `residents_excel`, `finance_excel`, `finance_pdf`, `compliance_excel`, `compliance_pdf`, `attendance_excel`; hanya peran pengurus; tabel `data_export_logs` hanya terisi lewat RPC, tidak bisa diubah/dihapus, dibaca super_admin + aal2). Batasnya: pelaporan dilakukan klien dan dibuat *fail-open* (kegagalan log tidak menggagalkan unduhan), serta data tetap bisa dibaca langsung lewat API sesuai RLS. Log ini alat deteksi, bukan kontrol akses; kontrol aksesnya tetap RLS. Retensi log mengikuti audit (5 tahun): cron bulanan `log_retention` (`private.purge_old_logs`) menghapus baris `audit_logs` dan `data_export_logs` yang lebih tua dari 5 tahun; trigger anti-hapus hanya dinonaktifkan di dalam fungsi itu (satu transaksi) dan dicatat di `job_runs`.
- **Login perangkat baru.** Supabase Auth memiliki `auth.sessions`; trigger pada schema `auth` tidak bisa dibuat di proyek hosted, jadi cron `login_device_scan` (tiap 5 menit, `private.scan_login_devices()`) memindai sesi baru (kursor `private.login_device_scan_state`, tumpang tindih 2 menit, idempoten). Sidik perangkat = SHA-256 dari label kasar "peramban di OS" (mis. `Chrome di Windows`) yang dihitung dari `user_agent`; versi peramban tidak ikut sehingga pembaruan rutin tidak memicu alarm. IP dan user agent mentah **tidak pernah disalin** (tabel `private.login_devices` hanya memuat label, sidik, waktu pertama/terakhir terlihat; terhapus saat akun dianonimkan). Perangkat pertama sebuah akun dicatat diam-diam (`is_baseline`; sesi yang sudah ada saat fitur dipasang menjadi baseline). Sidik baru berikutnya pada akun ber-peran pengurus/security/super_admin menjadi baris alarm (`alert`) yang tampil di `list_security_alerts` (kind `new_device`, ke super_admin lewat `security_alerts`) dan memicu notifikasi ke pemilik akun: "Login baru dari perangkat {label}" (prioritas `high`, tautan `/akun/keamanan`). **Batas:** deteksi tertunda sampai 5 menit; sesi yang dibuat dan dihapus (logout) di antara dua pemindaian tidak terlihat; dua perangkat dengan peramban dan OS sama tidak dapat dibedakan; akun yang belum pernah login sejak fitur dipasang dianggap perangkat pertamanya sah; penyerang di jaringan sama dengan peramban sama tidak terdeteksi. Ini sinyal tambahan di atas MFA, bukan pengganti.

## 11. Checklist Keamanan per PR
- [ ] Tabel baru: RLS enabled (+force bila sensitif), policy sesuai §4, FK terindeks, test pgTAP akses per peran (termasuk lintas RT & lintas estate).
- [ ] RPC baru: `security definer`, `search_path=''`, cek estate + peran segar (jika sensitif), `revoke from public, anon`, test error.
- [ ] Tidak ada PII di log/Sentry/URL query string.
- [ ] Unggahan: bucket benar, path `{estate_id}/…`, validasi tipe & ukuran.
- [ ] Teks dari pengguna dirender aman.
- [ ] Tidak ada secret di kode klien.
