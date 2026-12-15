import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../auth';
import AuthShell from './AuthShell';

export default function Login() {
  const { t } = useTranslation();
  const { login } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  async function submit(e, creds = { email, password }) {
    e?.preventDefault();
    setBusy(true);
    setError(null);
    try { await login(creds.email, creds.password); } catch (err) { setError(err.message); } finally { setBusy(false); }
  }

  return (
    <AuthShell title={t('auth.welcome')}>
      <form className="form" onSubmit={submit}>
        <label className="field"><span>{t('auth.email')}</span>
          <input type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} /></label>
        <label className="field"><span>{t('auth.password')}</span>
          <input type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} /></label>
        {error && <p className="alert alert-error">{error}</p>}
        <button className="btn btn-primary btn-block" disabled={busy}>{t('auth.login')}</button>
        <button type="button" className="btn btn-ghost btn-block" disabled={busy}
          onClick={() => submit(null, { email: 'demo@finsight.app', password: 'demo1234' })}>{t('auth.demo')}</button>
      </form>
      <p className="muted center">{t('auth.noAccount')} <Link to="/register">{t('auth.register')}</Link></p>
    </AuthShell>
  );
}
