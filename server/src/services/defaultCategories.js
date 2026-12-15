// Built-in categories created for every new user. `key` is translated on the client.
export const DEFAULT_CATEGORIES = [
  { key: 'groceries', name: 'Groceries', icon: '🛒', color: '#16a34a' },
  { key: 'dining', name: 'Dining & Cafés', icon: '🍽️', color: '#f97316' },
  { key: 'transport', name: 'Transport', icon: '🚌', color: '#0ea5e9' },
  { key: 'shopping', name: 'Shopping', icon: '🛍️', color: '#a855f7' },
  { key: 'utilities', name: 'Bills & Utilities', icon: '💡', color: '#eab308' },
  { key: 'housing', name: 'Housing & Rent', icon: '🏠', color: '#78716c' },
  { key: 'health', name: 'Health', icon: '💊', color: '#ef4444' },
  { key: 'entertainment', name: 'Entertainment', icon: '🎬', color: '#ec4899' },
  { key: 'education', name: 'Education', icon: '📚', color: '#6366f1' },
  { key: 'travel', name: 'Travel', icon: '✈️', color: '#14b8a6' },
  { key: 'other', name: 'Other', icon: '📦', color: '#64748b' },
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
