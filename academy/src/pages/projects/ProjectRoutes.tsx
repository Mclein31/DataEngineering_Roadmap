import { lazy } from 'react';
import { Route, Routes } from 'react-router-dom';
import CatalogPage from './CatalogPage';
import PortfolioPage from './PortfolioPage';

/* The workspace pulls in the workbench and Mermaid, so it loads on demand. */
const WorkspacePage = lazy(() => import('./WorkspacePage'));

/** Mounted by the app shell at /projects/*. */
export default function ProjectRoutes() {
  return (
    <Routes>
      <Route index element={<CatalogPage />} />
      <Route path="portfolio" element={<PortfolioPage />} />
      <Route path=":id" element={<WorkspacePage />} />
    </Routes>
  );
}
