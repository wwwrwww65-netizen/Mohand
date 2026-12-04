import React, { createContext, useContext, useState } from 'react';
import { apiRequest, setApiToken, setTokenRefresher } from '../lib/api.ts';
import type { AuthUser } from '../shared/types.ts';

interface AuthContextValue {
  user: AuthUser | null;
  loading: boolean;
  loginWithCredentials: (params: {
    identifier: string;
    password: string;
    portal: 'ADMIN' | 'PROMOTER';
  }) => Promise<AuthUser>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading] = useState(false);

  const loginWithCredentials = async (params: {
    identifier: string;
    password: string;
    portal: 'ADMIN' | 'PROMOTER';
  }): Promise<AuthUser> => {
    const res = await apiRequest<{ token: string; user: AuthUser }>('/api/auth/login', {
      method: 'POST',
      body: {
        identifier: params.identifier,
        password: params.password,
        portal: params.portal,
        platform: params.portal === 'PROMOTER' ? 'ANDROID' : 'WEB',
      },
    });
    setTokenRefresher(null);
    setApiToken(res.token);
    setUser(res.user);
    return res.user;
  };

  const logout = async () => {
    try {
      await apiRequest('/api/auth/logout', { method: 'POST' });
    } catch {
      // ignore if token expired
    }
    setApiToken(null);
    setTokenRefresher(null);
    setUser(null);
  };

  const refreshUser = async () => {
    try {
      const res = await apiRequest<{ user: AuthUser }>('/api/auth/me');
      setUser(res.user);
    } catch {
      // ignore
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        loginWithCredentials,
        logout,
        refreshUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
