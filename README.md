# Servisia — Aplikasi Jasa Service Elektronik

Prototipe React, Tailwind CSS, Express.js, dan MySQL dengan pencarian teknisi berbasis lokasi. Frontend dan backend berada di folder terpisah dan dijalankan pada terminal terpisah.

## Prasyarat

- Node.js 20 atau lebih baru
- MySQL 8.0.16+ (mendukung SRID dan fungsi geospasial yang dipakai)
- Database `service_elektronik` dibuat dari dump yang diberikan

## Persiapan database

1. Buat database baru bernama `service_elektronik_app` di phpMyAdmin, lalu pilih database tersebut dan import `service_elektronik (1).sql`.
2. Jalankan `backend/database/migrations/001_add_admin_role.sql` untuk menambahkan role `admin`.
3. Jalankan `backend/database/seeds/001_service_categories.sql` untuk mengisi kategori awal.

Dump yang dilampirkan belum membuat database secara otomatis. Database `service_elektronik` yang sudah tersedia pada Laragon memiliki enum role, metode, dan status yang berbeda dari dump tersebut; karena itu aplikasi diarahkan ke database baru `service_elektronik_app` dan tidak mengubah database lama.

## Menjalankan backend

```powershell
cd backend
npm install
Copy-Item .env.example .env
```

Isi konfigurasi MySQL dan `JWT_SECRET` di `backend/.env`, kemudian jalankan:

```powershell
npm run dev
```

API berjalan pada `http://localhost:4000`. Buat akun administrator melalui terminal backend:

```powershell
npm run create-admin
```

Atur `ADMIN_NAME`, `ADMIN_EMAIL`, `ADMIN_PHONE`, dan `ADMIN_PASSWORD` di `backend/.env` sebelum menjalankan perintah tersebut. Kata sandi Admin minimum 12 karakter.

## Menjalankan frontend

Di terminal baru:

```powershell
cd frontend
npm install
Copy-Item .env.example .env
npm run dev
```

Buka URL yang ditampilkan Vite (default `http://localhost:5173`). Jika alamat API berbeda, sesuaikan `VITE_API_URL` pada `frontend/.env`.

## Alur fitur prototipe

- **Konsumen:** daftar/masuk, mencari teknisi menurut kategori dan lokasi, memilih lokasi lewat geolocation atau klik peta, membuat dan memantau pesanan, membatalkan pesanan yang menunggu, dan memberi ulasan setelah service selesai.
- **Teknisi:** daftar/masuk, mengatur profil, kategori, radius dan polygon layanan pada peta, serta menerima/menolak dan memperbarui status pesanan.
- **Admin:** ringkasan pengguna/pesanan, mengelola akun dan role, kategori layanan, serta memantau dan memperbarui pesanan.
- **Peta:** Leaflet + OpenStreetMap. Lokasi dilayani apabila berada di dalam radius **atau** polygon layanan teknisi.

## Catatan skema dan batasan

Skema mencakup relasi dan indeks spasial yang diperlukan bagi alur inti. Role Admin memerlukan migrasi ENUM di atas. Jadwal ketersediaan, tarif, pembayaran, chat, tracking langsung, notifikasi, upload foto, serta audit trail perubahan status belum tersedia dan tidak termasuk prototipe ini. Lokasi dipakai untuk pencarian/pemesanan, bukan tracking langsung.
