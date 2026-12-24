import {
  initStore,
  getAll,
  putOne,
  putMany,
  newId,
  getDeviceKey,
  getApiBase,
  setApiBase,
  DEFAULT_API_BASE,
  APP_VERSION,
  isWaEnabled,
  setWaEnabled,
  getWaNumber,
  setWaNumber,
  normalizeWaNumber,
  getNomor,
  setNomor,
  isNomorGateDone,
  setNomorGateDone,
} from './db.js';
import { syncNow, onSyncStatus, countPending, registerNomor, checkAppVersion } from './sync.js';
import { parseBackup, mergeBackupRows } from './restore.js';
import { saveTextFile, openExternalUrl } from './files.js';
import {
  KATEGORI,
  esc,
  todayStr,
  monthStartStr,
  rupiah,
  formatDateShort,
  formatDateLong,
  formatTime,
  titleCase,
} from './format.js';

const EMOJI = { belanja: '🛒', gaji: '👷', ops: '⚡' };
const PAGES = ['beranda', 'catat', 'pekerja', 'laporan', 'backup'];

const state = {
  page: 'beranda',
  allExpenses: [],
  allWorkers: [],
  editingId: null,
  editingWorkerId: null,
  kategori: 'belanja',
  metode: 'tunai',
  jenisGaji: 'gaji',
  range: { from: monthStartStr(), to: todayStr() },
  proyekFilter: '',
  sync: { state: 'idle', pending: 0, lastSync: null },
  pendingUpdate: null,
};

let toastInstance = null;

function qs(id) {
  return document.getElementById(id);
}

function qsa(selector, root = document) {
  return Array.from(root.querySelectorAll(selector));
}

/* ============================== FORMAT NOMINAL ============================== */

const MAX_NOMINAL_DIGITS = 13; // 1.000.000.000.000

function onlyDigits(value) {
  return String(value ?? '').replace(/\D+/g, '');
}

