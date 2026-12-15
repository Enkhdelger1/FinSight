import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { api } from '../api';
import { useAuth } from '../auth';
import { useApi, useCategories, useDataChanged, emitDataChanged } from '../hooks';
import { money, date } from '../format';
import { categoryName } from '../categoryName';
import ExpenseForm from '../components/ExpenseForm';
import Modal from '../components/Modal';
import Icon from '../components/Icon';

const EMPTY = { from: '', to: '', categoryId: '', q: '', source: '', sort: 'date_desc' };

function ReceiptImage({ id }) {
  const [url, setUrl] = useState(null);
  useEffect(() => {
    let objectUrl;
    api.imageUrl(`/receipts/${id}/image`).then((u) => { objectUrl = u; setUrl(u); }).catch(() => {});
    return () => objectUrl && URL.revokeObjectURL(objectUrl);
  }, [id]);
  return url ? <img className="receipt-preview" src={url} alt="" /> : <div className="spinner" />;
}

export default function Expenses() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const cur = user.base_currency;
  const categories = useCategories();
  const [filters, setFilters] = useState(EMPTY);
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState(null); // null | {} (new) | expense
  const [receipt, setReceipt] = useState(null);
  const [toast, setToast] = useState(null);
  const [v, setV] = useState(0);
  useDataChanged(useCallback(() => setV((x) => x + 1), []));

  const pageSize = 20;
  const { data, loading } = useApi('/expenses', { ...filters, page, pageSize }, [v, cur]);
  const setF = (k) => (e) => { setPage(1); setFilters((f) => ({ ...f, [k]: e.target.value })); };

  async function openEdit(id) {
    setEditing(await api.get(`/expenses/${id}`));
  }
  async function remove(id) {
    if (!window.confirm(t('common.confirmDelete'))) return;
    await api.del(`/expenses/${id}`);
    emitDataChanged();
  }
  const pages = data ? Math.max(1, Math.ceil(data.total / pageSize)) : 1;

  return (
    <div className="page">
      <div className="page-head">
        <h1>{t('expenses.title')}</h1>
        <div className="actions">
          <button type="button" className="btn btn-ghost" onClick={() => api.download('/analytics/export.csv', filters, 'expenses.csv')}>
            <Icon name="download" /> {t('expenses.export')}
          </button>
          <button type="button" className="btn btn-primary" onClick={() => setEditing({})}><Icon name="plus" /> {t('expenses.add')}</button>
        </div>
      </div>

      {toast && <div className="alert alert-warning" role="status"><Icon name="warning" /> {toast}</div>}

      <div className="card filters">
        <input type="search" placeholder={t('expenses.searchPlaceholder')} value={filters.q} onChange={setF('q')} aria-label={t('common.search')} />
        <select value={filters.categoryId} onChange={setF('categoryId')} aria-label={t('expenses.category')}>
          <option value="">{t('expenses.category')}: {t('common.all')}</option>
          {categories.map((c) => <option key={c.id} value={c.id}>{c.icon} {categoryName(t, c)}</option>)}
        </select>
        <select value={filters.source} onChange={setF('source')} aria-label={t('expenses.source')}>
          <option value="">{t('expenses.source')}: {t('common.all')}</option>
          <option value="manual">{t('source.manual')}</option>
          <option value="receipt">{t('source.receipt')}</option>
        </select>
        <label className="inline-field">{t('common.from')} <input type="date" value={filters.from} onChange={setF('from')} /></label>
        <label className="inline-field">{t('common.to')} <input type="date" value={filters.to} onChange={setF('to')} /></label>
        <select value={filters.sort} onChange={setF('sort')} aria-label="Sort">
          {['date_desc', 'date_asc', 'amount_desc', 'amount_asc'].map((s) => <option key={s} value={s}>{t(`expenses.sort.${s}`)}</option>)}
        </select>
        <button type="button" className="link-btn" onClick={() => { setFilters(EMPTY); setPage(1); }}>{t('common.reset')}</button>
      </div>

      <div className="card table-card">
        {data && (
          <div className="table-summary">
            <span>{t('expenses.count', { count: data.total })}</span>
            <span>{t('expenses.sumLabel')}: <strong>{money(data.sum, cur)}</strong></span>
          </div>
        )}
        <div className="table-scroll">
          <table className="table">
            <thead>
              <tr>
                <th>{t('expenses.date')}</th><th>{t('expenses.merchant')}</th><th>{t('expenses.category')}</th>
                <th className="num">{t('expenses.amount')}</th><th className="num">{t('expenses.inBase', { currency: cur })}</th>
                <th>{t('expenses.payment')}</th><th aria-label="actions" />
              </tr>
            </thead>
            <tbody>
              {data?.data.map((e) => (
                <tr key={e.id}>
                  <td className="nowrap">{date(e.expense_date)}</td>
                  <td>
                    <div className="merchant-cell">
                      <strong>{e.merchant || '—'}</strong>
                      {e.description && <small className="muted">{e.description}</small>}
                    </div>
                  </td>
                  <td><span className="cat-pill"><span className="swatch" style={{ background: e.category_color || 'var(--series-neutral)' }} />{e.category_icon} {categoryName(t, e)}</span></td>
                  <td className="num nowrap">{money(e.amount, e.currency)}</td>
                  <td className="num nowrap"><strong>{money(e.base_amount, cur)}</strong></td>
                  <td>
                    {t(`payment.${e.payment_method}`)}
                    {e.source === 'receipt' && (
                      <button type="button" className="tag tag-receipt" disabled={!e.receipt_id} onClick={() => setReceipt(e.receipt_id)} title={t('expenses.viewReceipt')}>
                        <Icon name="receipt" size={12} /> {t('source.receipt')}
                      </button>
                    )}
                  </td>
                  <td className="row-actions">
                    <button type="button" className="icon-btn small" onClick={() => openEdit(e.id)} aria-label={t('common.edit')}><Icon name="edit" size={15} /></button>
                    <button type="button" className="icon-btn small danger" onClick={() => remove(e.id)} aria-label={t('common.delete')}><Icon name="trash" size={15} /></button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {loading && !data && <p className="muted pad">{t('common.loading')}</p>}
        {data?.data.length === 0 && <p className="muted pad center">{t('expenses.empty')}</p>}
        {pages > 1 && (
          <div className="pager">
            <button type="button" className="btn btn-ghost" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>‹</button>
            <span>{page} / {pages}</span>
            <button type="button" className="btn btn-ghost" disabled={page >= pages} onClick={() => setPage((p) => p + 1)}>›</button>
          </div>
        )}
      </div>

      {editing && (
        <Modal title={editing.id ? t('expenses.edit') : t('expenses.add')} onClose={() => setEditing(null)} wide>
          <ExpenseForm initial={editing} onCancel={() => setEditing(null)}
            onSaved={(_e, alerts) => { setEditing(null); setToast(alerts.length ? alerts.join(' ') : null); }} />
        </Modal>
      )}
      {receipt && (
        <Modal title={t('expenses.viewReceipt')} onClose={() => setReceipt(null)}>
          <ReceiptImage id={receipt} />
        </Modal>
      )}
    </div>
  );
}
