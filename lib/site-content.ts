import { record } from '@/lib/api-error';
import { PAGE_SECTION_KEYS, type PageSectionKey } from '@/lib/page-content';

export interface SiteContent extends Record<PageSectionKey, string> {
  // Announcement Bar
  announcementActive: boolean;
  announcementText: string;

  // Home Page
  homeTitle: string;
  homeSubtitle: string;
  homeHeroCtaText: string;
  homeFeaturedTitle: string;
  homeBestsellerTitle: string;
  homeCtaHeading: string;
  homeCtaSubtitle: string;
  homeCtaButtonText: string;

  // Contact Info & Company
  contactPhone: string;
  contactEmail: string;
  contactSupportEmail: string;
  contactAddressLine1: string;
  contactAddressLine2: string;
  contactHours: string;
  socialFacebook: string;
  socialTwitter: string;
  socialInstagram: string;
  socialLinkedin: string;

  // Publish Page
  publishTitle: string;
  publishSubtitle: string;
  packagesJson: string;
  royaltySummary: string;
  authorGuidelinesText: string;

  // About Us & FAQ Pages
  aboutTitle: string;
  aboutSubtitle: string;
  aboutMission: string;
  aboutVision: string;
  faqsJson: string;

  // Careers
  careersEmail: string;

  // Admin Profile & Avatar
  adminProfileImage?: string;
  seoTitle: string;
  seoDescription: string;
  seoKeywords: string;
  seoImage: string;
}

// Empty shape only. Business content is supplied exclusively by GET /content.
export const defaultSiteContent: SiteContent = {
  announcementActive: false,
  announcementText: "",
  homeTitle: "",
  homeSubtitle: "",
  homeHeroCtaText: "",
  homeFeaturedTitle: "",
  homeBestsellerTitle: "",
  homeCtaHeading: "",
  homeCtaSubtitle: "",
  homeCtaButtonText: "",
  contactPhone: "",
  contactEmail: "",
  contactSupportEmail: "",
  contactAddressLine1: "",
  contactAddressLine2: "",
  contactHours: "",
  socialFacebook: "",
  socialTwitter: "",
  socialInstagram: "",
  socialLinkedin: "",
  publishTitle: "",
  publishSubtitle: "",
  packagesJson: "[]",
  royaltySummary: "",
  authorGuidelinesText: "",
  aboutTitle: "",
  aboutSubtitle: "",
  aboutMission: "",
  aboutVision: "",
  faqsJson: "[]",
  careersEmail: "",
  adminProfileImage: "",
  seoTitle: '',
  seoDescription: '',
  seoKeywords: '',
  seoImage: '',
  ...Object.fromEntries(PAGE_SECTION_KEYS.map((key) => [key, "[]"])) as Record<PageSectionKey, string>,
};

const nonEmpty = (value: unknown) => (typeof value === 'string' && value.trim() ? value : undefined);

/** Keep backend values verbatim, including intentionally empty fields. */
function pickContentKeys(source: unknown): Partial<SiteContent> {
  const picked: Partial<SiteContent> = {};
  for (const [key, value] of Object.entries(record(source))) {
    if (key === 'announcementActive' && typeof value === 'boolean') picked.announcementActive = value;
    else if (Object.hasOwn(defaultSiteContent, key) && key !== 'announcementActive' && typeof value === 'string') {
      picked[key as Exclude<keyof SiteContent, 'announcementActive'>] = value;
    }
  }
  return picked;
}

/**
 * GET /content returns both the flat keys the admin editor saves (homeTitle, packagesJson, ...)
 * and the backend's own grouped sections (hero{}, about{}, contact{}, faq[], socialLinks{}).
 * Flat keys win, then the `siteSettings.siteContent` bag (keys the backend has no column for),
 * then the grouped sections. Documented SEO, FAQ and announcement groups are authoritative
 * when present, including explicit clears; stale legacy copies must not mask saved values.
 */
