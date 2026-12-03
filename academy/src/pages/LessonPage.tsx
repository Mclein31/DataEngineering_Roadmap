/**
 * A lesson: objectives, blocks in order, common mistakes, troubleshooting, references, notes.
 * "Mark complete" unlocks only after every inline quiz question and exercise was attempted.
 * Study time is counted only while the tab is visible and the learner is active.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, Navigate, useLocation, useParams } from 'react-router-dom';
import type { Lesson } from '../content/types';
import { LessonBlocks, lessonOutline, type LessonOutlineItem } from '../components/content/LessonBlocks';
import { InlineMarkdown, scrollToSection } from '../components/content/Markdown';
import { TierBadge } from '../components/ui/Badges';
import { Icon } from '../components/ui/Icon';
import { PageHeader } from '../components/ui/Page';
import { ProgressBar } from '../components/ui/Progress';
import { useContent } from '../lib/content';
import { answeredQuestions, buildIndex, lessonCheckProgress, neighbours, phasePath, type LessonEntry } from '../lib/curriculum';
import { minutes, plural, relativeDay } from '../lib/format';
import { renderInline } from '../lib/markdown';
import { useStudyTimer } from '../lib/useStudyTimer';
import { lessonStatus, progress, useProgress, type ProgressSnapshot } from '../state';
import { NotFoundPanel } from './NotFound';

export default function LessonPage() {
  const { phaseId = '', moduleId = '', lessonId = '' } = useParams();
  const content = useContent();
  const idx = useMemo(() => buildIndex(content.phases), [content.phases]);
  const entry = idx.lessonById.get(lessonId);

  if (!entry) {
    return <NotFoundPanel title="This lesson does not exist" detail={`There is no lesson called “${lessonId}”.`} />;
  }
  // The lesson moved to another module or phase: go to where it lives now.
  if (entry.phase.id !== phaseId || entry.module.id !== moduleId) return <Navigate to={entry.path} replace />;
  return <LessonView key={entry.lesson.id} entry={entry} idx={idx} />;
}

function LessonView({ entry, idx }: { entry: LessonEntry; idx: ReturnType<typeof buildIndex> }) {
  const s = useProgress();
  const { pathname, search } = useLocation();
  const { lesson, module: m, phase } = entry;
  const outline = useMemo(() => lessonOutline(lesson), [lesson]);
  const { prev, next } = neighbours(idx, lesson.id);
  const status = lessonStatus(s, lesson.id);
  const bookmarked = !!s.bookmarks[lesson.id] && !s.bookmarks[lesson.id].removed;

  useStudyTimer(true);
  useEffect(() => {
    progress.visitLesson(lesson.id, pathname);
  }, [lesson.id, pathname]);

  // Deep links to a check or an end section (?section=block-3, ?section=notes…).
  useEffect(() => {
    const id = new URLSearchParams(search).get('section');
    if (!id) return;
    const t = window.setTimeout(() => scrollToSection(id), 120);
    return () => window.clearTimeout(t);
    // only on arrival: later ?section changes come from in-page clicks that already scrolled
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lesson.id]);

  return (
    <div className="page lesson-page">
      <div className="lesson-layout">
        <article className="lesson-main" aria-labelledby="lesson-title">
          <PageHeader
            title={<span id="lesson-title">{lesson.title}</span>}
            lead={<InlineMarkdown html={renderInline(lesson.summary)} />}
            meta={
              <>
                <Link to={`/learn/${phase.id}/${m.id}`} className="pill pill-outline">
                  {m.title}
                </Link>
                <span className="pill num">
                  <Icon name="clock" />
                  {minutes(lesson.minutes)}
                </span>
                <TierBadge tier={lesson.tier} />
                {status === 'complete' && (
                  <span className="pill pill-success">
                    <Icon name="check" />
                    Completed
                  </span>
                )}
              </>
            }
            actions={
              <button
                type="button"
                className="btn btn-secondary"
                aria-pressed={bookmarked}
                onClick={() => progress.toggleBookmark(lesson.id)}
              >
                <Icon name="bookmark" className={bookmarked ? 'icon-filled' : undefined} />
                {bookmarked ? 'Bookmarked' : 'Bookmark'}
              </button>
            }
          />

          {lesson.objectives.length > 0 && (
            <section className="lesson-objectives" aria-labelledby="objectives-title">
              <h2 id="objectives-title">In this lesson you will</h2>
              <ul className="checklist">
                {lesson.objectives.map((o, i) => (
                  <li key={i}>
                    <InlineMarkdown html={renderInline(o)} />
                  </li>
                ))}
              </ul>
            </section>
          )}

          <LessonBlocks lesson={lesson} />

          <LessonEnd lesson={lesson} />

          <FinishPanel s={s} entry={entry} next={next} outline={outline} />

          <NotesEditor lessonId={lesson.id} saved={s.notes[lesson.id]} />

          <nav className="pager" aria-label="Lessons">
            {prev ? (
              <Link className="pager-link" to={prev.path}>
                <Icon name="arrow-left" size={16} />
                <span>
                  <span className="pager-dir">Previous</span>
                  <span className="pager-title">{prev.lesson.title}</span>
                </span>
              </Link>
            ) : (
              <span />
            )}
            {next && (
              <Link className="pager-link pager-next" to={next.path}>
                <span>
                  <span className="pager-dir">{next.phase.id !== phase.id ? `Phase ${next.phase.number}` : next.module.id !== m.id ? 'Next module' : 'Next'}</span>
                  <span className="pager-title">{next.lesson.title}</span>
                </span>
                <Icon name="arrow-right" size={16} />
              </Link>
            )}
          </nav>
        </article>

        <LessonRail s={s} entry={entry} outline={outline} pathname={pathname} />
      </div>
    </div>
  );
}

/* ---------------- end matter ---------------- */

