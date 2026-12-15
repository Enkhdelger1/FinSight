/** Display name for a category: built-ins are translated by key, custom ones use their name. */
export function categoryName(t, c) {
  if (!c) return t('categories.uncategorized');
  const key = c.key ?? c.category_key ?? c.categoryKey;
  const name = c.name ?? c.category_name ?? c.categoryName;
  if (key) return t(`categories.${key}`);
  return name || t('categories.uncategorized');
}
