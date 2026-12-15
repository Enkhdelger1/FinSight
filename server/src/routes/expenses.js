import { Router } from 'express';
import { z } from 'zod';
import { query } from '../db.js';
import { ah, validate, HttpError } from '../middleware/errors.js';
import { SUPPORTED_CURRENCIES } from '../services/currency.js';
import { createExpense, updateExpense, getExpense } from '../services/expenses.js';

const router = Router();

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Expected YYYY-MM-DD');
const itemSchema = z.object({
  name: z.string().trim().min(1).max(200),
  quantity: z.coerce.number().positive().default(1),
  unitPrice: z.coerce.number().nullable().optional(),
  total: z.coerce.number(),
});
const expenseSchema = z.object({
  amount: z.coerce.number().nonnegative().max(1e13),
  currency: z.enum(SUPPORTED_CURRENCIES),
  categoryId: z.coerce.number().int().positive().nullable().optional(),
  merchant: z.string().trim().max(160).nullable().optional(),
  description: z.string().trim().max(2000).nullable().optional(),
  expenseDate: isoDate,
  paymentMethod: z.enum(['cash', 'card', 'transfer', 'other']).default('card'),
  receiptId: z.coerce.number().int().positive().nullable().optional(),
  items: z.array(itemSchema).max(200).optional(),
});

const listSchema = z.object({
  from: isoDate.optional(),
  to: isoDate.optional(),
  categoryId: z.coerce.number().int().optional(),
  q: z.string().trim().max(100).optional(),
  source: z.enum(['manual', 'receipt']).optional(),
  sort: z.enum(['date_desc', 'date_asc', 'amount_desc', 'amount_asc']).default('date_desc'),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(500).default(25),
});

const SORTS = {
  date_desc: 'e.expense_date DESC, e.id DESC',
  date_asc: 'e.expense_date ASC, e.id ASC',
  amount_desc: 'e.base_amount DESC, e.id DESC',
  amount_asc: 'e.base_amount ASC, e.id ASC',
};

/** Build a WHERE clause for expense filters (shared with CSV export). */
export function buildFilter(userId, f) {
  const where = ['e.user_id = $1'];
  const params = [userId];
  const add = (sql, v) => { params.push(v); where.push(sql.replace('?', `$${params.length}`)); };
  if (f.from) add('e.expense_date >= ?', f.from);
  if (f.to) add('e.expense_date <= ?', f.to);
  if (f.categoryId) add('e.category_id = ?', f.categoryId);
  if (f.source) add('e.source = ?', f.source);
  if (f.q) {
    params.push(`%${f.q}%`);
    const i = params.length;
    where.push(`(e.merchant ILIKE $${i} OR e.description ILIKE $${i})`);
  }
  return { where: where.join(' AND '), params };
}

router.get('/', validate(listSchema, 'query'), ah(async (req, res) => {
  const f = req.validQuery;
  const { where, params } = buildFilter(req.userId, f);
  const offset = (f.page - 1) * f.pageSize;
  const [list, agg] = await Promise.all([
    query(
      `SELECT e.id, e.amount, e.currency, e.base_amount, e.base_currency, e.exchange_rate, e.merchant, e.description,
              e.expense_date, e.payment_method, e.source, e.receipt_id, e.category_id,
              c.name AS category_name, c.key AS category_key, c.icon AS category_icon, c.color AS category_color
         FROM expenses e LEFT JOIN categories c ON c.id = e.category_id
        WHERE ${where} ORDER BY ${SORTS[f.sort]} LIMIT ${f.pageSize} OFFSET ${offset}`,
      params,
    ),
    query(`SELECT COUNT(*)::int AS count, COALESCE(SUM(e.base_amount), 0) AS total FROM expenses e WHERE ${where}`, params),
  ]);
  res.json({ data: list.rows, total: agg.rows[0].count, sum: agg.rows[0].total, page: f.page, pageSize: f.pageSize });
}));

router.get('/:id', ah(async (req, res) => {
  const e = await getExpense(req.userId, Number(req.params.id));
  if (!e) throw new HttpError(404, 'Expense not found');
  res.json(e);
}));

router.post('/', validate(expenseSchema), ah(async (req, res) => {
  const result = await createExpense(req.userId, req.body);
  res.status(201).json(result);
}));

router.put('/:id', validate(expenseSchema.partial()), ah(async (req, res) => {
  res.json(await updateExpense(req.userId, Number(req.params.id), req.body));
}));

router.delete('/:id', ah(async (req, res) => {
  const { rowCount } = await query('DELETE FROM expenses WHERE id = $1 AND user_id = $2', [req.params.id, req.userId]);
  if (!rowCount) throw new HttpError(404, 'Expense not found');
  res.status(204).end();
}));

export default router;
