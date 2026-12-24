/**
 * Membaca berkas backup JSON dan menyiapkan baris untuk dipulihkan.
 * Baris yang tidak valid dilewati dan dihitung, supaya data lama tetap aman.
 */

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const ISO_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,6})?(Z|[+-]\d{2}:\d{2})$/;
const MAX_NOMINAL = 1000000000000;

function validDate(value) {
  if (typeof value !== 'string') return false;
  const match = DATE_RE.exec(value);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

function validIso(value) {
  return typeof value === 'string' && ISO_RE.test(value) && Number.isFinite(Date.parse(value));
}

function validNominal(value, allowZero) {
  const number = typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : value;
  if (typeof number !== 'number' || !Number.isInteger(number)) return null;
  if (number < (allowZero ? 0 : 1) || number > MAX_NOMINAL) return null;
  return number;
}

function validText(value, maxLength, required = false) {
  if (value === null || value === undefined) value = '';
  if (typeof value !== 'string') return null;
  const text = value.trim();
  if (required && !text) return null;
  if (text.length > maxLength) return null;
  return text;
}

function validDeleted(value) {
  if (value === null || value === undefined) return 0;
  if (value === true || value === 1 || value === '1') return 1;
  if (value === false || value === 0 || value === '0') return 0;
  return null;
}

/** Baris pengeluaran yang valid, siap disimpan dengan synced: false. */
function sanitizeExpense(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  if (typeof raw.id !== 'string' || !UUID_RE.test(raw.id)) return null;
  if (!validDate(raw.tanggal)) return null;
  if (!['belanja', 'gaji', 'ops'].includes(raw.kategori)) return null;
  if (raw.metode !== 'tunai' && raw.metode !== 'transfer') return null;

  const keterangan = validText(raw.keterangan, 500);
  if (keterangan === null) return null;

  // Backup versi lama belum punya kolom proyek.
  const proyek = validText(raw.proyek ?? '', 150);
  if (proyek === null) return null;

  const nominal = validNominal(raw.nominal, false);
  if (nominal === null) return null;

  const dihapus = validDeleted(raw.dihapus);
  if (dihapus === null) return null;

  if (!validIso(raw.waktu_dibuat) || !validIso(raw.waktu_diubah)) return null;

  let pekerjaId = null;
  let jenisGaji = null;

  if (raw.kategori === 'gaji') {
    if (typeof raw.pekerja_id !== 'string' || !UUID_RE.test(raw.pekerja_id)) return null;
    if (raw.jenis_gaji !== 'gaji' && raw.jenis_gaji !== 'kasbon') return null;
    pekerjaId = raw.pekerja_id;
    jenisGaji = raw.jenis_gaji;
  }

  return {
    id: raw.id,
    tanggal: raw.tanggal,
    kategori: raw.kategori,
    proyek,
    keterangan,
    nominal,
    metode: raw.metode,
    pekerja_id: pekerjaId,
    jenis_gaji: jenisGaji,
    waktu_dibuat: raw.waktu_dibuat,
    waktu_diubah: raw.waktu_diubah,
    dihapus,
    synced: false,
  };
}

/** Baris pekerja yang valid, siap disimpan dengan synced: false. */
function sanitizeWorker(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  if (typeof raw.id !== 'string' || !UUID_RE.test(raw.id)) return null;

  const nama = validText(raw.nama, 150, true);
  if (nama === null) return null;

  const jabatan = validText(raw.jabatan, 150);
  if (jabatan === null) return null;

  const upah = validNominal(raw.upah_harian ?? 0, true);
  if (upah === null) return null;

  const dihapus = validDeleted(raw.dihapus);
  if (dihapus === null) return null;

  if (!validIso(raw.waktu_diubah)) return null;

  return {
    id: raw.id,
    nama,
    jabatan,
    upah_harian: upah,
    waktu_diubah: raw.waktu_diubah,
    dihapus,
    synced: false,
  };
}

/**
 * Baca teks berkas backup. Hasil: { ok: true, pengeluaran, pekerja, tidakValid }
 * atau { ok: false, message }.
 */
export function parseBackup(text) {
  let data;
  try {
    data = JSON.parse(text);
  } catch (error) {
    return { ok: false, message: 'Berkas tidak bisa dibaca. Pastikan berkas berformat JSON.' };
  }

  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    return { ok: false, message: 'Isi berkas bukan backup KasKeluar.' };
  }

  if (data.app !== 'KasKeluar' || data.format !== 'backup-json') {
    return { ok: false, message: 'Berkas ini bukan backup KasKeluar.' };
  }

  if (!Array.isArray(data.pengeluaran) || !Array.isArray(data.pekerja)) {
    return { ok: false, message: 'Isi backup tidak lengkap. Data pengeluaran atau pekerja tidak ditemukan.' };
  }

  let tidakValid = 0;
  const pengeluaran = [];
  const pekerja = [];
  const seenExpense = new Set();
  const seenWorker = new Set();

  for (const raw of data.pengeluaran) {
    const row = sanitizeExpense(raw);
    if (!row || seenExpense.has(row.id)) {
      tidakValid += 1;
      continue;
    }
    seenExpense.add(row.id);
    pengeluaran.push(row);
  }

  for (const raw of data.pekerja) {
    const row = sanitizeWorker(raw);
    if (!row || seenWorker.has(row.id)) {
      tidakValid += 1;
      continue;
    }
    seenWorker.add(row.id);
    pekerja.push(row);
  }

  if (tidakValid === 0 && pengeluaran.length === 0 && pekerja.length === 0) {
    return { ok: false, message: 'Backup ini tidak berisi data pengeluaran atau pekerja.' };
  }

  return { ok: true, pengeluaran, pekerja, tidakValid };
}

function sameRow(a, b) {
  // Tanda synced hanya milik data lokal, bukan isi backup.
  const keys = Object.keys(b).filter((key) => key !== 'synced');
  return keys.every((key) => a[key] === b[key]);
}

/**
 * Gabungkan baris backup dengan baris lokal.
 * - ID belum ada: tambah.
 * - ID sudah ada: pakai yang waktu_diubah-nya lebih baru (bila sama, isi backup dipakai bila berbeda).
 * - Baris lokal yang lebih baru dibiarkan, tidak dihitung.
 */
export function mergeBackupRows(localRows, backupRows) {
  const localMap = new Map(localRows.map((row) => [row.id, row]));
  const toPut = [];
  let added = 0;
  let updated = 0;
  let unchanged = 0;
  let keptLocal = 0;

  for (const row of backupRows) {
    const local = localMap.get(row.id);

    if (!local) {
      toPut.push(row);
      added += 1;
      continue;
    }

    const localTime = Date.parse(local.waktu_diubah) || 0;
    const backupTime = Date.parse(row.waktu_diubah) || 0;

    if (backupTime > localTime) {
      toPut.push(row);
      updated += 1;
    } else if (backupTime < localTime) {
      keptLocal += 1;
    } else if (sameRow(local, row)) {
      unchanged += 1;
    } else {
      toPut.push(row);
      updated += 1;
    }
  }

  return { toPut, added, updated, unchanged, keptLocal };
}
