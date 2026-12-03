import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Icon, type IconName } from '../components/ui/Icon';
import { ProgressBar } from '../components/ui/Progress';
import { credentials, phases } from '../content';
import type { Credential, CredentialType } from '../content/types';
import { date } from '../lib/format';
import { phasePath } from '../lib/curriculum';
import { localDate, progress, useProgress, type CredentialStatus } from '../state';
import {
  LEVEL_INFO,
  STATUS_OPTIONS,
  TYPE_INFO,
  TYPE_ORDER,
  checkEvidenceUrl,
  isPriceStale,
  issuerKey,
  matchesFilters,
  monthsSince,
  readiness,
  safeHttpUrl,
  type CertFilters,
} from './CertificationsPage.model';
import { CERT_LEVELS, levelCounts, parseLevelParam, type CertLevel } from './certTabs';
import './CertificationsPage.css';

const TYPE_ICON: Record<CredentialType, IconName> = {
  'course-completion': 'lesson',
  'skill-badge': 'star',
  'professional-certification': 'certifications',
  'proctored-exam': 'lock',
};
const TYPE_PILL: Record<CredentialType, string> = {
  'course-completion': 'pill',
  'skill-badge': 'pill pill-info',
  'professional-certification': 'pill pill-accent',
  'proctored-exam': 'pill pill-success',
};

function TypeBadge({ type }: { type: CredentialType }) {
  return (
    <span className={TYPE_PILL[type]} title={TYPE_INFO[type].meaning}>
      <Icon name={TYPE_ICON[type]} />
      {TYPE_INFO[type].label}
    </span>
  );
}

/* ------------------------------ status control ------------------------------ */

function EvidenceFields({ credential, earnedOn, evidenceUrl }: { credential: Credential; earnedOn: string; evidenceUrl: string }) {
  const uid = useId();
  const [url, setUrl] = useState(evidenceUrl);
  const [error, setError] = useState('');
  useEffect(() => setUrl(evidenceUrl), [evidenceUrl]);
  const commitUrl = () => {
    const check = checkEvidenceUrl(url);
    if (!check.ok) {
      setError(check.message);
      return;
    }
    setError('');
    if (check.url !== evidenceUrl) progress.setCredentialStatus(credential.id, 'earned', { evidenceUrl: check.url });
  };
  return (
    <div className="cert-evidence">
      <label className="field">
        <span className="field-label">Date earned</span>
        <input
          className="input"
          type="date"
          value={earnedOn}
          max={localDate(new Date())}
          onChange={(e) => e.target.value && progress.setCredentialStatus(credential.id, 'earned', { earnedOn: e.target.value })}
        />
      </label>
      <label className="field">
        <span className="field-label">Evidence link (optional)</span>
        <input
          className="input"
          type="url"
          inputMode="url"
          autoComplete="off"
          spellCheck={false}
          value={url}
          placeholder="https://www.credly.com/badges/…"
          aria-invalid={error ? true : undefined}
          aria-describedby={`${uid}-msg`}
          onChange={(e) => {
            setUrl(e.target.value);
            if (error) setError('');
          }}
          onBlur={commitUrl}
          onKeyDown={(e) => e.key === 'Enter' && commitUrl()}
        />
        <span id={`${uid}-msg`} className={error ? 'field-error' : 'field-hint'}>
          {error || 'A badge or verification page. Saved on this device only.'}
        </span>
      </label>
    </div>
  );
}

function StatusControl({ credential }: { credential: Credential }) {
  const snap = useProgress();
  const rec = snap.credentials[credential.id];
  const set = (status: CredentialStatus) => {
    if (rec?.status === status) return;
    progress.setCredentialStatus(credential.id, status, status === 'earned' && !rec?.earnedOn ? { earnedOn: localDate(new Date()) } : {});
  };
  return (
    <div className="cert-status">
      <div role="group" aria-label={`Your status for ${credential.name}`} className="segmented cert-segmented">
        {STATUS_OPTIONS.map((o) => (
          <button key={o.id} type="button" aria-pressed={rec?.status === o.id} onClick={() => set(o.id)}>
            {o.id === 'earned' && rec?.status === 'earned' && <Icon name="check" />}
            {o.label}
          </button>
        ))}
      </div>
      {!rec && <p className="field-hint">Not tracked yet.</p>}
      {rec?.status === 'earned' && <EvidenceFields credential={credential} earnedOn={rec.earnedOn ?? ''} evidenceUrl={rec.evidenceUrl ?? ''} />}
    </div>
  );
}

/* ------------------------------ one entry ------------------------------ */

