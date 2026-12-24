# KasKeluar — Catatan Kas Usaha

Aplikasi catatan pengeluaran usaha untuk satu orang. Aplikasi berjalan **offline-first** di HP Android (APK Capacitor) dan di browser. Saat online, data disinkronkan ke database MySQL di hosting **php.id** lewat API PHP.

- **Alamat API default:** `https://apps.co-id.id/api/kaskeluar`
- **Folder API di server:** `public_html/api/kaskeluar/`
- **Database:** disarankan database MySQL **baru** khusus KasKeluar di cPanel yang sama.
- **App ID Android:** `id.kaskeluar.app`

Aplikasi lain di `apps.co-id.id` tidak diubah. API diletakkan di subfolder sendiri dan memakai tabel serta database sendiri.

## Fitur

- **Beranda:** total pengeluaran hari ini, jumlah transaksi, pecahan tunai/transfer, ringkasan kategori "Uang Lari Ke Mana?", dan catatan terakhir. Ketuk catatan untuk mengubah atau menghapus.
- **Catat:** tanggal, **judul proyek / pekerjaan** (misalnya "Pengecoran masjid" atau "Bangun kelas"; ada saran dari proyek yang sudah pernah dipakai), kategori Belanja / Gaji & Kasbon / Operasional, pekerja + jenis Bayar Gaji / Ambil Kasbon untuk kategori gaji, keterangan, nominal, metode Tunai / Transfer. Kolom proyek boleh dikosongkan.

- **Nominal otomatis ribuan:** saat mengetik nominal (dan upah harian pekerja), angka diformat dengan titik ribuan, misalnya mengetik `1000` langsung menjadi `1.000`. Saat disimpan, titik dibuang dan yang tersimpan tetap angka murni.

- **Pembaruan aplikasi di HP:** saat aplikasi dibuka, aplikasi memeriksa `version.json` di server. Bila ada versi lebih baru, muncul banner dan dialog **Pembaruan Versi** berisi catatan rilis. Bila pengguna menekan **Perbarui Sekarang**, APK pembaruan diunduh lalu pemasang Android terbuka; pengguna cukup konfirmasi pasang di layar sistem dan data tetap aman. Tidak perlu mencari/mengunduh APK secara manual.
- **Pekerja & Kasbon:** daftar pekerja, tambah/ubah/hapus pekerja, sisa kasbon per pekerja, dan total sisa kasbon.
- **Laporan:** rekap per rentang tanggal, filter proyek, rekap **Total per Proyek**, **Download Excel** (CSV dengan pemisah `;` dan BOM UTF-8, bisa dibuka Excel), dan **Kirim WA** (opsional; teks laporan nyata lewat `wa.me` termasuk total per proyek, dikirim ke nomor WA tujuan yang diisi di Pengaturan).
- **Proyek:** setiap catatan pengeluaran dan setiap pembayaran gaji/kasbon punya kolom `proyek` (teks bebas, maksimal 150 karakter). Sisa kasbon tetap dihitung per pekerja, mencakup semua proyek, agar aturan kasbon tidak berubah.
- **Backup:** halaman Backup berisi tombol **Unduh Backup** (semua data di HP sebagai JSON) dan **Pulihkan dari Berkas Backup** untuk memindahkan data ke HP baru dari berkas backup JSON.
- **Nomor HP/WA pemilik data:** saat pertama dipasang, aplikasi meminta nomor HP/WA (misalnya `0812-3456-7890`). Nomor dipetakan ke kunci perangkat di server lewat `akun.php`. Di HP baru, masukkan nomor yang sama, lalu aplikasi otomatis memakai kunci lama dan mengambil data lama dari server. Tombol **Nanti saja, pakai tanpa nomor** tetap tersedia (butuh internet saat mengisi nomor nanti di Pengaturan).
- **Sinkron:** otomatis saat aplikasi dibuka, setelah menyimpan/menghapus data, saat internet kembali tersambung, dan lewat tombol sinkron. Data yang belum terkirim menjadi antrean dan dicoba lagi.
- **Pengaturan:** ikon gerigi di pojok kanan atas. Berisi **Nomor HP / WhatsApp pemilik data**, sakelar **Aktifkan Laporan WA (opsional)** beserta **Nomor WhatsApp tujuan**, dan kunci perangkat. Fitur Laporan WA nonaktif secara bawaan; tombol Laporan WA disembunyikan sampai fitur diaktifkan dan nomor tujuan diisi. Bila nomor tujuan belum ada, pengguna diminta mengisi nomor itu dulu. Sinkron ke server selalu aktif memakai alamat API bawaan; status sinkron ditampilkan di badge header dan di Pengaturan.
- **Tanpa layar masuk:** HP membuat kunci acak 64 karakter heksadesimal dan menyimpannya. Kunci dikirim ke server di header `X-Device-Key`.

