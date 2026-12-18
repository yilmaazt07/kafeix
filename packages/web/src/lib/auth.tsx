import { createContext, useContext, type ReactNode } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { SessionUser } from '@kafeix/shared';
import { api } from './api';

interface RegisterInput {
  businessName: string;
  name: string;
  email: string;
  password: string;
}

interface AuthValue {
  user: SessionUser | undefined;
  loading: boolean;
  login: (email: string, password: string) => Promise<SessionUser>;
  register: (input: RegisterInput) => Promise<SessionUser>;
  logout: () => void;
}

const AuthContext = createContext<AuthValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const me = useQuery({
    queryKey: ['me'],
    queryFn: () => api<SessionUser>('/auth/me'),
    retry: false,
    staleTime: 60_000,
  });

  const login = useMutation({
    mutationFn: (input: { email: string; password: string }) =>
      api<SessionUser>('/auth/login', { method: 'POST', body: input }),
    onSuccess: (user) => queryClient.setQueryData(['me'], user),
  });

  const register = useMutation({
    mutationFn: (input: RegisterInput) =>
      api<SessionUser>('/auth/register', { method: 'POST', body: input }),
    onSuccess: (user) => queryClient.setQueryData(['me'], user),
  });

  const logout = useMutation({
    mutationFn: () => api('/auth/logout', { method: 'POST' }),
    onSuccess: () => {
      queryClient.clear();
      queryClient.setQueryData(['me'], null);
    },
  });

  return (
    <AuthContext.Provider
      value={{
        user: me.data,
        loading: me.isLoading,
        login: (email, password) => login.mutateAsync({ email, password }),
        register: (input) => register.mutateAsync(input),
        logout: () => logout.mutate(),
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthValue {
  const value = useContext(AuthContext);
  if (!value) throw new Error('AuthProvider bulunamadı.');
  return value;
}
