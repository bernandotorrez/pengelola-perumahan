# 06 — Alur Sistem Mobile

Dokumen induk: [`docs/06-alur-sistem.md`](../docs/06-alur-sistem.md) (state machine tagihan, pembayaran, panic, tamu, dll. tidak berubah). Di sini hanya alur yang khas perangkat.

## 1. Start aplikasi, cek versi & pemeliharaan

```mermaid
flowchart TD
  A[Aplikasi dibuka] --> B[Firebase.initializeApp + buat 4 kanal notifikasi]
  B --> C[GET edge /v1/app/config<br/>timeout 3 s]
  C -->|gagal / timeout| E
  C -->|versionCode < min| U[Layar Perbarui Aplikasi<br/>tombol Play Store + nomor pos darurat]
  C -->|maintenance != null| M[Layar Pemeliharaan<br/>tombol Darurat tetap ada]
  C -->|ok| E{Sesi tersimpan?}
  E -->|tidak| L[Layar Masuk]
  E -->|ya| F[refreshSession]
  F -->|gagal 401| L
  F --> G{klaim estate_inactive?}
  G -->|ya| X[Layar Perumahan Nonaktif]
  G -->|tidak| H{peran pengurus & faktor TOTP & aal1?}
  H -->|ya| V[Layar Kode MFA]
  H -->|tidak| R[Daftarkan token FCM<br/>register_device_token]
  V --> R
  R --> S{peran security/koordinator<br/>& onboarding alarm belum selesai?}
  S -->|ya| O[Onboarding alarm security]
  S -->|tidak| HOME[Beranda sesuai peran]
  O --> HOME
```

## 2. Masuk & perumahan

```mermaid
sequenceDiagram
  participant U as Pengguna
  participant A as Aplikasi
  participant SA as Supabase Auth
  participant DB as Postgres (RPC)
  U->>A: email + kata sandi
  A->>SA: signInWithPassword
  SA-->>A: sesi (JWT berisi estate_id, roles, rt_scopes)
  alt akun belum punya estate_id (warga baru)
    A->>U: Layar "Masukkan kode rumah"
    U->>A: kode
    A->>DB: Edge Function invite-redeem {code}
    DB-->>A: unit, RT
    A->>SA: refreshSession (klaim baru)
  end
  A->>DB: get_my_estate_slug() → get_estate_public(slug)
  DB-->>A: nama perumahan, is_active
  A->>DB: get_page_access_overrides() (bila pengurus)
  A->>U: Beranda + nama perumahan di bilah atas
```

## 3. Registrasi token & penerimaan push

```mermaid
sequenceDiagram
  participant A as Aplikasi
  participant FM as firebase_messaging
  participant DB as Supabase RPC
  participant CRON as pg_cron
  participant EF as Edge Fn send-push
  participant FCM as FCM
  participant OS as Android
  A->>FM: requestPermission (setelah layar penjelasan)
  A->>FM: getToken()
  A->>DB: register_device_token(token, 'android', '1.2.0+12')
  FM-->>A: onTokenRefresh → register_device_token lagi
  Note over DB: RPC/trigger membuat baris notifications (push_requested)
  CRON->>EF: tiap menit (push_dispatch)
  EF->>FCM: pesan per token, android.notification.channel_id
  FCM->>OS: kirim
  alt aplikasi tertutup / latar belakang
    OS->>OS: tampilkan di kanal (bunyi + getar pola kanal)
  else aplikasi di depan
    OS->>A: onMessage
    A->>OS: flutter_local_notifications.show(kanal sama) → bunyi + getar
    A->>A: lonceng +1 (juga lewat Realtime)
  end
  OS->>A: pengguna menyentuh notifikasi
  A->>A: go_router.go(data.link)
  A->>DB: mark_notification_read(notification_id)
```

## 4. Panic: kirim (warga) & alarm (security)

```mermaid
sequenceDiagram
  participant W as HP warga
  participant DB as Supabase
  participant PD as send-push (Edge Fn)
  participant FCM as FCM
  participant S as HP security (terkunci, app mati)
  W->>W: tahan 3 s (getar tiap detik) / ketuk + konfirmasi
  W->>DB: trigger_panic(lat,lng, client_request_id)
  DB-->>W: {id, cancel_window_ends_at, security_phone}
  W->>W: layar status + Realtime panic:{estate_id}
  DB->>PD: notifications(panic, critical) + request_push_dispatch (pg_net)
  PD->>FCM: data-only, priority HIGH, ttl 120s, type=panic
  FCM->>S: data message
  S->>S: background handler (isolate Dart)<br/>show(panic_v1, fullScreenIntent, FLAG_INSISTENT, USAGE_ALARM)
  S->>S: layar penuh + sirene + getar berulang
  S->>DB: mark_panic_seen(id) saat dibuka
  S->>DB: acknowledge_panic(id) — "Saya menuju lokasi"
  DB-->>W: Realtime: status ditangani oleh Pak Joko
  S->>S: batalkan notifikasi alarm (berhenti bunyi & getar)
  Note over DB,PD: T+10 s tanpa batal → seluruh perumahan (D44), T+60 s eskalasi (cron panic_watchdog)
```

Pembatalan oleh pengirim → `cancel_panic` → notifikasi `panic.cancelled` (kanal `security_v1`, bukan alarm) dan aplikasi penerima membatalkan notifikasi alarm dengan ID kejadian yang sama.

## 5. Tamu: izin dari notifikasi

```mermaid
sequenceDiagram
  participant SEC as HP security
  participant DB as Supabase
  participant H as HP tuan rumah
  SEC->>DB: visitor_walk_in / visitor_courier
  DB->>H: notifikasi visitor.awaiting (kanal security_v1, aksi Izinkan/Tolak)
  H->>H: tombol aksi di notifikasi (tanpa membuka aplikasi penuh)
  H->>DB: visitor_host_decide(log_id, 'allow'|'deny')
  DB-->>SEC: Realtime visitors:{estate_id} → status berubah
```

Aksi notifikasi memanggil RPC dari isolate latar belakang dengan sesi tersimpan; bila sesi kedaluwarsa, aksi membuka aplikasi ke `/tamu/{id}`.

## 6. Bayar IPL dengan bukti foto

```mermaid
flowchart TD
  A[Pilih tagihan] --> B[get_bill_destinations: rekening sesuai jenis tagihan D66]
  B --> C[Salin nomor rekening — getar ringan]
  C --> D[Ambil foto / pilih galeri]
  D --> E[Kompres ≤ 1600 px, ≤ 5 MB]
  E --> F[Unggah ke payment-proofs/{estate}/{unit}/{payment}/uuid.jpg]
  F --> G[submit_payment dengan p_client_request_id]
  G -->|sukses| H[Status Menunggu verifikasi]
  G -->|gagal jaringan| I[Coba lagi dengan client_request_id yang sama]
```

## 7. Onboarding alarm security

```mermaid
flowchart TD
  A[Akun punya peran security/koordinator] --> B[Izin notifikasi]
  B --> C{Android 14+ & !canUseFullScreenIntent}
  C -->|ya| D[Arahkan ke Setelan layar penuh]
  C -->|tidak| E
  D --> E[Minta pengecualian optimasi baterai + panduan merek HP]
  E --> F[Opsional: akses Jangan Ganggu]
  F --> G[POST /v1/push/test channel=panic]
  G --> H{Petugas: alarm terdengar & terasa?}
  H -->|ya| I[Tandai selesai di perangkat]
  H -->|tidak| J[Tampilkan langkah perbaikan per merek + ulangi]
```