function CredentialCard({ c, open, onToggle }: { c: Credential; open: boolean; onToggle: () => void }) {
  const snap = useProgress();
  const uid = useId();
  const ready = useMemo(() => readiness(c, snap, phases), [c, snap]);
  const stale = isPriceStale(c.costVerifiedOn);
  const status = snap.credentials[c.id]?.status;
  return (
    <article className="card cert" data-status={status}>
      <header className="cert-head">
        <div className="stack-4">
          <h3 className="cert-name">{c.name}</h3>
          <p className="muted cert-issuer">{c.issuer}</p>
        </div>
        <div className="row row-wrap cert-badges">
          <TypeBadge type={c.type} />
          <span className={c.free ? 'pill pill-success' : 'pill'}>{c.free ? 'Free' : 'Paid'}</span>
        </div>
      </header>

      <p className="cert-relevance">{c.relevance}</p>

      <dl className="cert-facts">
        <div>
          <dt>Preparation</dt>
          <dd className="num">{c.prepHours} h</dd>
        </div>
        <div>
          <dt>Cost</dt>
          <dd>
            {c.cost}
            <span className="cert-checked muted">
              Price checked on <span className="num">{date(`${c.costVerifiedOn}T00:00:00`)}</span>
            </span>
          </dd>
        </div>
      </dl>
      {stale && (
        <p className="cert-stale" role="note">
          <Icon name="alert" />
          <span>
            Price last checked {monthsSince(c.costVerifiedOn)} months ago (on {date(`${c.costVerifiedOn}T00:00:00`)}). It may have changed: confirm on the official page before you pay.
          </span>
        </p>
      )}

      <div className="cert-readiness" data-level={ready.level}>
        {ready.phases.length > 0 && (
          <div className="cert-phases">
            <span className="muted">Related phases</span>
            <ul>
              {ready.phases.map((p) => (
                <li key={p.number}>
                  {p.phaseId ? <Link to={phasePath(p.phaseId)}>Phase {p.number}: {p.title}</Link> : <span>Phase {p.number}</span>}
                  <span className="muted num"> {p.pct}%</span>
                </li>
              ))}
            </ul>
          </div>
        )}
        {ready.phases.length > 0 && <ProgressBar value={ready.pct / 100} label={`Related lessons completed for ${c.name}`} size="sm" tone={ready.level === 'ready' ? 'done' : 'accent'} />}
        <p className="cert-hint">
          <Icon name={ready.level === 'ready' ? 'check-circle' : ready.level === 'none' ? 'info' : 'target'} />
          <span>{ready.hint}</span>
        </p>
      </div>

      <StatusControl credential={c} />

      <div className="cert-actions row row-wrap">
        <button type="button" className="btn btn-ghost btn-sm" aria-expanded={open} aria-controls={`${uid}-more`} onClick={onToggle}>
          <Icon name="chevron-down" className={open ? 'cert-chev cert-chev-open' : 'cert-chev'} />
          {open ? 'Hide outcomes and prerequisites' : 'Outcomes and prerequisites'}
        </button>
        <span className="spacer" />
        {safeHttpUrl(c.url) && (
          <a className="btn btn-secondary btn-sm" href={c.url} target="_blank" rel="noopener noreferrer">
            Official page
            <Icon name="external" />
            <span className="sr-only"> (opens in a new tab)</span>
          </a>
        )}
      </div>

      {open && (
        <div id={`${uid}-more`} className="cert-more">
          <div>
            <h4>What you can do afterwards</h4>
            <ul className="cert-bullets">
              {c.outcomes.map((o) => (
                <li key={o}>{o}</li>
              ))}
            </ul>
          </div>
          <div>
            <h4>Prerequisites</h4>
            {c.prerequisites.length === 0 ? (
              <p className="muted">None listed.</p>
            ) : (
              <ul className="cert-bullets">
                {c.prerequisites.map((o) => (
                  <li key={o}>{o}</li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </article>
  );
}

/* ------------------------------ page ------------------------------ */

export default function CertificationsPage() {
  const snap = useProgress();
  const [params, setParams] = useSearchParams();
  const f: CertFilters = {
    q: params.get('q') ?? '',
    issuer: params.get('issuer') ?? '',
    type: params.get('type') ?? '',
    cost: params.get('cost') ?? '',
    phase: params.get('phase') ?? '',
    level: '', // the level is the selected tab, not a filter
    status: params.get('status') ?? '',
  };
  const set = (key: keyof CertFilters, value: string) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (value) next.set(key, value);
        else next.delete(key);
        return next;
      },
      { replace: true },
    );
  const level: CertLevel = parseLevelParam(params.get('level'));
  const active = Object.values(f).some(Boolean);
  const tabRefs = useRef<Record<number, HTMLButtonElement | null>>({});
  const selectLevel = (l: CertLevel, focus = false) => {
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.set('level', String(l));
        return next;
      },
      { replace: true },
    );
    if (focus) tabRefs.current[l]?.focus();
  };
  const onTabKey = (e: KeyboardEvent<HTMLButtonElement>) => {
    const i = CERT_LEVELS.indexOf(level);
    const next =
      e.key === 'ArrowRight' ? CERT_LEVELS[(i + 1) % 3] : e.key === 'ArrowLeft' ? CERT_LEVELS[(i + 2) % 3] : e.key === 'Home' ? CERT_LEVELS[0] : e.key === 'End' ? CERT_LEVELS[2] : null;
    if (!next) return;
    e.preventDefault();
    selectLevel(next, true);
  };
  /** Clearing the filters keeps the tab. */
  const clearFilters = () => setParams(params.get('level') ? { level: String(level) } : {}, { replace: true });
  const [open, setOpen] = useState<Set<string>>(new Set());

  useEffect(() => {
    document.title = 'Certifications · Data Engineering Academy';
  }, []);

  const issuers = useMemo(() => [...new Set(credentials.map((c) => issuerKey(c.issuer)))].sort((a, b) => a.localeCompare(b)), []);
  const phaseNumbers = useMemo(() => [...new Set(credentials.flatMap((c) => c.relatedPhases))].sort((a, b) => a - b), []);
  const matching = credentials.filter((c) => matchesFilters(c, f, snap));
  const counts = levelCounts(matching);
  const visible = matching.filter((c) => c.level === level);
  const elsewhere = CERT_LEVELS.filter((l) => l !== level && counts[l] > 0);
  const tracked = Object.values(snap.credentials);
  const earned = tracked.filter((r) => r.status === 'earned').length;
  const achievements = Object.keys(snap.achievements).length;
  const toggle = (id: string) =>
    setOpen((cur) => {
      const n = new Set(cur);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  const allOpen = visible.length > 0 && visible.every((c) => open.has(c.id));

  return (
    <div className="page cert-page">
      <header className="cert-pagehead">
        <div className="stack-4">
          <h1>Certifications</h1>
          <p className="muted cert-lede">
            Free and paid credentials that fit a data engineering path, from course certificates to proctored vendor exams. They are optional: use them to give your study a target, and prove the skills in your projects.
          </p>
        </div>
        <p className="muted num cert-tally">
          {credentials.length} credentials · {tracked.length} tracked · {earned} earned
        </p>
      </header>

      <details className="cert-legend">
        <summary className="cert-legend-summary">
          <span className="cert-legend-title">What each credential type is worth</span>
          <span className="muted cert-legend-hint">A course completion certificate is not a certification.</span>
        </summary>
        <p className="muted">A course completion certificate is not a certification. Check the type before you list a credential on a CV.</p>
        <dl className="cert-types">
          {TYPE_ORDER.map((t) => (
            <div key={t}>
              <dt>
                <TypeBadge type={t} />
              </dt>
              <dd>{TYPE_INFO[t].meaning}</dd>
            </div>
          ))}
        </dl>
        <dl className="cert-levels">
          {([1, 2, 3] as const).map((l) => (
            <div key={l}>
              <dt>
                {LEVEL_INFO[l].label}: {LEVEL_INFO[l].title}
              </dt>
              <dd className="muted">{LEVEL_INFO[l].blurb}</dd>
            </div>
          ))}
        </dl>
      </details>

      <form className="cert-filters" role="search" aria-label="Filter credentials" onSubmit={(e) => e.preventDefault()}>
        <label className="field cert-filter-search">
          <span className="field-label">Search</span>
          <input className="input" type="search" value={f.q} placeholder="Name, issuer or skill" onChange={(e) => set('q', e.target.value)} />
        </label>
        <label className="field">
          <span className="field-label">Issuer</span>
          <select className="select" value={f.issuer} onChange={(e) => set('issuer', e.target.value)}>
            <option value="">All issuers</option>
            {issuers.map((i) => (
              <option key={i} value={i}>
                {i}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span className="field-label">Type</span>
          <select className="select" value={f.type} onChange={(e) => set('type', e.target.value)}>
            <option value="">All types</option>
            {TYPE_ORDER.map((t) => (
              <option key={t} value={t}>
                {TYPE_INFO[t].label}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span className="field-label">Cost</span>
          <select className="select" value={f.cost} onChange={(e) => set('cost', e.target.value)}>
            <option value="">Free and paid</option>
            <option value="free">Free only</option>
            <option value="paid">Paid only</option>
          </select>
        </label>
        <label className="field">
          <span className="field-label">Related phase</span>
          <select className="select" value={f.phase} onChange={(e) => set('phase', e.target.value)}>
            <option value="">Any phase</option>
            {phaseNumbers.map((n) => (
              <option key={n} value={n}>
                {n}. {phases.find((p) => p.number === n)?.title ?? `Phase ${n}`}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span className="field-label">My status</span>
          <select className="select" value={f.status} onChange={(e) => set('status', e.target.value)}>
            <option value="">Any status</option>
            <option value="untracked">Not tracked</option>
            {STATUS_OPTIONS.map((s) => (
              <option key={s.id} value={s.id}>
                {s.label}
              </option>
            ))}
          </select>
        </label>
      </form>

      <div className="cert-tabs" role="tablist" aria-label="Credential levels">
        {CERT_LEVELS.map((l) => (
          <button
            key={l}
            ref={(el) => {
              tabRefs.current[l] = el;
            }}
            id={`cert-tab-${l}`}
            type="button"
            role="tab"
            className="cert-tab"
            aria-selected={level === l}
            aria-controls={`cert-panel-${l}`}
            tabIndex={level === l ? 0 : -1}
            onClick={() => selectLevel(l)}
            onKeyDown={onTabKey}
          >
            <span className="cert-tab-top">
              <span className="cert-tab-level">{LEVEL_INFO[l].label}</span>
              <span className="cert-tab-count num" aria-label={`${counts[l]} ${counts[l] === 1 ? 'credential' : 'credentials'}`}>
                {counts[l]}
              </span>
            </span>
            <span className="cert-tab-title">{LEVEL_INFO[l].title}</span>
          </button>
        ))}
      </div>

      <div className="cert-results row" role="status" aria-live="polite">
        <span className="muted num">
          {active ? `${matching.length} of ${credentials.length} credentials match` : `${credentials.length} credentials in 3 levels`}
        </span>
        <span className="spacer" />
        {visible.length > 0 && (
          <button type="button" className="link-btn" onClick={() => setOpen(allOpen ? new Set() : new Set(visible.map((c) => c.id)))}>
            {allOpen ? 'Collapse all details' : 'Expand all details'}
          </button>
        )}
        {active && (
          <button type="button" className="link-btn" onClick={clearFilters}>
            Clear filters
          </button>
        )}
      </div>

      <section
        id={`cert-panel-${level}`}
        role="tabpanel"
        aria-labelledby={`cert-tab-${level}`}
        className="cert-tier"
      >
        <div className="cert-tier-head">
          <h2 id="cert-tier-title">
            {LEVEL_INFO[level].label}: {LEVEL_INFO[level].title}
          </h2>
          <span className="muted cert-tier-blurb">{LEVEL_INFO[level].blurb}</span>
        </div>
        {visible.length === 0 ? (
          <div className="empty">
            <strong>{matching.length === 0 ? 'No credential matches these filters' : `No ${LEVEL_INFO[level].label} credential matches these filters`}</strong>
            {elsewhere.length > 0 ? (
              <div>
                {elsewhere.map((l, i) => (
                  <span key={l}>
                    {i > 0 && ' and '}
                    {counts[l]} in {LEVEL_INFO[l].label}
                  </span>
                ))}{' '}
                match.
              </div>
            ) : (
              <div>Loosen a filter or clear them all to see every credential.</div>
            )}
            <div className="row row-wrap cert-empty-actions">
              {elsewhere.map((l) => (
                <button key={l} type="button" className="btn btn-secondary btn-sm" onClick={() => selectLevel(l, true)}>
                  Show {LEVEL_INFO[l].label}
                </button>
              ))}
              {active && (
                <button type="button" className="btn btn-ghost btn-sm" onClick={clearFilters}>
                  Clear filters
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className="cert-list">
            {visible.map((c) => (
              <CredentialCard key={c.id} c={c} open={open.has(c.id)} onToggle={() => toggle(c.id)} />
            ))}
          </div>
        )}
      </section>

      <section className="card cert-achievements" aria-labelledby="ach-title">
        <h2 id="ach-title">Academy achievements are not certifications</h2>
        <p>
          The milestones, levels, streaks and achievements you earn inside this app are educational achievements. The Academy is not an accredited issuer: nothing here is proctored, and employers do not recognise it as an industry credential.
        </p>
        <p className="muted">
          Describe them as progress through a self-study curriculum, and let your{' '}
          <Link to="/projects/portfolio">project portfolio</Link> and the credentials above carry the evidence.{' '}
          {achievements > 0 ? (
            <>
              You have earned {achievements} Academy achievement{achievements === 1 ? '' : 's'}; see them on your <Link to="/profile">profile</Link>.
            </>
          ) : (
            <>
              Your achievements will appear on your <Link to="/profile">profile</Link>.
            </>
          )}
        </p>
      </section>
    </div>
  );
}
