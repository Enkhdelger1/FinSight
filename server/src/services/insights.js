/**
 * Pure functions that turn aggregated spending data into insights.
 * Each insight is { type, severity, data } — the client renders a translated sentence from it,
 * which keeps insights fully multilingual.
 */

export function mean(xs) { return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0; }
export function stddev(xs) {
  if (xs.length < 2) return 0;
  const m = mean(xs);
  return Math.sqrt(xs.reduce((s, x) => s + (x - m) ** 2, 0) / (xs.length - 1));
}
const r2 = (n) => Math.round(n * 100) / 100;

/** Linear projection of month-end spending from month-to-date spending. */
export function forecastMonth(spentSoFar, dayOfMonth, daysInMonth) {
  if (dayOfMonth <= 0) return spentSoFar;
  return r2((spentSoFar / dayOfMonth) * daysInMonth);
}

/**
 * Flag expenses that are unusually large for their category (z-score over the user's history).
 * @param {Array<{id, category_id, base_amount, merchant, expense_date}>} history  e.g. last 90 days
 * @param {Array} recent  expenses to test (e.g. this month)
 */
export function findAnomalies(history, recent, { z = 2.5, minSamples = 5 } = {}) {
  const byCat = new Map();
  for (const e of history) {
    const k = e.category_id ?? 0;
    if (!byCat.has(k)) byCat.set(k, []);
    byCat.get(k).push(e.base_amount);
  }
  const out = [];
  for (const e of recent) {
    const xs = byCat.get(e.category_id ?? 0) || [];
    if (xs.length < minSamples) continue;
    const m = mean(xs);
    const sd = stddev(xs);
    if (sd === 0) continue;
    const score = (e.base_amount - m) / sd;
    if (score >= z && e.base_amount > m * 1.5) {
      out.push({ expense: e, zScore: r2(score), categoryMean: r2(m) });
    }
  }
  return out.sort((a, b) => b.zScore - a.zScore);
}

/**
 * @param {object} p
 * @param {Array<{category_id, key, name, total}>} p.thisMonth   month-to-date totals per category
 * @param {Array<{category_id, total}>} p.lastMonthSamePeriod    same days of previous month
 * @param {number} p.dayOfMonth
 * @param {number} p.daysInMonth
 * @param {number|null} p.overallBudget
 * @param {Array} p.anomalies   output of findAnomalies
 * @param {{weekend: number, weekday: number}} p.dayTypeTotals  totals over the last 8 weeks
 */
export function computeInsights(p) {
  const insights = [];
  const total = p.thisMonth.reduce((s, c) => s + c.total, 0);
  const lastTotal = p.lastMonthSamePeriod.reduce((s, c) => s + c.total, 0);

  if (total > 0) {
    const projected = forecastMonth(total, p.dayOfMonth, p.daysInMonth);
    const overBudget = p.overallBudget ? projected > p.overallBudget : null;
    insights.push({
      type: 'forecast',
      severity: overBudget ? 'warning' : 'info',
      data: { projected, spent: r2(total), budget: p.overallBudget, overBudget },
    });

    const top = [...p.thisMonth].sort((a, b) => b.total - a.total)[0];
    insights.push({
      type: 'top_category',
      severity: 'info',
      data: { categoryKey: top.key, categoryName: top.name, share: Math.round((top.total / total) * 100), amount: r2(top.total) },
    });
  }

  if (lastTotal > 0 && total > 0) {
    const change = Math.round(((total - lastTotal) / lastTotal) * 100);
    insights.push({ type: 'month_change', severity: change > 15 ? 'warning' : change < -10 ? 'success' : 'info', data: { change, current: r2(total), previous: r2(lastTotal) } });
  }

  // category-level changes vs the same period last month
  const last = new Map(p.lastMonthSamePeriod.map((c) => [c.category_id, c.total]));
  const changes = p.thisMonth
    .map((c) => ({ c, prev: last.get(c.category_id) || 0 }))
    .filter(({ c, prev }) => prev > 0 && Math.abs(c.total - prev) >= 0.05 * Math.max(total, 1))
    .map(({ c, prev }) => ({ c, prev, pct: Math.round(((c.total - prev) / prev) * 100) }))
    .filter((x) => Math.abs(x.pct) >= 25)
    .sort((a, b) => Math.abs(b.pct) - Math.abs(a.pct))
    .slice(0, 2);
  for (const { c, prev, pct } of changes) {
    insights.push({
      type: pct > 0 ? 'category_increase' : 'category_decrease',
      severity: pct > 0 ? 'warning' : 'success',
      data: { categoryKey: c.key, categoryName: c.name, change: Math.abs(pct), current: r2(c.total), previous: r2(prev) },
    });
  }

  for (const a of (p.anomalies || []).slice(0, 2)) {
    insights.push({
      type: 'unusual_expense',
      severity: 'warning',
      data: {
        expenseId: a.expense.id, merchant: a.expense.merchant, amount: r2(a.expense.base_amount),
        date: a.expense.expense_date, times: r2(a.expense.base_amount / a.categoryMean),
      },
    });
  }

  if (p.dayTypeTotals) {
    // 8 weeks = 16 weekend days, 40 weekdays
    const weekendDaily = p.dayTypeTotals.weekend / 16;
    const weekdayDaily = p.dayTypeTotals.weekday / 40;
    if (weekdayDaily > 0 && weekendDaily / weekdayDaily >= 1.5) {
      insights.push({ type: 'weekend_spender', severity: 'info', data: { ratio: r2(weekendDaily / weekdayDaily) } });
    }
  }
  return insights;
}
