import { useMemo } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { phases, projects } from '../../content';
import type { Difficulty, ExecutionTier, Project } from '../../content/types';
import { TierBadge } from '../../components/ui/Badges';
import { Icon } from '../../components/ui/Icon';
import { InlineMarkdown } from '../../components/content/Markdown';
import { renderInline } from '../../lib/markdown';
import { useProgress, type ProgressSnapshot } from '../../state';
import {
  LEVELS,
  LEVEL_LABEL,
  STATUS_LABEL,
  portfolioItems,
  projectFamilies,
  projectStatus,
  rubricProgress,
  taskProgress,
  type ProjectStatus,
} from './projectModel';
import './projects.css';

const TIER_LABEL: Record<ExecutionTier, string> = { browser: 'Runs in browser', local: 'Local machine', container: 'Docker', cloud: 'Cloud account' };
const STATUSES: ProjectStatus[] = ['not-started', 'in-progress', 'submitted', 'completed'];
const STATUS_PILL: Record<ProjectStatus, string> = {
  'not-started': 'pill pill-outline',
  'in-progress': 'pill pill-warning',
  submitted: 'pill pill-info',
  completed: 'pill pill-success',
};

export function StatusPill({ status }: { status: ProjectStatus }) {
  return (
    <span className={STATUS_PILL[status]}>
      {status === 'completed' && <Icon name="check" />}
      {STATUS_LABEL[status]}
    </span>
  );
}

const phaseTitle = (n: number) => phases.find((p) => p.number === n)?.title ?? '';

interface Filters {
  q: string;
  phase: string;
  tier: string;
  tech: string;
  status: string;
}

function matches(p: Project, f: Filters, s: ProgressSnapshot): boolean {
  if (f.phase && String(p.phase) !== f.phase) return false;
  if (f.tier && p.tier !== f.tier) return false;
  if (f.tech && !projectFamilies(p).includes(f.tech)) return false;
  if (f.status && projectStatus(s, p.id) !== f.status) return false;
  const q = f.q.trim().toLowerCase();
  if (q && !`${p.title} ${p.technologies.join(' ')} ${phaseTitle(p.phase)}`.toLowerCase().includes(q)) return false;
  return true;
}

function ProjectCard({ project, snap }: { project: Project; snap: ProgressSnapshot }) {
  const status = projectStatus(snap, project.id);
  const sub = snap.projects[project.id];
  const tasks = taskProgress(project, sub);
  const rubric = rubricProgress(project, sub);
  const shown = project.technologies.slice(0, 4);
  const extra = project.technologies.length - shown.length;
  return (
    <li>
      <article className="card pj-card" data-status={status}>
        <div className="pj-card-top">
          <div className="row row-wrap pj-card-badges">
            <span className="pill pill-outline">{LEVEL_LABEL[project.level]}</span>
            <span className="pill">Phase {project.phase}</span>
            <TierBadge tier={project.tier} />
          </div>
          <StatusPill status={status} />
        </div>
        <h3 className="pj-card-title">
          <Link to={`/projects/${project.id}`} className="pj-card-link">
            {project.title}
          </Link>
        </h3>
        <p className="pj-card-phase muted">{phaseTitle(project.phase)}</p>
        <ul className="pj-techs" aria-label="Technologies">
          {shown.map((t) => (
            <li key={t}>{t}</li>
          ))}
          {extra > 0 && <li className="pj-techs-more">+{extra} more</li>}
        </ul>
        {project.hardware && (
          <p className="pj-hardware">
            <Icon name="laptop" />
            <InlineMarkdown className="pj-hardware-text" html={renderInline(project.hardware)} />
          </p>
        )}
        <p className="pj-card-foot muted num">
          {status === 'not-started' ? (
            <>
              {project.tasks.length} steps{project.autograde ? ' · in-browser autograde' : ''}
            </>
          ) : (
            <>
              Steps {tasks.done}/{tasks.total} · Rubric {rubric.done}/{rubric.total}
              {project.autograde ? ` · Autograde ${(sub?.autogradeScore ?? 0) >= 1 ? 'passed' : 'not passed'}` : ''}
            </>
          )}
        </p>
      </article>
    </li>
  );
}

