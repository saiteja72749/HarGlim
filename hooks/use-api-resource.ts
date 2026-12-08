'use client';

import { useCallback, useEffect, useRef } from 'react';
import useSWR from 'swr';
import { useAuthStore } from '@/store/auth-store';
import { describeApiError, type ApiFailure } from '@/lib/api-error';
import { COOKIE_AUTH } from '@/lib/auth-mode';

/** Real backend resources with session-scoped, memory-only request state. */
export function useApiResource<T>(key: string | readonly unknown[] | null, fetcher: () => Promise<T>, privateResource = true) {
  const session = useAuthStore((state) => COOKIE_AUTH ? state.sessionVersion : state.token);
  const userId = useAuthStore((state) => state.user?._id || state.user?.id);
  const scopedKey = key === null || (privateResource && (!session || !userId)) ? null
    : privateResource ? ['authenticated', userId, session, key] : ['public', key];
  const retryTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const active = scopedKey !== null;
  useEffect(() => () => clearTimeout(retryTimer.current), [active, session, userId]);
  const resource = useSWR<T, ApiFailure>(scopedKey, async () => {
    try {
      const data = await fetcher();
      const current = useAuthStore.getState();
      if (privateResource && ((COOKIE_AUTH ? current.sessionVersion : current.token) !== session || (current.user?._id || current.user?.id) !== userId)) throw new Error('The session changed during this request.');
      return data;
    } catch (error) { throw describeApiError(error); }
  }, {
    dedupingInterval: 15_000,
    revalidateOnFocus: false,
    revalidateOnReconnect: true,
    shouldRetryOnError: (error) => error.response?.status === 429,
    onErrorRetry(error, _key, _config, revalidate, options) {
      if (options.retryCount > 1 || !error.retryAt) return;
      const delay = Math.max(1000, error.retryAt - Date.now());
      if (delay > 120_000) return;
      clearTimeout(retryTimer.current);
      retryTimer.current = setTimeout(() => {
        const current = useAuthStore.getState();
        if (privateResource && (COOKIE_AUTH ? current.sessionVersion : current.token) !== session) return;
        void revalidate({ ...options, dedupe: true });
      }, delay);
    },
    keepPreviousData: !privateResource,
  });
  const mutate = resource.mutate;
  const reload = useCallback(() => mutate().catch(() => undefined), [mutate]);
  return { ...resource, loading: resource.isLoading || resource.isValidating, reload };
}
