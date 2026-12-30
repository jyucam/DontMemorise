import { loadFirebaseServices } from './firebase-app.js';
import { createProfileStore, ProfileInputError } from './profile-store.js';
import { createEmptySummary, StudySummaryError } from './study-stats.js';
import { createStudyStore } from './study-store.js';

let services;
let store;
let studyStore;
let provider;
let initialization;
let sessionGeneration = 0;
let skipAutoProvisionUid = null;
let deletedProfileUid = null;
let session = {
  status: 'loading', user: null, profile: null, profileLoading: false,
  profileError: '', deletionIncomplete: false, busy: null, error: null,
};

export function getSession() {
  return session;
}

export function onSession(listener) {
  const handle = event => listener(event.detail);
  document.addEventListener('dm:session', handle);
  listener(session);
  return () => document.removeEventListener('dm:session', handle);
}

function publish(changes) {
  session = { ...session, ...changes };
  window.__dmSession = session;
  document.dispatchEvent(new CustomEvent('dm:session', { detail: session }));
}

function isCurrent(uid) {
  return (services.auth.currentUser?.uid ?? null) === uid;
}

async function syncUser(user, isNewUser = false) {
  const uid = user?.uid ?? null;
  if (!isCurrent(uid)) return;
  const previousUid = session.user?.uid;
  if (previousUid && previousUid !== uid) studyStore.cancelPending(previousUid);
  const generation = ++sessionGeneration;
  const deletionIncomplete = !!user && deletedProfileUid === uid;
  publish({
    status: user ? 'signed-in' : 'signed-out',
    user: user && { uid, displayName: user.displayName, email: user.email, photoURL: user.photoURL },
    profile: null, profileLoading: !!user && !deletionIncomplete, profileError: '', deletionIncomplete, error: null,
  });
  if (!user || deletionIncomplete) return;

  try {
    // An existing Auth account may be missing its profile after a partial deletion, even in a new tab.
    const profile = isNewUser && skipAutoProvisionUid !== uid
      ? await store.getOrCreateProfile(uid, user.displayName)
      : await store.getProfile(uid);
    if (generation === sessionGeneration && isCurrent(uid)) {
      const { displayName, courseLevel, examSession } = profile ?? {};
      publish({ profile: profile && { displayName, courseLevel, examSession }, profileLoading: false });
    }
  } catch (error) {
    if (generation === sessionGeneration && isCurrent(uid)) {
      publish({ profileLoading: false, profileError: mapAuthError(error, 'Unable to load your profile. Reload the page to try again.') });
    }
  }
}

export function initAuth() {
  initialization ??= loadFirebaseServices().then(loaded => {
    if (loaded.mode === 'disabled') {
      publish({ status: 'disabled' });
      return;
    }
    services = loaded;
    store = createProfileStore(services);
    studyStore = createStudyStore(services);
    provider = new services.authSdk.GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });
    services.authSdk.onAuthStateChanged(services.auth, user => {
      if (session.status === 'loading' || (session.user?.uid ?? null) !== (user?.uid ?? null)) void syncUser(user);
    });
  }).catch(error => {
    console.error('Unable to initialize sign-in:', error);
    publish({ status: 'disabled', error: { message: 'Sign-in could not load. Reload the page to try again.' } });
  });
  return initialization;
}

export function mapAuthError(error, fallback = 'Something went wrong. Please try again.') {
  if (error instanceof ProfileInputError || error instanceof StudySummaryError) return error.message;
  switch (error?.code) {
    case 'auth/popup-blocked': return 'Your browser blocked the sign-in window. Allow pop-ups for this site and try again.';
    case 'auth/popup-closed-by-user': return 'The sign-in window was closed. Try again when you’re ready.';
    case 'auth/cancelled-popup-request': return 'The sign-in window was cancelled. Please try again.';
    case 'auth/network-request-failed':
    case 'unavailable': return 'Could not connect. Check your internet connection and try again.';
    case 'auth/unauthorized-domain': return 'Google sign-in is not configured for this site.';
    case 'auth/user-mismatch': return 'Choose the Google account you’re currently signed in with.';
    case 'auth/requires-recent-login': return 'Confirm your Google account again to continue.';
    case 'permission-denied': return 'The database did not allow this request. Try signing out and back in.';
    default: return fallback;
  }
}

async function runOperation(operation, uid, action, fallback) {
  publish({ busy: operation, error: null });
  try {
    await action();
    return true;
  } catch (error) {
    if (error?.code === 'auth/unauthorized-domain') {
      console.error(`Firebase Auth: add "${window.location.hostname}" to Authentication -> Settings -> Authorized domains.`);
    }
    if (operation === 'sign-in' && ['auth/popup-closed-by-user', 'auth/cancelled-popup-request'].includes(error?.code)) {
      return false;
    }
    if (isCurrent(uid) && (session.user?.uid ?? null) === uid) {
      const message = operation === 'delete' && session.deletionIncomplete
        ? `Your profile and study statistics were deleted, but your sign-in account remains. ${mapAuthError(error, 'Confirm deletion again to finish.')}`
        : mapAuthError(error, fallback);
      publish({ error: { operation, message } });
    }
    return false;
  } finally {
    publish({ busy: null });
  }
}

