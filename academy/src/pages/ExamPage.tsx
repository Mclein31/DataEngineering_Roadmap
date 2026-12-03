/**
 * Phase exam: timed, questions + coding tasks, pass mark, retake, result breakdown by topic.
 * The attempt is recorded with progress.recordQuiz(examScopeId(phaseId), results); passing counts
 * toward the phase milestone (exam passed + required projects completed).
 */
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import type { Exercise, Phase } from '../content/types';
import type { GradeResult } from '../engines/types';
import '../components/workbench/workbench.css';
import { QuestionView } from '../components/content/QuestionView';
import { ConfirmDialog, EmptyState, PageErrorBoundary } from '../components/ui/Feedback';
import { Icon } from '../components/ui/Icon';
import { PageHeader, Section } from '../components/ui/Page';
import { ProgressBar } from '../components/ui/Progress';
import { useContent } from '../lib/content';
import { buildIndex, phasePath, type CurriculumIndex } from '../lib/curriculum';
import { clearRunning, examDurationMs, loadRunning, saveRunning, scoreExam, type RunningExam } from '../lib/exam';
import { clock, date, pct, plural, time } from '../lib/format';
import { tagBreakdown, tagLabel } from '../lib/learner';
import { emptyResponse, isAnswered, type Grade, type Response } from '../lib/quiz';
import { useStudyTimer } from '../lib/useStudyTimer';
import {
  examPassed,
  examScopeId,
  phaseMilestoneEarned,
  phaseUnlocked,
  progress,
  useProgress,
  type ProgressSnapshot,
  type QuizAttempt,
} from '../state';
import { NotFoundPanel } from './NotFound';

// The workbench (CodeMirror + engines) and the solution block are separate chunks, loaded when an exam needs them.
const ExerciseWorkbench = lazy(() => import('../components/workbench').then((m) => ({ default: m.ExerciseWorkbench })));
const SolutionBlock = lazy(() => import('../components/workbench/HintsPanel').then((m) => ({ default: m.SolutionBlock })));

/** A coding task inside a running exam: the normal workbench with Hint, Solution and the explanation switched off. */
function ExamExercise({ exercise, onGraded }: { exercise: Exercise; onGraded: (g: GradeResult) => void }) {
  return (
    <section className="exercise-block" aria-label={`Exam task: ${exercise.title}`}>
      <PageErrorBoundary resetKey={exercise.id} what="coding task">
        <Suspense
          fallback={
            <div className="exercise-skeleton" aria-busy="true">
              <div className="exercise-skeleton-head">
                <strong>{exercise.title}</strong>
                <span className="muted">Loading the editor…</span>
              </div>
              <span className="skeleton" style={{ height: 180 }} />
            </div>
          }
        >
          <ExerciseWorkbench exercise={exercise} headingLevel={3} examMode onGraded={onGraded} />
        </Suspense>
      </PageErrorBoundary>
    </section>
  );
}

const solutionLanguage = (ex: Exercise) => (ex.kind === 'cli' ? 'bash' : ex.kind);

interface Outcome {
  attempt: QuizAttempt;
  grades: Record<string, Grade>;
  responses: Record<string, Response>;
  exercises: Record<string, number>;
  usedMs: number;
  /** Time ran out: during the exam, or while the learner was away. */
  timedOut: 'no' | 'here' | 'away';
}

export default function ExamPage() {
  const { phaseId = '' } = useParams();
  const content = useContent();
  const idx = useMemo(() => buildIndex(content.phases), [content.phases]);
  const phase = idx.phaseById.get(phaseId);
  if (!phase) return <NotFoundPanel title="This exam does not exist" detail={`There is no phase called “${phaseId}”.`} />;
  return <Exam key={phase.id} phase={phase} idx={idx} />;
}

