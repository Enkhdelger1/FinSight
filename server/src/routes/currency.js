import { Router } from 'express';
import { z } from 'zod';
import { ah, validate } from '../middleware/errors.js';
import { SUPPORTED_CURRENCIES, getRates, rateBetween } from '../services/currency.js';

const router = Router();

router.get('/currencies', (_req, res) => res.json(SUPPORTED_CURRENCIES));

/** Rates for the supported currencies, expressed against ?base= (default USD). */
router.get('/rates', validate(z.object({ base: z.enum(SUPPORTED_CURRENCIES).default('USD') }), 'query'), ah(async (req, res) => {
  const { rates, provider, fetchedAt, stale } = await getRates();
  const base = req.validQuery.base;
  const out = {};
  for (const c of SUPPORTED_CURRENCIES) if (rates[c]) out[c] = rateBetween(rates, base, c);
  res.json({ base, rates: out, provider, fetchedAt, stale: Boolean(stale) });
}));

router.get('/convert', validate(z.object({
  amount: z.coerce.number().nonnegative(),
  from: z.enum(SUPPORTED_CURRENCIES),
  to: z.enum(SUPPORTED_CURRENCIES),
}), 'query'), ah(async (req, res) => {
  const { amount, from, to } = req.validQuery;
  const { rates, fetchedAt } = await getRates();
  const rate = rateBetween(rates, from, to);
  res.json({ amount, from, to, rate, result: Math.round(amount * rate * 100) / 100, fetchedAt });
}));

export default router;
