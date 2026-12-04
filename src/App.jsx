import { lazy, Suspense, useEffect } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { AnimatePresence } from 'framer-motion';
import LandingPage from './components/screens/LandingPage';
import AppLayout from './components/layout/AppLayout';
import { AuthProvider } from './context/AuthContext';
import ProtectedRoute from './components/layout/ProtectedRoute';
import PageTransition from './components/layout/PageTransition';
import { RouteTransitionContext, useRouteTransition } from './lib/motion';

// Pages load on first visit, so the first screen opens fast. Once it is showing, the rest
// are fetched quietly in the background, so moving between pages never waits.
const loaders = [];
function page(load) {
  loaders.push(load);
  const Page = lazy(load);
  return function LazyPage(props) {
    return <Suspense fallback={null}><Page {...props} /></Suspense>;
  };
}
const CurriculumView = page(() => import('./components/screens/CurriculumView'));
const Dashboard = page(() => import('./components/screens/Dashboard'));
const AuthScreen = page(() => import('./components/screens/AuthScreen'));
const JourneyCreation = page(() => import('./components/screens/JourneyCreation'));
const Discover = page(() => import('./components/screens/Discover'));
const CurriculumPreview = page(() => import('./components/screens/CurriculumPreview'));
const Projects = page(() => import('./components/screens/Projects'));
const BuildCurriculum = page(() => import('./components/screens/BuildCurriculum'));
const Analytics = page(() => import('./components/screens/Analytics'));
const Settings = page(() => import('./components/screens/Settings'));

function usePreloadPages() {
  useEffect(() => {
    const run = () => loaders.forEach((load) => load());
    if ('requestIdleCallback' in window) {
      const id = window.requestIdleCallback(run, { timeout: 3000 });
      return () => window.cancelIdleCallback(id);
    }
    const t = setTimeout(run, 1500);
    return () => clearTimeout(t);
  }, []);
}

function AnimatedRoutes() {
  const location = useLocation();
  usePreloadPages();
  // Group app routes to prevent the layout from unmounting
  const isAppRoute = location.pathname.startsWith('/dashboard') || 
                     location.pathname.startsWith('/discover') || 
                     location.pathname.startsWith('/projects') || 
                     location.pathname.startsWith('/analytics') ||
                     location.pathname.startsWith('/settings');
  const routeKey = isAppRoute ? 'app-layout' : location.pathname;
  const transition = useRouteTransition(location.pathname);

  return (
    <RouteTransitionContext.Provider value={transition}>
      <AnimatePresence mode="wait" custom={transition}>
        <Routes location={location} key={routeKey}>
          <Route path="/" element={<LandingPage />} />
          <Route path="/auth" element={<AuthScreen />} />

          {/* Routes with Sidebar */}
          <Route element={<ProtectedRoute />}>
            <Route element={<PageTransition><AppLayout /></PageTransition>}>
              <Route path="/dashboard" element={<Dashboard />} />
              <Route path="/discover" element={<Discover />} />
              <Route path="/projects" element={<Projects />} />
              <Route path="/projects/:projectId/learn" element={<BuildCurriculum />} />
              <Route path="/analytics" element={<Analytics />} />
              <Route path="/settings" element={<Settings />} />
            </Route>

            {/* Old address of Analytics */}
            <Route path="/skills" element={<Navigate to="/analytics" replace />} />

            {/* Full-screen pages (no sidebar), still login-only */}
            <Route path="/curriculum/:id" element={<PageTransition><CurriculumView /></PageTransition>} />
            <Route path="/preview/:id" element={<PageTransition><CurriculumPreview /></PageTransition>} />
            <Route path="/journeys/new" element={<PageTransition><JourneyCreation /></PageTransition>} />
          </Route>
        </Routes>
      </AnimatePresence>
    </RouteTransitionContext.Provider>
  );
}

function App() {
  return (
    <AuthProvider>
      <Router>
        <AnimatedRoutes />
      </Router>
    </AuthProvider>
  );
}

export default App;
