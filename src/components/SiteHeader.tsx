import { useEffect, useLayoutEffect, useRef } from 'react';
import { Link, NavLink, useLocation, useMatch } from 'react-router-dom';
import { AuthMenu } from './AuthMenu';

export function SiteHeader() {
  const dropdown = useRef<HTMLDetailsElement>(null);
  const summary = useRef<HTMLElement>(null);
  const { key } = useLocation();
  const isResources = useMatch('/resources/*');
  useLayoutEffect(() => { if (dropdown.current) dropdown.current.open = false; }, [key]);
  useEffect(() => {
    function closeOutside(event: MouseEvent) {
      if (dropdown.current?.open && !dropdown.current.contains(event.target as Node)) dropdown.current.open = false;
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

  return (
    <header className="site-header">
      <Link className="site-brand" to="/" aria-label="Don't Memorise home"><span className="brand-mark">D</span>Don't Memorise</Link>
      <nav className="site-nav" aria-label="Main navigation">
        <NavLink to="/" end>Home</NavLink>
        <NavLink to="/study">Study</NavLink>
        <details className="nav-dropdown" ref={dropdown}>
          <summary ref={summary} aria-current={isResources ? 'page' : undefined}>Resources</summary>
          <div className="nav-dropdown-menu">
            <NavLink to="/resources" end>Overview</NavLink>
            <NavLink to="/resources/definitions">Definitions</NavLink>
            <NavLink to="/resources/simulations">Simulations</NavLink>
          </div>
        </details>
        <AuthMenu />
      </nav>
    </header>
  );
}
