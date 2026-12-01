import { HomeView } from './home-view';
import { featuredBooks } from '@/lib/catalog';
import { parseCollectionPage } from '@/lib/catalog-data';
import { fetchPublicEnvelope, MISSING } from '@/lib/fetch-record';
import { publicBook } from '@/lib/public-catalog-records';
import type { Book } from '@/types';

export default async function HomePage() {
  const data = await fetchPublicEnvelope('/books?page=1&limit=8&sort=newest&featured=true');
  let initialFeatured: Book[] | undefined;
  if (data && data !== MISSING) {
    try {
      const { items, pages } = parseCollectionPage<Book>(data, 'books');
      if (pages !== null) initialFeatured = featuredBooks(items).map(publicBook);
    } catch {
      // The view keeps its existing retry behavior when server data is unavailable.
    }
  }
  return <HomeView initialFeatured={initialFeatured} />;
}
