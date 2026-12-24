/**
 * Sinkronisasi dua arah dengan sync.php.
 * Data yang belum terkirim ditandai synced: false dan menjadi antrean tetap di HP.
 */

import {
  getAll,
  getApiBase,
  getDeviceKey,
  putMany,
  setDeviceKey,
  setNomor,
  normalizeWaNumber,
  APP_VERSION,
} from './db.js';

const BATCH_SIZE = 400;
const REQUEST_TIMEOUT_MS = 20000;

let listener = null;
let running = null;
let queued = false;
let lastSync = null;

export function onSyncStatus(callback) {
  listener = callback;
}

function notify(status) {
  if (typeof listener === 'function') listener(status);
}

export function countPending(expenses, workers) {
  let count = 0;
  for (const row of expenses || []) if (!row || row.synced !== true) count += 1;
  for (const row of workers || []) if (!row || row.synced !== true) count += 1;
  return count;
}

async function readPendingCount() {
  const expenses = await getAll('pengeluaran');
  const workers = await getAll('pekerja');
  return countPending(expenses, workers);
}

async function fetchJson(url, options) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const response = await fetch(url, { ...options, signal: controller.signal });
    const text = await response.text();
    let data = null;
    try { data = text ? JSON.parse(text) : null; } catch (error) { data = null; }
    return { response, data };
  } finally {
    clearTimeout(timer);
  }
}

function headers() {
  return {
    'Content-Type': 'application/json',
    'X-Device-Key': getDeviceKey(),
  };
}

async function postBatch(apiBase, expenses, workers) {
  const { response, data } = await fetchJson(`${apiBase}/sync.php`, {
    method: 'POST',
    headers: headers(),
    body: JSON.stringify({ pengeluaran: expenses, pekerja: workers }),
  });

  if (!response.ok || !data || data.ok !== true) {
    throw new Error((data && data.error) || `Sinkron gagal (HTTP ${response.status}).`);
  }
  return data;
}

async function markAllUnsynced() {
  const expenses = await getAll('pengeluaran');
  const workers = await getAll('pekerja');
  await putMany('pengeluaran', expenses.map((row) => ({ ...row, synced: false })));
  await putMany('pekerja', workers.map((row) => ({ ...row, synced: false })));
}

export async function registerNomor(input) {
  const nomor = normalizeWaNumber(input);
  if (!/^62\d{8,13}$/.test(nomor)) {
    throw new Error('Nomor HP/WA tidak valid. Contoh: 0812-3456-7890.');
  }

  const apiBase = getApiBase();
  const deviceKey = getDeviceKey();

  const { response, data } = await fetchJson(`${apiBase}/akun.php`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ nomor, device_key: deviceKey }),
  });

  if (!response.ok || !data || data.ok !== true) {
    throw new Error((data && data.error) || `Gagal menyimpan nomor (HTTP ${response.status}).`);
  }

  const storedKey = String(data.device_key || '');
  const pulih = storedKey !== '' && storedKey !== deviceKey;

  if (storedKey && /^[a-f0-9]{64}$/.test(storedKey) && pulih) {
    setDeviceKey(storedKey);
    setNomor(nomor);
    await markAllUnsynced();
  } else {
    setNomor(nomor);
  }

  return { pulih: Boolean(data.pulih) };
}