function Exam({ phase, idx }: { phase: Phase; idx: CurriculumIndex }) {
  const s = useProgress();
  const [running, setRunning] = useState<RunningExam | null>(() => loadRunning(phase.id));
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  useStudyTimer(!!running);

  const submit = useCallback(
    (r: RunningExam, timedOut: Outcome['timedOut']) => {
      const scored = scoreExam(phase, r.responses, r.exercises);
      const attempt = progress.recordQuiz(examScopeId(phase.id), scored.results);
      clearRunning(phase.id);
      setRunning(null);
      setOutcome({
        attempt,
        grades: scored.grades,
        responses: r.responses,
        exercises: r.exercises,
        usedMs: Math.min(examDurationMs(phase), Date.now() - r.startedAt),
        timedOut,
      });
      window.scrollTo(0, 0);
    },
    [phase],
  );

  // An attempt that ran out of time while the learner was away is submitted as it stands.
  useEffect(() => {
    const stored = loadRunning(phase.id); // re-read: a second effect run (React StrictMode) must not submit twice
    if (stored && Date.now() >= stored.startedAt + examDurationMs(phase)) submit(stored, 'away');
  }, [phase, submit]);

  const items = phase.exam.questions.length + phase.exam.exercises.length;
  if (items === 0) {
    return (
      <div className="page page-narrow">
        <PageHeader title={`Phase ${phase.number} exam`} />
        <EmptyState title="This exam has no questions yet" center>
          The Phase {phase.number} exam has not been written for this build. <Link to={phasePath(phase.id)}>Back to the phase</Link>
        </EmptyState>
      </div>
    );
  }

  if (running) return <ExamRunning phase={phase} run={running} onChange={(r) => { saveRunning(r); setRunning(r); }} onSubmit={(r, t) => submit(r, t)} />;
  if (outcome) return <ExamResult phase={phase} idx={idx} s={s} outcome={outcome} onRetake={() => setOutcome(null)} />;
  return (
    <ExamIntro
      phase={phase}
      idx={idx}
      s={s}
      onStart={() => {
        const r: RunningExam = { phaseId: phase.id, startedAt: Date.now(), responses: {}, exercises: {} };
        saveRunning(r);
        setRunning(r);
        window.scrollTo(0, 0);
      }}
    />
  );
}

/* ---------------- before the exam ---------------- */

