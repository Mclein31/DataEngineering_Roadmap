/**
 * Spaced repetition. Questions and exercises the learner got wrong come back when they are due:
 * the item is asked again, the learner sees the explanation, then grades their recall (SM-2):
 * Again (1) · Hard (3) · Good (4) · Easy (5). Keys 1–4 grade once the answer is shown.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import type { Exercise, Question } from '../content/types';
import { ExerciseBlock } from '../components/content/ExerciseBlock';
import { QuestionView } from '../components/content/QuestionView';
import { EmptyState } from '../components/ui/Feedback';
import { Icon } from '../components/ui/Icon';
import { PageHeader, Section, Stat, StatGrid } from '../components/ui/Page';
import { ProgressBar } from '../components/ui/Progress';
import { useNow } from '../components/layout/useShellData';
import { useContent } from '../lib/content';
import { buildIndex, type CurriculumIndex } from '../lib/curriculum';
import { dueIn, pct, plural } from '../lib/format';
import { emptyResponse, gradeQuestion, isAnswered, type Grade, type Response } from '../lib/quiz';
import { useStudyTimer } from '../lib/useStudyTimer';
import { dueReviews, getProgress, progress, useProgress, type ReviewCard } from '../state';

interface Resolved {
  card: ReviewCard;
  question?: Question;
  exercise?: Exercise;
  scope: string;
  path: string;
}

function resolve(card: ReviewCard, idx: CurriculumIndex): Resolved | null {
  const q = idx.questionById.get(card.id);
  if (q) return { card, question: q.question, scope: q.scope, path: q.path };
  const e = idx.exerciseById.get(card.id);
  if (e) return { card, exercise: e.exercise, scope: e.scope, path: e.path };
  return null;
}

const GRADES = [
  { grade: 1, label: 'Again', hint: 'Forgot it: see it again tomorrow', key: '1' },
  { grade: 3, label: 'Hard', hint: 'Recalled with real effort', key: '2' },
  { grade: 4, label: 'Good', hint: 'Recalled after a moment', key: '3' },
  { grade: 5, label: 'Easy', hint: 'Knew it at once: longest gap', key: '4' },
] as const;

export default function ReviewPage() {
  const content = useContent();
  const s = useProgress();
  const now = useNow();
  const idx = useMemo(() => buildIndex(content.phases), [content.phases]);
  const [session, setSession] = useState<{ queue: string[]; done: { id: string; grade: number }[] } | null>(null);
  useStudyTimer(!!session);

  const due = dueReviews(s, now);
  const resolvable = due.map((c) => resolve(c, idx)).filter((r): r is Resolved => r !== null);
  const orphaned = due.length - resolvable.length;

  if (session) {
    return (
      <Session
        idx={idx}
        queue={session.queue}
        done={session.done}
        onGraded={(id, grade) => setSession((cur) => (cur ? { ...cur, done: [...cur.done, { id, grade }] } : cur))}
        onSkip={(id) => setSession((cur) => (cur ? { ...cur, queue: [...cur.queue.filter((x) => x !== id), id] } : cur))}
        onExit={() => setSession(null)}
      />
    );
  }

  const cards = Object.values(s.reviews);
  const weekAhead = cards.filter((c) => {
    const t = Date.parse(c.due);
    return t > now.getTime() && t <= now.getTime() + 7 * 86_400_000;
  }).length;
  const mature = cards.filter((c) => c.intervalDays >= 21).length;
  const upcoming = cards
    .filter((c) => Date.parse(c.due) > now.getTime())
    .sort((a, b) => Date.parse(a.due) - Date.parse(b.due))
    .slice(0, 12)
    .map((c) => resolve(c, idx))
    .filter((r): r is Resolved => r !== null);

  return (
    <div className="page page-narrow">
      <PageHeader
        title="Review"
        lead="Questions and exercises you got wrong come back here just before you would forget them. Answer, read the explanation, then rate how well you remembered."
        actions={
          resolvable.length > 0 ? (
            <button type="button" className="btn btn-primary btn-lg" onClick={() => setSession({ queue: resolvable.map((r) => r.card.id), done: [] })}>
              <Icon name="review" />
              Review {plural(resolvable.length, 'card')}
            </button>
          ) : undefined
        }
      />

      <StatGrid label="Review deck">
        <Stat label="Due now" value={resolvable.length} />
        <Stat label="Due in the next 7 days" value={weekAhead} />
        <Stat label="Cards in your deck" value={cards.length} />
        <Stat label="Remembered for 3+ weeks" value={mature} />
      </StatGrid>

      {resolvable.length === 0 && (
        <EmptyState title={cards.length === 0 ? 'Your review deck is empty' : 'Nothing is due right now'} center>
          {cards.length === 0
            ? 'When you answer a question wrong or a coding exercise fails its checks, it is added here and scheduled for review.'
            : upcoming[0]
              ? `The next card is ${dueIn(upcoming[0].card.due, now).toLowerCase()}.`
              : 'Check back tomorrow.'}
        </EmptyState>
      )}

      {orphaned > 0 && (
        <p className="muted table-note">
          {plural(orphaned, 'due card')} {orphaned === 1 ? 'belongs' : 'belong'} to an item that is no longer in the curriculum and {orphaned === 1 ? 'is' : 'are'} skipped.
        </p>
      )}

      {upcoming.length > 0 && (
        <Section title="Coming up">
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th scope="col">Item</th>
                  <th scope="col">From</th>
                  <th scope="col">When</th>
                  <th scope="col" className="num">Lapses</th>
                </tr>
              </thead>
              <tbody>
                {upcoming.map((r) => (
                  <tr key={r.card.id}>
                    <td className="cell-clip">{r.question ? firstLine(r.question.prompt) : r.exercise!.title}</td>
                    <td>
                      <Link to={r.path}>{r.scope}</Link>
                    </td>
                    <td className="nowrap">{dueIn(r.card.due, now)}</td>
                    <td className="num">{r.card.lapses}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Section>
      )}
    </div>
  );
}

function firstLine(md: string): string {
  const t = md.replace(/```[\s\S]*?```/g, ' ').replace(/[`*_#>]/g, '').replace(/\s+/g, ' ').trim();
  return t.length > 90 ? `${t.slice(0, 88)}…` : t;
}

/* ---------------- the session ---------------- */

