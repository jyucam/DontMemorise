import assert from 'node:assert/strict';
import { test } from 'vitest';
import type { StoreSdk } from '../src/lib/firestore-types.ts';
import { applyStudyAttempt, createEmptySummary, StudySummaryError } from '../src/lib/study-stats.ts';
import type { StudyAttempt } from '../src/lib/study-stats.ts';
import { createStudyStore } from '../src/lib/study-store.ts';

const attempt: StudyAttempt = { dateKey: '2026-05-20', topicCode: 'A1', mode: 'equations', rating: 2 };
const adaRef = 'users/ada/stats/summary';
const graceRef = 'users/grace/stats/summary';
const serverTime = Symbol('server timestamp');

type Write = [ref: string, data: Record<string, unknown>];

function fixture() {
  const db = {};
  const documents = new Map<string, unknown>();
  const events: ['read' | 'write' | 'delete', string][] = [];
  const hooks: {
    beforeRead?: (ref: string) => void | Promise<void>;
    retry?: (...write: Write) => void;
    beforeCommit?: (...write: Write) => Promise<void>;
  } = {};
  const snapshot = (ref: string) => ({ exists: () => documents.has(ref), data: () => documents.get(ref) });
  const sdk: StoreSdk<typeof db, string> = {
    doc(database, ...parts) { assert.equal(database, db); return parts.join('/'); },
    async getDoc(ref) { return snapshot(ref); },
    serverTimestamp() { return serverTime; },
    async runTransaction(database, callback) {
      assert.equal(database, db);
      async function run() {
        const pending: { write?: Write } = {};
        const result = await callback({
          async get(ref) {
            events.push(['read', ref]);
            const current = snapshot(ref);
            const pause = hooks.beforeRead?.(ref);
            if (pause) await pause;
            return current;
          },
          set(ref, data) { pending.write = [ref, data]; },
        });
        return { result, write: pending.write };
      }
      let tx = await run();
      if (tx.write && hooks.retry) {
        hooks.retry(...tx.write);
        tx = await run();
      }
      if (tx.write) {
        const pause = hooks.beforeCommit?.(...tx.write);
        if (pause) await pause;
        documents.set(...tx.write);
        events.push(['write', tx.write[0]]);
      }
      return tx.result;
    },
    async deleteDoc(ref) { events.push(['delete', ref]); documents.delete(ref); },
  };
  return { store: createStudyStore({ db, firestoreSdk: sdk }), documents, events, hooks };
}

test('reads a normalized summary and writes one complete, timestamped document per attempt', async () => {
  const { store, documents } = fixture();
  assert.equal(store.summaryRef('ada'), adaRef);
  assert.deepEqual(await store.getStudySummary('ada'), createEmptySummary());
  const summary = await store.recordAttempt('ada', attempt);
  assert.deepEqual(summary, applyStudyAttempt(createEmptySummary(), attempt));
  assert.deepEqual(documents.get(adaRef), { ...summary, updatedAt: serverTime });
  assert.deepEqual(await store.getStudySummary('ada'), summary);
  assert.equal(await store.resetStudySummary('ada'), true);
  assert.deepEqual(await store.getStudySummary('ada'), createEmptySummary());
});

test('waits for a pending rating commit before reading the summary', async () => {
  const { store, hooks } = fixture();
  const committing = Promise.withResolvers<void>();
  const release = Promise.withResolvers<void>();
  hooks.beforeCommit = () => {
    committing.resolve();
    return release.promise;
  };

  const write = store.recordAttempt('ada', attempt);
  await committing.promise;
  const read = store.getStudySummary('ada');
  release.resolve();

  assert.deepEqual(await read, applyStudyAttempt(createEmptySummary(), attempt));
  await write;
});

