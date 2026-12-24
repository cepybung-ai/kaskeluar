# Sinkron dan API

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
