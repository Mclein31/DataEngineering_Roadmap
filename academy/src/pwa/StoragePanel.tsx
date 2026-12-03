/** Profile → Settings: is this site's storage (progress + offline files) protected from the browser, and what to do if not. */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Icon } from '../components/ui/Icon';
import { Section } from '../components/ui/Page';
import { exportProgressFile } from './exportProgress';
import { buildAdvice, describeAsk, detectBrowser, PERSISTENCE_SOURCES, RULES_CHECKED_ON, type StorageContext } from './persistence';
import { askForPersistence, readPersisted, STORAGE_CHANGED_EVENT } from './register';

function isStandalone(): boolean {
  try {
    return window.matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
  } catch {
    return false;
  }
}

export function StoragePanel() {
  const browser = useMemo(
    () => detectBrowser(navigator.userAgent, { brave: !!(navigator as Navigator & { brave?: unknown }).brave }),
    [],
  );
  const [persisted, setPersisted] = useState<boolean | null | undefined>(undefined); // undefined = not read yet
  const [asking, setAsking] = useState(false);
  const [note, setNote] = useState('');
  const [exported, setExported] = useState('');

  const refresh = useCallback(async () => setPersisted(await readPersisted()), []);

  useEffect(() => {
    void refresh();
    const on = () => void refresh();
    window.addEventListener(STORAGE_CHANGED_EVENT, on);
    window.addEventListener('focus', on);
    return () => {
      window.removeEventListener(STORAGE_CHANGED_EVENT, on);
      window.removeEventListener('focus', on);
    };
  }, [refresh]);

  const ask = async () => {
    setAsking(true);
    setNote('');
    const r = await askForPersistence();
    setPersisted(r.persisted);
    setNote(describeAsk({ granted: r.granted, error: r.error }, browser.family));
    setAsking(false);
    window.dispatchEvent(new Event(STORAGE_CHANGED_EVENT));
  };

  const exportNow = () => {
    try {
      setExported(`Saved ${exportProgressFile()}. Keep it somewhere outside the browser (a synced folder, a USB stick).`);
    } catch (e) {
      setExported(e instanceof Error ? `Could not export: ${e.message}` : 'Could not export.');
    }
  };

  if (persisted === undefined) {
    return (
      <Section title="Storage protection">
        <div className="card">
          <p className="muted">Asking the browser…</p>
        </div>
      </Section>
    );
  }

  const ctx: StorageContext = {
    browser,
    persisted,
    canAsk: typeof navigator.storage?.persist === 'function',
    hostname: location.hostname,
    protocol: location.protocol,
    standalone: isStandalone(),
  };
  const advice = buildAdvice(ctx);
  const good = advice.status === 'persistent';

  return (
    <Section title="Storage protection">
      <div className="card stack-16">
        <p className={good ? 'offline-ready' : 'field-error'} role="status">
          <Icon name={good ? 'check' : 'alert'} /> <strong>{advice.headline}</strong>
        </p>
        <p className="muted">{advice.detail}</p>

        {advice.steps.length > 0 && (
          <div className="stack-8">
            <p className="field-label">How to get it in {browser.name}</p>
            <ol className="stack-8">
              {advice.steps.map((s) => (
                <li key={s}>{s}</li>
              ))}
            </ol>
          </div>
        )}

        {advice.warning && (
          <p className="field-error" role="alert">
            <Icon name="alert" /> {advice.warning}
          </p>
        )}

        <div className="row row-wrap">
          {advice.canAsk && (
            <button type="button" className="btn btn-primary" disabled={asking} onClick={() => void ask()}>
              <Icon name="rotate" /> {asking ? 'Asking…' : 'Ask the browser again'}
            </button>
          )}
          {advice.offerExport && (
            <button type="button" className={advice.canAsk ? 'btn btn-secondary' : 'btn btn-primary'} onClick={exportNow}>
              <Icon name="download" /> Export progress now
            </button>
          )}
          <button type="button" className="btn btn-ghost" onClick={() => void refresh()}>
            <Icon name="sync" /> Check again
          </button>
        </div>
        {note && (
          <p role="status" className="muted">
            {note}
          </p>
        )}
        {exported && (
          <p role="status" className="muted">
            {exported}
          </p>
        )}

        <details>
          <summary className="field-hint">Where these rules come from (read {RULES_CHECKED_ON})</summary>
          <ul className="stack-4">
            {PERSISTENCE_SOURCES.map((s) => (
              <li key={s.url}>
                <a href={s.url} target="_blank" rel="noreferrer">
                  {s.label}
                </a>
              </li>
            ))}
            <li className="field-hint">The Chromium rules (installed apps, engagement, bookmarks) are read from its source code, chrome/browser/storage/persistent_storage_permission_context.cc, and were checked in Chrome for Testing 159 and Chrome 155.</li>
          </ul>
        </details>
      </div>
    </Section>
  );
}