function ExamIntro({ phase, idx, s, onStart }: { phase: Phase; idx: CurriculumIndex; s: ProgressSnapshot; onStart: () => void }) {
  const unlocked = phaseUnlocked(s, phase, idx.phases);
  const passed = examPassed(s, phase.id, phase.exam.passPercent);
  const attempts = s.quizzes.filter((q) => q.scopeId === examScopeId(phase.id)).slice().reverse();
  const prev = idx.phases.find((p) => p.number === phase.number - 1);
  const { questions, exercises } = phase.exam;

  return (
    <div className="page page-narrow">
      <PageHeader
        title={`Phase ${phase.number} exam`}
        lead={phase.title}
        meta={passed ? <span className="pill pill-success"><Icon name="check" />Passed</span> : undefined}
      />

      <section className="card exam-rules" aria-labelledby="rules-title">
        <h2 id="rules-title" className="card-title">How it works</h2>
        <dl className="facts facts-row">
          <div><dt>Time limit</dt><dd className="num">{phase.exam.minutes} min</dd></div>
          <div><dt>Pass mark</dt><dd className="num">{phase.exam.passPercent}%</dd></div>
          <div><dt>Questions</dt><dd className="num">{questions.length}</dd></div>
          <div><dt>Coding tasks</dt><dd className="num">{exercises.length}</dd></div>
        </dl>
        <ul className="rules">
          <li>The clock starts when you press Start and keeps running if you leave the page; come back to the exam to continue.</li>
          <li>Answers are revealed only after you submit. Every question and coding task counts the same; partly right answers earn partial credit.</li>
          {exercises.length > 0 && <li>Coding tasks are graded each time you press Check inside them; your best check counts. Hints and solutions are switched off during the exam.</li>}
          <li>When time runs out the exam is submitted with the answers you have given. You can retake it as often as you like.</li>
        </ul>
        {unlocked ? (
          <button type="button" className="btn btn-primary btn-lg" onClick={onStart}>
            <Icon name="timer" />
            {attempts.length ? 'Start a new attempt' : 'Start the exam'}
          </button>
        ) : (
          <div className="callout" data-tone="info">
            <span className="callout-icon"><Icon name="lock" /></span>
            <span className="callout-title">This exam opens after the Phase {phase.number - 1} milestone</span>
            <div className="callout-body">
              <p>
                Pass the {prev ? <Link to={`/exam/${prev.id}`}>Phase {prev.number} exam</Link> : 'previous exam'} and complete its required projects first. The lessons of this phase are open now.
              </p>
            </div>
          </div>
        )}
      </section>

      <Section title="Your attempts">
        {attempts.length === 0 ? (
          <EmptyState title="No attempts yet">Your scores appear here after each attempt.</EmptyState>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th scope="col">Date</th>
                  <th scope="col" className="num">Score</th>
                  <th scope="col">Result</th>
                </tr>
              </thead>
              <tbody>
                {attempts.slice(0, 10).map((a) => (
                  <tr key={a.at}>
                    <td>{date(a.at)}, {time(a.at)}</td>
                    <td className="num">{pct(a.score)}</td>
                    <td>{a.score * 100 >= phase.exam.passPercent ? <span className="pill pill-success">Passed</span> : <span className="pill">Below pass mark</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Section>
    </div>
  );
}

/* ---------------- during the exam ---------------- */

function ExamRunning({ phase, run, onChange, onSubmit }: { phase: Phase; run: RunningExam; onChange: (r: RunningExam) => void; onSubmit: (r: RunningExam, timedOut: Outcome['timedOut']) => void }) {
  const end = run.startedAt + examDurationMs(phase);
  const [left, setLeft] = useState(() => Math.max(0, end - Date.now()));
  const [confirm, setConfirm] = useState(false);
  const [announce, setAnnounce] = useState('');
  const runRef = useRef(run);
  runRef.current = run;
  const submitted = useRef(false);

  const finish = useCallback(
    (timedOut: Outcome['timedOut']) => {
      if (submitted.current) return;
      submitted.current = true;
      onSubmit(runRef.current, timedOut);
    },
    [onSubmit],
  );

  useEffect(() => {
    const t = window.setInterval(() => {
      const ms = Math.max(0, end - Date.now());
      setLeft(ms);
      const min = Math.ceil(ms / 60_000);
      if (ms > 0 && (min === 5 || min === 1) && ms % 60_000 > 59_000) setAnnounce(`${plural(min, 'minute')} left`);
      if (ms <= 0) finish('here');
    }, 1000);
    return () => window.clearInterval(t);
  }, [end, finish]);

  const { questions, exercises } = phase.exam;
  const answered = questions.filter((q) => run.responses[q.id] && isAnswered(q, run.responses[q.id])).length + exercises.filter((e) => run.exercises[e.id] !== undefined).length;
  const total = questions.length + exercises.length;
  const low = left < 5 * 60_000;

  return (
    <div className="page page-narrow exam-running">
      <div className="exam-bar" role="region" aria-label="Exam status">
        <div className="exam-bar-inner">
          <h1 className="exam-bar-title">Phase {phase.number} exam</h1>
          <span className="exam-clock num" data-low={low || undefined} role="timer" aria-label={`Time left: ${clock(left / 1000)}`}>
            <Icon name="timer" size={16} />
            {clock(left / 1000)}
          </span>
          <span className="num muted exam-count">
            {answered}/{total} answered
          </span>
          <button type="button" className="btn btn-primary btn-sm" onClick={() => (answered < total ? setConfirm(true) : finish('no'))}>
            Submit
          </button>
        </div>
        <ProgressBar value={1 - left / examDurationMs(phase)} size="sm" label="Time used" />
        <span className="sr-only" aria-live="polite">{announce}</span>
      </div>

      {questions.length > 0 && (
        <Section title="Questions" aside={<span className="muted num">{questions.length}</span>}>
          <ol className="exam-list">
            {questions.map((q, i) => (
              <li key={q.id} className="exam-item">
                <QuestionView
                  question={q}
                  number={i + 1}
                  total={questions.length}
                  response={run.responses[q.id] ?? emptyResponse(q)}
                  onChange={(r) => onChange({ ...run, responses: { ...run.responses, [q.id]: r } })}
                  showFeedback={false}
                />
              </li>
            ))}
          </ol>
        </Section>
      )}

      {exercises.length > 0 && (
        <Section title="Coding tasks" aside={<span className="muted num">{exercises.length}</span>}>
          <div className="stack-24">
            {exercises.map((ex) => (
              <div key={ex.id}>
                <ExamExercise
                  exercise={ex}
                  onGraded={(g) => {
                    const cur = runRef.current;
                    const best = Math.max(cur.exercises[ex.id] ?? 0, g.score);
                    onChange({ ...cur, exercises: { ...cur.exercises, [ex.id]: best } });
                  }}
                />
                <p className="muted exam-ex-score num">
                  {run.exercises[ex.id] === undefined ? 'Not checked yet' : `Best check in this attempt: ${pct(run.exercises[ex.id])}`}
                </p>
              </div>
            ))}
          </div>
        </Section>
      )}

      <div className="exam-submit">
        <button type="button" className="btn btn-primary btn-lg" onClick={() => (answered < total ? setConfirm(true) : finish('no'))}>
          Submit the exam
        </button>
        <span className="muted num">
          {answered} of {total} answered · {clock(left / 1000)} left
        </span>
      </div>

      <ConfirmDialog open={confirm} title="Submit with unanswered items?" confirmLabel="Submit now" onConfirm={() => finish('no')} onClose={() => setConfirm(false)}>
        {plural(total - answered, 'item')} {total - answered === 1 ? 'has' : 'have'} no answer and will score 0. You still have {clock(left / 1000)} left.
      </ConfirmDialog>
    </div>
  );
}

/* ---------------- after the exam ---------------- */

function ExamResult({ phase, idx, s, outcome, onRetake }: { phase: Phase; idx: CurriculumIndex; s: ProgressSnapshot; outcome: Outcome; onRetake: () => void }) {
  const { attempt } = outcome;
  const passed = attempt.score * 100 >= phase.exam.passPercent;
  const breakdown = tagBreakdown(attempt.results);
  const milestone = phaseMilestoneEarned(s, phase);
  const projectsLeft = phase.requiredProjects.filter((id) => s.projects[id]?.status !== 'completed');
  const unlocked = phaseUnlocked(s, phase, idx.phases);
  const nextPhase = idx.phases.find((p) => p.number === phase.number + 1);
  const { projects } = useContent();
  const headingRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => headingRef.current?.focus(), []);

  return (
    <div className="page page-narrow">
      <header className="exam-result" data-passed={passed || undefined}>
        <h1 ref={headingRef} tabIndex={-1}>
          {passed ? `Passed: Phase ${phase.number} exam` : `Not passed yet: Phase ${phase.number} exam`}
        </h1>
        <p className="exam-score num">
          <strong>{pct(attempt.score)}</strong>
          <span className="muted"> · pass mark {phase.exam.passPercent}% · {clock(outcome.usedMs / 1000)} used</span>
        </p>
        {outcome.timedOut === 'away' && <p className="muted">Time ran out while you were away, so this attempt was submitted with the answers you had given.</p>}
        {outcome.timedOut === 'here' && <p className="muted">Time ran out; the exam was submitted with the answers you had given.</p>}
        {passed ? (
          milestone ? (
            <p>The Phase {phase.number} milestone is earned.{nextPhase && unlocked ? <> The <Link to={`/exam/${nextPhase.id}`}>Phase {nextPhase.number} exam</Link> is now open.</> : null}</p>
          ) : (
            <p>
              The exam counts toward the Phase {phase.number} milestone. To earn it, complete {projectsLeft.length === 1 ? 'the required project' : 'the required projects'}:{' '}
              {projectsLeft.map((id, i) => (
                <span key={id}>
                  {i > 0 && ', '}
                  <Link to={`/projects/${id}`}>{projects.find((p) => p.id === id)?.title ?? id}</Link>
                </span>
              ))}
              .
            </p>
          )
        ) : (
          <p>Review the explanations below, revisit the weakest topics, then try again. Wrong answers were added to your review queue.</p>
        )}
        <div className="row row-wrap">
          <button type="button" className="btn btn-primary" onClick={onRetake}>
            <Icon name="rotate" />
            Retake the exam
          </button>
          <Link className="btn btn-secondary" to={phasePath(phase.id)}>
            Back to Phase {phase.number}
          </Link>
          <Link className="btn btn-ghost" to="/review">
            Open review
          </Link>
        </div>
      </header>

      <Section title="By topic">
        <div className="table-wrap">
          <table className="table breakdown">
            <thead>
              <tr>
                <th scope="col">Topic</th>
                <th scope="col" className="num">Items</th>
                <th scope="col" className="num">Score</th>
                <th scope="col" className="bar-col"><span className="sr-only">Score bar</span></th>
              </tr>
            </thead>
            <tbody>
              {breakdown.map((b) => {
                const lessons = idx.lessonsByTag.get(b.tag) ?? [];
                return (
                  <tr key={b.tag}>
                    <th scope="row">
                      {lessons.length && b.score < 0.7 ? <Link to={lessons[0].path} title={`Revisit: ${lessons[0].lesson.title}`}>{tagLabel(b.tag)}</Link> : tagLabel(b.tag)}
                    </th>
                    <td className="num">{b.items}</td>
                    <td className="num" data-low={b.score < 0.7 || undefined}>{pct(b.score)}</td>
                    <td className="bar-col">
                      <ProgressBar value={b.score} size="sm" tone={b.score >= 0.7 ? 'done' : 'accent'} label={`${tagLabel(b.tag)} score`} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="muted table-note">Topics under 70% link to a lesson that teaches them.</p>
      </Section>

      {phase.exam.questions.length > 0 && (
        <Section title="Questions and explanations">
          <ol className="exam-list">
            {phase.exam.questions.map((q, i) => (
              <li key={q.id} className="exam-item">
                <QuestionView
                  question={q}
                  number={i + 1}
                  total={phase.exam.questions.length}
                  response={outcome.responses[q.id] ?? emptyResponse(q)}
                  onChange={() => undefined}
                  grade={outcome.grades[q.id]}
                />
              </li>
            ))}
          </ol>
        </Section>
      )}

      {phase.exam.exercises.length > 0 && (
        <Section title="Coding tasks">
          <ul className="side-list exam-task-list">
            {phase.exam.exercises.map((ex) => {
              const sc = outcome.exercises[ex.id];
              return (
                <li key={ex.id} data-done={sc !== undefined && sc >= 1 ? true : undefined}>
                  <Icon name={sc !== undefined && sc >= 1 ? 'check-circle' : 'code'} size={16} />
                  <span className="exam-task-body">
                    <span>
                      {ex.title}
                      <span className="muted num"> · {sc === undefined ? 'not checked (0%)' : pct(sc)}</span>
                    </span>
                    <details className="exam-task-solution">
                      <summary>Show the solution and explanation</summary>
                      <Suspense fallback={<span className="skeleton" style={{ height: 80, display: 'block' }} />}>
                        <SolutionBlock title={ex.title} solution={ex.solution} explanation={ex.solutionExplanation} language={solutionLanguage(ex)} noXp={false} />
                      </Suspense>
                    </details>
                  </span>
                </li>
              );
            })}
          </ul>
        </Section>
      )}
    </div>
  );
}
