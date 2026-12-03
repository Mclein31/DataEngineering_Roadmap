/**
 * The frame: persistent sidebar on desktop; on phones and tablets a bottom bar + "More" drawer.
 * Top bar: breadcrumb, lesson search, streak / XP chips, theme toggle.
 */
import { useState, type ReactNode } from 'react';
import { useProgress } from '../../state';
import { Toaster } from '../ui/Toaster';
import { BottomBar, Drawer } from './MobileNav';
import { buildNav, Sidebar } from './Sidebar';
import { TopBar } from './TopBar';
import { dueCount, learnTarget, useLoadedContent, useNow } from './useShellData';

export function AppShell({ children }: { children: ReactNode }) {
  const content = useLoadedContent();
  const snap = useProgress();
  const now = useNow();
  const items = buildNav(learnTarget(snap, content), dueCount(snap, now));
  const [moreOpen, setMoreOpen] = useState(false);

  return (
    <div className="shell">
      <button
        type="button"
        className="skip-link"
        onClick={() => document.getElementById('main')?.focus()}
      >
        Skip to content
      </button>
      <Sidebar items={items} />
      <div className="shell-main">
        <TopBar content={content} />
        <main id="main" className="main" tabIndex={-1}>
          {children}
        </main>
      </div>
      <BottomBar items={items} moreOpen={moreOpen} onMore={() => setMoreOpen(true)} />
      <Drawer items={items} open={moreOpen} onClose={() => setMoreOpen(false)} />
      <Toaster />
    </div>
  );
}
