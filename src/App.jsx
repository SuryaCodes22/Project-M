import { BrowserRouter as Router, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { AnimatePresence } from 'framer-motion';
import LandingPage from './components/screens/LandingPage';
import CurriculumView from './components/screens/CurriculumView';
import Dashboard from './components/screens/Dashboard';
import AuthScreen from './components/screens/AuthScreen';
import JourneyCreation from './components/screens/JourneyCreation';
import Discover from './components/screens/Discover';
import CurriculumPreview from './components/screens/CurriculumPreview';
import Projects from './components/screens/Projects';
import BuildCurriculum from './components/screens/BuildCurriculum';
import Analytics from './components/screens/Analytics';
import Settings from './components/screens/Settings';
import AppLayout from './components/layout/AppLayout';
import { AuthProvider } from './context/AuthContext';
import ProtectedRoute from './components/layout/ProtectedRoute';
import PageTransition from './components/layout/PageTransition';
import { RouteTransitionContext, useRouteTransition } from './lib/motion';

function AnimatedRoutes() {
  const location = useLocation();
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
