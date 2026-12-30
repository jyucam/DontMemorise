import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { createInterface } from 'node:readline';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';

const serverPath = fileURLToPath(new URL('../server.js', import.meta.url));
let child;
let exited;
let baseURL;

before(async () => {
  child = spawn(process.execPath, [serverPath], { env: { ...process.env, PORT: '0' }, stdio: ['ignore', 'pipe', 'inherit'] });
  exited = once(child, 'exit');
  const output = createInterface({ input: child.stdout });
  const [line] = await Promise.race([
    once(output, 'line'),
    exited.then(([code]) => { throw new Error(`Server stopped before listening (exit ${code})`); }),
  ]);
  output.close();
  const match = line.match(/^Server running at http:\/\/localhost:(\d+)\/$/);
  assert.ok(match, line);
  assert.ok(Number(match[1]) > 0, 'server should log the assigned ephemeral port');
  baseURL = `http://127.0.0.1:${match[1]}`;
}, { timeout: 5000 });

after(async () => {
  child.kill();
  await exited;
});

const assets = {
  'text/html; charset=utf-8': ['/', '/index.html', '/equations.html', '/definitions.html?view=list', '/profile.html', '/dashboard.html'],
  'text/css; charset=utf-8': ['/styles.css', '/booklet.css'],
  'application/javascript; charset=utf-8': ['/booklet.js', '/firebase-config.js', '/firebase-app.js', '/profile-store.js', '/auth.js', '/auth-menu.js', '/profile.js',
    '/dashboard.js', '/syllabus.js', '/study-stats.js', '/study-store.js', '/deck-ratings.js'],
  'application/json; charset=utf-8': ['/equations.json', '/definitions.json', '/booklet-reference.json'],
  'image/x-icon': ['/favicon.ico'],
};

test('serves only the public app assets with the expected MIME types and nosniff', async () => {
  for (const [mime, paths] of Object.entries(assets)) {
    for (const path of paths) {
      const response = await fetch(baseURL + path);
      assert.equal(response.status, 200, path);
      assert.equal(response.headers.get('content-type'), mime, path);
      assert.equal(response.headers.get('x-content-type-options'), 'nosniff', path);
      assert.ok((await response.arrayBuffer()).byteLength > 0, path);
    }
  }
});

test('does not expose configuration, tests, or the obsolete cards file', async () => {
  for (const path of ['/firestore.rules', '/firebase.json', '/package.json', '/package-lock.json', '/cards.json', '/tests/server.test.mjs']) {
    const response = await fetch(baseURL + path);
    assert.equal(response.status, 404, path);
    await response.text();
  }
});

test('booklet reference includes mathematics and excludes circuit symbols', async () => {
  const response = await fetch(baseURL + '/booklet-reference.json');
  const sections = await response.json();
  assert.ok(sections.some(section => section.title === 'Mathematical equations'));
  assert.ok(sections.some(section => section.title === 'Fundamental constants'));
  assert.ok(!sections.some(section => section.title === 'Electrical circuit symbols'));
  assert.ok(!sections.some(section => section.title === 'Electromagnetic spectrum'));
});

test('rejects POST but allows HEAD without a body', async () => {
  const rejected = await fetch(baseURL + '/profile.html', { method: 'POST' });
  assert.equal(rejected.status, 405);
  assert.equal(rejected.headers.get('allow'), 'GET, HEAD');
  await rejected.text();
  const head = await fetch(baseURL + '/profile.html', { method: 'HEAD' });
  assert.equal(head.status, 200);
  assert.equal(await head.text(), '');
});

test('rejects ports outside the supported range', () => {
  const result = spawnSync(process.execPath, [serverPath], { env: { ...process.env, PORT: '65536' }, encoding: 'utf8', timeout: 5000 });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /PORT must be an integer between 0 and 65535/);
});
