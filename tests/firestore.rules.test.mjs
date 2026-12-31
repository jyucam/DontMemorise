import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { after, before, beforeEach, test } from 'node:test';
import { assertFails, assertSucceeds, initializeTestEnvironment } from '@firebase/rules-unit-testing';
import * as firestoreSdk from 'firebase/firestore';
import { createStudyStore } from '../src/lib/study-store.ts';

const { collection, deleteDoc, deleteField, doc, getDoc, getDocs, serverTimestamp, setDoc, Timestamp, updateDoc, writeBatch } = firestoreSdk;
let env;
let owner;
let stranger;
let anonymous;
const fixedTime = Timestamp.fromMillis(1);
const profileRef = (db, uid = 'ada') => doc(db, 'users', uid);
const statsRef = (db, uid = 'ada') => doc(db, 'users', uid, 'stats', 'summary');
const validStats = () => ({
  schemaVersion: 1, bestDailyStreak: 1, bestWeeklyStreak: 0,
  totals: { reviewed: 1, gotIt: 1, shaky: 0, again: 0, equations: 1, definitions: 0 },
  topics: {}, daily: {}, updatedAt: serverTimestamp(),
});
const validProfile = () => ({
  displayName: 'Ada Lovelace',
  courseLevel: 'HL',
  examSession: '',
  createdAt: serverTimestamp(),
  updatedAt: serverTimestamp(),
});

before(async () => {
  env = await initializeTestEnvironment({
    projectId: process.env.GCLOUD_PROJECT || 'demo-dontmemorise',
    firestore: { rules: await readFile(new URL('../firestore.rules', import.meta.url), 'utf8') },
  });
  owner = env.authenticatedContext('ada').firestore();
  stranger = env.authenticatedContext('grace').firestore();
  anonymous = env.unauthenticatedContext().firestore();
});
beforeEach(() => env.clearFirestore());
after(() => env?.cleanup());

test('owner can create, get, update, and delete a valid profile', async () => {
  const ref = profileRef(owner);
  assert.equal((await assertSucceeds(getDoc(ref))).exists(), false);
  await assertSucceeds(setDoc(ref, validProfile()));
  const created = (await assertSucceeds(getDoc(ref))).data();
  assert.deepEqual(Object.keys(created).sort(), Object.keys(validProfile()).sort());
  assert.equal(created.courseLevel, 'HL');
  assert.equal(created.examSession, '');
  assert.ok(created.createdAt.isEqual(created.updatedAt));
  await assertSucceeds(updateDoc(ref, {
    displayName: 'é'.repeat(60), courseLevel: 'SL', examSession: 'x'.repeat(20), updatedAt: serverTimestamp(),
  }));
  const updated = (await assertSucceeds(getDoc(ref))).data();
  assert.ok(updated.createdAt.isEqual(created.createdAt));
  assert.ok(updated.updatedAt.toMillis() >= created.updatedAt.toMillis());
  assert.equal(updated.displayName, 'é'.repeat(60));
  assert.equal(updated.courseLevel, 'SL');
  assert.equal(updated.examSession, 'x'.repeat(20));
  await assertSucceeds(deleteDoc(ref));
  assert.equal((await assertSucceeds(getDoc(ref))).exists(), false);
  await assertSucceeds(deleteDoc(ref));
});

test('unauthenticated and cross-user access cannot get, create, update, or delete profiles', async () => {
  for (const db of [anonymous, stranger]) await assertFails(setDoc(profileRef(db), validProfile()));
  await assertSucceeds(setDoc(profileRef(owner), validProfile()));
  for (const db of [anonymous, stranger]) {
    const ref = profileRef(db);
    await assertFails(getDoc(ref));
    await assertFails(updateDoc(ref, { courseLevel: 'SL', updatedAt: serverTimestamp() }));
    await assertFails(deleteDoc(ref));
  }
});

test('no one can list the users collection, including the profile owner', async () => {
  await assertSucceeds(setDoc(profileRef(owner), validProfile()));
  for (const db of [owner, stranger, anonymous]) await assertFails(getDocs(collection(db, 'users')));
});

test('profiles require exactly the five allowed keys on creation and update', async () => {
  const ref = profileRef(owner);
  for (const key of Object.keys(validProfile())) {
    const missing = validProfile();
    delete missing[key];
    await assertFails(setDoc(ref, missing));
  }
  for (const key of ['email', 'photoURL', 'admin']) await assertFails(setDoc(ref, { ...validProfile(), [key]: 'extra' }));
  await assertSucceeds(setDoc(ref, validProfile()));
  for (const key of Object.keys(validProfile())) {
    await assertFails(updateDoc(ref, { updatedAt: serverTimestamp(), [key]: deleteField() }));
  }
  for (const key of ['email', 'photoURL', 'admin']) {
    await assertFails(updateDoc(ref, { updatedAt: serverTimestamp(), [key]: 'extra' }));
  }
});

