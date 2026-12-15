import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { api } from '../api';
import { useAuth } from '../auth';
import { useCategories, refreshCategories, emitDataChanged, CURRENCIES } from '../hooks';
import { LANGUAGES } from '../i18n';
import { categoryName } from '../categoryName';
import Icon from '../components/Icon';

const ICONS = ['📦', '🐶', '🎁', '👶', '💼', '🏋️', '☕', '🚗', '💻', '🎮', '🌿', '💄', '🍼', '🧾', '🏦'];
// greys for custom categories so the eight validated categorical hues stay unique to built-ins
const COLORS = ['#5f6b7a', '#7c8796', '#a3acb9', '#334155'];

export default function Settings() {
  const { t, i18n } = useTranslation();
  const { user, updateUser } = useAuth();
  const categories = useCategories();
  const [name, setName] = useState(user.name);
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  const [newCat, setNewCat] = useState({ name: '', icon: ICONS[0], color: COLORS[0] });
  const [pw, setPw] = useState({ currentPassword: '', newPassword: '' });
  const [pwMsg, setPwMsg] = useState(null);

  async function saveProfile(e) {
    e.preventDefault();
    await updateUser({ name });
    setMsg(t('common.saved'));
  }
  async function changeLanguage(code) {
    i18n.changeLanguage(code);
    await updateUser({ language: code });
  }
  async function changeCurrency(code) {
    if (code === user.base_currency) return;
    if (!window.confirm(t('settings.confirmCurrency', { currency: code }))) return;
    setBusy(true);
    try { await updateUser({ baseCurrency: code }); emitDataChanged(); setMsg(t('common.saved')); } finally { setBusy(false); }
  }
  async function addCategory(e) {
    e.preventDefault();
    await api.post('/categories', newCat);
    setNewCat({ name: '', icon: ICONS[0], color: COLORS[0] });
    refreshCategories();
  }
  async function deleteCategory(id) {
    if (!window.confirm(t('common.confirmDelete'))) return;
    await api.del(`/categories/${id}`);
    refreshCategories();
    emitDataChanged();
  }
  async function changePassword(e) {
    e.preventDefault();
    try {
      await api.post('/users/me/password', pw);
      setPw({ currentPassword: '', newPassword: '' });
      setPwMsg({ ok: true, text: t('settings.passwordChanged') });
    } catch (err) {
      setPwMsg({ ok: false, text: err.message });
    }
  }

  return (
    <div className="page">
      <div className="page-head"><h1>{t('settings.title')}</h1></div>
      {msg && <div className="alert alert-success" role="status"><Icon name="check" /> {msg}</div>}

      <div className="settings-grid">
        <div className="card">
          <h3 className="card-title">{t('settings.profile')}</h3>
          <form className="form" onSubmit={saveProfile}>
            <label className="field"><span>{t('auth.name')}</span><input value={name} onChange={(e) => setName(e.target.value)} required /></label>
            <label className="field"><span>{t('auth.email')}</span><input value={user.email} disabled /></label>
            <div className="form-actions"><button className="btn btn-primary">{t('common.save')}</button></div>
          </form>
        </div>

        <div className="card">
          <h3 className="card-title">{t('settings.language')}</h3>
          <div className="segmented">
            {LANGUAGES.map((l) => <button key={l.code} type="button" className={i18n.language === l.code ? 'active' : ''} onClick={() => changeLanguage(l.code)}>{l.label}</button>)}
          </div>
          <h3 className="card-title mt-2">{t('settings.baseCurrency')}</h3>
          <select value={user.base_currency} onChange={(e) => changeCurrency(e.target.value)} disabled={busy}>
            {CURRENCIES.map((c) => <option key={c}>{c}</option>)}
          </select>
          <p className="muted small">{t('settings.baseCurrencyHint')}</p>
        </div>

        <div className="card span-2">
          <h3 className="card-title">{t('settings.categories')}</h3>
          <ul className="category-list">
            {categories.map((c) => (
              <li key={c.id}>
                <span className="cat-icon" style={{ background: `${c.color}22` }}>{c.icon}</span>
                <span className="swatch" style={{ background: c.color }} />
                <span className="grow">{categoryName(t, c)}</span>
                <small className="muted">{t('settings.expenses', { count: c.expense_count ?? 0 })}</small>
                {c.key ? <span className="tag tag-neutral">{t('settings.builtIn')}</span>
                  : <button type="button" className="icon-btn small danger" onClick={() => deleteCategory(c.id)} aria-label={t('common.delete')}><Icon name="trash" size={15} /></button>}
              </li>
            ))}
          </ul>
          <form className="new-category" onSubmit={addCategory}>
            <input placeholder={t('settings.newCategory')} value={newCat.name} onChange={(e) => setNewCat((c) => ({ ...c, name: e.target.value }))} required maxLength={80} />
            <select value={newCat.icon} onChange={(e) => setNewCat((c) => ({ ...c, icon: e.target.value }))} aria-label={t('settings.icon')}>
              {ICONS.map((i) => <option key={i}>{i}</option>)}
            </select>
            <select value={newCat.color} onChange={(e) => setNewCat((c) => ({ ...c, color: e.target.value }))} aria-label={t('settings.color')} style={{ color: newCat.color }}>
              {COLORS.map((c) => <option key={c} value={c} style={{ color: c }}>■ {c}</option>)}
            </select>
            <button className="btn btn-primary"><Icon name="plus" /> {t('common.add')}</button>
          </form>
        </div>

        <div className="card">
          <h3 className="card-title">{t('settings.password')}</h3>
          <form className="form" onSubmit={changePassword}>
            <label className="field"><span>{t('settings.currentPassword')}</span>
              <input type="password" autoComplete="current-password" required value={pw.currentPassword} onChange={(e) => setPw((p) => ({ ...p, currentPassword: e.target.value }))} /></label>
            <label className="field"><span>{t('settings.newPassword')}</span>
              <input type="password" autoComplete="new-password" minLength={8} required value={pw.newPassword} onChange={(e) => setPw((p) => ({ ...p, newPassword: e.target.value }))} /></label>
            {pwMsg && <p className={`alert ${pwMsg.ok ? 'alert-success' : 'alert-error'}`}>{pwMsg.text}</p>}
            <div className="form-actions"><button className="btn btn-primary">{t('common.save')}</button></div>
          </form>
        </div>
      </div>
    </div>
  );
}
