import type { FirebaseOptions } from 'firebase/app';

export interface FirebaseAppConfig extends FirebaseOptions {
  mode: 'live' | 'emulator' | 'disabled';
}

// Only use live mode once the Firebase web app and Firestore rules are set up.
export const firebaseConfig: FirebaseAppConfig = {
  mode: 'live',
  apiKey: 'AIzaSyDaSFn_IUo31zG-IoUvjMkDfM2XmimXoOg',
  authDomain: 'dontmemorise-e16f7.firebaseapp.com',
  projectId: 'dontmemorise-e16f7',
  storageBucket: 'dontmemorise-e16f7.firebasestorage.app',
  messagingSenderId: '770217566183',
  appId: '1:770217566183:web:5379b44075dcffb06a2742',
};
