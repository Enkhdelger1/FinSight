import { useCallback, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../auth';
import { useApi, useDataChanged } from '../hooks';
import { money, percent, monthStartIso, todayIso, date, monthLong } from '../format';
import { categoryName } from '../categoryName';
import { CategoryBars, MonthlyBars, PaceChart, Meter } from '../components/charts';
import InsightList from '../components/InsightList';
import ExpenseForm from '../components/ExpenseForm';
import Modal from '../components/Modal';
import Icon from '../components/Icon';

function lastDayOfMonth() {
  const d = new Date();
  const last = new Date(d.getFullYear(), d.getMonth() + 1, 0);
  return `${todayIso().slice(0, 7)}-${String(last.getDate()).padStart(2, '0')}`;
}

export default function Dashboard() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const cur = user.base_currency;
  const [adding, setAdding] = useState(false);
  const [toast, setToast] = useState(null);
  const [v, setV] = useState(0);
  const bump = useCallback(() => setV((x) => x + 1), []);
  useDataChanged(bump);

  const summary = useApi('/analytics/summary', { from: monthStartIso(), to: todayIso(), compare: 'month' }, [v, cur]);
  const trend = useApi('/analytics/trend', { months: 12 }, [v, cur]);
  const daily = useApi('/analytics/daily', { from: monthStartIso(), to: lastDayOfMonth() }, [v, cur]);
  const insights = useApi('/analytics/insights', null, [v, cur]);
  const budgets = useApi('/budgets', null, [v, cur]);
  const recent = useApi('/expenses', { pageSize: 6 }, [v, cur]);

  const s = summary.data;
  const overall = budgets.data?.find((b) => b.category_id == null);
  const monthName = monthLong();

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>{t('dashboard.greeting', { name: user.name.split(' ')[0] })}</h1>
          <p className="muted">{t('dashboard.subtitle', { month: monthName })}</p>
        </div>
        <div className="actions">
          <Link to="/scan" className="btn btn-ghost"><Icon name="scan" /> {t('dashboard.scanReceipt')}</Link>
          <button type="button" className="btn btn-primary" onClick={() => setAdding(true)}><Icon name="plus" /> {t('dashboard.addExpense')}</button>
        </div>
      </div>

      {toast && <div className="alert alert-warning" role="status"><Icon name="warning" /> {toast}</div>}

      <section className="stat-row">
        <div className="card stat hero">
          <span className="stat-label">{t('dashboard.spentThisMonth')}</span>
          <strong className="stat-value">{s ? money(s.total, cur) : '—'}</strong>
          {s?.change != null && (
            <span className={`delta ${s.change > 0 ? 'up' : 'down'}`}>
              {s.change > 0 ? '▲' : '▼'} {percent(Math.abs(s.change))} <span className="muted">{t('dashboard.vsLastPeriod')}</span>
            </span>
          )}
        </div>
        <div className="card stat">
          <span className="stat-label">{t('dashboard.dailyAverage')}</span>
          <strong className="stat-value">{s ? money(s.avgPerDay, cur) : '—'}</strong>
        </div>
        <div className="card stat">
          <span className="stat-label">{t('dashboard.transactions')}</span>
          <strong className="stat-value">{s?.count ?? '—'}</strong>
          {s?.bySource?.receipt > 0 && <span className="muted small">{t('dashboard.receiptsScanned', { count: s.bySource.receipt })}</span>}
        </div>
        <div className="card stat">
          <span className="stat-label">{t('dashboard.budgetLeft')}</span>
          {overall ? (
            <>
              <strong className={`stat-value ${overall.remaining < 0 ? 'text-critical' : ''}`}>{money(overall.remaining, cur)}</strong>
              <Meter percent={overall.percent} status={overall.status} />
              <span className="muted small">{percent(overall.percent)} · {t(`budgets.status.${overall.status}`)}</span>
            </>
          ) : (
            <span className="muted">{t('dashboard.noBudget')} · <Link to="/budgets">{t('dashboard.setBudget')}</Link></span>
          )}
        </div>
      </section>

      <section className="grid-dash">
        <div className="card span-2">
          <h3 className="card-title">{t('dashboard.thisMonthPace')}</h3>
          {daily.data && <PaceChart daily={daily.data} budget={overall?.amount} currency={cur} />}
        </div>
        <div className="card">
          <h3 className="card-title"><Icon name="sparkle" /> {t('dashboard.insights')}</h3>
          <InsightList insights={insights.data} currency={cur} limit={6} />
        </div>
        <div className="card">
          <h3 className="card-title">{t('dashboard.byCategory')}</h3>
          {s && (s.byCategory.length ? <CategoryBars rows={s.byCategory} currency={cur} /> : <p className="muted">{t('dashboard.noData')}</p>)}
        </div>
        <div className="card">
          <h3 className="card-title">{t('dashboard.monthlyTrend')}</h3>
          {trend.data && <MonthlyBars months={trend.data.months} totals={trend.data.totals} currency={cur} />}
        </div>
        <div className="card">
          <div className="card-title-row">
            <h3 className="card-title">{t('dashboard.recent')}</h3>
            <Link to="/expenses" className="link-btn">{t('dashboard.viewAll')}</Link>
          </div>
          {recent.data?.data.length === 0 && <p className="muted">{t('dashboard.noData')}</p>}
          <ul className="recent-list">
            {recent.data?.data.map((e) => (
              <li key={e.id}>
                <span className="cat-icon" style={{ background: `${e.category_color || '#64748b'}22` }}>{e.category_icon || '📦'}</span>
                <div className="grow">
                  <strong>{e.merchant || categoryName(t, e)}</strong>
                  <small className="muted">{categoryName(t, e)} · {date(e.expense_date)} {e.source === 'receipt' && <Icon name="receipt" size={12} title={t('source.receipt')} />}</small>
                </div>
                <div className="right">
                  <strong>{money(e.base_amount, cur)}</strong>
                  {e.currency !== cur && <small className="muted">{money(e.amount, e.currency)}</small>}
                </div>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {adding && (
        <Modal title={t('expenses.add')} onClose={() => setAdding(false)}>
          <ExpenseForm onCancel={() => setAdding(false)} onSaved={(_e, alerts) => { setAdding(false); if (alerts.length) setToast(alerts.join(' ')); }} />
        </Modal>
      )}
    </div>
  );
}
