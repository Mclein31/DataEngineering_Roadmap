/** One module: its lessons in order, the end-of-module quiz (pass ≥ 70%) and the practical assignment. */
import { useMemo } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ExerciseBlock } from '../components/content/ExerciseBlock';
import { InlineMarkdown, Markdown } from '../components/content/Markdown';
import { QuizBlock } from '../components/content/QuizBlock';
import { StateBadge, TierBadge } from '../components/ui/Badges';
import { EmptyState } from '../components/ui/Feedback';
import { Icon } from '../components/ui/Icon';
import { PageHeader, Section } from '../components/ui/Page';
import { ProgressBar } from '../components/ui/Progress';
import { useContent } from '../lib/content';
import { bestScore, buildIndex, lessonCheckProgress, moduleMinutes, moduleQuizPassed, moduleState, phasePath } from '../lib/curriculum';
import { minutes, pct, plural } from '../lib/format';
import { renderInline } from '../lib/markdown';
import { useStudyTimer } from '../lib/useStudyTimer';
import { lessonStatus, moduleCompletion, useProgress } from '../state';
import { NotFoundPanel } from './NotFound';

export default function ModulePage() {
  const { phaseId = '', moduleId = '' } = useParams();
  const content = useContent();
  const s = useProgress();
  const idx = useMemo(() => buildIndex(content.phases), [content.phases]);
  const entry = idx.moduleById.get(moduleId);
  useStudyTimer(!!entry);

  if (!entry || entry.phase.id !== phaseId) {
    return <NotFoundPanel title="This module does not exist" detail={`There is no module called “${moduleId}” in this phase.`} />;
  }
  const { phase, module: m } = entry;
  const c = moduleCompletion(s, m);
  const state = moduleState(s, m);
  const quizBest = bestScore(s, m.id);
  const order = [...idx.moduleById.values()];
  const at = order.findIndex((e) => e.module.id === m.id);
  const prev = order[at - 1];
  const next = order[at + 1];
  const nextLesson = m.lessons.find((l) => !s.lessons[l.id]?.completedAt);

  return (
    <div className="page">
      <PageHeader
        title={m.title}
        lead={m.summary ? <InlineMarkdown html={renderInline(m.summary)} /> : undefined}
        meta={
          <>
            <Link to={phasePath(phase.id)} className="pill pill-outline num">
              Phase {phase.number}
            </Link>
            <StateBadge state={state} />
            <span className="pill num">{plural(m.lessons.length, 'lesson')}</span>
            <span className="pill num">{minutes(moduleMinutes(m))}</span>
          </>
        }
        actions={
          nextLesson ? (
            <Link className="btn btn-primary" to={`/learn/${phase.id}/${m.id}/${nextLesson.id}`}>
              {lessonStatus(s, nextLesson.id) === 'not-started' && c.done === 0 ? 'Start module' : 'Continue'}
              <Icon name="arrow-right" />
            </Link>
          ) : undefined
        }
      />
      <ProgressBar value={c.total ? c.done / c.total : 0} tone={state === 'complete' ? 'done' : 'accent'} label="Module completion" className="page-progress" />

      <div className="split">
        <div className="split-main stack-32">
          {m.objectives.length > 0 && (
            <Section title="You will be able to">
              <ul className="checklist">
                {m.objectives.map((o, i) => (
                  <li key={i}>
                    <InlineMarkdown html={renderInline(o)} />
                  </li>
                ))}
              </ul>
            </Section>
          )}

          <Section title="Lessons" aside={<span className="muted num">{c.done} of {c.total} complete</span>}>
            {m.lessons.length === 0 ? (
              <EmptyState title="No lessons yet">This module has no lessons in this build.</EmptyState>
            ) : (
              <ol className="lesson-list">
                {m.lessons.map((l, i) => {
                  const st = lessonStatus(s, l.id);
                  const checks = lessonCheckProgress(s, l);
                  return (
                    <li key={l.id}>
                      <Link to={`/learn/${phase.id}/${m.id}/${l.id}`} className="lesson-row" data-status={st}>
                        <span className="lesson-mark" aria-hidden="true">
                          {st === 'complete' ? <Icon name="check" size={14} strokeWidth={2.2} /> : <span className="num">{i + 1}</span>}
                        </span>
                        <span className="lesson-row-text">
                          <span className="lesson-row-title">{l.title}</span>
                          {l.summary && <span className="lesson-row-summary"><InlineMarkdown html={renderInline(l.summary)} /></span>}
                        </span>
                        <span className="lesson-row-meta">
                          {checks.total > 0 && st !== 'complete' && (
                            <span className="muted num">
                              {checks.attempted}/{checks.total} checks
                            </span>
                          )}
                          {l.tier && l.tier !== 'browser' && <TierBadge tier={l.tier} />}
                          <span className="muted num">{minutes(l.minutes)}</span>
                        </span>
                        <span className="sr-only">{st === 'complete' ? 'Completed' : st === 'in-progress' ? 'In progress' : 'Not started'}</span>
                      </Link>
                    </li>
                  );
                })}
              </ol>
            )}
          </Section>

          {m.quiz.length > 0 && (
            <Section title="Module quiz" id="module-quiz" aside={<span className="muted num">{quizBest === null ? 'Not taken' : `Best ${pct(quizBest)}`}</span>}>
              <QuizBlock questions={m.quiz} scopeId={m.id} title="End-of-module check" note="Pass mark 70%. Wrong answers go to your review queue." passMark={0.7} />
            </Section>
          )}

          {m.assignment && (
            <Section title="Assignment" id="assignment">
              <div className="assignment stack-16">
                <h3>{m.assignment.title}</h3>
                <Markdown md={m.assignment.md} headingOffset={1} />
                {m.assignment.exercise && <ExerciseBlock exercise={m.assignment.exercise} />}
              </div>
            </Section>
          )}
        </div>

        <aside className="split-aside stack-16" aria-label="Module status">
          <section className="card side-card">
            <h2 className="card-title">Module status</h2>
            <dl className="facts">
              <div><dt>Lessons</dt><dd className="num">{c.done} / {c.total}</dd></div>
              <div><dt>Quiz</dt><dd className="num">{m.quiz.length === 0 ? 'None' : moduleQuizPassed(s, m) ? `Passed · ${pct(quizBest ?? 0)}` : quizBest === null ? 'Not taken' : `Best ${pct(quizBest)}`}</dd></div>
              <div><dt>Assignment</dt><dd>{!m.assignment ? 'None' : !m.assignment.exercise ? 'Written task' : s.exercises[m.assignment.exercise.id]?.solvedAt ? 'Solved' : s.exercises[m.assignment.exercise.id] ? `Best ${pct(s.exercises[m.assignment.exercise.id].bestScore)}` : 'Not attempted'}</dd></div>
            </dl>
            <p className="muted side-note">A module is complete when every lesson is done and the quiz is passed.</p>
          </section>
        </aside>
      </div>

      <nav className="pager" aria-label="Other modules">
        {prev ? (
          <Link className="pager-link" to={prev.path}>
            <Icon name="arrow-left" size={16} />
            <span>
              <span className="pager-dir">Previous module</span>
              <span className="pager-title">{prev.module.title}</span>
            </span>
          </Link>
        ) : (
          <span />
        )}
        {next && (
          <Link className="pager-link pager-next" to={next.path}>
            <span>
              <span className="pager-dir">{next.phase.id === phase.id ? 'Next module' : `Phase ${next.phase.number}`}</span>
              <span className="pager-title">{next.module.title}</span>
            </span>
            <Icon name="arrow-right" size={16} />
          </Link>
        )}
      </nav>
    </div>
  );
}
