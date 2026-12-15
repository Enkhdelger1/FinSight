import { query } from '../db.js';

/** 'YYYY-MM' -> [firstDay, firstDayOfNextMonth] as ISO dates */
export function monthRange(month) {
  const [y, m] = month.split('-').map(Number);
  const start = `${y}-${String(m).padStart(2, '0')}-01`;
  const ny = m === 12 ? y + 1 : y;
  const nm = m === 12 ? 1 : m + 1;
  return [start, `${ny}-${String(nm).padStart(2, '0')}-01`];
}

export const currentMonth = () => new Date().toISOString().slice(0, 7);

/** Budgets for a month with amount spent so far (in the user's base currency). */
export async function getBudgetStatus(userId, month = currentMonth()) {
  const [from, to] = monthRange(month);
  const { rows } = await query(
    `SELECT b.id, b.category_id, b.amount, b.alert_threshold,
            c.name AS category_name, c.key AS category_key, c.icon, c.color,
            COALESCE((SELECT SUM(e.base_amount) FROM expenses e
                       WHERE e.user_id = b.user_id
                         AND e.expense_date >= $2 AND e.expense_date < $3
                         AND (b.category_id IS NULL OR e.category_id = b.category_id)), 0) AS spent
       FROM budgets b LEFT JOIN categories c ON c.id = b.category_id
      WHERE b.user_id = $1
      ORDER BY b.category_id NULLS FIRST, c.name`,
    [userId, from, to],
  );
  return rows.map((r) => {
    const percent = r.amount > 0 ? Math.round((r.spent / r.amount) * 1000) / 10 : 0;
    return {
      ...r,
      spent: Math.round(r.spent * 100) / 100,
      remaining: Math.round((r.amount - r.spent) * 100) / 100,
      percent,
      status: percent >= 100 ? 'exceeded' : percent >= r.alert_threshold ? 'warning' : 'ok',
    };
  });
}

/**
 * Create budget notifications for the month of `date` when a threshold is crossed.
 * Each (budget, month, level) alert is created at most once thanks to the dedupe key.
 */
export async function checkBudgetAlerts(userId, date) {
  const month = String(date).slice(0, 7);
  const statuses = await getBudgetStatus(userId, month);
  const created = [];
  for (const b of statuses) {
    if (b.status === 'ok') continue;
    const type = b.status === 'exceeded' ? 'budget_exceeded' : 'budget_warning';
    const data = {
      budgetId: b.id, month, percent: b.percent, spent: b.spent, amount: b.amount,
      categoryKey: b.category_key, categoryName: b.category_name, threshold: b.alert_threshold,
    };
    const { rows } = await query(
      `INSERT INTO notifications (user_id, type, dedupe_key, data) VALUES ($1, $2, $3, $4)
       ON CONFLICT (user_id, dedupe_key) DO NOTHING RETURNING *`,
      [userId, type, `${type}:${b.id}:${month}`, data],
    );
    if (rows[0]) created.push(rows[0]);
  }
  return created;
}