const invalidValues = {
  displayName: [null, 42, '', ' ', ' Ada', 'Ada ', 'A\u0000da', 'A\tB', 'A\nB', 'A\u0085B', 'A\u2028B', 'A\u2029B', 'x'.repeat(61)],
  examSession: [null, 42, ' ', ' May', 'May ', 'May\u0000', 'May\t2027', 'May\n2027', 'May\u0085x', 'May\u2028x', 'May\u2029x', 'x'.repeat(21)],
  courseLevel: ['sl', 'HL ', 'all', 1, null],
};

test('rejects invalid types, levels, whitespace, controls, separators, and lengths on create and update', async () => {
  const ref = profileRef(owner);
  for (const [field, values] of Object.entries(invalidValues)) {
    for (const value of values) await assertFails(setDoc(ref, { ...validProfile(), [field]: value }));
  }
  await assertSucceeds(setDoc(ref, validProfile()));
  for (const [field, values] of Object.entries(invalidValues)) {
    for (const value of values) await assertFails(updateDoc(ref, { [field]: value, updatedAt: serverTimestamp() }));
  }
});

test('requires request-time timestamps and prevents changing createdAt on update', async () => {
  const ref = profileRef(owner);
  for (const field of ['createdAt', 'updatedAt']) {
    for (const forged of [fixedTime, null, 'timestamp']) {
      await assertFails(setDoc(ref, { ...validProfile(), [field]: forged }));
    }
  }
  await assertSucceeds(setDoc(ref, validProfile()));
  await assertFails(updateDoc(ref, { displayName: 'New Name' }));
  await assertFails(updateDoc(ref, { displayName: 'New Name', updatedAt: fixedTime }));
  for (const createdAt of [fixedTime, serverTimestamp(), 'timestamp']) {
    await assertFails(updateDoc(ref, { createdAt, updatedAt: serverTimestamp() }));
  }
});

test('other collections and subcollections are denied by default', async () => {
  for (const path of ['other/ada', 'users/ada/private/data', 'users/ada/stats/arbitrary']) {
    await env.withSecurityRulesDisabled(async context => {
      await setDoc(doc(context.firestore(), path), { value: 'private' });
    });
    const ref = doc(owner, path);
    await assertFails(getDoc(ref));
    await assertFails(getDocs(ref.parent));
    await assertFails(setDoc(doc(ref.parent, 'new'), validProfile()));
    await assertFails(updateDoc(ref, { value: 'modified' }));
    await assertFails(deleteDoc(ref));
  }
});

test('owner can get, create, update and reset the summary without affecting the profile', async () => {
  const profile = profileRef(owner);
  const stats = statsRef(owner);
  await assertSucceeds(setDoc(profile, validProfile()));
  assert.equal((await assertSucceeds(getDoc(stats))).exists(), false);
  await assertSucceeds(setDoc(stats, validStats()));
  const data = (await assertSucceeds(getDoc(stats))).data();
  assert.equal(data.totals.reviewed, 1);
  assert.equal(data.schemaVersion, 1);
  await assertSucceeds(updateDoc(stats, { topics: { C4: {} }, bestDailyStreak: 2, updatedAt: serverTimestamp() }));
  assert.equal((await assertSucceeds(getDoc(stats))).data().bestDailyStreak, 2);
  await assertSucceeds(deleteDoc(stats));
  assert.equal((await assertSucceeds(getDoc(stats))).exists(), false);
  assert.equal((await assertSucceeds(getDoc(profile))).exists(), true);
});

test('study-store transactions from separate clients merge ratings under the deployed rules', async () => {
  await assertSucceeds(setDoc(profileRef(owner), validProfile()));
  const first = createStudyStore({ db: owner, firestoreSdk });
  const second = createStudyStore({ db: env.authenticatedContext('ada').firestore(), firestoreSdk });
  const attempt = { dateKey: '2026-05-20', topicCode: 'C4', mode: 'definitions', rating: 1 };
  await Promise.all([first.recordAttempt('ada', attempt), second.recordAttempt('ada', { ...attempt, rating: 2 })]);
  const summary = await first.getStudySummary('ada');
  assert.deepEqual(summary.totals, { reviewed: 2, gotIt: 1, shaky: 1, again: 0, equations: 0, definitions: 2 });
  assert.deepEqual([...summary.topics.C4.recent].sort(), [1, 2]);
  assert.equal(summary.daily['2026-05-20'].reviewed, 2);
});

