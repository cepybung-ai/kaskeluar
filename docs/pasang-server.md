# Pasang server

## 1. Pasang server di cPanel php.id

> **Penting:** buat **database baru** untuk KasKeluar, misalnya `user_kaskeluar`. Jangan memakai database aplikasi lain agar tabel `pengeluaran` dan `pekerja` tidak bentrok.

1. **Buat database dan user**
   - Masuk cPanel php.id → **MySQL Databases**.
   - Buat database baru, misalnya `user_kaskeluar`.
   - Buat user database dengan kata sandi kuat.
   - Tambahkan user ke database → pilih **ALL PRIVILEGES**.
   - Catat: nama database, nama user, kata sandi, dan host (biasanya `localhost`).

2. **Buat tabel**
   - Buka **phpMyAdmin** → pilih database KasKeluar.
   - Buka tab **Import** → pilih berkas `database.sql` → **Go**.
   - Atau buka tab **SQL**, tempel isi `database.sql`, lalu jalankan.
   - Hasilnya: tabel `pengeluaran` dan `pekerja` dengan kunci utama gabungan `(device_key, id)`, serta tabel `akun` (nomor -> kunci perangkat). Tabel `pengeluaran` memuat kolom `proyek`.
   - Bila database sudah terpasang dari versi sebelumnya, jalankan sekali di tab SQL phpMyAdmin: `ALTER TABLE pengeluaran ADD COLUMN proyek VARCHAR(150) NOT NULL DEFAULT '' AFTER kategori;`.
   - Untuk tabel nomor, jalankan sekali di tab SQL phpMyAdmin:

   ```sql
   CREATE TABLE IF NOT EXISTS akun (
       nomor VARCHAR(20) NOT NULL,
       device_key CHAR(64) NOT NULL,
       waktu_dibuat DATETIME NOT NULL,
       waktu_diubah DATETIME NOT NULL,
       PRIMARY KEY (nomor),
       KEY idx_akun_device_key (device_key)
   ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
   ```

3. **Unggah API**
   - Lewat **File Manager** atau FTP, buat folder `public_html/api/kaskeluar/`.
   - Unggah `db.php`, `akun.php`, `sync.php`, `config.example.php`, dan `version.json` ke folder itu.
   - Jika `public_html/api` sudah ada untuk aplikasi lain, cukup tambahkan subfolder `kaskeluar` di dalamnya. Jangan hapus atau timpa isi folder lain.
   - URL akhir API: `https://apps.co-id.id/api/kaskeluar/sync.php`.

4. **Isi config.php di server**
   - Salin `config.example.php` menjadi `config.php` di folder yang sama.
   - Isi kredensial database dari langkah 1:

   ```php
   return [
       'db_host' => 'localhost',
       'db_name' => 'user_kaskeluar',
       'db_user' => 'user_kaskeluar',
       'db_pass' => 'KATA_SANDI_DATABASE',
       'allowed_origins' => ['*'],
   ];
   ```

   - `config.php` berisi rahasia dan sudah masuk `.gitignore`. Jangan pernah mengunggahnya ke GitHub.
   - Aplikasi HP tidak menyimpan kredensial database. Aplikasi hanya menghubungi URL API.

5. **Pastikan HTTPS dan versi PHP**
   - Aktifkan SSL (AutoSSL cPanel) dan pakai `https://apps.co-id.id`.
   - Pilih PHP **8.0 atau lebih baru** untuk folder/domain tersebut.

6. **Uji API**
   - Buka `https://apps.co-id.id/api/kaskeluar/sync.php` di browser. Balasan JSON `401` ("Header X-Device-Key tidak ada atau tidak valid") berarti API sudah jalan.
   - Untuk uji GET dengan kunci, salin **Kunci perangkat** dari ikon gerigi di aplikasi, lalu jalankan:

   ```bash
   curl -H "X-Device-Key: KUNCI_64_HEX" https://apps.co-id.id/api/kaskeluar/sync.php
   ```

   - Balasan yang benar: `{"ok":true,"pengeluaran":[...],"pekerja":[...],"server_time":"..."}`.

   - Cek pembaruan aplikasi: buka `https://apps.co-id.id/api/kaskeluar/version.json`. Isinya harus JSON dengan `version` (mis. `"1.0.2"`), `url` (tautan langsung berkas APK rilis), dan `notes` (catatan yang tampil di dialog pembaruan).

**Jika ada masalah:**

| Gejala | Periksa |
| --- | --- |
| 404 | Folder harus `public_html/api/kaskeluar/` dan nama berkas `sync.php`. |
| 401 | Header `X-Device-Key` harus 64 karakter heksadesimal. |
| 500 | Isi `config.php`; pastikan database, user, sandi, dan hak akses benar. |
| Gagal CORS di browser | `allowed_origins` di `config.php` harus memuat `'*'` atau origin aplikasi. |
| Tabel tidak ada | Jalankan `database.sql` pada database yang dipakai di `config.php`. |