interface SessionProps {
  idx: CurriculumIndex;
  queue: string[];
  done: { id: string; grade: number }[];
  onGraded: (id: string, grade: number) => void;
  onSkip: (id: string) => void;
  onExit: () => void;
}

function Session({ idx, queue, done, onGraded, onSkip, onExit }: SessionProps) {
  const remaining = queue.filter((id) => !done.some((d) => d.id === id));
  const currentId = remaining[0];
  const current = useMemo(() => {
    const card = currentId ? getProgress().reviews[currentId] : undefined;
    return card ? resolve(card, idx) : null;
  }, [currentId, idx]);

  if (!current) {
    const again = done.filter((d) => d.grade < 3).length;
    return (
      <div className="page page-narrow">
        <PageHeader title="Review done" lead={done.length ? `You reviewed ${plural(done.length, 'card')}.` : 'There was nothing left to review.'} />
        {done.length > 0 && (
          <StatGrid label="Session summary">
            <Stat label="Reviewed" value={done.length} />
            <Stat label="Remembered" value={done.length - again} sub={pct((done.length - again) / done.length)} />
            <Stat label="To see again tomorrow" value={again} />
          </StatGrid>
        )}
        <div className="row row-wrap">
          <button type="button" className="btn btn-primary" onClick={onExit}>
            Back to the deck
          </button>
          <Link to="/" className="btn btn-secondary">
            Dashboard
          </Link>
        </div>
      </div>
    );
  }

  const total = queue.length;
  return (
    <div className="page page-narrow review-session">
      <div className="review-bar">
        <span className="num">
          Card {done.length + 1} of {total}
        </span>
        <ProgressBar value={done.length / total} size="sm" label="Review session progress" />
        <button type="button" className="btn btn-ghost btn-sm" onClick={onExit}>
          End session
        </button>
      </div>
      <ReviewCardView key={current.card.id} item={current} onGraded={(g) => onGraded(current.card.id, g)} onSkip={() => onSkip(current.card.id)} canSkip={remaining.length > 1} />
    </div>
  );
}

