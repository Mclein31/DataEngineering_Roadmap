/**
 * Roadmap: the nine phases as one path, each with its modules, prerequisites, exam and required projects.
 * States: locked (exam gated by the previous milestone) / available / in progress / complete.
 * Lessons are never locked: every one stays readable.
 */
import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import type { Phase } from '../content/types';
import { StateBadge } from '../components/ui/Badges';
import { EmptyState } from '../components/ui/Feedback';
import { Icon, type IconName } from '../components/ui/Icon';
import { PageHeader } from '../components/ui/Page';
import { ProgressBar } from '../components/ui/Progress';
import { useContent } from '../lib/content';
import {
  bestScore,
  buildIndex,
  describePrerequisites,
  examPath,
  modulePath,
  moduleState,
  phaseLessonCount,
  phasePath,
  phaseState,
  type CurriculumIndex,
  type PathState,
} from '../lib/curriculum';
import { hours, pct, plural } from '../lib/format';
import { examPassed, examScopeId, milestones, overallCompletion, phaseCompletion, phaseMilestoneEarned, phaseUnlocked, useProgress, type ProgressSnapshot } from '../state';

const STATE_ICON: Record<PathState, IconName | null> = { locked: 'lock', available: null, 'in-progress': null, complete: 'check' };

export default function Roadmap() {
  const content = useContent();
  const s = useProgress();
  const idx = useMemo(() => buildIndex(content.phases), [content.phases]);
  const phases = content.phases;
  const projectTitle = useMemo(() => new Map(content.projects.map((p) => [p.id, p.title])), [content.projects]);

  if (!phases.length) {
    return (
      <div className="page">
        <PageHeader title="Roadmap" />
        <EmptyState title="No phases are installed yet" center>
          The roadmap appears here once the curriculum has phases.
        </EmptyState>
      </div>
    );
  }

  const overall = overallCompletion(s, phases);
  const totalHours = phases.reduce((a, p) => a + (p.estimatedHours || 0), 0);
  const earned = milestones(s, phases).earned.length;

  return (
    <div className="page roadmap-page">
      <PageHeader
        title="Roadmap"
        lead="Nine phases from computer foundations to a job-ready data engineer. Each phase ends with a timed exam and portfolio projects; passing both earns its milestone and opens the next exam."
        meta={
          <>
            <span className="pill num">{hours(totalHours)} in total</span>
            <span className="pill num">
              {overall.done} / {plural(overall.total, 'lesson')} done
            </span>
            <span className="pill num">
              {earned} / {plural(phases.length, 'milestone')}
            </span>
          </>
        }
      />

      <ol className="path" aria-label="Phases in order">
        {phases.map((p) => (
          <PhaseStop key={p.id} phase={p} s={s} idx={idx} projectTitle={projectTitle} />
        ))}
      </ol>
    </div>
  );
}

function PhaseStop({ phase: p, s, idx, projectTitle }: { phase: Phase; s: ProgressSnapshot; idx: CurriculumIndex; projectTitle: Map<string, string> }) {
  const state = phaseState(s, p, idx.phases);
  const c = phaseCompletion(s, p);
  const unlocked = phaseUnlocked(s, p, idx.phases);
  const passed = examPassed(s, p.id, p.exam.passPercent);
  const examBest = bestScore(s, examScopeId(p.id));
  const prereqs = describePrerequisites(p, idx);
  const milestone = phaseMilestoneEarned(s, p);
  const icon = STATE_ICON[state];
  const examItems = p.exam.questions.length + p.exam.exercises.length;

  return (
    <li className="stop" data-state={state}>
      <span className="stop-node" aria-hidden="true">
        {icon ? <Icon name={icon} size={14} strokeWidth={2} /> : <span className="num">{p.number}</span>}
      </span>
      <article className="stop-body" aria-labelledby={`phase-${p.id}`}>
        <header className="stop-head">
          <div className="stop-title">
            <h2 id={`phase-${p.id}`}>
              <Link to={phasePath(p.id)}>
                <span className="stop-num num">Phase {p.number}</span> {p.title}
              </Link>
            </h2>
            {p.tagline && <p className="muted">{p.tagline}</p>}
          </div>
          <StateBadge state={state} />
        </header>

        <div className="stop-progress">
          <ProgressBar value={c.total ? c.done / c.total : 0} tone={state === 'complete' ? 'done' : 'accent'} size="sm" label={`Phase ${p.number} lessons completed`} />
          <span className="num muted">
            {c.total ? `${c.done} / ${plural(c.total, 'lesson')}` : 'No lessons yet'} · {hours(p.estimatedHours)} · {plural(p.modules.length, 'module')}
          </span>
        </div>

        {prereqs.length > 0 && (
          <p className="stop-prereq">
            <span className="muted">Before you start: </span>
            {prereqs.map((r, i) => (
              <span key={i}>
                {i > 0 && '; '}
                {r.path ? <Link to={r.path}>{r.label}</Link> : r.label}
              </span>
            ))}
          </p>
        )}

        {p.modules.length > 0 && (
          <ol className="stop-modules">
            {p.modules.map((m) => {
              const ms = moduleState(s, m);
              const done = m.lessons.filter((l) => s.lessons[l.id]?.completedAt).length;
              return (
                <li key={m.id}>
                  <Link to={modulePath(p.id, m.id)} className="stop-module" data-state={ms}>
                    <Icon name={ms === 'complete' ? 'check-circle' : 'layers'} size={15} />
                    <span className="stop-module-title">{m.title}</span>
                    <span className="num muted">
                      {done}/{m.lessons.length}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ol>
        )}

        <div className="stop-gates">
          <div className="gate" data-done={passed || undefined}>
            <Icon name={passed ? 'check-circle' : unlocked ? 'flag' : 'lock'} size={16} />
            <div>
              <div className="gate-title">
                {unlocked ? <Link to={examPath(p.id)}>Phase exam</Link> : 'Phase exam'}
              </div>
              <div className="gate-meta muted num">
                {examItems ? `${plural(examItems, 'item')} · ${p.exam.minutes} min · pass ${p.exam.passPercent}%` : 'Exam not written yet'}
                {examBest !== null && ` · best ${pct(examBest)}`}
                {!unlocked && ` · opens after the Phase ${p.number - 1} milestone`}
              </div>
            </div>
          </div>
          <div className="gate" data-done={(p.requiredProjects.length > 0 && p.requiredProjects.every((id) => s.projects[id]?.status === 'completed')) || undefined}>
            <Icon name="projects" size={16} />
            <div>
              <div className="gate-title">Required projects</div>
              {p.requiredProjects.length === 0 ? (
                <div className="gate-meta muted">None for this phase</div>
              ) : (
                <ul className="gate-list">
                  {p.requiredProjects.map((id) => {
                    const st = s.projects[id]?.status;
                    return (
                      <li key={id} data-done={st === 'completed' || undefined}>
                        <Link to={`/projects/${id}`}>{projectTitle.get(id) ?? id}</Link>
                        {st && <span className="muted"> · {st === 'in-progress' ? 'in progress' : st}</span>}
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </div>
        </div>
        {milestone && (
          <p className="stop-milestone">
            <Icon name="trophy" size={15} /> Phase {p.number} milestone earned
          </p>
        )}
        {phaseLessonCount(p) > 0 && state !== 'complete' && (
          <Link className="link-btn stop-cta" to={phasePath(p.id)}>
            {state === 'in-progress' ? 'Continue phase' : 'Open phase'} <Icon name="arrow-right" size={14} />
          </Link>
        )}
      </article>
    </li>
  );
}