export function signIn() {
  if (session.status !== 'signed-out' || session.busy || !isCurrent(null)) return;
  return runOperation('sign-in', null, async () => {
    const credential = await services.authSdk.signInWithPopup(services.auth, provider);
    if (isCurrent(credential.user.uid) && services.authSdk.getAdditionalUserInfo(credential)?.isNewUser) {
      await syncUser(credential.user, true);
    }
  }, 'Unable to sign in. Please try again.');
}

export function signOutUser() {
  const uid = session.user?.uid;
  if (!uid || session.busy || !isCurrent(uid)) return;
  studyStore.cancelPending(uid);
  return runOperation('sign-out', uid, () => services.authSdk.signOut(services.auth), 'Unable to sign out. Please try again.');
}

export function saveProfile(input) {
  const uid = session.user?.uid;
  if (!uid || session.busy || session.profileLoading || session.profileError || session.deletionIncomplete || !isCurrent(uid)) return;
  const generation = sessionGeneration;
  const createIfMissing = !session.profile;
  return runOperation('save', uid, async () => {
    const profile = await store.updateProfile(uid, input, { createIfMissing });
    if (generation === sessionGeneration && isCurrent(uid)) publish({ profile });
  }, 'Unable to save your profile. Please try again.');
}

export function deleteAccount() {
  const originalUser = services?.auth.currentUser;
  const capturedUid = originalUser?.uid;
  if (!capturedUid || session.user?.uid !== capturedUid || session.busy || session.profileLoading) return;
  skipAutoProvisionUid = capturedUid;

  return runOperation('delete', capturedUid, async () => {
    // Call the popup before yielding so this still runs in the confirmation click gesture.
    const credential = await services.authSdk.reauthenticateWithPopup(originalUser, provider);
    if (credential.user.uid !== capturedUid || !isCurrent(capturedUid)) {
      throw new ProfileInputError('The active account changed. No profile or study statistics were deleted.');
    }

    studyStore.cancelPending(capturedUid);
    const { db, firestoreSdk } = services;
    const batch = firestoreSdk.writeBatch(db);
    batch.delete(firestoreSdk.doc(db, 'users', capturedUid, 'stats', 'summary'));
    batch.delete(firestoreSdk.doc(db, 'users', capturedUid));
    await batch.commit();
    deletedProfileUid = capturedUid;
    if (!isCurrent(capturedUid)) throw new Error('The active account changed after profile and study statistics deletion.');
    ++sessionGeneration;
    publish({ profile: null, profileError: '', deletionIncomplete: true });
    await services.authSdk.deleteUser(originalUser);
    window.location.replace('./');
  }, 'Unable to delete your account. Please try again.').finally(() => {
    if (deletedProfileUid !== capturedUid) skipAutoProvisionUid = null;
  });
}

function isStudySession(uid, generation) {
  return sessionGeneration === generation && session.user?.uid === uid && isCurrent(uid);
}

function canWriteStudy(uid, generation) {
  return isStudySession(uid, generation) && !!session.profile && !session.deletionIncomplete
    && session.busy !== 'delete' && session.busy !== 'sign-out';
}

export async function loadStudySummary() {
  const uid = session.user?.uid;
  const generation = sessionGeneration;
  if (!uid || !isStudySession(uid, generation)) return null;
  try {
    const summary = await studyStore.getStudySummary(uid);
    return isStudySession(uid, generation) ? summary : null;
  } catch (error) {
    if (!isStudySession(uid, generation)) return null;
    throw error;
  }
}

export async function recordStudyAttempt(attempt) {
  const uid = session.user?.uid;
  if (!uid) return { saved: false, reason: 'guest' };
  if (!session.profile || session.deletionIncomplete) return { saved: false, reason: 'no-profile' };
  const generation = sessionGeneration;
  const isStillValid = () => canWriteStudy(uid, generation);
  try {
    const summary = await studyStore.recordAttempt(uid, attempt, { isStillValid });
    if (summary && isStudySession(uid, generation)) return { saved: true, summary };
    return { saved: false, reason: 'error', message: 'The study session changed before the rating could be confirmed.' };
  } catch (error) {
    return { saved: false, reason: 'error', message: mapAuthError(error, 'Unable to save this rating to your dashboard.') };
  }
}

export async function resetStudyStats() {
  const uid = session.user?.uid;
  const generation = sessionGeneration;
  if (!uid || !canWriteStudy(uid, generation)) return { ok: false, message: 'A signed-in account with a profile is required.' };
  try {
    // The store cancels queued ratings before it queues the delete.
    const reset = await studyStore.resetStudySummary(uid);
    if (reset && isStudySession(uid, generation)) return { ok: true, summary: createEmptySummary() };
    return { ok: false, message: 'The study session changed before the reset could be confirmed.' };
  } catch (error) {
    return { ok: false, message: mapAuthError(error, 'Unable to reset your study statistics. Please try again.') };
  }
}
