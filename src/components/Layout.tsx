import { lazy, Suspense, useLayoutEffect } from 'react';
import { Outlet, useLocation, useMatch } from 'react-router-dom';
import { SiteHeader } from './SiteHeader';

const DataBooklet = lazy(() => import('./DataBooklet'));

export function Layout() {
  const { pathname, search } = useLocation();
  const study = useMatch('/study');
  const resources = useMatch('/resources/*');
  useLayoutEffect(() => { window.scrollTo(0, 0); }, [pathname, search]);
  return (
    <>
      <SiteHeader />
      <Suspense fallback={null}><Outlet /></Suspense>
      {(study || resources) && <Suspense fallback={null}><DataBooklet /></Suspense>}
    </>
  );
}
