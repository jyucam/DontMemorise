import type { StoreSdk, StoreSnapshot } from './firestore-types.ts';
import { applyStudyAttempt, normalizeStudySummary } from './study-stats.ts';
import type { StudyAttempt, StudySummary } from './study-stats.ts';

interface UserQueue {
  epoch: number;
  tail: Promise<void>;
  waiting: Set<() => void>;
}

export function createStudyStore<Db, Ref>({ db, firestoreSdk }: { db: Db; firestoreSdk: StoreSdk<Db, Ref> }) {
  const { doc, getDoc, runTransaction, deleteDoc, serverTimestamp } = firestoreSdk;
  const queues = new Map<string, UserQueue>();
  const summaryRef = (uid: string) => doc(db, 'users', uid, 'stats', 'summary');
  const readSummary = (snapshot: StoreSnapshot) => normalizeStudySummary(snapshot.exists() ? snapshot.data() : null);

  function enqueue<T>(uid: string, canceledValue: T, operation: (isQueued: () => boolean) => Promise<T> | T) {
    let queue = queues.get(uid);
    if (!queue) {
      queue = { epoch: 0, tail: Promise.resolve(), waiting: new Set() };
      queues.set(uid, queue);
    }
    const current = queue;
    const epoch = current.epoch;
    const isQueued = () => epoch === current.epoch;
    let cancel!: () => void;
    const canceled = new Promise<T>(resolve => { cancel = () => resolve(canceledValue); });
    queue.waiting.add(cancel);
    const job = queue.tail.then(() => {
      current.waiting.delete(cancel);
      return isQueued() ? operation(isQueued) : canceledValue;
    });
    const finish = () => { if (current.tail === tail) queues.delete(uid); };
    const tail = queue.tail = job.then(finish, finish);
    return Promise.race([job, canceled]);
  }

  function cancelPending(uid: string) {
    const queue = queues.get(uid);
    if (!queue) return;
    queue.epoch++;
    for (const cancel of queue.waiting) cancel();
    queue.waiting.clear();
  }

  function recordAttempt(uid: string, { topicCode, mode, rating, dateKey }: StudyAttempt,
    { isStillValid = () => true }: { isStillValid?: () => boolean } = {}) {
    const attempt = { topicCode, mode, rating, dateKey };
    return enqueue<StudySummary | null>(uid, null, isQueued => {
      const canWrite = () => isQueued() && isStillValid();
      if (!canWrite()) return null;
      const ref = summaryRef(uid);
      return runTransaction(db, async transaction => {
        if (!canWrite()) return null;
        const snapshot = await transaction.get(ref);
        if (!canWrite()) return null;
        const summary = applyStudyAttempt(readSummary(snapshot), attempt);
        transaction.set(ref, { ...summary, updatedAt: serverTimestamp() });
        return summary;
      });
    });
  }

  function resetStudySummary(uid: string) {
    cancelPending(uid);
    return enqueue(uid, false, async () => {
      await deleteDoc(summaryRef(uid));
      return true;
    });
  }

  return {
    summaryRef, recordAttempt, resetStudySummary, cancelPending,
    async getStudySummary(uid: string) {
      while (queues.has(uid)) await queues.get(uid)!.tail;
      return readSummary(await getDoc(summaryRef(uid)));
    },
  };
}
