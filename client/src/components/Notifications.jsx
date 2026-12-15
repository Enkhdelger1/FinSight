import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { api } from '../api';
import { useDataChanged } from '../hooks';
import { categoryName } from '../categoryName';
import { date, monthLabel } from '../format';
import Icon from './Icon';

export function notificationText(t, n) {
  const d = n.data || {};
  const category = d.categoryKey || d.categoryName ? categoryName(t, d) : t('insights.overall');
  return t(`notifications.${n.type}`, { category, percent: Math.round(d.percent), month: d.month ? monthLabel(d.month) : '' });
}

export default function Notifications() {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [state, setState] = useState({ data: [], unread: 0 });
  const ref = useRef(null);

  const load = useCallback(() => { api.get('/notifications').then(setState).catch(() => {}); }, []);
  useEffect(() => { load(); const id = setInterval(load, 60000); return () => clearInterval(id); }, [load]);
  useDataChanged(load);
  useEffect(() => {
    const close = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, []);

  const markAll = async () => { await api.post('/notifications/read-all'); load(); };
  const remove = async (id) => { await api.del(`/notifications/${id}`); load(); };

  return (
    <div className="notif" ref={ref}>
      <button type="button" className="icon-btn" onClick={() => setOpen((o) => !o)} aria-label={t('notifications.title')} aria-expanded={open}>
        <Icon name="bell" />
        {state.unread > 0 && <span className="badge">{state.unread}</span>}
      </button>
      {open && (
        <div className="notif-panel">
          <header>
            <strong>{t('notifications.title')}</strong>
            {state.unread > 0 && <button type="button" className="link-btn" onClick={markAll}>{t('notifications.markAll')}</button>}
          </header>
          {state.data.length === 0 && <p className="muted pad">{t('notifications.empty')}</p>}
          <ul>
            {state.data.map((n) => (
              <li key={n.id} className={n.is_read ? '' : 'unread'}>
                <span className={`status-dot ${n.type === 'budget_exceeded' ? 'critical' : 'warning'}`}>
                  <Icon name="warning" size={14} />
                </span>
                <div>
                  <p>{notificationText(t, n)}</p>
                  <small className="muted">{date(n.created_at)}</small>
                </div>
                <button type="button" className="icon-btn small" onClick={() => remove(n.id)} aria-label={t('common.delete')}><Icon name="close" size={14} /></button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
