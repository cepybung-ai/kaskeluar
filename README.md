# KasKeluar — Catatan Kas Usaha

Catat uang keluar usaha langsung dari HP, tetap jalan tanpa internet, dan tersinkron saat online.

**[Unduh APK versi 1.0.2](https://github.com/cepybung-ai/kaskeluar/releases/download/v1.0.2/KasKeluar-1.0.2.apk)** · Android 7.0 ke atas

| Beranda | Catat | Laporan |
| :---: | :---: | :---: |
| <img src="shots/beranda.png" width="240" alt="Halaman Beranda"> | <img src="shots/catat.png" width="240" alt="Form catat pengeluaran"> | <img src="shots/laporan.png" width="240" alt="Halaman laporan"> |

## Fitur

- Total pengeluaran harian, dipisah tunai dan transfer, per kategori.
- Kategori Belanja, Gaji/Kasbon, dan Operasional, bisa dikaitkan ke proyek.
- Daftar pekerja dan sisa kasbon.
- Laporan per tanggal dan proyek, ekspor CSV untuk Excel, kirim lewat WhatsApp (opsional).
- Backup dan pulihkan data lewat berkas JSON.

## Catatan keamanan

Pemulihan data lewat nomor HP **belum memakai PIN atau OTP**, jadi data di server belum aman dari orang yang tahu nomor Anda.

## Untuk pengembang

```bash
npm install
npm run build
npx serve www
```

- [Pasang server](docs/pasang-server.md)
- [Build dan rilis APK](docs/build-apk.md)
- [Sinkron dan API](docs/sinkron-dan-api.md)