export function fromBackendContent(input: unknown): Partial<SiteContent> {
  const api = record(input);
  const hero = record(api.hero), about = record(api.about), contact = record(api.contact);
  const settings = record(api.siteSettings), social = record(api.socialLinks);
  const seo = record(api.seo);
  const flat = pickContentKeys(api);
  const bag = pickContentKeys(settings.siteContent);

  const grouped: Partial<SiteContent> = {};
  const set = (key: Exclude<keyof SiteContent, 'announcementActive'>, value: unknown) => {
    const v = nonEmpty(value);
    if (v !== undefined) grouped[key] = v;
  };
  set('homeTitle', hero.title);
  set('homeSubtitle', hero.subtitle);
  set('aboutTitle', about.title);
  set('aboutSubtitle', about.subtitle);
  set('aboutMission', about.mission ?? about.body);
  set('aboutVision', about.vision);
  set('contactEmail', contact.email);
  set('contactPhone', contact.phone);
  set('contactHours', contact.hours);
  // The backend keeps one address string (contact.address / contactAddress).
  set('contactAddressLine1', api?.contactAddress || contact.address);
  // A single backend address line must not get the built-in second line appended to it.
  if (grouped.contactAddressLine1) grouped.contactAddressLine2 = '';
  set('contactSupportEmail', settings.supportEmail);
  set('socialFacebook', social.facebook);
  set('socialTwitter', social.twitter);
  set('socialInstagram', social.instagram);
  set('socialLinkedin', social.linkedin);
  set('seoTitle', seo.title);
  set('seoDescription', seo.description);
  set('seoKeywords', Array.isArray(seo.keywords) ? seo.keywords.filter((value): value is string => typeof value === 'string').join(', ') : seo.keywords);
  set('seoImage', seo.image);
  if (Array.isArray(api?.faq)) grouped.faqsJson = JSON.stringify(api.faq);
  const activeAnnouncement = Array.isArray(api?.announcements)
    ? api.announcements.map(record).find((a) => a && a.isActive !== false && nonEmpty(a.text ?? a.message ?? a.title))
    : null;
  if (activeAnnouncement) {
    grouped.announcementActive = true;
    grouped.announcementText = nonEmpty(activeAnnouncement.text ?? activeAnnouncement.message ?? activeAnnouncement.title);
  }

  const result = { ...grouped, ...bag, ...flat };
  const hasCanonicalSeo = api.seo !== null && typeof api.seo === 'object' && !Array.isArray(api.seo);
  for (const [key, value] of [
    ['seoTitle', seo.title], ['seoDescription', seo.description], ['seoImage', seo.image],
  ] as const) {
    if (hasCanonicalSeo) result[key] = typeof value === 'string' ? value : '';
  }
  if (Array.isArray(seo.keywords)) result.seoKeywords = seo.keywords.filter((value): value is string => typeof value === 'string').join(', ');
  else if (hasCanonicalSeo) result.seoKeywords = typeof seo.keywords === 'string' ? seo.keywords : '';
  if (Array.isArray(api.faq) || api.faq === null) result.faqsJson = JSON.stringify(api.faq ?? []);
  if (Array.isArray(api.announcements)) {
    const announcement = record(api.announcements[editableAnnouncementIndex(api.announcements)]);
    const text = announcement.text ?? announcement.message ?? announcement.title;
    result.announcementText = typeof text === 'string' ? text : '';
    result.announcementActive = announcement.isActive !== false && Boolean(result.announcementText.trim());
  }
  return result;
}

/** Edit the displayed announcement while preserving other records and their metadata. */
export function editableAnnouncementIndex(announcements: unknown[]): number {
  const hasText = (value: unknown) => {
    const announcement = record(value);
    return Boolean(nonEmpty(announcement.text ?? announcement.message ?? announcement.title));
  };
  const active = announcements.findIndex((value) => record(value).isActive !== false && hasText(value));
  if (active >= 0) return active;
  const inactive = announcements.findIndex(hasText);
  return inactive >= 0 ? inactive : announcements.length ? 0 : -1;
}

/** Shape serialized into public HTML and route payloads. */
export function publicSiteContent(input: unknown): SiteContent {
  const { adminProfileImage: _profile, ...content } = { ...defaultSiteContent, ...fromBackendContent(input) };
  return content;
}

export async function readPublishedSiteContent(view?: 'terms' | 'fresh'): Promise<Record<string, unknown>> {
  const path = view === 'terms' ? '/api/content?section=terms' : view === 'fresh' ? '/api/content?fresh=1' : '/api/content';
  const response = await fetch(path, { signal: AbortSignal.timeout(20_000) });
  if (!response.ok) throw new Error('Website information could not be loaded.');
  const payload = record(await response.json());
  if (!payload.data || typeof payload.data !== 'object' || Array.isArray(payload.data)) throw new Error('The backend returned invalid site content.');
  return record(payload.data);
}
