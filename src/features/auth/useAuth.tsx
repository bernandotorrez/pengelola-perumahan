import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import {
  getAuthState,
  refreshAuthSession,
  signOutAuth,
  startAuthListener,
  subscribeAuth,
} from './session';
import type { AuthState } from './types';

export interface AuthContextValue extends AuthState {
  signOut: () => Promise<void>;
  refresh: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({
  children,
  onAuthChange,
}: {
  children: ReactNode;
  onAuthChange?: (state: AuthState) => void;
}) {
  const [state, setState] = useState<AuthState>(() => getAuthState());

  useEffect(() => {
    const unsubStore = subscribeAuth(setState);
    const unsubSupabase = startAuthListener((nextState) => {
      onAuthChange?.(nextState);
    });
    return () => {
      unsubStore();
      unsubSupabase();
    };
  }, [onAuthChange]);

  const value: AuthContextValue = {
    ...state,
    signOut: signOutAuth,
    refresh: async () => {
      await refreshAuthSession();
    },
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within AuthProvider');
  }
  return ctx;
}
