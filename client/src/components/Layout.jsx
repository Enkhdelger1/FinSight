import { useCallback, useEffect, useRef, useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../auth';
import { LANGUAGES } from '../i18n';
import Icon from './Icon';
import Notifications from './Notifications';

const NAV = [
  ['/', 'dashboard', 'dashboard'],
  ['/expenses', 'expenses', 'expenses'],
  ['/scan', 'scan', 'scan'],
  ['/budgets', 'budgets', 'budgets'],
  ['/reports', 'reports', 'reports'],
  ['/currency', 'currency', 'currency'],
  ['/settings', 'settings', 'settings'],
];

export function LanguageSwitch() {
  const { i18n } = useTranslation();
  const { user, updateUser } = useAuth() || {};
  const change = useCallback((code) => {
    i18n.changeLanguage(code);
    if (user && user.language !== code) updateUser({ language: code }).catch(() => {});
  }, [i18n, user, updateUser]);
  return (
    <div className="lang-switch" role="group" aria-label="Language">
      <Icon name="globe" size={16} />
      {LANGUAGES.map((l) => (
        <button key={l.code} type="button" className={i18n.language === l.code ? 'active' : ''}
          onClick={() => change(l.code)} title={l.label}>{l.short}</button>
      ))}
    </div>
  );
}

export default function Layout() {
  const { t } = useTranslation();
  const { user, logout } = useAuth();
  const [menuOpen, setMenuOpen] = useState(false);
  const location = useLocation();
  const main = useRef(null);
  useEffect(() => { setMenuOpen(false); main.current?.focus({ preventScroll: true }); window.scrollTo(0, 0); }, [location.pathname]);

  return (
    <div className={`shell ${menuOpen ? 'menu-open' : ''}`}>
      <aside className="sidebar">
        <div className="brand">
          <img src="/favicon.svg" alt="" width="30" height="30" />
          <span>{t('app.name')}</span>
        </div>
        <nav>
          {NAV.map(([to, key, icon]) => (
            <NavLink key={to} to={to} end={to === '/'} className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
              <Icon name={icon} /> <span>{t(`nav.${key}`)}</span>
            </NavLink>
          ))}
        </nav>
        <div className="sidebar-footer">
          <div className="user-chip">
            <div className="avatar">{user.name.slice(0, 1).toUpperCase()}</div>
            <div className="user-meta"><strong>{user.name}</strong><small>{user.email}</small></div>
          </div>
          <button type="button" className="nav-link" onClick={logout}><Icon name="logout" /> <span>{t('nav.logout')}</span></button>
        </div>
      </aside>
      <div className="sidebar-scrim" onClick={() => setMenuOpen(false)} />
      <div className="main-col">
        <header className="topbar">
          <button type="button" className="icon-btn menu-btn" onClick={() => setMenuOpen(true)} aria-label="Menu"><Icon name="menu" /></button>
          <div className="topbar-spacer" />
          <span className="base-currency-pill" title={t('settings.baseCurrency')}>{user.base_currency}</span>
          <LanguageSwitch />
          <Notifications />
        </header>
        <main className="content" ref={main} tabIndex={-1}>
          <Outlet />
        </main>
      </div>
    </div>
  );
}
