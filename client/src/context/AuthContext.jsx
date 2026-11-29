import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api, tokenStore } from '../api/client.js';

const USER_KEY = 'tt.user';
const AuthContext = createContext(null);

const readCachedUser = () => {
  try { return JSON.parse(localStorage.getItem(USER_KEY)); } catch { return null; }
};
const cacheUser = (u) => {
  try { u ? localStorage.setItem(USER_KEY, JSON.stringify(u)) : localStorage.removeItem(USER_KEY); } catch { /* ignore */ }
};

export function AuthProvider({ children }) {
  // Start from the cached user so the app opens instantly — and still works
  // offline on a trek where the server is unreachable.
  const [user, setUser] = useState(() => (tokenStore.get() ? readCachedUser() : null));
  const [ready, setReady] = useState(() => !tokenStore.get() || !!readCachedUser());

  const logout = useCallback(() => {
    tokenStore.set(null);
    cacheUser(null);
    setUser(null);
  }, []);

  const applySession = useCallback(({ token, user: u }) => {
    tokenStore.set(token);
    cacheUser(u);
    setUser(u);
  }, []);

  useEffect(() => {
    if (!tokenStore.get()) { setReady(true); return; }
    api('/auth/me')
      .then(({ user: u }) => { cacheUser(u); setUser(u); })
      .catch((err) => { if (err.status === 401) logout(); }) // offline → keep cached user
      .finally(() => setReady(true));
  }, [logout]);

  useEffect(() => {
    const onExpired = () => logout();
    window.addEventListener('auth:expired', onExpired);
    return () => window.removeEventListener('auth:expired', onExpired);
  }, [logout]);

  const login = useCallback(
    async (email, password) => applySession(await api('/auth/login', { method: 'POST', body: { email, password } })),
    [applySession]
  );
  const signup = useCallback(
    async (email, password) => applySession(await api('/auth/signup', { method: 'POST', body: { email, password } })),
    [applySession]
  );

  const value = useMemo(() => ({ user, ready, login, signup, logout }), [user, ready, login, signup, logout]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export const useAuth = () => useContext(AuthContext);
