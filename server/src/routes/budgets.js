import { Router } from 'express';
import { z } from 'zod';
import { query } from '../db.js';
import { ah, validate, HttpError } from '../middleware/errors.js';
import { getBudgetStatus, checkBudgetAlerts, currentMonth } from '../services/budgets.js';

const router = Router();
const month = z.string().regex(/^\d{4}-\d{2}$/);

router.get('/', validate(z.object({ month: month.optional() }), 'query'), ah(async (req, res) => {
  res.json(await getBudgetStatus(req.userId, req.validQuery.month || currentMonth()));
}));

const schema = z.object({
  categoryId: z.coerce.number().int().positive().nullable().default(null),
  amount: z.coerce.number().positive().max(1e13),
  alertThreshold: z.coerce.number().int().min(1).max(100).default(80),
});

router.post('/', validate(schema), ah(async (req, res) => {
  const { categoryId, amount, alertThreshold } = req.body;
  if (categoryId) {
    const c = await query('SELECT 1 FROM categories WHERE id = $1 AND user_id = $2', [categoryId, req.userId]);
    if (!c.rowCount) throw new HttpError(400, 'Unknown category');
  }
  const { rows } = await query(
    `INSERT INTO budgets (user_id, category_id, amount, alert_threshold) VALUES ($1,$2,$3,$4) RETURNING *`,
    [req.userId, categoryId, amount, alertThreshold],
  );
  await checkBudgetAlerts(req.userId, currentMonth());
  res.status(201).json(rows[0]);
}));

router.put('/:id', validate(schema.pick({ amount: true, alertThreshold: true }).partial()), ah(async (req, res) => {
  const { rows } = await query(
    `UPDATE budgets SET amount = COALESCE($3, amount), alert_threshold = COALESCE($4, alert_threshold)
      WHERE id = $1 AND user_id = $2 RETURNING *`,
    [req.params.id, req.userId, req.body.amount ?? null, req.body.alertThreshold ?? null],
  );
  if (!rows[0]) throw new HttpError(404, 'Budget not found');
  await checkBudgetAlerts(req.userId, currentMonth());
  res.json(rows[0]);
}));

router.delete('/:id', ah(async (req, res) => {
  const { rowCount } = await query('DELETE FROM budgets WHERE id = $1 AND user_id = $2', [req.params.id, req.userId]);
  if (!rowCount) throw new HttpError(404, 'Budget not found');
  res.status(204).end();
}));

export default router;
