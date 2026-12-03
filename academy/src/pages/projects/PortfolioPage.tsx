import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Icon } from '../../components/ui/Icon';
import { projects } from '../../content';
import { date } from '../../lib/format';
import { useProgress } from '../../state';
import { copyText } from './browserUtils';
import { StatusPill } from './CatalogPage';
import { LEVEL_LABEL, portfolioItems, portfolioMarkdown, projectStatus } from './projectModel';
import './projects.css';

export default function PortfolioPage() {
  const snap = useProgress();
  const items = useMemo(() => portfolioItems(snap, projects), [snap]);
  const name = snap.settings.displayName.trim();
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'failed'>('idle');

  useEffect(() => {
    document.title = 'Portfolio · Projects';
  }, []);
  useEffect(() => {
    if (copyState === 'idle') return;
    const t = window.setTimeout(() => setCopyState('idle'), 2400);
    return () => window.clearTimeout(t);
  }, [copyState]);

  const inProgress = projects.filter((p) => projectStatus(snap, p.id) === 'in-progress');
  const markdown = portfolioMarkdown(items);

  return (
    <div className="page pj pj-portfolio">
      <Link to="/projects" className="btn btn-ghost btn-sm pj-back pj-noprint">
        <Icon name="arrow-left" />
        All projects
      </Link>

      <header className="pj-head">
        <div className="stack-4">
          <h1>{name ? `${name}’s portfolio` : 'Portfolio'}</h1>
          <p className="muted pj-lede">
            Projects you submitted or completed. {items.length > 0 ? 'Copy it as Markdown for a GitHub README, or print the page to save a PDF.' : ''}
          </p>
        </div>
        {items.length > 0 && (
          <div className="row row-wrap pj-noprint">
            <button
              type="button"
              className="btn btn-primary"
              onClick={async () => setCopyState((await copyText(markdown)) ? 'copied' : 'failed')}
            >
              <Icon name={copyState === 'copied' ? 'check' : 'copy'} />
              {copyState === 'copied' ? 'Copied' : 'Copy as Markdown'}
            </button>
            <button type="button" className="btn btn-secondary" onClick={() => window.print()}>
              <Icon name="download" />
              Print or save as PDF
            </button>
          </div>
        )}
      </header>
      <p className="status-line pj-noprint" data-tone={copyState === 'failed' ? 'danger' : undefined} role="status" aria-live="polite">
        {copyState === 'copied' && 'Portfolio Markdown copied. Paste it into your README.'}
        {copyState === 'failed' && 'Your browser blocked copying. Open the Markdown preview below and copy it by hand.'}
      </p>

      {items.length === 0 ? (
        <div className="empty">
          <strong>Your portfolio is empty</strong>
          <div>
            A project appears here once you submit it from its Submit tab.
            {inProgress.length > 0 && ` You have ${inProgress.length} in progress.`}
          </div>
          <Link to="/projects" className="btn btn-primary btn-sm">
            Browse projects
          </Link>
        </div>
      ) : (
        <ul className="pj-folio">
          {items.map(({ project, sub }) => (
            <li key={project.id}>
              <article className="pj-folio-item">
                <header className="pj-folio-head">
                  <div className="stack-4">
                    <h2>
                      <Link to={`/projects/${project.id}`}>{project.title}</Link>
                    </h2>
                    <p className="muted">
                      {LEVEL_LABEL[project.level]} · Phase {project.phase} · updated {date(sub.updatedAt)}
                    </p>
                  </div>
                  <StatusPill status={sub.status} />
                </header>
                <p className="pj-folio-desc">{sub.description || 'No description yet.'}</p>
                <ul className="pj-techs pj-techs-wrap" aria-label="Technologies">
                  {(sub.technologies.length ? sub.technologies : project.technologies).map((t) => (
                    <li key={t}>{t}</li>
                  ))}
                </ul>
                {sub.screenshots.length > 0 && (
                  <ul className="pj-folio-shots">
                    {sub.screenshots.map((src, i) => (
                      <li key={i}>
                        <img src={src} alt={`Screenshot ${i + 1} of ${project.title}`} loading="lazy" />
                      </li>
                    ))}
                  </ul>
                )}
                <p className="pj-folio-repo">
                  {sub.repoUrl ? (
                    <a href={sub.repoUrl} target="_blank" rel="noopener noreferrer">
                      <Icon name="external" />
                      <span>{sub.repoUrl.replace(/^https:\/\//, '')}</span>
                    </a>
                  ) : (
                    <span className="muted">No repository linked.{' '}
                      <Link to={`/projects/${project.id}?tab=submit`} className="link-btn pj-noprint">
                        Add one
                      </Link>
                    </span>
                  )}
                </p>
              </article>
            </li>
          ))}
        </ul>
      )}

      {items.length > 0 && (
        <details className="pj-md pj-noprint">
          <summary>Markdown preview</summary>
          <pre className="pj-code" tabIndex={0}>
            <code>{markdown}</code>
          </pre>
          <p className="field-hint">Screenshots stay in the Academy and are not part of the Markdown; add them to your repository and link them from your README.</p>
        </details>
      )}
    </div>
  );
}
