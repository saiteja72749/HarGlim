import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { BookDescription } from '@/components/books/book-description';
import { PageLoading } from '@/components/layout/page-loading';
import { ManualRoyaltyTable } from '@/components/royalties/manual-royalty-table';
import { ErrorState } from '@/components/ui/error-state';
import { normalizeStatement } from '@/lib/manual-royalties';

it('renders synopsis formatting and escapes HTML from the catalog', () => {
  const html = renderToStaticMarkup(<BookDescription text={'## Sample\n**Bold**\n\n- Listed\n- <strong>Literal</strong>'} />);
  expect(html).toContain('<strong>Bold</strong>');
  expect(html).toContain('<li>Listed</li>');
  expect(html).toContain('&lt;strong&gt;Literal&lt;/strong&gt;');
});

it('announces route loading and provides a labelled alert during recovery', () => {
  expect(renderToStaticMarkup(<PageLoading />)).toMatch(/role="status" aria-label="Loading"/);
  const html = renderToStaticMarkup(<ErrorState title="Catalog unavailable" onRetry={() => {}} retryAt={Date.now() + 60000} />);
  expect(html).toContain('role="alert"');
  expect(html).toContain('Catalog unavailable');
  expect(html).toContain('disabled=""');
  expect(html).toContain('Try Again');
});

it('renders only the books and totals in the normalized publisher statement', () => {
  const statement = normalizeStatement({
    _id: 'statement', author: 'author', currency: 'INR', status: 'RECORDED', totalUnits: 2, totalRoyalty: 40,
    items: [{ book: 'book', bookTitle: 'Sample book', royaltyPerBook: 20, unitsSold: 2, totalRoyalty: 40 }],
  });
  const html = renderToStaticMarkup(<ManualRoyaltyTable statement={statement} />);
  expect(html).toContain('Sample book');
  expect(html).toContain('₹20.00');
  expect(html).toContain('<tfoot');
  expect(html).toContain('₹40.00');
});
