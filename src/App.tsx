import { lazy } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { Layout } from './components/Layout';
import { AuthProvider } from './context/AuthContext';
import { BookletProvider } from './context/BookletContext';
import { HomePage } from './pages/HomePage';

const StudyPage = lazy(() => import('./pages/StudyPage'));
const ResourcesPage = lazy(() => import('./pages/ResourcesPage'));
const DefinitionsPage = lazy(() => import('./pages/DefinitionsPage'));
const SimulationsPage = lazy(() => import('./pages/SimulationsPage'));
const OrbitPage = lazy(() => import('./pages/OrbitPage'));
const DashboardPage = lazy(() => import('./pages/DashboardPage'));
const ProfilePage = lazy(() => import('./pages/ProfilePage'));

export function App() {
  return (
    <AuthProvider>
      <BookletProvider>
        <Routes>
          <Route element={<Layout />}>
            <Route index element={<HomePage />} />
            <Route path="study" element={<StudyPage />} />
            <Route path="resources" element={<ResourcesPage />} />
            <Route path="resources/definitions" element={<DefinitionsPage />} />
            <Route path="resources/simulations" element={<SimulationsPage />} />
            <Route path="resources/simulations/orbit" element={<OrbitPage />} />
            <Route path="orbit" element={<Navigate to="/resources/simulations/orbit" replace />} />
            <Route path="dashboard" element={<DashboardPage />} />
            <Route path="profile" element={<ProfilePage />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Route>
        </Routes>
      </BookletProvider>
    </AuthProvider>
  );
}
