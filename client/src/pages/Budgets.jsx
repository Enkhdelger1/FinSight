import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { api } from '../api';
import { useAuth } from '../auth';
import { useApi, useCategories, emitDataChanged, useDataChanged } from '../hooks';
import { money, percent, todayIso } from '../format';
import { categoryName } from '../categoryName';
import { Meter } from '../components/charts';
import Modal from '../components/Modal';
import Icon from '../components/Icon';

function BudgetForm({ budget, existing, onDone }) {
  const { t } = useTranslation();
  const categories = useCategories();
  const [form, setForm] = useState({
    categoryId: budget ? (budget.category_id ?? '') : '',
    amount: budget?.amount ?? '',
    alertThreshold: budget?.alert_threshold ?? 80,
  });
  const [error, setError] = useState(null);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const taken = new Set(existing.filter((b) => b.id !== budget?.id).map((b) => String(b.category_id ?? '')));

  async function submit(e) {
    e.preventDefault();
    try {
      if (budget) await api.put(`/budgets/${budget.id}`, { amount: Number(form.amount), alertThreshold: Number(form.alertThreshold) });
      else await api.post('/budgets', { categoryId: form.categoryId ? Number(form.categoryId) : null, amount: Number(form.amount), alertThreshold: Number(form.alertThreshold) });
      emitDataChanged();
      onDone();
    } catch (err) {
      setError(err.status === 409 ? t('budgets.exists') : err.message);
    }
  }

  return (
    <form className="form" onSubmit={submit}>
      <label className="field"><span>{t('budgets.category')}</span>
        <select value={form.categoryId} onChange={set('categoryId')} disabled={Boolean(budget)}>
          <option value="" disabled={taken.has('')}>{t('budgets.overall')}</option>
          {categories.map((c) => <option key={c.id} value={c.id} disabled={taken.has(String(c.id))}>{c.icon} {categoryName(t, c)}</option>)}
        </select>
      </label>
      <label className="field"><span>{t('budgets.limit')}</span>
        <input type="number" min="0.01" step="0.01" required value={form.amount} onChange={set('amount')} autoFocus /></label>
      <label className="field"><span>{t('budgets.threshold')}: {form.alertThreshold}%</span>
        <input type="range" min="50" max="100" step="5" value={form.alertThreshold} onChange={set('alertThreshold')} /></label>
      {error && <p className="alert alert-error">{error}</p>}
      <div className="form-actions">
        <button type="button" className="btn btn-ghost" onClick={onDone}>{t('common.cancel')}</button>
        <button className="btn btn-primary">{t('common.save')}</button>
      </div>
    </form>
  );
}

export default function Budgets() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const cur = user.base_currency;
  const [month, setMonth] = useState(todayIso().slice(0, 7));
  const [editing, setEditing] = useState(null);
  const [v, setV] = useState(0);
  useDataChanged(useCallback(() => setV((x) => x + 1), []));
  const { data } = useApi('/budgets', { month }, [v, cur]);

  async function remove(id) {
    if (!window.confirm(t('common.confirmDelete'))) return;
    await api.del(`/budgets/${id}`);
    emitDataChanged();
  }

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>{t('budgets.title')}</h1>
          <p className="muted">{t('budgets.subtitle', { currency: cur })}</p>
        </div>
        <div className="actions">
          <input type="month" value={month} onChange={(e) => setMonth(e.target.value)} aria-label={t('common.month')} />
          <button type="button" className="btn btn-primary" onClick={() => setEditing({})}><Icon name="plus" /> {t('budgets.add')}</button>
        </div>
      </div>

      {data?.length === 0 && <div className="card empty"><p className="muted">{t('budgets.empty')}</p></div>}
      <div className="budget-grid">
        {data?.map((b) => (
          <div key={b.id} className={`card budget-card ${b.category_id == null ? 'overall' : ''}`}>
            <div className="budget-head">
              <span className="cat-icon" style={{ background: `${b.color || '#1e3a8a'}22` }}>{b.icon || '💰'}</span>
              <strong className="grow">{b.category_id == null ? t('budgets.overall') : categoryName(t, b)}</strong>
              <span className={`tag tag-${b.status === 'ok' ? 'ok' : b.status === 'warning' ? 'warning' : 'critical'}`}>
                {b.status !== 'ok' && <Icon name="warning" size={12} />} {t(`budgets.status.${b.status}`)}
              </span>
            </div>
            <div className="budget-amounts">
              <strong>{money(b.spent, cur)}</strong><span className="muted"> / {money(b.amount, cur)}</span>
            </div>
            <Meter percent={b.percent} status={b.status} />
            <div className="budget-foot">
              <span className="muted">{percent(b.percent)}</span>
              <span className={b.remaining < 0 ? 'text-critical' : 'muted'}>
                {b.remaining < 0 ? `${t('budgets.over')} ${money(-b.remaining, cur)}` : `${t('budgets.remaining')}: ${money(b.remaining, cur)}`}
              </span>
            </div>
            <div className="budget-actions">
              <small className="muted">{t('budgets.threshold')} {b.alert_threshold}%</small>
              <span className="grow" />
              <button type="button" className="icon-btn small" onClick={() => setEditing(b)} aria-label={t('common.edit')}><Icon name="edit" size={15} /></button>
              <button type="button" className="icon-btn small danger" onClick={() => remove(b.id)} aria-label={t('common.delete')}><Icon name="trash" size={15} /></button>
            </div>
          </div>
        ))}
      </div>

      {editing && (
        <Modal title={editing.id ? t('common.edit') : t('budgets.add')} onClose={() => setEditing(null)}>
          <BudgetForm budget={editing.id ? editing : null} existing={data || []} onDone={() => setEditing(null)} />
        </Modal>
      )}
    </div>
  );
}
