import { firebaseConfig } from './firebase-config.js';

export const FIREBASE_SDK_VERSION = '12.19.0';
const requiredKeys = ['apiKey', 'authDomain', 'projectId', 'appId'];

export function hasLiveFirebaseConfig(config) {
  return requiredKeys.every(key => {
    const value = config?.[key];
    return typeof value === 'string' && value !== '' && value === value.trim() && !/^YOUR_/i.test(value);
  }) && !config.projectId.startsWith('demo-');
}

export function resolveFirebaseMode(config, locationLike, storageLike) {
  if (config?.mode === 'live') return hasLiveFirebaseConfig(config) ? 'live' : 'disabled';
  if (config?.mode !== 'emulator' || !['localhost', '127.0.0.1'].includes(locationLike?.hostname) ||
      typeof config.projectId !== 'string' || !config.projectId.startsWith('demo-')) {
    return 'disabled';
  }
  try {
    const storage = storageLike === undefined ? globalThis.localStorage : storageLike;
    return storage?.getItem('dm:emulators') === '1' ? 'emulator' : 'disabled';
  } catch {
    return 'disabled';
  }
}

export async function loadFirebaseServices({ config = firebaseConfig, locationLike = globalThis.location, storageLike } = {}) {
  const mode = resolveFirebaseMode(config, locationLike, storageLike);
  if (mode === 'disabled') return { mode };

  const sdk = `https://www.gstatic.com/firebasejs/${FIREBASE_SDK_VERSION}`;
  const [appSdk, authSdk, firestoreSdk] = await Promise.all([
    import(`${sdk}/firebase-app.js`),
    import(`${sdk}/firebase-auth.js`),
    import(`${sdk}/firebase-firestore.js`),
  ]);
  const { mode: _, ...liveConfig } = config;
  const app = appSdk.initializeApp(mode === 'emulator'
    ? { projectId: config.projectId, apiKey: 'demo-api-key', authDomain: `${config.projectId}.firebaseapp.com` }
    : liveConfig);
  const auth = authSdk.initializeAuth(app, {
    persistence: [authSdk.indexedDBLocalPersistence, authSdk.browserSessionPersistence],
    popupRedirectResolver: authSdk.browserPopupRedirectResolver,
  });
  if (mode === 'emulator') authSdk.connectAuthEmulator(auth, 'http://127.0.0.1:9099');
  const db = firestoreSdk.getFirestore(app);
  if (mode === 'emulator') firestoreSdk.connectFirestoreEmulator(db, '127.0.0.1', 8080);

  return { mode, auth, authSdk, db, firestoreSdk };
}
