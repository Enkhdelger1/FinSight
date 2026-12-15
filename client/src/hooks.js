import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from './api';

/** Load data from the API; reloads when `deps` change. */
export function useApi(path, query, deps = []) {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(true);
  const seq = useRef(0);
  const key = JSON.stringify(query || {});

  const reload = useCallback(() => {
    if (!path) return;
    const id = ++seq.current;
    setLoading(true);
    api.get(path, query)
      .then((d) => { if (id === seq.current) { setData(d); setError(null); } })
      .catch((e) => { if (id === seq.current) setError(e); })
      .finally(() => { if (id === seq.current) setLoading(false); });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path, key, ...deps]);

  useEffect(() => { reload(); }, [reload]);
  return { data, error, loading, reload, setData };
}

/** Categories are used across many pages; cache them for the session. */
let categoryCache = null;
const listeners = new Set();
export function useCategories() {
  const [cats, setCats] = useState(categoryCache);
  useEffect(() => {
    listeners.add(setCats);
    if (!categoryCache) refreshCategories();
    return () => listeners.delete(setCats);
  }, []);
  return cats || [];
}
export async function refreshCategories() {
  categoryCache = await api.get('/categories');
  listeners.forEach((l) => l(categoryCache));
  return categoryCache;
}
export function clearCategoryCache() { categoryCache = null; }

/** Simple event bus so the notification bell refreshes after saves. */
const bus = new EventTarget();
export const emitDataChanged = () => bus.dispatchEvent(new Event('changed'));
export function useDataChanged(fn) {
  useEffect(() => {
    bus.addEventListener('changed', fn);
    return () => bus.removeEventListener('changed', fn);
  }, [fn]);
}

export const CURRENCIES = ['USD', 'EUR', 'MNT', 'GBP', 'JPY', 'CNY', 'KRW', 'RUB', 'AUD', 'CAD', 'CHF', 'SGD', 'HKD', 'INR', 'TRY', 'KZT', 'THB', 'AED'];
