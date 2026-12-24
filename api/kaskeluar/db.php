<?php
declare(strict_types=1);

/**
 * Kesalahan API yang aman ditampilkan ke aplikasi.
 */
final class ApiError extends RuntimeException
{
    public int $status;

    public function __construct(int $status, string $message)
    {
        parent::__construct($message);
        $this->status = $status;
    }
}

/**
 * Membaca config.php satu kali.
 */
function app_config(): array
{
    static $config = null;

    if ($config !== null) {
        return $config;
    }

    $file = __DIR__ . '/config.php';
    if (!is_file($file)) {
        throw new ApiError(500, 'config.php belum ada. Salin config.example.php menjadi config.php.');
    }

    $loaded = require $file;
    if (!is_array($loaded)) {
        throw new ApiError(500, 'Isi config.php tidak valid.');
    }

    foreach (['db_host', 'db_name', 'db_user', 'db_pass'] as $key) {
        if (!array_key_exists($key, $loaded)) {
            throw new ApiError(500, 'Konfigurasi database belum lengkap di config.php.');
        }
    }

    $config = $loaded;
    return $config;
}

/**
 * Koneksi PDO ke MySQL. Pesan kesalahan asli hanya ditulis ke log server.
 */
function db(): PDO
{
    static $pdo = null;

    if ($pdo instanceof PDO) {
        return $pdo;
    }

    $config = app_config();
    $dsn = 'mysql:host=' . $config['db_host']
        . ';dbname=' . $config['db_name']
        . ';charset=utf8mb4';

    try {
        $pdo = new PDO($dsn, (string) $config['db_user'], (string) $config['db_pass'], [
            PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
            PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
            PDO::ATTR_EMULATE_PREPARES => false,
        ]);
    } catch (Throwable $e) {
        error_log('KasKeluar DB error: ' . $e->getMessage());
        throw new ApiError(500, 'Koneksi database gagal. Periksa config.php di server.');
    }

    return $pdo;
}

/**
 * Header CORS. Origin hanya dibatasi bila config mengatur daftar origin.
 */
function apply_cors(): void
{
    try {
        $config = app_config();
        $allowed = $config['allowed_origins'] ?? ['*'];
    } catch (Throwable $e) {
        $allowed = ['*'];
    }

    $origin = (string) ($_SERVER['HTTP_ORIGIN'] ?? '');

    if (in_array('*', $allowed, true)) {
        header('Access-Control-Allow-Origin: *');
    } elseif ($origin !== '' && in_array($origin, $allowed, true)) {
        header('Access-Control-Allow-Origin: ' . $origin);
        header('Vary: Origin');
    }

    header('Access-Control-Allow-Methods: GET, POST, OPTIONS');
    header('Access-Control-Allow-Headers: Content-Type, X-Device-Key');
    header('Access-Control-Max-Age: 86400');
}

/**
 * Mengirim balasan JSON lalu menghentikan skrip.
 */
