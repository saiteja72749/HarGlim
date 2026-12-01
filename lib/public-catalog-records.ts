import type { Author, Book } from '@/types';
import { record } from '@/lib/api-error';

function publicFields(input: unknown, keys: string[]) {
  const source = record(input);
  return Object.fromEntries(keys.flatMap((key) => {
    const value = source[key];
    return value === null || ['string', 'number', 'boolean'].includes(typeof value) ? [[key, value]] : [];
  }));
}

export function publicAuthor(author: Author): Author {
  return {
    ...publicFields(author, ['_id', 'id', 'name', 'fullName', 'bio', 'profileImage', 'profilePicture', 'bookCount', 'booksCount']),
    socialLinks: publicFields(author.socialLinks, ['facebook', 'instagram', 'twitter', 'linkedin', 'website']),
  } as Author;
}

export function publicBook(book: Book): Book {
  return {
    ...publicFields(book, ['_id', 'id', 'title', 'slug', 'authorName', 'description', 'shortDescription', 'coverImage', 'mrp', 'price', 'discountPrice', 'format', 'rating', 'ratings', 'reviewCount', 'totalReviews', 'totalSales', 'isBestseller', 'isNewRelease', 'isFeatured', 'featured', 'stock', 'reservedStock', 'createdAt', 'isbn', 'isbn10', 'isbn13', 'publisher', 'publicationDate', 'publishedDate', 'pages', 'language', 'edition']),
    author: typeof book.author === 'string' ? book.author : publicFields(book.author, ['_id', 'id', 'name', 'fullName', 'profileImage', 'profilePicture']),
    category: typeof book.category === 'string' ? book.category : publicFields(book.category, ['_id', 'id', 'name', 'slug']),
    galleryImages: Array.isArray(book.galleryImages) ? book.galleryImages.filter((item) => typeof item === 'string') : undefined,
  } as Book;
}
