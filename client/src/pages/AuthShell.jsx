import { useTranslation } from 'react-i18next';
import { LanguageSwitch } from '../components/Layout';
import Icon from '../components/Icon';

export default function AuthShell({ title, children }) {
  const { t } = useTranslation();
  return (
    <div className="auth-page">
      <section className="auth-hero">
        <div className="brand brand-light"><img src="/favicon.svg" alt="" width="34" height="34" /><span>{t('app.name')}</span></div>
        <h1>{t('app.tagline')}</h1>
        <ul className="auth-features">
          <li><Icon name="receipt" /> {t('auth.features.ocr')}</li>
          <li><Icon name="currency" /> {t('auth.features.currency')}</li>
          <li><Icon name="sparkle" /> {t('auth.features.insights')}</li>
        </ul>
      </section>
      <section className="auth-panel">
        <div className="auth-top"><LanguageSwitch /></div>
        <div className="auth-card">
          <h2>{title}</h2>
          {children}
        </div>
      </section>
    </div>
  );
}
