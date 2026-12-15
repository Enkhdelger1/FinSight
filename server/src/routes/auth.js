import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { query, tx } from '../db.js';
import { ah, validate, HttpError } from '../middleware/errors.js';
import { signToken, requireAuth } from '../middleware/auth.js';
import { createDefaultCategories } from '../services/defaultCategories.js';
import { SUPPORTED_CURRENCIES } from '../services/currency.js';

const router = Router();
const USER_FIELDS = 'id, email, name, base_currency, language, created_at';

const registerSchema = z.object({
  name: z.string().trim().min(1).max(120),
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(8).max(200),
  baseCurrency: z.enum(SUPPORTED_CURRENCIES).default('USD'),
  language: z.enum(['en', 'mn']).default('en'),
});

router.post('/register', validate(registerSchema), ah(async (req, res) => {
  const { name, email, password, baseCurrency, language } = req.body;
  const hash = await bcrypt.hash(password, 10);
  const user = await tx(async (c) => {
    const exists = await c.query('SELECT 1 FROM users WHERE email = $1', [email]);
    if (exists.rowCount) throw new HttpError(409, 'Email is already registered');
    const { rows } = await c.query(
      `INSERT INTO users (email, password_hash, name, base_currency, language)
       VALUES ($1, $2, $3, $4, $5) RETURNING ${USER_FIELDS}`,
      [email, hash, name, baseCurrency, language],
    );
    await createDefaultCategories(c, rows[0].id);
    return rows[0];
  });
  res.status(201).json({ token: signToken(user), user });
}));

const loginSchema = z.object({ email: z.string().trim().toLowerCase().email(), password: z.string().min(1) });

router.post('/login', validate(loginSchema), ah(async (req, res) => {
  const { rows } = await query(`SELECT ${USER_FIELDS}, password_hash FROM users WHERE email = $1`, [req.body.email]);
  const row = rows[0];
  if (!row || !(await bcrypt.compare(req.body.password, row.password_hash))) {
    throw new HttpError(401, 'Invalid email or password');
  }
  const { password_hash: _ignored, ...user } = row;
  res.json({ token: signToken(user), user });
}));

router.get('/me', requireAuth, ah(async (req, res) => {
  const { rows } = await query(`SELECT ${USER_FIELDS} FROM users WHERE id = $1`, [req.userId]);
  if (!rows[0]) throw new HttpError(401, 'User no longer exists');
  res.json(rows[0]);
}));

export default router;
