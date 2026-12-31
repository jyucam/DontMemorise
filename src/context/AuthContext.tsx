import { createContext, useContext, useEffect, useSyncExternalStore } from 'react';
import type { ReactNode } from 'react';
import { deleteAccount, getSession, initAuth, loadStudySummary, onSession, recordStudyAttempt,
  resetStudyStats, saveProfile, signIn, signOutUser } from '../lib/auth';

const actions = { signIn, signOutUser, saveProfile, deleteAccount, loadStudySummary, recordStudyAttempt, resetStudyStats };
const AuthContext = createContext({ session: getSession(), ...actions });

export function AuthProvider({ children }: { children: ReactNode }) {
  const session = useSyncExternalStore(onSession, getSession);
  // initAuth caches its initialization, including across StrictMode effect replays.
  useEffect(() => { void initAuth(); }, []);
  return <AuthContext.Provider value={{ session, ...actions }}>{children}</AuthContext.Provider>;
}

export const useAuth = () => useContext(AuthContext);
