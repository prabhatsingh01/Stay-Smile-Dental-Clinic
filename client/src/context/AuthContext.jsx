import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { api } from '../lib/api.js';

const Ctx = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(undefined); // undefined = still checking

  const { pathname } = useLocation();
  // The session is only checked on the dashboard and login pages: public pages make no auth request at all.
  const needsAuth = /^\/(admin|staff)(\/|$)/.test(pathname);

  useEffect(() => {
    if (!needsAuth || user !== undefined) return undefined;
    // Network failures (server restarting, a blip) are retried briefly; "not signed in" is a normal answer.
    let tries = 0;
    let timer;
    let live = true;
    const check = () =>
      api
        .get('/auth/session')
        .then((d) => live && setUser(d.user || null))
        .catch(() => {
          if (tries++ < 5) timer = setTimeout(check, 1500);
          else if (live) setUser(null);
        });
    check();
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [needsAuth, user]);

  useEffect(() => {
    const onExpired = () => setUser(null);
    window.addEventListener('auth:expired', onExpired);
    return () => window.removeEventListener('auth:expired', onExpired);
  }, []);

  const login = useCallback(async (email, password, portal, remember = false) => {
    const d = await api.post('/auth/login', { email, password, portal, remember });
    if (d.otp_required) return d; // admin: a code was emailed, finish with verifyOtp()
    setUser(d.user);
    return d.user;
  }, []);

  const verifyOtp = useCallback(async (challenge, code) => {
    const d = await api.post('/auth/login/verify', { challenge, code });
    setUser(d.user);
    return d.user;
  }, []);

  /**
   * Ends this browser's session on the server (the token becomes useless) and clears the cookie and local state.
   * reason "website" is recorded when the user leaves the dashboard for the public website.
   */
  const logout = useCallback(async (reason = 'logout') => {
    await api.post('/auth/logout', { reason }).catch(() => {});
    setUser(null);
  }, []);

  return <Ctx.Provider value={{ user, login, verifyOtp, logout, isAdmin: user?.role === 'admin' }}>{children}</Ctx.Provider>;
}

export const useAuth = () => useContext(Ctx);