function LessonEnd({ lesson }: { lesson: Lesson }) {
  const hasTrouble = !!lesson.troubleshooting?.length;
  return (
    <>
      {lesson.commonMistakes.length > 0 && (
        <section className="lesson-end" id="common-mistakes" aria-labelledby="mistakes-title">
          <h2 id="mistakes-title">Common mistakes</h2>
          <ul className="mistakes">
            {lesson.commonMistakes.map((x, i) => (
              <li key={i}>
                <Icon name="bug" size={16} />
                <InlineMarkdown html={renderInline(x)} />
              </li>
            ))}
          </ul>
        </section>
      )}
      {hasTrouble && (
        <section className="lesson-end" id="troubleshooting" aria-labelledby="trouble-title">
          <h2 id="trouble-title">Troubleshooting</h2>
          <dl className="trouble">
            {lesson.troubleshooting!.map((t, i) => (
              <div key={i} className="trouble-item">
                <dt>
                  <InlineMarkdown html={renderInline(t.problem)} />
                </dt>
                <dd>
                  <InlineMarkdown html={renderInline(t.fix)} />
                </dd>
              </div>
            ))}
          </dl>
        </section>
      )}
      {lesson.references.length > 0 && (
        <section className="lesson-end" id="references" aria-labelledby="refs-title">
          <h2 id="refs-title">References</h2>
          <ul className="refs">
            {lesson.references.map((r, i) => (
              <li key={i}>
                <a href={r.url} target="_blank" rel="noopener noreferrer">
                  {r.title}
                  <Icon name="external" size={13} />
                  <span className="sr-only"> (opens in a new tab)</span>
                </a>
                {r.publisher && <span className="muted"> · {r.publisher}</span>}
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

/* ---------------- completion ---------------- */

/** "today", "yesterday", "3 days ago", "on 2 Dec 2026". */
function when(iso: string): string {
  const r = relativeDay(iso);
  return /^\d/.test(r) && !r.endsWith('ago') ? `on ${r}` : r.toLowerCase();
}

interface Pending {
  item: LessonOutlineItem;
  done: boolean;
}

function checkState(s: ProgressSnapshot, lessonId: string, outline: LessonOutlineItem[]): Pending[] {
  const answered = answeredQuestions(s, lessonId);
  return outline
    .filter((o) => o.checkIds?.length)
    .map((o) => ({
      item: o,
      done: o.kind === 'quiz' ? o.checkIds!.every((id) => answered.has(id)) : o.checkIds!.every((id) => (s.exercises[id]?.attempts ?? 0) > 0),
    }));
}

function FinishPanel({ s, entry, next, outline }: { s: ProgressSnapshot; entry: LessonEntry; next?: LessonEntry; outline: LessonOutlineItem[] }) {
  const { lesson } = entry;
  const checks = lessonCheckProgress(s, lesson);
  const items = checkState(s, lesson.id, outline);
  const ready = checks.attempted >= checks.total;
  const completedAt = s.lessons[lesson.id]?.completedAt;
  const headingRef = useRef<HTMLHeadingElement>(null);

  return (
    <section className="card finish" id="finish" aria-labelledby="finish-title" data-done={completedAt ? true : undefined}>
      <h2 id="finish-title" ref={headingRef} tabIndex={-1}>
        {completedAt ? 'Lesson complete' : 'Finish the lesson'}
      </h2>
      {completedAt ? (
        <p className="muted">Completed {when(completedAt)}. You can redo any check; your best result is kept.</p>
      ) : checks.total === 0 ? (
        <p className="muted">This lesson has no inline checks. Mark it complete once you have read it through.</p>
      ) : (
        <>
          <div className="finish-progress">
            <ProgressBar value={checks.total ? checks.attempted / checks.total : 1} tone={ready ? 'done' : 'accent'} label="Checks attempted" />
            <span className="num muted">
              {checks.attempted} of {plural(checks.total, 'check')} attempted
            </span>
          </div>
          {!ready && (
            <ul className="finish-todo">
              {items
                .filter((p) => !p.done)
                .map((p) => (
                  <li key={p.item.id}>
                    <button type="button" className="link-btn" onClick={() => scrollToSection(p.item.id)}>
                      <Icon name={p.item.kind === 'quiz' ? 'quiz' : 'code'} size={15} />
                      {p.item.label}
                    </button>
                  </li>
                ))}
            </ul>
          )}
        </>
      )}
      <div className="row row-wrap">
        {!completedAt && (
          <button
            type="button"
            className="btn btn-primary"
            disabled={!ready}
            aria-describedby={!ready ? 'finish-why' : undefined}
            onClick={() => {
              progress.completeLesson(lesson.id);
              headingRef.current?.focus();
            }}
          >
            <Icon name="check" />
            Mark complete
          </button>
        )}
        {next && (
          <Link className={`btn ${completedAt ? 'btn-primary' : 'btn-ghost'}`} to={next.path}>
            Next lesson: {next.lesson.title}
            <Icon name="arrow-right" />
          </Link>
        )}
        {!next && completedAt && (
          <Link className="btn btn-secondary" to={phasePath(entry.phase.id)}>
            Back to Phase {entry.phase.number}
          </Link>
        )}
      </div>
      {!completedAt && !ready && (
        <p id="finish-why" className="finish-why muted">
          Attempt every check above to unlock this. A wrong answer still counts as an attempt, and goes to your review queue.
        </p>
      )}
    </section>
  );
}

/* ---------------- notes ---------------- */

function NotesEditor({ lessonId, saved }: { lessonId: string; saved?: { md: string; updatedAt: string } }) {
  const [text, setText] = useState(saved?.md ?? '');
  const [state, setState] = useState<'idle' | 'typing' | 'saved'>('idle');
  const timer = useRef<number | undefined>(undefined);
  const latest = useRef(text);
  latest.current = text;

  const save = () => {
    window.clearTimeout(timer.current);
    timer.current = undefined;
    if (latest.current !== (saved?.md ?? '')) {
      progress.setNote(lessonId, latest.current);
      setState('saved');
    }
  };

  // Save what is pending when the learner leaves the lesson.
  useEffect(
    () => () => {
      if (timer.current !== undefined) {
        window.clearTimeout(timer.current);
        progress.setNote(lessonId, latest.current);
      }
    },
    [lessonId],
  );

  return (
    <section className="notes" id="notes" aria-labelledby="notes-title">
      <div className="section-head">
        <h2 id="notes-title">Your notes</h2>
        <span className="status-line" aria-live="polite">
          {state === 'typing' ? 'Saving…' : state === 'saved' ? 'Saved on this device' : saved ? `Last edited ${when(saved.updatedAt)}` : ''}
        </span>
      </div>
      <textarea
        className="textarea notes-input"
        rows={5}
        value={text}
        placeholder="Write what you want to remember: a command, a gotcha, a question to look up later. Markdown is fine."
        aria-label="Your notes for this lesson"
        onChange={(e) => {
          setText(e.target.value);
          setState('typing');
          window.clearTimeout(timer.current);
          timer.current = window.setTimeout(save, 700);
        }}
        onBlur={save}
      />
    </section>
  );
}

/* ---------------- side rail ---------------- */

function LessonRail({ s, entry, outline, pathname }: { s: ProgressSnapshot; entry: LessonEntry; outline: LessonOutlineItem[]; pathname: string }) {
  const { lesson } = entry;
  const checks = lessonCheckProgress(s, lesson);
  const done = new Map(checkState(s, lesson.id, outline).map((p) => [p.item.id, p.done]));
  const items: LessonOutlineItem[] = [
    ...outline.filter((o) => o.depth <= 2),
    ...(lesson.commonMistakes.length ? [{ id: 'common-mistakes', label: 'Common mistakes', kind: 'heading' as const, depth: 1 }] : []),
    ...(lesson.troubleshooting?.length ? [{ id: 'troubleshooting', label: 'Troubleshooting', kind: 'heading' as const, depth: 1 }] : []),
    ...(lesson.references.length ? [{ id: 'references', label: 'References', kind: 'heading' as const, depth: 1 }] : []),
    { id: 'finish', label: s.lessons[lesson.id]?.completedAt ? 'Lesson complete' : 'Finish the lesson', kind: 'heading', depth: 1 },
    { id: 'notes', label: 'Your notes', kind: 'heading', depth: 1 },
  ];
  const minDepth = Math.min(...items.map((i) => i.depth));
  return (
    <aside className="lesson-rail" aria-label="Lesson contents">
      <div className="rail-inner">
        <p className="rail-title">In this lesson</p>
        {checks.total > 0 && (
          <div className="rail-progress">
            <ProgressBar value={checks.attempted / checks.total} size="sm" tone={checks.attempted >= checks.total ? 'done' : 'accent'} label="Checks attempted" />
            <span className="num muted">
              {checks.attempted}/{checks.total} checks
            </span>
          </div>
        )}
        <ol className="toc">
          {items.map((o) => {
            const isCheck = !!o.checkIds;
            const ok = done.get(o.id);
            return (
              <li key={o.id} data-depth={o.depth - minDepth}>
                <a
                  href={`#${pathname}?section=${encodeURIComponent(o.id)}`}
                  onClick={(e) => {
                    e.preventDefault();
                    scrollToSection(o.id);
                  }}
                  data-check={isCheck || undefined}
                >
                  {isCheck && <Icon name={ok ? 'check-circle' : o.kind === 'quiz' ? 'quiz' : 'code'} size={14} className={ok ? 'toc-ok' : undefined} />}
                  <span>{o.label}</span>
                </a>
              </li>
            );
          })}
        </ol>
      </div>
    </aside>
  );
}

