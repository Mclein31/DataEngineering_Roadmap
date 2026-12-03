/**
 * One knowledge-check question: mcq (single / multi), true-false, fill-in-the-blank.
 * Controlled: the parent owns the response and the grade. When `grade` is set the inputs lock
 * and the feedback shows (explanation for right AND wrong answers, the correct answer when wrong).
 */
import { useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { Question } from '../../content/types';
import { renderBlanks, renderInline } from '../../lib/markdown';
import { answerText, correctOptions, isMulti, type Grade, type Response } from '../../lib/quiz';
import { Icon } from '../ui/Icon';
import { InlineMarkdown, Markdown } from './Markdown';

interface Props {
  question: Question;
  number?: number;
  total?: number;
  response: Response;
  onChange: (r: Response) => void;
  grade?: Grade | null;
  /** Show feedback once graded (false in a running exam). */
  showFeedback?: boolean;
  disabled?: boolean;
}

export function QuestionView({ question: q, number, total, response, onChange, grade, showFeedback = true, disabled }: Props) {
  const uid = useId();
  const locked = !!grade || !!disabled;
  const reveal = !!grade && showFeedback;
  const promptId = `${uid}-prompt`;

  return (
    <fieldset className="question" data-state={reveal ? (grade!.correct ? 'right' : grade!.score > 0 ? 'partial' : 'wrong') : undefined}>
      <legend className="sr-only">{number ? `Question ${number}${total ? ` of ${total}` : ''}` : 'Question'}</legend>
      <div className="question-meta">
        {number !== undefined && (
          <span className="num">
            {number}
            {total ? ` / ${total}` : ''}
          </span>
        )}
        <span>{kindLabel(q)}</span>
      </div>

      {q.kind === 'fill' ? (
        <FillPrompt
          id={promptId}
          prompt={q.prompt}
          answers={q.answers}
          values={response.kind === 'fill' ? response.values : []}
          onChange={(values) => onChange({ kind: 'fill', values })}
          parts={reveal ? grade!.parts : undefined}
          locked={locked}
        />
      ) : (
        <div id={promptId}>
          <Markdown md={q.prompt} headingOffset={3} className="question-prompt prose-compact" />
        </div>
      )}

      {q.kind === 'mcq' && (
        <div className="options" role={isMulti(q) ? 'group' : 'radiogroup'} aria-labelledby={promptId}>
          {q.options.map((opt, i) => {
            const selected = response.kind === 'mcq' && response.selected.includes(i);
            const isRight = correctOptions(q).includes(i);
            const state = reveal ? (isRight ? 'right' : selected ? 'wrong' : undefined) : undefined;
            return (
              <label key={i} className="option" data-selected={selected || undefined} data-state={state}>
                <input
                  type={isMulti(q) ? 'checkbox' : 'radio'}
                  name={`${uid}-opt`}
                  checked={selected}
                  disabled={locked}
                  onChange={() => {
                    const cur = response.kind === 'mcq' ? response.selected : [];
                    const next = isMulti(q) ? (cur.includes(i) ? cur.filter((x) => x !== i) : [...cur, i].sort()) : [i];
                    onChange({ kind: 'mcq', selected: next });
                  }}
                />
                <InlineMarkdown className="option-text" html={renderInline(opt)} />
                {state === 'right' && <Icon name="check-circle" className="option-mark" label="Correct answer" />}
                {state === 'wrong' && <Icon name="x-circle" className="option-mark" label="Your answer, incorrect" />}
              </label>
            );
          })}
        </div>
      )}

      {q.kind === 'truefalse' && (
        <div className="options options-inline" role="radiogroup" aria-labelledby={promptId}>
          {[true, false].map((v) => {
            const selected = response.kind === 'truefalse' && response.value === v;
            const state = reveal ? (q.answer === v ? 'right' : selected ? 'wrong' : undefined) : undefined;
            return (
              <label key={String(v)} className="option" data-selected={selected || undefined} data-state={state}>
                <input
                  type="radio"
                  name={`${uid}-tf`}
                  checked={selected}
                  disabled={locked}
                  onChange={() => onChange({ kind: 'truefalse', value: v })}
                />
                <span className="option-text">{v ? 'True' : 'False'}</span>
                {state === 'right' && <Icon name="check-circle" className="option-mark" label="Correct answer" />}
                {state === 'wrong' && <Icon name="x-circle" className="option-mark" label="Your answer, incorrect" />}
              </label>
            );
          })}
        </div>
      )}

      {reveal && <Feedback question={q} grade={grade!} />}
    </fieldset>
  );
}

function kindLabel(q: Question): string {
  if (q.kind === 'mcq') return isMulti(q) ? 'Select all that apply' : 'Choose one';
  if (q.kind === 'truefalse') return 'True or false';
  return q.answers.length > 1 ? `Fill in ${q.answers.length} blanks` : 'Fill in the blank';
}

function Feedback({ question: q, grade }: { question: Question; grade: Grade }) {
  const partial = !grade.correct && grade.score > 0;
  const headline = grade.correct ? 'Correct' : partial ? `Partly correct: ${Math.round(grade.score * 100)}% credit` : 'Not quite';
  return (
    <div className="feedback" role="status">
      <div className="feedback-head">
        <Icon name={grade.correct ? 'check-circle' : partial ? 'info' : 'x-circle'} size={18} />
        <strong>{headline}</strong>
      </div>
      {!grade.correct && q.kind !== 'fill' && (
        <p className="feedback-answer">
          <span className="muted">Correct answer: </span>
          <InlineMarkdown html={renderInline(answerText(q))} />
        </p>
      )}
      {q.explanation && <Markdown md={q.explanation} headingOffset={3} className="prose-compact feedback-why" />}
    </div>
  );
}

interface FillProps {
  id: string;
  prompt: string;
  answers: string[][];
  values: string[];
  onChange: (values: string[]) => void;
  parts?: boolean[];
  locked: boolean;
}

function FillPrompt({ id, prompt, answers, values, onChange, parts, locked }: FillProps) {
  const { html, count } = useMemo(() => renderBlanks(prompt), [prompt]);
  const ref = useRef<HTMLDivElement>(null);
  const [slots, setSlots] = useState<HTMLElement[]>([]);

  useLayoutEffect(() => {
    setSlots(Array.from(ref.current?.querySelectorAll<HTMLElement>('[data-blank]') ?? []));
  }, [html]);

  const total = Math.max(count, answers.length);
  const set = (i: number, v: string) => {
    const next = Array.from({ length: total }, (_, k) => values[k] ?? '');
    next[i] = v;
    onChange(next);
  };
  const input = (i: number) => {
    const v = values[i] ?? '';
    const state = parts ? (parts[i] ? 'right' : 'wrong') : undefined;
    return (
      <input
        className="blank-input"
        data-state={state}
        value={v}
        disabled={locked}
        aria-label={`Blank ${i + 1} of ${total}`}
        autoComplete="off"
        autoCapitalize="off"
        spellCheck={false}
        style={{ width: `${Math.min(28, Math.max(8, v.length + 2))}ch` }}
        onChange={(e) => set(i, e.target.value)}
      />
    );
  };

  return (
    <>
      <div id={id} ref={ref} className="prose prose-compact question-prompt" dangerouslySetInnerHTML={{ __html: html }} />
      {slots.map((el, i) => createPortal(input(i), el, `blank-${i}`))}
      {total > count && (
        <div className="extra-blanks">
          {Array.from({ length: total - count }, (_, k) => (
            <label key={k} className="row">
              <span className="muted">Blank {count + k + 1}</span>
              {input(count + k)}
            </label>
          ))}
        </div>
      )}
      {parts && parts.some((p) => !p) && (
        <ul className="blank-answers">
          {answers.map((acc, i) =>
            parts[i] ? null : (
              <li key={i}>
                <span className="muted">Blank {i + 1} accepts:</span> {acc.map((a, k) => <code key={k}>{a}</code>)}
              </li>
            ),
          )}
        </ul>
      )}
    </>
  );
}
