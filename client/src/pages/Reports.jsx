import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { api } from '../api';
import { useAuth } from '../auth';
import { useApi } from '../hooks';
import { money, percent, date, todayIso } from '../format';
import { categoryName } from '../categoryName';
import { CategoryBars, MonthlyBars } from '../components/charts';
import Icon from '../components/Icon';

const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
function presetRange(p) {
  const now = new Date();
  const y = now.getFullYear();
  const m = now.getMonth();
  switch (p) {
    case 'lastMonth': return { from: iso(new Date(y, m - 1, 1)), to: iso(new Date(y, m, 0)) };
    case 'last3': return { from: iso(new Date(y, m - 2, 1)), to: todayIso() };
    case 'thisYear': return { from: `${y}-01-01`, to: todayIso() };
    default: return { from: iso(new Date(y, m, 1)), to: todayIso() };
  }
}

export default function Reports() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const cur = user.base_currency;
  const [preset, setPreset] = useState('thisMonth');
  const [range, setRange] = useState(presetRange('thisMonth'));
  const { data: s } = useApi('/analytics/summary', range, [cur]);
  const { data: trend } = useApi('/analytics/trend', { months: 12 }, [cur]);

  const choose = (p) => { setPreset(p); if (p !== 'custom') setRange(presetRange(p)); };
  const automationTotal = s ? (s.bySource.receipt || 0) + (s.bySource.manual || 0) : 0;

  return (
    <div className="page report">
      <div className="page-head">
        <div>
          <h1>{t('reports.title')}</h1>
          <p className="muted">{date(range.from)} – {date(range.to)} · {cur}</p>
        </div>
        <div className="actions no-print">
          <button type="button" className="btn btn-ghost" onClick={() => api.download('/analytics/export.csv', range, `expenses-${range.from}-${range.to}.csv`)}><Icon name="download" /> {t('reports.export')}</button>
          <button type="button" className="btn btn-primary" onClick={() => window.print()}><Icon name="print" /> {t('reports.print')}</button>
        </div>
      </div>

      <div className="card filters no-print">
        <div className="segmented" role="group" aria-label={t('reports.period')}>
          {['thisMonth', 'lastMonth', 'last3', 'thisYear', 'custom'].map((p) => (
            <button key={p} type="button" className={preset === p ? 'active' : ''} onClick={() => choose(p)}>{t(`reports.${p}`)}</button>
          ))}
        </div>
        {preset === 'custom' && (
          <>
            <label className="inline-field">{t('common.from')} <input type="date" value={range.from} max={range.to} onChange={(e) => setRange((r) => ({ ...r, from: e.target.value }))} /></label>
            <label className="inline-field">{t('common.to')} <input type="date" value={range.to} min={range.from} onChange={(e) => setRange((r) => ({ ...r, to: e.target.value }))} /></label>
          </>
        )}
      </div>

      {s && (
        <>
          <section className="stat-row">
            <div className="card stat hero"><span className="stat-label">{t('reports.total')}</span><strong className="stat-value">{money(s.total, cur)}</strong>
              {s.change != null && <span className={`delta ${s.change > 0 ? 'up' : 'down'}`}>{s.change > 0 ? '▲' : '▼'} {percent(Math.abs(s.change))} <span className="muted">{t('reports.previous')}: {money(s.previous.total, cur)}</span></span>}
            </div>
            <div className="card stat"><span className="stat-label">{t('reports.count')}</span><strong className="stat-value">{s.count}</strong></div>
            <div className="card stat"><span className="stat-label">{t('reports.avgDay')}</span><strong className="stat-value">{money(s.avgPerDay, cur)}</strong></div>
            <div className="card stat"><span className="stat-label">{t('reports.avgExpense')}</span><strong className="stat-value">{money(s.avgPerExpense, cur)}</strong>
              <span className="muted small">{t('reports.largest')}: {money(s.largest, cur)}</span></div>
          </section>

          {s.count === 0 ? <div className="card"><p className="muted">{t('reports.noData')}</p></div> : (
            <section className="grid-report">
              <div className="card">
                <h3 className="card-title">{t('reports.categoryBreakdown')}</h3>
                <CategoryBars rows={s.byCategory} currency={cur} max={8} />
              </div>
              <div className="card">
                <h3 className="card-title">{t('reports.categoryBreakdown')}</h3>
                <table className="table compact">
                  <thead><tr><th>{t('common.category')}</th><th className="num">{t('reports.count')}</th><th className="num">{t('common.total')}</th><th className="num">{t('reports.share')}</th></tr></thead>
                  <tbody>
                    {s.byCategory.map((c) => (
                      <tr key={c.category_id ?? 'none'}><td>{c.icon} {categoryName(t, c)}</td><td className="num">{c.count}</td><td className="num">{money(c.total, cur)}</td><td className="num">{percent(c.share)}</td></tr>
                    ))}
                  </tbody>
                  <tfoot><tr><th>{t('common.total')}</th><th className="num">{s.count}</th><th className="num">{money(s.total, cur)}</th><th className="num">100%</th></tr></tfoot>
                </table>
              </div>
              <div className="card">
                <h3 className="card-title">{t('reports.topMerchants')}</h3>
                <ol className="ranked">
                  {s.topMerchants.map((m) => (
                    <li key={m.merchant}><span className="grow">{m.merchant} <small className="muted">×{m.count}</small></span><strong>{money(m.total, cur)}</strong></li>
                  ))}
                </ol>
              </div>
              <div className="card">
                <h3 className="card-title">{t('reports.automation')}</h3>
                <div className="automation">
                  <div className="split-bar" aria-hidden>
                    <div style={{ flex: s.bySource.receipt || 0 }} className="split-a" />
                    <div style={{ flex: s.bySource.manual || 0 }} className="split-b" />
                  </div>
                  <ul className="legend-list">
                    <li><span className="swatch split-a" /> {t('reports.fromReceipts')}: <strong>{s.bySource.receipt || 0}</strong> ({automationTotal ? Math.round(((s.bySource.receipt || 0) / automationTotal) * 100) : 0}%)</li>
                    <li><span className="swatch split-b" /> {t('reports.manual')}: <strong>{s.bySource.manual || 0}</strong></li>
                  </ul>
                </div>
              </div>
            </section>
          )}
        </>
      )}

      {trend && (
        <div className="card">
          <h3 className="card-title">{t('reports.trend')}</h3>
          <MonthlyBars months={trend.months} totals={trend.totals} currency={cur} height={260} />
        </div>
      )}
      <p className="muted small print-only">{t('reports.generated', { date: date(todayIso()) })} · FinSight · {user.name}</p>
    </div>
  );
}
