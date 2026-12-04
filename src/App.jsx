import { BrowserRouter as Router, Routes, Route, useLocation } from 'react-router-dom';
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
import SkillGraph from './components/screens/SkillGraph';
import AppLayout from './components/layout/AppLayout';
import { AuthProvider } from './context/AuthContext';
import ProtectedRoute from './components/layout/ProtectedRoute';

function AnimatedRoutes() {
  const location = useLocation();
  // Group app routes to prevent the layout from unmounting
  const isAppRoute = location.pathname.startsWith('/dashboard') || 
                     location.pathname.startsWith('/discover') || 
                     location.pathname.startsWith('/projects') || 
                     location.pathname.startsWith('/skills') ||
                     location.pathname.startsWith('/settings');
  const routeKey = isAppRoute ? 'app-layout' : location.pathname;

  return (
    <AnimatePresence mode="wait">
      <Routes location={location} key={routeKey}>
        <Route path="/" element={<LandingPage />} />
        <Route path="/auth" element={<AuthScreen />} />
        
        {/* Routes with Sidebar */}
        <Route element={<ProtectedRoute />}>
          <Route element={<AppLayout />}>
            <Route path="/dashboard" element={<Dashboard />} />
            <Route path="/discover" element={<Discover />} />
            <Route path="/projects" element={<Projects />} />
            <Route path="/projects/:projectId/learn" element={<BuildCurriculum />} />
            <Route path="/skills" element={<SkillGraph />} />
            <Route path="/settings" element={<Dashboard />} />
          </Route>

          {/* Full-screen pages (no sidebar), still login-only */}
          <Route path="/curriculum/:id" element={<CurriculumView />} />
          <Route path="/preview/:id" element={<CurriculumPreview />} />
          <Route path="/journeys/new" element={<JourneyCreation />} />
        </Route>
      </Routes>
    </AnimatePresence>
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
