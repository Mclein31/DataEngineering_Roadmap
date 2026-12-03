/** One phase: what it teaches, its modules, the exam and the projects that earn its milestone. */
import { useMemo } from 'react';
import { Link, useParams } from 'react-router-dom';
import type { Phase, Project } from '../content/types';
import { InlineMarkdown, Markdown } from '../components/content/Markdown';
import { StateBadge } from '../components/ui/Badges';
import { EmptyState } from '../components/ui/Feedback';
import { Icon } from '../components/ui/Icon';
import { PageHeader, Section } from '../components/ui/Page';
import { ProgressBar } from '../components/ui/Progress';
import { useContent } from '../lib/content';
import {
  bestScore,
  buildIndex,
  describePrerequisites,
  examPath,
  moduleMinutes,
  modulePath,
  moduleState,
  phasePath,
  phaseState,
  type CurriculumIndex,
} from '../lib/curriculum';
import { hours, minutes, pct, plural } from '../lib/format';
import { renderInline } from '../lib/markdown';
import {
  examPassed,
  examScopeId,
  moduleCompletion,
  phaseCompletion,
  phaseMilestoneEarned,
  phaseUnlocked,
  useProgress,
  type ProgressSnapshot,
} from '../state';
import { NotFoundPanel } from './NotFound';

export default function PhasePage() {
  const { phaseId = '' } = useParams();
  const content = useContent();
  const s = useProgress();
  const idx = useMemo(() => buildIndex(content.phases), [content.phases]);
  const phase = idx.phaseById.get(phaseId);

  if (!phase) {
    return <NotFoundPanel title="This phase does not exist" detail={`There is no phase called “${phaseId}”.`} />;
  }

  const state = phaseState(s, phase, idx.phases);
  const c = phaseCompletion(s, phase);
  const nextLesson = phase.modules.flatMap((m) => m.lessons.map((l) => ({ m, l }))).find(({ l }) => !s.lessons[l.id]?.completedAt);
  const prev = idx.phases.find((p) => p.number === phase.number - 1);
  const next = idx.phases.find((p) => p.number === phase.number + 1);

  return (
    <div className="page">
      <PageHeader
        title={phase.title}
        lead={phase.tagline}
        meta={
          <>
            <span className="pill num">Phase {phase.number}</span>
            <StateBadge state={state} />
            <span className="pill num">{hours(phase.estimatedHours)}</span>
            <span className="pill num">
              {c.done} / {plural(c.total, 'lesson')}
            </span>
          </>
        }
        actions={
          nextLesson ? (
            <Link className="btn btn-primary" to={`/learn/${phase.id}/${nextLesson.m.id}/${nextLesson.l.id}`}>
              {c.done > 0 || s.lessons[nextLesson.l.id]?.visitedAt ? 'Continue' : 'Start phase'}
              <Icon name="arrow-right" />
            </Link>
          ) : undefined
        }
      />
      <ProgressBar value={c.total ? c.done / c.total : 0} tone={state === 'complete' ? 'done' : 'accent'} label={`Phase ${phase.number} completion`} className="page-progress" />

      <div className="split">
        <div className="split-main stack-32">
          {phase.description && (
            <Section title="About this phase">
              <Markdown md={phase.description} headingOffset={2} />
            </Section>
          )}

          {phase.objectives.length > 0 && (
            <Section title="You will be able to">
              <ul className="checklist">
                {phase.objectives.map((o, i) => (
                  <li key={i}>
                    <InlineMarkdown html={renderInline(o)} />
                  </li>
                ))}
              </ul>
            </Section>
          )}

          <Section title="Modules" aside={<span className="muted">{plural(phase.modules.length, 'module')}</span>}>
            {phase.modules.length === 0 ? (
              <EmptyState title="No modules yet">This phase has no modules in this build.</EmptyState>
            ) : (
              <ol className="module-list">
                {phase.modules.map((m, i) => {
                  const mc = moduleCompletion(s, m);
                  const ms = moduleState(s, m);
                  const quizBest = bestScore(s, m.id);
                  return (
                    <li key={m.id}>
                      <Link to={modulePath(phase.id, m.id)} className="module-row card-link">
                        <span className="module-index num">{i + 1}</span>
                        <div className="module-row-text">
                          <div className="module-row-head">
                            <h3>{m.title}</h3>
                            <StateBadge state={ms} />
                          </div>
                          {m.summary && <p className="muted"><InlineMarkdown html={renderInline(m.summary)} /></p>}
                          <div className="module-row-meta">
                            <ProgressBar value={mc.total ? mc.done / mc.total : 0} size="sm" tone={ms === 'complete' ? 'done' : 'accent'} label={`${m.title} completion`} />
                            <span className="num muted">
                              {mc.done}/{plural(mc.total, 'lesson')} · {minutes(moduleMinutes(m))}
                              {m.quiz.length > 0 && ` · quiz ${quizBest === null ? 'not taken' : `best ${pct(quizBest)}`}`}
                              {m.assignment && ' · assignment'}
                            </span>
                          </div>
                        </div>
                      </Link>
                    </li>
                  );
                })}
              </ol>
            )}
          </Section>
        </div>

        <aside className="split-aside stack-16" aria-label="Exam and milestone">
          <ExamCard phase={phase} s={s} idx={idx} />
          <ProjectsCard phase={phase} s={s} projects={content.projects} />
          <PrereqCard phase={phase} idx={idx} />
        </aside>
      </div>

      <nav className="pager" aria-label="Other phases">
        {prev ? (
          <Link className="pager-link" to={phasePath(prev.id)}>
            <Icon name="arrow-left" size={16} />
            <span>
              <span className="pager-dir">Previous phase</span>
              <span className="pager-title">{prev.title}</span>
            </span>
          </Link>
        ) : (
          <span />
        )}
        {next && (
          <Link className="pager-link pager-next" to={phasePath(next.id)}>
            <span>
              <span className="pager-dir">Next phase</span>
              <span className="pager-title">{next.title}</span>
            </span>
            <Icon name="arrow-right" size={16} />
          </Link>
        )}
      </nav>
    </div>
  );
}

