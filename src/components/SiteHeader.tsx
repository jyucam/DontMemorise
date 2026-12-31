import { Link, NavLink } from 'react-router-dom';
import { AuthMenu } from './AuthMenu';

export function SiteHeader() {
  return (
    <header className="site-header">
      <Link className="site-brand" to="/" aria-label="Don't Memorise home"><span className="brand-mark">D</span>Don't Memorise</Link>
      <nav className="site-nav" aria-label="Main navigation">
        <NavLink to="/" end>Home</NavLink>
        <NavLink to="/study">Study</NavLink>
        <NavLink to="/resources">Resources</NavLink>
        <NavLink to="/orbit">Orbit</NavLink>
        <AuthMenu />
      </nav>
    </header>
  );
}
