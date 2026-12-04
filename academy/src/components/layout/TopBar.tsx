import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import type { ContentRegistry } from '../../lib/content';
import { int } from '../../lib/format';
import { useResolvedTheme } from '../../lib/theme';
import { autoSync, currentStreak, levelFor, progress, useAutoSyncState, useProgress, xpTotal } from '../../state';
import { Icon } from '../ui/Icon';
import { BrandMark } from './Brand';
import { Breadcrumbs } from './Breadcrumbs';
import { SearchBox } from './SearchBox';

export function ThemeToggle() {
  const resolved = useResolvedTheme();
  const next = resolved === 'dark' ? 'light' : 'dark';
  return (
    <button
      type="button"
      className="btn btn-ghost btn-icon"
      aria-label={`Switch to ${next} theme`}
      title={`Switch to ${next} theme`}
      onClick={() => progress.updateSettings({ theme: next })}
    >
      <Icon name={resolved === 'dark' ? 'moon' : 'sun'} size={18} />
    </button>
  );
}

export function StatChips() {
  const snap = useProgress();
  const xp = xpTotal(snap);
  const lvl = levelFor(xp);
  const streak = currentStreak(snap);
  return (
    <Link to="/profile" className="chips" aria-label={`${streak}-day streak, ${int(xp)} XP, level ${lvl.level}. Open profile`}>
      <span className="chip" data-on={streak > 0 || undefined} title={`${streak}-day study streak`}>
        <Icon name="flame" size={15} />
        <span className="num">{streak}</span>
      </span>
      <span className="chip" title={`Level ${lvl.level}: ${lvl.title}. ${int(lvl.nextAt - xp)} XP to the next level`}>
        <Icon name="bolt" size={14} />
        <span className="num">{int(xp)}</span>
        <span className="chip-unit">XP</span>
      </span>
    </Link>
  );
}

/** Shown only while automatic sync is paused; the click is what lets the browser ask for file access again. */
function SyncPausedButton() {
  const a = useAutoSyncState(autoSync);
  if (a.status !== 'paused') return null;
  return (
    <button
      type="button"
      className="btn btn-secondary btn-sm"
      title="The browser needs you to allow access to the sync file again"
      onClick={() => void autoSync.syncNow()}
    >
      <Icon name="rotate" size={14} /> Sync paused – click to resume
    </button>
  );
}

export function TopBar({ content }: { content: ContentRegistry | null }) {
  const [searchOpen, setSearchOpen] = useState(false);
  const sheetRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!searchOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setSearchOpen(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [searchOpen]);

  return (
    <header className="topbar">
      <Link to="/" className="topbar-mark" aria-label="Dashboard">
        <BrandMark size={26} />
      </Link>
      <Breadcrumbs content={content} />
      <div className="topbar-right">
        <div className="topbar-search">
          <SearchBox content={content} shortcut />
        </div>
        <button
          type="button"
          className="btn btn-ghost btn-icon topbar-search-btn"
          aria-label="Search lessons"
          aria-expanded={searchOpen}
          onClick={() => setSearchOpen(true)}
        >
          <Icon name="search" size={18} />
        </button>
        <SyncPausedButton />
        <StatChips />
        <ThemeToggle />
      </div>
      {searchOpen && (
        <div className="search-sheet" ref={sheetRef}>
          <SearchBox content={content} autoFocus onDone={() => setSearchOpen(false)} />
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setSearchOpen(false)}>
            Cancel
          </button>
        </div>
      )}
    </header>
  );
}
