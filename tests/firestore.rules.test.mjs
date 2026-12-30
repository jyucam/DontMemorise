import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { after, before, beforeEach, test } from 'node:test';
import { assertFails, assertSucceeds, initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { collection, deleteDoc, deleteField, doc, getDoc, getDocs, serverTimestamp, setDoc, Timestamp, updateDoc } from 'firebase/firestore';

let env;
let owner;
let stranger;
let anonymous;
const fixedTime = Timestamp.fromMillis(1);
const profileRef = (db, uid = 'ada') => doc(db, 'users', uid);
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
  for (const path of ['other/ada', 'users/ada/private/data']) {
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
