/** Profile: name, achievements, learning history, stats, notes & bookmarks, settings (goal, theme, export/import, sync, reset). */
import { useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ConfirmDialog, EmptyState } from '../components/ui/Feedback';
import { Icon } from '../components/ui/Icon';
import { PageHeader, Section, Stat, StatGrid } from '../components/ui/Page';
import { ProgressBar } from '../components/ui/Progress';
import { useContent } from '../lib/content';
import { buildIndex } from '../lib/curriculum';
import { date, hours, int, minutes, relativeDay, time } from '../lib/format';
import { byDay, learningHistory, totalStudyMinutes } from '../lib/learner';
import {
  achievementCatalog,
  autoSync,
  currentStreak,
  hasSyncFile,
  levelFor,
  longestStreak,
  overallCompletion,
  progress,
  quizAverage,
  solvedCounts,
  syncSupport,
  disconnectSyncFile,
  useAutoSyncState,
  useProgress,
  xpTotal,
} from '../state';
import { useEffect } from 'react';
import { OfflinePanel } from '../pwa/OfflinePanel';

type Tab = 'overview' | 'history' | 'notes' | 'settings';
const TABS: { id: Tab; label: string }[] = [
  { id: 'overview', label: 'Overview' },
  { id: 'history', label: 'History' },
  { id: 'notes', label: 'Notes & bookmarks' },
  { id: 'settings', label: 'Settings' },
];

