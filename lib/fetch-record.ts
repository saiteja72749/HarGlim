import type { Metadata } from 'next';
import { cache } from 'react';
import { isRejectedEnvelope, record } from '@/lib/api-error';
import { API_URL } from '@/config/backend.mjs';

/** The backend answered 404: the record does not exist. */
export const MISSING = 'missing' as const;

/** Title for a 404 caused by a missing book, author or category. */
export const notFoundMetadata: Metadata = { title: { absolute: 'Page Not Found | Harglim Publishers' } };

/**
 * One public record for a server layout (metadata, JSON-LD and the 404 decision).
 * Returns MISSING on a backend 404 so the layout can call notFound() before anything streams,
 * and null on network or server errors so the page still renders and loads the data itself.
 */
export const fetchPublicEnvelope = cache(async (path: string, fresh = false): Promise<unknown> => {
  const liveBook = /^\/books\/[^/]+$/.test(path);
  const policy = liveBook || fresh ? { cache: 'no-store' as const } : { next: { revalidate: 300, tags: path === '/content' ? ['public-content'] : undefined } };
  const res = await fetch(`${API_URL}${path}`, { ...policy, signal: AbortSignal.timeout(15_000), redirect: 'error' }).catch(() => null);
  if (res?.status === 404) return MISSING;
  if (!res?.ok) return null;
  try {
    const data: unknown = await res.json();
    if (isRejectedEnvelope(data)) return null;
    return data;
  } catch {
    return null;
  }
});

export async function fetchRecord<T = Record<string, unknown>>(path: string, fresh = false): Promise<T | null | typeof MISSING> {
  const envelope = await fetchPublicEnvelope(path, fresh);
  if (envelope === MISSING) return MISSING;
  const value = record(envelope).data ?? envelope;
  return value && typeof value === 'object' && !Array.isArray(value) ? value as T : null;
}
