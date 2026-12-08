import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
const app = 'http://127.0.0.1:3770';
const api = 'http://127.0.0.1:3766';
const fixtureId = 'a'.repeat(24);
const appFiles = fs.readdirSync('app', { recursive: true }).filter((entry) => /(?:^|[\\/])page\.tsx$/.test(entry));
const routes = [...new Set(appFiles.map((entry) => ('/' + entry.replaceAll('\\', '/')).replace(/\([^/]+\)\//g, '').replace(/\/page\.tsx$/, '').replace('[slug]', entry.includes('categories') ? 'fiction' : 'fixture-book').replace('[id]', entry.startsWith('authors') ? fixtureId : 'b'.repeat(24)).replace('[token]', 'sample-reset').replace(/^$/, '/')))].sort();
const classify = (route) => /^\/admin(?:\/|$)/.test(route) ? 'admin' : /^\/author(?:\/|$)/.test(route) ? 'author' : /^\/(?:dashboard|checkout)(?:\/|$)/.test(route) ? 'reader' : 'visitor';
const sensitive = ['CMS_ROLE_ONLY_FIXTURE', 'CMS_ADMIN_IMAGE_FIXTURE', 'CMS_SETTINGS_ROLE_ONLY_FIXTURE', 'ROLE_ONLY_BOOK_FIXTURE', 'ROLE_ONLY_AUTHOR_FIXTURE'];
const anonymous = /^(?:\/api\/(?:books|categories|search|content|publish-packages|publishing-terms|spotlights|stats|authors))(?:\/|$)/;
const measurements = [];
const issues = [];
const desktop = { width: 1440, height: 1000 };
const widths = [320, 375, 390, 768, 1024, 1440, 1920];
const entryBudgets = {
  '/': ['/api/authors', '/api/books', '/api/categories'],
  '/admin': ['/api/users/me/context', '/api/admin/dashboard'],
  '/admin/author-applications': ['/api/users/me/context', '/api/admin/author-applications'],
  '/admin/books/new': ['/api/users/me/context', '/api/admin/categories', '/api/admin/users'],
  '/admin/spotlights': ['/api/users/me/context', '/api/admin/spotlights'],
  '/admin/payments': ['/api/users/me/context', '/api/admin/operations/payments'],
  '/author': ['/api/users/me/context', '/api/authors/me/manual-royalties', '/api/authors/me/books'],
  '/author/analytics': ['/api/users/me/context', '/api/authors/me/manual-royalties'],
  '/author/royalties': ['/api/users/me/context', '/api/authors/me/manual-royalties'],
  '/contact': [],
};

async function createContext(browser, role, viewport = desktop) {
  const context = await browser.newContext({ viewport, serviceWorkers: 'block' });
  if (role !== 'visitor') await context.addInitScript(({ role, id }) => {
    if (!localStorage.getItem('auth-storage')) localStorage.setItem('auth-storage', JSON.stringify({ version: 0, state: {
      user: { _id: id, role, name: 'Audit ' + role, email: role + '@example.invalid', isActive: true },
      token: 'fixture-' + role, isAuthenticated: true,
    } }));
  }, { role, id: fixtureId });
  await context.route(url => url.origin !== app && url.origin !== api, route => route.abort());
  return context;
}

function observe(page) {
  const requests = [];
  const apiTraffic = [];
  const rsc = []; const speculative = [];
  const errors = [];
  page.on('pageerror', e => errors.push(e.name));
  page.on('request', request => {
    const url = new URL(request.url());
    if (url.origin === app && url.searchParams.has('_rsc')) { rsc.push(url.pathname); if (request.headers()['next-router-prefetch'] || request.headers()['next-router-segment-prefetch']) speculative.push(url.pathname); }
    if (request.method() === 'OPTIONS') return;
    url.searchParams.sort();
    const key = request.method() + ' ' + url.pathname + url.search;
    if (url.origin === api || (url.origin === app && url.pathname.startsWith('/api/'))) {
      apiTraffic.push({ key, request, service: url.origin === api ? 'backend' : 'website' });
    }
    if (url.origin === api) requests.push({ key, authenticated: Boolean(request.headers().authorization), path: url.pathname });
  });
  return { requests, apiTraffic, rsc, speculative, errors };
}

async function visitGroup(browser, role) {
  const context = await createContext(browser, role);
  const page = await context.newPage();
  for (const route of routes.filter(value => classify(value) === role)) {
    await page.setViewportSize(desktop);
    page.removeAllListeners('request');
    page.removeAllListeners('pageerror');
    const { requests, apiTraffic, rsc, speculative, errors } = observe(page);
    const query = route === '/checkout/success' ? '?orderId=' + 'd'.repeat(24) : '';
    try {
      const response = await page.goto(app + route + query, { waitUntil: 'networkidle', timeout: 45000 });
      const joined = await response.text();
      const duplicates = requests.filter((item, index) => requests.findIndex(candidate => candidate.key === item.key) !== index).map(item => item.key);
      const disclosure = sensitive.filter(fixture => joined.includes(fixture));
      const publicWithAuth = requests.filter(item => item.authenticated && anonymous.test(item.path) && !item.path.startsWith('/api/authors/me')).map(item => item.path);
      const outOfScope = requests.filter(({ path }) => (role !== 'admin' && path.startsWith('/api/admin/')) ||
        (role !== 'admin' && role !== 'author' && /^\/api\/authors\/me(?:\/|$)/.test(path)) ||
        (role === 'visitor' && path.startsWith('/api/users/'))).map(({ path }) => path);
      const expected = entryBudgets[route];
      const unexpectedBudget = expected && [...requests.map(({ path }) => path)].sort().join(' ') !== [...expected].sort().join(' ');
      const restricted = role !== 'visitor' || /^\/(?:cart|login|register|forgot-password|reset-password|track-order)(?:\/|$)/.test(route);
      const cacheControl = response.headers()['cache-control'];
      const initialRequests = requests.map((item) => item.key);
      const initialRouteFetches = [...rsc];
      const initialPrefetches = [...speculative];
      const apiResponses = await Promise.all(apiTraffic.map(async ({ key, request, service }) => {
        const response = await request.response();
        const sizes = await request.sizes().catch(() => null);
        return { request: key, service, status: response?.status() ?? null, ms: Math.round(request.timing().responseEnd), bytes: sizes?.responseBodySize ?? null };
      }));
      const overflowingWidths = [];
      for (const width of widths) {
        await page.setViewportSize({ width, height: desktop.height });
        if (await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)) overflowingWidths.push(width);
      }
      const row = { route, landed: new URL(page.url()).pathname, status: response.status(), role, api: initialRequests, apiResponses, duplicates, routeFetches: initialRouteFetches, speculativeRoutes: initialPrefetches, publicWithAuth, outOfScope, unexpectedBudget: Boolean(unexpectedBudget), disclosure, errors, overflowingWidths, ...(restricted ? { cacheControl } : {}) };
      measurements.push(row);
      if (duplicates.length || speculative.length || disclosure.length || publicWithAuth.length || outOfScope.length || unexpectedBudget || errors.length || overflowingWidths.length || response.status() !== 200 || (restricted && !cacheControl?.includes('no-store'))) issues.push(row);
    } catch (error) { issues.push({ route, fault: String(error).split('\n')[0] }); }
  }
  await context.close();
}

async function checkInteractions(browser) {
  const admin = await createContext(browser, 'admin', { width: 390, height: 844 });
  const page = await admin.newPage();
  const { requests, rsc } = observe(page);
  await page.goto(app + '/admin', { waitUntil: 'networkidle' });
  assert.deepEqual(requests.map(row => row.path), ['/api/users/me/context', '/api/admin/dashboard']);
  requests.length = 0;
  const spotlightRead = page.waitForResponse(response => new URL(response.url()).pathname === '/api/admin/spotlights');
  const shell = page.waitForResponse(response => response.url().includes('/admin/spotlights?_rsc='));
  await page.getByRole('button', { name: 'Open admin navigation' }).click();
  await page.getByRole('link', { name: 'Author Spotlight', exact: true }).click();
  await page.waitForURL('**/admin/spotlights');
  const [routeResponse] = await Promise.all([shell, spotlightRead]);
  await page.waitForLoadState('networkidle');
  assert.deepEqual(requests.map(row => row.path), ['/api/admin/spotlights']);
  assert.deepEqual(rsc, ['/admin/spotlights']);
  assert.match(routeResponse.headers()['cache-control'], /no-store/);
  await page.goto(app + '/admin/author-applications', { waitUntil: 'networkidle' });
  const searchResponse = page.waitForResponse(response => {
    const url = new URL(response.url());
    return url.pathname === '/api/admin/author-applications' && url.searchParams.get('search') === 'fixture author';
  });
  await page.getByRole('textbox', { name: 'Search applications' }).fill('fixture author');
  assert.equal((await searchResponse).status(), 200);
  await page.waitForLoadState('networkidle');
  await admin.close();

  const publicContext = await createContext(browser, 'visitor');
  const publicPage = await publicContext.newPage();
  const signedOut = observe(publicPage);
  await publicPage.goto(app + '/admin/spotlights', { waitUntil: 'networkidle' });
  await publicPage.waitForURL('**/login?**');
  assert.equal(signedOut.requests.some(({ path }) => path.startsWith('/api/admin')), false);
  const contentResponse = await publicContext.request.get(app + '/api/content');
  assert.equal(contentResponse.status(), 200);
  assert.match(contentResponse.headers()['cache-control'], /no-store/);
  const projected = await contentResponse.text();
  assert.match(projected, /Fixture publisher/);
  assert.equal(sensitive.some(fixture => projected.includes(fixture)), false);
  const termsContent = await publicContext.request.get(app + '/api/content?section=terms');
  assert.equal(termsContent.status(), 200);
  assert.deepEqual(Object.keys((await termsContent.json()).data), ['termsSectionsJson']);
  await publicContext.close();
  const billing = await createContext(browser, 'reader');
  await billing.addInitScript(() => {
    const item = { book: { _id: 'b'.repeat(24), title: 'Fixture Book', slug: 'fixture-book', price: 200, stock: 10 }, quantity: 1 };
    localStorage.setItem('cart-storage', JSON.stringify({ version: 0, state: { items: [item] } }));
  });
  const filled = await billing.newPage();
  const checkout = observe(filled);
  await filled.goto(app + '/checkout/checkout', { waitUntil: 'networkidle' });
  assert.deepEqual(checkout.requests.map(row => row.path), ['/api/users/me/context', '/api/users/me/addresses']);
  await filled.getByLabel('Address line 1', { exact: true }).waitFor();
  await billing.close();

  const paymentsContext = await createContext(browser, 'admin');
  const queue = await paymentsContext.newPage();
  const paymentTrace = observe(queue);
  await queue.goto(app + '/admin/payments', { waitUntil: 'networkidle' });
  const search = queue.getByPlaceholder('Search UTR, Order #, Email...');
  await search.focus();
  await queue.clock.install();
  await queue.clock.pauseAt(new Date(Date.now() + 1_000));
  paymentTrace.requests.length = 0;
  const settled = queue.waitForResponse(response => {
    const url = new URL(response.url());
    return url.pathname === '/api/admin/operations/payments' && url.searchParams.get('search') === 'audit payment';
  });
  for (const character of 'audit payment') {
    await queue.keyboard.insertText(character);
    await queue.clock.runFor(25);
  }
  await queue.clock.runFor(500);
  assert.equal((await settled).status(), 200);
  const calls = paymentTrace.requests.filter(({ path }) => path === '/api/admin/operations/payments');
  assert.equal(calls.length, 1);
  assert.match(calls[0].key, /search=audit\+payment/);
  await paymentsContext.close();
}

(async () => {
  const browser = await chromium.launch();
  try {
    await Promise.all(['visitor', 'reader', 'author', 'admin'].map(role => visitGroup(browser, role)));
    try { await checkInteractions(browser); } catch (error) { issues.push({ interactions: String(error) }); }
  } finally { await browser.close(); }
  const sorted = measurements.sort((a, b) => a.route.localeCompare(b.route));
  fs.mkdirSync('test-suite-results', { recursive: true });
  fs.writeFileSync(path.join('test-suite-results', 'production-final-requests.json'), JSON.stringify({ measurements: sorted, issues }, null, 2));
  if (process.env.HARGLIM_REQUEST_AUDIT_OUTPUT) {
    fs.writeFileSync(process.env.HARGLIM_REQUEST_AUDIT_OUTPUT, JSON.stringify({ measurements: sorted, issues }, null, 2));
  }
  console.log(JSON.stringify({ routes: routes.length, observed: measurements.length, issues }, null, 2));
  if (issues.length) process.exitCode = 1;
})().catch(error => { console.error(error); process.exitCode = 1; });
