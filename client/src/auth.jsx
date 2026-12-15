import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api, tokenStore, setUnauthorizedHandler } from './api';
import i18n from './i18n';
import { clearCategoryCache } from './hooks';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [ready, setReady] = useState(false);

  const logout = useCallback(() => { tokenStore.set(null); clearCategoryCache(); setUser(null); }, []);

  const applyUser = useCallback((u) => {
    setUser(u);
    if (u?.language && u.language !== i18n.language) i18n.changeLanguage(u.language);
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(logout);
    if (!tokenStore.get()) { setReady(true); return; }
    api.get('/auth/me').then(applyUser).catch(logout).finally(() => setReady(true));
  }, [logout, applyUser]);

  const value = useMemo(() => ({
    user,
    ready,
    async login(email, password) {
      const { token, user: u } = await api.post('/auth/login', { email, password });
      tokenStore.set(token);
      clearCategoryCache();
      applyUser(u);
    },
    async register(data) {
      const { token, user: u } = await api.post('/auth/register', { ...data, language: i18n.language });
      tokenStore.set(token);
      clearCategoryCache();
      applyUser(u);
    },
    async updateUser(patch) {
      const u = await api.patch('/users/me', patch);
      applyUser(u);
      return u;
    },
    logout,
  }), [user, ready, applyUser, logout]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export const useAuth = () => useContext(AuthContext);
