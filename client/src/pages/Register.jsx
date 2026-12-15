import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../auth';
import { CURRENCIES } from '../hooks';
import AuthShell from './AuthShell';

export default function Register() {
  const { t, i18n } = useTranslation();
  const { register } = useAuth();
  const [form, setForm] = useState({ name: '', email: '', password: '', baseCurrency: i18n.language === 'mn' ? 'MNT' : 'USD' });
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try { await register(form); } catch (err) { setError(err.message); } finally { setBusy(false); }
  }

  return (
    <AuthShell title={t('auth.createTitle')}>
      <form className="form" onSubmit={submit}>
        <label className="field"><span>{t('auth.name')}</span><input required autoComplete="name" value={form.name} onChange={set('name')} /></label>
        <label className="field"><span>{t('auth.email')}</span><input type="email" autoComplete="email" required value={form.email} onChange={set('email')} /></label>
        <label className="field"><span>{t('auth.password')}</span>
          <input type="password" autoComplete="new-password" minLength={8} required value={form.password} onChange={set('password')} />
          <small className="hint">{t('auth.passwordHint')}</small></label>
        <label className="field"><span>{t('auth.baseCurrency')}</span>
          <select value={form.baseCurrency} onChange={set('baseCurrency')}>{CURRENCIES.map((c) => <option key={c}>{c}</option>)}</select></label>
        {error && <p className="alert alert-error">{error}</p>}
        <button className="btn btn-primary btn-block" disabled={busy}>{t('auth.register')}</button>
      </form>
      <p className="muted center">{t('auth.haveAccount')} <Link to="/login">{t('auth.login')}</Link></p>
    </AuthShell>
  );
}
