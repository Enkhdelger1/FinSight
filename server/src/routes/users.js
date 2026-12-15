import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { query, tx } from '../db.js';
import { ah, validate, HttpError } from '../middleware/errors.js';
import { SUPPORTED_CURRENCIES, getRates, rateBetween } from '../services/currency.js';

const router = Router();

const settingsSchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  language: z.enum(['en', 'mn']).optional(),
  baseCurrency: z.enum(SUPPORTED_CURRENCIES).optional(),
});

/**
 * Update profile settings. Changing the base currency re-normalises every stored expense and
 * converts budget limits, so all dashboards stay consistent in the new currency.
 */
router.patch('/me', validate(settingsSchema), ah(async (req, res) => {
  const { name, language, baseCurrency } = req.body;
  const user = await tx(async (c) => {
    const { rows: [current] } = await c.query('SELECT base_currency FROM users WHERE id = $1', [req.userId]);
    if (baseCurrency && baseCurrency !== current.base_currency) {
      const { rates } = await getRates();
      const { rows: currencies } = await c.query('SELECT DISTINCT currency FROM expenses WHERE user_id = $1', [req.userId]);
      for (const { currency } of currencies) {
        const rate = rateBetween(rates, currency, baseCurrency);
        await c.query(
          `UPDATE expenses SET exchange_rate = $3, base_amount = ROUND(amount * $3::numeric, 2), base_currency = $4, updated_at = now()
            WHERE user_id = $1 AND currency = $2`,
          [req.userId, currency, rate, baseCurrency],
        );
      }
      const budgetRate = rateBetween(rates, current.base_currency, baseCurrency);
      await c.query('UPDATE budgets SET amount = ROUND(amount * $2::numeric, 2) WHERE user_id = $1', [req.userId, budgetRate]);
    }
    const { rows } = await c.query(
      `UPDATE users SET name = COALESCE($2, name), language = COALESCE($3, language), base_currency = COALESCE($4, base_currency)
        WHERE id = $1 RETURNING id, email, name, base_currency, language, created_at`,
      [req.userId, name ?? null, language ?? null, baseCurrency ?? null],
    );
    return rows[0];
  });
  res.json(user);
}));

const passwordSchema = z.object({ currentPassword: z.string().min(1), newPassword: z.string().min(8).max(200) });

router.post('/me/password', validate(passwordSchema), ah(async (req, res) => {
  const { rows } = await query('SELECT password_hash FROM users WHERE id = $1', [req.userId]);
  if (!(await bcrypt.compare(req.body.currentPassword, rows[0].password_hash))) {
    throw new HttpError(400, 'Current password is incorrect');
  }
  await query('UPDATE users SET password_hash = $2 WHERE id = $1', [req.userId, await bcrypt.hash(req.body.newPassword, 10)]);
  res.status(204).end();
}));

export default router;