async function runOnce() {
  const apiBase = getApiBase();
  const pendingBefore = await readPendingCount();

  if (!apiBase) {
    const status = { state: 'disabled', pending: pendingBefore, lastSync, message: 'Sinkron nonaktif.' };
    notify(status);
    return status;
  }

  if (navigator.onLine === false) {
    const status = { state: 'offline', pending: pendingBefore, lastSync };
    notify(status);
    return status;
  }

  notify({ state: 'syncing', pending: pendingBefore, lastSync });

  try {
    const localExpenses = await getAll('pengeluaran');
    const localWorkers = await getAll('pekerja');

    const pendingExpenses = localExpenses.filter((row) => row && row.synced !== true);
    const pendingWorkers = localWorkers.filter((row) => row && row.synced !== true);

    // Kirim data yang belum tersinkron dalam batch.
    for (let i = 0; i < pendingExpenses.length; i += BATCH_SIZE) {
      await postBatch(apiBase, pendingExpenses.slice(i, i + BATCH_SIZE), []);
    }
    for (let i = 0; i < pendingWorkers.length; i += BATCH_SIZE) {
      await postBatch(apiBase, [], pendingWorkers.slice(i, i + BATCH_SIZE));
    }

    // Ambil semua data dari server, lalu merge (LWW berdasarkan waktu_diubah).
    const { response, data } = await fetchJson(`${apiBase}/sync.php`, {
      method: 'GET',
      headers: { 'X-Device-Key': getDeviceKey() },
    });

    if (!response.ok || !data || data.ok !== true) {
      throw new Error((data && data.error) || `Gagal mengambil data (HTTP ${response.status}).`);
    }

    const serverExpenses = Array.isArray(data.pengeluaran) ? data.pengeluaran : [];
    const serverWorkers = Array.isArray(data.pekerja) ? data.pekerja : [];

    const mergedExpenses = new Map(localExpenses.map((row) => [row.id, row]));
    for (const serverRow of serverExpenses) {
      const localRow = mergedExpenses.get(serverRow.id);
      if (!localRow || String(serverRow.waktu_diubah || '') >= String(localRow.waktu_diubah || '')) {
        mergedExpenses.set(serverRow.id, { ...serverRow, synced: true });
      }
    }

    const mergedWorkers = new Map(localWorkers.map((row) => [row.id, row]));
    for (const serverRow of serverWorkers) {
      const localRow = mergedWorkers.get(serverRow.id);
      if (!localRow || String(serverRow.waktu_diubah || '') >= String(localRow.waktu_diubah || '')) {
        mergedWorkers.set(serverRow.id, { ...serverRow, synced: true });
      }
    }

    await putMany('pengeluaran', Array.from(mergedExpenses.values()));
    await putMany('pekerja', Array.from(mergedWorkers.values()));

    const afterExpenses = await getAll('pengeluaran');
    const afterWorkers = await getAll('pekerja');
    const pendingAfter = countPending(afterExpenses, afterWorkers);

    lastSync = data.server_time || new Date().toISOString();
    const status = { state: 'ok', pending: pendingAfter, lastSync };
    notify(status);
    return status;
  } catch (error) {
    const pendingAfter = await readPendingCount();
    const status = {
      state: 'error',
      pending: pendingAfter,
      lastSync,
      message: error instanceof Error ? error.message : 'Gagal sinkron.',
    };
    notify(status);
    return status;
  }
}

export async function syncNow() {
  if (running) {
    queued = true;
    return running;
  }

  running = (async () => {
    try {
      let result;
      do {
        queued = false;
        result = await runOnce();
      } while (queued);
      return result;
    } finally {
      running = null;
      if (queued) {
        queued = false;
        // fire-and-forget queued sync
        void syncNow();
      }
    }
  })();

  return running;
}

/* ============================== CEK VERSI APLIKASI ============================== */

function isNewerVersion(remote, local) {
  const a = String(remote || '').split('.').map((n) => parseInt(n, 10) || 0);
  const b = String(local || '').split('.').map((n) => parseInt(n, 10) || 0);
  const len = Math.max(a.length, b.length);
  for (let i = 0; i < len; i += 1) {
    const x = a[i] || 0;
    const y = b[i] || 0;
    if (x > y) return true;
    if (x < y) return false;
  }
  return false;
}

export async function checkAppVersion() {
  const apiBase = getApiBase();
  if (!apiBase) return null;
  try {
    const { response, data } = await fetchJson(`${apiBase}/version.json?t=${Date.now()}`, { method: 'GET', headers: {} });
    if (!response.ok || !data) return null;
    const remote = String(data.version || '').trim();
    if (!remote || !isNewerVersion(remote, APP_VERSION)) return null;
    return {
      version: remote,
      url: String(data.url || ''),
      notes: String(data.notes || ''),
    };
  } catch (error) {
    return null;
  }
}
