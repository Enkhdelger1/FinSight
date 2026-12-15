import { Router } from 'express';
import { z } from 'zod';
import { query } from '../db.js';
import { ah, validate, HttpError } from '../middleware/errors.js';

const router = Router();

router.get('/', ah(async (req, res) => {
  const { rows } = await query(
    `SELECT c.id, c.key, c.name, c.icon, c.color,
            (SELECT COUNT(*)::int FROM expenses e WHERE e.category_id = c.id) AS expense_count
       FROM categories c WHERE c.user_id = $1 ORDER BY c.key IS NULL, c.id`,
    [req.userId],
  );
  res.json(rows);
}));

const schema = z.object({
  name: z.string().trim().min(1).max(80),
  icon: z.string().trim().min(1).max(16).default('📦'),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).default('#64748b'),
});

router.post('/', validate(schema), ah(async (req, res) => {
  const { name, icon, color } = req.body;
  const { rows } = await query(
    'INSERT INTO categories (user_id, name, icon, color) VALUES ($1, $2, $3, $4) RETURNING id, key, name, icon, color',
    [req.userId, name, icon, color],
  );
  res.status(201).json(rows[0]);
}));

router.put('/:id', validate(schema.partial()), ah(async (req, res) => {
  const { name, icon, color } = req.body;
  const { rows } = await query(
    `UPDATE categories SET name = COALESCE($3, name), icon = COALESCE($4, icon), color = COALESCE($5, color)
      WHERE id = $1 AND user_id = $2 RETURNING id, key, name, icon, color`,
    [req.params.id, req.userId, name ?? null, icon ?? null, color ?? null],
  );
  if (!rows[0]) throw new HttpError(404, 'Category not found');
  res.json(rows[0]);
}));

router.delete('/:id', ah(async (req, res) => {
  const { rows } = await query('SELECT key FROM categories WHERE id = $1 AND user_id = $2', [req.params.id, req.userId]);
  if (!rows[0]) throw new HttpError(404, 'Category not found');
  if (rows[0].key) throw new HttpError(400, 'Built-in categories cannot be deleted');
  // move expenses to "Other" before deleting
  await query(
    `UPDATE expenses SET category_id = (SELECT id FROM categories WHERE user_id = $2 AND key = 'other')
      WHERE category_id = $1 AND user_id = $2`,
    [req.params.id, req.userId],
  );
  await query('DELETE FROM categories WHERE id = $1 AND user_id = $2', [req.params.id, req.userId]);
  res.status(204).end();
}));

export default router;
