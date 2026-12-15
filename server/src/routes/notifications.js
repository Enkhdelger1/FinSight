import { Router } from 'express';
import { query } from '../db.js';
import { ah } from '../middleware/errors.js';

const router = Router();

router.get('/', ah(async (req, res) => {
  const { rows } = await query(
    'SELECT id, type, data, is_read, created_at FROM notifications WHERE user_id = $1 ORDER BY created_at DESC LIMIT 50',
    [req.userId],
  );
  res.json({ data: rows, unread: rows.filter((r) => !r.is_read).length });
}));

router.post('/read-all', ah(async (req, res) => {
  await query('UPDATE notifications SET is_read = true WHERE user_id = $1 AND NOT is_read', [req.userId]);
  res.status(204).end();
}));

router.post('/:id/read', ah(async (req, res) => {
  await query('UPDATE notifications SET is_read = true WHERE id = $1 AND user_id = $2', [req.params.id, req.userId]);
  res.status(204).end();
}));

router.delete('/:id', ah(async (req, res) => {
  await query('DELETE FROM notifications WHERE id = $1 AND user_id = $2', [req.params.id, req.userId]);
  res.status(204).end();
}));

export default router;
