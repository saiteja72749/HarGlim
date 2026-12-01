import { readFile, writeFile } from 'node:fs/promises';

const read = async (path) => JSON.parse(await readFile(`test-suite-results/${path}`, 'utf8'));
const [source, before, after] = await Promise.all([
  read('production-candidate-inventory.json'), read('production-baseline-requests.json'), read('production-final-requests.json'),
]);
const routeFor = (file) => `/${file.replace(/^app\//, '').replace(/\([^/]+\)\//g, '').replace(/(?:^|\/)page\.tsx$/, '')}`;
const observedRoute = (route) => route.replace('[slug]', route.startsWith('/categories') ? 'fiction' : 'fixture-book')
  .replace('[id]', route.startsWith('/authors/') ? 'a'.repeat(24) : 'b'.repeat(24)).replace('[token]', 'sample-reset');
const observed = (report, route) => report.measurements.find((item) => item.route === observedRoute(route));
const roleFor = (route) => route.match(/^\/(admin|author)(?:\/|$)/)?.[1] ?? (/^\/(dashboard|checkout)(?:\/|$)/.test(route) ? 'reader' : 'public');
const formatRequest = (request) => `\`${request.replace(/([a-d])\1{23}/g, '{id}').replaceAll('|', '\\|')}\``;
const unique = (list) => [...new Set(list)];
const bound = (route) => {
  if (route === '/') return ['GET /books?featured=true (server, browser retry on failure)'];
  if (route === '/author/royalties') return ['GET /authors/me/royalties', 'GET /authors/me/royalty-settlements', 'GET /authors/me/dashboard'];
  if (route === '/author/books/[id]') return ['GET /authors/me/books/{id}'];
  if (route === '/books/[slug]') return ['GET /books/{slug} (server)', 'GET /books/{slug}/related', 'POST /users/{id}/wishlist'];
  if (route === '/authors/[id]') return ['GET /authors/{id} (server)'];
  if (route === '/admin/royalties') return ['POST /admin/manual-royalties', 'POST /admin/manual-royalties/{id}/void'];
  if (route === '/admin/payments') return ['GET /admin/operations/payments/{id}', 'POST /admin/operations/payments/{id}/{action}'];
  if (route === '/checkout/checkout') return ['GET /users/me/addresses with nonempty cart', 'POST /orders', 'PUT /orders/{id}/verify-payment'];
  return [];
};
const remaining = (route, role) => {
  if (route === '/books') return 'Mobile performance and LCP targets open';
  if (route === '/books/[slug]') return 'Production language omissions and mobile performance target';
  if (route === '/contact') return 'Form submission checked with a fixture';
  if (role === 'admin') return 'Authenticated staging acceptance';
  if (role === 'reader') return 'Authenticated staging acceptance. Live Reader login unavailable';
  if (role === 'author') return 'Staging persistence and cross-role acceptance';
  return 'Public CMS projection warning applies sitewide';
};

const lines = [
  '# API route matrix', '',
  'The source inventory covers page files. The initial measurements are browser GETs during a fixture-backed entry visit, with the same script and data across comparable routes. The after run also checks 320, 375, 390, 768, 1024, 1440 and 1920px. Initial counts exclude server-side rendering reads, images and CORS preflights. Every row inherits server-side public CMS metadata. Protected requests require the owning session and use no-store. Anonymous reads can use the shared public cache. Writes and on-demand reads occur on user interaction and may require staging acceptance.', '',
  'The expected column reflects the candidate initial fixture path. A conditional request or additional backend page may increase the count. The source column includes direct route calls plus known deferred dependencies, and the source JSON provides component and service call sites separately.', '',
  '| Route | Role | Initial browser reads | Direct and deferred calls | Expected / Before / After | Duplicate GETs | Fixture entry and test status | Remaining verification or issue |',
  '| --- | --- | --- | --- | --- | --- | --- | --- |',
];
for (const screen of source.screens.sort((a, b) => routeFor(a.file).localeCompare(routeFor(b.file)))) {
  const route = routeFor(screen.file);
  const baseline = observed(before, route);
  const current = observed(after, route);
  const initial = current?.api.map(formatRequest).join('<br>') || '—';
  const sourceCalls = unique([...screen.endpoints, ...bound(route)]).filter((entry) => !current?.api.includes(entry)).map(formatRequest).join('<br>') || 'See shared services';
  const counts = `${current?.api.length ?? '—'} / ${baseline?.api.length ?? '—'} / ${current?.api.length ?? '—'}`;
  const issue = after.issues.find((item) => item.route === observedRoute(route));
  const state = current ? issue ? 'Fixture issue recorded' : `Fixture entry passed · HTTP ${current.status}${current.landed !== current.route ? ' · redirects' : ''}` : 'No independent browser sample';
  const role = roleFor(route);
  lines.push(`| \`${route}\` | ${role} | ${initial} | ${sourceCalls} | ${counts} | ${current?.duplicates.length ?? '—'} | ${state} | ${remaining(route, role)} |`);
}
lines.push('', 'The deployed public smoke tests and authenticated read checks are summarized in [TEST_SUITE_REPORT.md](TEST_SUITE_REPORT.md). Entry status covers the initial response, request scope, and rendered viewport. Loading, empty, and failure states have targeted tests. A managed button, form, modal or mutation requires its own passing test or staging evidence.', '');
await writeFile('api-audit/API_ROUTE_MATRIX.md', lines.join('\n'));
