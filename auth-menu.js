import { initAuth, onSession, signIn, signOutUser } from './auth.js';

export function createAvatar(displayName, photoURL) {
  const avatar = document.createElement('span');
  avatar.className = 'avatar';
  avatar.setAttribute('aria-hidden', 'true');
  const initials = document.createElement('span');
  initials.textContent = (displayName.trim() || 'Student').split(/\s+/u).slice(0, 2)
    .map(word => [...word][0]).join('').toUpperCase();
  avatar.append(initials);
  if (!photoURL) return avatar;

  let url;
  try {
    url = new URL(photoURL);
  } catch {
    return avatar;
  }
  if (url.protocol !== 'https:') return avatar;

  const image = document.createElement('img');
  image.setAttribute('alt', '');
  image.hidden = true;
  image.referrerPolicy = 'no-referrer';
  image.addEventListener('load', () => {
    initials.hidden = true;
    image.hidden = false;
  }, { once: true });
  image.addEventListener('error', () => {
    image.remove();
    initials.hidden = false;
  }, { once: true });
  image.src = url.href;
  avatar.append(image);
  return avatar;
}

class AuthMenu extends HTMLElement {
  connectedCallback() {
    this.unsubscribe = onSession(session => this.render(session));
    document.addEventListener('click', this.closeOutside);
    document.addEventListener('keydown', this.closeOnEscape);
    void initAuth();
  }

  disconnectedCallback() {
    this.unsubscribe();
    document.removeEventListener('click', this.closeOutside);
    document.removeEventListener('keydown', this.closeOnEscape);
  }

  closeOutside = event => {
    if (this.dropdown?.open && !this.contains(event.target)) this.dropdown.open = false;
  };

  closeOnEscape = event => {
    if (event.key === 'Escape' && this.dropdown?.open) {
      this.dropdown.open = false;
      this.summary.focus();
    }
  };

  render(session) {
    const { status, user, profile, busy, error } = session;
    const displayName = profile?.displayName || user?.displayName || 'Student';
    const key = JSON.stringify([status, user?.uid]);
    this.setAttribute('aria-busy', String(status === 'loading'));

    if (key !== this.viewKey) {
      this.viewKey = key;
      this.dropdown = null;
      this.avatarKey = null;
      this.button = null;
      this.replaceChildren();
      if (status === 'loading') return;

      this.button = document.createElement('button');
      this.button.type = 'button';
      this.error = document.createElement('p');
      this.error.className = 'auth-error';
      this.error.setAttribute('role', 'status');

      if (status === 'signed-in') {
        const details = this.dropdown = document.createElement('details');
        details.className = 'nav-dropdown auth-dropdown';
        const summary = this.summary = document.createElement('summary');
        if (window.location.pathname.endsWith('/profile.html')) summary.setAttribute('aria-current', 'page');
        this.name = document.createElement('span');
        this.name.className = 'auth-name';

        const menu = document.createElement('div');
        menu.className = 'nav-dropdown-menu';
        const profileLink = document.createElement('a');
        profileLink.setAttribute('href', './profile.html');
        profileLink.textContent = 'Profile';
        const dashboardLink = document.createElement('a');
        dashboardLink.setAttribute('href', './dashboard.html');
        dashboardLink.textContent = 'Dashboard';
        this.button.textContent = 'Sign out';
        this.button.addEventListener('click', () => { void signOutUser(); });
        menu.append(dashboardLink, profileLink, this.button, this.error);
        details.append(summary, menu);
        this.append(details);
      } else {
        this.button.className = 'nav-auth-button';
        this.button.textContent = 'Sign in';
        if (status === 'disabled') {
          const reason = error?.message || 'Google sign-in is not configured for this site.';
          this.button.setAttribute('aria-disabled', 'true');
          this.button.setAttribute('aria-description', reason);
          this.button.setAttribute('title', reason);
        } else {
          this.button.addEventListener('click', () => { void signIn(); });
        }
        this.append(this.button, this.error);
      }
    }

    if (!this.button) return;
    if (status === 'signed-in') {
      const avatarKey = JSON.stringify([displayName, user.photoURL]);
      if (avatarKey !== this.avatarKey) {
        this.avatarKey = avatarKey;
        this.name.textContent = displayName;
        this.summary.setAttribute('aria-label', `Account: ${displayName}`);
        this.summary.replaceChildren(createAvatar(displayName, user.photoURL), this.name);
      }
    }
    this.button.disabled = status === 'disabled' || !!busy;
    this.error.textContent = ['sign-in', 'sign-out'].includes(error?.operation) ? error.message : '';
  }
}

customElements.define('auth-menu', AuthMenu);