export default function CatalogPage() {
  const snap = useProgress();
  const [params, setParams] = useSearchParams();
  const f: Filters = {
    q: params.get('q') ?? '',
    phase: params.get('phase') ?? '',
    tier: params.get('tier') ?? '',
    tech: params.get('tech') ?? '',
    status: params.get('status') ?? '',
  };
  const set = (key: keyof Filters, value: string) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (value) next.set(key, value);
        else next.delete(key);
        return next;
      },
      { replace: true },
    );
  const active = Object.values(f).some(Boolean);

  const phaseNumbers = useMemo(() => [...new Set(projects.map((p) => p.phase))].sort((a, b) => a - b), []);
  const tiers = useMemo(() => [...new Set(projects.map((p) => p.tier))], []);
  const techs = useMemo(() => {
    const count = new Map<string, number>();
    for (const p of projects) for (const t of projectFamilies(p)) count.set(t, (count.get(t) ?? 0) + 1);
    return [...count.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  }, []);

  const visible = projects.filter((p) => matches(p, f, snap));
  const byLevel = (l: Difficulty) => visible.filter((p) => p.level === l);
  const total = (l: Difficulty) => projects.filter((p) => p.level === l).length;

  const counts = STATUSES.map((s) => ({ s, n: projects.filter((p) => projectStatus(snap, p.id) === s).length }));
  const portfolioCount = portfolioItems(snap, projects).length;

  return (
    <div className="page pj">
      <header className="pj-head">
        <div className="stack-4">
          <h1>Projects</h1>
          <p className="muted pj-lede">
            Build the portfolio pieces employers ask about. Each project has a brief, starter files, an architecture, a rubric and, where the browser can check it, an autograde.
          </p>
        </div>
        <Link to="/projects/portfolio" className="btn btn-secondary">
          <Icon name="layers" />
          Portfolio
          <span className="pill pill-accent num">{portfolioCount}</span>
        </Link>
      </header>

      <p className="pj-tally muted num" aria-label="Project status totals">
        {counts.map(({ s, n }, i) => (
          <span key={s}>
            {i > 0 && <span aria-hidden="true"> · </span>}
            <strong>{n}</strong> {STATUS_LABEL[s].toLowerCase()}
          </span>
        ))}
      </p>

      <form className="pj-filters" role="search" aria-label="Filter projects" onSubmit={(e) => e.preventDefault()}>
        <label className="field pj-filter-search">
          <span className="field-label">Search</span>
          <input className="input" type="search" value={f.q} placeholder="Title or technology" onChange={(e) => set('q', e.target.value)} />
        </label>
        <label className="field">
          <span className="field-label">Phase</span>
          <select className="select" value={f.phase} onChange={(e) => set('phase', e.target.value)}>
            <option value="">All phases</option>
            {phaseNumbers.map((n) => (
              <option key={n} value={n}>
                {n}. {phaseTitle(n) || `Phase ${n}`}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span className="field-label">Tier</span>
          <select className="select" value={f.tier} onChange={(e) => set('tier', e.target.value)}>
            <option value="">Any tier</option>
            {tiers.map((t) => (
              <option key={t} value={t}>
                {TIER_LABEL[t]}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span className="field-label">Technology</span>
          <select className="select" value={f.tech} onChange={(e) => set('tech', e.target.value)}>
            <option value="">Any technology</option>
            {techs.map(([t, n]) => (
              <option key={t} value={t}>
                {t} ({n})
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span className="field-label">Status</span>
          <select className="select" value={f.status} onChange={(e) => set('status', e.target.value)}>
            <option value="">Any status</option>
            {STATUSES.map((s) => (
              <option key={s} value={s}>
                {STATUS_LABEL[s]}
              </option>
            ))}
          </select>
        </label>
      </form>

      <div className="pj-results row" role="status" aria-live="polite">
        <span className="muted num">
          {visible.length === projects.length ? `${projects.length} projects` : `${visible.length} of ${projects.length} projects`}
        </span>
        {active && (
          <button type="button" className="link-btn" onClick={() => setParams({}, { replace: true })}>
            Clear filters
          </button>
        )}
      </div>

      {visible.length === 0 && (
        <div className="empty">
          <strong>No project matches these filters</strong>
          <div>Loosen a filter or clear them all to see every project.</div>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => setParams({}, { replace: true })}>
            Clear filters
          </button>
        </div>
      )}

      {LEVELS.map((level) => {
        const list = byLevel(level);
        if (list.length === 0 && (active || total(level) > 0)) return null;
        return (
          <section key={level} className="pj-level" aria-labelledby={`lvl-${level}`}>
            <div className="pj-level-head">
              <h2 id={`lvl-${level}`}>{LEVEL_LABEL[level]}</h2>
              <span className="muted num">{list.length}</span>
            </div>
            {list.length === 0 ? (
              <p className="muted">No {level} projects are published yet.</p>
            ) : (
              <ul className="pj-grid">
                {list.map((p) => (
                  <ProjectCard key={p.id} project={p} snap={snap} />
                ))}
              </ul>
            )}
          </section>
        );
      })}
    </div>
  );
}
