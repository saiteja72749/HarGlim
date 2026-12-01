import { spawn } from 'node:child_process';
import { resolve } from 'node:path';

const api = 'http://127.0.0.1:3766/api';
const site = 'http://127.0.0.1:3770';
const env = { ...process.env, NEXT_PUBLIC_API_URL: api, PLAYWRIGHT_BASE_URL: site, HARGLIM_BROWSER_MODE: 'fixture', PLAYWRIGHT_EXTERNAL_SERVER: '1' };

function launch(file, args) {
  return spawn(process.execPath, [resolve(file), ...args], { stdio: 'inherit', env, windowsHide: true });
}

function waitForExit(child) {
  return new Promise((done, reject) => {
    child.once('error', reject);
    child.once('close', (code) => done(code ?? 1));
  });
}

const server = launch('node_modules/next/dist/bin/next', ['start', '--hostname', '127.0.0.1', '--port', '3770']);
process.once('exit', () => server.kill());
process.once('SIGINT', () => process.exit(130));
process.once('SIGTERM', () => process.exit(143));
try {
  let ready = false;
  for (let attempt = 0; attempt < 100 && !ready && server.exitCode === null; attempt++) {
    ready = await fetch(`${site}/robots.txt`, { signal: AbortSignal.timeout(1000) }).then((response) => response.ok).catch(() => false);
    if (!ready) await new Promise((done) => setTimeout(done, 200));
  }
  if (!ready || server.exitCode !== null) throw new Error('The isolated production frontend failed to start.');
  for (const [file, args] of [
    ['node_modules/@playwright/test/cli.js', ['test', '--reporter=list,json', '--output=test-suite-results/fixture-browser']],
    ['tools/run-request-audit.mjs', []],
    ['tools/measure-lighthouse.mjs', []],
  ]) {
    const code = await waitForExit(launch(file, args));
    if (code !== 0) process.exitCode = 1;
  }
} finally {
  server.kill();
}
