import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Avatar } from '../components/Avatar';
import { useAuth } from '../context/AuthContext';
import { mapAuthError } from '../lib/auth';
import type { AuthSession } from '../lib/auth';
import { validateProfileInput } from '../lib/profile-store';
import type { ProfilePreferences } from '../lib/profile-store';

const blankProfile: ProfilePreferences = { displayName: '', courseLevel: 'SL', examSession: '' };

function ProfileForm({ user }: { user: NonNullable<AuthSession['user']> }) {
  const { session: { profile, busy, error, profileLoading, profileError, deletionIncomplete }, saveProfile, signOutUser, deleteAccount } = useAuth();
  const navigate = useNavigate();
  const [previousProfile, setPreviousProfile] = useState(profile);
  const [draft, setDraft] = useState<ProfilePreferences | null>(null);
  const [feedback, setFeedback] = useState('');
  const [dismissedSaveError, setDismissedSaveError] = useState<AuthSession['error']>(null);
  const [confirming, setConfirming] = useState(false);
  const deleteButton = useRef<HTMLButtonElement>(null);
  const confirmButton = useRef<HTMLButtonElement>(null);
  const restoreFocus = useRef(false);

  // Replace the draft when the saved profile loads or a save returns normalized values.
  if (previousProfile !== profile) {
    setPreviousProfile(profile);
    setDraft(null);
  }
  useLayoutEffect(() => {
    if (confirming) confirmButton.current!.focus();
    else if (restoreFocus.current) deleteButton.current!.focus();
    restoreFocus.current = false;
  }, [confirming]);

  const values = draft ?? profile ?? blankProfile;
  const cannotSave = !!busy || profileLoading || !!profileError || deletionIncomplete;
  const authError = error && error !== dismissedSaveError ? error.message : '';
  const status = authError || (busy === 'save' ? 'Saving profile…'
    : busy === 'delete' ? 'Deleting account…'
    : deletionIncomplete ? 'Your profile and study statistics were deleted, but your sign-in account remains. Retry account deletion to finish.'
    : profileLoading ? 'Loading your saved preferences…'
    : profileError || feedback || (profile ? '' : 'No saved profile. Save to create one, or use the Danger Zone to finish account deletion.'));

  function edit<K extends keyof ProfilePreferences>(field: K, value: ProfilePreferences[K]) {
    setDraft({ ...values, [field]: value });
    setFeedback('');
    if (error?.operation === 'save') setDismissedSaveError(error);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFeedback('');
    let input: ProfilePreferences;
    try {
      input = validateProfileInput(values);
    } catch (error) {
      setFeedback(mapAuthError(error));
      return;
    }
    if (await saveProfile(input)) setFeedback('Profile saved.');
  }

  return (
    <section className="card profile-card">
      <div className="profile-account">
        <Avatar displayName={user.displayName} photoURL={user.photoURL} />
        <div><strong>Google account</strong><br /><span>{user.email || 'Email unavailable'}</span></div>
      </div>
      <form className="profile-form" onSubmit={submit}>
        <fieldset disabled={cannotSave}>
          <label htmlFor="displayName">Display name</label>
          <input id="displayName" name="displayName" maxLength={60} required value={values.displayName}
            onChange={event => edit('displayName', event.target.value)} />
          <label htmlFor="courseLevel">Course level</label>
          <select id="courseLevel" name="courseLevel" value={values.courseLevel}
            onChange={event => edit('courseLevel', event.target.value as ProfilePreferences['courseLevel'])}>
            <option value="SL">Standard Level (SL)</option>
            <option value="HL">Higher Level (HL)</option>
          </select>
          <label htmlFor="examSession">Exam session <span>(optional)</span></label>
          <input id="examSession" name="examSession" maxLength={20} placeholder="e.g. May 2027" value={values.examSession}
            onChange={event => edit('examSession', event.target.value)} />
        </fieldset>
        <div className="buttons">
          <button className="primary" type="submit" disabled={cannotSave}>Save</button>
          <button className="secondary" type="button" disabled={!!busy} onClick={() => { setFeedback(''); void signOutUser(); }}>Sign out</button>
        </div>
      </form>
      <p className="status" role="status">{status}</p>
      <section className="danger-zone" aria-labelledby="dangerTitle">
        <h2 id="dangerTitle">Danger Zone</h2>
        <p>Delete your Don't Memorise profile, study statistics, and sign-in account. This does not delete your Google account.</p>
        <button className="danger" ref={deleteButton} type="button" aria-controls="confirmDeletion" aria-expanded={confirming}
          hidden={confirming} disabled={!!busy || profileLoading} onClick={() => { setFeedback(''); setConfirming(true); }}>
          {deletionIncomplete ? 'Retry account deletion' : 'Delete account'}
        </button>
        <div id="confirmDeletion" hidden={!confirming}>
          <p>{deletionIncomplete ? 'Choose the same Google account to finish deleting your sign-in account.'
            : 'Deleting your profile and study statistics cannot be undone. Confirm, then choose the same Google account to continue.'}</p>
          <div className="buttons">
            <button className="danger" ref={confirmButton} type="button" disabled={!!busy || profileLoading}
              onClick={() => {
                // Start the Google reauthentication popup in the click gesture.
                void deleteAccount().then(deleted => { if (deleted) navigate('/', { replace: true }); });
              }}>{deletionIncomplete ? 'Retry account deletion' : 'Confirm delete account'}</button>
            <button className="secondary" type="button" disabled={!!busy}
              onClick={() => { restoreFocus.current = true; setConfirming(false); }}>Cancel</button>
          </div>
        </div>
      </section>
    </section>
  );
}

export default function ProfilePage() {
  const { session: { status, user, busy, error }, signIn } = useAuth();
  useEffect(() => { document.title = "Profile — Don't Memorise"; }, []);
  return (
    <main className="app">
      <div className="eyebrow">Account settings</div>
      <h1>Your profile</h1>
      <p className="lead">Save your course level for future study sessions.</p>
      {status === 'loading' && <section className="card profile-card"><p role="status">Loading your account…</p></section>}
      {status === 'disabled' && (
        <section className="card profile-card">
          <h2>Sign-in unavailable</h2>
          <p>{error?.message || 'Google sign-in is not configured for this site. You can still study without an account.'}</p>
          <Link to="/">Back to home</Link>
        </section>
      )}
      {status === 'signed-out' && (
        <section className="card profile-card">
          <h2>Sign in with Google</h2>
          <p>Sign in to manage your study preferences.</p>
          <button className="primary" type="button" disabled={!!busy} onClick={() => void signIn()}>Sign in with Google</button>
          <p className="status" role="status">{error?.operation === 'sign-in' ? error.message : ''}</p>
        </section>
      )}
      {status === 'signed-in' && user && <ProfileForm key={user.uid} user={user} />}
    </main>
  );
}
