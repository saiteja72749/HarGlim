import { notFound } from 'next/navigation';
import { fetchRecord, MISSING } from '@/lib/fetch-record';
import { publicAuthor } from '@/lib/public-catalog-records';
import type { Author } from '@/types';
import { AuthorDetailView } from './author-detail-view';

export default async function AuthorPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[a-f0-9]{24}$/i.test(id)) notFound();
  const author = await fetchRecord<Author>(`/authors/${id}`);
  if (author === MISSING) notFound();
  return <AuthorDetailView key={id} authorId={id} initialAuthor={author ? publicAuthor(author) : null} />;
}
