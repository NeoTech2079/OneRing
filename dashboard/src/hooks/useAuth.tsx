import { createContext, useContext, useState, useEffect, type ReactNode } from 'react';
import { apiClient } from '@/lib/api';
import type { AuthContextType } from '@/lib/types';

const AuthContext = createContext<AuthContextType | undefined>(undefined);

interface AuthProviderProps {
  children: ReactNode;
}

export function AuthProvider({ children }: AuthProviderProps) {
  const [token, setTokenState] = useState<string | null>(() => {
    return localStorage.getItem('admin_token');
  });

  useEffect(() => {
    if (token) {
      apiClient.setToken(token);
    }
  }, [token]);

  const setToken = (newToken: string | null) => {
    setTokenState(newToken);
    apiClient.setToken(newToken);
  };

  const logout = () => {
    setToken(null);
  };

  const value: AuthContextType = {
    token,
    setToken,
    isAuthenticated: !!token,
    logout,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextType {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
