import { Router } from 'express';
import { z } from 'zod';
import { query } from '../db.js';
import { ah, validate } from '../middleware/errors.js';
import { computeInsights, findAnomalies } from '../services/insights.js';
import { getBudgetStatus } from '../services/budgets.js';
import { buildFilter } from './expenses.js';

const router = Router();
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const iso = (d) => d.toISOString().slice(0, 10);
const addDays = (s, n) => { const d = new Date(`${s}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return iso(d); };
const daysBetween = (a, b) => Math.round((new Date(`${b}T00:00:00Z`) - new Date(`${a}T00:00:00Z`)) / 86400000) + 1;
const r2 = (n) => Math.round(n * 100) / 100;

function defaultRange(q) {
  const today = iso(new Date());
  return { from: q.from || `${today.slice(0, 7)}-01`, to: q.to || today };
}

const rangeSchema = z.object({ from: isoDate.optional(), to: isoDate.optional() });

// shift an ISO date by whole months, clamping the day (e.g. Mar 31 -> Feb 28)
function addMonths(s, n) {
  const [y, m, d] = s.split('-').map(Number);
  const last = new Date(Date.UTC(y, m - 1 + n + 1, 0)).getUTCDate();
  return iso(new Date(Date.UTC(y, m - 1 + n, Math.min(d, last))));
}

/**
 * Totals for a period, compared with the previous period of the same length
 * (or, with compare=month, with the same dates one month earlier).
 */
router.get('/summary', validate(rangeSchema.extend({ compare: z.enum(['period', 'month']).default('period') }), 'query'), ah(async (req, res) => {
  const { from, to } = defaultRange(req.validQuery);
  const days = daysBetween(from, to);
  let prevTo = addDays(from, -1);
  let prevFrom = addDays(prevTo, -(days - 1));
  if (req.validQuery.compare === 'month') { prevFrom = addMonths(from, -1); prevTo = addMonths(to, -1); }
  const u = req.userId;

  const [cur, prev, byCat, merchants, sources] = await Promise.all([
    query(`SELECT COUNT(*)::int AS count, COALESCE(SUM(base_amount),0) AS total, COALESCE(MAX(base_amount),0) AS largest
             FROM expenses WHERE user_id=$1 AND expense_date BETWEEN $2 AND $3`, [u, from, to]),
    query(`SELECT COALESCE(SUM(base_amount),0) AS total FROM expenses WHERE user_id=$1 AND expense_date BETWEEN $2 AND $3`, [u, prevFrom, prevTo]),
    query(`SELECT c.id AS category_id, c.key, c.name, c.icon, c.color, COUNT(e.id)::int AS count, COALESCE(SUM(e.base_amount),0) AS total
             FROM expenses e LEFT JOIN categories c ON c.id = e.category_id
            WHERE e.user_id=$1 AND e.expense_date BETWEEN $2 AND $3
            GROUP BY c.id ORDER BY total DESC`, [u, from, to]),
    query(`SELECT merchant, COUNT(*)::int AS count, SUM(base_amount) AS total FROM expenses
            WHERE user_id=$1 AND expense_date BETWEEN $2 AND $3 AND merchant IS NOT NULL AND merchant <> ''
            GROUP BY merchant ORDER BY total DESC LIMIT 5`, [u, from, to]),
    query(`SELECT source, COUNT(*)::int AS count FROM expenses WHERE user_id=$1 AND expense_date BETWEEN $2 AND $3 GROUP BY source`, [u, from, to]),
  ]);
  const { count, total, largest } = cur.rows[0];
  const prevTotal = prev.rows[0].total;
  res.json({
    from, to, days, count,
    total: r2(total),
    largest: r2(largest),
    avgPerDay: r2(total / days),
    avgPerExpense: count ? r2(total / count) : 0,
    previous: { from: prevFrom, to: prevTo, total: r2(prevTotal) },
    change: prevTotal > 0 ? Math.round(((total - prevTotal) / prevTotal) * 1000) / 10 : null,
    byCategory: byCat.rows.map((r) => ({ ...r, total: r2(r.total), share: total ? Math.round((r.total / total) * 1000) / 10 : 0 })),
    topMerchants: merchants.rows,
    bySource: Object.fromEntries(sources.rows.map((s) => [s.source, s.count])),
  });
}));

/** Monthly totals for the last N months, split by category. */
router.get('/trend', validate(z.object({ months: z.coerce.number().int().min(1).max(36).default(12) }), 'query'), ah(async (req, res) => {
  const n = req.validQuery.months;
  const { rows } = await query(
    `WITH months AS (
       SELECT to_char(d, 'YYYY-MM') AS month
         FROM generate_series(date_trunc('month', CURRENT_DATE) - ($2::int - 1) * interval '1 month',
                              date_trunc('month', CURRENT_DATE), interval '1 month') d)
     SELECT m.month, e.category_id, COALESCE(SUM(e.base_amount), 0) AS total
       FROM months m LEFT JOIN expenses e
         ON e.user_id = $1 AND to_char(e.expense_date, 'YYYY-MM') = m.month
      GROUP BY m.month, e.category_id ORDER BY m.month`,
    [req.userId, n],
  );
  const months = [...new Set(rows.map((r) => r.month))];
  const totals = months.map((m) => r2(rows.filter((r) => r.month === m).reduce((s, r) => s + r.total, 0)));
  const byCategory = {};
  for (const r of rows) {
    if (r.category_id == null && r.total === 0) continue;
    const k = r.category_id ?? 'none';
    byCategory[k] ??= months.map(() => 0);
    byCategory[k][months.indexOf(r.month)] = r2(r.total);
  }
  res.json({ months, totals, byCategory });
}));

/** Daily totals within a range (default: this month). */
router.get('/daily', validate(rangeSchema, 'query'), ah(async (req, res) => {
  const { from, to } = defaultRange(req.validQuery);
  const { rows } = await query(
    `SELECT d::date::text AS date, COALESCE(SUM(e.base_amount), 0) AS total
       FROM generate_series($2::date, $3::date, interval '1 day') d
       LEFT JOIN expenses e ON e.user_id = $1 AND e.expense_date = d::date
      GROUP BY d ORDER BY d`,
    [req.userId, from, to],
  );
  res.json(rows.map((r) => ({ date: r.date, total: r2(r.total) })));
}));

/** AI-style insights: forecast, trends, anomalies, habits. */
router.get('/insights', ah(async (req, res) => {
  const u = req.userId;
  const today = new Date();
  const todayIso = iso(today);
  const monthStart = `${todayIso.slice(0, 7)}-01`;
  const dayOfMonth = today.getUTCDate();
  const daysInMonth = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() + 1, 0)).getUTCDate();
  const prevMonthStart = iso(new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() - 1, 1)));
  const prevMonthDays = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), 0)).getUTCDate();
  const prevSamePeriodEnd = addDays(prevMonthStart, Math.min(dayOfMonth, prevMonthDays) - 1);

  const byCatSql = `SELECT c.id AS category_id, c.key, c.name, SUM(e.base_amount) AS total
                      FROM expenses e LEFT JOIN categories c ON c.id = e.category_id
                     WHERE e.user_id=$1 AND e.expense_date BETWEEN $2 AND $3 GROUP BY c.id`;
  const [thisMonth, lastMonth, history, recent, dayType, budgets] = await Promise.all([
    query(byCatSql, [u, monthStart, todayIso]),
    query(byCatSql, [u, prevMonthStart, prevSamePeriodEnd]),
    query(`SELECT id, category_id, base_amount, merchant, expense_date FROM expenses
            WHERE user_id=$1 AND expense_date BETWEEN $2 AND $3`, [u, addDays(todayIso, -120), addDays(monthStart, -1)]),
    query(`SELECT id, category_id, base_amount, merchant, expense_date FROM expenses
            WHERE user_id=$1 AND expense_date BETWEEN $2 AND $3`, [u, monthStart, todayIso]),
    query(`SELECT COALESCE(SUM(base_amount) FILTER (WHERE EXTRACT(ISODOW FROM expense_date) >= 6), 0) AS weekend,
                  COALESCE(SUM(base_amount) FILTER (WHERE EXTRACT(ISODOW FROM expense_date) < 6), 0) AS weekday
             FROM expenses WHERE user_id=$1 AND expense_date > $2 AND expense_date <= $3`, [u, addDays(todayIso, -56), todayIso]),
    getBudgetStatus(u),
  ]);
  const overall = budgets.find((b) => b.category_id == null);
  const insights = computeInsights({
    thisMonth: thisMonth.rows,
    lastMonthSamePeriod: lastMonth.rows,
    dayOfMonth,
    daysInMonth,
    overallBudget: overall ? overall.amount : null,
    anomalies: findAnomalies(history.rows, recent.rows),
    dayTypeTotals: dayType.rows[0],
  });
  for (const b of budgets.filter((x) => x.status !== 'ok')) {
    insights.push({
      type: b.status === 'exceeded' ? 'budget_exceeded' : 'budget_warning',
      severity: b.status === 'exceeded' ? 'danger' : 'warning',
      data: { categoryKey: b.category_key, categoryName: b.category_name, percent: b.percent, spent: b.spent, amount: b.amount },
    });
  }
  res.json(insights);
}));

/** CSV export of expenses using the same filters as the expense list. */
router.get('/export.csv', validate(z.object({
  from: isoDate.optional(), to: isoDate.optional(), categoryId: z.coerce.number().int().optional(),
  q: z.string().max(100).optional(), source: z.enum(['manual', 'receipt']).optional(),
}), 'query'), ah(async (req, res) => {
  const { where, params } = buildFilter(req.userId, req.validQuery);
  const { rows } = await query(
    `SELECT e.expense_date, e.merchant, COALESCE(c.name, '') AS category, e.description, e.amount, e.currency,
            e.exchange_rate, e.base_amount, e.base_currency, e.payment_method, e.source
       FROM expenses e LEFT JOIN categories c ON c.id = e.category_id
      WHERE ${where} ORDER BY e.expense_date DESC, e.id DESC`,
    params,
  );
  const header = ['date', 'merchant', 'category', 'description', 'amount', 'currency', 'exchange_rate', 'base_amount', 'base_currency', 'payment_method', 'source'];
  const esc = (v) => {
    if (v == null) return '';
    let s = String(v);
    if (/^[=+\-@]/.test(s)) s = `'${s}`; // guard against CSV formula injection
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const csv = [header.join(','), ...rows.map((r) => [
    r.expense_date, r.merchant, r.category, r.description, r.amount, r.currency, r.exchange_rate,
    r.base_amount, r.base_currency, r.payment_method, r.source,
  ].map(esc).join(','))].join('\n');
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="expenses-${iso(new Date())}.csv"`);
  res.send(`﻿${csv}`); // BOM so Excel opens UTF-8 (Cyrillic) correctly
}));

export default router;
