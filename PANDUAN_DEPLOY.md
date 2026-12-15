# Panduan Instalasi & Deploy — Absensi Sekolah QR

Panduan langkah demi langkah untuk menyiapkan database Supabase, Edge Functions (manajemen akun & notifikasi WhatsApp), dan deploy aplikasi frontend PWA **Absensi Sekolah QR**.

---

## 1. Prasyarat
- **Akun Supabase** (https://supabase.com) beserta satu proyek baru.
- **Node.js 20+** dan **npm**.
- **Supabase CLI** (`npm install -g supabase` atau `npx supabase`).
- **Gateway WhatsApp** (pilih salah satu atau keduanya):
  - **Fonnte**: Token perangkat dari dasbor Fonnte.
  - **WhatsApp Cloud API Resmi (Meta)**: Access Token permanen, Phone Number ID, dan nama template pesan yang sudah disetujui di Meta Business Manager.

---

## 2. Pengaturan Database (`supabase/schema.sql`)
1. Buka **Supabase Dashboard** → pilih proyek Anda → menu **SQL Editor**.
2. Salin seluruh isi file `supabase/schema.sql` lalu tempel ke editor SQL.
3. Klik **Run** untuk mengeksekusi skema. Skrip bersifat idempoten dan akan membuat:
   - 17 tabel multi-tenant dengan `school_id`, indeks, dan trigger `updated_at`.
   - Kebijakan **Row Level Security (RLS)** yang mengisolasi data antar sekolah.
   - Fungsi RPC server-side (`process_gate_qr_scan`, `process_classroom_qr_scan`, `complete_first_password_change`).
   - Publikasi **Supabase Realtime** untuk Monitor Kelas Hijau/Merah.
   - Akun **Developer Bawaan**:
     - **Login**: `Admin@admin` (otomatis dipetakan ke `admin@admin.local` saat login)
     - **Kata Sandi Awal**: `Admin123`
     - *Catatan*: Saat login pertama kali, sistem mewajibkan penggantian kata sandi.

---

## 3. Deploy Edge Functions & Pengaturan Secret
Frontend hanya menggunakan `VITE_SUPABASE_URL` dan `VITE_SUPABASE_ANON_KEY`. Seluruh operasi istimewa (`SUPABASE_SERVICE_ROLE_KEY` & token WhatsApp) dijalankan aman di Edge Functions.

### A. Login & Hubungkan Proyek Supabase CLI
```bash
npx supabase login
npx supabase link --project-ref <ID_PROYEK_SUPABASE_ANDA>
```

### B. Atur Secret Edge Functions
Atur secret WhatsApp sesuai adapter yang digunakan (catatan: `SUPABASE_URL`, `SUPABASE_ANON_KEY`, dan `SUPABASE_SERVICE_ROLE_KEY` biasanya sudah disediakan otomatis oleh Supabase, namun pastikan tersedia):

```bash
# Untuk adapter Fonnte
npx supabase secrets set FONNTE_TOKEN="isi_token_fonnte_anda"

# Untuk adapter WhatsApp Cloud API Resmi (Meta)
npx supabase secrets set WA_CLOUD_ACCESS_TOKEN="isi_access_token_meta"
npx supabase secrets set WA_CLOUD_PHONE_NUMBER_ID="isi_phone_number_id"
npx supabase secrets set WA_CLOUD_TEMPLATE_NAME="notifikasi_absensi_siswa"
npx supabase secrets set WA_CLOUD_TEMPLATE_LANG="id"
```

### C. Deploy Kedua Edge Function
```bash
npx supabase functions deploy manage-accounts --no-verify-jwt
npx supabase functions deploy send-whatsapp-queue --no-verify-jwt
```
> Kedua fungsi memvalidasi token JWT pemanggil (`Authorization: Bearer <token>`) dan peran pengguna secara ketat di dalam kode masing-masing (`index.ts`).

### D. (Opsional) Jadwal Retry Otomatis Antrean WhatsApp
Jika ingin pengiriman ulang otomatis (maksimal 3 kali percobaan) berjalan periodik meski tidak ada aktivitas di browser, aktifkan ekstensi `pg_cron` dan `pg_net` di Supabase, lalu jadwalkan pemanggilan `POST` tiap 2 menit ke `https://<PROJECT_REF>.supabase.co/functions/v1/send-whatsapp-queue` dengan header `Authorization: Bearer <SUPABASE_SERVICE_ROLE_KEY>`.

---

## 4. Konfigurasi Frontend & Build Produksi
1. Salin file `.env.example` menjadi `.env`:
   ```bash
   cp .env.example .env
   ```
2. Isi variabel berikut dengan kredensial dari **Supabase Dashboard → Project Settings → API**:
   ```env
   VITE_SUPABASE_URL="https://xxxx.supabase.co"
   VITE_SUPABASE_ANON_KEY="eyJhbGciOi..."
   ```
   *(Jangan pernah menaruh `SERVICE_ROLE_KEY` atau token WhatsApp ke variabel `VITE_*`)*
3. Instal dependensi & jalankan uji lokal:
   ```bash
   npm install
   npm run lint
   npm run dev
   ```
4. Build untuk produksi (menghasilkan aplikasi SPA + Service Worker PWA di folder `dist/`):
   ```bash
   npm run build
   ```
5. Deploy folder `dist/` ke penyedia hosting statis HTTPS seperti **Vercel**, **Netlify**, atau **Cloudflare Pages** (HTTPS wajib agar kamera QR scanner, GPS lokasi kelas, dan instalasi PWA berfungsi di Android/iOS). Tambahkan `VITE_SUPABASE_URL` dan `VITE_SUPABASE_ANON_KEY` pada Environment Variables di platform hosting Anda.

---

## 5. Alur Penggunaan Awal Setelah Deploy
1. **Login sebagai Developer** (`Admin@admin` / `Admin123`) → ganti kata sandi pertama kali.
2. Buka menu **Kelola Sekolah** → tambahkan sekolah pertama (atur Zona Waktu WIB/WITA/WIT, jam masuk, toleransi terlambat, jam pulang, serta koordinat & radius GPS sekolah).
3. Buka menu **Akun Kepala Sekolah** → daftarkan akun Kepala Sekolah untuk sekolah tersebut.
4. Buka menu **Koneksi WhatsApp** → pilih provider (`Fonnte` atau `WhatsApp Cloud API`), aktifkan notifikasi, dan sesuaikan template pesan.
5. **Login sebagai Kepala Sekolah** →
   - Tambahkan **Kelas**, **Mata Pelajaran**, **Tahun Ajaran**, dan **Hari Libur**.
   - Tambahkan atau **Impor Excel** data Guru dan Siswa (nomor `08xx` orang tua otomatis dinormalisasi ke `628xx`).
   - Buat **Jadwal Pelajaran** dan daftarkan akun **Guru** & **Petugas Scan Gerbang** di menu **Akun Guru & Petugas**.
   - Cetak kartu QR siswa/guru/ruangan ke PDF melalui menu **Kartu QR & Cetak PDF**.
6. **Operasional Harian**:
   - **Petugas Scan** membuka menu **Scanner Gerbang** di perangkat gerbang untuk memindai QR guru & siswa (otomatis mendeteksi terlambat, menolak scan ganda, menampilkan foto, dan mengantrekan WhatsApp orang tua siswa).
   - **Guru** memindai QR ruangan kelas saat jam pelajaran (tervalidasi jadwal & radius GPS), lalu menandai siswa Sakit/Izin/Alpa (lainnya otomatis Hadir).
   - **Kepala Sekolah** memantau status kelas Hijau/Merah/Abu-abu secara **Realtime** (mendukung mode layar penuh) serta mengekspor laporan harian/mingguan/bulanan/semester ke **Excel** atau **PDF**.