### Aturan kasbon

Sisa kasbon dihitung per pekerja dari catatan aktif kategori Gaji & Kasbon, diurutkan menurut tanggal lalu waktu dibuat:

1. **Ambil Kasbon** menambah sisa kasbon.
2. **Bayar Gaji** mengurangi sisa kasbon, dan berhenti di **Rp 0** (tidak menjadi negatif).
3. Kelebihan bayar tidak disimpan sebagai saldo. Kasbon baru setelah lunas dihitung dari Rp 0 lagi.

## Struktur folder

```text
.
├── api/kaskeluar/          # API PHP untuk cPanel
│   ├── config.example.php  # contoh konfigurasi database (ikut GitHub)
│   ├── config.php          # kredensial asli (TIDAK ikut GitHub)
│   ├── db.php              # koneksi PDO, CORS, validasi
│   ├── akun.php            # endpoint nomor HP/WA -> kunci perangkat
│   ├── sync.php            # endpoint GET dan POST
│   └── version.json        # versi terbaru untuk pemberitahuan pembaruan APK
├── database.sql            # struktur tabel MySQL
├── src/                    # kode sumber aplikasi web
│   ├── main.js
│   ├── db.js               # IndexedDB + cadangan localStorage
│   ├── sync.js             # antrean, penggabungan data, cek versi aplikasi
│   ├── restore.js          # validasi dan penggabungan berkas backup JSON
│   ├── files.js            # unduh/bagikan berkas di web dan APK
│   └── format.js
├── www/                    # aplikasi siap jalan (juga dipakai Capacitor)
│   ├── index.html
│   ├── css/app.css
│   ├── js/app.js           # hasil bundel esbuild
│   └── vendor/             # Bootstrap 5.3.3 + Bootstrap Icons lokal
├── android/                # proyek Android Capacitor
│   └── app/src/main/java/id/kaskeluar/app/
│       ├── MainActivity.java
│       └── UpdaterPlugin.java  # unduh APK + buka pemasang Android
├── scripts/build.mjs       # build aset lokal + bundel JS
├── shots/                  # tangkapan layar (bukan bagian aplikasi)
├── capacitor.config.json
├── package.json
├── .gitignore
└── README.md
```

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

## 2. Jalankan aplikasi web

Aset Bootstrap dan hasil bundel sudah ada di `www/`, jadi aplikasi bisa langsung dibuka tanpa build. Untuk pengembangan:

```bash
npm install
npm run build
```

Lalu sajikan folder `www/`, misalnya:

```bash
npx serve www
```

