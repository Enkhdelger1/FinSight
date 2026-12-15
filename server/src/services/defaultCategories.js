// Built-in categories created for every new user. `key` is translated on the client.
// The first eight use a colour-blind-validated categorical palette in fixed order; the rest are neutral greys.
export const DEFAULT_CATEGORIES = [
  { key: 'groceries', name: 'Groceries', icon: '🛒', color: '#257de0' },
  { key: 'dining', name: 'Dining & Cafés', icon: '🍽️', color: '#f47230' },
  { key: 'transport', name: 'Transport', icon: '🚌', color: '#00b894' },
  { key: 'shopping', name: 'Shopping', icon: '🛍️', color: '#f2a600' },
  { key: 'utilities', name: 'Bills & Utilities', icon: '💡', color: '#ee7fac' },
  { key: 'housing', name: 'Housing & Rent', icon: '🏠', color: '#008a17' },
  { key: 'health', name: 'Health', icon: '💊', color: '#6a4ce2' },
  { key: 'entertainment', name: 'Entertainment', icon: '🎬', color: '#ec4647' },
  { key: 'education', name: 'Education', icon: '📚', color: '#7c8796' },
  { key: 'travel', name: 'Travel', icon: '✈️', color: '#a3acb9' },
  { key: 'other', name: 'Other', icon: '📦', color: '#5f6b7a' },
];

export async function createDefaultCategories(client, userId) {
  const values = [];
  const params = [];
  DEFAULT_CATEGORIES.forEach((c, i) => {
    const o = i * 5;
    values.push(`($${o + 1}, $${o + 2}, $${o + 3}, $${o + 4}, $${o + 5})`);
    params.push(userId, c.key, c.name, c.icon, c.color);
  });
  await client.query(
    `INSERT INTO categories (user_id, key, name, icon, color) VALUES ${values.join(',')}`,
    params,
  );
}
