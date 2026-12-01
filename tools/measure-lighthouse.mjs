import { chromium } from 'playwright';
import lighthouse from 'lighthouse';
import { mkdir, writeFile } from 'node:fs/promises';

const site = 'http://127.0.0.1:3770';
const port = 3771;
const routes = ['/', '/books', '/books/fixture-book', '/publish'];
const browser = await chromium.launch({ args: [`--remote-debugging-port=${port}`] });
const results = [];
try {
  for (const route of routes) {
    const result = await lighthouse(`${site}${route}`, {
      port, logLevel: 'error', onlyCategories: ['performance', 'accessibility', 'seo'], output: 'json',
    });
    if (!result || result.lhr.runtimeError) throw new Error(result?.lhr.runtimeError?.message ?? 'Lighthouse did not produce a result.');
    const { audits, categories } = result.lhr;
    results.push({
      route,
      scores: Object.fromEntries(Object.entries(categories).map(([name, { score }]) => [name, score === null ? null : Math.round(score * 100)])),
      lcpMs: Math.round(audits['largest-contentful-paint'].numericValue),
      cls: audits['cumulative-layout-shift'].numericValue,
      totalBlockingTimeMs: Math.round(audits['total-blocking-time'].numericValue),
      failedAccessibility: categories.accessibility.auditRefs.filter(({ id, weight }) => weight > 0 && audits[id].score === 0).map(({ id }) => id),
      failedSeo: categories.seo.auditRefs.filter(({ id, weight }) => weight > 0 && audits[id].score === 0).map(({ id }) => id),
    });
  }
} finally {
  await browser.close();
  await mkdir('test-suite-results', { recursive: true });
  await writeFile('test-suite-results/lighthouse-mobile.json', JSON.stringify(results, null, 2) + '\n');
}
console.table(results.map(({ route, scores, lcpMs, cls, totalBlockingTimeMs }) => ({ route, ...scores, lcpMs, cls, totalBlockingTimeMs })));
for (const { route, scores, cls } of results) {
  if (scores.accessibility < 95 || scores.seo < 95 || cls > 0.1) {
    console.error(`${route} missed a Lighthouse accessibility, SEO or layout shift threshold.`);
    process.exitCode = 1;
  }
}
