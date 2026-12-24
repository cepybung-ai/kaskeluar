/**
 * Penyimpanan lokal: IndexedDB, dengan cadangan localStorage bila IndexedDB tidak tersedia.
 */

const DB_NAME = 'kaskeluar_db';
const DB_VERSION = 1;
const STORES = ['pengeluaran', 'pekerja'];

const DEVICE_KEY_STORAGE = 'kaskeluar_device_key';
const API_BASE_STORAGE = 'kaskeluar_api_base';
const WA_ENABLED_STORAGE = 'kaskeluar_wa_aktif';
const WA_NUMBER_STORAGE = 'kaskeluar_wa_nomor';
const NOMOR_STORAGE = 'kaskeluar_nomor';
const NOMOR_GATE_STORAGE = 'kaskeluar_nomor_selesai';

export const DEFAULT_API_BASE = 'https://apps.co-id.id/api/kaskeluar';
export const APP_VERSION = '1.0.1';

let db = null;
let fallback = false;

function openIdb() {
  return new Promise((resolve, reject) => {
    if (!('indexedDB' in window)) {
      reject(new Error('IndexedDB tidak tersedia'));
      return;
    }

    let request;
    try {
      request = window.indexedDB.open(DB_NAME, DB_VERSION);
    } catch (error) {
      reject(error);
      return;
    }

    request.onupgradeneeded = () => {
      const database = request.result;
      for (const store of STORES) {
        if (!database.objectStoreNames.contains(store)) {
          database.createObjectStore(store, { keyPath: 'id' });
        }
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('Gagal membuka IndexedDB'));
    request.onblocked = () => reject(new Error('IndexedDB diblokir'));
  });
}

export async function initStore() {
  try {
    db = await openIdb();
    fallback = false;
  } catch (error) {
    console.warn('IndexedDB tidak tersedia. Data disimpan di localStorage.', error);
    db = null;
    fallback = true;
  }
}

function fallbackKey(store) {
  return `kaskeluar_fallback_${store}`;
}

function fallbackAll(store) {
  try {
    const parsed = JSON.parse(localStorage.getItem(fallbackKey(store)) || '[]');
    return Array.isArray(parsed) ? parsed : [];
  } catch (error) {
    return [];
  }
}

function fallbackSave(store, items) {
  localStorage.setItem(fallbackKey(store), JSON.stringify(items));
}

function idbRequest(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('IndexedDB error'));
  });
}

function idbDone(transaction) {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error || new Error('IndexedDB error'));
    transaction.onabort = () => reject(transaction.error || new Error('IndexedDB dibatalkan'));
  });
}

export async function getAll(store) {
  if (fallback || !db) return fallbackAll(store);

  const transaction = db.transaction(store, 'readonly');
  const result = await idbRequest(transaction.objectStore(store).getAll());
  return Array.isArray(result) ? result : [];
}

export async function putOne(store, item) {
  if (fallback || !db) {
    const items = fallbackAll(store);
    const index = items.findIndex((row) => row.id === item.id);
    if (index >= 0) items[index] = item;
    else items.push(item);
    fallbackSave(store, items);
    return;
  }

  const transaction = db.transaction(store, 'readwrite');
  transaction.objectStore(store).put(item);
  await idbDone(transaction);
}

export async function putMany(store, items) {
  if (!items.length) return;

  if (fallback || !db) {
    const rows = fallbackAll(store);
    const map = new Map(rows.map((row) => [row.id, row]));
    for (const item of items) map.set(item.id, item);
    fallbackSave(store, Array.from(map.values()));
    return;
  }

  const transaction = db.transaction(store, 'readwrite');
  const objectStore = transaction.objectStore(store);
  for (const item of items) objectStore.put(item);
  await idbDone(transaction);
}

/** UUID v4 untuk id baris. */
export function newId() {
  if (window.crypto && typeof window.crypto.randomUUID === 'function') {
    return window.crypto.randomUUID();
  }

  const bytes = new Uint8Array(16);
  if (window.crypto && typeof window.crypto.getRandomValues === 'function') {
    window.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i += 1) bytes[i] = Math.floor(Math.random() * 256);
  }
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;

  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/**
 * Kunci acak 64 karakter heksadesimal. Dibuat sekali di HP ini, tanpa layar masuk.
 */
export function getDeviceKey() {
  let key = localStorage.getItem(DEVICE_KEY_STORAGE);

  if (key && /^[a-f0-9]{64}$/.test(key)) return key;

  const bytes = new Uint8Array(32);
  if (window.crypto && typeof window.crypto.getRandomValues === 'function') {
    window.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i += 1) bytes[i] = Math.floor(Math.random() * 256);
  }
  key = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  localStorage.setItem(DEVICE_KEY_STORAGE, key);
  return key;
}

/** Ganti kunci perangkat, misalnya setelah mengambil alih akun nomor di HP baru. */
export function setDeviceKey(key) {
  const value = String(key ?? '');
  if (/^[a-f0-9]{64}$/.test(value)) localStorage.setItem(DEVICE_KEY_STORAGE, value);
}

/** Merapikan alamat API: buang spasi, garis miring akhir, dan bagian /sync.php. */
export function normalizeApiBase(value) {
  let result = String(value ?? '').trim();
  if (!result) return '';
  result = result.replace(/\/+$/g, '');
  result = result.replace(/\/sync\.php$/i, '');
  result = result.replace(/\/+$/g, '');
  return result;
}

// Sinkron selalu memakai alamat bawaan. Pengguna tidak perlu mengisi atau mematikan alamat API.
export function getApiBase() {
  return DEFAULT_API_BASE;
}

export function setApiBase() {
  return DEFAULT_API_BASE;
}

/** Fitur Laporan WA (opsional). Default nonaktif. */
export function isWaEnabled() {
  return localStorage.getItem(WA_ENABLED_STORAGE) === '1';
}

export function setWaEnabled(enabled) {
  localStorage.setItem(WA_ENABLED_STORAGE, enabled ? '1' : '0');
}

/** Nomor WA tujuan menjadi angka internasional, misalnya 0812-3456-7890 menjadi 6281234567890. */
export function normalizeWaNumber(value) {
  let digits = String(value ?? '').replace(/[^\d]/g, '');
  if (!digits) return '';
  if (digits.startsWith('0')) digits = `62${digits.slice(1)}`;
  else if (digits.startsWith('8')) digits = `62${digits}`;
  return digits;
}

export function getWaNumber() {
  return normalizeWaNumber(localStorage.getItem(WA_NUMBER_STORAGE) || '');
}

export function setWaNumber(value) {
  localStorage.setItem(WA_NUMBER_STORAGE, normalizeWaNumber(value));
}

/** Nomor HP/WA akun. Dipakai untuk mengambil data lama di HP baru. */
export function getNomor() {
  return normalizeWaNumber(localStorage.getItem(NOMOR_STORAGE) || '');
}

export function setNomor(value) {
  const nomor = normalizeWaNumber(value);
  if (nomor) localStorage.setItem(NOMOR_STORAGE, nomor);
  else localStorage.removeItem(NOMOR_STORAGE);
}

/** Layar awal nomor sudah dilewati (diisi atau pilih "Nanti saja"). */
export function isNomorGateDone() {
  return localStorage.getItem(NOMOR_GATE_STORAGE) === '1';
}

export function setNomorGateDone(done) {
  localStorage.setItem(NOMOR_GATE_STORAGE, done ? '1' : '0');
}
