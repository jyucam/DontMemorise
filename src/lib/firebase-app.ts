import type { Auth } from 'firebase/auth';
import type { Firestore } from 'firebase/firestore';
import { firebaseConfig } from './firebase-config.ts';
import type { FirebaseAppConfig } from './firebase-config.ts';

const requiredKeys = ['apiKey', 'authDomain', 'projectId', 'appId'] as const;

type LiveConfig = Required<Pick<FirebaseAppConfig, typeof requiredKeys[number]>>;
type ModeConfig = Partial<Record<keyof LiveConfig | 'mode', unknown>>;
type LocationLike = { hostname: string };
type StorageLike = { getItem(key: string): unknown };
type FirebaseMode = FirebaseAppConfig['mode'];

export interface ActiveFirebaseServices {
  mode: Exclude<FirebaseMode, 'disabled'>;
  auth: Auth;
  authSdk: typeof import('firebase/auth');
  db: Firestore;
  firestoreSdk: typeof import('firebase/firestore');
}

export function hasLiveFirebaseConfig(config: ModeConfig | null | undefined): config is LiveConfig {
  return requiredKeys.every(key => {
    const value = config?.[key];
    return typeof value === 'string' && value !== '' && value === value.trim() && !/^YOUR_/i.test(value);
  }) && !(config as LiveConfig).projectId.startsWith('demo-');
}

export function resolveFirebaseMode(config: ModeConfig | null | undefined, locationLike?: LocationLike | null,
  storageLike?: StorageLike | null): FirebaseMode {
  if (config?.mode === 'live') return hasLiveFirebaseConfig(config) ? 'live' : 'disabled';
  if (config?.mode !== 'emulator' || (locationLike?.hostname !== 'localhost' && locationLike?.hostname !== '127.0.0.1') ||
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

interface LoadFirebaseOptions {
  config?: FirebaseAppConfig;
  locationLike?: LocationLike | null;
  storageLike?: StorageLike | null;
}

export async function loadFirebaseServices({ config = firebaseConfig, locationLike = globalThis.location, storageLike }: LoadFirebaseOptions = {})
  : Promise<ActiveFirebaseServices | { mode: 'disabled' }> {
  const mode = resolveFirebaseMode(config, locationLike, storageLike);
  if (mode === 'disabled') return { mode };

  const [appSdk, authSdk, firestoreSdk] = await Promise.all([
    import('firebase/app'),
    import('firebase/auth'),
    import('firebase/firestore'),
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
