import { applyStudyAttempt, normalizeStudySummary } from './study-stats.js';

export function createStudyStore({ db, firestoreSdk }) {
  const { doc, getDoc, runTransaction, deleteDoc, serverTimestamp } = firestoreSdk;
  const queues = new Map();
  const summaryRef = uid => doc(db, 'users', uid, 'stats', 'summary');
  const readSummary = snapshot => normalizeStudySummary(snapshot.exists() ? snapshot.data() : null);

  function enqueue(uid, canceledValue, operation) {
    if (!queues.has(uid)) queues.set(uid, { epoch: 0, tail: Promise.resolve(), waiting: new Set() });
    const queue = queues.get(uid);
    const epoch = queue.epoch;
    const isQueued = () => epoch === queue.epoch;
    let cancel;
    const canceled = new Promise(resolve => { cancel = () => resolve(canceledValue); });
    queue.waiting.add(cancel);
    const job = queue.tail.then(() => {
      queue.waiting.delete(cancel);
      return isQueued() ? operation(isQueued) : canceledValue;
    });
    const finish = () => { if (queue.tail === tail) queues.delete(uid); };
    const tail = queue.tail = job.then(finish, finish);
    return Promise.race([job, canceled]);
  }

  function cancelPending(uid) {
    const queue = queues.get(uid);
    if (!queue) return;
    queue.epoch++;
    for (const cancel of queue.waiting) cancel();
    queue.waiting.clear();
  }

  function recordAttempt(uid, { topicCode, mode, rating, dateKey }, { isStillValid = () => true } = {}) {
    const attempt = { topicCode, mode, rating, dateKey };
    return enqueue(uid, null, isQueued => {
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

  function resetStudySummary(uid) {
    cancelPending(uid);
    return enqueue(uid, false, async () => {
      await deleteDoc(summaryRef(uid));
      return true;
    });
  }

  return {
    summaryRef, recordAttempt, resetStudySummary, cancelPending,
    async getStudySummary(uid) { return readSummary(await getDoc(summaryRef(uid))); },
  };
}
