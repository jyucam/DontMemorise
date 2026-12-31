import { useEffect, useLayoutEffect, useRef } from 'react';
import { NavLink, useLocation, useMatch } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { Avatar } from './Avatar';

export function AuthMenu() {
  const { session: { status, user, profile, busy, error }, signIn, signOutUser } = useAuth();
  const container = useRef<HTMLDivElement>(null);
  const dropdown = useRef<HTMLDetailsElement>(null);
  const summary = useRef<HTMLElement>(null);
  const { key } = useLocation();
  const isProfile = useMatch('/profile');
  const isDashboard = useMatch('/dashboard');
  const uid = user?.uid;
  useLayoutEffect(() => { if (dropdown.current) dropdown.current.open = false; }, [key, uid]);
  useEffect(() => {
    function closeOutside(event: MouseEvent) {
      if (dropdown.current?.open && !container.current?.contains(event.target as Node)) dropdown.current.open = false;
    }
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === 'Escape' && dropdown.current?.open && !event.defaultPrevented) {
        dropdown.current.open = false;
        summary.current?.focus();
      }
    }
    document.addEventListener('click', closeOutside);
    document.addEventListener('keydown', closeOnEscape);
    return () => {
      document.removeEventListener('click', closeOutside);
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, []);

  const displayName = profile?.displayName || user?.displayName || 'Student';
  const authError = error?.operation === 'sign-in' || error?.operation === 'sign-out' ? error.message : '';
  const errorStatus = <p className="auth-error" role="status">{authError}</p>;
  const disabled = status === 'disabled';
  const reason = disabled ? error?.message || 'Google sign-in is not configured for this site.' : undefined;

  return (
    <div className="auth-menu" ref={container} aria-busy={status === 'loading'}>
      {status === 'signed-in' ? (
        <details className="nav-dropdown auth-dropdown" ref={dropdown}>
          <summary ref={summary} aria-label={`Account: ${displayName}`} aria-current={isProfile || isDashboard ? 'page' : undefined}>
            <Avatar displayName={displayName} photoURL={user?.photoURL} />
            <span className="auth-name">{displayName}</span>
          </summary>
          <div className="nav-dropdown-menu">
            <NavLink to="/dashboard">Dashboard</NavLink>
            <NavLink to="/profile">Profile</NavLink>
            <button type="button" disabled={!!busy} onClick={() => void signOutUser()}>Sign out</button>
            {errorStatus}
          </div>
        </details>
      ) : status !== 'loading' && (
        <>
          <button className="nav-auth-button" type="button" disabled={disabled || !!busy} aria-disabled={disabled || undefined}
            aria-description={reason} title={reason} onClick={() => void signIn()}>Sign in</button>
          {errorStatus}
        </>
      )}
    </div>
  );
}
