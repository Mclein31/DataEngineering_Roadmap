import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { InlineMarkdown, Markdown } from '../../components/content/Markdown';
import { TierBadge } from '../../components/ui/Badges';
import { Icon } from '../../components/ui/Icon';
import { ProgressBar } from '../../components/ui/Progress';
import { ExerciseWorkbench } from '../../components/workbench';
import { phases, projects } from '../../content';
import type { Project } from '../../content/types';
import { renderInline } from '../../lib/markdown';
import { getProgress, useProgress } from '../../state';
import { writeStored } from '../practice/storage';
import { writeSubmission } from './browserUtils';
import { StatusPill } from './CatalogPage';
import { FileBrowser } from './FileBrowser';
import { DATASET_TABLES, LEVEL_LABEL, autogradePassed, projectStatus, rubricProgress, sqlPlaygroundPath, taskKeys, taskProgress } from './projectModel';
import { SubmissionPanel } from './SubmissionPanel';
import './projects.css';

type TabId = 'brief' | 'build' | 'verify' | 'submit';
const TABS: { id: TabId; label: string }[] = [
  { id: 'brief', label: 'Brief' },
  { id: 'build', label: 'Build' },
  { id: 'verify', label: 'Verify' },
  { id: 'submit', label: 'Submit' },
];

function Section({ title, aside, children }: { title: string; aside?: ReactNode; children: ReactNode }) {
  const id = useId();
  return (
    <section className="pj-section" aria-labelledby={id}>
      <div className="pj-section-head">
        <h2 id={id}>{title}</h2>
        {aside}
      </div>
      {children}
    </section>
  );
}

function BulletList({ items, ordered }: { items: string[]; ordered?: boolean }) {
  const Tag = ordered ? 'ol' : 'ul';
  return (
    <Tag className="pj-list">
      {items.map((t) => (
        <li key={t}>
          <InlineMarkdown html={renderInline(t)} />
        </li>
      ))}
    </Tag>
  );
}

/**
 * Opens the SQL workbench with `dataset` selected. The workbench keeps its database choice in local storage
 * ('sql:db'), so the choice is written there before navigating; the query string is a plain fallback.
 */
function DatasetLink({ dataset, className, children }: { dataset: string; className: string; children: ReactNode }) {
  return (
    <Link to={sqlPlaygroundPath(dataset)} className={className} onClick={() => writeStored('sql:db', { mode: 'datasets', datasets: [dataset] })}>
      {children}
    </Link>
  );
}

/* ------------------------------ Brief ------------------------------ */

function BriefTab({ project }: { project: Project }) {
  return (
    <div className="pj-split">
      <div className="stack-24 pj-main">
        <Section title="Problem">
          <Markdown md={project.problem} headingOffset={2} idPrefix="problem" />
        </Section>
        <Section title="Objectives">
          <BulletList items={project.objectives} />
        </Section>
        <Section title="Requirements">
          <BulletList items={project.requirements} />
        </Section>
        <Section title="Architecture">
          <Markdown md={'```mermaid\n' + project.architecture.trim() + '\n```'} />
        </Section>
      </div>
      <aside className="pj-aside stack-16" aria-label="Project facts">
        <div className="card stack-12">
          <h2 className="card-title">Technologies</h2>
          <ul className="pj-techs pj-techs-wrap">
            {project.technologies.map((t) => (
              <li key={t}>{t}</li>
            ))}
          </ul>
        </div>
        <div className="card stack-8">
          <h2 className="card-title">Where it runs</h2>
          <div>
            <TierBadge tier={project.tier} />
          </div>
          {project.hardware ? (
            <p className="pj-hardware">
              <Icon name="laptop" />
              <InlineMarkdown className="pj-hardware-text" html={renderInline(project.hardware)} />
            </p>
          ) : (
            <p className="muted">No special hardware notes.</p>
          )}
        </div>
        {project.datasets && project.datasets.length > 0 && (
          <div className="card stack-8">
            <h2 className="card-title">Practice data</h2>
            <p className="muted">Open the SQL workbench with this project’s data already loaded.</p>
            <ul className="pj-datasets">
              {project.datasets.map((d) => (
                <li key={d}>
                  <DatasetLink dataset={d} className="link-btn">
                    <Icon name="code" />
                    {d}
                  </DatasetLink>
                  {DATASET_TABLES[d] && <span className="muted">{DATASET_TABLES[d]}</span>}
                </li>
              ))}
            </ul>
          </div>
        )}
      </aside>
    </div>
  );
}

