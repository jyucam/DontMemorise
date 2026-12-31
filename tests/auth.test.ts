import { expect, test, vi } from 'vitest';
import { deleteAccount, getSession, initAuth, onSession } from '../src/lib/auth.ts';
import { loadFirebaseServices } from '../src/lib/firebase-app.ts';
import type { ActiveFirebaseServices } from '../src/lib/firebase-app.ts';

vi.mock('../src/lib/firebase-app.ts', () => ({ loadFirebaseServices: vi.fn() }));

test('starts reauthentication in the current gesture and reports whether deletion completed', async () => {
  expect(await deleteAccount()).toBe(false);

  const user = { uid: 'ada', displayName: 'Ada', email: null, photoURL: null };
  const profile = { displayName: 'Ada', courseLevel: 'SL', examSession: '' };
  const events: string[] = [];
  const reauthenticateWithPopup = vi.fn(async () => {
    events.push('popup');
    return { user };
  });
  const deleteUser = vi.fn(async () => {
    events.push('delete user');
  }).mockImplementationOnce(async () => {
    events.push('delete user');
    throw { code: 'auth/network-request-failed' };
  });
  const writeBatch = vi.fn(() => {
    const paths: string[] = [];
    return {
      delete(path: string) { paths.push(path); },
      async commit() {
        expect(paths).toEqual(['users/ada/stats/summary', 'users/ada']);
        events.push('commit batch');
      },
    };
  });
  const services = {
    mode: 'emulator', auth: { currentUser: user }, db: {},
    authSdk: {
      GoogleAuthProvider: class { setCustomParameters() {} },
      onAuthStateChanged(_auth: unknown, listener: (value: typeof user) => void) { listener(user); },
      reauthenticateWithPopup, deleteUser,
    },
    firestoreSdk: {
      doc(_db: unknown, ...path: string[]) { return path.join('/'); },
      async getDoc() { return { exists: () => true, data: () => profile }; },
      writeBatch,
    },
  };
  vi.mocked(loadFirebaseServices).mockResolvedValue(services as unknown as ActiveFirebaseServices);
  const listener = vi.fn();
  const unsubscribe = onSession(listener);
  await initAuth();
  expect(getSession().profile).toEqual(profile);
  expect(listener).toHaveBeenLastCalledWith(getSession());
  unsubscribe();
  listener.mockClear();

  const first = deleteAccount();
  expect(events).toEqual(['popup']);
  expect(await first).toBe(false);
  expect(events).toEqual(['popup', 'commit batch', 'delete user']);
  expect(getSession()).toMatchObject({
    profile: null, deletionIncomplete: true, error: { operation: 'delete', message: /sign-in account remains/ },
  });

  expect(await deleteAccount()).toBe(true);
  expect(events).toEqual(['popup', 'commit batch', 'delete user', 'popup', 'commit batch', 'delete user']);
  expect(writeBatch).toHaveBeenCalledTimes(2);
  expect(listener).not.toHaveBeenCalled();
});
