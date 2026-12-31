import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { request } from 'node:http';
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

async function getAsset(path, mime) {
  const response = await fetch(new URL(path, baseURL));
  assert.equal(response.status, 200, path);
  assert.equal(response.headers.get('content-type'), `${mime}${mime.startsWith('image/') ? '' : '; charset=utf-8'}`, path);
  assert.equal(response.headers.get('x-content-type-options'), 'nosniff', path);
  const body = await response.arrayBuffer();
  assert.ok(body.byteLength > 0, path);
  return body;
}

test('serves the built SPA and the JS and CSS linked from its entry point', async () => {
  const index = await getAsset('/', 'text/html');
  assert.deepEqual(await getAsset('/index.html', 'text/html'), index);
  const html = new TextDecoder().decode(index);
  assert.match(html, /<div id="root"><\/div>/);
  assert.doesNotMatch(html, /\/src\/main\.tsx/);
  const scripts = [...html.matchAll(/<script\b[^>]*\bsrc="(\.\/assets\/[^"/]+\.js)"/g)];
  const styles = [...html.matchAll(/<link\b[^>]*\bhref="(\.\/assets\/[^"/]+\.css)"/g)];
  assert.ok(scripts.length && styles.length, 'build should link its hashed JS and CSS under ./assets/');
  for (const [, path] of scripts) await getAsset(path, 'application/javascript');
  for (const [, path] of styles) await getAsset(path, 'text/css');
});

test('serves data files and the favicon with the expected MIME types and nosniff', async () => {
  for (const path of ['/equations.json', '/definitions.json', '/booklet-reference.json']) await getAsset(path, 'application/json');
  await getAsset('/favicon.ico', 'image/x-icon');
});

test('does not expose configuration, tests, or retired app files', async () => {
  for (const path of ['/firestore.rules', '/firebase.json', '/package.json', '/package-lock.json', '/tests/server.test.mjs',
    '/cards.json', '/equations.html', '/definitions.html', '/profile.html', '/dashboard.html', '/styles.css', '/auth-menu.js']) {
    const response = await fetch(baseURL + path);
    assert.equal(response.status, 404, path);
    await response.text();
  }
});

test('does not serve files outside dist for a parent-directory path', async () => {
  // Pass the path directly so the HTTP client does not normalize away the traversal segment.
  const url = new URL(baseURL);
  const status = await new Promise((resolve, reject) => {
    const req = request({ hostname: url.hostname, port: url.port, path: '/../package.json' }, response => {
      response.resume();
      response.on('end', () => resolve(response.statusCode));
      response.on('error', reject);
    });
    req.on('error', reject);
    req.end();
  });
  assert.equal(status, 404);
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
  const rejected = await fetch(baseURL + '/index.html', { method: 'POST' });
  assert.equal(rejected.status, 405);
  assert.equal(rejected.headers.get('allow'), 'GET, HEAD');
  await rejected.text();
  const head = await fetch(baseURL + '/index.html', { method: 'HEAD' });
  assert.equal(head.status, 200);
  assert.equal(head.headers.get('content-type'), 'text/html; charset=utf-8');
  assert.equal(await head.text(), '');
});

test('rejects ports outside the supported range', () => {
  const result = spawnSync(process.execPath, [serverPath], { env: { ...process.env, PORT: '65536' }, encoding: 'utf8', timeout: 5000 });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /PORT must be an integer between 0 and 65535/);
});