/* ------------------------------ Build ------------------------------ */

function TaskList({ project }: { project: Project }) {
  const snap = useProgress();
  const sub = snap.projects[project.id];
  const keys = useMemo(() => taskKeys(project), [project]);
  const firstOpen = keys.findIndex((k) => !sub?.checklist[k]);
  const [open, setOpen] = useState<Set<number>>(() => new Set(firstOpen >= 0 ? [firstOpen] : []));
  const toggleOpen = (i: number) =>
    setOpen((cur) => {
      const next = new Set(cur);
      if (next.has(i)) next.delete(i);
      else next.add(i);
      return next;
    });
  const toggleDone = (i: number, on: boolean) => {
    const cur = getProgress().projects[project.id]?.checklist ?? {};
    writeSubmission(project, { checklist: { ...cur, [keys[i]]: on } });
    if (on) {
      // move on to the next unfinished step
      const next = keys.findIndex((k, j) => j > i && !cur[k]);
      setOpen((o) => {
        const n = new Set(o);
        n.delete(i);
        if (next >= 0) n.add(next);
        return n;
      });
    }
  };
  const prog = taskProgress(project, sub);

  return (
    <Section title="Steps" aside={<span className="muted num">{prog.done}/{prog.total} done</span>}>
      <ProgressBar value={prog.total ? prog.done / prog.total : 0} label="Steps completed" size="sm" tone={prog.done === prog.total && prog.total > 0 ? 'done' : 'accent'} />
      <ol className="pj-steps">
        {project.tasks.map((t, i) => {
          const done = !!sub?.checklist[keys[i]];
          const isOpen = open.has(i);
          return (
            <li key={keys[i]} className="pj-step" data-done={done || undefined}>
              <div className="pj-step-head">
                <input type="checkbox" checked={done} onChange={(e) => toggleDone(i, e.target.checked)} aria-label={`Step ${i + 1} done: ${t.title}`} />
                <button type="button" className="pj-step-toggle" aria-expanded={isOpen} aria-controls={`step-${project.id}-${i}`} onClick={() => toggleOpen(i)}>
                  <span className="pj-step-num num">{i + 1}</span>
                  <span className="pj-step-title">{t.title}</span>
                  <Icon name="chevron-down" className="pj-chevron" />
                </button>
              </div>
              {isOpen && (
                <div id={`step-${project.id}-${i}`} className="pj-step-body">
                  <Markdown md={t.md} headingOffset={3} idPrefix={`step-${i}`} />
                </div>
              )}
            </li>
          );
        })}
      </ol>
    </Section>
  );
}

function BuildTab({ project }: { project: Project }) {
  return (
    <div className="stack-24">
      <TaskList project={project} />
      <Section title="Starter files" aside={<span className="muted">Copy or download each file, or all at once</span>}>
        <FileBrowser projectId={project.id} title={project.title} files={project.starterFiles} />
      </Section>
      {project.datasets && project.datasets.length > 0 && (
        <Section title="Datasets">
          <p className="muted">This project uses the Academy’s deterministic practice data. Explore it in the SQL workbench before you design against it.</p>
          <ul className="pj-datasets">
            {project.datasets.map((d) => (
              <li key={d}>
                <DatasetLink dataset={d} className="btn btn-secondary btn-sm">
                  <Icon name="code" />
                  Open “{d}” in the SQL workbench
                </DatasetLink>
                {DATASET_TABLES[d] && <span className="muted">Tables: {DATASET_TABLES[d]}</span>}
              </li>
            ))}
          </ul>
        </Section>
      )}
    </div>
  );
}

/* ------------------------------ Verify ------------------------------ */

function VerifyTab({ project }: { project: Project }) {
  const snap = useProgress();
  const passed = autogradePassed(project, snap);
  const ex = project.autograde;
  return (
    <div className="stack-24">
      <div className="pj-two">
        <Section title="Testing requirements">
          <BulletList items={project.testing} />
        </Section>
        <Section title="Expected outputs">
          <BulletList items={project.expectedOutputs} />
        </Section>
      </div>
      <Section
        title="Autograde"
        aside={ex ? <span className={passed ? 'pill pill-success' : 'pill pill-outline'}>{passed ? 'Passed' : 'Not passed yet'}</span> : undefined}
      >
        {ex ? (
          <>
            <p className="muted">
              This check runs in your browser against the core logic of the project. Passing it is one of the conditions for marking the project completed; it does not replace running the full project on your machine.
            </p>
            <ExerciseWorkbench
              exercise={ex}
              headingLevel={3}
              onGraded={(result) => {
                const prev = getProgress().projects[project.id]?.autogradeScore ?? 0;
                if (result.score > prev) writeSubmission(project, { autogradeScore: result.score });
                else writeSubmission(project, {});
              }}
            />
          </>
        ) : (
          <div className="empty">
            <strong>No in-browser autograde for this project</strong>
            <div>It needs tools the browser cannot run. Verify it with the testing requirements above and prove it in the rubric self-assessment on the Submit tab.</div>
          </div>
        )}
      </Section>
    </div>
  );
}

