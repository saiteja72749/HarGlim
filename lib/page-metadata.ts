import type { Metadata } from 'next';
import { siteConfig } from '@/config/site';
import { fetchRecord, MISSING } from '@/lib/fetch-record';
import { metadataDescription } from '@/lib/seo-data';

const routeDescriptions: Record<string, string> = {
  '/about': 'Learn about Harglim Publishers, its team and its approach to publishing.',
  '/author-guidelines': 'Find manuscript preparation and submission guidelines from Harglim Publishers.',
  '/authors': 'Explore author profiles and their published books at Harglim Publishers.',
  '/books': 'Browse the Harglim Publishers catalog by title, author or category.',
  '/careers': 'Find career information and contact details for Harglim Publishers.',
  '/contact': 'Contact Harglim Publishers about books, orders, publishing or author royalties.',
  '/faq': 'Find answers to common questions about books, orders and publishing with Harglim.',
  '/privacy': 'Read how Harglim Publishers handles information in its privacy policy.',
  '/publish': 'Explore publishing services, packages and manuscript submission with Harglim Publishers.',
  '/returns': 'Read the Harglim Publishers returns policy and the steps for requesting a return.',
  '/royalty-info': 'Find information about the Harglim Publishers author royalty process.',
  '/spotlight': 'See photos and messages from authors who published with Harglim Publishers.',
  '/terms': 'Read the terms and conditions for using Harglim Publishers online services.',
};

/** Route labels describe the UI; business copy/images stay in the CMS. */
export async function pageMetadata(path: string, title: string, privatePage = false): Promise<Metadata> {
  const url = new URL(path, siteConfig.url).href;
  const content = privatePage ? null : await fetchRecord<{ seo?: { image?: string; description?: string } }>('/content');
  const seo = content && content !== MISSING ? content.seo : undefined;
  const images = seo?.image?.trim() ? [seo.image] : undefined;
  const description = routeDescriptions[path] ?? metadataDescription(seo?.description);
  return {
    title: { default: title, template: `%s | ${siteConfig.name}` },
    description,
    alternates: { canonical: url },
    openGraph: { title: `${title} | ${siteConfig.name}`, url, type: 'website', images, description },
    twitter: { title: `${title} | ${siteConfig.name}`, card: 'summary_large_image', images, description },
    ...(privatePage ? { robots: { index: false, follow: false } } : {}),
  };
}