function ExamCard({ phase, s, idx }: { phase: Phase; s: ProgressSnapshot; idx: CurriculumIndex }) {
  const unlocked = phaseUnlocked(s, phase, idx.phases);
  const passed = examPassed(s, phase.id, phase.exam.passPercent);
  const best = bestScore(s, examScopeId(phase.id));
  const attempts = s.quizzes.filter((q) => q.scopeId === examScopeId(phase.id)).length;
  const items = phase.exam.questions.length + phase.exam.exercises.length;
  const prev = idx.phases.find((p) => p.number === phase.number - 1);
  return (
    <section className="card side-card" aria-labelledby="exam-card-title">
      <div className="card-header">
        <h2 id="exam-card-title" className="card-title">Phase exam</h2>
        {passed ? <span className="pill pill-success"><Icon name="check" />Passed</span> : !unlocked ? <span className="pill"><Icon name="lock" />Locked</span> : null}
      </div>
      {items === 0 ? (
        <p className="muted">This phase has no exam questions yet.</p>
      ) : (
        <>
          <dl className="facts">
            <div><dt>Time</dt><dd className="num">{phase.exam.minutes} min</dd></div>
            <div><dt>Pass mark</dt><dd className="num">{phase.exam.passPercent}%</dd></div>
            <div><dt>Questions</dt><dd className="num">{phase.exam.questions.length}</dd></div>
            <div><dt>Coding tasks</dt><dd className="num">{phase.exam.exercises.length}</dd></div>
            <div><dt>Best score</dt><dd className="num">{best === null ? '–' : pct(best)}</dd></div>
            <div><dt>Attempts</dt><dd className="num">{attempts}</dd></div>
          </dl>
          {unlocked ? (
            <Link className={`btn ${passed ? 'btn-secondary' : 'btn-primary'} btn-block`} to={examPath(phase.id)}>
              {attempts === 0 ? 'Open exam' : passed ? 'Retake exam' : 'Try the exam again'}
            </Link>
          ) : (
            <p className="muted side-note">
              Opens once the {prev ? <Link to={phasePath(prev.id)}>Phase {prev.number}</Link> : 'previous'} milestone is earned: its exam passed and required projects completed.
            </p>
          )}
        </>
      )}
    </section>
  );
}

function ProjectsCard({ phase, s, projects }: { phase: Phase; s: ProgressSnapshot; projects: Project[] }) {
  const milestone = phaseMilestoneEarned(s, phase);
  return (
    <section className="card side-card" aria-labelledby="proj-card-title">
      <div className="card-header">
        <h2 id="proj-card-title" className="card-title">Milestone</h2>
        {milestone && <span className="pill pill-success"><Icon name="trophy" />Earned</span>}
      </div>
      <p className="muted side-note">{phase.requiredProjects.length ? 'Pass the exam and complete these projects' : 'Pass the exam'} to earn the Phase {phase.number} milestone.</p>
      {phase.requiredProjects.length > 0 && (
        <ul className="side-list">
          {phase.requiredProjects.map((id) => {
            const p = projects.find((x) => x.id === id);
            const st = s.projects[id]?.status;
            return (
              <li key={id} data-done={st === 'completed' || undefined}>
                <Icon name={st === 'completed' ? 'check-circle' : 'projects'} size={16} />
                <span>
                  <Link to={`/projects/${id}`}>{p?.title ?? id}</Link>
                  <span className="muted"> · {st === 'completed' ? 'completed' : st === 'submitted' ? 'submitted' : st === 'in-progress' ? 'in progress' : 'not started'}</span>
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

function PrereqCard({ phase, idx }: { phase: Phase; idx: CurriculumIndex }) {
  const prereqs = describePrerequisites(phase, idx);
  if (!prereqs.length) return null;
  return (
    <section className="card side-card" aria-labelledby="prereq-title">
      <h2 id="prereq-title" className="card-title">Before you start</h2>
      <ul className="side-list side-list-plain">
        {prereqs.map((r, i) => (
          <li key={i}>{r.path ? <Link to={r.path}>{r.label}</Link> : r.label}</li>
        ))}
      </ul>
    </section>
  );
}