/* ------------------------------ Page ------------------------------ */

export default function WorkspacePage() {
  const { id } = useParams();
  const project = projects.find((p) => p.id === id);
  const snap = useProgress();
  const [params, setParams] = useSearchParams();
  const listRef = useRef<HTMLDivElement>(null);
  const tabParam = params.get('tab');
  const tab: TabId = TABS.some((t) => t.id === tabParam) ? (tabParam as TabId) : 'brief';

  useEffect(() => {
    document.title = project ? `${project.title} · Projects` : 'Project not found';
  }, [project]);

  if (!project) {
    return (
      <div className="page pj">
        <div className="empty">
          <strong>Project not found</strong>
          <div>
            There is no project with the id “{id}”. It may have been renamed.
          </div>
          <Link to="/projects" className="btn btn-secondary btn-sm">
            <Icon name="arrow-left" />
            All projects
          </Link>
        </div>
      </div>
    );
  }

  const sub = snap.projects[project.id];
  const status = projectStatus(snap, project.id);
  const tasks = taskProgress(project, sub);
  const rubric = rubricProgress(project, sub);
  const phase = phases.find((p) => p.number === project.phase);
  const setTab = (next: TabId) =>
    setParams(
      (prev) => {
        const p = new URLSearchParams(prev);
        p.set('tab', next);
        return p;
      },
      { replace: true },
    );
  const badge: Record<TabId, string | undefined> = {
    brief: undefined,
    build: `${tasks.done}/${tasks.total}`,
    verify: project.autograde ? (autogradePassed(project, snap) ? 'passed' : undefined) : undefined,
    submit: `${rubric.done}/${rubric.total}`,
  };

  const onTabKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const i = TABS.findIndex((t) => t.id === tab);
    let n = -1;
    if (e.key === 'ArrowRight') n = (i + 1) % TABS.length;
    else if (e.key === 'ArrowLeft') n = (i - 1 + TABS.length) % TABS.length;
    else if (e.key === 'Home') n = 0;
    else if (e.key === 'End') n = TABS.length - 1;
    if (n < 0) return;
    e.preventDefault();
    setTab(TABS[n].id);
    listRef.current?.querySelectorAll<HTMLElement>('[role="tab"]')[n]?.focus();
  };

  return (
    <div className="page pj">
      <Link to="/projects" className="btn btn-ghost btn-sm pj-back">
        <Icon name="arrow-left" />
        All projects
      </Link>

      <header className="pj-wshead">
        <div className="row row-wrap">
          <span className="pill pill-outline">{LEVEL_LABEL[project.level]}</span>
          <span className="pill">
            Phase {project.phase}
            {phase ? ` · ${phase.title}` : ''}
          </span>
          <TierBadge tier={project.tier} />
          <StatusPill status={status} />
        </div>
        <h1>{project.title}</h1>
      </header>

      <div className="pj-tabs-wrap">
        <div className="tabs" role="tablist" aria-label="Project sections" ref={listRef} onKeyDown={onTabKey}>
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              id={`pjtab-${t.id}`}
              className="tab"
              aria-selected={tab === t.id}
              aria-controls={`pjpanel-${t.id}`}
              tabIndex={tab === t.id ? 0 : -1}
              onClick={() => setTab(t.id)}
            >
              {t.label}
              {badge[t.id] && <span className="pill num pj-tab-count">{badge[t.id]}</span>}
            </button>
          ))}
        </div>
      </div>

      <div role="tabpanel" id={`pjpanel-${tab}`} aria-labelledby={`pjtab-${tab}`} className="pj-panel" tabIndex={-1}>
        {tab === 'brief' && <BriefTab project={project} />}
        {tab === 'build' && <BuildTab project={project} />}
        {tab === 'verify' && <VerifyTab project={project} />}
        {tab === 'submit' && <SubmissionPanel project={project} />}
      </div>
    </div>
  );
}
