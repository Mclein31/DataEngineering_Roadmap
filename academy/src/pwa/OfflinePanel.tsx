/** Profile → Settings: save the whole app for offline use, see what is stored, remove it. */
import { useCallback, useEffect, useRef, useState } from 'react';
import { ConfirmDialog } from '../components/ui/Feedback';
import { Icon } from '../components/ui/Icon';
import { ProgressBar } from '../components/ui/Progress';
import { Section } from '../components/ui/Page';
import { loadContent } from '../lib/content';
import { date, plural, time } from '../lib/format';
import {
  appRootsFromDocument,
  checkStorage,
  downloadOffline,
  formatBytes,
  planOffline,
  removeOffline,
  verifyOffline,
  type DownloadProgress,
  type DownloadResult,
  type OfflineEnv,
  type OfflineKind,
  type OfflinePlan,
  type OfflineStatus,
  type StorageCheck,
} from './offline';
import { offlineSupport, requestPersistentStorage, serviceWorkerControls, STORAGE_CHANGED_EVENT, storageEstimate } from './register';
import { StoragePanel } from './StoragePanel';

type View =
  | { kind: 'idle' }
  | { kind: 'planning'; step: string }
  | { kind: 'planned'; plan: OfflinePlan; storage: StorageCheck }
  | { kind: 'downloading'; plan: OfflinePlan; progress: DownloadProgress; persist: string }
  | { kind: 'failed'; plan: OfflinePlan; result: DownloadResult; storage: StorageCheck }
  | { kind: 'error'; message: string };

function makeEnv(): OfflineEnv {
  const here = new URL(document.baseURI);
  here.hash = '';
  return { fetch: (...a) => window.fetch(...a), caches: window.caches, baseUrl: new URL('./', here).href };
}

const KIND_LABEL: Record<OfflineKind, string> = {
  app: 'The app, SQL engine and fonts',
  shell: 'Page shell and icons',
  python: 'Python runtime',
  package: 'Python packages',
  diagram: 'Diagram renderer',
};

function summarize(plan: OfflinePlan) {
  const rows = new Map<OfflineKind, { files: number; bytes: number }>();
  for (const it of plan.items) {
    const r = rows.get(it.kind) ?? { files: 0, bytes: 0 };
    r.files += 1;
    r.bytes += it.bytes;
    rows.set(it.kind, r);
  }
  return (['app', 'shell', 'python', 'package', 'diagram'] as OfflineKind[]).flatMap((k) =>
    rows.has(k) ? [{ kind: k, ...rows.get(k)! }] : [],
  );
}

function useOnline(): boolean {
  const [online, setOnline] = useState(() => navigator.onLine);
  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  }, []);
  return online;
}

