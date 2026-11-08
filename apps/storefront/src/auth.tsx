import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { ApiClientError, type Principal } from '@halora/api-client';
import { api, clearCustomerSessionCache, sessionLock } from './api';

const AuthContext = createContext<{
  user: Principal | null; loading: boolean; error: unknown; restore: () => Promise<void>;
  login: (identifier: string, password: string) => Promise<void>; logout: () => Promise<void>;
  refreshProfile: () => Promise<void>; invalidate: () => void;
}>(null!);
export const useAuth = () => useContext(AuthContext);
const broadcast = (type: string) => {
  if ('BroadcastChannel' in window) { const channel = new BroadcastChannel('halora-customer'); channel.postMessage(type); channel.close(); }
};

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<Principal | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<unknown>(null);
  function clear() { api.setAccessToken(null); clearCustomerSessionCache(); setUser(null); }
  function invalidate() { clear(); broadcast('logout'); }
  async function restore() {
    setLoading(true); setError(null);
    try { const result = await api.auth.customerWebRefresh(); setUser(result.principal); }
    catch (err) { clear(); if (!(err instanceof ApiClientError && err.status === 401)) setError(err); }
    finally { setLoading(false); }
  }
  useEffect(() => {
    void restore();
    const expired = () => clear();
    window.addEventListener('halora:unauthenticated', expired);
    const channel = 'BroadcastChannel' in window ? new BroadcastChannel('halora-customer') : null;
    if (channel) channel.onmessage = event => {
      clear();
      if (event.data === 'login') void restore();
    };
    return () => { window.removeEventListener('halora:unauthenticated', expired); channel?.close(); };
  }, []);
  async function login(identifier: string, password: string) {
    // The same lock covers login/logout and refresh to avoid rotating the previous account's cookie.
    const result = await sessionLock(() => api.auth.customerWebLogin(identifier, password));
    clearCustomerSessionCache(); setUser(result.principal); setError(null); broadcast('login');
  }
  async function logout() {
    await sessionLock(() => api.auth.customerWebLogout());
    invalidate();
  }
  async function refreshProfile() { setUser(await api.auth.getMe()); }
  return <AuthContext.Provider value={{ user, loading, error, restore, login, logout, refreshProfile, invalidate }}>{children}</AuthContext.Provider>;
}