test('serializes a UID while letting a different UID proceed, and re-reads on transaction retry', async () => {
  const { store, documents, events, hooks } = fixture();
  const read = Promise.withResolvers<void>();
  const release = Promise.withResolvers<void>();
  hooks.beforeRead = ref => {
    if (ref === adaRef) {
      delete hooks.beforeRead;
      read.resolve();
      return release.promise;
    }
  };
  const first = store.recordAttempt('ada', attempt);
  const secondAttempt: StudyAttempt = { ...attempt, mode: 'definitions', rating: 0 };
  const second = store.recordAttempt('ada', secondAttempt);
  await read.promise;
  await store.recordAttempt('grace', attempt);
  assert.deepEqual(events, [['read', adaRef], ['read', graceRef], ['write', graceRef]]);
  const competing = { ...attempt, rating: 1 };
  hooks.retry = ref => {
    assert.equal(ref, adaRef);
    documents.set(ref, applyStudyAttempt(createEmptySummary(), competing));
    delete hooks.retry;
  };
  release.resolve();
  assert.deepEqual((await first)?.topics.A1?.recent, [1, 2]);
  const result = await second;
  assert.deepEqual(result, await store.getStudySummary('ada'));
  assert.deepEqual(result?.topics.A1?.recent, [1, 2, 0]);
  assert.deepEqual(events.slice(3), [['read', adaRef], ['write', adaRef], ['read', adaRef], ['write', adaRef]]);
});

test('sign-out cancels a suspended write and immediately settles unstarted jobs', { timeout: 1000 }, async () => {
  const { store, events, hooks } = fixture();
  const read = Promise.withResolvers<void>();
  const release = Promise.withResolvers<void>();
  hooks.beforeRead = () => { read.resolve(); return release.promise; };
  const running = store.recordAttempt('ada', attempt);
  const pending = store.recordAttempt('ada', attempt);
  await read.promise;
  store.cancelPending('ada');
  assert.equal(await pending, null);
  release.resolve();
  assert.equal(await running, null);
  assert.deepEqual(events, [['read', adaRef]]);
  assert.equal((await store.recordAttempt('ada', attempt))?.totals.reviewed, 1);
});

test('the session guard is checked before starting and again before applying an attempt', async () => {
  const { store, events, hooks } = fixture();
  assert.equal(await store.recordAttempt('ada', attempt, { isStillValid: () => false }), null);
  assert.deepEqual(events, []);
  let current = true;
  hooks.beforeRead = () => { current = false; };
  assert.equal(await store.recordAttempt('ada', attempt, { isStillValid: () => current }), null);
  assert.deepEqual(events, [['read', adaRef]]);
});

test('reset waits for a committing rating, cancels queued ones, and allows new ratings after reset', async () => {
  const { store, events, hooks } = fixture();
  const committing = Promise.withResolvers<void>();
  const release = Promise.withResolvers<void>();
  hooks.beforeCommit = () => {
    delete hooks.beforeCommit;
    committing.resolve();
    return release.promise;
  };
  const first = store.recordAttempt('ada', attempt);
  const canceled = store.recordAttempt('ada', attempt);
  await committing.promise;
  const reset = store.resetStudySummary('ada');
  const after = store.recordAttempt('ada', { ...attempt, rating: 1 });
  release.resolve();
  assert.equal((await first)?.totals.reviewed, 1);
  assert.equal(await canceled, null);
  assert.equal(await reset, true);
  assert.deepEqual((await after)?.topics.A1?.recent, [1]);
  assert.deepEqual(events, [['read', adaRef], ['write', adaRef], ['delete', adaRef], ['read', adaRef], ['write', adaRef]]);
});

test('unknown schemas reject both reads and writes without replacing the document or blocking reset', async () => {
  const { store, documents } = fixture();
  const future = { schemaVersion: 2, data: 'keep me' };
  documents.set(adaRef, future);
  await assert.rejects(store.getStudySummary('ada'), StudySummaryError);
  await assert.rejects(store.recordAttempt('ada', attempt), { name: 'StudySummaryError', message: 'Unsupported study statistics format.' });
  assert.deepEqual(documents.get(adaRef), future);
  assert.equal(await store.resetStudySummary('ada'), true);
  assert.equal(documents.has(adaRef), false);
});
