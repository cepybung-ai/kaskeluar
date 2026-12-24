<?php
declare(strict_types=1);

/**
 * Salin file ini menjadi config.php, lalu isi dengan data database dari cPanel php.id.
 * Jangan pernah membagikan config.php atau mengunggahnya ke GitHub.
 */
return [
    // Biasanya 'localhost' di hosting cPanel.
    'db_host' => 'localhost',
    'db_name' => 'NAMA_DATABASE_ANDA',
    'db_user' => 'NAMA_USER_DATABASE_ANDA',
    'db_pass' => 'KATA_SANDI_DATABASE_ANDA',

    // '*' mengizinkan aplikasi web dan APK memanggil API.
    // Bisa diganti daftar alamat, contoh: ['https://apps.co-id.id', 'https://localhost'].
    'allowed_origins' => ['*'],
];
