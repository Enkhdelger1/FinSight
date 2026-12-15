import i18n from './i18n';

const locale = () => (i18n.language === 'mn' ? 'mn-MN' : 'en-US');
const ZERO_DECIMAL = new Set(['MNT', 'JPY', 'KRW']);

export function money(amount, currency = 'USD', { compact = false } = {}) {
  if (amount == null || Number.isNaN(amount)) return '—';
  const digits = ZERO_DECIMAL.has(currency) ? 0 : 2;
  try {
    return new Intl.NumberFormat(locale(), {
      style: 'currency', currency, currencyDisplay: 'narrowSymbol',
      minimumFractionDigits: compact ? 0 : digits, maximumFractionDigits: compact ? 1 : digits,
      notation: compact ? 'compact' : 'standard',
    }).format(amount);
  } catch {
    return `${Number(amount).toFixed(digits)} ${currency}`;
  }
}

export const number = (n, digits = 0) => new Intl.NumberFormat(locale(), { maximumFractionDigits: digits }).format(n);
export const percent = (n) => `${number(n, 1)}%`;

// Many browsers ship no Mongolian month names in Intl, so Mongolian dates are formatted by hand
// in the standard form "2026 оны 12-р сарын 15".
const mnMonth = (m) => `${m}-р сар`;

export function date(iso, opts = { year: 'numeric', month: 'short', day: 'numeric' }) {
  if (!iso) return '—';
  const s = String(iso);
  const d = s.length > 10 ? new Date(s) : new Date(`${s}T00:00:00`);
  if (i18n.language === 'mn') {
    const y = d.getFullYear(); const m = d.getMonth() + 1; const day = d.getDate();
    const time = opts.timeStyle ? ` ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}` : '';
    if (!opts.year && !opts.dateStyle) return `${m}/${day}`;
    return `${y} оны ${m}-р сарын ${day}${time}`;
  }
  return new Intl.DateTimeFormat(locale(), opts).format(d);
}

export function monthLabel(ym) {
  const [y, m] = ym.split('-').map(Number);
  if (i18n.language === 'mn') return `${String(y).slice(2)}/${mnMonth(m)}`;
  return new Intl.DateTimeFormat(locale(), { month: 'short', year: '2-digit' }).format(new Date(y, m - 1, 1));
}

export function monthLong(d = new Date()) {
  if (i18n.language === 'mn') return `${d.getFullYear()} оны ${mnMonth(d.getMonth() + 1)}`;
  return new Intl.DateTimeFormat(locale(), { month: 'long', year: 'numeric' }).format(d);
}

export const todayIso = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
export const monthStartIso = () => `${todayIso().slice(0, 7)}-01`;