- Alamat API tidak ditampilkan di aplikasi. Alamat default ada di `src/db.js` (`DEFAULT_API_BASE`); setelah mengubahnya, jalankan `npm run build`. Sinkron selalu aktif dan data tetap disimpan di HP lebih dulu.
- **Laporan WA** juga diatur lewat ikon gerigi: aktifkan fitur, isi nomor WhatsApp tujuan (misalnya `0812-3456-7890`, otomatis diubah menjadi `6281234567890`), lalu simpan.
- Kunci perangkat dibuat otomatis di HP. Kunci ini dikirim ke server bersama nomor HP/WA saat pertama daftar atau saat nomor diisi di Pengaturan.
- **Pindah HP:** pasang aplikasi di HP baru, masukkan nomor HP/WA yang sama, lalu data lama diambil dari server. Cara ini butuh kunci perangkat HP lama yang tersimpan di server dan internet saat mengisi nomor.
- **Keamanan nomor:** sesuai permintaan, masuk hanya memakai nomor tanpa PIN atau OTP. Artinya siapa pun yang tahu nomor terdaftar bisa mengambil data lewat API. Jangan bagikan nomor akun ke orang lain. Untuk keamanan lebih, tambahkan PIN atau OTP di `akun.php`.
- Jika data browser/APK dihapus dan nomor belum pernah diisi, HP akan membuat kunci baru dan data lama di server tetap terikat pada kunci lama. **Unduh backup atau isi nomor sebelum menghapus data aplikasi.**

## 3. Build APK Android

Prasyarat di komputer:

- **Node.js 22 atau lebih baru**
- **Android Studio versi terbaru** dengan **Android SDK Platform 36** dan JDK bawaan Android Studio
- Koneksi internet untuk mengunduh Gradle dan dependensi

Langkah:

```bash
npm install
npm run cap:sync      # build web lalu salin ke proyek Android
npm run android:open  # buka proyek di Android Studio
```

Di Android Studio:

1. Tunggu **Gradle Sync** selesai.
2. Pilih **Build → Build App Bundle(s) / APK(s) → Build APK(s)**.
3. APK debug ada di `android/app/build/outputs/apk/debug/app-debug.apk`.

Alternatif lewat terminal (pastikan `JAVA_HOME` dan `ANDROID_HOME` sudah diatur):

```bash
npm run android:build
# Di Windows: cd android && gradlew.bat assembleDebug
```

APK siap pasang untuk setiap rilis tersedia di halaman **Releases** GitHub. APK release harus ditandatangani dengan keystore yang sama untuk semua versi agar pembaruan dalam aplikasi bisa dipasang di atas versi lama (lihat bagian Pembaruan aplikasi di HP).

**Build otomatis lewat GitHub Actions:** workflow `.github/workflows/android.yml` membangun APK bertanda tangan setiap kali tag `vX.Y.Z` di-push (mis. `git tag v1.0.2 && git push origin v1.0.2`) dan mengunggahnya ke Release GitHub. Atur empat secret repo berikut di GitHub → Settings → Secrets and variables → Actions:

- `KEYSTORE_BASE64`: isi berkas keystore PKCS12 yang di-encode base64
- `KEYSTORE_PASSWORD`: kata sandi keystore
- `KEY_ALIAS`: alias kunci di keystore (mis. `kaskeluar`)
- `KEY_PASSWORD`: kata sandi kunci

Simpan berkas keystore dan kata sandinya di tempat aman di luar repo. Tanpa keystore yang sama, pengguna harus memasang ulang APK satu kali. Untuk memicu build tanpa rilis, jalankan workflow lewat tombol **Run workflow** di tab Actions.

Catatan Android:

- Nama aplikasi: **KasKeluar**; App ID: `id.kaskeluar.app`.
- Minimum Android 7.0 (API 24), target SDK 36.
- Izin `android.permission.INTERNET` sudah ada di `android/app/src/main/AndroidManifest.xml`.
- Setiap kali mengubah `src/` atau `www/`, jalankan `npm run cap:sync` sebelum build APK.
- Untuk APK rilis, gunakan **Build → Generate Signed App Bundle / APK** di Android Studio. Simpan berkas keystore baik-baik; berkas `*.jks`, `*.keystore`, `*.apk`, dan `*.aab` sudah diabaikan Git.
- Di APK, tombol Unduh Backup dan Download Excel menulis berkas ke folder Cache aplikasi lalu membuka menu **Bagikan/Simpan** Android (pilih Files, Drive, WhatsApp, dan lain-lain). Tombol WA (bila fitur Laporan WA diaktifkan di Pengaturan) membuka tautan `wa.me` ke nomor tujuan di browser/WhatsApp.
- Tombol **Pulihkan dari Berkas Backup** membuka pemilih berkas HP. Pilih berkas `backup-kaskeluar-YYYY-MM-DD.json`. Di APK, salin dulu berkas backup ke HP (misalnya dari Google Drive atau WhatsApp) sebelum memilihnya.

