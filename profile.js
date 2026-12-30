import { deleteAccount, getSession, initAuth, onSession, saveProfile, signIn, signOutUser } from './auth.js';
import { createAvatar } from './auth-menu.js';

const byId = id => document.getElementById(id);
const views = {
  loading: byId('profileLoading'),
  disabled: byId('profileDisabled'),
  'signed-out': byId('profileSignedOut'),
  'signed-in': byId('profileSignedIn'),
};
const form = byId('profileForm');
const status = byId('profileStatus');
const signInButton = byId('profileSignIn');
const deleteButton = byId('deleteAccount');
const confirmation = byId('confirmDeletion');
const confirmButton = byId('confirmDelete');
const cancelButton = byId('cancelDelete');
let renderedUid;
let renderedProfile;
let saved = false;

function showConfirmation(show) {
  confirmation.hidden = !show;
  deleteButton.hidden = show;
  deleteButton.setAttribute('aria-expanded', String(show));
}

function render(session) {
  const { user, profile, busy, error, profileLoading, profileError, deletionIncomplete } = session;
  for (const [name, view] of Object.entries(views)) view.hidden = session.status !== name;
  if (session.status === 'disabled' && error) byId('setupNotice').textContent = error.message;
  signInButton.disabled = !!busy;
  byId('signInStatus').textContent = error?.operation === 'sign-in' ? error.message : '';

  const uid = user?.uid;
  if (uid !== renderedUid) {
    byId('profileAvatar').replaceChildren();
    byId('googleEmail').textContent = user ? user.email || 'Email unavailable' : '';
    if (user) byId('profileAvatar').append(createAvatar(user.displayName || 'Student', user.photoURL));
    saved = false;
    showConfirmation(false);
  }
  if (uid !== renderedUid || profile !== renderedProfile) {
    byId('displayName').value = profile?.displayName ?? '';
    byId('examSession').value = profile?.examSession ?? '';
    byId('courseLevel').value = profile?.courseLevel ?? 'SL';
    renderedUid = uid;
    renderedProfile = profile;
  }

  const cannotSave = !!busy || profileLoading || !!profileError || deletionIncomplete;
  byId('profileFields').disabled = cannotSave;
  byId('saveProfile').disabled = cannotSave;
  byId('profileSignOut').disabled = !!busy;
  deleteButton.disabled = confirmButton.disabled = !!busy || profileLoading;
  cancelButton.disabled = !!busy;
  status.textContent = error?.message || (busy === 'save' ? 'Saving profile…'
    : busy === 'delete' ? 'Deleting account…'
    : deletionIncomplete ? 'Your profile and study statistics were deleted, but your sign-in account remains. Retry account deletion to finish.'
    : profileLoading ? 'Loading your saved preferences…'
    : profileError || (saved ? 'Profile saved.' : profile ? '' : 'No saved profile. Save to create one, or use the Danger Zone to finish account deletion.'));
}

signInButton.addEventListener('click', () => { void signIn(); });
byId('profileSignOut').addEventListener('click', () => { void signOutUser(); });
form.addEventListener('submit', async event => {
  event.preventDefault();
  saved = false;
  const uid = getSession().user?.uid;
  const input = Object.fromEntries(new FormData(form));
  if (await saveProfile(input) && getSession().user?.uid === uid) {
    saved = true;
    render(getSession());
  }
});
form.addEventListener('input', () => {
  if (saved) {
    saved = false;
    render(getSession());
  }
});
deleteButton.addEventListener('click', () => {
  saved = false;
  showConfirmation(true);
  confirmButton.focus();
});
cancelButton.addEventListener('click', () => {
  showConfirmation(false);
  deleteButton.focus();
});
confirmButton.addEventListener('click', () => { void deleteAccount(); });
onSession(render);
void initAuth();
