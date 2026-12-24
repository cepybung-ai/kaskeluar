# Build dan rilis APK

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
- **Keamanan nomor:** masuk hanya memakai nomor tanpa PIN atau OTP. Artinya siapa pun yang tahu nomor terdaftar bisa mengambil data lewat API. Jangan bagikan nomor akun ke orang lain. Untuk keamanan lebih, tambahkan PIN atau OTP di `akun.php`.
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
