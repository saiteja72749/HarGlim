import type { AuthorBook } from '@/types/author-api';
import api from '@/lib/api';
import { record } from '@/lib/api-error';

/** Retrieve the author's whole backend list, including pages beyond the first 100 records. */
export async function fetchAuthorBooks(params: Record<string, string | number> = {}, signal?: AbortSignal): Promise<AuthorBook[]> {
  const books: AuthorBook[] = [];
  let pages = 1;
  for (let page = 1; page <= pages; page++) {
    const { data } = await api.get('/authors/me/books', { params: { ...params, page, limit: 100 }, cache: 'no-store', signal });
    const body = data?.data ?? data;
    const list = [body?.books, body?.items, body].find(Array.isArray);
    if (!list) throw new Error('The backend returned an invalid author book list.');
    books.push(...list);
    const pagination = body?.pagination ?? data?.pagination;
    const totalPages = Number(pagination?.pages ?? pagination?.totalPages ?? (pagination?.total !== undefined ? Math.ceil(Number(pagination.total) / 100) : 1));
    if (!Number.isFinite(totalPages) || totalPages > 100) throw new Error('The backend returned invalid author book pagination.');
    pages = Math.max(1, totalPages);
  }
  return books;
}

export async function fetchAuthorBook(id: string, signal?: AbortSignal): Promise<AuthorBook> {
  if (!/^[a-f0-9]{24}$/i.test(id)) throw new Error('Invalid author book identifier.');
  const { data } = await api.get(`/authors/me/books/${encodeURIComponent(id)}`, { cache: 'no-store', signal });
  const body = record(record(data).data ?? data);
  const book = record(body.book ?? body);
  if ((book._id ?? book.id) !== id || typeof book.title !== 'string') throw new Error('The API did not return the requested author book.');
  return { ...book, _id: id } as AuthorBook;
}
