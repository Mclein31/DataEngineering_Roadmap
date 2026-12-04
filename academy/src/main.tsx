import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App';
import { applyStoredThemeEarly } from './lib/theme';
import { loadContent } from './lib/content';
import { registerServiceWorker } from './pwa/register';
import { autoSync } from './state';

applyStoredThemeEarly();
// Start downloading the curriculum while React renders the shell.
void loadContent().catch(() => {
  /* the shell shows an error state; pages retry on demand */
});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

registerServiceWorker();
// Sync with the connected sync file once at start, then after each change (see state/autoSync.ts).
void autoSync.start();