/** Ubah 1000 menjadi "1.000" (pemisah ribuan titik). */
function formatRibuan(value) {
  const digits = onlyDigits(value).replace(/^0+(?=\d)/, '');
  if (!digits) return '';
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

/** Terapkan mask ribuan ke input teks sambil menjaga posisi kursor. */
function applyNominalMask(input) {
  if (!input) return;
  const raw = input.value;
  const caret = typeof input.selectionStart === 'number' ? input.selectionStart : raw.length;
  const digitsBeforeCaret = onlyDigits(raw.slice(0, caret)).length;

  let digits = onlyDigits(raw).replace(/^0+(?=\d)/, '');
  if (digits.length > MAX_NOMINAL_DIGITS) {
    digits = digits.slice(0, MAX_NOMINAL_DIGITS);
  }

  const formatted = digits.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  if (input.value !== formatted) {
    input.value = formatted;
  }

  if (document.activeElement === input && typeof input.setSelectionRange === 'function') {
    const wanted = Math.min(digitsBeforeCaret, digits.length);
    let position = 0;
    let seen = 0;
    while (position < formatted.length && seen < wanted) {
      if (formatted[position] !== '.') seen += 1;
      position += 1;
    }
    try {
      input.setSelectionRange(position, position);
    } catch (error) {
      // Input type tertentu tidak mendukung setSelectionRange; abaikan.
    }
  }
}

function activeExpenses() {
  return state.allExpenses.filter((row) => Number(row.dihapus) !== 1);
}

function activeWorkers() {
  return state.allWorkers.filter((row) => Number(row.dihapus) !== 1);
}

function workerById(id) {
  return state.allWorkers.find((row) => row.id === id) || null;
}

function getPendingCount() {
  return countPending(state.allExpenses, state.allWorkers);
}

function sortWorkers(a, b) {
  return String(a.nama || '').localeCompare(String(b.nama || ''), 'id', { sensitivity: 'base' });
}

function sortExpensesDesc(a, b) {
  return (
    String(b.tanggal || '').localeCompare(String(a.tanggal || '')) ||
    String(b.waktu_dibuat || '').localeCompare(String(a.waktu_dibuat || '')) ||
    String(b.id).localeCompare(String(a.id))
  );
}

function sortExpensesAsc(a, b) {
  return (
    String(a.tanggal || '').localeCompare(String(b.tanggal || '')) ||
    String(a.waktu_dibuat || '').localeCompare(String(b.waktu_dibuat || '')) ||
    String(a.id).localeCompare(String(b.id))
  );
}

function nextIso(previousIso) {
  const previous = Date.parse(previousIso) || 0;
  return new Date(Math.max(Date.now(), previous + 1)).toISOString();
}

async function reloadData() {
  const [expenses, workers] = await Promise.all([getAll('pengeluaran'), getAll('pekerja')]);
  state.allExpenses = expenses;
  state.allWorkers = workers;
}

/**
 * Sisa kasbon satu pekerja:
 * - Ambil Kasbon menambah saldo.
 * - Bayar Gaji mengurangi saldo, tidak pernah di bawah 0.
 * Urutan memakai tanggal catatan, lalu waktu dibuat.
 */
function hitungKasbon(workerId, expenses) {
  const rows = expenses
    .filter(
      (row) =>
        Number(row.dihapus) !== 1 &&
        row.kategori === 'gaji' &&
        row.pekerja_id === workerId &&
        (row.jenis_gaji === 'gaji' || row.jenis_gaji === 'kasbon'),
    )
    .sort(sortExpensesAsc);

  let saldo = 0;
  for (const row of rows) {
    const amount = Number(row.nominal) || 0;
    if (row.jenis_gaji === 'kasbon') saldo += amount;
    else saldo = Math.max(0, saldo - amount);
  }
  return saldo;
}

/* ============================== TOAST ============================== */

function showToast(message, type = 'success') {
  const element = qs('app-toast');
  const body = qs('app-toast-body');
  const icons = {
    success: 'bi-check-circle-fill',
    danger: 'bi-x-circle-fill',
    warning: 'bi-exclamation-triangle-fill',
    info: 'bi-info-circle-fill',
  };
  const tone = ['success', 'danger', 'warning', 'info'].includes(type) ? type : 'info';

  element.className = `toast align-items-center border-0 text-bg-${tone}`;
  body.innerHTML = `<i class="bi ${icons[tone]} me-2"></i><span>${esc(message)}</span>`;

  if (!toastInstance) toastInstance = new (window.bootstrap.Toast)(element, { delay: 2800 });
  toastInstance.show();
}

/* ============================== NAVIGASI ============================== */

function setPageVisibility(page) {
  state.page = page;
  for (const name of PAGES) {
    const section = qs(`page-${name}`);
    if (section) section.classList.toggle('d-none', name !== page);
    const nav = qs(`nav-${name}`);
    if (nav) nav.classList.toggle('active', name === page);
  }
}

function switchPage(page) {
  setPageVisibility(page);
  window.scrollTo(0, 0);

  if (page === 'beranda') renderBeranda();
  else if (page === 'pekerja') renderPekerja();
  else if (page === 'laporan') renderLaporan();
  else if (page === 'backup') renderBackup();
}

function renderCurrentDataPage() {
  if (state.page === 'beranda') renderBeranda();
  else if (state.page === 'pekerja') renderPekerja();
  else if (state.page === 'laporan') renderLaporan();
  else if (state.page === 'backup') renderBackup();
}

/* ============================== STATUS SINKRON ============================== */

function renderSyncBadge() {
  const badge = qs('sync-badge');
  const icon = qs('sync-badge-icon');
  const text = qs('sync-badge-text');
  const pending = getPendingCount();
  const status = state.sync.state || 'idle';
  const offline = navigator.onLine === false;

  let tone = 'idle';
  let iconClass = 'bi-phone-fill';
  let label = pending ? `Belum tersinkron • ${pending} menunggu` : 'Tersimpan di HP';

  if (status === 'syncing') {
    tone = 'syncing';
    iconClass = 'bi-arrow-repeat spin';
    label = 'Menyinkronkan...';
  } else if (offline || status === 'offline') {
    tone = 'offline';
    iconClass = 'bi-wifi-off';
    label = pending ? `Offline • ${pending} belum tersinkron` : 'Offline • tersimpan di HP';
  } else if (status === 'error') {
    tone = 'error';
    iconClass = 'bi-exclamation-triangle-fill';
    label = pending ? `Gagal sinkron • ${pending} menunggu • Coba lagi` : 'Gagal sinkron • Coba lagi';
  } else if (status === 'ok') {
    tone = 'ok';
    iconClass = 'bi-cloud-check-fill';
    label = pending
      ? `Belum tersinkron • ${pending} menunggu`
      : `Tersinkron • ${formatTime(state.sync.lastSync) || 'baru saja'}`;
  }

  badge.className = `sync-badge mt-2 sync-${tone}`;
  icon.className = `bi ${iconClass}`;
  text.textContent = label;
  badge.setAttribute('aria-label', `Status sinkronisasi: ${label}. Ketuk untuk sinkron sekarang.`);
  badge.title = 'Ketuk untuk sinkron sekarang';
}

async function handleSyncStatus(status) {
  state.sync = status;

  const syncStatus = qs('settings-sync-status');
  if (syncStatus) syncStatus.textContent = syncStatusText();

  if (status.state === 'ok') {
    try {
      await reloadData();
      renderCurrentDataPage();
    } catch (error) {
      console.error('Gagal membaca data lokal setelah sinkron.', error);
    }
  }

  renderSyncBadge();
}

function triggerSync() {
  void syncNow();
}

function syncStatusText() {
  const pending = getPendingCount();
  const lastSync = state.sync && state.sync.lastSync ? formatTime(state.sync.lastSync) : '';
  if (pending > 0) return `Belum tersinkron: ${pending} data menunggu.`;
  if (lastSync) return `Semua data sudah tersinkron (${lastSync}).`;
  return 'Semua data sudah tersinkron.';
}

/* ============================== BERANDA ============================== */

function emptyStateHtml(icon, title, message) {
  return `<div class="card card-clean p-4 text-center">
    <div class="empty-icon mx-auto mb-2"><i class="bi ${icon}"></i></div>
    <div class="fw-bold text-dark" style="font-size:14px;">${esc(title)}</div>
    <div class="text-muted small">${esc(message)}</div>
  </div>`;
}

function expenseTitle(row) {
  if (row.kategori === 'gaji') {
    const worker = workerById(row.pekerja_id);
    const base = `${row.jenis_gaji === 'kasbon' ? 'Ambil Kasbon' : 'Bayar Gaji'} - ${worker ? worker.nama : 'Pekerja dihapus'}`;
    return row.keterangan ? `${base} • ${row.keterangan}` : base;
  }
  return row.keterangan || (KATEGORI[row.kategori] ? KATEGORI[row.kategori].label : 'Pengeluaran');
}

function expenseSubtitle(row) {
  if (row.kategori === 'gaji') {
    return `${row.jenis_gaji === 'kasbon' ? 'Ambil Kasbon' : 'Bayar Gaji'} • ${titleCase(row.metode)}`;
  }
  const meta = KATEGORI[row.kategori] || KATEGORI.ops;
  return `${meta.label} • ${titleCase(row.metode)}`;
}

/** Semua nama proyek yang pernah dipakai, urut A-Z. */
function daftarProyek(rows = activeExpenses()) {
  const names = new Set();
  for (const row of rows) {
    const name = String(row.proyek || '').trim();
    if (name) names.add(name);
  }
  return Array.from(names).sort((a, b) => a.localeCompare(b, 'id', { sensitivity: 'base' }));
}

/** Isi saran proyek di form catat. */
function refreshProyekOptions() {
  const list = qs('proyek-list');
  if (!list) return;
  list.innerHTML = daftarProyek()
    .map((name) => `<option value="${esc(name)}"></option>`)
    .join('');
}

function expenseWhen(row) {
  const time = formatTime(row.waktu_dibuat);
  if (row.tanggal === todayStr()) return time || 'Baru saja';
  return time ? `${formatDateShort(row.tanggal)} • ${time}` : formatDateShort(row.tanggal);
}

function transactionCardHtml(row) {
  const meta = KATEGORI[row.kategori] || KATEGORI.ops;
  return `<button type="button" class="card card-clean tx-card w-100 text-start mb-2" data-edit-expense="${esc(row.id)}" aria-label="Ubah catatan ${esc(expenseTitle(row))}">
    <div class="d-flex justify-content-between align-items-center gap-2">
      <div class="d-flex align-items-center gap-3 min-w-0">
        <div class="tx-icon ${meta.iconWrap} flex-shrink-0"><i class="bi ${meta.icon}"></i></div>
        <div class="min-w-0">
          <div class="fw-bold text-dark tx-title">${esc(expenseTitle(row))}</div>
          <small class="text-muted d-block tx-sub">${esc(expenseSubtitle(row))}</small>
          ${row.proyek ? `<small class="text-teal d-block tx-sub fw-semibold"><i class="bi bi-briefcase-fill me-1"></i>${esc(row.proyek)}</small>` : ''}
        </div>
      </div>
      <div class="text-end flex-shrink-0">
        <div class="fw-bold text-danger tx-amount">-${esc(rupiah(row.nominal))}</div>
        <small class="text-muted d-block tx-time">${esc(expenseWhen(row))}</small>
      </div>
    </div>
  </button>`;
}

function kategoriBreakdownHtml(perKategori, counts, total, showCount) {
  return ['belanja', 'gaji', 'ops']
    .map((key, index) => {
      const meta = KATEGORI[key];
      const value = perKategori[key] || 0;
      const percent = total > 0 ? Math.round((value / total) * 100) : 0;
      const countLabel = showCount ? ` <span class="text-muted fw-normal">• ${counts[key] || 0}x</span>` : '';
      return `<div class="${index === 2 ? '' : 'mb-3'}">
        <div class="d-flex justify-content-between align-items-baseline gap-2 mb-1" style="font-size:12px;">
          <span class="text-secondary fw-medium text-truncate">${EMOJI[key]} ${esc(meta.label)}${countLabel}</span>
          <span class="fw-bold text-dark text-nowrap">${esc(rupiah(value))} (${percent}%)</span>
        </div>
        <div class="progress" style="height:8px;" role="progressbar" aria-label="${esc(meta.label)}" aria-valuenow="${percent}" aria-valuemin="0" aria-valuemax="100">
          <div class="progress-bar ${meta.bar}" style="width:${percent}%"></div>
        </div>
      </div>`;
    })
    .join('');
}

function sumByCategory(rows) {
  const totals = { belanja: 0, gaji: 0, ops: 0 };
  const counts = { belanja: 0, gaji: 0, ops: 0 };
  let total = 0;
  let tunai = 0;
  let transfer = 0;

  for (const row of rows) {
    const amount = Number(row.nominal) || 0;
    total += amount;
    if (row.metode === 'transfer') transfer += amount;
    else tunai += amount;
    if (totals[row.kategori] !== undefined) {
      totals[row.kategori] += amount;
      counts[row.kategori] += 1;
    }
  }

  return { totals, counts, total, tunai, transfer };
}

function renderBeranda() {
  qs('header-date').textContent = formatDateLong(new Date());

  const today = todayStr();
  const rows = activeExpenses().filter((row) => row.tanggal === today);
  const summary = sumByCategory(rows);

  qs('home-count').textContent = `${rows.length} Transaksi`;
  qs('home-total').textContent = rupiah(summary.total);
  qs('home-tunai').textContent = rupiah(summary.tunai);
  qs('home-transfer').textContent = rupiah(summary.transfer);
  qs('home-kategori-list').innerHTML = kategoriBreakdownHtml(summary.totals, summary.counts, summary.total, false);

  const recent = activeExpenses().sort(sortExpensesDesc).slice(0, 10);
  qs('home-recent').innerHTML = recent.length
    ? recent.map(transactionCardHtml).join('')
    : emptyStateHtml('bi-journal-text', 'Belum ada catatan', 'Pengeluaran yang kamu simpan akan muncul di sini.');
}

/* ============================== CATAT ============================== */

function setFormError(message) {
  const box = qs('form-error');
  if (!message) {
    box.textContent = '';
    box.classList.add('d-none');
    return;
  }
  box.textContent = message;
  box.classList.remove('d-none');
}

function applyKategoriUI() {
  qsa('.cat-tab').forEach((button) => {
    const active = button.dataset.kategori === state.kategori;
    button.classList.toggle('active', active);
    button.setAttribute('aria-selected', active ? 'true' : 'false');
  });

  qs('form-pekerja').classList.toggle('d-none', state.kategori !== 'gaji');

  const label = qs('label-ket');
  const input = qs('expense-keterangan');
  const proyekLabel = qs('label-proyek');
  const proyekInput = qs('expense-proyek');

  if (state.kategori === 'gaji') {
    proyekLabel.textContent = 'Proyek yang Dikerjakan';
    proyekInput.placeholder = 'Contoh: Bangun kelas';
  } else if (state.kategori === 'belanja') {
    proyekLabel.textContent = 'Judul Proyek / Pekerjaan';
    proyekInput.placeholder = 'Contoh: Pengecoran masjid';
  } else {
    proyekLabel.textContent = 'Proyek (Opsional)';
    proyekInput.placeholder = 'Contoh: Bangun kelas';
  }

  if (state.kategori === 'gaji') {
    label.textContent = 'Catatan Tambahan (Opsional)';
    input.placeholder = 'Contoh: Gaji harian minggu ini';
  } else if (state.kategori === 'belanja') {
    label.textContent = 'Nama Barang / Toko';
    input.placeholder = 'Contoh: Beli cat tembok 2 galon';
  } else {
    label.textContent = 'Keterangan Operasional';
    input.placeholder = 'Contoh: Bayar listrik toko';
  }

  updateKasbonHint();
}

function refreshWorkerOptions(selectedId = '') {
  const select = qs('pekerja-select');
  const workers = activeWorkers().sort(sortWorkers);
  const editing = state.editingId ? state.allExpenses.find((row) => row.id === state.editingId) : null;

  let html = workers.length
    ? '<option value="">-- Pilih Pekerja --</option>'
    : '<option value="">Belum ada pekerja</option>';

  for (const worker of workers) {
    const sisa = hitungKasbon(worker.id, state.allExpenses);
    html += `<option value="${esc(worker.id)}">${esc(worker.nama)} (Sisa Kasbon: ${esc(rupiah(sisa))})</option>`;
  }

  // Saat mengubah catatan lama, pekerja yang sudah dihapus tetap bisa dipertahankan.
  if (selectedId && !workers.some((worker) => worker.id === selectedId)) {
    const oldWorker = workerById(selectedId);
    if (oldWorker && editing && editing.pekerja_id === selectedId) {
      html += `<option value="${esc(oldWorker.id)}">${esc(oldWorker.nama)} (pekerja dihapus)</option>`;
    }
  }

  select.innerHTML = html;
  select.value = qsa('option', select).some((option) => option.value === selectedId) ? selectedId : '';
  updateKasbonHint();
}

function updateKasbonHint() {
  const hint = qs('kasbon-hint');
  if (state.kategori !== 'gaji') {
    hint.textContent = '';
    return;
  }

  const workerId = qs('pekerja-select').value;
  const worker = workerById(workerId);

  if (!workerId || !worker) {
    hint.textContent = 'Pilih pekerja untuk melihat sisa kasbon.';
    return;
  }

  const sisa = hitungKasbon(workerId, state.allExpenses);

  if (state.jenisGaji === 'kasbon') {
    hint.textContent = `Sisa kasbon saat ini ${rupiah(sisa)}. Ambil Kasbon akan menambah sisa kasbon.`;
  } else if (sisa > 0) {
    hint.textContent = `Sisa kasbon saat ini ${rupiah(sisa)}. Bayar Gaji mengurangi kasbon sampai Rp 0.`;
  } else {
    hint.textContent = 'Sisa kasbon saat ini Rp 0. Pekerja ini bebas kasbon.';
  }
}

function resetExpenseForm() {
  state.editingId = null;
  state.kategori = 'belanja';
  state.metode = 'tunai';
  state.jenisGaji = 'gaji';

  const form = qs('expense-form');
  form.reset();

  qs('expense-form-title').textContent = 'Catat Uang Keluar';
  qs('btn-cancel-edit').classList.add('d-none');
  qs('btn-delete-expense').classList.add('d-none');
  qs('btn-save-expense').textContent = 'Simpan Pengeluaran';
  qs('expense-tanggal').value = todayStr();
  qs('expense-proyek').value = '';
  qs('expense-keterangan').value = '';
  qs('expense-nominal').value = '';
  qs('jenisGajiGaji').checked = true;
  qs('jenisGajiKasbon').checked = false;
  qs('metodeTunai').checked = true;
  qs('metodeTransfer').checked = false;

  setFormError('');
  refreshProyekOptions();
  applyKategoriUI();
  refreshWorkerOptions('');
}

function openNewExpense() {
  resetExpenseForm();
  switchPage('catat');
}

function editExpense(id) {
  const row = state.allExpenses.find((item) => item.id === id && Number(item.dihapus) !== 1);
  if (!row) {
    showToast('Catatan tidak ditemukan.', 'warning');
    return;
  }

  state.editingId = row.id;
  state.kategori = ['belanja', 'gaji', 'ops'].includes(row.kategori) ? row.kategori : 'belanja';
  state.metode = row.metode === 'transfer' ? 'transfer' : 'tunai';
  state.jenisGaji = row.jenis_gaji === 'kasbon' ? 'kasbon' : 'gaji';

  qs('expense-form').reset();
  qs('expense-form-title').textContent = 'Ubah Pengeluaran';
  qs('btn-cancel-edit').classList.remove('d-none');
  qs('btn-delete-expense').classList.remove('d-none');
  qs('btn-save-expense').textContent = 'Simpan Perubahan';

  qs('expense-tanggal').value = row.tanggal || todayStr();
  qs('expense-proyek').value = row.proyek || '';
  qs('expense-keterangan').value = row.keterangan || '';
  qs('expense-nominal').value = formatRibuan(row.nominal ?? '');
  qs('jenisGajiGaji').checked = state.jenisGaji === 'gaji';
  qs('jenisGajiKasbon').checked = state.jenisGaji === 'kasbon';
  qs('metodeTunai').checked = state.metode === 'tunai';
  qs('metodeTransfer').checked = state.metode === 'transfer';

  setFormError('');
  refreshProyekOptions();
  applyKategoriUI();
  refreshWorkerOptions(row.pekerja_id || '');

  switchPage('catat');
}

async function handleSaveExpense(event) {
  event.preventDefault();
  setFormError('');

  const editingRecord = state.editingId ? state.allExpenses.find((row) => row.id === state.editingId) : null;
  const tanggal = qs('expense-tanggal').value;
  const proyek = qs('expense-proyek').value.trim();
  const keterangan = qs('expense-keterangan').value.trim();
  const nominalRaw = onlyDigits(qs('expense-nominal').value);
  const kategori = state.kategori;
  const metode = state.metode;

  if (!tanggal || !/^\d{4}-\d{2}-\d{2}$/.test(tanggal)) {
    setFormError('Tanggal wajib diisi dengan benar.');
    qs('expense-tanggal').focus();
    return;
  }

  if (kategori !== 'gaji' && !keterangan) {
    setFormError(kategori === 'belanja' ? 'Nama barang atau toko wajib diisi.' : 'Keterangan operasional wajib diisi.');
    qs('expense-keterangan').focus();
    return;
  }

  if (keterangan.length > 500) {
    setFormError('Keterangan terlalu panjang. Maksimal 500 karakter.');
    qs('expense-keterangan').focus();
    return;
  }

  if (proyek.length > 150) {
    setFormError('Judul proyek terlalu panjang. Maksimal 150 karakter.');
    qs('expense-proyek').focus();
    return;
  }

  if (!nominalRaw) {
    setFormError('Nominal wajib diisi.');
    qs('expense-nominal').focus();
    return;
  }

  const nominal = Number(nominalRaw);
  if (!Number.isSafeInteger(nominal) || nominal < 1) {
    setFormError('Nominal harus lebih besar dari 0.');
    qs('expense-nominal').focus();
    return;
  }

  if (nominal > 1000000000000) {
    setFormError('Nominal terlalu besar.');
    qs('expense-nominal').focus();
    return;
  }

  if (metode !== 'tunai' && metode !== 'transfer') {
    setFormError('Metode pembayaran tidak valid.');
    return;
  }

  let pekerjaId = null;
  let jenisGaji = null;

  if (kategori === 'gaji') {
    pekerjaId = qs('pekerja-select').value || null;
    jenisGaji = state.jenisGaji;

    if (!pekerjaId || !workerById(pekerjaId)) {
      setFormError('Pilih pekerja untuk kategori Gaji/Kasbon. Tambah pekerja dulu bila belum ada.');
      qs('pekerja-select').focus();
      return;
    }

    const worker = workerById(pekerjaId);
    const editingSameWorker = editingRecord && editingRecord.pekerja_id === pekerjaId;
    if (Number(worker.dihapus) === 1 && !editingSameWorker) {
      setFormError('Pekerja itu sudah dihapus. Pilih pekerja lain.');
      qs('pekerja-select').focus();
      return;
    }

    if (jenisGaji !== 'gaji' && jenisGaji !== 'kasbon') {
      setFormError('Pilih jenis gaji: Bayar Gaji atau Ambil Kasbon.');
      return;
    }
  }

  const button = qs('btn-save-expense');
  button.disabled = true;

  try {
    let record;

    if (editingRecord) {
      record = {
        ...editingRecord,
        tanggal,
        kategori,
        proyek,
        keterangan,
        nominal,
        metode,
        pekerja_id: kategori === 'gaji' ? pekerjaId : null,
        jenis_gaji: kategori === 'gaji' ? jenisGaji : null,
        waktu_diubah: nextIso(editingRecord.waktu_diubah),
        dihapus: 0,
        synced: false,
      };
    } else {
      const now = new Date().toISOString();
      record = {
        id: newId(),
        tanggal,
        kategori,
        proyek,
        keterangan,
        nominal,
        metode,
        pekerja_id: kategori === 'gaji' ? pekerjaId : null,
        jenis_gaji: kategori === 'gaji' ? jenisGaji : null,
        waktu_dibuat: now,
        waktu_diubah: now,
        dihapus: 0,
        synced: false,
      };
    }

    await putOne('pengeluaran', record);
    await reloadData();

    resetExpenseForm();
    switchPage('beranda');
    showToast(editingRecord ? 'Perubahan tersimpan di HP.' : 'Pengeluaran tersimpan di HP.');
    renderSyncBadge();
    triggerSync();
  } catch (error) {
    console.error(error);
    setFormError('Gagal menyimpan ke penyimpanan HP. Coba lagi.');
  } finally {
    button.disabled = false;
  }
}

async function handleDeleteExpense() {
  const record = state.editingId ? state.allExpenses.find((row) => row.id === state.editingId) : null;
  if (!record) return;

  const ok = window.confirm('Hapus catatan ini? Catatan akan hilang dari laporan dan ikut terhapus di server saat sinkron.');
  if (!ok) return;

  try {
    await putOne('pengeluaran', {
      ...record,
      dihapus: 1,
      waktu_diubah: nextIso(record.waktu_diubah),
      synced: false,
    });
    await reloadData();

    resetExpenseForm();
    switchPage('beranda');
    showToast('Catatan dihapus.');
    renderSyncBadge();
    triggerSync();
  } catch (error) {
    console.error(error);
    showToast('Gagal menghapus catatan. Coba lagi.', 'danger');
  }
}

/* ============================== PEKERJA ============================== */

function renderPekerja() {
  const workers = activeWorkers().sort(sortWorkers);
  const totalKasbon = workers.reduce((sum, worker) => sum + hitungKasbon(worker.id, state.allExpenses), 0);

  qs('total-kasbon').textContent = rupiah(totalKasbon);

  if (!workers.length) {
    qs('pekerja-list').innerHTML = emptyStateHtml(
      'bi-people',
      'Belum ada pekerja',
      'Ketuk tombol + Pekerja untuk menambah pekerja dan mulai mencatat kasbon.',
    );
    return;
  }

  qs('pekerja-list').innerHTML = workers
    .map((worker) => {
      const sisa = hitungKasbon(worker.id, state.allExpenses);
      const badge = sisa > 0
        ? `<span class="badge bg-danger-subtle text-danger p-2">Kasbon: ${esc(rupiah(sisa))}</span>`
        : '<span class="badge bg-success-subtle text-success p-2">Bebas Kasbon</span>';

      return `<div class="card card-clean p-3 mb-2">
        <div class="d-flex justify-content-between align-items-start gap-2">
          <div class="min-w-0">
            <div class="fw-bold text-dark text-truncate" style="font-size:14px;">${esc(worker.nama)}</div>
            <small class="text-muted d-block" style="font-size:12px;">${esc(worker.jabatan || 'Pekerja')} • ${esc(rupiah(worker.upah_harian))}/hari</small>
          </div>
          <div class="d-flex align-items-center gap-1 flex-shrink-0">
            <button type="button" class="btn btn-sm btn-link text-secondary p-1" data-edit-worker="${esc(worker.id)}" aria-label="Ubah pekerja ${esc(worker.nama)}" title="Ubah pekerja"><i class="bi bi-pencil-square"></i></button>
            <button type="button" class="btn btn-sm btn-link text-danger p-1" data-delete-worker="${esc(worker.id)}" aria-label="Hapus pekerja ${esc(worker.nama)}" title="Hapus pekerja"><i class="bi bi-trash3"></i></button>
          </div>
        </div>
        <div class="mt-2">${badge}</div>
      </div>`;
    })
    .join('');
}

function openWorkerModal(worker = null) {
  state.editingWorkerId = worker ? worker.id : null;

  qs('worker-form').reset();
  qs('worker-form-error').classList.add('d-none');
  qs('worker-form-error').textContent = '';
  qs('worker-modal-title').textContent = worker ? 'Ubah Pekerja' : 'Tambah Pekerja';
  qs('worker-nama').value = worker ? worker.nama || '' : '';
  qs('worker-jabatan').value = worker ? worker.jabatan || '' : '';
  qs('worker-upah').value = worker && worker.upah_harian !== null && worker.upah_harian !== undefined
    ? formatRibuan(worker.upah_harian)
    : '';

  window.bootstrap.Modal.getOrCreateInstance(qs('worker-modal')).show();
}

function setWorkerError(message) {
  const box = qs('worker-form-error');
  if (!message) {
    box.textContent = '';
    box.classList.add('d-none');
    return;
  }
  box.textContent = message;
  box.classList.remove('d-none');
}

async function handleSaveWorker(event) {
  event.preventDefault();
  setWorkerError('');

  const nama = qs('worker-nama').value.trim();
  const jabatan = qs('worker-jabatan').value.trim();
  const upahRaw = onlyDigits(qs('worker-upah').value);

  if (!nama) {
    setWorkerError('Nama pekerja wajib diisi.');
    qs('worker-nama').focus();
    return;
  }

  if (nama.length > 150) {
    setWorkerError('Nama pekerja terlalu panjang. Maksimal 150 karakter.');
    qs('worker-nama').focus();
    return;
  }

  if (jabatan.length > 150) {
    setWorkerError('Jabatan terlalu panjang. Maksimal 150 karakter.');
    qs('worker-jabatan').focus();
    return;
  }

  const upah = upahRaw ? Number(upahRaw) : 0;
  if (!Number.isSafeInteger(upah) || upah < 0) {
    setWorkerError('Upah harian tidak valid.');
    qs('worker-upah').focus();
    return;
  }

  if (upah > 1000000000000) {
    setWorkerError('Upah harian terlalu besar.');
    qs('worker-upah').focus();
    return;
  }

  const existing = state.editingWorkerId
    ? state.allWorkers.find((row) => row.id === state.editingWorkerId)
    : null;

  try {
    let record;
    if (existing) {
      record = {
        ...existing,
        nama,
        jabatan,
        upah_harian: upah,
        waktu_diubah: nextIso(existing.waktu_diubah),
        synced: false,
      };
    } else {
      const now = new Date().toISOString();
      record = {
        id: newId(),
        nama,
        jabatan,
        upah_harian: upah,
        waktu_diubah: now,
        dihapus: 0,
        synced: false,
      };
    }

    await putOne('pekerja', record);
    await reloadData();

    window.bootstrap.Modal.getOrCreateInstance(qs('worker-modal')).hide();
    state.editingWorkerId = null;
    showToast(existing ? 'Data pekerja diperbarui.' : 'Pekerja ditambahkan.');
    renderPekerja();
    renderSyncBadge();
    triggerSync();
  } catch (error) {
    console.error(error);
    setWorkerError('Gagal menyimpan pekerja ke penyimpanan HP. Coba lagi.');
  }
}

async function handleDeleteWorker(workerId) {
  const worker = workerById(workerId);
  if (!worker || Number(worker.dihapus) === 1) return;

  const ok = window.confirm(
    `Hapus pekerja "${worker.nama}"? Catatan gaji dan kasbon yang sudah ada tetap tersimpan di laporan.`,
  );
  if (!ok) return;

  try {
    await putOne('pekerja', {
      ...worker,
      dihapus: 1,
      waktu_diubah: nextIso(worker.waktu_diubah),
      synced: false,
    });
    await reloadData();
    showToast('Pekerja dihapus. Catatan tetap tersimpan.');
    renderPekerja();
    renderSyncBadge();
    triggerSync();
  } catch (error) {
    console.error(error);
    showToast('Gagal menghapus pekerja. Coba lagi.', 'danger');
  }
}

/* ============================== LAPORAN & EKSPOR ============================== */

function getRangeExpenses() {
  const { from, to } = state.range;
  const valid = Boolean(from && to && /^\d{4}-\d{2}-\d{2}$/.test(from) && /^\d{4}-\d{2}-\d{2}$/.test(to) && from <= to);
  if (!valid) return { valid: false, all: [], list: [] };

  const all = activeExpenses()
    .filter((row) => row.tanggal >= from && row.tanggal <= to)
    .sort(sortExpensesAsc);

  const filter = state.proyekFilter;
  const list = filter ? all.filter((row) => String(row.proyek || '').trim() === filter) : all;

  return { valid: true, all, list };
}

function refreshProyekFilter() {
  const select = qs('lap-proyek');
  const names = daftarProyek();
  if (state.proyekFilter && !names.includes(state.proyekFilter)) names.push(state.proyekFilter);

  select.innerHTML = [
    '<option value="">Semua Proyek</option>',
    ...names.map((name) => `<option value="${esc(name)}">${esc(name)}</option>`),
  ].join('');
  select.value = state.proyekFilter;
}

function handleProyekFilterChange() {
  state.proyekFilter = qs('lap-proyek').value;
  renderLaporan();
}

/** Total pengeluaran per proyek pada periode tertentu. */
function proyekBreakdownHtml(rows) {
  const map = new Map();
  let total = 0;

  for (const row of rows) {
    const name = String(row.proyek || '').trim() || 'Tanpa proyek';
    const amount = Number(row.nominal) || 0;
    total += amount;
    const item = map.get(name) || { total: 0, count: 0 };
    item.total += amount;
    item.count += 1;
    map.set(name, item);
  }

  if (!map.size) return '<div class="text-muted small">Belum ada transaksi pada periode ini.</div>';

  const items = Array.from(map.entries()).sort((a, b) => b[1].total - a[1].total);

  return items
    .map(([name, item], index) => {
      const percent = total > 0 ? Math.round((item.total / total) * 100) : 0;
      const tanpa = name === 'Tanpa proyek';
      return `<div class="${index === items.length - 1 ? '' : 'mb-3'}">
        <div class="d-flex justify-content-between align-items-baseline gap-2 mb-1" style="font-size:12px;">
          <span class="${tanpa ? 'text-muted fst-italic' : 'text-secondary fw-semibold'} text-truncate"><i class="bi bi-briefcase-fill me-1"></i>${esc(name)} <span class="text-muted fw-normal">• ${item.count}x</span></span>
          <span class="fw-bold text-dark text-nowrap">${esc(rupiah(item.total))} (${percent}%)</span>
        </div>
        <div class="progress" style="height:8px;" role="progressbar" aria-label="${esc(name)}" aria-valuenow="${percent}" aria-valuemin="0" aria-valuemax="100">
          <div class="progress-bar bg-teal" style="width:${percent}%"></div>
        </div>
      </div>`;
    })
    .join('');
}

function renderLaporan() {
  qs('lap-from').value = state.range.from;
  qs('lap-to').value = state.range.to;
  refreshProyekFilter();

  const { valid, all, list } = getRangeExpenses();
  qs('laporan-invalid').classList.toggle('d-none', valid);
  qs('laporan-content').classList.toggle('d-none', !valid);
  qs('btn-report-csv').disabled = !valid;
  qs('btn-report-wa').disabled = !valid;

  if (!valid) return;

  const summary = sumByCategory(list);

  qs('lap-periode').textContent = `${formatDateShort(state.range.from)} - ${formatDateShort(state.range.to)}`;
  qs('lap-count').textContent = `${list.length} Transaksi`;
  qs('lap-total').textContent = rupiah(summary.total);
  qs('lap-tunai').textContent = rupiah(summary.tunai);
  qs('lap-transfer').textContent = rupiah(summary.transfer);
  qs('lap-kategori-list').innerHTML = kategoriBreakdownHtml(summary.totals, summary.counts, summary.total, true);
  qs('lap-proyek-list').innerHTML = proyekBreakdownHtml(all);

  const descending = [...list].sort(sortExpensesDesc);
  const empty = state.proyekFilter
    ? emptyStateHtml('bi-search', 'Tidak ada transaksi', `Tidak ada pengeluaran untuk proyek "${state.proyekFilter}" pada rentang tanggal ini.`)
    : emptyStateHtml('bi-search', 'Tidak ada transaksi', 'Tidak ada pengeluaran pada rentang tanggal ini.');
  qs('lap-list').innerHTML = descending.length ? descending.map(transactionCardHtml).join('') : empty;
}

function handleRangeChange() {
  state.range.from = qs('lap-from').value;
  state.range.to = qs('lap-to').value;
  renderLaporan();
}

function csvCell(value) {
  let text = String(value ?? '');
  if (/^[=+\-@]/.test(text)) text = `'${text}`;

  if (/[";\r\n]/.test(text)) return `"${text.replace(/"/g, '""')}"`;
  return text;
}

function buildCsv(list) {
  const lines = [
    ['Tanggal', 'Kategori', 'Proyek', 'Keterangan', 'Pekerja', 'Jenis Gaji', 'Nominal', 'Metode']
      .map(csvCell)
      .join(';'),
  ];

  for (const row of list) {
    const worker = row.kategori === 'gaji' ? workerById(row.pekerja_id) : null;
    const jenisGaji = row.kategori === 'gaji'
      ? (row.jenis_gaji === 'kasbon' ? 'Ambil Kasbon' : 'Bayar Gaji')
      : '';

    lines.push(
      [
        row.tanggal,
        KATEGORI[row.kategori] ? KATEGORI[row.kategori].label : 'Pengeluaran',
        row.proyek || '',
        row.keterangan || '',
        worker ? worker.nama : (row.kategori === 'gaji' ? 'Pekerja dihapus' : ''),
        jenisGaji,
        Number(row.nominal) || 0,
        row.metode === 'transfer' ? 'Transfer' : 'Tunai',
      ]
        .map(csvCell)
        .join(';'),
    );
  }

  return `\uFEFF${lines.join('\r\n')}\r\n`;
}

async function handleDownloadReport() {
  const { valid, list } = getRangeExpenses();
  if (!valid) {
    showToast('Rentang tanggal belum benar.', 'warning');
    return;
  }

  const filename = `laporan-kaskeluar-${state.range.from}_${state.range.to}.csv`;

  try {
    await saveTextFile(filename, buildCsv(list), 'text/csv');
    showToast('Laporan Excel siap disimpan.');
  } catch (error) {
    console.error(error);
    showToast('Gagal menyimpan laporan.', 'danger');
  }
}

function buildReportText(title, dateLine, rows) {
  const summary = sumByCategory(rows);
  const perProyek = new Map();
  for (const row of rows) {
    const name = String(row.proyek || '').trim();
    if (!name) continue;
    perProyek.set(name, (perProyek.get(name) || 0) + (Number(row.nominal) || 0));
  }

  const lines = [
    `*${title}*`,
    dateLine,
    '',
    `Total Keluar: *${rupiah(summary.total)}*`,
    `Jumlah Transaksi: ${rows.length}`,
    '',
    '*Rincian:*',
    `- Belanja Barang: ${rupiah(summary.totals.belanja)}`,
    `- Gaji & Kasbon Pekerja: ${rupiah(summary.totals.gaji)}`,
    `- Operasional Lain: ${rupiah(summary.totals.ops)}`,
    '',
    `Tunai: ${rupiah(summary.tunai)}`,
    `Transfer: ${rupiah(summary.transfer)}`,
  ];

  if (perProyek.size) {
    lines.push('', '*Per Proyek:*');
    const items = Array.from(perProyek.entries()).sort((a, b) => b[1] - a[1]);
    for (const [name, total] of items) lines.push(`- ${name}: ${rupiah(total)}`);
  }

  lines.push('', '_Dicatat dengan KasKeluar_');
  return lines.join('\n');
}

function openWhatsApp(text) {
  if (!isWaEnabled()) {
    showToast('Aktifkan fitur Laporan WA dulu di Pengaturan.', 'warning');
    return;
  }

  const number = getWaNumber();
  if (!number) {
    openSettings();
    setSettingsError('Isi nomor WhatsApp tujuan dulu, lalu ketuk Simpan.');
    qs('wa-number-input').focus();
    return;
  }

  const url = `https://wa.me/${number}?text=${encodeURIComponent(text)}`;
  openExternalUrl(url).catch((error) => {
    console.error(error);
    showToast('Tidak dapat membuka WhatsApp.', 'danger');
  });
}

function shareTodayWA() {
  const today = todayStr();
  const rows = activeExpenses().filter((row) => row.tanggal === today);
  const text = buildReportText('LAPORAN PENGELUARAN HARI INI', formatDateLong(new Date()), rows);
  openWhatsApp(text);
}

function shareRangeWA() {
  const { valid, list } = getRangeExpenses();
  if (!valid) {
    showToast('Rentang tanggal belum benar.', 'warning');
    return;
  }

  const text = buildReportText(
    'LAPORAN PENGELUARAN',
    `Periode: ${formatDateShort(state.range.from)} - ${formatDateShort(state.range.to)}`,
    list,
  );
  openWhatsApp(text);
}

async function handleBackup() {
  const stripSyncFlag = (row) => {
    const copy = { ...row };
    delete copy.synced;
    return copy;
  };

  const payload = {
    app: 'KasKeluar',
    format: 'backup-json',
    versi: 1,
    diekspor_pada: new Date().toISOString(),
    pengeluaran: state.allExpenses.map(stripSyncFlag),
    pekerja: state.allWorkers.map(stripSyncFlag),
  };

  const filename = `backup-kaskeluar-${todayStr()}.json`;

  try {
    await saveTextFile(filename, JSON.stringify(payload, null, 2), 'application/json');
    showToast('Backup siap disimpan.');
  } catch (error) {
    console.error(error);
    showToast('Gagal membuat backup.', 'danger');
  }
}

function setBackupMessage(message, type = 'info') {
  const box = qs('backup-alert');
  if (!message) {
    box.textContent = '';
    box.className = 'alert alert-info py-2 small d-none';
    return;
  }
  const tone = ['success', 'danger', 'warning', 'info'].includes(type) ? type : 'info';
  box.textContent = message;
  box.className = `alert alert-${tone} py-2 small`;
}

function renderBackup() {
  const aktif = activeExpenses().length;
  const terhapus = state.allExpenses.length - aktif;
  qs('backup-count').textContent =
    `Data di HP ini: ${aktif} catatan pengeluaran (${terhapus} terhapus) dan ${activeWorkers().length} pekerja.`;
}

/**
 * Pulihkan data dari berkas backup JSON.
 * Baris terhapus ikut dipulihkan apa adanya, dan waktu_diubah tidak diubah,
 * sehingga urutan kasbon tetap sama seperti saat backup dibuat.
 */
async function handleRestoreFile(file) {
  if (!file) return;
  setBackupMessage('');

  const MAX_SIZE = 20 * 1024 * 1024;
  if (file.size > MAX_SIZE) {
    setBackupMessage('Berkas terlalu besar (lebih dari 20 MB).', 'danger');
    return;
  }

  let text;
  try {
    text = await file.text();
  } catch (error) {
    console.error(error);
    setBackupMessage('Berkas tidak bisa dibaca. Coba salin berkas ke HP lalu pilih lagi.', 'danger');
    return;
  }

  const parsed = parseBackup(text);
  if (!parsed.ok) {
    setBackupMessage(parsed.message, 'danger');
    showToast('Pemulihan gagal.', 'danger');
    return;
  }

  const totalRows = parsed.pengeluaran.length + parsed.pekerja.length;
  if (totalRows === 0) {
    setBackupMessage('Backup ini tidak berisi data pengeluaran atau pekerja.', 'warning');
    return;
  }

  const ok = window.confirm(
    `Pulihkan ${parsed.pengeluaran.length} catatan pengeluaran dan ${parsed.pekerja.length} pekerja dari berkas backup? ` +
      'Data di HP ini dengan ID sama diganti bila versi backup lebih baru. Data lain di HP ini tidak dihapus.',
  );
  if (!ok) return;

  try {
    const expMerge = mergeBackupRows(state.allExpenses, parsed.pengeluaran);
    const workerMerge = mergeBackupRows(state.allWorkers, parsed.pekerja);

    await putMany('pengeluaran', expMerge.toPut);
    await putMany('pekerja', workerMerge.toPut);
    await reloadData();

    resetExpenseForm();
    renderBeranda();
    renderPekerja();
    renderLaporan();
    renderBackup();
    renderSyncBadge();

    const parts = [
      `${expMerge.added} catatan baru`,
      `${expMerge.updated} catatan diperbarui`,
      `${workerMerge.added} pekerja baru`,
      `${workerMerge.updated} pekerja diperbarui`,
    ];
    const keptLocal = expMerge.keptLocal + workerMerge.keptLocal;
    let message = `Pemulihan selesai: ${parts.join(', ')}.`;
    if (keptLocal > 0) message += ` ${keptLocal} baris dilewati karena data di HP lebih baru.`;
    if (parsed.tidakValid > 0) message += ` ${parsed.tidakValid} baris dilewati karena isinya tidak valid.`;

    setBackupMessage(`${message} Data yang dipulihkan akan dikirim ke server saat sinkron.`, 'success');
    showToast('Data dipulihkan dari backup.', 'success');
    triggerSync();
  } catch (error) {
    console.error(error);
    setBackupMessage('Gagal menyimpan hasil pemulihan ke penyimpanan HP. Coba lagi.', 'danger');
    showToast('Pemulihan gagal.', 'danger');
  }
}

/* ============================== PENGATURAN ============================== */

function setSettingsError(message) {
  const box = qs('settings-error');
  if (!message) {
    box.textContent = '';
    box.classList.add('d-none');
    return;
  }
  box.textContent = message;
  box.classList.remove('d-none');
}

function applyWaUi() {
  const enabled = isWaEnabled();
  qs('btn-header-wa').classList.toggle('d-none', !enabled);
  qs('wrap-report-wa').classList.toggle('d-none', !enabled);
  qs('wrap-report-csv').classList.toggle('col-12', !enabled);
  qs('wrap-report-csv').classList.toggle('col-6', enabled);
}

function openSettings() {
  setSettingsError('');
  qs('akun-nomor-input').value = getNomor();
  qs('wa-enabled-input').checked = isWaEnabled();
  const syncStatus = qs('settings-sync-status');
  if (syncStatus) syncStatus.textContent = syncStatusText();
  qs('wa-number-input').value = getWaNumber();
  qs('device-key-text').value = getDeviceKey();
  window.bootstrap.Modal.getOrCreateInstance(qs('settings-modal')).show();
}

async function handleSaveSettings(event) {
  event.preventDefault();
  setSettingsError('');

  const waEnabled = qs('wa-enabled-input').checked;
  const waInput = qs('wa-number-input').value.trim();
  const waNumber = normalizeWaNumber(waInput);

  if (waInput && !/^62\d{8,13}$/.test(waNumber)) {
    setSettingsError('Nomor WhatsApp tidak valid. Contoh: 0812-3456-7890.');
    qs('wa-number-input').focus();
    return;
  }

  if (waEnabled && !waNumber) {
    setSettingsError('Isi nomor WhatsApp tujuan dulu untuk mengaktifkan Laporan WA.');
    qs('wa-number-input').focus();
    return;
  }

  const akunInput = qs('akun-nomor-input').value.trim();
  const akunNumber = normalizeWaNumber(akunInput);

  if (akunInput && !/^62\d{8,13}$/.test(akunNumber)) {
    setSettingsError('Nomor HP/WA akun tidak valid. Contoh: 0812-3456-7890.');
    qs('akun-nomor-input').focus();
    return;
  }



  const saveButton = qs('btn-save-settings');
  if (saveButton && saveButton.disabled) return;

  let restored = false;

  if (akunNumber && akunNumber !== getNomor()) {
    if (saveButton) saveButton.disabled = true;
    try {
      const result = await registerNomor(akunNumber);
      restored = result.pulih;
    } catch (error) {
      setSettingsError(error instanceof Error ? error.message : 'Gagal menyimpan nomor. Coba lagi.');
      return;
    } finally {
      if (saveButton) saveButton.disabled = false;
    }
  } else if (!akunNumber && getNomor()) {
    setNomor('');
  }

  setWaNumber(waNumber);
  setWaEnabled(waEnabled);
  applyWaUi();
  setApiBase(DEFAULT_API_BASE);
  window.bootstrap.Modal.getOrCreateInstance(qs('settings-modal')).hide();

  if (restored) {
    try {
      await reloadData();
      renderCurrentDataPage();
    } catch (error) {
      console.error('Gagal membaca data lokal setelah memulihkan nomor.', error);
    }
  }

  state.sync = {
    ...state.sync,
    state: navigator.onLine === false ? 'offline' : 'idle',
  };
  renderSyncBadge();

  showToast(
    restored ? 'Nomor dikenali. Mengambil data lama dari server...' : 'Pengaturan disimpan. Mulai sinkron...',
    'success',
  );
  triggerSync();
}

async function manualSync() {
  const button = qs('btn-sync-now');
  if (button.disabled) return;

  const original = button.innerHTML;
  button.disabled = true;
  button.innerHTML = '<span class="spinner-border spinner-border-sm me-1" aria-hidden="true"></span>Menyinkronkan...';

  try {
    const result = await syncNow();

    if (result.ok) {
      if (result.pending > 0) showToast(`Sinkron selesai. ${result.pending} data masih menunggu.`, 'warning');
      else showToast('Sinkron selesai.', 'success');
    } else if (result.state === 'disabled') {
      showToast('Sinkron nonaktif. Aktifkan di Pengaturan.', 'warning');
    } else {
      showToast(result.message || 'Belum bisa sinkron. Data tetap tersimpan di HP.', 'warning');
    }
  } finally {
    button.disabled = false;
    button.innerHTML = original;
  }
}

/* ============================== LAYAR AWAL NOMOR ============================== */

function showNomorGateError(message) {
  const box = qs('nomor-gate-error');
  if (!message) {
    box.textContent = '';
    box.classList.add('d-none');
    return;
  }
  box.textContent = message;
  box.classList.remove('d-none');
}

function openNomorGate() {
  showNomorGateError('');
  qs('nomor-gate-input').value = getNomor();
  qs('nomor-gate').classList.remove('d-none');
  document.body.classList.add('overflow-hidden');
  qs('nomor-gate-input').focus();
}

function closeNomorGate() {
  qs('nomor-gate').classList.add('d-none');
  document.body.classList.remove('overflow-hidden');
}

async function handleNomorGateSubmit(event) {
  event.preventDefault();
  showNomorGateError('');

  const input = qs('nomor-gate-input');
  const value = input.value.trim();
  const nomor = normalizeWaNumber(value);

  if (!value) {
    showNomorGateError('Isi nomor HP/WA dulu.');
    input.focus();
    return;
  }

  if (!/^62\d{8,13}$/.test(nomor)) {
    showNomorGateError('Nomor HP/WA tidak valid. Contoh: 0812-3456-7890.');
    input.focus();
    return;
  }

  const button = qs('btn-nomor-gate-submit');
  if (button.disabled) return;
  const original = button.innerHTML;
  button.disabled = true;
  button.innerHTML = '<span class="spinner-border spinner-border-sm me-1" aria-hidden="true"></span>Memeriksa...';

  try {
    const result = await registerNomor(value);
    setNomorGateDone(true);
    closeNomorGate();
    await reloadData();
    renderCurrentDataPage();
    renderSyncBadge();
    showToast(
      result.pulih ? 'Nomor dikenali. Mengambil data lama dari server...' : 'Nomor tersimpan. Mulai sinkron...',
      'success',
    );
    triggerSync();
  } catch (error) {
    showNomorGateError(error instanceof Error ? error.message : 'Gagal memeriksa nomor. Coba lagi.');
  } finally {
    button.disabled = false;
    button.innerHTML = original;
  }
}

function handleNomorGateSkip() {
  setNomorGateDone(true);
  closeNomorGate();
  showToast('Nomor belum diisi. Isi nanti di Pengaturan.', 'info');
  if (getApiBase()) triggerSync();
}

async function copyDeviceKey() {
  const text = getDeviceKey();

  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(text);
    } else {
      const area = document.createElement('textarea');
      area.value = text;
      area.style.position = 'fixed';
      area.style.opacity = '0';
      document.body.appendChild(area);
      area.select();
      document.execCommand('copy');
      area.remove();
    }
    showToast('Kunci perangkat disalin.', 'success');
  } catch (error) {
    console.error(error);
    showToast('Gagal menyalin. Salin kunci secara manual dari kotak teks.', 'warning');
  }
}

/* ============================== EVENT ============================== */

function setupEventListeners() {
  qsa('[data-nav]').forEach((button) => {
    button.addEventListener('click', () => switchPage(button.dataset.nav));
  });

  qs('nav-catat').addEventListener('click', openNewExpense);
  qs('btn-backup-download').addEventListener('click', handleBackup);
  qs('btn-restore-file').addEventListener('click', () => qs('restore-file-input').click());
  qs('restore-file-input').addEventListener('change', (event) => {
    const input = event.target;
    const file = input.files && input.files[0];
    input.value = '';
    void handleRestoreFile(file);
  });
  qs('btn-header-wa').addEventListener('click', shareTodayWA);
  qs('btn-settings').addEventListener('click', openSettings);
  const dismissUpdate = qs('btn-dismiss-update');
  if (dismissUpdate) dismissUpdate.addEventListener('click', () => {
    const banner = qs('update-banner');
    if (banner) banner.classList.add('d-none');
  });
  const updateNow = qs('btn-update-now');
  if (updateNow) updateNow.addEventListener('click', () => {
    if (state.pendingUpdate) showUpdateModal(state.pendingUpdate);
  });
  const updateModalNow = qs('btn-update-modal-now');
  if (updateModalNow) updateModalNow.addEventListener('click', () => {
    void installAppUpdate();
  });
  [qs('expense-nominal'), qs('worker-upah')].forEach((input) => {
    if (!input) return;
    input.addEventListener('input', () => applyNominalMask(input));
  });
  qs('nomor-gate-form').addEventListener('submit', handleNomorGateSubmit);
  qs('btn-nomor-gate-skip').addEventListener('click', handleNomorGateSkip);
  qs('sync-badge').addEventListener('click', () => {
    triggerSync();
  });
  qs('btn-see-all').addEventListener('click', () => switchPage('laporan'));

  // Beranda & Laporan: ketuk kartu transaksi untuk mengubah.
  for (const containerId of ['home-recent', 'lap-list']) {
    qs(containerId).addEventListener('click', (event) => {
      const card = event.target.closest('[data-edit-expense]');
      if (card) editExpense(card.dataset.editExpense);
    });
  }

  // Form Catat.
  qsa('.cat-tab').forEach((button) => {
    button.addEventListener('click', () => {
      state.kategori = button.dataset.kategori;
      applyKategoriUI();
    });
  });

  qs('pekerja-select').addEventListener('change', updateKasbonHint);
  qsa('input[name="jenisGaji"]').forEach((radio) => {
    radio.addEventListener('change', () => {
      if (radio.checked) {
        state.jenisGaji = radio.value;
        updateKasbonHint();
      }
    });
  });
  qsa('input[name="metode"]').forEach((radio) => {
    radio.addEventListener('change', () => {
      if (radio.checked) state.metode = radio.value;
    });
  });

  qs('expense-form').addEventListener('submit', handleSaveExpense);
  qs('btn-delete-expense').addEventListener('click', handleDeleteExpense);
  qs('btn-cancel-edit').addEventListener('click', openNewExpense);

  // Pekerja.
  qs('btn-add-worker').addEventListener('click', () => openWorkerModal(null));
  qs('worker-form').addEventListener('submit', handleSaveWorker);
  qs('pekerja-list').addEventListener('click', (event) => {
    const editButton = event.target.closest('[data-edit-worker]');
    if (editButton) {
      const worker = workerById(editButton.dataset.editWorker);
      if (worker) openWorkerModal(worker);
      return;
    }

    const deleteButton = event.target.closest('[data-delete-worker]');
    if (deleteButton) void handleDeleteWorker(deleteButton.dataset.deleteWorker);
  });
  qs('worker-modal').addEventListener('hidden.bs.modal', () => {
    state.editingWorkerId = null;
  });

  // Laporan.
  qs('lap-from').addEventListener('change', handleRangeChange);
  qs('lap-to').addEventListener('change', handleRangeChange);
  qs('lap-proyek').addEventListener('change', handleProyekFilterChange);
  qs('btn-report-csv').addEventListener('click', handleDownloadReport);
  qs('btn-report-wa').addEventListener('click', shareRangeWA);

  // Pengaturan.
  qs('settings-form').addEventListener('submit', handleSaveSettings);
  qs('btn-sync-now').addEventListener('click', manualSync);
  qs('btn-copy-key').addEventListener('click', copyDeviceKey);
  qs('settings-modal').addEventListener('hidden.bs.modal', () => setSettingsError(''));

  // Sinkron saat koneksi kembali.
  window.addEventListener('online', () => {
    renderSyncBadge();
    triggerSync();
  });
  window.addEventListener('offline', renderSyncBadge);
}

function hasNativeUpdater() {
  const updater = window.Capacitor && window.Capacitor.Plugins ? window.Capacitor.Plugins.Updater : null;
  return Boolean(updater && typeof updater.installUpdate === 'function');
}

function setUpdateError(message) {
  const box = qs('update-modal-error');
  if (!box) return;
  if (!message) {
    box.textContent = '';
    box.classList.add('d-none');
    return;
  }
  box.textContent = message;
  box.classList.remove('d-none');
}

function setUpdateBusy(busy) {
  const modalButton = qs('btn-update-modal-now');
  const bannerButton = qs('btn-update-now');
  if (modalButton) {
    modalButton.disabled = busy;
    modalButton.innerHTML = busy
      ? '<span class="spinner-border spinner-border-sm me-1" aria-hidden="true"></span>Mengunduh...'
      : '<i class="bi bi-cloud-arrow-down me-1"></i>Perbarui Sekarang';
  }
  if (bannerButton) bannerButton.disabled = busy;
}

function showUpdateModal(info) {
  const modalEl = qs('update-modal');
  if (!modalEl || !info || !window.bootstrap) return;

  const title = qs('update-modal-title');
  const version = qs('update-modal-version');
  const notes = qs('update-modal-notes');
  const hint = qs('update-modal-hint');

  if (title) title.textContent = `Pembaruan Versi ${info.version}`;
  if (version) version.textContent = `Versi terpasang ${APP_VERSION} → versi baru ${info.version}.`;
  if (notes) {
    if (info.notes) {
      notes.textContent = info.notes;
      notes.classList.remove('d-none');
    } else {
      notes.textContent = '';
      notes.classList.add('d-none');
    }
  }
  if (hint) {
    hint.textContent = hasNativeUpdater()
      ? 'Tekan Perbarui Sekarang. Aplikasi mengunduh pembaruan lalu membuka pemasangan; cukup konfirmasi pasang. Data Anda tetap aman.'
      : 'Tekan Perbarui Sekarang untuk membuka unduhan aplikasi versi terbaru.';
  }

  setUpdateError('');
  setUpdateBusy(false);
  window.bootstrap.Modal.getOrCreateInstance(modalEl).show();
}

function showUpdateBanner(info) {
  const banner = qs('update-banner');
  if (banner && info) {
    state.pendingUpdate = info;
    const text = qs('update-banner-text');
    const link = qs('update-banner-link');
    const btn = qs('btn-update-now');
    if (text) text.textContent = info.notes ? info.notes : 'Data Anda tetap aman di server. Pasang versi terbaru bila siap.';
    if (link && info.url && !hasNativeUpdater()) {
      link.href = info.url;
      link.classList.remove('d-none');
    } else if (link) {
      link.classList.add('d-none');
    }
    if (btn && info.url) {
      btn.classList.remove('d-none');
    }
    banner.classList.remove('d-none');
  }
  showUpdateModal(info);
}

async function installAppUpdate() {
  const info = state.pendingUpdate;
  if (!info || !info.url) {
    setUpdateError('Tautan pembaruan belum tersedia. Coba lagi nanti.');
    return;
  }

  setUpdateError('');
  const updater = window.Capacitor && window.Capacitor.Plugins ? window.Capacitor.Plugins.Updater : null;

  if (!updater || typeof updater.installUpdate !== 'function') {
    window.open(info.url, '_blank', 'noopener');
    return;
  }

  setUpdateBusy(true);
  try {
    await updater.installUpdate({ url: info.url });
    const modalEl = qs('update-modal');
    if (modalEl && window.bootstrap) {
      window.bootstrap.Modal.getOrCreateInstance(modalEl).hide();
    }
    showToast('Unduhan selesai. Ikuti petunjuk pemasangan di layar.', 'success');
  } catch (error) {
    const raw = error && error.message ? String(error.message) : 'Gagal memasang pembaruan.';
    const message = /tidak dikenal|unknown/i.test(raw)
      ? 'Izinkan KasKeluar memasang aplikasi dari sumber tidak dikenal di Pengaturan, lalu tekan Perbarui Sekarang lagi.'
      : raw;
    setUpdateError(message);
  } finally {
    setUpdateBusy(false);
  }
}

/* ============================== MULAI ============================== */

async function init() {
  await initStore();
  await reloadData();

  const now = new Date();
  state.range = { from: monthStartStr(now), to: todayStr(now) };

  setupEventListeners();
  resetExpenseForm();
  applyWaUi();
  renderBeranda();
  renderPekerja();
  renderLaporan();
  renderBackup();

  state.sync = {
    state: navigator.onLine === false ? 'offline' : 'idle',
    pending: getPendingCount(),
    lastSync: null,
  };
  renderSyncBadge();

  onSyncStatus(handleSyncStatus);

  if (!isNomorGateDone()) {
    openNomorGate();
  } else {
    triggerSync();
  }

  // Cek versi aplikasi di latar belakang. Tidak memblokir penggunaan.
  void checkAppVersion().then((info) => {
    if (info) showUpdateBanner(info);
  });
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init);
} else {
  void init();
}
