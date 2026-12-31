import type { StoreSdk, StoreTransaction } from './firestore-types.ts';
import type { CourseLevel } from './syllabus.ts';

export const VALID_COURSE_LEVELS = Object.freeze(['SL', 'HL'] as const);

export interface ProfileInput {
  displayName: unknown;
  courseLevel: unknown;
  examSession?: unknown;
}

export interface ProfilePreferences {
  displayName: string;
  courseLevel: CourseLevel;
  examSession: string;
}

export interface ProfileDocument extends ProfilePreferences {
  createdAt: unknown;
  updatedAt: unknown;
}

export interface ProfileSdk<Db, Ref> extends Omit<StoreSdk<Db, Ref, StoreTransaction<Ref> & {
  update(ref: Ref, data: Record<string, unknown>): void;
}>, 'deleteDoc'> {
  updateDoc(ref: Ref, data: Record<string, unknown>): Promise<void>;
}
const forbiddenText = /[\p{Cc}\p{Zl}\p{Zp}]/u;

export class ProfileInputError extends Error {}

export function validateProfileInput({ displayName, courseLevel, examSession = '' }: ProfileInput): ProfilePreferences {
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
  if (!VALID_COURSE_LEVELS.some(level => level === courseLevel)) {
    throw new ProfileInputError('Choose SL or HL.');
  }
  return { displayName: name, courseLevel: courseLevel as CourseLevel, examSession: exam };
}

export function buildInitialProfileData<Timestamp>(googleDisplayName: unknown, serverTimestamp: () => Timestamp) {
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
    courseLevel: 'SL' as const,
    examSession: '',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
}

export function createProfileStore<Db, Ref>({ db, firestoreSdk }: { db: Db; firestoreSdk: ProfileSdk<Db, Ref> }) {
  const { doc, getDoc, runTransaction, updateDoc, serverTimestamp } = firestoreSdk;
  const ref = (uid: string) => doc(db, 'users', uid);

  async function getProfile(uid: string): Promise<ProfileDocument | null> {
    const snapshot = await getDoc(ref(uid));
    return snapshot.exists() ? snapshot.data() as ProfileDocument : null;
  }

  async function getOrCreateProfile(uid: string, googleDisplayName: unknown): Promise<ProfileDocument | null> {
    const profileRef = ref(uid);
    // Run in a transaction so a competing tab can win without its profile being overwritten.
    const existing = await runTransaction(db, async transaction => {
      const snapshot = await transaction.get(profileRef);
      if (snapshot.exists()) return snapshot.data() as ProfileDocument;
      transaction.set(profileRef, buildInitialProfileData(googleDisplayName, serverTimestamp));
      return null;
    });
    return existing ?? getProfile(uid);
  }

  async function updateProfile(uid: string, input: ProfileInput, { createIfMissing = false } = {}) {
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

  return { getProfile, getOrCreateProfile, updateProfile };
}