export default function Profile() {
  const [tab, setTab] = useState<Tab>('overview');
  const s = useProgress();
  const name = s.settings.displayName?.trim();
  return (
    <div className="page">
      <PageHeader
        title={name ? `${name}'s profile` : 'Your profile'}
        lead="Everything here is stored on this device. Export it to move or back it up."
      />
      <div className="tabs" role="tablist" aria-label="Profile sections">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            id={`tab-${t.id}`}
            aria-selected={tab === t.id}
            aria-controls={`panel-${t.id}`}
            tabIndex={tab === t.id ? 0 : -1}
            className="tab"
            onClick={() => setTab(t.id)}
            onKeyDown={(e) => {
              const i = TABS.findIndex((x) => x.id === tab);
              const n = e.key === 'ArrowRight' ? i + 1 : e.key === 'ArrowLeft' ? i - 1 : null;
              if (n === null) return;
              const next = TABS[(n + TABS.length) % TABS.length];
              setTab(next.id);
              requestAnimationFrame(() => document.getElementById(`tab-${next.id}`)?.focus());
            }}
          >
            {t.label}
          </button>
        ))}
      </div>
      <div role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`} className="profile-panel">
        {tab === 'overview' && <Overview />}
        {tab === 'history' && <History />}
        {tab === 'notes' && <NotesBookmarks />}
        {tab === 'settings' && <Settings />}
      </div>
    </div>
  );
}

function Overview() {
  const s = useProgress();
  const { phases, projects, credentials } = useContent();
  const xp = xpTotal(s);
  const lvl = levelFor(xp);
  const solved = solvedCounts(s);
  const overall = overallCompletion(s, phases);
  const avg = quizAverage(s);
  const earned = s.achievements;
  const catalog = achievementCatalog({ phases, projects });
  const projectsDone = Object.values(s.projects).filter((p) => p.status === 'completed').length;
  const creds = credentials.filter((c) => s.credentials[c.id]?.status === 'earned').length;
  const studied = totalStudyMinutes(s);

  return (
    <div className="stack-24">
      <Section title="Level and stats">
        <div className="card stack-16">
          <div className="row row-wrap" style={{ justifyContent: 'space-between' }}>
            <div>
              <strong className="num">Level {lvl.level}</strong> <span className="muted">· {lvl.title}</span>
            </div>
            <span className="muted num">
              {int(xp)} XP · next level at {int(lvl.nextAt)}
            </span>
          </div>
          <ProgressBar value={lvl.progressPct / 100} label="Progress to the next level" />
        </div>
        <StatGrid label="Learning stats">
          <Stat label="Course complete" value={`${overall.pct}%`} sub={`${overall.done} of ${overall.total} lessons`} />
          <Stat label="Current streak" value={`${currentStreak(s)} d`} sub={`Longest ${longestStreak(s)} d`} />
          <Stat label="Time studied" value={studied ? minutes(studied) : null} />
          <Stat label="Quiz average" value={avg === null ? null : `${Math.round(avg * 100)}%`} />
          <Stat label="SQL solved" value={solved.sql} />
          <Stat label="Python solved" value={solved.python} />
          <Stat label="CLI solved" value={solved.cli} />
          <Stat label="Projects done" value={projectsDone} />
          <Stat label="Credentials earned" value={creds} />
        </StatGrid>
      </Section>
      <Section title="Achievements" aside={<span className="muted num">{Object.keys(earned).length} of {catalog.length}</span>}>
        {catalog.length === 0 ? (
          <EmptyState title="No achievements defined yet" />
        ) : (
          <ul className="profile-ach">
            {[...catalog].sort((x, y) => Number(!!earned[y.id]) - Number(!!earned[x.id])).map((a) => {
              const got = earned[a.id];
              return (
                <li key={a.id} className="profile-ach-item" data-earned={!!got}>
                  <Icon name={got ? 'trophy' : 'lock'} />
                  <div>
                    <strong>{a.title}</strong>
                    <p className="muted">{a.description}</p>
                    {got && <span className="profile-ach-date num">Earned {date(got.earnedAt)}</span>}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Section>
    </div>
  );
}

function History() {
  const s = useProgress();
  const { phases, projects } = useContent();
  const idx = useMemo(() => buildIndex(phases), [phases]);
  const events = useMemo(() => learningHistory(s, idx, projects), [s, idx, projects]);
  const [limit, setLimit] = useState(60);
  if (!events.length)
    return (
      <EmptyState title="Nothing in your history yet" action={<Link className="btn btn-primary" to="/roadmap">Start with the roadmap</Link>}>
        Finished lessons, quizzes, exercises, projects and achievements show up here.
      </EmptyState>
    );
  const groups = byDay(events.slice(0, limit));
  return (
    <div className="stack-24">
      {groups.map((g) => (
        <section key={g.day} className="stack-8" aria-label={g.day}>
          <h3 className="profile-day">{relativeDay(g.items[0].at)}</h3>
          <ul className="profile-list">
            {g.items.map((e, i) => (
              <li key={`${e.at}-${i}`} className="profile-item">
                <span className="pill pill-outline">{e.kind}</span>
                <div className="profile-item-main">
                  {e.path ? <Link to={e.path}>{e.title}</Link> : <strong>{e.title}</strong>}
                  {e.detail && <span className="muted"> · {e.detail}</span>}
                </div>
                <span className="muted num">{time(e.at)}</span>
              </li>
            ))}
          </ul>
        </section>
      ))}
      {limit < events.length && (
        <button type="button" className="btn btn-secondary" onClick={() => setLimit(limit + 60)}>
          Show older ({events.length - limit} more)
        </button>
      )}
    </div>
  );
}

function NotesBookmarks() {
  const s = useProgress();
  const { phases } = useContent();
  const idx = useMemo(() => buildIndex(phases), [phases]);
  const marks = Object.entries(s.bookmarks)
    .filter(([, b]) => !b.removed)
    .sort((a, b) => Date.parse(b[1].at) - Date.parse(a[1].at));
  const notes = Object.entries(s.notes)
    .filter(([, n]) => n.md.trim())
    .sort((a, b) => Date.parse(b[1].updatedAt) - Date.parse(a[1].updatedAt));
  const title = (id: string) => idx.lessonById.get(id);
  return (
    <div className="stack-24">
      <Section title="Bookmarks" aside={<span className="muted num">{marks.length}</span>}>
        {marks.length === 0 ? (
          <EmptyState title="No bookmarks">Use the bookmark button in a lesson to save it here.</EmptyState>
        ) : (
          <ul className="profile-list">
            {marks.map(([id, b]) => {
              const e = title(id);
              return (
                <li key={id} className="profile-item">
                  <Icon name="bookmark" />
                  <div className="profile-item-main">
                    {e ? <Link to={e.path}>{e.lesson.title}</Link> : <span className="muted">A lesson that is no longer in the curriculum</span>}
                    {e && <span className="muted"> · Phase {e.phase.number} · {e.module.title}</span>}
                  </div>
                  <span className="muted num">{date(b.at)}</span>
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => progress.toggleBookmark(id)}>
                    Remove
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </Section>
      <Section title="Notes" aside={<span className="muted num">{notes.length}</span>}>
        {notes.length === 0 ? (
          <EmptyState title="No notes yet">Write notes in the editor at the bottom of any lesson.</EmptyState>
        ) : (
          <ul className="stack-12 profile-notes">
            {notes.map(([id, n]) => {
              const e = title(id);
              return (
                <li key={id} className="card stack-8">
                  <div className="row row-wrap" style={{ justifyContent: 'space-between' }}>
                    {e ? <Link to={e.path}><strong>{e.lesson.title}</strong></Link> : <strong>Removed lesson</strong>}
                    <span className="muted num">{date(n.updatedAt)}</span>
                  </div>
                  <p className="profile-note-text">{n.md}</p>
                </li>
              );
            })}
          </ul>
        )}
      </Section>
    </div>
  );
}

function Settings() {
  const s = useProgress();
  const fileRef = useRef<HTMLInputElement>(null);
  const [name, setName] = useState(s.settings.displayName ?? '');
  const [msg, setMsg] = useState<{ tone: 'ok' | 'err'; text: string } | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const [hasFile, setHasFile] = useState(false);
  const [busy, setBusy] = useState(false);
  const support = syncSupport();
  const auto = useAutoSyncState(autoSync);
  useEffect(() => {
    void hasSyncFile().then(setHasFile);
  }, []);

  const exportFile = () => {
    const blob = new Blob([progress.exportJson()], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `academy-progress-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setMsg({ tone: 'ok', text: 'Progress exported.' });
  };
  const importFile = async (f: File | undefined) => {
    if (!f) return;
    try {
      const r = progress.importJson(await f.text());
      setMsg({ tone: 'ok', text: `Imported: ${r.added} new, ${r.updated} updated, ${r.skipped} skipped.` });
    } catch (e) {
      setMsg({ tone: 'err', text: e instanceof Error ? e.message : 'That file could not be imported.' });
    }
    if (fileRef.current) fileRef.current.value = '';
  };

  return (
    <div className="stack-24 profile-settings">
      <Section title="You">
        <div className="card stack-16">
          <label className="field">
            <span className="field-label">Display name</span>
            <input
              className="input"
              value={name}
              maxLength={40}
              onChange={(e) => setName(e.target.value)}
              onBlur={() => name.trim() !== (s.settings.displayName ?? '') && progress.updateSettings({ displayName: name.trim() })}
            />
          </label>
          <label className="field">
            <span className="field-label">Daily goal</span>
            <select
              className="select"
              value={s.settings.dailyGoalMinutes}
              onChange={(e) => progress.updateSettings({ dailyGoalMinutes: Number(e.target.value) })}
            >
              {[...new Set([10, 15, 20, 30, 45, 60, 90, 120, s.settings.dailyGoalMinutes])].sort((a, b) => a - b).map((m) => (
                <option key={m} value={m}>
                  {m < 60 ? `${m} minutes a day` : `${hours(m / 60)} a day`}
                </option>
              ))}
            </select>
            <span className="field-hint">Counts only time with a lesson or exercise open and you active.</span>
          </label>
          <label className="field">
            <span className="field-label">Theme</span>
            <select
              className="select"
              value={s.settings.theme}
              onChange={(e) => progress.updateSettings({ theme: e.target.value as 'system' | 'light' | 'dark' })}
            >
              <option value="system">Match my system</option>
              <option value="light">Light</option>
              <option value="dark">Dark</option>
            </select>
          </label>
        </div>
      </Section>

      <Section title="Back up and sync">
        <div className="card stack-16">
          <div className="row row-wrap">
            <button type="button" className="btn btn-secondary" onClick={exportFile}>
              <Icon name="download" /> Export progress
            </button>
            <button type="button" className="btn btn-secondary" onClick={() => fileRef.current?.click()}>
              <Icon name="upload" /> Import progress
            </button>
            <input
              ref={fileRef}
              type="file"
              accept="application/json,.json"
              hidden
              onChange={(e) => void importFile(e.target.files?.[0])}
            />
          </div>
          <p className="field-hint">Importing merges with what is here: the newer record wins and nothing is deleted.</p>
          {support.supported ? (
            <div className="row row-wrap">
              <button
                type="button"
                className="btn btn-secondary"
                onClick={async () => {
                  const ok = await progress.connectSyncFile();
                  setHasFile(ok || hasFile);
                  setMsg(ok ? { tone: 'ok', text: 'Sync file connected. It now syncs automatically.' } : { tone: 'err', text: 'No file was connected.' });
                  if (ok) await autoSync.connected();
                }}
              >
                <Icon name="link" /> {hasFile ? 'Choose another sync file' : 'Connect sync file'}
              </button>
              <button
                type="button"
                className="btn btn-primary"
                disabled={!hasFile || busy || auto.status === 'syncing'}
                onClick={async () => {
                  setBusy(true);
                  setMsg(null);
                  await autoSync.syncNow();
                  setBusy(false);
                }}
              >
                Sync now
              </button>
              {hasFile && (
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={async () => {
                    await disconnectSyncFile();
                    autoSync.disconnected();
                    setHasFile(false);
                    setMsg({ tone: 'ok', text: 'Sync file disconnected.' });
                  }}
                >
                  Disconnect
                </button>
              )}
            </div>
          ) : (
            <p className="field-hint">{support.message}</p>
          )}
          {support.supported && hasFile && <AutoSyncLine />}
          {msg && (
            <p role="status" className={msg.tone === 'err' ? 'field-error' : 'muted'}>
              {msg.text}
            </p>
          )}
        </div>
      </Section>

      <OfflinePanel />

      <Section title="Reset">
        <div className="card stack-12">
          <p className="muted">Deletes all progress, notes, bookmarks and settings on this device. Export first if you may want it back.</p>
          <div>
            <button type="button" className="btn btn-danger" onClick={() => setConfirmReset(true)}>
              <Icon name="trash" /> Reset all progress
            </button>
          </div>
        </div>
      </Section>
      <ConfirmDialog
        open={confirmReset}
        title="Reset all progress?"
        confirmLabel="Delete everything"
        danger
        typeToConfirm="reset"
        onClose={() => setConfirmReset(false)}
        onConfirm={() => {
          progress.resetAll();
          setConfirmReset(false);
          setName('');
          if (hasFile) {
            // Otherwise the next automatic sync would merge the old progress back in from the file.
            void disconnectSyncFile();
            autoSync.disconnected();
            setHasFile(false);
            setMsg({ tone: 'ok', text: 'Progress reset. The sync file was disconnected; it still holds the old progress.' });
          } else {
            setMsg({ tone: 'ok', text: 'Progress reset.' });
          }
        }}
      >
        This cannot be undone.
      </ConfirmDialog>
    </div>
  );
}

/** Automatic sync status under the sync buttons. */
function AutoSyncLine() {
  const a = useAutoSyncState(autoSync);
  const last = a.lastSyncedAt ? `Last sync: ${relativeDay(a.lastSyncedAt)}, ${time(a.lastSyncedAt)}.` : '';
  if (a.status === 'paused') {
    return (
      <p role="status" className="field-error">
        Automatic sync is paused: the browser needs you to allow access to the sync file again. Press “Sync now” and choose Allow.
      </p>
    );
  }
  if (a.status === 'error') return <p role="status" className="field-error">{a.message}</p>;
  if (a.status === 'syncing') return <p role="status" className="muted">Syncing…</p>;
  return (
    <p role="status" className="muted">
      Syncs automatically when the app opens, a few seconds after each change, and when you leave it. {last}{' '}
      {a.message}
    </p>
  );
}
