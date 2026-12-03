/**
 * A set of knowledge-check questions with instant feedback, retry and partial credit.
 * Once every question in the set has been checked, the attempt is recorded with
 * progress.recordQuiz(scopeId, results); after a retry, the next full pass is recorded again.
 */
import { useMemo, useState } from 'react';
import type { Question } from '../../content/types';
import { answeredQuestions } from '../../lib/curriculum';
import { pct, relativeDay } from '../../lib/format';
import { emptyResponse, gradeQuestion, isAnswered, toResult, type Grade, type Response } from '../../lib/quiz';
import { progress, useProgress } from '../../state';
import { Icon } from '../ui/Icon';
import { QuestionView } from './QuestionView';

interface Props {
  questions: Question[];
  scopeId: string;
  title?: string;
  /** Shown under the title, e.g. "Pass mark 70%". */
  note?: string;
  passMark?: number; // 0..1; when set the summary says passed / not yet
}

export function QuizBlock({ questions, scopeId, title = 'Check your understanding', note, passMark }: Props) {
  const snap = useProgress();
  const [responses, setResponses] = useState<Record<string, Response>>({});
  const [grades, setGrades] = useState<Record<string, Grade>>({});
  const [dirty, setDirty] = useState(false);

  const previous = useMemo(() => {
    const ids = new Set(questions.map((q) => q.id));
    const attempts = snap.quizzes.filter((a) => a.scopeId === scopeId && a.results.some((r) => ids.has(r.questionId)));
    if (!attempts.length) return null;
    const best = Math.max(...attempts.map((a) => a.score));
    return { count: attempts.length, last: attempts[attempts.length - 1], best };
  }, [snap.quizzes, scopeId, questions]);

  const answeredBefore = useMemo(() => answeredQuestions(snap, scopeId), [snap, scopeId]);

  if (!questions.length) return null;

  const responseFor = (q: Question) => responses[q.id] ?? emptyResponse(q);
  const gradedCount = questions.filter((q) => grades[q.id]).length;
  const allGraded = gradedCount === questions.length;
  const score = allGraded ? questions.reduce((a, q) => a + grades[q.id].score, 0) / questions.length : 0;

  const check = (q: Question) => {
    const g = gradeQuestion(q, responseFor(q));
    const nextGrades = { ...grades, [q.id]: g };
    setGrades(nextGrades);
    const complete = questions.every((x) => nextGrades[x.id]);
    if (complete) {
      progress.recordQuiz(
        scopeId,
        questions.map((x) => toResult(x, nextGrades[x.id])),
      );
      setDirty(false);
    } else {
      setDirty(true);
    }
  };

  const retry = (q: Question) => {
    setGrades((m) => omit(m, q.id));
    setResponses((m) => omit(m, q.id));
  };

  const retryAll = () => {
    setGrades({});
    setResponses({});
    setDirty(false);
  };

  return (
    <section className="quiz-block" aria-label={title}>
      <header className="quiz-head">
        <div className="row">
          <Icon name="quiz" size={18} />
          <h3>{title}</h3>
        </div>
        <span className="muted num">
          {gradedCount} of {questions.length} checked
        </span>
      </header>
      {(note || previous) && (
        <p className="quiz-note muted">
          {note}
          {note && previous ? ' · ' : ''}
          {previous &&
            `Answered ${previous.count === 1 ? 'once' : `${previous.count} times`}, last ${relativeDay(previous.last.at).toLowerCase()} at ${pct(previous.last.score)}; best ${pct(previous.best)}.`}
        </p>
      )}

      <ol className="quiz-list">
        {questions.map((q, i) => {
          const r = responseFor(q);
          const g = grades[q.id];
          return (
            <li key={q.id} className="quiz-item">
              <QuestionView
                question={q}
                number={i + 1}
                total={questions.length}
                response={r}
                onChange={(next) => setResponses((m) => ({ ...m, [q.id]: next }))}
                grade={g}
              />
              <div className="quiz-actions">
                {!g ? (
                  <button className="btn btn-primary btn-sm" disabled={!isAnswered(q, r)} onClick={() => check(q)}>
                    Check answer
                  </button>
                ) : (
                  <button className="btn btn-secondary btn-sm" onClick={() => retry(q)}>
                    <Icon name="rotate" />
                    Try again
                  </button>
                )}
                {!g && answeredBefore.has(q.id) && <span className="muted">Answered before</span>}
              </div>
            </li>
          );
        })}
      </ol>

      {allGraded && !dirty && (
        <div className="quiz-summary" role="status">
          <div>
            <strong className="num">{pct(score)}</strong>
            <span className="muted">
              {' '}
              {passMark !== undefined
                ? score >= passMark
                  ? `· passed (pass mark ${pct(passMark)})`
                  : `· pass mark is ${pct(passMark)}; review the explanations and try again`
                : `· ${questions.filter((q) => grades[q.id].correct).length} of ${questions.length} fully correct`}
            </span>
          </div>
          <button className="btn btn-ghost btn-sm" onClick={retryAll}>
            <Icon name="rotate" />
            Retake all
          </button>
        </div>
      )}
    </section>
  );
}

function omit<T>(map: Record<string, T>, key: string): Record<string, T> {
  const next = { ...map };
  delete next[key];
  return next;
}