export function OfflinePanel() {
  const support = offlineSupport();
  const online = useOnline();
  const [status, setStatus] = useState<OfflineStatus | null>(null);
  const [view, setView] = useState<View>({ kind: 'idle' });
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [note, setNote] = useState('');
  const abortRef = useRef<AbortController | null>(null);

  const refresh = useCallback(async () => {
    if (!support.supported) return;
    const env = makeEnv();
    const persisted = navigator.storage?.persisted ? await navigator.storage.persisted().catch(() => null) : null;
    setStatus(
      await verifyOffline(env, {
        entry: appRootsFromDocument(document, env.baseUrl).entry,
        persisted,
        controlled: !!navigator.serviceWorker?.controller,
      }),
    );
  }, [support.supported]);

  useEffect(() => {
    void refresh();
    return () => abortRef.current?.abort();
  }, [refresh]);

  const plan = async () => {
    setNote('');
    setView({ kind: 'planning', step: 'Starting…' });
    try {
      if (!(await serviceWorkerControls())) {
        throw new Error('The offline worker is not controlling this page yet. Reload the page once while online, then try again.');
      }
      const env = makeEnv();
      const content = await loadContent();
      const p = await planOffline(env, { phases: content.phases, projects: content.projects, document }, (step) =>
        setView({ kind: 'planning', step }),
      );
      setView({ kind: 'planned', plan: p, storage: checkStorage(await storageEstimate(), p.storageBytes) });
    } catch (e) {
      setView({ kind: 'error', message: e instanceof Error ? e.message : 'The file list could not be built.' });
    }
  };

  const download = async (p: OfflinePlan) => {
    const storage = checkStorage(await storageEstimate(), p.storageBytes);
    if (!storage.ok) {
      setView({ kind: 'failed', plan: p, result: { ok: false, cancelled: false, failed: [], bytes: 0 }, storage });
      return;
    }
    // Ask after the estimate, from the click: Firefox shows a prompt, Chromium decides from engagement.
    const persisted = await requestPersistentStorage();
    window.dispatchEvent(new Event(STORAGE_CHANGED_EVENT));
    const persist = persisted ? 'Storage is marked persistent.' : 'The browser did not mark the storage persistent. See Storage protection above for what to do.';
    const ctl = new AbortController();
    abortRef.current = ctl;
    setView({
      kind: 'downloading',
      plan: p,
      persist,
      progress: { filesDone: 0, filesTotal: p.items.length, bytesDone: 0, bytesTotal: p.totalBytes, failed: 0, current: [] },
    });
    try {
      const result = await downloadOffline(makeEnv(), p, {
        signal: ctl.signal,
        onProgress: (progress) => setView({ kind: 'downloading', plan: p, progress, persist }),
      });
      await refresh();
      if (result.ok) {
        setNote('Everything is saved for offline use.');
        setView({ kind: 'idle' });
      } else if (result.cancelled) {
        setNote('Stopped. Files already saved are kept, so the next try continues where this one stopped.');
        setView({ kind: 'idle' });
      } else {
        setView({ kind: 'failed', plan: p, result, storage });
      }
    } catch (e) {
      await refresh();
      setView({ kind: 'error', message: e instanceof Error ? e.message : 'The download stopped unexpectedly.' });
    } finally {
      abortRef.current = null;
    }
  };

  const remove = async () => {
    try {
      await removeOffline(makeEnv());
      setNote('Offline files removed. The next visit needs a connection; Python and diagrams download again when you first use them.');
    } catch (e) {
      setNote(e instanceof Error ? `Could not remove the files: ${e.message}` : 'Could not remove the files.');
    }
    setView({ kind: 'idle' });
    await refresh();
  };

  const busy = view.kind === 'planning' || view.kind === 'downloading';
  const hasFiles = !!status && status.state !== 'none';
  const actionLabel =
    status?.state === 'incomplete'
      ? 'Repair offline files'
      : status?.state === 'outdated'
        ? 'Update offline files'
        : status?.state === 'ready'
          ? 'Refresh offline files'
          : 'Make available offline';

  return (
    <>
    <StoragePanel />
    <Section title="Offline use">
      <div className="card stack-16 offline-panel">
        <p className="muted">
          Saves everything the app can need so it works with no connection: the app, the SQL engine, the Python runtime with the packages
          your exercises use, and the diagram renderer. Your progress is already on this device.
        </p>

        {!support.supported ? (
          <p className="field-hint">{support.reason}</p>
        ) : (
          <>
            <StatusLine status={status} />

            {view.kind === 'idle' && (
              <div className="row row-wrap">
                <button type="button" className="btn btn-primary" disabled={!online || busy} onClick={() => void plan()}>
                  <Icon name="download" /> {actionLabel}
                </button>
                {hasFiles && (
                  <>
                    <button type="button" className="btn btn-secondary" onClick={() => void refresh()}>
                      <Icon name="sync" /> Check again
                    </button>
                    <button type="button" className="btn btn-ghost" onClick={() => setConfirmRemove(true)}>
                      <Icon name="trash" /> Remove offline files
                    </button>
                  </>
                )}
              </div>
            )}
            {view.kind === 'idle' && !online && (
              <p className="field-hint">You are offline now. Connect to download; saved files keep working.</p>
            )}

            {view.kind === 'planning' && (
              <p role="status" className="muted">
                {view.step}
              </p>
            )}

            {view.kind === 'planned' && (
              <div className="stack-12">
                <PlanTable plan={view.plan} />
                <p className={view.storage.ok ? 'field-hint' : 'field-error'} role={view.storage.ok ? undefined : 'alert'}>
                  {view.storage.message}
                </p>
                <div className="row row-wrap">
                  <button type="button" className="btn btn-primary" disabled={!view.storage.ok || !online} onClick={() => void download(view.plan)}>
                    <Icon name="download" />{' '}
                    {view.plan.remainingFiles === 0
                      ? 'Confirm saved files'
                      : `Download ${view.plan.approximate ? 'about ' : ''}${formatBytes(view.plan.remainingBytes)}`}
                  </button>
                  <button type="button" className="btn btn-secondary" onClick={() => setView({ kind: 'idle' })}>
                    Cancel
                  </button>
                </div>
              </div>
            )}

            {view.kind === 'downloading' && (
              <div className="stack-8">
                <ProgressBar
                  label="Offline download"
                  value={view.progress.bytesTotal ? view.progress.bytesDone / view.progress.bytesTotal : 0}
                />
                <p role="status" className="num">
                  {view.progress.filesDone} of {view.progress.filesTotal} files · {formatBytes(view.progress.bytesDone)} of{' '}
                  {formatBytes(view.progress.bytesTotal)}
                  {view.progress.failed > 0 && <span className="field-error"> · {plural(view.progress.failed, 'file')} failing</span>}
                </p>
                <p className="field-hint offline-current" aria-hidden="true">
                  {view.progress.current.slice(0, 3).join(' · ')}
                </p>
                <p className="field-hint">{view.persist}</p>
                <div>
                  <button type="button" className="btn btn-secondary" onClick={() => abortRef.current?.abort()}>
                    Stop
                  </button>
                </div>
              </div>
            )}

            {view.kind === 'failed' && (
              <div className="stack-12">
                {!view.storage.ok ? (
                  <p className="field-error" role="alert">
                    {view.storage.message}
                  </p>
                ) : (
                  <>
                    <p className="field-error" role="alert">
                      {plural(view.result.failed.length, 'file')} could not be downloaded. Files already saved are kept.
                    </p>
                    <ul className="offline-failures">
                      {view.result.failed.slice(0, 5).map((f) => (
                        <li key={f.item.url}>
                          <span className="mono">{f.item.url.slice(f.item.url.lastIndexOf('/') + 1)}</span> <span className="muted">· {f.error}</span>
                        </li>
                      ))}
                      {view.result.failed.length > 5 && <li className="muted">and {view.result.failed.length - 5} more</li>}
                    </ul>
                  </>
                )}
                <div className="row row-wrap">
                  <button type="button" className="btn btn-primary" disabled={!online} onClick={() => void download(view.plan)}>
                    <Icon name="rotate" /> Retry
                  </button>
                  <button type="button" className="btn btn-secondary" onClick={() => setView({ kind: 'idle' })}>
                    Close
                  </button>
                </div>
              </div>
            )}

            {view.kind === 'error' && (
              <div className="stack-12">
                <p className="field-error" role="alert">
                  {view.message}
                </p>
                <div className="row row-wrap">
                  <button type="button" className="btn btn-primary" disabled={!online} onClick={() => void plan()}>
                    <Icon name="rotate" /> Try again
                  </button>
                  <button type="button" className="btn btn-secondary" onClick={() => setView({ kind: 'idle' })}>
                    Close
                  </button>
                </div>
              </div>
            )}

            {note && (
              <p role="status" className="muted">
                {note}
              </p>
            )}
          </>
        )}
      </div>
      <ConfirmDialog
        open={confirmRemove}
        title="Remove offline files?"
        confirmLabel="Remove files"
        danger
        onClose={() => setConfirmRemove(false)}
        onConfirm={() => void remove()}
      >
        This frees the saved app, Python and diagram files. Your progress, notes and settings are not touched. The app needs a connection on its
        next visit, and you can save the files again at any time.
      </ConfirmDialog>
    </Section>
    </>
  );
}

