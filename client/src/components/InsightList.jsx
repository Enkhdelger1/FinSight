import { useTranslation } from 'react-i18next';
import { categoryName } from '../categoryName';
import { money, date } from '../format';
import Icon from './Icon';

const ICON = { info: 'info', warning: 'warning', danger: 'warning', success: 'check' };

/** Render server insights ({type, severity, data}) as translated sentences. */
export function insightText(t, ins, currency) {
  const d = ins.data;
  const m = (v) => money(v, currency);
  const cat = d.categoryKey || d.categoryName ? categoryName(t, d) : t('insights.overall');
  switch (ins.type) {
    case 'forecast':
      if (d.budget == null) return t('insights.forecast', { projected: m(d.projected) });
      return t(d.overBudget ? 'insights.forecastOver' : 'insights.forecastUnder', { projected: m(d.projected), budget: m(d.budget) });
    case 'top_category':
      return t('insights.top_category', { category: cat, share: d.share, amount: m(d.amount) });
    case 'month_change':
      if (Math.abs(d.change) < 3) return t('insights.month_change_same');
      return t(d.change > 0 ? 'insights.month_change_up' : 'insights.month_change_down', { change: Math.abs(d.change) });
    case 'category_increase':
    case 'category_decrease':
      return t(`insights.${ins.type}`, { category: cat, change: d.change, previous: m(d.previous), current: m(d.current) });
    case 'unusual_expense':
      return t('insights.unusual_expense', { amount: m(d.amount), merchant: d.merchant || '—', date: date(d.date), times: d.times });
    case 'weekend_spender':
      return t('insights.weekend_spender', { ratio: d.ratio });
    case 'budget_warning':
    case 'budget_exceeded':
      return t(`insights.${ins.type}`, { category: cat, percent: Math.round(d.percent), spent: m(d.spent), amount: m(d.amount) });
    default:
      return ins.type;
  }
}

export default function InsightList({ insights, currency, limit }) {
  const { t } = useTranslation();
  if (!insights?.length) return <p className="muted">{t('insights.empty')}</p>;
  return (
    <ul className="insights">
      {insights.slice(0, limit).map((ins, i) => (
        <li key={`${ins.type}-${i}`} className={`insight insight-${ins.severity}`}>
          <span className="insight-icon"><Icon name={ICON[ins.severity] || 'info'} size={16} /></span>
          <span>{insightText(t, ins, currency)}</span>
        </li>
      ))}
    </ul>
  );
}
