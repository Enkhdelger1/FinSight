import { query, tx } from '../db.js';
import { getRate } from './currency.js';
import { HttpError } from '../middleware/errors.js';
import { checkBudgetAlerts } from './budgets.js';

export async function getBaseCurrency(userId, client = { query }) {
  const { rows } = await client.query('SELECT base_currency FROM users WHERE id = $1', [userId]);
  return rows[0].base_currency;
}

async function assertCategory(client, userId, categoryId) {
  if (categoryId == null) return;
  const { rowCount } = await client.query('SELECT 1 FROM categories WHERE id = $1 AND user_id = $2', [categoryId, userId]);
  if (!rowCount) throw new HttpError(400, 'Unknown category');
}

export async function getExpense(userId, id, client = { query }) {
  const { rows } = await client.query(
    `SELECT e.*, c.name AS category_name, c.key AS category_key, c.icon AS category_icon, c.color AS category_color,
            COALESCE((SELECT json_agg(json_build_object('id', i.id, 'name', i.name, 'quantity', i.quantity,
                       'unitPrice', i.unit_price, 'total', i.total) ORDER BY i.id)
                      FROM expense_items i WHERE i.expense_id = e.id), '[]') AS items
       FROM expenses e LEFT JOIN categories c ON c.id = e.category_id
      WHERE e.id = $1 AND e.user_id = $2`,
    [id, userId],
  );
  return rows[0] || null;
}

async function replaceItems(client, expenseId, items) {
  await client.query('DELETE FROM expense_items WHERE expense_id = $1', [expenseId]);
  for (const it of items) {
    await client.query(
      'INSERT INTO expense_items (expense_id, name, quantity, unit_price, total) VALUES ($1, $2, $3, $4, $5)',
      [expenseId, it.name, it.quantity ?? 1, it.unitPrice ?? null, it.total],
    );
  }
}

/** Create an expense, normalising the amount into the user's base currency. */
export async function createExpense(userId, data) {
  const expense = await tx(async (c) => {
    await assertCategory(c, userId, data.categoryId);
    const base = await getBaseCurrency(userId, c);
    const rate = await getRate(data.currency, base);
    if (data.receiptId) {
      const r = await c.query('SELECT 1 FROM receipts WHERE id = $1 AND user_id = $2', [data.receiptId, userId]);
      if (!r.rowCount) throw new HttpError(400, 'Unknown receipt');
      await c.query("UPDATE receipts SET status = 'saved' WHERE id = $1", [data.receiptId]);
    }
    const { rows } = await c.query(
      `INSERT INTO expenses (user_id, category_id, receipt_id, amount, currency, base_amount, base_currency, exchange_rate,
                             merchant, description, expense_date, payment_method, source)
       VALUES ($1,$2,$3,$4,$5,ROUND($4::numeric * $6::numeric, 2),$7,$6,$8,$9,$10,$11,$12) RETURNING id`,
      [userId, data.categoryId ?? null, data.receiptId ?? null, data.amount, data.currency, rate, base,
        data.merchant ?? null, data.description ?? null, data.expenseDate, data.paymentMethod,
        data.receiptId ? 'receipt' : 'manual'],
    );
    if (data.items?.length) await replaceItems(c, rows[0].id, data.items);
    return getExpense(userId, rows[0].id, c);
  });
  const alerts = await checkBudgetAlerts(userId, expense.expense_date);
  return { expense, alerts };
}

export async function updateExpense(userId, id, data) {
  const expense = await tx(async (c) => {
    const existing = await getExpense(userId, id, c);
    if (!existing) throw new HttpError(404, 'Expense not found');
    if (data.categoryId !== undefined) await assertCategory(c, userId, data.categoryId);
    const merged = {
      categoryId: data.categoryId !== undefined ? data.categoryId : existing.category_id,
      amount: data.amount ?? existing.amount,
      currency: data.currency ?? existing.currency,
      merchant: data.merchant !== undefined ? data.merchant : existing.merchant,
      description: data.description !== undefined ? data.description : existing.description,
      expenseDate: data.expenseDate ?? existing.expense_date,
      paymentMethod: data.paymentMethod ?? existing.payment_method,
    };
    const base = await getBaseCurrency(userId, c);
    // keep the original rate unless the amount's currency changed
    const rate = merged.currency === existing.currency && base === existing.base_currency
      ? existing.exchange_rate
      : await getRate(merged.currency, base);
    await c.query(
      `UPDATE expenses SET category_id=$3, amount=$4, currency=$5, exchange_rate=$6, base_amount=ROUND($4::numeric * $6::numeric, 2),
              base_currency=$7, merchant=$8, description=$9, expense_date=$10, payment_method=$11, updated_at=now()
        WHERE id=$1 AND user_id=$2`,
      [id, userId, merged.categoryId, merged.amount, merged.currency, rate, base, merged.merchant,
        merged.description, merged.expenseDate, merged.paymentMethod],
    );
    if (data.items) await replaceItems(c, id, data.items);
    return getExpense(userId, id, c);
  });
  const alerts = await checkBudgetAlerts(userId, expense.expense_date);
  return { expense, alerts };
}