function StatusLine({ status }: { status: OfflineStatus | null }) {
  if (!status) return <p className="muted">Checking what is stored…</p>;
  const when = `${date(status.checkedAt)}, ${time(status.checkedAt)}`;
  if (status.state === 'ready') {
    return (
      <div className="stack-4">
        <p className="offline-ready" role="status">
          <Icon name="check" /> <strong>Ready offline</strong>{' '}
          <span className="num">
            ({formatBytes(status.bytes)}, checked {when})
          </span>
        </p>
        <p className="field-hint">
          {plural(status.files, 'file')} verified in this browser's Cache Storage.{' '}
          {status.persisted === true && 'The browser has marked the storage persistent.'}
          {status.persisted === false && 'The browser has not marked the storage persistent, so it may clear the files if the disk is low (see Storage protection).'}
          {!status.controlled && ' Reload the page once so the offline worker takes control.'}
        </p>
      </div>
    );
  }
  if (status.state === 'none') {
    return (
      <p className="field-hint">
        <Icon name="info" /> Not saved yet. Checked {when}.
      </p>
    );
  }
  return (
    <p className="field-error" role="status">
      <Icon name="alert" /> {status.state === 'incomplete' ? 'Offline files are incomplete.' : 'Offline files are out of date.'} {status.detail}
    </p>
  );
}

function PlanTable({ plan }: { plan: OfflinePlan }) {
  const rows = summarize(plan);
  return (
    <div className="stack-8">
      <table className="offline-table">
        <caption className="sr-only">What will be saved, with download sizes</caption>
        <tbody>
          {rows.map((r) => (
            <tr key={r.kind}>
              <th scope="row">{KIND_LABEL[r.kind]}</th>
              <td className="num">{plural(r.files, 'file')}</td>
              <td className="num">{formatBytes(r.bytes)}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <th scope="row">Total download</th>
            <td className="num">{plural(plan.items.length, 'file')}</td>
            <td className="num">
              {plan.approximate ? 'about ' : ''}
              {formatBytes(plan.totalBytes)}
            </td>
          </tr>
        </tfoot>
      </table>
      <p className="field-hint">
        Python packages: {plan.packages.length ? plan.packages.join(', ') : 'none'}.{' '}
        {plan.remainingFiles === 0
          ? 'Every file is already stored; confirming writes the offline record.'
          : `${plural(plan.items.length - plan.remainingFiles, 'file')} already stored; ${formatBytes(plan.remainingBytes)} still to download.`}
        {plan.storageBytes > plan.remainingBytes &&
          ` The browser stores the Python files uncompressed, so they will take up to about ${formatBytes(plan.storageBytes)} on disk; the exact figure is shown when it is done.`}
      </p>
    </div>
  );
}
