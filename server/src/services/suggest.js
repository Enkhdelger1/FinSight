import { query } from '../db.js';
import { buildUserModel, suggestCategory } from './categorizer.js';

/**
 * Suggest one of the user's categories for an expense, using a Naive Bayes model trained on the
 * seed corpus plus the user's last 500 categorised expenses (merchant, description, item names).
 */
export async function suggestForUser(userId, input) {
  const [{ rows: cats }, { rows: history }] = await Promise.all([
    query('SELECT id, key FROM categories WHERE user_id = $1', [userId]),
    query(
      `SELECT e.merchant, e.description, c.key, c.id AS category_id,
              (SELECT string_agg(i.name, ' ') FROM expense_items i WHERE i.expense_id = e.id) AS items
         FROM expenses e JOIN categories c ON c.id = e.category_id
        WHERE e.user_id = $1 ORDER BY e.created_at DESC LIMIT 500`,
      [userId],
    ),
  ]);
  // built-in categories are labelled by key (shared with the seed corpus); custom ones by id
  const label = (row) => row.key || `id:${row.category_id ?? row.id}`;
  const model = buildUserModel(history.map((h) => ({
    text: [h.merchant, h.merchant, h.description, h.items].filter(Boolean).join(' '),
    label: label(h),
  })));
  const result = suggestCategory(model, input);
  const category = cats.find((c) => label(c) === result.label) || cats.find((c) => c.key === 'other');
  return { categoryId: category?.id ?? null, label: result.label, confidence: result.confidence };
}