test('stats require a parent profile after the write, including when both documents are created together', async () => {
  const stats = statsRef(owner);
  const profile = profileRef(owner);
  await assertFails(setDoc(stats, validStats()));
  await env.withSecurityRulesDisabled(async context => {
    await setDoc(statsRef(context.firestore()), { ...validStats(), updatedAt: fixedTime });
  });
  await assertFails(updateDoc(stats, { bestDailyStreak: 2, updatedAt: serverTimestamp() }));
  await assertSucceeds(deleteDoc(stats));
  const batch = writeBatch(owner);
  batch.set(profile, validProfile());
  batch.set(stats, validStats());
  await assertSucceeds(batch.commit());
  const invalid = writeBatch(owner);
  invalid.delete(profile);
  invalid.update(stats, { bestDailyStreak: 2, updatedAt: serverTimestamp() });
  await assertFails(invalid.commit());
});

test('profile-only delete cannot orphan stats; atomic owner deletion works with or without stats', async () => {
  const profile = profileRef(owner);
  const stats = statsRef(owner);
  await assertSucceeds(setDoc(profile, validProfile()));
  await assertSucceeds(setDoc(stats, validStats()));
  await assertFails(deleteDoc(profile));
  assert.equal((await assertSucceeds(getDoc(profile))).exists(), true);
  const removeBoth = db => {
    const batch = writeBatch(db);
    batch.delete(statsRef(db));
    batch.delete(profileRef(db));
    return batch.commit();
  };
  await assertFails(removeBoth(stranger));
  await assertSucceeds(removeBoth(owner));
  assert.equal((await assertSucceeds(getDoc(profile))).exists(), false);
  assert.equal((await assertSucceeds(getDoc(stats))).exists(), false);
  await assertSucceeds(setDoc(profile, validProfile()));
  await assertSucceeds(removeBoth(owner));
});

test('stats reject non-owners and no one can list the stats collection', async () => {
  await assertSucceeds(setDoc(profileRef(owner), validProfile()));
  for (const db of [anonymous, stranger]) await assertFails(setDoc(statsRef(db), validStats()));
  await assertSucceeds(setDoc(statsRef(owner), validStats()));
  for (const db of [anonymous, stranger]) {
    const ref = statsRef(db);
    await assertFails(getDoc(ref));
    await assertFails(updateDoc(ref, { bestDailyStreak: 2, updatedAt: serverTimestamp() }));
    await assertFails(deleteDoc(ref));
  }
  for (const db of [anonymous, stranger, owner]) await assertFails(getDocs(collection(db, 'users', 'ada', 'stats')));
});

test('stats require exactly the allowed fields, version, maps, bounds and request-time timestamp', async () => {
  await assertSucceeds(setDoc(profileRef(owner), validProfile()));
  const ref = statsRef(owner);
  for (const key of Object.keys(validStats())) {
    const missing = validStats();
    delete missing[key];
    await assertFails(setDoc(ref, missing));
  }
  const daily = Object.fromEntries(Array.from({ length: 181 }, (_, i) => [
    new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10), validStats().totals,
  ]));
  const invalid = [
    { extra: 'unexpected' }, { schemaVersion: 2 }, { schemaVersion: '1' }, { bestDailyStreak: -1 }, { bestDailyStreak: 10001 },
    { bestWeeklyStreak: 2001 }, { bestWeeklyStreak: 0.5 }, { topics: [] }, { topics: { D5: {} } }, { daily: [] },
    { daily }, { updatedAt: fixedTime },
  ];
  for (const change of invalid) await assertFails(setDoc(ref, { ...validStats(), ...change }));
  const { '2026-01-01': firstDay, ...boundedDaily } = daily;
  await assertSucceeds(setDoc(ref, { ...validStats(), daily: boundedDaily, bestDailyStreak: 10000, bestWeeklyStreak: 2000 }));
  for (const change of invalid) {
    await assertFails(updateDoc(ref, { updatedAt: serverTimestamp(), ...change }));
  }
});

test('review totals must have six integer counters in range and both sums must match reviewed', async () => {
  await assertSucceeds(setDoc(profileRef(owner), validProfile()));
  const ref = statsRef(owner);
  const totals = validStats().totals;
  const { shaky, ...missing } = totals;
  const invalid = [missing, { ...totals, other: 0 }, { ...totals, shaky: -1 }, { ...totals, equations: 0.5 },
    { ...totals, gotIt: 0 }, { ...totals, gotIt: 2 }, { ...totals, definitions: 1 }, { ...totals, reviewed: '1' },
    { ...totals, reviewed: 1000001, gotIt: 1000001, equations: 1000001 }];
  for (const values of invalid) await assertFails(setDoc(ref, { ...validStats(), totals: values }));
  await assertSucceeds(setDoc(ref, { ...validStats(), totals: { ...totals, reviewed: 1000000, gotIt: 1000000, equations: 1000000 } }));
  for (const values of invalid) await assertFails(updateDoc(ref, { totals: values, updatedAt: serverTimestamp() }));
});