## 4. Pembaruan aplikasi di HP

Saat dibuka, aplikasi memeriksa `https://apps.co-id.id/api/kaskeluar/version.json` di latar belakang. Jika `version` lebih tinggi dari versi terpasang (`APP_VERSION` di `src/db.js`), muncul banner dan dialog **Pembaruan Versi** dengan isi `notes`.

- **APK Android:** tombol **Perbarui Sekarang** meminta konfirmasi, lalu plugin `UpdaterPlugin` mengunduh berkas dari `url` ke folder cache aplikasi dan membuka pemasang Android lewat `FileProvider`. Cukup konfirmasi pasang di layar sistem; data aplikasi tidak hilang. Pada pemakaian pertama Android mungkin meminta izin **Pasang aplikasi tidak dikenal** untuk KasKeluar; aktifkan izin itu lalu tekan **Perbarui Sekarang** lagi.
- **Browser:** tombol **Perbarui Sekarang** membuka tautan unduhan APK di tab baru.
- **Penting untuk rilis:** semua APK rilis harus ditandatangani dengan keystore yang sama agar pembaruan bisa dipasang di atas versi lama. Simpan keystore baik-baik (jangan diunggah ke repo). Untuk merilis versi baru:
  1. Naikkan `version`/`versionCode` di `android/app/build.gradle`, `package.json`, `APP_VERSION` di `src/db.js`, dan `api/kaskeluar/version.json`.
  2. Jalankan `npm run cap:sync` lalu build APK; unggah APK sebagai aset GitHub Release (mis. tag `v1.0.2`).
  3. Pastikan `url` di `version.json` menunjuk berkas APK rilis itu, lalu unggah `version.json` ke server.
  4. Pengguna dengan aplikasi terpasang akan melihat peringatan pembaruan saat membuka aplikasi.

## 5. Cara kerja sinkron dan data

- Semua data ditulis lebih dulu ke HP: **IndexedDB** (cadangan: `localStorage`).
- Setiap perubahan diberi `waktu_diubah` (UTC, ISO 8601) dan tanda lokal `synced: false`.
- Data dengan `synced: false` adalah antrean. Sinkron mengirim antrean per bagian (maksimal 400 baris per jenis data per permintaan), menandai terkirim, lalu mengambil semua data milik kunci dari server dan menggabungkannya. Bila data lokal masih lebih baru dan belum terkirim, data lokal dipertahankan.
- Sinkron berjalan saat aplikasi dibuka, setelah menyimpan/menghapus data, saat event `online`, dan saat tombol sinkron diketuk. Tidak ada polling realtime.
- Hapus data memakai tanda `dihapus = 1`, bukan hapus permanen, supaya ikut tersinkron.
- **Backup JSON** memuat semua baris dari HP, termasuk yang bertanda `dihapus = 1`. Kunci perangkat dan tanda `synced` tidak dimasukkan ke backup demi keamanan.
- **Pulihkan backup:** berkas JSON diperiksa dulu. Berkas harus buatan KasKeluar (`app: "KasKeluar"`, `format: "backup-json"`). Baris yang tidak valid atau dobel dilewati dan dihitung di pesan hasil. Baris dengan ID yang belum ada ditambah; baris dengan ID sama diganti bila `waktu_diubah` di backup lebih baru (bila sama, isi backup dipakai bila berbeda). Data di HP yang lebih baru tidak ditimpa. Baris terhapus (`dihapus = 1`) ikut dipulihkan apa adanya sehingga tetap tersembunyi, dan `tanggal` serta `waktu_dibuat` tidak diubah sehingga urutan kasbon tetap sama. Semua baris hasil pemulihan ditandai `synced: false` agar dikirim ke server milik HP baru saat online.
- Untuk banyak pengguna nanti: tambahkan akun dan layar masuk, lalu ikat baris-baris dengan `device_key` tertentu ke akun tersebut. Server sudah memisahkan data berdasarkan `device_key` di setiap query.

