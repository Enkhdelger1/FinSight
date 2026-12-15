/**
 * Currency conversion.
 *
 * Live rates come from a free exchange-rate API (open.er-api.com by default) and are cached in the
 * `exchange_rates` table. If the API is unreachable the most recent cached rates are used, and
 * failing that a bundled table of approximate rates, so the app always works offline.
 */
import config from '../config.js';
import { query } from '../db.js';

export const SUPPORTED_CURRENCIES = [
  'USD', 'EUR', 'MNT', 'GBP', 'JPY', 'CNY', 'KRW', 'RUB', 'AUD', 'CAD',
  'CHF', 'SGD', 'HKD', 'INR', 'TRY', 'KZT', 'THB', 'AED',
];

// Approximate USD-based fallback rates (units per 1 USD) — used only when no live/cached rates exist.
export const FALLBACK_RATES = {
  USD: 1, EUR: 0.92, MNT: 3450, GBP: 0.79, JPY: 150, CNY: 7.2, KRW: 1380, RUB: 92, AUD: 1.52,
  CAD: 1.36, CHF: 0.88, SGD: 1.34, HKD: 7.8, INR: 83, TRY: 32, KZT: 470, THB: 36, AED: 3.67,
};

const BASE = 'USD';
let memory = null; // { rates, provider, fetchedAt }

async function fetchLive() {
  const res = await fetch(`${config.ratesApiUrl}/${BASE}`, { signal: AbortSignal.timeout(8000) });
  if (!res.ok) throw new Error(`rates API responded ${res.status}`);
  const body = await res.json();
  const rates = body.rates || body.conversion_rates;
  if (!rates || typeof rates.EUR !== 'number') throw new Error('unexpected rates payload');
  return { rates, provider: body.provider || new URL(config.ratesApiUrl).host };
}

/** Get USD-based rates, refreshing from the API when the cache is older than the TTL. */
export async function getRates({ force = false } = {}) {
  const ttlMs = config.ratesTtlHours * 3600 * 1000;
  if (!force && memory && Date.now() - memory.fetchedAt.getTime() < ttlMs) return memory;

  const { rows } = await query('SELECT rates, provider, fetched_at FROM exchange_rates WHERE base = $1', [BASE]);
  const cached = rows[0] ? { rates: rows[0].rates, provider: rows[0].provider, fetchedAt: rows[0].fetched_at } : null;
  if (!force && cached && Date.now() - cached.fetchedAt.getTime() < ttlMs) return (memory = cached);

  try {
    const live = await fetchLive();
    const r = await query(
      `INSERT INTO exchange_rates (base, rates, provider, fetched_at) VALUES ($1, $2, $3, now())
       ON CONFLICT (base) DO UPDATE SET rates = EXCLUDED.rates, provider = EXCLUDED.provider, fetched_at = now()
       RETURNING fetched_at`,
      [BASE, live.rates, live.provider],
    );
    return (memory = { rates: live.rates, provider: live.provider, fetchedAt: r.rows[0].fetched_at });
  } catch (err) {
    console.warn(`[currency] live rates unavailable (${err.message}); using ${cached ? 'cached' : 'fallback'} rates`);
    if (cached) return (memory = { ...cached, stale: true });
    return (memory = { rates: FALLBACK_RATES, provider: 'fallback', fetchedAt: new Date(), stale: true });
  }
}

/** Pure conversion helper using USD-based cross rates. */
export function rateBetween(rates, from, to) {
  if (from === to) return 1;
  const f = rates[from];
  const t = rates[to];
  if (!f || !t) throw Object.assign(new Error(`Unsupported currency ${!f ? from : to}`), { status: 400 });
  return t / f;
}

export async function getRate(from, to) {
  const { rates } = await getRates();
  return rateBetween(rates, from, to);
}

export async function convert(amount, from, to) {
  const rate = await getRate(from, to);
  return { rate, amount: Math.round(amount * rate * 100) / 100 };
}
