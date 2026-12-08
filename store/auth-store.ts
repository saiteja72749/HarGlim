import { create } from 'zustand';
import { persist, createJSONStorage, type StateStorage } from 'zustand/middleware';
import { Role, UserContextData } from '@/types';
import { record } from '@/lib/api-error';
import { API_URL } from '@/config/backend.mjs';
import { COOKIE_AUTH } from '@/lib/auth-mode';

export interface User {
  _id: string;
  id?: string;
  name: string;
  email: string;
  role: Role;
  profileImage?: string;
  profilePicture?: string;
  bio?: string;
  emailVerified?: boolean;
  createdAt?: string;
  isActive?: boolean;
}

export type AuthStatus = 'idle' | 'authenticating' | 'context-loading' | 'authenticated' | 'error';
export type ContextStatus = 'idle' | 'loading' | 'ready' | 'error';

interface AuthState {
  user: User | null;
  token: string | null;
  refreshToken: string | null;
  refreshTokenExpiresAt: string | null;
  userContext: UserContextData | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  authStatus: AuthStatus;
  /** Freshness of userContext in THIS page load (not persisted). The cached role can be stale until "ready". */
  contextStatus: ContextStatus;
  /** In-memory verification only; never trust this flag from persisted browser data. */
  contextVerified: boolean;
  sessionVersion: number;
  
  // Actions
  login: (user: User, token?: string, refreshToken?: string, refreshTokenExpiresAt?: string) => void;
  setUserContext: (context: UserContextData) => void;
  setAuthStatus: (status: AuthStatus) => void;
  setContextStatus: (status: ContextStatus) => void;
  setUser: (user: User) => void;
  setLoading: (isLoading: boolean) => void;
  logout: (options?: { redirectToHome?: boolean; revoke?: boolean }) => void;
}

