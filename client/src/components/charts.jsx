import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Chart as ChartJS, CategoryScale, LinearScale, BarElement, PointElement, LineElement, Tooltip, Legend, Filler,
} from 'chart.js';
import { Bar, Line } from 'react-chartjs-2';
import { money, monthLabel, date as fmtDate, percent, todayIso } from '../format';
import { categoryName } from '../categoryName';

ChartJS.register(CategoryScale, LinearScale, BarElement, PointElement, LineElement, Tooltip, Legend, Filler);

/** Read chart colours from CSS custom properties so light/dark themes stay in one place. */
function themeColors() {
  const s = getComputedStyle(document.documentElement);
  const v = (n) => s.getPropertyValue(n).trim();
  return {
    text: v('--text-secondary'), grid: v('--grid'), surface: v('--surface'),
    series1: v('--series-1'), neutral: v('--series-neutral'), tooltipBg: v('--tooltip-bg'), tooltipText: v('--tooltip-text'),
  };
}

function baseOptions(c, currency) {
  return {
    responsive: true,
    maintainAspectRatio: false,
    animation: { duration: 300 },
    interaction: { mode: 'index', intersect: false },
    plugins: {
      legend: { display: false },
      tooltip: {
        backgroundColor: c.tooltipBg, titleColor: c.tooltipText, bodyColor: c.tooltipText, padding: 10, cornerRadius: 8,
        boxPadding: 4, usePointStyle: true,
        callbacks: { label: (ctx) => ` ${ctx.dataset.label}: ${money(ctx.parsed.y, currency)}` },
      },
    },
    scales: {
      x: { grid: { display: false }, border: { color: c.grid }, ticks: { color: c.text, maxRotation: 0, autoSkipPadding: 12 } },
      y: {
        beginAtZero: true, border: { display: false }, grid: { color: c.grid },
        ticks: { color: c.text, maxTicksLimit: 5, callback: (v) => money(v, currency, { compact: true }) },
      },
    },
  };
}

function TableToggle({ children, table }) {
  const { t } = useTranslation();
  const [show, setShow] = useState(false);
  return (
    <>
      {show ? table : children}
      <button type="button" className="link-btn table-toggle" onClick={() => setShow((s) => !s)}>
        {show ? t('common.hideTable') : t('common.showTable')}
      </button>
    </>
  );
}

/** Monthly totals — one series, so no legend; hover shows the exact value. */
export function MonthlyBars({ months, totals, currency, height = 240 }) {
  const { t, i18n } = useTranslation();
  const c = themeColors();
  const labels = useMemo(() => months.map(monthLabel), [months, i18n.language]); // eslint-disable-line react-hooks/exhaustive-deps
  const data = {
    labels,
    datasets: [{
      label: t('common.total'), data: totals, backgroundColor: c.series1, hoverBackgroundColor: c.series1,
      borderRadius: { topLeft: 4, topRight: 4 }, borderSkipped: 'bottom', maxBarThickness: 34, categoryPercentage: 0.7,
    }],
  };
  return (
    <TableToggle table={
      <table className="table compact"><thead><tr><th>{t('common.month')}</th><th className="num">{t('common.total')}</th></tr></thead>
        <tbody>{months.map((m, i) => <tr key={m}><td>{labels[i]}</td><td className="num">{money(totals[i], currency)}</td></tr>)}</tbody></table>
    }>
      <div style={{ height }}><Bar data={data} options={baseOptions(c, currency)} /></div>
    </TableToggle>
  );
}

/** Cumulative spending this month vs. a straight-line budget pace. */
export function PaceChart({ daily, budget, currency, height = 240 }) {
  const { t } = useTranslation();
  const c = themeColors();
  const today = todayIso();
  let run = 0;
  const cumulative = daily.map((d) => (d.date <= today ? (run = Math.round((run + d.total) * 100) / 100) : null));
  const days = daily.length;
  const pace = budget ? daily.map((_, i) => Math.round((budget / days) * (i + 1) * 100) / 100) : null;
  const labels = daily.map((d) => fmtDate(d.date, { day: 'numeric', month: 'short' }));
  const datasets = [{
    label: t('dashboard.cumulative'), data: cumulative, borderColor: c.series1, backgroundColor: `${c.series1}22`,
    fill: true, borderWidth: 2, pointRadius: 0, pointHoverRadius: 5, pointHoverBorderWidth: 2, pointHoverBorderColor: c.surface, tension: 0.25,
  }];
  if (pace) datasets.push({
    label: t('dashboard.budgetPace'), data: pace, borderColor: c.neutral, borderDash: [6, 5], borderWidth: 2, pointRadius: 0, pointHoverRadius: 4, fill: false,
  });
  const options = baseOptions(c, currency);
  options.plugins.legend = pace ? { display: true, position: 'top', align: 'end', labels: { color: c.text, usePointStyle: true, pointStyle: 'line', boxWidth: 24 } } : { display: false };
  return (
    <TableToggle table={
      <table className="table compact"><thead><tr><th>{t('common.date')}</th><th className="num">{t('dashboard.cumulative')}</th>{pace && <th className="num">{t('dashboard.budgetPace')}</th>}</tr></thead>
        <tbody>{daily.map((d, i) => cumulative[i] != null && <tr key={d.date}><td>{labels[i]}</td><td className="num">{money(cumulative[i], currency)}</td>{pace && <td className="num">{money(pace[i], currency)}</td>}</tr>)}</tbody></table>
    }>
      <div style={{ height }}><Line data={{ labels, datasets }} options={options} /></div>
    </TableToggle>
  );
}

/**
 * Category breakdown as labelled horizontal bars (HTML): every bar carries its name, amount and share
 * as text, so identity never depends on colour alone. Long tails fold into "Other".
 */
export function CategoryBars({ rows, currency, max = 7 }) {
  const { t } = useTranslation();
  const sorted = [...rows].sort((a, b) => b.total - a.total);
  let shown = sorted;
  if (sorted.length > max) {
    const rest = sorted.slice(max - 1);
    shown = [...sorted.slice(0, max - 1), {
      category_id: 'rest', key: 'other', name: null, icon: '…', color: 'var(--series-neutral)',
      total: rest.reduce((s, r) => s + r.total, 0), share: rest.reduce((s, r) => s + (r.share || 0), 0), count: rest.reduce((s, r) => s + (r.count || 0), 0), folded: rest.length,
    }];
  }
  const top = shown[0]?.total || 1;
  return (
    <ul className="cat-bars">
      {shown.map((r) => (
        <li key={r.category_id ?? 'none'} title={`${categoryName(t, r)}: ${money(r.total, currency)}`}>
          <div className="cat-bars-label">
            <span className="cat-icon" aria-hidden>{r.icon || '📦'}</span>
            <span className="cat-name">{r.folded ? `${t('categories.other')} (+${r.folded})` : categoryName(t, r)}</span>
            <span className="cat-amount">{money(r.total, currency)}</span>
            {r.share != null && <span className="cat-share muted">{percent(r.share)}</span>}
          </div>
          <div className="cat-track"><div className="cat-fill" style={{ width: `${Math.max(2, (r.total / top) * 100)}%`, background: r.color || 'var(--series-neutral)' }} /></div>
        </li>
      ))}
    </ul>
  );
}

/** Progress meter with status colour + text label (never colour alone). */
export function Meter({ percent: pct, status }) {
  return (
    <div className={`meter meter-${status}`} role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(pct)}>
      <div className="meter-fill" style={{ width: `${Math.min(100, pct)}%` }} />
    </div>
  );
}
