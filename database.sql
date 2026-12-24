-- KasKeluar - struktur database MySQL / MariaDB
-- Jalankan file ini di menu phpMyAdmin pada database yang dibuat di cPanel php.id.
-- Semua tabel memakai device_key sebagai pemilik data.
-- Tabel akun memetakan nomor HP/WA ke device_key agar HP baru bisa mengambil data lama.
--
-- Bila database sudah terpasang sebelum ada kolom proyek, jalankan sekali di phpMyAdmin:
-- ALTER TABLE pengeluaran ADD COLUMN proyek VARCHAR(150) NOT NULL DEFAULT '' AFTER kategori;
--
-- Bila database sudah terpasang sebelum ada tabel akun, jalankan sekali di phpMyAdmin:
-- CREATE TABLE IF NOT EXISTS akun (
--     nomor VARCHAR(20) NOT NULL,
--     device_key CHAR(64) NOT NULL,
--     waktu_dibuat DATETIME NOT NULL,
--     waktu_diubah DATETIME NOT NULL,
--     PRIMARY KEY (nomor),
--     KEY idx_akun_device_key (device_key)
-- ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS akun (
    nomor VARCHAR(20) NOT NULL,
    device_key CHAR(64) NOT NULL,
    waktu_dibuat DATETIME NOT NULL,
    waktu_diubah DATETIME NOT NULL,
    PRIMARY KEY (nomor),
    KEY idx_akun_device_key (device_key)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS pengeluaran (
    device_key CHAR(64) NOT NULL,
    id CHAR(36) NOT NULL,
    tanggal DATE NOT NULL,
    kategori ENUM('belanja', 'gaji', 'ops') NOT NULL,
    proyek VARCHAR(150) NOT NULL DEFAULT '',
    keterangan VARCHAR(1000) NOT NULL DEFAULT '',
    nominal BIGINT UNSIGNED NOT NULL DEFAULT 0,
    metode ENUM('tunai', 'transfer') NOT NULL,
    pekerja_id CHAR(36) NULL,
    jenis_gaji ENUM('gaji', 'kasbon') NULL,
    waktu_dibuat DATETIME NOT NULL,
    waktu_diubah DATETIME NOT NULL,
    dihapus TINYINT(1) NOT NULL DEFAULT 0,
    PRIMARY KEY (device_key, id),
    KEY idx_pengeluaran_device_tanggal (device_key, tanggal),
    KEY idx_pengeluaran_device_ubah (device_key, waktu_diubah)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS pekerja (
    device_key CHAR(64) NOT NULL,
    id CHAR(36) NOT NULL,
    nama VARCHAR(150) NOT NULL,
    jabatan VARCHAR(150) NOT NULL DEFAULT '',
    upah_harian BIGINT UNSIGNED NOT NULL DEFAULT 0,
    waktu_diubah DATETIME NOT NULL,
    dihapus TINYINT(1) NOT NULL DEFAULT 0,
    PRIMARY KEY (device_key, id),
    KEY idx_pekerja_device_ubah (device_key, waktu_diubah)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