export const createAuthStore = (getStorage: () => StateStorage = () => window.localStorage) => create<AuthState>()(
  persist(
    (set, get): AuthState => ({
      user: null,
      token: null,
      refreshToken: null,
      refreshTokenExpiresAt: null,
      userContext: null,
      isAuthenticated: false,
      isLoading: false,
      authStatus: 'idle',
      contextStatus: 'idle',
      contextVerified: false,
      sessionVersion: 0,
      
      login: (user, token, refreshToken, refreshTokenExpiresAt) => {
        if (!user._id || (!COOKIE_AUTH && !token)) throw new Error('The backend did not return a valid session.');
        const prior = get();
        const same = !COOKIE_AUTH && prior.isAuthenticated && prior.user?._id === user._id;
        set({
          user, 
          token: COOKIE_AUTH ? null : token ?? null,
          refreshToken: COOKIE_AUTH ? null : refreshToken || null,
          refreshTokenExpiresAt: refreshTokenExpiresAt || null,
          isAuthenticated: true,
          authStatus: 'context-loading',
          userContext: same ? prior.userContext : null,
          contextStatus: same ? prior.contextStatus : 'idle',
          contextVerified: same && prior.contextVerified,
          sessionVersion: same ? prior.sessionVersion : prior.sessionVersion + 1,
        });
      },

      setUserContext: (userContext: UserContextData) =>
        set((state: AuthState) => {
          const role = userContext.user.role || state.user?.role;
          const id = userContext.user._id || userContext.user.id;
          const profileImage = userContext.user.profilePicture ?? undefined;
          // Keep the same object when nothing changed: pages refetch on [user], and a 403 refreshes
          // the context, so a new object each time would loop 403 → refresh → refetch → 403.
          const unchanged = state.user?._id === id && state.user?.role === role && state.user?.profileImage === profileImage && state.user?.profilePicture === profileImage && state.user?.name === userContext.user.name && state.user?.email === userContext.user.email && state.user?.isActive === userContext.user.isActive;
          return {
            userContext,
            user: state.user || COOKIE_AUTH ? (unchanged ? state.user : { ...(state.user?._id === id ? state.user : {}), _id: id, id, role, profileImage, profilePicture: profileImage, name: userContext.user.name, email: userContext.user.email, isActive: userContext.user.isActive }) : null,
            isAuthenticated: COOKIE_AUTH || state.isAuthenticated,
            sessionVersion: (COOKIE_AUTH && !state.user) || (state.user && state.user._id !== id) ? state.sessionVersion + 1 : state.sessionVersion,
            authStatus: 'authenticated',
            contextVerified: true,
          };
        }),

      setAuthStatus: (authStatus: AuthStatus) =>
        set({ authStatus }),

      setContextStatus: (contextStatus: ContextStatus) =>
        set({ contextStatus }),

      setUser: (user: User) => 
        set({ user }),
        
      setLoading: (isLoading: boolean) => 
        set({ isLoading }),

      logout: (options) => {
        const session = get();
        const finish = () => {
          if (get().sessionVersion !== session.sessionVersion) return;
          if (typeof window !== 'undefined') {
            window.localStorage.removeItem('cart-storage');
            window.localStorage.removeItem('harglim_shared_royalties');
          }
          set({
            user: null,
            token: null,
            refreshToken: null,
            refreshTokenExpiresAt: null,
            userContext: null,
            isAuthenticated: false,
            isLoading: false,
            authStatus: 'idle',
            contextStatus: 'idle',
            contextVerified: false,
            sessionVersion: session.sessionVersion + 1,
            ...(COOKIE_AUTH && { contextStatus: 'ready' as const }),
          });
          if (options?.redirectToHome && typeof window !== 'undefined') {
            // End the session with a document navigation, avoiding the route-guard race.
            window.location.replace('/');
          }
        };
        let revocation: Promise<unknown> = Promise.resolve();
        if (options?.revoke !== false && typeof window !== 'undefined' && (COOKIE_AUTH || session.token || session.refreshToken)) {
          revocation = fetch(`${API_URL}/auth/logout`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', ...(COOKIE_AUTH ? { 'X-Auth-Mode': 'cookie' } : session.token ? { Authorization: `Bearer ${session.token}` } : {}) },
            credentials: COOKIE_AUTH ? 'include' : 'omit',
            body: JSON.stringify(COOKIE_AUTH ? {} : { refreshToken: session.refreshToken || undefined }),
            cache: 'no-store',
            signal: AbortSignal.timeout(15_000),
            keepalive: true,
            redirect: 'error',
          }).then((response) => {
            if (!response.ok) console.warn('The backend session could not be revoked.');
          }).catch(() => console.warn('The backend session could not be revoked.'));
        }
        if (options?.redirectToHome) {
          // Keep the document alive until revocation completes, with a bounded wait.
          set({ isLoading: true });
          void revocation.then(finish);
        } else {
          // Expired sessions must disappear immediately, even if the network is unavailable.
          finish();
        }
      },
    }),
    {
      name: 'auth-storage',
      storage: createJSONStorage(getStorage),
        merge: (persisted, current) => {
          if (COOKIE_AUTH) return current;
          const data = record(persisted), cached = record(data.user);
          const id = typeof cached._id === 'string' ? cached._id : typeof cached.id === 'string' ? cached.id : '';
          const role = cached.role;
          const validRole = role === 'visitor' || role === 'reader' || role === 'author' || role === 'admin';
          if (!id || !validRole || typeof cached.name !== 'string' || typeof cached.email !== 'string' || typeof data.token !== 'string' || !data.token || data.isAuthenticated !== true) {
            return { ...current, user: null, token: null, refreshToken: null, refreshTokenExpiresAt: null, userContext: null, contextStatus: 'idle', contextVerified: false, isAuthenticated: false };
          }
          const user: User = {
            _id: id, id, name: cached.name, email: cached.email, role,
            profileImage: typeof cached.profileImage === 'string' ? cached.profileImage : undefined,
            profilePicture: typeof cached.profilePicture === 'string' ? cached.profilePicture : undefined,
            isActive: typeof cached.isActive === 'boolean' ? cached.isActive : undefined,
            emailVerified: typeof cached.emailVerified === 'boolean' ? cached.emailVerified : undefined,
          };
          return { ...current, user, token: data.token,
            refreshToken: typeof data.refreshToken === 'string' ? data.refreshToken : null,
            refreshTokenExpiresAt: typeof data.refreshTokenExpiresAt === 'string' ? data.refreshTokenExpiresAt : null,
            isAuthenticated: true,
            userContext: current.user?._id === id ? current.userContext : null,
            contextVerified: current.user?._id === id && current.contextVerified,
          };
        },
      partialize: (state: AuthState) => COOKIE_AUTH ? {} : ({
        user: state.user, 
        token: state.token, 
        refreshToken: state.refreshToken,
        refreshTokenExpiresAt: state.refreshTokenExpiresAt,
        isAuthenticated: state.isAuthenticated 
      }),
    }
  )
);

export const useAuthStore = createAuthStore();
