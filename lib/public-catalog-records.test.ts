import { expect, it } from 'vitest';
import { publicAuthor, publicBook } from './public-catalog-records';
import { publicSiteContent } from './site-content';

it('projects only public fields for browser data and cart snapshots', () => {
  const book = publicBook({
    _id: 'book', slug: 'fixture-book', title: 'Fixture book', price: 200, stock: 10,
    description: 'Description', coverImage: '', format: 'paperback',
    author: { _id: 'author', name: 'Fixture author', email: 'private@example.invalid' },
    category: { _id: 'category', name: 'Writing', slug: 'writing' },
  });
  expect(book).toMatchObject({ title: 'Fixture book', price: 200, stock: 10 });
  expect(book.author).toEqual({ _id: 'author', name: 'Fixture author' });
  const author = { _id: 'author', name: 'Fixture author', email: 'private@example.invalid', revenue: 200 };
  expect(publicAuthor(author)).not.toHaveProperty('email');
  expect(publicAuthor(author)).not.toHaveProperty('revenue');
});

it('keeps unknown CMS fields and the admin avatar out of the browser payload', () => {
  const content = publicSiteContent({
    adminProfileImage: 'private avatar', hero: { title: 'Publisher' },
    siteSettings: { siteContent: { unknownKey: 'internal value', homeSubtitle: 'Published copy' } },
  });
  expect(content).toMatchObject({ homeTitle: 'Publisher', homeSubtitle: 'Published copy' });
  expect(JSON.stringify(content)).not.toMatch(/private avatar|internal value/);
});
