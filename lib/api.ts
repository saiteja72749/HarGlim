
import { describeApiError, isRejectedEnvelope, retryAfterTime } from "@/lib/api-error";
import axios, { AxiosError, type AxiosRequestConfig } from 'axios';
import toast from 'react-hot-toast';
import { useAuthStore } from '@/store/auth-store';
import { UserContextData } from '@/types';
import { isTrustedApiTarget } from '@/lib/api-origin';
import { record } from '@/lib/api-error';
import { createPublicApiCache } from '@/lib/public-api-cache';
import { notifyLiveChange, onLiveChange } from '@/lib/live-sync';
import { API_URL } from '@/config/backend.mjs';
import { COOKIE_AUTH } from '@/lib/auth-mode';

const api = axios.create({
  baseURL: API_URL,
  timeout: 45000,
  validateStatus: (status) => status >= 200 && status < 300,
});
const privateCooldowns = new Map<string, number>();

function requestFamily(config: AxiosRequestConfig) {
  return `${config.method ?? 'get'} ${diagnosticPath(config.url ?? '')}`;
}

const rawGet = api.get.bind(api);
const publicCache = createPublicApiCache(rawGet, (url, config) => {
  const params = new URL(api.getUri({ url, params: config.params })).searchParams;
  params.sort();
  return `${url.split('?')[0]}?${params.toString()}`;
});

export const getPublic = publicCache.get;
export const invalidateApiCache = publicCache.invalidate;

if (typeof window !== 'undefined') {
  onLiveChange(['books', 'author-data'], (reason) => {
    if (reason === 'change') {
      invalidateApiCache('/books');
      invalidateApiCache('/search');
      invalidateApiCache('/authors');
    }
  });
}

api.get = ((url: string, config: AxiosRequestConfig = {}) => {
  const headers = config.headers;
  const cacheControl = headers instanceof axios.AxiosHeaders
    ? headers.get('Cache-Control')
    : headers?.['Cache-Control'] ?? headers?.['cache-control'];
  const noStore = !config.publicRead || config.cache === 'no-store' || cacheControl === 'no-store';
  return rawGet(url, noStore ? {
    ...config,
    adapter: config.adapter ?? 'fetch',
    fetchOptions: { ...config.fetchOptions, cache: 'no-store' },
  } : config);
}) as typeof api.get;

let isRefreshing = false;
let refreshingSessionToken: string | null = null;
let failedQueue: Array<{ resolve: (token: string) => void; reject: (err: unknown) => void }> = [];
let cookieRefresh: { version: number; promise: Promise<unknown> } | undefined;

const processQueue = (error: unknown, token: string | null = null) => {
  failedQueue.forEach((prom) => {
    if (error) {
      prom.reject(error);
    } else if (token) {
      prom.resolve(token);
    }
  });
  failedQueue = [];
};

