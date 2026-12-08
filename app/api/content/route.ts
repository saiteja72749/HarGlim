import { fetchRecord, MISSING } from '@/lib/fetch-record';
import { publicSiteContent } from '@/lib/site-content';

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const termsOnly = params.get('section') === 'terms';
  const content = await fetchRecord('/content', termsOnly || params.get('fresh') === '1');
  const headers = { 'Cache-Control': 'no-store' };
  if (!content || content === MISSING) {
    return Response.json({ message: 'Website information is temporarily unavailable.' }, { status: 503, headers });
  }
  const published = publicSiteContent(content);
  const data = termsOnly ? { termsSectionsJson: published.termsSectionsJson } : published;
  return Response.json({ data }, { headers });
}
