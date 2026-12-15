import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { api } from '../api';
import { useAuth } from '../auth';
import { useCategories, CURRENCIES, emitDataChanged } from '../hooks';
import { categoryName } from '../categoryName';
import { money, todayIso, number } from '../format';
import { notificationText } from './Notifications';
import Icon from './Icon';

const emptyItem = () => ({ name: '', quantity: 1, unitPrice: '', total: '' });

/**
 * Create / edit an expense. `initial` may be an existing expense (snake_case from the API)
 * or a draft built from a scanned receipt (camelCase).
 */
export default function ExpenseForm({ initial = {}, onSaved, onCancel, submitLabel }) {
  const { t } = useTranslation();
  const { user } = useAuth();
  const categories = useCategories();
  const editing = Boolean(initial.id);

  const [form, setForm] = useState(() => ({
    amount: initial.amount ?? '',
    currency: initial.currency || user.base_currency,
    categoryId: initial.category_id ?? initial.categoryId ?? '',
    merchant: initial.merchant ?? '',
    description: initial.description ?? '',
    expenseDate: initial.expense_date || initial.expenseDate || todayIso(),
    paymentMethod: initial.payment_method || initial.paymentMethod || 'card',
    items: (initial.items || []).map((i) => ({ name: i.name, quantity: i.quantity ?? 1, unitPrice: i.unitPrice ?? i.unit_price ?? '', total: i.total })),
  }));
  const [suggestion, setSuggestion] = useState(initial.suggestion || null);
  const [conversion, setConversion] = useState(null);
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);
  const categoryTouched = useRef(Boolean(form.categoryId));

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e?.target ? e.target.value : e }));

  // live conversion preview into the base currency
  useEffect(() => {
    const amount = Number(form.amount);
    if (!amount || form.currency === user.base_currency) { setConversion(null); return undefined; }
    const id = setTimeout(() => {
      api.get('/currency/convert', { amount, from: form.currency, to: user.base_currency }).then(setConversion).catch(() => setConversion(null));
    }, 300);
    return () => clearTimeout(id);
  }, [form.amount, form.currency, user.base_currency]);

  async function suggest(force = false) {
    if (!form.merchant && !form.description) return;
    if (categoryTouched.current && !force) return;
    try {
      const s = await api.post('/receipts/suggest-category', { merchant: form.merchant, description: form.description });
      setSuggestion(s);
      if (s.categoryId && (!categoryTouched.current || force)) setForm((f) => ({ ...f, categoryId: s.categoryId }));
    } catch { /* suggestion is best-effort */ }
  }

  const itemsSum = useMemo(() => form.items.reduce((s, i) => s + (Number(i.total) || 0), 0), [form.items]);
  const updateItem = (idx, key, value) => setForm((f) => {
    const items = f.items.map((it, i) => {
      if (i !== idx) return it;
      const next = { ...it, [key]: value };
      if ((key === 'quantity' || key === 'unitPrice') && next.unitPrice !== '' && next.quantity !== '') {
        next.total = Math.round(Number(next.quantity) * Number(next.unitPrice) * 100) / 100;
      }
      return next;
    });
    return { ...f, items };
  });

  async function submit(e) {
    e.preventDefault();
    setError(null);
    setSaving(true);
    const payload = {
      amount: Number(form.amount),
      currency: form.currency,
      categoryId: form.categoryId ? Number(form.categoryId) : null,
      merchant: form.merchant || null,
      description: form.description || null,
      expenseDate: form.expenseDate,
      paymentMethod: form.paymentMethod,
      items: form.items.filter((i) => i.name && i.total !== '').map((i) => ({
        name: i.name, quantity: Number(i.quantity) || 1, unitPrice: i.unitPrice === '' ? null : Number(i.unitPrice), total: Number(i.total),
      })),
    };
    if (initial.receiptId) payload.receiptId = initial.receiptId;
    try {
      const res = editing ? await api.put(`/expenses/${initial.id}`, payload) : await api.post('/expenses', payload);
      emitDataChanged();
      onSaved?.(res.expense, res.alerts?.map((a) => notificationText(t, a)) || []);
    } catch (err) {
      setError(err.details?.map((d) => `${d.path}: ${d.message}`).join(', ') || err.message);
    } finally {
      setSaving(false);
    }
  }

  const suggestedCat = suggestion && categories.find((c) => c.id === suggestion.categoryId);

  return (
    <form className="form" onSubmit={submit}>
      <div className="grid-2">
        <label className="field">
          <span>{t('expenses.amount')}</span>
          <div className="input-group">
            <input type="number" step="0.01" min="0" required value={form.amount} onChange={set('amount')} inputMode="decimal" autoFocus={!editing && !initial.receiptId} />
            <select value={form.currency} onChange={set('currency')} aria-label={t('expenses.currency')}>
              {CURRENCIES.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </div>
          {conversion && (
            <small className="hint">{t('expenses.converted', { amount: money(conversion.result, user.base_currency), rate: number(conversion.rate, 6) })}</small>
          )}
        </label>
        <label className="field">
          <span>{t('expenses.date')}</span>
          <input type="date" required value={form.expenseDate} onChange={set('expenseDate')} max="2100-12-31" />
        </label>
      </div>

      <label className="field">
        <span>{t('expenses.merchant')}</span>
        <input value={form.merchant} onChange={set('merchant')} onBlur={() => suggest()} maxLength={160} />
      </label>

      <div className="grid-2">
        <label className="field">
          <span>{t('expenses.category')}</span>
          <div className="input-group">
            <select value={form.categoryId} onChange={(e) => { categoryTouched.current = true; set('categoryId')(e); }}>
              <option value="">{t('categories.uncategorized')}</option>
              {categories.map((c) => <option key={c.id} value={c.id}>{c.icon} {categoryName(t, c)}</option>)}
            </select>
            <button type="button" className="btn btn-ghost" onClick={() => suggest(true)} title={t('expenses.suggest')} aria-label={t('expenses.suggest')}>
              <Icon name="sparkle" />
            </button>
          </div>
          {suggestedCat && (
            <small className="hint ai-hint"><Icon name="sparkle" size={12} /> {t('expenses.suggested', { category: categoryName(t, suggestedCat), confidence: Math.round(suggestion.confidence * 100) })}</small>
          )}
        </label>
        <label className="field">
          <span>{t('expenses.payment')}</span>
          <select value={form.paymentMethod} onChange={set('paymentMethod')}>
            {['card', 'cash', 'transfer', 'other'].map((p) => <option key={p} value={p}>{t(`payment.${p}`)}</option>)}
          </select>
        </label>
      </div>

      <label className="field">
        <span>{t('expenses.description')} <em className="muted">({t('common.optional')})</em></span>
        <textarea rows={2} value={form.description} onChange={set('description')} maxLength={2000} />
      </label>

      <fieldset className="items-editor">
        <legend>{t('expenses.items')} <em className="muted">({t('common.optional')})</em></legend>
        {form.items.length > 0 && (
          <div className="items-grid items-head" aria-hidden>
            <span>{t('expenses.itemName')}</span><span>{t('expenses.qty')}</span><span>{t('expenses.unitPrice')}</span><span>{t('expenses.itemTotal')}</span><span />
          </div>
        )}
        {form.items.map((it, i) => (
          <div className="items-grid" key={i}>
            <input value={it.name} onChange={(e) => updateItem(i, 'name', e.target.value)} aria-label={t('expenses.itemName')} />
            <input type="number" step="any" min="0" value={it.quantity} onChange={(e) => updateItem(i, 'quantity', e.target.value)} aria-label={t('expenses.qty')} />
            <input type="number" step="0.01" value={it.unitPrice} onChange={(e) => updateItem(i, 'unitPrice', e.target.value)} aria-label={t('expenses.unitPrice')} />
            <input type="number" step="0.01" value={it.total} onChange={(e) => updateItem(i, 'total', e.target.value)} aria-label={t('expenses.itemTotal')} />
            <button type="button" className="icon-btn small" onClick={() => setForm((f) => ({ ...f, items: f.items.filter((_, j) => j !== i) }))} aria-label={t('common.delete')}><Icon name="trash" size={14} /></button>
          </div>
        ))}
        <div className="items-footer">
          <button type="button" className="link-btn" onClick={() => setForm((f) => ({ ...f, items: [...f.items, emptyItem()] }))}>
            <Icon name="plus" size={14} /> {t('expenses.addItem')}
          </button>
          {form.items.length > 0 && Number(form.amount) > 0 && Math.abs(itemsSum - Number(form.amount)) > 0.01
            && Math.abs(itemsSum + (initial.tax || 0) - Number(form.amount)) > 0.01 && (
            <small className="warn-text">{t('expenses.itemsMismatch', { sum: money(itemsSum, form.currency) })}</small>
          )}
        </div>
      </fieldset>

      {error && <p className="alert alert-error">{error}</p>}
      <div className="form-actions">
        {onCancel && <button type="button" className="btn btn-ghost" onClick={onCancel}>{t('common.cancel')}</button>}
        <button type="submit" className="btn btn-primary" disabled={saving}>{saving ? t('common.loading') : submitLabel || t('common.save')}</button>
      </div>
    </form>
  );
}