// Interceptor to add JWT token to requests
api.interceptors.request.use(
  (config) => {
    if ((config.baseURL || API_URL).replace(/\/$/, '') !== API_URL.replace(/\/$/, '')) throw new Error('The request base URL cannot override the configured backend API.');
    if (!isTrustedApiTarget(config.url || '', API_URL)) throw new Error('The request target is outside the configured backend API.');
    config.startedAt = Date.now();
    if (config.publicRead) {
      config.headers.delete('Authorization');
      config.withCredentials = false;
    }
    if (COOKIE_AUTH && (!config.publicRead || /^\/auth\/(login|register|google|refresh)$/.test(config.url || ''))) {
      const sessionVersion = useAuthStore.getState().sessionVersion;
      config.cookieSession ??= sessionVersion;
      if (config.cookieSession !== sessionVersion) throw new axios.CanceledError('The session changed.');
      config.headers.delete('Authorization');
      config.headers.set('X-Auth-Mode', 'cookie');
      config.withCredentials = true;
    }
    if (typeof window !== 'undefined' && (!config.publicRead || /^\/auth\//.test(config.url || ''))) {
      config.adapter = 'fetch';
      config.fetchOptions = { ...config.fetchOptions, redirect: 'error', cache: 'no-store' };
    }
    if (!COOKIE_AUTH && typeof window !== 'undefined' && !config.publicRead) {
      const state = useAuthStore.getState();
      if (state.token && !config.headers.Authorization) {
        config.headers.Authorization = `Bearer ${state.token}`;
      }
    }
    if (!config.publicRead && typeof window !== 'undefined') {
      const key = requestFamily(config);
      const until = privateCooldowns.get(key);
      if (until && until > Date.now()) {
        const error = new AxiosError('Wait before retrying this request.', 'ERR_RATE_LIMITED', config, undefined, {
          status: 429, statusText: 'Too Many Requests', headers: {}, data: null, config,
        });
        throw Object.assign(error, { retryAt: until });
      }
      if (until) privateCooldowns.delete(key);
    }
    // The browser must set the multipart boundary for uploads.
    if (typeof FormData !== 'undefined' && config.data instanceof FormData) {
      config.headers.setContentType(false);
    }
    return config;
  },
  (error) => {
    return Promise.reject(error);
  }
);

const diagnosticSegments = new Set([
  'api', 'accept', 'admin', 'author', 'authors', 'auth', 'books', 'categories', 'checkout', 'content', 'couriers',
  'dashboard', 'invoices', 'library', 'login', 'manual-royalties', 'manuscripts', 'me',
  'operations', 'orders', 'payments', 'profile', 'publish-packages', 'publishing-terms', 'refresh', 'register',
  'reset-password', 'reviews', 'royalties', 'royalty-settlements', 'runtime-metrics', 'search', 'settings',
  'shipments', 'spotlights', 'uploads', 'users', 'wishlist',
]);

function diagnosticPath(url: string) {
  const path = url.replace(/^https?:\/\/[^/]+/i, "").split(/[?#]/)[0];
  return path.split("/").map((segment) => !segment || diagnosticSegments.has(segment) ? segment : ":value").join("/");
}

api.interceptors.response.use(
  (response) => {
    if (COOKIE_AUTH && response.config.cookieSession !== undefined && response.config.cookieSession !== useAuthStore.getState().sessionVersion) {
      throw new axios.CanceledError('The session changed.');
    }
    if (!isRejectedEnvelope(response.data)) return response;
    throw new AxiosError('The backend rejected the operation.', 'ERR_API_REJECTED', response.config, undefined, response);
  },
);

api.interceptors.response.use(undefined, (error: unknown) => {
  if (typeof window !== 'undefined' && axios.isAxiosError(error) && !axios.isCancel(error)) {
    if (error.response?.status === 429 && error.config && typeof record(error).retryAt !== 'number') {
      const until = retryAfterTime(error.response.headers['retry-after']);
      Object.assign(error, { retryAt: until });
      if (!error.config.publicRead) {
        const key = requestFamily(error.config);
        privateCooldowns.set(key, until);
        if (privateCooldowns.size > 64) privateCooldowns.delete(privateCooldowns.keys().next().value!);
      }
    }
    const failure = describeApiError(error);
    const status = failure.response?.status;
    console.warn('[api] Request failed', {
      method: error.config?.method?.toUpperCase(),
      endpoint: diagnosticPath(error.config?.url || ''),
      route: diagnosticPath(window.location.pathname),
      status,
      requestId: failure.response?.headers['x-request-id'],
      durationMs: error.config?.startedAt === undefined ? undefined : Date.now() - error.config.startedAt,
      category: error.code ?? (status ? 'http' : 'network'),
      timestamp: new Date().toISOString(),
    });
  }
  return Promise.reject(error);
});

// Response interceptor to handle 401 token refresh
api.interceptors.response.use(
  (response) => {
    const method = response.config?.method?.toLowerCase();
    const url = response.config?.url || '';

    if (method && method !== 'get') {
      const resource = url.replace(/^\/admin(?=\/)/, '').split(/[/?]/)[1];
      if (resource) invalidateApiCache(`/${resource}`);
      if (resource === 'books' && /^\/(?:admin\/)?books(?:\/[^/?]+)?(?:\?|$)/.test(url)) {
        invalidateApiCache('/search');
        notifyLiveChange('books');
      }
      if (/^\/(?:admin\/operations\/payments\/[^/?]+\/|orders(?:\/[^/?]+(?:\/verify-payment)?)?(?:\?|$))/.test(url)) {
        notifyLiveChange('reader-payments', false);
      }
    }

    return response;
  },
  async (error) => {
    const originalRequest = error.config;
    const cookieSession = originalRequest?.cookieSession;
    if (COOKIE_AUTH && error.response?.status === 401 && typeof cookieSession === 'number' && !originalRequest.publicRead) {
      const current = useAuthStore.getState();
      if (cookieSession !== current.sessionVersion) throw error;
      if (originalRequest._retry) {
        current.logout({ revoke: false });
        throw error;
      }
      if (!cookieRefresh || cookieRefresh.version !== cookieSession) {
        const promise = api.post('/auth/refresh', {}, { publicRead: true, timeout: 15_000 });
        const flight = { version: cookieSession, promise };
        cookieRefresh = flight;
        void promise.finally(() => { if (cookieRefresh === flight) cookieRefresh = undefined; }).catch(() => undefined);
      }
      try {
        await cookieRefresh.promise;
      } catch (refreshError) {
        if (useAuthStore.getState().sessionVersion === cookieSession && [401, 403].includes(describeApiError(refreshError).response?.status ?? 0)) {
          useAuthStore.getState().logout({ revoke: false });
        }
        throw refreshError;
      }
      if (useAuthStore.getState().sessionVersion !== cookieSession || !/^(get|head|options)$/i.test(originalRequest.method ?? 'get')) throw error;
      originalRequest._retry = true;
      return api(originalRequest);
    }

    if (
      !COOKIE_AUTH && error.response?.status === 401 &&
      originalRequest && !originalRequest._retry && !originalRequest.publicRead &&
      !originalRequest.url?.includes('/auth/login') &&
      !originalRequest.url?.includes('/auth/google') &&
      !originalRequest.url?.includes('/auth/refresh')
    ) {
      const currentSession = useAuthStore.getState();
      const canReplay = /^(get|head|options)$/i.test(originalRequest.method ?? 'get');
      originalRequest._retry = true;
      if (isRefreshing) {
        if (currentSession.refreshToken !== refreshingSessionToken) {
          return Promise.reject(error);
        }
        return new Promise((resolve, reject) => {
          failedQueue.push({ resolve, reject });
        })
          .then((token) => {
            originalRequest.headers.Authorization = `Bearer ${token}`;
            return canReplay ? api(originalRequest) : Promise.reject(error);
          })
          .catch((err) => Promise.reject(err));
      }

      isRefreshing = true;

      const { refreshToken, logout, login, user } = currentSession;

      if (!refreshToken) {
        logout();
        isRefreshing = false;
        return Promise.reject(error);
      }
      refreshingSessionToken = refreshToken;

      try {
        const { data } = await axios.post(`${API_URL}/auth/refresh`, { refreshToken }, {
          timeout: 15_000, adapter: 'fetch', fetchOptions: { redirect: 'error', cache: 'no-store' },
        });
        const newAccessToken = data?.data?.token || data?.token;
        const newRefreshToken = data?.data?.refreshToken || data?.refreshToken || refreshToken;
        const expiresAt = data?.data?.refreshTokenExpiresAt || data?.refreshTokenExpiresAt;

        if (useAuthStore.getState().refreshToken !== refreshToken) {
          throw new Error('Session changed during token refresh');
        }

        if (!isRejectedEnvelope(data) && typeof newAccessToken === 'string' && newAccessToken && user) {
          if (contextRequest && contextRequest.session.token === currentSession.token) contextRequest.session.token = newAccessToken;
          login(user, newAccessToken, newRefreshToken, expiresAt);
          originalRequest.headers.Authorization = `Bearer ${newAccessToken}`;
          processQueue(null, newAccessToken);
          return canReplay ? api(originalRequest) : Promise.reject(error);
        } else {
          throw new Error('Refresh response missing token');
        }
      } catch (refreshErr) {
        processQueue(refreshErr, null);
        if (useAuthStore.getState().refreshToken === refreshToken) {
          logout();
        }
        return Promise.reject(refreshErr);
      } finally {
        isRefreshing = false;
        refreshingSessionToken = null;
      }
    }

    const status = error.response?.status;
    const url = originalRequest?.url || 'unknown URL';
    if (status === 401 && originalRequest?._retry) {
      const current = useAuthStore.getState();
      if (current.token && originalRequest.headers?.Authorization === `Bearer ${current.token}`) {
        void current.logout();
      }
    }

    if (typeof window !== 'undefined' && !originalRequest?.publicRead) {
      if (status === 403) {
        const errorCode = error.response?.data?.error;
        if (errorCode === 'AUTHOR_DASHBOARD_ACCESS_REQUIRED' || errorCode === 'AUTHOR_ROLE_REQUIRED') {
          if (!url.includes('/users/me/context')) void bootstrapUserContext();
          if (errorCode === 'AUTHOR_ROLE_REQUIRED') {
            toast.error('This area is for approved authors only.', { id: 'author-role-required' });
          }
        }
      } else if (status === 429) {
        toast.error('Too many requests. Please wait before trying again.', { id: 'rate-limit-toast' });
      }
    }

    return Promise.reject(error);
  }
);

/**
 * Bootstrap / Sync User Context (Capabilities, States, User info)
 * Call this immediately after Google or Password login.
 */
let contextRequest: {
  session: { token: string };
  promise: Promise<UserContextData | null>;
} | null = null;

export async function bootstrapUserContext(overrideToken?: string): Promise<UserContextData | null> {
  const initial = useAuthStore.getState();
  const requestToken = COOKIE_AUTH ? `cookie:${initial.sessionVersion}` : overrideToken || initial.token;
  if (!requestToken) return null;
  if (contextRequest?.session.token === requestToken) return contextRequest.promise;
  const requestSession = { token: requestToken };

  const { setContextStatus } = useAuthStore.getState();
  setContextStatus('loading');

  const request: Promise<UserContextData | null> = (async () => {
    try {
      const headers: Record<string, string> = {};
      if (overrideToken && !COOKIE_AUTH) {
        headers.Authorization = `Bearer ${overrideToken}`;
      }

      // no-store: role/capabilities change on admin approval and must never come from the GET cache.
      const { data, config } = await api.get('/users/me/context', { headers, cache: 'no-store' });
      const contextData: UserContextData = data?.data || data;
      const contextRecord = record(contextData), backendUser = record(contextRecord.user), capabilities = record(contextRecord.capabilities);
      if (!['reader', 'author', 'admin', 'visitor'].includes(String(backendUser.role)) || typeof backendUser.isActive !== 'boolean' || typeof (backendUser._id || backendUser.id) !== 'string' || !['canPublish', 'canAccessAuthorDashboard', 'canAdminister'].every((key) => typeof capabilities[key] === 'boolean')) throw new Error('The backend returned an invalid session context.');

      const current = useAuthStore.getState();
      if (COOKIE_AUTH ? current.sessionVersion !== initial.sessionVersion : !current.token || config.headers.get('Authorization') !== `Bearer ${current.token}`) return null;

      if (contextData && contextData.capabilities) {
        useAuthStore.getState().setUserContext(contextData);
        setContextStatus('ready');
        return contextData;
      }
      setContextStatus('error');
      return null;
    } catch (error) {
      const current = useAuthStore.getState();
      if (COOKIE_AUTH ? current.sessionVersion === initial.sessionVersion : current.token === requestSession.token) {
        const failure = describeApiError(error);
        const code = failure.response?.data.error;
        if (failure.response?.status === 403 && (code === 'USER_INACTIVE' || code === 'ACCOUNT_DISABLED')) {
          current.logout({ revoke: false });
          toast.error('Your account is inactive. Contact support for assistance.', { id: 'inactive-account' });
          return null;
        }
        setContextStatus('error');
      }
      return null;
    }
  })();

  contextRequest = { session: requestSession, promise: request };
  try {
    return await request;
  } finally {
    if (contextRequest?.promise === request) contextRequest = null;
  }
}

export default api;
