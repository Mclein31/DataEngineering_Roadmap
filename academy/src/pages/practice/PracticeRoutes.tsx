/** Mounted by the app shell at /practice/*. Each playground is its own chunk; engines load only when used. */
import { lazy, Suspense } from 'react';
import { Route, Routes } from 'react-router-dom';
import { PageSkeleton } from '../../components/ui/Feedback';
import '../../components/workbench/workbench.css';
import './practice.css';

const PracticeIndex = lazy(() => import('./PracticeIndex'));
const SqlPlayground = lazy(() => import('./SqlPlayground'));
const PythonPlayground = lazy(() => import('./PythonPlayground'));
const CliPlayground = lazy(() => import('./CliPlayground'));
const PipelinesPlayground = lazy(() => import('./PipelinesPlayground'));
const ChallengesPage = lazy(() => import('./ChallengesPage'));
const ChallengePage = lazy(() => import('./ChallengePage'));
const PracticeNotFound = lazy(() => import('./PracticeNotFound'));

export default function PracticeRoutes() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Routes>
        <Route index element={<PracticeIndex />} />
        <Route path="sql" element={<SqlPlayground />} />
        <Route path="python" element={<PythonPlayground />} />
        <Route path="cli" element={<CliPlayground />} />
        <Route path="pipelines" element={<PipelinesPlayground />} />
        <Route path="challenges" element={<ChallengesPage />} />
        <Route path="challenges/:exerciseId" element={<ChallengePage />} />
        <Route path="*" element={<PracticeNotFound />} />
      </Routes>
    </Suspense>
  );
}
