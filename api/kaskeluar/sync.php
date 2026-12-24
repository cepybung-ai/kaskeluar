<?php
declare(strict_types=1);

/**
 * KasKeluar - API sinkronisasi.
 *
 * GET  /sync.php  -> semua data milik X-Device-Key (termasuk yang dihapus = 1)
 * POST /sync.php  -> simpan / ubah batch data milik X-Device-Key
 *
 * Header wajib: X-Device-Key: <64 karakter heksadesimal>
 */

require __DIR__ . '/db.php';

apply_cors();

$method = request_method();

if ($method === 'OPTIONS') {
    http_response_code(204);
    exit;
}

try {
    if ($method === 'GET') {
        $deviceKey = require_device_key();
        $pdo = db();

        $expenseStmt = $pdo->prepare(
            "SELECT id, tanggal, kategori, proyek, keterangan, nominal, metode, pekerja_id, jenis_gaji,
                    DATE_FORMAT(waktu_dibuat, '%Y-%m-%dT%H:%i:%sZ') AS waktu_dibuat,
                    DATE_FORMAT(waktu_diubah, '%Y-%m-%dT%H:%i:%sZ') AS waktu_diubah,
                    dihapus
             FROM pengeluaran
             WHERE device_key = ?
             ORDER BY tanggal ASC, waktu_dibuat ASC, id ASC"
        );
        $expenseStmt->execute([$deviceKey]);
        $expenses = $expenseStmt->fetchAll();

        foreach ($expenses as &$row) {
            $row['nominal'] = (int) $row['nominal'];
            $row['dihapus'] = (int) $row['dihapus'];
            $row['pekerja_id'] = ($row['pekerja_id'] !== null && $row['pekerja_id'] !== '') ? $row['pekerja_id'] : null;
            $row['jenis_gaji'] = ($row['jenis_gaji'] !== null && $row['jenis_gaji'] !== '') ? $row['jenis_gaji'] : null;
        }
        unset($row);

        $workerStmt = $pdo->prepare(
            "SELECT id, nama, jabatan, upah_harian,
                    DATE_FORMAT(waktu_diubah, '%Y-%m-%dT%H:%i:%sZ') AS waktu_diubah,
                    dihapus
             FROM pekerja
             WHERE device_key = ?
             ORDER BY nama ASC, id ASC"
        );
        $workerStmt->execute([$deviceKey]);
        $workers = $workerStmt->fetchAll();

        foreach ($workers as &$row) {
            $row['upah_harian'] = (int) $row['upah_harian'];
            $row['dihapus'] = (int) $row['dihapus'];
        }
        unset($row);

        respond_json(200, [
            'ok' => true,
            'pengeluaran' => $expenses,
            'pekerja' => $workers,
            'server_time' => gmdate('c'),
        ]);
    }

    if ($method !== 'POST') {
        header('Allow: GET, POST, OPTIONS');
        throw new ApiError(405, 'Metode tidak didukung. Gunakan GET atau POST.');
    }

    $deviceKey = require_device_key();
    $body = read_json_body();
    $pdo = db();

    $rawExpenses = $body['pengeluaran'] ?? [];
    $rawWorkers = $body['pekerja'] ?? [];

    if (!is_array($rawExpenses) || !is_array($rawWorkers)) {
        throw new ApiError(422, 'Field pengeluaran dan pekerja harus berupa array.');
    }

    if (count($rawExpenses) > 1000 || count($rawWorkers) > 1000) {
        throw new ApiError(422, 'Maksimal 1000 baris per jenis data dalam satu permintaan.');
    }

    $expenses = [];
    foreach (array_values($rawExpenses) as $index => $item) {
        if (!is_array($item)) {
            throw new ApiError(422, 'Data pengeluaran baris ' . ($index + 1) . ' tidak valid.');
        }

        $label = 'Pengeluaran';
        $id = $item['id'] ?? null;
        if (!valid_uuid($id)) {
            throw new ApiError(422, $label . ' baris ' . ($index + 1) . ': id tidak valid.');
        }

        $tanggal = $item['tanggal'] ?? null;
        if (!valid_date($tanggal)) {
            throw new ApiError(422, $label . ' baris ' . ($index + 1) . ': tanggal tidak valid.');
        }

        $kategori = $item['kategori'] ?? null;
        if (!is_string($kategori) || !in_array($kategori, ['belanja', 'gaji', 'ops'], true)) {
            throw new ApiError(422, $label . ' baris ' . ($index + 1) . ': kategori tidak valid.');
        }

        $metode = $item['metode'] ?? null;
        if (!is_string($metode) || !in_array($metode, ['tunai', 'transfer'], true)) {
            throw new ApiError(422, $label . ' baris ' . ($index + 1) . ': metode tidak valid.');
        }

        $proyek = to_text($item['proyek'] ?? '', $label . ' proyek', $index, 150);
        $keterangan = to_text($item['keterangan'] ?? '', $label . ' keterangan', $index, 1000);
        $nominal = to_non_negative_int($item['nominal'] ?? null, $label . ' nominal', $index, 1);

        $pekerjaId = $item['pekerja_id'] ?? null;
        if ($pekerjaId === '') {
            $pekerjaId = null;
        }
        if ($pekerjaId !== null) {
            if (!valid_uuid($pekerjaId)) {
                throw new ApiError(422, $label . ' baris ' . ($index + 1) . ': pekerja_id tidak valid.');
            }
            $pekerjaId = strtolower((string) $pekerjaId);
        }

        $jenisGaji = $item['jenis_gaji'] ?? null;
        if ($jenisGaji === '') {
            $jenisGaji = null;
        }
        if ($jenisGaji !== null && (!is_string($jenisGaji) || !in_array($jenisGaji, ['gaji', 'kasbon'], true))) {
            throw new ApiError(422, $label . ' baris ' . ($index + 1) . ': jenis_gaji tidak valid.');
        }

        if ($kategori === 'gaji') {
            if ($pekerjaId === null || $jenisGaji === null) {
                throw new ApiError(422, $label . ' baris ' . ($index + 1) . ': pekerja dan jenis gaji wajib untuk kategori gaji.');
            }
        } else {
            $pekerjaId = null;
            $jenisGaji = null;
        }

        $expenses[] = [
            'id' => strtolower($id),
            'tanggal' => $tanggal,
            'kategori' => $kategori,
            'proyek' => $proyek,
            'keterangan' => $keterangan,
            'nominal' => $nominal,
            'metode' => $metode,
            'pekerja_id' => $pekerjaId,
            'jenis_gaji' => $jenisGaji,
            'waktu_dibuat' => to_mysql_utc($item['waktu_dibuat'] ?? null, $label . ' waktu_dibuat', $index),
            'waktu_diubah' => to_mysql_utc($item['waktu_diubah'] ?? null, $label . ' waktu_diubah', $index),
            'dihapus' => to_deleted_flag($item['dihapus'] ?? 0, $label . ' dihapus', $index),
        ];
    }

    $workers = [];
    foreach (array_values($rawWorkers) as $index => $item) {
        if (!is_array($item)) {
            throw new ApiError(422, 'Data pekerja baris ' . ($index + 1) . ' tidak valid.');
        }

        $label = 'Pekerja';
        $id = $item['id'] ?? null;
        if (!valid_uuid($id)) {
            throw new ApiError(422, $label . ' baris ' . ($index + 1) . ': id tidak valid.');
        }

        $workers[] = [
            'id' => strtolower($id),
            'nama' => to_text($item['nama'] ?? '', $label . ' nama', $index, 150, true),
            'jabatan' => to_text($item['jabatan'] ?? '', $label . ' jabatan', $index, 150),
            'upah_harian' => to_non_negative_int($item['upah_harian'] ?? null, $label . ' upah_harian', $index, 0),
            'waktu_diubah' => to_mysql_utc($item['waktu_diubah'] ?? null, $label . ' waktu_diubah', $index),
            'dihapus' => to_deleted_flag($item['dihapus'] ?? 0, $label . ' dihapus', $index),
        ];
    }

    $expenseSql = "INSERT INTO pengeluaran
        (device_key, id, tanggal, kategori, proyek, keterangan, nominal, metode, pekerja_id, jenis_gaji, waktu_dibuat, waktu_diubah, dihapus)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON DUPLICATE KEY UPDATE
            tanggal = IF(VALUES(waktu_diubah) >= waktu_diubah, VALUES(tanggal), tanggal),
            kategori = IF(VALUES(waktu_diubah) >= waktu_diubah, VALUES(kategori), kategori),
            proyek = IF(VALUES(waktu_diubah) >= waktu_diubah, VALUES(proyek), proyek),
            keterangan = IF(VALUES(waktu_diubah) >= waktu_diubah, VALUES(keterangan), keterangan),
            nominal = IF(VALUES(waktu_diubah) >= waktu_diubah, VALUES(nominal), nominal),
            metode = IF(VALUES(waktu_diubah) >= waktu_diubah, VALUES(metode), metode),
            pekerja_id = IF(VALUES(waktu_diubah) >= waktu_diubah, VALUES(pekerja_id), pekerja_id),
            jenis_gaji = IF(VALUES(waktu_diubah) >= waktu_diubah, VALUES(jenis_gaji), jenis_gaji),
            waktu_dibuat = IF(VALUES(waktu_diubah) >= waktu_diubah, VALUES(waktu_dibuat), waktu_dibuat),
            dihapus = IF(VALUES(waktu_diubah) >= waktu_diubah, VALUES(dihapus), dihapus),
            waktu_diubah = IF(VALUES(waktu_diubah) >= waktu_diubah, VALUES(waktu_diubah), waktu_diubah)";

    $workerSql = "INSERT INTO pekerja
        (device_key, id, nama, jabatan, upah_harian, waktu_diubah, dihapus)
        VALUES (?, ?, ?, ?, ?, ?, ?)
        ON DUPLICATE KEY UPDATE
            nama = IF(VALUES(waktu_diubah) >= waktu_diubah, VALUES(nama), nama),
            jabatan = IF(VALUES(waktu_diubah) >= waktu_diubah, VALUES(jabatan), jabatan),
            upah_harian = IF(VALUES(waktu_diubah) >= waktu_diubah, VALUES(upah_harian), upah_harian),
            dihapus = IF(VALUES(waktu_diubah) >= waktu_diubah, VALUES(dihapus), dihapus),
            waktu_diubah = IF(VALUES(waktu_diubah) >= waktu_diubah, VALUES(waktu_diubah), waktu_diubah)";

    $pdo->beginTransaction();

    try {
        $expenseStmt = $pdo->prepare($expenseSql);
        foreach ($expenses as $row) {
            $expenseStmt->execute([
                $deviceKey,
                $row['id'],
                $row['tanggal'],
                $row['kategori'],
                $row['proyek'],
                $row['keterangan'],
                $row['nominal'],
                $row['metode'],
                $row['pekerja_id'],
                $row['jenis_gaji'],
                $row['waktu_dibuat'],
                $row['waktu_diubah'],
                $row['dihapus'],
            ]);
        }

        $workerStmt = $pdo->prepare($workerSql);
        foreach ($workers as $row) {
            $workerStmt->execute([
                $deviceKey,
                $row['id'],
                $row['nama'],
                $row['jabatan'],
                $row['upah_harian'],
                $row['waktu_diubah'],
                $row['dihapus'],
            ]);
        }

        $pdo->commit();
    } catch (Throwable $e) {
        if ($pdo->inTransaction()) {
            $pdo->rollBack();
        }
        throw $e;
    }

    respond_json(200, [
        'ok' => true,
        'saved' => [
            'pengeluaran' => count($expenses),
            'pekerja' => count($workers),
        ],
        'server_time' => gmdate('c'),
    ]);
} catch (ApiError $e) {
    respond_json($e->status, ['ok' => false, 'error' => $e->getMessage()]);
} catch (Throwable $e) {
    error_log('KasKeluar sync.php error: ' . $e->getMessage());
    respond_json(500, ['ok' => false, 'error' => 'Terjadi kesalahan di server. Coba lagi nanti.']);
}
