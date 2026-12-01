"use client";

import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from '@/components/ui/navigation-link';
import { AuthorDashboardAccess } from '@/components/authors/author-dashboard-access';
import { ErrorState } from '@/components/ui/error-state';
import { fetchAuthorBook } from '@/lib/author-books';
import { getAuthorBookStage } from '@/lib/author-book-status';
import { BookDescription } from '@/components/books/book-description';
import type { AuthorBook } from '@/types/author-api';

export default function AuthorBookPage() {
  const { id } = useParams<{ id: string }>();
  return <AuthorDashboardAccess><AuthorBookDetails key={id} id={id} /></AuthorDashboardAccess>;
}

function AuthorBookDetails({ id }: { id: string }) {
  const [revision, setRevision] = useState(0);
  const [result, setResult] = useState<{ revision: number; book?: AuthorBook }>();
  useEffect(() => {
    const controller = new AbortController();
    fetchAuthorBook(id, controller.signal).then((book) => {
      if (!controller.signal.aborted) setResult({ revision, book });
    }).catch(() => { if (!controller.signal.aborted) setResult({ revision }); });
    return () => controller.abort();
  }, [id, revision]);

  if (result?.revision !== revision) return <p role="status">Loading author book…</p>;
  if (!result.book) return <ErrorState title="Author book unavailable" onRetry={() => setRevision((value) => value + 1)} />;
  const book = result.book;
  const stage = getAuthorBookStage(book);
  return <section className="space-y-4 rounded-xl border bg-card p-5">
    <Link href="/author/books" className="underline">Back to My Books</Link>
    <h1 className="font-serif text-3xl font-semibold [overflow-wrap:anywhere]">{book.title}</h1>
    <dl className="grid gap-2 sm:grid-cols-3">
      <div><dt>Status</dt><dd className="capitalize">{stage.replaceAll('_', ' ')}</dd></div>
      <div><dt>Format</dt><dd>{book.format || 'Not provided'}</dd></div>
      <div><dt>Language</dt><dd>{book.language || 'Not provided'}</dd></div>
    </dl>
    {book.description && <BookDescription text={book.description} />}
    {stage === 'published' && book.slug ? <Link href={`/books/${encodeURIComponent(book.slug)}`} className="underline">View public listing</Link>
      : <Link href="/author/manuscripts" className="underline">View manuscript workflow</Link>}
  </section>;
}
