<?php
declare(strict_types=1);

/**
 * KasKeluar - API akun nomor HP/WA.
 *
 * POST /akun.php  { "nomor": "0812...", "device_key": "<64 hex>" }
 *
 * Bila nomor belum ada, nomor disimpan dengan kunci perangkat pengirim.
 * Bila nomor sudah ada, server mengembalikan kunci perangkat yang tersimpan
 * agar HP baru dapat mengambil data lama. Tanpa verifikasi tambahan.
 */

require __DIR__ . '/db.php';

apply_cors();

$method = request_method();

if ($method === 'OPTIONS') {
    http_response_code(204);
    exit;
}

try {
    if ($method !== 'POST') {
        header('Allow: POST, OPTIONS');
        throw new ApiError(405, 'Metode tidak didukung. Gunakan POST.');
    }

    $body = read_json_body();

    $nomor = normalize_phone($body['nomor'] ?? null);
    $deviceKey = strtolower(trim((string) ($body['device_key'] ?? '')));
    if (!preg_match('/^[a-f0-9]{64}$/', $deviceKey)) {
        throw new ApiError(422, 'Kunci perangkat tidak valid.');
    }

    $pdo = db();

    // Nomor baru disimpan dengan kunci pengirim. Nomor lama tidak diubah.
    $insert = $pdo->prepare(
        'INSERT INTO akun (nomor, device_key, waktu_dibuat, waktu_diubah)
         VALUES (?, ?, UTC_TIMESTAMP(), UTC_TIMESTAMP())
         ON DUPLICATE KEY UPDATE nomor = nomor'
    );
    $insert->execute([$nomor, $deviceKey]);

    $select = $pdo->prepare('SELECT device_key FROM akun WHERE nomor = ?');
    $select->execute([$nomor]);
    $row = $select->fetch();

    if (!is_array($row) || !preg_match('/^[a-f0-9]{64}$/', (string) ($row['device_key'] ?? ''))) {
        throw new ApiError(500, 'Data akun tidak terbaca.');
    }

    $storedKey = (string) $row['device_key'];

    respond_json(200, [
        'ok' => true,
        'nomor' => $nomor,
        'device_key' => $storedKey,
        'pulih' => $storedKey !== $deviceKey,
        'server_time' => gmdate('c'),
    ]);
} catch (ApiError $e) {
    respond_json($e->status, ['ok' => false, 'error' => $e->getMessage()]);
} catch (Throwable $e) {
    error_log('KasKeluar akun.php error: ' . $e->getMessage());
    respond_json(500, ['ok' => false, 'error' => 'Terjadi kesalahan di server. Coba lagi nanti.']);
}
