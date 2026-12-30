import assert from 'node:assert/strict';
import { test } from 'node:test';
import { FIREBASE_SDK_VERSION, hasLiveFirebaseConfig, loadFirebaseServices, resolveFirebaseMode } from '../firebase-app.js';

const disabled = { mode: 'disabled', apiKey: 'YOUR_API_KEY', authDomain: 'YOUR_AUTH_DOMAIN', projectId: 'YOUR_PROJECT_ID', appId: 'YOUR_APP_ID' };
const live = { mode: 'live', apiKey: 'public-key', authDomain: 'example.firebaseapp.com', projectId: 'example', appId: '1:123:web:abc' };
const emulator = { mode: 'emulator', projectId: 'demo-dontmemorise' };
const local = { hostname: 'localhost' };
const hosted = { hostname: 'jyucam.github.io' };
const optIn = { getItem(key) { assert.equal(key, 'dm:emulators'); return '1'; } };
const blockedStorage = { getItem() { throw new Error('Storage access denied'); } };

test('live config needs every required value and cannot use placeholders or a demo project', () => {
  assert.equal(hasLiveFirebaseConfig(live), true);
  assert.equal(hasLiveFirebaseConfig(disabled), false);
  assert.equal(hasLiveFirebaseConfig(null), false);
  for (const key of ['apiKey', 'authDomain', 'projectId', 'appId']) {
    for (const value of [undefined, 123, '', ' ', ' placeholder ', disabled[key]]) {
      assert.equal(hasLiveFirebaseConfig({ ...live, [key]: value }), false, key);
    }
  }
  assert.equal(hasLiveFirebaseConfig({ ...live, projectId: emulator.projectId }), false);
});

test('only explicit live mode with a complete live config enables live services', () => {
  assert.equal(resolveFirebaseMode(live, hosted, blockedStorage), 'live');
  assert.equal(resolveFirebaseMode({ ...live, mode: 'disabled' }, local, optIn), 'disabled');
  assert.equal(resolveFirebaseMode({ ...live, mode: 'unexpected' }, local, optIn), 'disabled');
  assert.equal(resolveFirebaseMode({ ...live, apiKey: '' }, hosted), 'disabled');
  assert.equal(resolveFirebaseMode({ ...emulator, mode: 'live' }, local, optIn), 'disabled');
});

test('emulator requires an exact loopback host, a demo ID, and explicit storage opt-in', () => {
  assert.equal(resolveFirebaseMode(emulator, local, optIn), 'emulator');
  assert.equal(resolveFirebaseMode(emulator, { hostname: '127.0.0.1' }, optIn), 'emulator');
  for (const hostname of ['[::1]', 'localhost.example.org', 'localhost.', '127.0.0.2', hosted.hostname]) {
    assert.equal(resolveFirebaseMode(emulator, { hostname }, optIn), 'disabled');
  }
  for (const value of [null, 1, 'true', ' 1']) {
    assert.equal(resolveFirebaseMode(emulator, local, { getItem: () => value }), 'disabled');
  }
  assert.equal(resolveFirebaseMode(emulator, local, blockedStorage), 'disabled');
  assert.equal(resolveFirebaseMode(emulator, local, null), 'disabled');
  assert.equal(resolveFirebaseMode({ ...live, mode: 'emulator' }, local, optIn), 'disabled', 'must not fall back to live');
});

test('disabled and rejected emulator initialization do not attempt a remote SDK import', async () => {
  assert.equal(FIREBASE_SDK_VERSION, '12.19.0');
  assert.deepEqual(await loadFirebaseServices({ config: disabled }), { mode: 'disabled' });
  assert.deepEqual(await loadFirebaseServices({ config: emulator, locationLike: hosted, storageLike: optIn }), { mode: 'disabled' });
});
