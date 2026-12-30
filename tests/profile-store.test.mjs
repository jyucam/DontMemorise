import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { test } from 'node:test';

// The browser loads these .js files as ES modules; the Node server remains CommonJS.
const browserModule = new URL('../profile-store.js', import.meta.url).href;
registerHooks({ load(url, context, nextLoad) {
  return nextLoad(url, url === browserModule ? { ...context, format: 'module' } : context);
} });
const { buildInitialProfileData, createProfileStore, isCleanText, validateProfileInput } = await import(browserModule);

const preferences = { displayName: 'Ada Lovelace', courseLevel: 'HL', examSession: 'May 2027' };
const serverTimestamp = () => Symbol('server timestamp');

function fixture(initialProfile, concurrentProfile) {
  let profile = initialProfile;
  const writes = [];
  const ref = 'users/ada';
  const db = {};
  const snapshot = () => ({ exists: () => !!profile, data: () => profile });
  const firestoreSdk = {
    doc(database, collection, uid) {
      assert.equal(database, db);
      assert.equal(`${collection}/${uid}`, ref);
      return ref;
    },
    async getDoc(path) {
      assert.equal(path, ref);
      return snapshot();
    },
    async runTransaction(database, callback) {
      assert.equal(database, db);
      let pending;
      const transaction = {
        async get(path) { return firestoreSdk.getDoc(path); },
        set(path, data) { assert.equal(path, ref); pending = ['create', data]; },
        update(path, data) { assert.equal(path, ref); pending = ['update', data]; },
      };
      let result = await callback(transaction);
      if (concurrentProfile && pending) {
        // The SDK retries the callback after detecting the competing tab's commit.
        profile = concurrentProfile;
        pending = undefined;
        result = await callback(transaction);
      }
      if (pending) {
        writes.push(pending);
        profile = pending[0] === 'create' ? pending[1] : { ...profile, ...pending[1] };
      }
      return result;
    },
    async updateDoc(path, data) {
      assert.equal(path, ref);
      assert.ok(profile, 'updateDoc cannot create a missing profile');
      writes.push(['update', data]);
      profile = { ...profile, ...data };
    },
    async deleteDoc(path) {
      assert.equal(path, ref);
      writes.push(['delete', path]);
      profile = null;
    },
    serverTimestamp,
  };
  return { store: createProfileStore({ db, firestoreSdk }), writes };
}

test('validates the bounds and normalizes editable fields without copying private data', () => {
  assert.deepEqual(validateProfileInput({ ...preferences, displayName: '  Ada Lovelace  ', examSession: ' May 2027 ', email: 'private' }), preferences);
  assert.deepEqual(validateProfileInput({ displayName: 'A', courseLevel: 'SL' }), { displayName: 'A', courseLevel: 'SL', examSession: '' });
  assert.doesNotThrow(() => validateProfileInput({ ...preferences, displayName: 'é'.repeat(60), examSession: 'x'.repeat(20) }));
  for (const [field, values] of Object.entries({
    displayName: ['', ' ', null, 4, 'x'.repeat(61)],
    examSession: [null, 4, 'x'.repeat(21)],
    courseLevel: ['sl', 'HL ', 'all', null],
  })) {
    for (const value of values) assert.throws(() => validateProfileInput({ ...preferences, [field]: value }));
  }
});

test('rejects control characters and Unicode line/paragraph separators, including at edges', () => {
  assert.equal(isCleanText(''), true);
  assert.equal(isCleanText('Émilie du Châtelet'), true);
  assert.equal(isCleanText(' padded '), false);
  assert.equal(isCleanText(null), false);
  for (const invalid of ['\u0000x', 'x\t', 'x\ny', 'x\u0085y', 'x\u2028', 'x\u2029y']) {
    assert.equal(isCleanText(invalid), false);
    assert.throws(() => validateProfileInput({ ...preferences, displayName: invalid }));
    assert.throws(() => validateProfileInput({ ...preferences, examSession: invalid }));
  }
});

test('initial profile derives a safe Google name and uses two server timestamps', () => {
  assert.deepEqual(buildInitialProfileData('  Ada\tLovelace\u2029 ', () => 'timestamp'), {
    ...preferences, courseLevel: 'SL', examSession: '', createdAt: 'timestamp', updatedAt: 'timestamp',
  });
  assert.equal(buildInitialProfileData(null, serverTimestamp).displayName, 'Student');
  assert.equal(buildInitialProfileData('\n\t ', serverTimestamp).displayName, 'Student');
  const prefix = 'x'.repeat(59);
  assert.equal(buildInitialProfileData(`${prefix}😀`, serverTimestamp).displayName, prefix);
  assert.equal(buildInitialProfileData(`${prefix} y`, serverTimestamp).displayName, prefix);
});

test('creates a missing profile but returns existing data without another write', async () => {
  const { store, writes } = fixture();
  assert.equal(await store.getProfile('ada'), null);
  const profile = await store.getOrCreateProfile('ada', 'Ada');
  assert.equal(profile.displayName, 'Ada');
  assert.equal(profile.courseLevel, 'SL');
  assert.equal(typeof profile.createdAt, 'symbol');
  assert.equal(typeof profile.updatedAt, 'symbol');
  assert.deepEqual(await store.getOrCreateProfile('ada', 'Another Google name'), profile);
  assert.deepEqual(writes, [['create', profile]]);
});

test('returns the concurrent creation winner without overwriting it', async () => {
  const winner = { ...preferences, createdAt: 'first', updatedAt: 'first' };
  const { store, writes } = fixture(null, winner);
  assert.deepEqual(await store.getOrCreateProfile('ada', 'Ada'), winner);
  assert.deepEqual(writes, []);
});

test('updates editable fields and updatedAt only, and rejects invalid edits before writing', async () => {
  const { store, writes } = fixture({ ...preferences, createdAt: 'first', updatedAt: 'first' });
  await assert.rejects(store.updateProfile('ada', { ...preferences, courseLevel: 'invalid' }));
  assert.deepEqual(writes, []);
  const edited = await store.updateProfile('ada', { ...preferences, courseLevel: 'SL', createdAt: 'forged', photoURL: 'private' });
  assert.deepEqual(edited, { ...preferences, courseLevel: 'SL' });
  const profile = await store.getProfile('ada');
  const updates = { ...edited, updatedAt: profile.updatedAt };
  assert.deepEqual(profile, { ...updates, createdAt: 'first' });
  assert.equal(typeof profile.updatedAt, 'symbol');
  assert.deepEqual(writes, [['update', updates]]);
});

test('only an explicit save can create a missing profile during update', async () => {
  const { store, writes } = fixture();
  await assert.rejects(store.updateProfile('ada', preferences));
  assert.equal(writes.length, 0);
  assert.deepEqual(await store.updateProfile('ada', preferences, { createIfMissing: true }), preferences);
  const profile = await store.getProfile('ada');
  assert.deepEqual(profile, { ...preferences, createdAt: profile.createdAt, updatedAt: profile.updatedAt });
  assert.equal(typeof profile.createdAt, 'symbol');
  assert.equal(typeof profile.updatedAt, 'symbol');
  assert.deepEqual(writes, [['create', profile]]);
});

test('deletes only the requested profile', async () => {
  const { store, writes } = fixture(preferences);
  await store.deleteProfile('ada');
  assert.equal(await store.getProfile('ada'), null);
  assert.deepEqual(writes, [['delete', 'users/ada']]);
});
