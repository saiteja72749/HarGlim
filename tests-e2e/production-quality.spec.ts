import { expect, test } from '@playwright/test';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import type { AxeResults, RunOptions } from 'axe-core';

const resolvePackage = createRequire(resolve('package.json'));
const fixtureId = 'a'.repeat(24);
test.skip(process.env.HARGLIM_BROWSER_MODE !== 'fixture', 'Production quality checks use the isolated fixture server.');

test('published CMS revalidation requires a verified admin', async ({ request }) => {
  const path = '/api/content/revalidate';
  expect((await request.post(path)).status()).toBe(401);
  expect((await request.post(path, { headers: { Authorization: 'Bearer fixture-author' } })).status()).toBe(403);
  expect((await request.post(path, { headers: { Authorization: 'Bearer fixture-admin' } })).status()).toBe(200);
});

test('crawler metadata, indexing headers and structured data match public records', async ({ request, browser, baseURL }) => {
  const headers = { 'User-Agent': 'Googlebot' };
  const descriptions = new Set<string>();
  for (const path of ['/about', '/books', '/authors', '/publish', '/contact', '/privacy']) {
    const response = await request.get(path, { headers });
    expect(response.ok()).toBe(true);
    const html = await response.text();
    expect(html).toContain(`https://harglimpublishers.com${path}`);
    const description = html.match(/<meta name="description" content="([^"]+)"/);
    expect(description?.[1]).toBeTruthy();
    descriptions.add(description![1]);
  }
  expect(descriptions.size).toBe(6);
  expect((await request.get('/books?category=fiction')).headers()['x-robots-tag']).toContain('noindex');
  expect((await request.get('/dashboard/orders')).headers()['x-robots-tag']).toContain('noindex');
  expect((await request.get('/dashboard/orders')).headers()['cache-control']).toContain('no-store');
  const sitemap = await (await request.get('/sitemap.xml')).text();
  expect(sitemap).toContain('/books/fixture-book');
  expect(sitemap).toContain(`/authors/${fixtureId}`);
  expect(sitemap).not.toMatch(/<loc>[^<]+\/(admin|dashboard|cart|checkout|search)(?:\/|<)/);
  expect(await (await request.get('/robots.txt')).text()).toContain('https://harglimpublishers.com/sitemap.xml');
  for (const [, address] of sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)) {
    const url = new URL(address);
    expect(url.origin).toBe('https://harglimpublishers.com');
    const response = await request.get(url.pathname, { headers, maxRedirects: 0 });
    expect(response.status(), url.pathname).toBe(200);
  }

  const context = await browser.newContext({ baseURL, javaScriptEnabled: false });
  try {
    const page = await context.newPage();
    await page.goto('/books/fixture-book');
    await expect(page.getByRole('heading', { name: 'Fixture Book' })).toBeVisible();
    await expect(page.getByText('Fixture description', { exact: true })).toBeVisible();
    const data = await page.locator('script[type="application/ld+json"]').allTextContents();
    const records = data.map((value) => JSON.parse(value));
    expect(records).toEqual(expect.arrayContaining([expect.objectContaining({ '@type': 'Book', name: 'Fixture Book' }), expect.objectContaining({ '@type': 'Product', offers: expect.objectContaining({ price: 200, priceCurrency: 'INR' }) })]));
    await page.goto(`/authors/${fixtureId}`);
    await expect(page.getByRole('heading', { name: 'Fixture Author' })).toBeVisible();
  } finally { await context.close(); }
  expect((await request.get('/books/non-existent-book', { headers })).status()).toBe(404);
});

for (const [role, paths] of [
  ['visitor', ['/', '/books', '/books/fixture-book', '/contact', '/login']],
  ['reader', ['/dashboard', '/dashboard/orders']],
  ['author', ['/author', '/author/royalties']],
  ['admin', ['/admin', '/admin/payments', '/admin/spotlights']],
] as const) {
  test(`${role} representative screens have no critical axe violations`, async ({ page, baseURL }, testInfo) => {
    const siteOrigin = new URL(baseURL!).origin;
    const apiOrigin = new URL(process.env.NEXT_PUBLIC_API_URL || 'http://127.0.0.1:3766/api').origin;
    await page.route(url => url.origin !== siteOrigin && url.origin !== apiOrigin, route => route.abort());
    await page.setViewportSize({ width: 390, height: 844 });
    if (role !== 'visitor') await page.addInitScript(({ id, role }) => localStorage.setItem('auth-storage', JSON.stringify({ version: 0, state: {
      token: `fixture-${role}`, isAuthenticated: true, user: { _id: id, name: `Audit ${role}`, email: `${role}@example.invalid`, role, isActive: true },
    } })), { id: fixtureId, role });
    for (const path of paths) {
      await page.goto(path, { waitUntil: 'networkidle' });
      await page.addScriptTag({ path: resolvePackage.resolve('axe-core/axe.min.js') });
      const results = await page.evaluate(async () => {
        const { axe } = window as typeof window & { axe: { run(options: RunOptions): Promise<AxeResults> } };
        const result = await axe.run({ runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'] } });
        return { passedRules: result.passes.length, violations: result.violations.map(({ id, impact, nodes }) => ({ id, impact, nodes: nodes.length })) };
      });
      await testInfo.attach(path === '/' ? 'home-axe' : `${path}-axe`, { body: JSON.stringify(results), contentType: 'application/json' });
      expect(results.passedRules, path).toBeGreaterThan(0);
      expect(results.violations.filter(({ impact }) => impact === 'critical'), path).toEqual([]);
    }
  });
}
