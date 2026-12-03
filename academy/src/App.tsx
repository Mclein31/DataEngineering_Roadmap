/**
 * Routing and the app-wide session behaviour:
 *  - every page is its own lazily loaded chunk (the first load is only the shell);
 *  - the theme follows the stored setting once progress has loaded;
 *  - on launch at "/", the learner is taken back to where they left off (settings.lastLocation).
 */
import { lazy, Suspense, useEffect, useRef, useState, type ComponentType } from 'react';
import { HashRouter, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { AppShell } from './components/layout/AppShell';
import { EmptyState, PageErrorBoundary, PageSkeleton } from './components/ui/Feedback';
import { applyTheme } from './lib/theme';
import { getProgress, progress, progressReady, useProgress } from './state';

const Dashboard = lazy(() => import('./pages/Dashboard'));
const Roadmap = lazy(() => import('./pages/Roadmap'));
const PhasePage = lazy(() => import('./pages/PhasePage'));
const ModulePage = lazy(() => import('./pages/ModulePage'));
const LessonPage = lazy(() => import('./pages/LessonPage'));
const ExamPage = lazy(() => import('./pages/ExamPage'));
const ReviewPage = lazy(() => import('./pages/ReviewPage'));
const Profile = lazy(() => import('./pages/Profile'));
const NotFound = lazy(() => import('./pages/NotFound'));

/*
 * Sections built in other parts of the app. They are discovered with import.meta.glob so a section
 * that is not in the tree yet can never break the build; each one is still its own lazy chunk.
 */
type PageModule = { default: ComponentType };
const sectionModules = import.meta.glob<PageModule>([
  './pages/practice/PracticeRoutes.tsx',
  './pages/projects/ProjectRoutes.tsx',
  './pages/CertificationsPage.tsx',
]);

function section(path: string, title: string): ComponentType {
  const load = sectionModules[path];
  if (load) return lazy(load);
  return function SectionMissing() {
    return (
      <div className="page page-narrow">
        <EmptyState title={`${title} is not part of this build`} center>
          This copy of the Academy was built without the {title.toLowerCase()} section. Rebuild the app to include it.
        </EmptyState>
      </div>
    );
  };
}

const PracticeRoutes = section('./pages/practice/PracticeRoutes.tsx', 'Practice');
const ProjectRoutes = section('./pages/projects/ProjectRoutes.tsx', 'Projects');
const CertificationsPage = section('./pages/CertificationsPage.tsx', 'Certifications');

/** Resolves once the stored progress has been read (or failed to read). */
function useProgressLoaded(): boolean {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let alive = true;
    const done = () => alive && setReady(true);
    progressReady.then(done, done);
    return () => {
      alive = false;
    };
  }, []);
  return ready;
}

const RESUMABLE = /^\/(roadmap|learn|exam|review|profile|practice|projects|certifications)(\/|$|\?)/;

function SessionKeeper() {
  const ready = useProgressLoaded();
  const theme = useProgress().settings.theme;
  const location = useLocation();
  const navigate = useNavigate();
  const restored = useRef(false);

  // The saved theme only counts once progress has loaded; before that index.html applied the last one.
  useEffect(() => {
    if (ready) applyTheme(theme);
  }, [ready, theme]);

  // Restore on launch, then remember every place the learner goes.
  useEffect(() => {
    if (!ready) return;
    const here = location.pathname + location.search;
    if (!restored.current) {
      restored.current = true;
      const last = getProgress().settings.lastLocation;
      if (location.pathname === '/' && last && last !== here && RESUMABLE.test(last)) {
        navigate(last, { replace: true });
        return;
      }
    }
    if (getProgress().settings.lastLocation !== here) progress.updateSettings({ lastLocation: here });
  }, [ready, location.pathname, location.search, navigate]);

  // New page: start at the top (a ?section= link scrolls itself once the lesson has rendered) and move
  // keyboard / screen-reader focus to the page, so the next Tab starts inside the new content.
  const firstPage = useRef(true);
  useEffect(() => {
    window.scrollTo(0, 0);
    if (firstPage.current) {
      firstPage.current = false;
      return;
    }
    const active = document.activeElement;
    const typing = active instanceof HTMLElement && (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA' || active.isContentEditable);
    if (!typing) document.getElementById('main')?.focus({ preventScroll: true });
  }, [location.pathname]);

  return null;
}

function AppRoutes() {
  const { pathname } = useLocation();
  // One boundary per top-level page so an error resets when the learner navigates away.
  return (
    <PageErrorBoundary resetKey={pathname}>
      <Suspense fallback={<PageSkeleton />}>
        <Routes>
          <Route path="/" element={<Dashboard />} />
          <Route path="/roadmap" element={<Roadmap />} />
          <Route path="/learn/:phaseId" element={<PhasePage />} />
          <Route path="/learn/:phaseId/:moduleId" element={<ModulePage />} />
          <Route path="/learn/:phaseId/:moduleId/:lessonId" element={<LessonPage />} />
          <Route path="/exam/:phaseId" element={<ExamPage />} />
          <Route path="/review" element={<ReviewPage />} />
          <Route path="/profile" element={<Profile />} />
          <Route path="/practice/*" element={<PracticeRoutes />} />
          <Route path="/projects/*" element={<ProjectRoutes />} />
          <Route path="/certifications" element={<CertificationsPage />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </Suspense>
    </PageErrorBoundary>
  );
}

export default function App() {
  return (
    <HashRouter>
      <SessionKeeper />
      <AppShell>
        <AppRoutes />
      </AppShell>
    </HashRouter>
  );
}
