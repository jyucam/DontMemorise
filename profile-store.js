export const VALID_COURSE_LEVELS = Object.freeze(['SL', 'HL']);
const forbiddenText = /[\p{Cc}\p{Zl}\p{Zp}]/u;

export class ProfileInputError extends Error {}

export function isCleanText(value) {
  return typeof value === 'string' && value === value.trim() && !forbiddenText.test(value);
}

export function validateProfileInput({ displayName, courseLevel, examSession = '' }) {
  if (typeof displayName !== 'string' || forbiddenText.test(displayName)) {
    throw new ProfileInputError('Enter a display name of 1–60 characters without control characters or line breaks.');
  }
  const name = displayName.trim();
  if (!name || name.length > 60) {
    throw new ProfileInputError('Enter a display name of 1–60 characters without control characters or line breaks.');
  }
  if (typeof examSession !== 'string' || forbiddenText.test(examSession)) {
    throw new ProfileInputError('Enter an exam session of up to 20 characters without control characters or line breaks.');
  }
  const exam = examSession.trim();
  if (exam.length > 20) {
    throw new ProfileInputError('Enter an exam session of up to 20 characters without control characters or line breaks.');
  }
  if (!VALID_COURSE_LEVELS.includes(courseLevel)) {
    throw new ProfileInputError('Choose SL or HL.');
  }
  return { displayName: name, courseLevel, examSession: exam };
}

export function buildInitialProfileData(googleDisplayName, serverTimestamp) {
  const cleanName = typeof googleDisplayName === 'string'
    ? googleDisplayName.replace(/[\p{Cc}\p{Zl}\p{Zp}]/gu, ' ').trim()
    : '';
  let displayName = '';
  for (const character of cleanName) {
    if (displayName.length + character.length > 60) break;
    displayName += character;
  }
  return {
    displayName: displayName.trimEnd() || 'Student',
    courseLevel: 'SL',
    examSession: '',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
}

export function createProfileStore({ db, firestoreSdk }) {
  const { doc, getDoc, runTransaction, updateDoc, deleteDoc, serverTimestamp } = firestoreSdk;
  const ref = uid => doc(db, 'users', uid);

  async function getProfile(uid) {
    const snapshot = await getDoc(ref(uid));
    return snapshot.exists() ? snapshot.data() : null;
  }

  async function getOrCreateProfile(uid, googleDisplayName) {
    const profileRef = ref(uid);
    // Run in a transaction so a competing tab can win without its profile being overwritten.
    const existing = await runTransaction(db, async transaction => {
      const snapshot = await transaction.get(profileRef);
      if (snapshot.exists()) return snapshot.data();
      transaction.set(profileRef, buildInitialProfileData(googleDisplayName, serverTimestamp));
      return null;
    });
    return existing ?? getProfile(uid);
  }

  async function updateProfile(uid, input, { createIfMissing = false } = {}) {
    const profileRef = ref(uid);
    const preferences = validateProfileInput(input);
    const updates = { ...preferences, updatedAt: serverTimestamp() };
    if (createIfMissing) {
      await runTransaction(db, async transaction => {
        const snapshot = await transaction.get(profileRef);
        if (snapshot.exists()) transaction.update(profileRef, updates);
        else transaction.set(profileRef, { ...updates, createdAt: serverTimestamp() });
      });
    } else {
      await updateDoc(profileRef, updates);
    }
    return preferences;
  }

  function deleteProfile(uid) {
    return deleteDoc(ref(uid));
  }

  return { getProfile, getOrCreateProfile, updateProfile, deleteProfile };
}
