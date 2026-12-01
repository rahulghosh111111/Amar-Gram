'use client';

// src/context/AuthContext.tsx
// Who is signed in. Signing up is two steps: register() emails a 6-digit
// code, verifyCode() checks it and signs the new account in. Google sign-in
// leaves the page (googleSignIn) and comes back signed in, or with
// ?signin_error=… which is shown as a toast here.

import { createContext, useCallback, useContext, useEffect, useState, ReactNode } from 'react';
import { useToast } from './ToastContext';
import { jsonFetch } from '../utils/http';

export interface AuthUser {
  id: string; username: string; email: string;
  role: 'user' | 'admin'; avatar: string | null;
  emailVerified: boolean;
  isDelivery: boolean;       // on the delivery staff list → sees "My Deliveries"
  sellerStatus?: SellerStatus | null;   // has a seller account (marketplace)
}

export type SellerStatus = 'pending' | 'approved' | 'rejected' | 'suspended';

export interface CodeSent { email: string; resendInSeconds: number }

interface AuthContextValue {
  user: AuthUser | null; loading: boolean;
  isLoggedIn: boolean; isAdmin: boolean; isDelivery: boolean; isSeller: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (username: string, email: string, password: string) => Promise<CodeSent>;
  verifyCode: (email: string, code: string) => Promise<void>;
  resendCode: (email: string) => Promise<CodeSent>;
  googleSignIn: () => void;
  refreshUser: () => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue>({
  user: null, loading: true, isLoggedIn: false, isAdmin: false, isDelivery: false, isSeller: false,
  login: async () => {}, register: async () => ({ email: '', resendInSeconds: 60 }),
  verifyCode: async () => {}, resendCode: async () => ({ email: '', resendInSeconds: 60 }),
  googleSignIn: () => {}, refreshUser: async () => {}, logout: async () => {},
});

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user,    setUser]    = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);
  const { showToast } = useToast();

  const refreshUser = useCallback(async () => {
    try { setUser(await jsonFetch<AuthUser>('/api/auth/me')); } catch { setUser(null); }
  }, []);

  useEffect(() => { refreshUser().finally(() => setLoading(false)); }, [refreshUser]);

  // Coming back from Google with an error: show it once and tidy the address bar
  useEffect(() => {
    const url = new URL(window.location.href);
    const err = url.searchParams.get('signin_error');
    if (!err) return;
    showToast(err, 'error');
    url.searchParams.delete('signin_error');
    window.history.replaceState(null, '', url.pathname + url.search + url.hash);
  }, [showToast]);

  const login = useCallback(async (email: string, password: string) => {
    const data = await jsonFetch('/api/auth/login', { method: 'POST', json: { email, password } });
    setUser(data.user);
  }, []);

  const register = useCallback(async (username: string, email: string, password: string) => {
    const data = await jsonFetch('/api/auth/register', { method: 'POST', json: { username, email, password } });
    return { email: data.email as string, resendInSeconds: data.resendInSeconds ?? 60 };
  }, []);

  const verifyCode = useCallback(async (email: string, code: string) => {
    const data = await jsonFetch('/api/auth/register/verify', { method: 'POST', json: { email, code } });
    setUser(data.user);
  }, []);

  const resendCode = useCallback(async (email: string) => {
    const data = await jsonFetch('/api/auth/register/resend', { method: 'POST', json: { email } });
    return { email, resendInSeconds: data.resendInSeconds ?? 60 };
  }, []);

  const googleSignIn = useCallback(() => {
    const here = window.location.pathname + window.location.search;
    window.location.href = `/api/auth/google/start?returnTo=${encodeURIComponent(here)}`;
  }, []);

  const logout = useCallback(async () => {
    await jsonFetch('/api/auth/logout', { method: 'POST' }).catch(() => {});
    setUser(null);
  }, []);

  return (
    <AuthContext.Provider value={{
      user, loading, isLoggedIn: !!user, isAdmin: user?.role === 'admin', isDelivery: !!user?.isDelivery,
      isSeller: user?.sellerStatus === 'approved',
      login, register, verifyCode, resendCode, googleSignIn, refreshUser, logout,
    }}>
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);
