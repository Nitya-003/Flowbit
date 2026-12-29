import { create } from 'zustand';
import type { AuthSessionResponse, AuthUser } from '@flowbit/shared';
import { authApi, configureApiAuth, getCsrfCookie } from '@/lib/api';

interface AuthState {
  user: AuthUser | null;
  accessToken: string | null;
  initialized: boolean;
  setSession: (session: AuthSessionResponse) => void;
  setUser: (user: AuthUser | null) => void;
  clearSession: () => void;
  bootstrap: () => Promise<void>;
  refreshAccessToken: () => Promise<string | null>;
  logout: () => Promise<void>;
}

let inFlightRefresh: Promise<string | null> | null = null;

export const useAuthStore = create<AuthState>((set, get) => ({
  user: null,
  accessToken: null,
  initialized: false,

  setSession: (session) =>
    set({
      user: session.user,
      accessToken: session.accessToken,
      initialized: true,
    }),

  setUser: (user) => set({ user }),

  clearSession: () =>
    set({
      user: null,
      accessToken: null,
      initialized: true,
    }),

  refreshAccessToken: async () => {
    if (inFlightRefresh) return inFlightRefresh;
    inFlightRefresh = (async () => {
      try {
        const session = await authApi.refresh();
        set({
          user: session.user,
          accessToken: session.accessToken,
          initialized: true,
        });
        return session.accessToken;
      } catch {
        set({ user: null, accessToken: null, initialized: true });
        return null;
      } finally {
        inFlightRefresh = null;
      }
    })();
    return inFlightRefresh;
  },

  bootstrap: async () => {
    if (get().initialized) return;
    if (!getCsrfCookie()) {
      set({ user: null, accessToken: null, initialized: true });
      return;
    }
    await get().refreshAccessToken();
  },

  logout: async () => {
    try {
      await authApi.logout();
    } finally {
      set({ user: null, accessToken: null, initialized: true });
    }
  },
}));

configureApiAuth(
  () => useAuthStore.getState().accessToken,
  () => useAuthStore.getState().refreshAccessToken(),
);
