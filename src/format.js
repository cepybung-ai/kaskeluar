export const KATEGORI = {
  belanja: {
    label: 'Belanja Barang',
    icon: 'bi-bag-fill',
    iconWrap: 'bg-warning-subtle text-warning',
    bar: 'bg-warning',
  },
  gaji: {
    label: 'Gaji & Kasbon Pekerja',
    icon: 'bi-person-badge-fill',
    iconWrap: 'bg-success-subtle text-success',
    bar: 'bg-teal',
  },
  ops: {
    label: 'Operasional Lain',
    icon: 'bi-lightning-charge-fill',
    iconWrap: 'bg-info-subtle text-info',
    bar: 'bg-info',
  },
};

export function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (ch) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  }[ch]));
}

export function pad2(number) {
  return String(number).padStart(2, '0');
}

/** Tanggal lokal HP dalam format YYYY-MM-DD. */
export function todayStr(date = new Date()) {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

/** Tanggal 1 bulan berjalan dalam format YYYY-MM-DD. */
export function monthStartStr(date = new Date()) {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-01`;
}

export function parseLocalDate(value) {
  const parts = String(value || '').split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return null;
  const date = new Date(parts[0], parts[1] - 1, parts[2]);
  return Number.isNaN(date.getTime()) ? null : date;
}

const rpFormatter = new Intl.NumberFormat('id-ID', {
  style: 'currency',
  currency: 'IDR',
  maximumFractionDigits: 0,
});

export function rupiah(value) {
  return rpFormatter.format(Number(value) || 0).replace(/\u00a0/g, ' ');
}

export function formatDateShort(value) {
  const date = parseLocalDate(value);
  if (!date) return '-';
  return new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short', year: 'numeric' }).format(date);
}

export function formatDateLong(date = new Date()) {
  return new Intl.DateTimeFormat('id-ID', {
    weekday: 'long',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(date);
}

export function formatTime(iso) {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat('id-ID', { hour: '2-digit', minute: '2-digit', hour12: false })
    .format(date)
    .replace('.', ':');
}

export function titleCase(text) {
  const value = String(text || '');
  return value ? value.charAt(0).toUpperCase() + value.slice(1) : '';
}