### Ringkasan API

```http
POST /akun.php
Content-Type: application/json

{ "nomor": "0812-3456-7890", "device_key": "<64 karakter heksadesimal>" }
```

- Nomor dirapikan ke format `62...`. Bila nomor belum ada, nomor disimpan dengan `device_key` pengirim. Bila nomor sudah ada, server mengembalikan `device_key` yang tersimpan dengan `"pulih": true` (bila berbeda dari pengirim).
- Aplikasi lalu mengganti kunci perangkatnya dengan kunci lama, menandai data lokal belum terkirim, dan menjalankan sinkron sehingga data lama masuk.

```http
GET /sync.php
X-Device-Key: <64 karakter heksadesimal>
```

Mengembalikan `pengeluaran`, `pekerja` (termasuk `dihapus = 1`), dan `server_time`.

```http
POST /sync.php
X-Device-Key: <64 karakter heksadesimal>
Content-Type: application/json

{
  "pengeluaran": [
    {
      "id": "uuid", "tanggal": "2026-12-24", "kategori": "belanja",
      "proyek": "Pengecoran masjid",
      "keterangan": "Semen 10 Sak", "nominal": 650000, "metode": "tunai",
      "pekerja_id": null, "jenis_gaji": null,
      "waktu_dibuat": "2026-12-24T01:00:00.000Z",
      "waktu_diubah": "2026-12-24T01:00:00.000Z", "dihapus": 0
    }
  ],
  "pekerja": []
}
```

- Maksimal 1000 baris per jenis data dalam satu permintaan. Aplikasi mengirim dalam bagian berisi 400 baris.
- Server memvalidasi UUID, tanggal, kategori, metode, nominal, pekerja, jenis gaji, waktu ISO 8601, dan panjang teks. Bila ada satu baris tidak valid, seluruh permintaan ditolak dengan pesan kesalahan.
- Untuk `(device_key, id)` yang sama, data dengan `waktu_diubah` lebih baru atau sama akan menggantikan data lama (last-write-wins).
- CORS mengizinkan header `Content-Type` dan `X-Device-Key`, serta metode `GET, POST, OPTIONS`. Atur daftar origin di `config.php` bila perlu.

## 6. Siapkan untuk GitHub

```bash
git add .
git commit -m "KasKeluar: aplikasi kas offline-first + API php.id + proyek Android"
git remote add origin https://github.com/USERNAME/kaskeluar.git
git push -u origin main
```

`.gitignore` mencegah `config.php`, `node_modules/`, hasil build Android, `local.properties`, dan berkas keystore ikut terunggah. `www/vendor/`, `www/js/app.js`, dan proyek `android/` ikut diunggah agar siap dibangun.

## Batasan versi ini

- Tanpa layar masuk dan tanpa kata sandi. Identitas pengguna adalah nomor HP/WA (lihat catatan keamanan di atas) dan kunci perangkat.
- Beberapa HP bisa memakai nomor yang sama, tetapi sinkron antrean bersifat last-write-wins per baris; perubahan bersamaan di dua HP bisa saling menimpa.
- Pemulihan data memakai nomor HP/WA (butuh internet) atau berkas backup JSON.
- Belum ada pengujian langsung ke server php.id dari lingkungan pembuatan proyek ini. Pengujian aplikasi web dilakukan di browser dengan server API tiruan.
