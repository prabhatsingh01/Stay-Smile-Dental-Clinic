import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api } from '../lib/api.js';

const Ctx = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(undefined); // undefined = still checking

  useEffect(() => {
    // A 401 means signed out; other failures (server restarting, network blip) are retried briefly.
    let tries = 0;
    let timer;
    const check = () =>
      api
        .get('/auth/me')
        .then((d) => setUser(d.user))
        .catch((e) => {
          if (e.status !== 401 && tries++ < 5) timer = setTimeout(check, 1500);
          else setUser(null);
        });
    check();
    const onExpired = () => setUser(null);
    window.addEventListener('auth:expired', onExpired);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('auth:expired', onExpired);
    };
  }, []);

  const login = useCallback(async (email, password, portal) => {
    const d = await api.post('/auth/login', { email, password, portal });
    setUser(d.user);
    return d.user;
  }, []);

  const logout = useCallback(async () => {
    await api.post('/auth/logout').catch(() => {});
    setUser(null);
  }, []);

  return <Ctx.Provider value={{ user, login, logout, isAdmin: user?.role === 'admin' }}>{children}</Ctx.Provider>;
}

export const useAuth = () => useContext(Ctx);