function ReviewCardView({ item, onGraded, onSkip, canSkip }: { item: Resolved; onGraded: (grade: number) => void; onSkip: () => void; canSkip: boolean }) {
  const q = item.question;
  const [response, setResponse] = useState<Response | null>(q ? emptyResponse(q) : null);
  const [grade, setGrade] = useState<Grade | null>(null);
  const [exerciseScore, setExerciseScore] = useState<number | null>(null);
  const [gaveUp, setGaveUp] = useState(false);
  const gradesRef = useRef<HTMLDivElement>(null);

  const answered = q ? !!grade : exerciseScore !== null || gaveUp;
  const correctness = q ? (grade ? (grade.correct ? 1 : grade.score) : 0) : exerciseScore ?? 0;
  const suggested = !answered ? null : correctness >= 1 ? 4 : correctness > 0 ? 3 : 1;

  const commit = (g: number) => {
    progress.reviewAnswered(item.card.id, g);
    onGraded(g);
  };

  useEffect(() => {
    if (answered) gradesRef.current?.querySelector<HTMLButtonElement>('[data-suggested]')?.focus();
  }, [answered]);

  // 1–4 grade once the answer is shown (not while typing in an editor or field).
  useEffect(() => {
    if (!answered) return;
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.closest('.cm-editor'))) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const g = GRADES.find((x) => x.key === e.key);
      if (g) {
        e.preventDefault();
        commit(g.grade);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [answered]);

  return (
    <article className="review-card" aria-label="Review card">
      <p className="review-from muted">
        From <Link to={item.path}>{item.scope}</Link>
        {item.card.lapses > 0 && ` · forgotten ${plural(item.card.lapses, 'time')}`}
      </p>

      {q && response && (
        <div className="card">
          <QuestionView question={q} response={response} onChange={setResponse} grade={grade} />
          {!grade && (
            <div className="quiz-actions">
              <button type="button" className="btn btn-primary btn-sm" disabled={!isAnswered(q, response)} onClick={() => setGrade(gradeQuestion(q, response))}>
                Show answer
              </button>
              {canSkip && (
                <button type="button" className="btn btn-ghost btn-sm" onClick={onSkip}>
                  Skip for now
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {item.exercise && (
        <div className="stack-12">
          <ExerciseBlock exercise={item.exercise} headingLevel={2} onGraded={(g) => setExerciseScore((cur) => Math.max(cur ?? 0, g.score))} />
          {!answered && (
            <div className="row row-wrap">
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => setGaveUp(true)}>
                I can’t solve it right now
              </button>
              {canSkip && (
                <button type="button" className="btn btn-ghost btn-sm" onClick={onSkip}>
                  Skip for now
                </button>
              )}
            </div>
          )}
          {exerciseScore !== null && <p className="muted num">Best check: {pct(exerciseScore)}. You can keep improving it before you rate.</p>}
        </div>
      )}

      {answered && (
        <div className="review-grades" ref={gradesRef} role="group" aria-label="How well did you remember it?">
          <p className="review-grades-title">How well did you remember it?</p>
          <div className="review-grade-row">
            {GRADES.map((g) => (
              <button
                key={g.grade}
                type="button"
                className={`btn ${g.grade === suggested ? 'btn-primary' : 'btn-secondary'} review-grade`}
                data-suggested={g.grade === suggested || undefined}
                onClick={() => commit(g.grade)}
                aria-keyshortcuts={g.key}
              >
                <span className="review-grade-label">{g.label}</span>
                <span className="review-grade-hint">{g.hint}</span>
                <span className="kbd" aria-hidden="true">{g.key}</span>
              </button>
            ))}
          </div>
        </div>
      )}
    </article>
  );
}
