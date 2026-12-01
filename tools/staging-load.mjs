import { mkdir, writeFile } from 'node:fs/promises';
import { performance } from 'node:perf_hooks';

const stages = [10, 50, 100, 250, 500];
const publicRoutes = ['/', '/books', '/search?q=publishing'];
if (process.argv.includes('--plan')) {
  console.log(JSON.stringify({ stages, method: 'GET', routes: [...publicRoutes, '/books/<staging-slug>', '/users/me/context', '/users/{readerId}/orders', '/authors/me/dashboard'], maxStageSeconds: 60 }));
  process.exit(0);
}

if (process.env.HARGLIM_STAGING_AUTHORIZED !== '1') throw new Error('An authorized staging frontend is required.');
const target = new URL(process.env.HARGLIM_STAGING_URL ?? '');
const productionHosts = ['harglimpublishers.com', 'harglimpublish-backend.onrender.com', 'harglimpublishers.netlify.app'];
if (target.protocol !== 'https:' || target.username || target.password || productionHosts.some((host) => target.hostname === host || target.hostname.endsWith(`.${host}`))) {
  throw new Error('Use the HTTPS origin of the isolated staging frontend.');
}
const requested = Number(process.env.HARGLIM_STAGING_MAX_USERS ?? 10);
if (!stages.includes(requested)) throw new Error('Choose a supported maximum concurrency of 10, 50, 100, 250 or 500.');
const seconds = Number(process.env.HARGLIM_STAGING_STAGE_SECONDS ?? 20);
if (!Number.isInteger(seconds) || seconds < 5 || seconds > 60) throw new Error('Stage duration must be between 5 and 60 seconds.');
const slug = process.env.HARGLIM_STAGING_BOOK_SLUG;
const reader = process.env.HARGLIM_STAGING_READER_TOKEN;
const readerId = process.env.HARGLIM_STAGING_READER_ID;
const author = process.env.HARGLIM_STAGING_AUTHOR_TOKEN;
const workloads = [...publicRoutes, ...(slug ? [`/books/${encodeURIComponent(slug)}`] : [])].map((route) => ({ route, url: new URL(route, target) }));
if (process.env.HARGLIM_STAGING_API_URL && (reader || author)) {
  const api = new URL(process.env.HARGLIM_STAGING_API_URL);
  if (api.protocol !== 'https:' || api.username || api.password || productionHosts.some((host) => api.hostname === host || api.hostname.endsWith(`.${host}`))) throw new Error('Use an isolated HTTPS staging API.');
  const addRead = (route, path, token) => workloads.push({ route, url: new URL(`${api.pathname.replace(/\/$/, '')}${path}`, api), headers: { Authorization: `Bearer ${token}` } });
  if (reader) {
    addRead('/users/me/context', '/users/me/context', reader);
    if (readerId && /^[a-f0-9]{24}$/i.test(readerId)) addRead('/users/{readerId}/orders', `/users/${readerId}/orders?limit=20`, reader);
  }
  if (author) addRead('/authors/me/dashboard', '/authors/me/dashboard', author);
}

const percentile = (ordered, quantile) => ordered[Math.max(0, Math.ceil(ordered.length * quantile) - 1)] ?? null;
const results = [];
for (const users of stages.filter((stage) => stage <= requested)) {
  const samples = [];
  const start = performance.now();
  const end = start + seconds * 1000;
  let halted = false;
  await Promise.all(Array.from({ length: users }, (_, worker) => (async () => {
    let index = worker;
    while (!halted && performance.now() < end) {
      const item = workloads[index++ % workloads.length];
      const requestStart = performance.now();
      let status = 0;
      let timeout = false;
      try {
        const response = await fetch(item.url, { headers: item.headers, redirect: 'error', signal: AbortSignal.timeout(8000) });
        status = response.status;
        await response.arrayBuffer();
        if (status === 429) halted = true;
      } catch (error) { timeout = error?.name === 'TimeoutError'; }
      samples.push({ route: item.route, status, timeout, ms: Math.round(performance.now() - requestStart) });
      await new Promise((done) => setTimeout(done, 300));
    }
  })()));
  const summarize = (rows) => {
    const times = rows.map(({ ms }) => ms).sort((a, b) => a - b);
    const errors = rows.filter(({ status }) => status < 200 || status >= 400).length;
    return { requests: rows.length, p50: percentile(times, .5), p95: percentile(times, .95), p99: percentile(times, .99), errors, errorRate: rows.length ? errors / rows.length : null, timeouts: rows.filter(({ timeout }) => timeout).length, rateLimited: rows.filter(({ status }) => status === 429).length };
  };
  const summary = summarize(samples);
  results.push({ users, requestsPerSecond: samples.length / ((performance.now() - start) / 1000), ...summary, routes: Object.fromEntries(workloads.map(({ route }) => [route, summarize(samples.filter((row) => row.route === route))])) });
  if (halted || !samples.length || summary.errorRate > .05) { process.exitCode = 1; break; }
}
await mkdir('test-suite-results', { recursive: true });
await writeFile('test-suite-results/staging-load.json', JSON.stringify(results, null, 2) + '\n');
console.table(results.map(({ routes: _routes, ...summary }) => summary));