function respond_json(int $status, array $data): void
{
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store');
    echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

/**
 * Metode HTTP saat ini.
 */
function request_method(): string
{
    return strtoupper((string) ($_SERVER['REQUEST_METHOD'] ?? 'GET'));
}

/**
 * Kunci perangkat dari header X-Device-Key. Format: 64 karakter heksadesimal.
 */
function require_device_key(): string
{
    $key = strtolower(trim((string) ($_SERVER['HTTP_X_DEVICE_KEY'] ?? '')));

    if (!preg_match('/^[a-f0-9]{64}$/', $key)) {
        throw new ApiError(401, 'Header X-Device-Key tidak ada atau tidak valid.');
    }

    return $key;
}

/**
 * Nomor HP/WA menjadi angka internasional, misalnya 0812-3456-7890 menjadi 6281234567890.
 */
function normalize_phone(mixed $value): string
{
    $digits = preg_replace('/\D+/', '', (string) $value) ?? '';

    if ($digits === '') {
        throw new ApiError(422, 'Nomor HP/WA wajib diisi.');
    }

    if ($digits[0] === '0') {
        $digits = '62' . substr($digits, 1);
    } elseif ($digits[0] === '8') {
        $digits = '62' . $digits;
    }

    if (!preg_match('/^62\d{8,13}$/', $digits)) {
        throw new ApiError(422, 'Nomor HP/WA tidak valid. Contoh: 0812-3456-7890.');
    }

    return $digits;
}

/**
 * Membaca body JSON dan memastikan hasilnya array.
 */
function read_json_body(): array
{
    $raw = file_get_contents('php://input');

    if ($raw === false || trim($raw) === '') {
        throw new ApiError(400, 'Body JSON kosong.');
    }

    if (strlen($raw) > 2000000) {
        throw new ApiError(413, 'Body terlalu besar. Kirim data dalam beberapa bagian.');
    }

    try {
        $data = json_decode($raw, true, 512, JSON_THROW_ON_ERROR);
    } catch (JsonException $e) {
        throw new ApiError(400, 'JSON tidak valid.');
    }

    if (!is_array($data)) {
        throw new ApiError(400, 'Body JSON harus berupa objek.');
    }

    return $data;
}

/**
 * Panjang teks aman untuk UTF-8.
 */
function text_length(string $value): int
{
    return function_exists('mb_strlen') ? mb_strlen($value, 'UTF-8') : strlen($value);
}

/**
 * Validasi UUID.
 */
function valid_uuid(mixed $value): bool
{
    return is_string($value)
        && preg_match('/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i', $value) === 1;
}

/**
 * Validasi tanggal YYYY-MM-DD.
 */
function valid_date(mixed $value): bool
{
    if (!is_string($value) || preg_match('/^(\d{4})-(\d{2})-(\d{2})$/', $value, $m) !== 1) {
        return false;
    }

    return checkdate((int) $m[2], (int) $m[3], (int) $m[1]);
}

/**
 * Validasi waktu ISO 8601, lalu ubah ke UTC untuk DATETIME MySQL.
 */
function to_mysql_utc(mixed $value, string $label, int $index): string
{
    if (!is_string($value)
        || preg_match('/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,6})?(Z|[+-]\d{2}:\d{2})$/', $value) !== 1
    ) {
        throw new ApiError(422, $label . ' baris ' . ($index + 1) . ' tidak valid.');
    }

    try {
        $date = new DateTimeImmutable($value);
    } catch (Throwable $e) {
        throw new ApiError(422, $label . ' baris ' . ($index + 1) . ' tidak valid.');
    }

    return $date->setTimezone(new DateTimeZone('UTC'))->format('Y-m-d H:i:s');
}

/**
 * Validasi bilangan bulat positif atau nol.
 */
function to_non_negative_int(mixed $value, string $label, int $index, int $min = 0): int
{
    if (is_int($value)) {
        $number = $value;
    } elseif (is_string($value) && preg_match('/^\d+$/', $value) === 1) {
        $number = (int) $value;
    } else {
        throw new ApiError(422, $label . ' baris ' . ($index + 1) . ' harus bilangan bulat.');
    }

    if ($number < $min || $number > 1000000000000) {
        throw new ApiError(422, $label . ' baris ' . ($index + 1) . ' di luar batas.');
    }

    return $number;
}

/**
 * Validasi teks dengan batas panjang.
 */
function to_text(mixed $value, string $label, int $index, int $maxLength, bool $required = false): string
{
    if ($value === null) {
        $value = '';
    }

    if (!is_string($value)) {
        throw new ApiError(422, $label . ' baris ' . ($index + 1) . ' harus berupa teks.');
    }

    $text = trim($value);

    if ($required && $text === '') {
        throw new ApiError(422, $label . ' baris ' . ($index + 1) . ' wajib diisi.');
    }

    if (text_length($text) > $maxLength) {
        throw new ApiError(422, $label . ' baris ' . ($index + 1) . ' terlalu panjang.');
    }

    return $text;
}

/**
 * Validasi tanda dihapus (0 atau 1).
 */
function to_deleted_flag(mixed $value, string $label, int $index): int
{
    if ($value === null) {
        return 0;
    }

    if (is_bool($value)) {
        return $value ? 1 : 0;
    }

    if ($value === 0 || $value === 1 || $value === '0' || $value === '1') {
        return (int) $value;
    }

    throw new ApiError(422, $label . ' baris ' . ($index + 1) . ' harus 0 atau 1.');
}
