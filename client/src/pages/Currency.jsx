import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { api } from '../api';
import { useAuth } from '../auth';
import { useApi, CURRENCIES } from '../hooks';
import { money, number, date } from '../format';
import Icon from '../components/Icon';

export default function Currency() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const [amount, setAmount] = useState(100);
  const [from, setFrom] = useState(user.base_currency === 'USD' ? 'EUR' : 'USD');
  const [to, setTo] = useState(user.base_currency);
  const [result, setResult] = useState(null);
  const { data: rates } = useApi('/currency/rates', { base: user.base_currency });

  useEffect(() => {
    if (!(amount >= 0)) return undefined;
    const id = setTimeout(() => api.get('/currency/convert', { amount, from, to }).then(setResult).catch(() => setResult(null)), 250);
    return () => clearTimeout(id);
  }, [amount, from, to]);

  return (
    <div className="page">
      <div className="page-head">
        <div><h1>{t('currency.title')}</h1><p className="muted">{t('currency.subtitle')}</p></div>
      </div>

      <div className="card converter">
        <label className="field"><span>{t('currency.amount')}</span>
          <input type="number" min="0" step="any" value={amount} onChange={(e) => setAmount(e.target.value)} /></label>
        <label className="field"><span>{t('currency.from')}</span>
          <select value={from} onChange={(e) => setFrom(e.target.value)}>{CURRENCIES.map((c) => <option key={c}>{c}</option>)}</select></label>
        <button type="button" className="icon-btn swap-btn" onClick={() => { setFrom(to); setTo(from); }} aria-label={t('currency.swap')} title={t('currency.swap')}>
          <Icon name="swap" />
        </button>
        <label className="field"><span>{t('currency.to')}</span>
          <select value={to} onChange={(e) => setTo(e.target.value)}>{CURRENCIES.map((c) => <option key={c}>{c}</option>)}</select></label>
        <div className="converter-result">
          <span className="stat-label">{t('currency.result')}</span>
          <strong>{result ? money(result.result, to) : '—'}</strong>
          {result && <small className="muted">{t('currency.rate', { from, to, rate: number(result.rate, 6) })}</small>}
        </div>
      </div>

      {rates && (
        <div className="card">
          <h3 className="card-title">{t('currency.rates', { base: rates.base })}</h3>
          <p className="muted small">
            {rates.stale && <><Icon name="warning" size={12} /> {t('currency.stale')} · </>}
            {t('currency.updated', { date: date(rates.fetchedAt, { dateStyle: 'medium', timeStyle: 'short' }), provider: rates.provider })}
          </p>
          <div className="rates-grid">
            {Object.entries(rates.rates).filter(([c]) => c !== rates.base).map(([c, r]) => (
              <div key={c} className="rate-tile">
                <strong>{c}</strong>
                <span>{number(r, r < 1 ? 6 : 2)}</span>
                <small className="muted">1 {c} = {number(1 / r, 1 / r < 1 ? 6 : 2)} {rates.base}</small>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
