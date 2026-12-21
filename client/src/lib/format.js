const TZ = 'Asia/Kolkata';

export const todayStr = () => new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date());

export function addDays(dateStr, n) {
  const d = new Date(`${dateStr}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export const weekdayOf = (dateStr) => new Date(`${dateStr}T00:00:00Z`).getUTCDay();

export function fmtDate(d, opts = {}) {
  if (!d) return '—';
  const s = String(d);
  const date = /^\d{4}-\d{2}-\d{2}$/.test(s) ? new Date(`${s}T00:00:00Z`) : new Date(s);
  return date.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', timeZone: /^\d{4}-\d{2}-\d{2}$/.test(s) ? 'UTC' : TZ, ...opts });
}

export function fmtDateTime(d) {
  if (!d) return '—';
  return new Date(d).toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: TZ });
}

export function fmtTime(t) {
  if (!t) return '—';
  const [h, m] = String(t).split(':').map(Number);
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${h >= 12 ? 'PM' : 'AM'}`;
}

export const inr = (n, digits = 0) =>
  `₹${Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: digits, maximumFractionDigits: 2 })}`;

export const inrCompact = (n) => {
  const v = Number(n || 0);
  if (v >= 1e7) return `₹${(v / 1e7).toFixed(1)}Cr`;
  if (v >= 1e5) return `₹${(v / 1e5).toFixed(1)}L`;
  if (v >= 1e3) return `₹${(v / 1e3).toFixed(1)}k`;
  return `₹${v}`;
};

export const cap = (s) => (s ? String(s).replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()) : '');

export const METHODS = {
  cash: 'Cash', upi: 'UPI', debit_card: 'Debit Card', credit_card: 'Credit Card', online: 'Online Payment', bank_transfer: 'Bank Transfer', other: 'Other',
};
export const METHOD_COLORS = {
  cash: '#16935f', upi: '#1677c9', debit_card: '#7c3aed', credit_card: '#db2777', online: '#f59e0b', bank_transfer: '#16a34a', other: '#64748b',
};

/** Appointments start every 10 minutes (09:00, 09:10, 09:20 ...). The server enforces the same interval. */
export const APPOINTMENT_INTERVAL_MINUTES = 10;

export const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export const telHref = (phone) => `tel:${String(phone || '').replace(/[^\d+]/g, '')}`;
export const waHref = (number, text = '') => {
  const d = String(number || '').replace(/\D/g, '');
  if (!d) return null;
  // 10 digits, or 11 with a leading 0 (09555405839): Indian numbers get the 91 country code that wa.me needs.
  const full = d.length === 10 ? `91${d}` : d.length === 11 && d.startsWith('0') ? `91${d.slice(1)}` : d;
  return `https://wa.me/${full}${text ? `?text=${encodeURIComponent(text)}` : ''}`;
};
export const mapEmbed = (q) => `https://www.google.com/maps?q=${encodeURIComponent(q)}&output=embed`;
export const mapLink = (q) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}`;

/** The clinic's phone numbers (primary first) as { href, display } pairs, skipping any that are not set. */
export const clinicPhones = (c = {}) =>
  [
    [c.phone, c.phoneDisplay],
    [c.phone2, c.phone2Display],
  ]
    .filter(([p]) => p && String(p).replace(/\D/g, '').length >= 10)
    .map(([p, d]) => ({ href: telHref(p), display: d || p }));
