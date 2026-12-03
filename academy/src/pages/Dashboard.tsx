/**
 * Dashboard: what to do now (continue, today's goal, reviews), then where the learner stands.
 * Every figure is computed from the progress store; nothing is hard-coded.
 */
import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { StateBadge, TierBadge } from '../components/ui/Badges';
import { EmptyState } from '../components/ui/Feedback';
import { Heatmap } from '../components/ui/Heatmap';
import { InlineMarkdown } from '../components/content/Markdown';
import { renderInline } from '../lib/markdown';
import { Icon } from '../components/ui/Icon';
import { PageHeader, Section, Stat, StatGrid } from '../components/ui/Page';
import { ProgressBar } from '../components/ui/Progress';
import { useNow } from '../components/layout/useShellData';
import { useContent } from '../lib/content';
import { buildIndex, examPath, lessonPath, phasePath, phaseState, type CurriculumIndex, type LessonEntry } from '../lib/curriculum';
import { int, minutes, pct, plural } from '../lib/format';
import { checksLabel, lessonsInProgress, minutesOn, resumeLesson, tagLabel } from '../lib/learner';
import {
  activityHeatmap,
  currentStreak,
  dueReviews,
  levelFor,
  longestStreak,
  milestones,
  overallCompletion,
  phaseCompletion,
  quizAverage,
  recommendedNext,
  solvedCounts,
  useProgress,
  weakAreas,
  weeklySummary,
  xpTotal,
  type ProgressSnapshot,
  type WeekStats,
} from '../state';

export default function Dashboard() {
  const content = useContent();
  const s = useProgress();
  const now = useNow();
  const idx = useMemo(() => buildIndex(content.phases), [content.phases]);
  const phases = content.phases;

  if (!phases.length || !idx.lessons.length) {
    return (
      <div className="page">
        <PageHeader title="Dashboard" />
        <EmptyState title="No lessons are installed yet" center>
          The curriculum in this build is empty. Once phases with lessons are added, your dashboard tracks them here.
        </EmptyState>
      </div>
    );
  }

  const rec = recommendedNext(s, phases);
  const resume = resumeLesson(s, idx);
  const nextEntry = rec.next ? idx.lessonById.get(rec.next.lessonId) ?? null : null;
  const todayMin = minutesOn(s, now);
  const goal = Math.max(1, s.settings.dailyGoalMinutes || 30);
  const streak = currentStreak(s, now);
  const name = s.settings.displayName.trim();

  const lead =
    todayMin === 0
      ? `No study logged today yet. Your goal is ${minutes(goal)}.`
      : todayMin >= goal
        ? `Daily goal reached: ${minutes(todayMin)} studied today.`
        : `${minutes(todayMin)} of ${minutes(goal)} studied today.`;

  return (
    <div className="page dash">
      <PageHeader title={name ? `${name}’s dashboard` : 'Dashboard'} lead={lead} />

      <div className="dash-top">
        <ContinueCard s={s} resume={resume} next={nextEntry} />
        <TodayCard s={s} now={now} todayMin={todayMin} goal={goal} streak={streak} />
      </div>

      <Figures s={s} idx={idx} now={now} projectsTotal={content.projects.length} />

      <div className="dash-grid">
        <Section title="Phases" aside={<Link to="/roadmap" className="link-btn">Roadmap <Icon name="arrow-right" size={14} /></Link>}>
          <ol className="phase-bars">
            {phases.map((p) => {
              const c = phaseCompletion(s, p);
              return (
                <li key={p.id}>
                  <Link to={phasePath(p.id)} className="phase-bar">
                    <span className="phase-bar-num num">{p.number}</span>
                    <span className="phase-bar-title">{p.title}</span>
                    <span className="phase-bar-figure num">{c.total ? `${c.done}/${c.total}` : 'No lessons yet'}</span>
                    <ProgressBar value={c.total ? c.done / c.total : 0} size="sm" tone={c.total > 0 && c.done === c.total ? 'done' : 'accent'} label={`Phase ${p.number} completion`} />
                  </Link>
                </li>
              );
            })}
          </ol>
        </Section>

        <Section title="Activity" aside={<span className="muted">Last 12 weeks</span>}>
          <Heatmap columns={activityHeatmap(s, 12, now)} />
          <WeekTable s={s} now={now} />
        </Section>

        <WeakAreas s={s} idx={idx} remediation={rec.remediation} />

        <Milestones s={s} idx={idx} />
      </div>
    </div>
  );
}

/* ---------------- continue learning ---------------- */

function ContinueCard({ s, resume, next }: { s: ProgressSnapshot; resume: LessonEntry | null; next: LessonEntry | null }) {
  const target = resume ?? next;
  if (!target) {
    return (
      <section className="card continue" aria-label="Continue learning">
        <h2 className="card-title">Every lesson is complete</h2>
        <p className="muted">You have finished the whole curriculum. Keep your knowledge fresh in Review, or take on a portfolio project.</p>
        <div className="row row-wrap">
          <Link className="btn btn-primary" to="/review">Open review</Link>
          <Link className="btn btn-secondary" to="/projects">Projects</Link>
        </div>
      </section>
    );
  }
  const l = target.lesson;
  const checks = checksLabel(s, target);
  const fresh = !resume && Object.keys(s.lessons).length === 0;
  const alsoNext = resume && next && next.lesson.id !== resume.lesson.id ? next : null;
  return (
    <section className="card continue" aria-labelledby="continue-title">
      <p className="continue-where">
        {resume ? 'Pick up where you left off' : fresh ? 'Start here' : 'Next lesson'} · Phase {target.phase.number} · {target.module.title}
      </p>
      <h2 id="continue-title" className="continue-title">
        <Link to={target.path}>{l.title}</Link>
      </h2>
      {l.summary && <p className="continue-summary"><InlineMarkdown html={renderInline(l.summary)} /></p>}
      <div className="row row-wrap continue-meta">
        <span className="pill"><Icon name="clock" />{minutes(l.minutes)}</span>
        <TierBadge tier={l.tier} />
        {checks && <span className="pill">{checks}</span>}
      </div>
      <div className="row row-wrap">
        <Link className="btn btn-primary" to={target.path}>
          {resume ? 'Continue lesson' : 'Start lesson'}
          <Icon name="arrow-right" />
        </Link>
        {alsoNext && (
          <Link className="btn btn-ghost" to={alsoNext.path}>
            Next up: {alsoNext.lesson.title}
          </Link>
        )}
      </div>
      {fresh && (
        <p className="continue-note muted">
          Everything runs in this browser and your progress is saved on this device. To carry it to another computer, export it from Profile.
        </p>
      )}
    </section>
  );
}

/* ---------------- today ---------------- */

function TodayCard({ s, now, todayMin, goal, streak }: { s: ProgressSnapshot; now: Date; todayMin: number; goal: number; streak: number }) {
  const xp = xpTotal(s);
  const lvl = levelFor(xp);
  const due = dueReviews(s, now).length;
  const best = longestStreak(s);
  return (
    <section className="card today" aria-label="Today">
      <div className="today-row">
        <div className="today-head">
          <span className="today-label">Today’s goal</span>
          <span className="num">
            <strong>{todayMin}</strong> / {goal} min
          </span>
        </div>
        <ProgressBar value={todayMin / goal} tone={todayMin >= goal ? 'done' : 'accent'} label="Daily goal progress" />
      </div>
      <div className="today-row">
        <div className="today-head">
          <span className="today-label">Level {lvl.level} · {lvl.title}</span>
          <span className="num">{int(xp)} XP</span>
        </div>
        <ProgressBar value={lvl.progressPct / 100} label={`Progress to level ${lvl.level + 1}`} />
        <span className="today-sub num">{int(Math.max(0, lvl.nextAt - xp))} XP to level {lvl.level + 1}</span>
      </div>
      <dl className="today-facts">
        <div>
          <dt>Streak</dt>
          <dd className="num">
            <Icon name="flame" size={15} className={streak > 0 ? 'flame-on' : undefined} />
            {plural(streak, 'day')}
          </dd>
        </div>
        <div>
          <dt>Best streak</dt>
          <dd className="num">{plural(best, 'day')}</dd>
        </div>
        <div>
          <dt>Reviews due</dt>
          <dd className="num">
            {due > 0 ? <Link to="/review">{due} due now</Link> : 'None'}
          </dd>
        </div>
      </dl>
    </section>
  );
}

/* ---------------- figures ---------------- */

function Figures({ s, idx, now, projectsTotal }: { s: ProgressSnapshot; idx: CurriculumIndex; now: Date; projectsTotal: number }) {
  const overall = overallCompletion(s, idx.phases);
  const inProgress = lessonsInProgress(s, idx).length;
  const avg = quizAverage(s);
  const solved = solvedCounts(s);
  const projectsDone = Object.values(s.projects).filter((p) => p.status === 'completed').length;
  const credentials = Object.values(s.credentials).filter((c) => c.status === 'earned').length;
  const due = dueReviews(s, now).length;
  return (
    <StatGrid label="Your progress in figures">
      <Stat label="Curriculum complete" value={pct(overall.pct / 100)} sub={`${overall.done} of ${plural(overall.total, 'lesson')}`} />
      <Stat label="Lessons in progress" value={inProgress} sub="opened, not finished" />
      <Stat label="Quiz average" value={avg === null ? null : pct(avg)} sub={`${plural(s.quizzes.length, 'attempt')}`} />
      <Stat label="SQL solved" value={solved.sql} sub="problems" />
      <Stat label="Python solved" value={solved.python} sub="problems" />
      <Stat label="CLI solved" value={solved.cli} sub="problems" />
      <Stat label="Projects completed" value={projectsDone} sub={projectsTotal ? `of ${projectsTotal}` : undefined} />
      <Stat label="Credentials earned" value={credentials} sub={<Link to="/certifications">Plan credentials</Link>} />
      <Stat label="Reviews due" value={due} sub={due ? <Link to="/review">Start review</Link> : 'queue is clear'} />
    </StatGrid>
  );
}

/* ---------------- weekly summary ---------------- */

const WEEK_ROWS: { key: keyof WeekStats; label: string }[] = [
  { key: 'minutes', label: 'Minutes studied' },
  { key: 'xp', label: 'XP earned' },
  { key: 'lessons', label: 'Lessons completed' },
  { key: 'exercises', label: 'Exercises solved' },
  { key: 'quizzes', label: 'Quizzes taken' },
];

function WeekTable({ s, now }: { s: ProgressSnapshot; now: Date }) {
  const { current, previous } = weeklySummary(s, now);
  return (
    <div className="table-wrap week">
      <table className="table">
        <caption className="sr-only">This week compared with the week before</caption>
        <thead>
          <tr>
            <th scope="col">Last 7 days</th>
            <th scope="col" className="num">This week</th>
            <th scope="col" className="num">Week before</th>
            <th scope="col" className="num">Change</th>
          </tr>
        </thead>
        <tbody>
          {WEEK_ROWS.map(({ key, label }) => {
            const d = current[key] - previous[key];
            return (
              <tr key={key}>
                <th scope="row">{label}</th>
                <td className="num">{int(current[key])}</td>
                <td className="num muted">{int(previous[key])}</td>
                <td className="num" data-trend={d > 0 ? 'up' : d < 0 ? 'down' : undefined}>
                  {d === 0 ? <span className="muted">0</span> : `${d > 0 ? '+' : '−'}${int(Math.abs(d))}`}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/* ---------------- weak areas ---------------- */

function WeakAreas({ s, idx, remediation }: { s: ProgressSnapshot; idx: CurriculumIndex; remediation: ReturnType<typeof recommendedNext>['remediation'] }) {
  const weak = weakAreas(s).slice(0, 5);
  return (
    <Section title="Weak areas" aside={<span className="muted">Below 70% over recent attempts</span>}>
      {weak.length === 0 ? (
        <EmptyState title={s.quizzes.length + Object.keys(s.exercises).length === 0 ? 'Nothing to judge yet' : 'No weak areas'}>
          {s.quizzes.length + Object.keys(s.exercises).length === 0
            ? 'Once you have answered a few questions on a topic, topics where you score under 70% appear here with lessons to revisit.'
            : 'No topic averages under 70% across your recent answers. Keep going.'}
        </EmptyState>
      ) : (
        <ul className="weak-list">
          {weak.map((w) => {
            const fromRec = remediation.find((r) => r.tag === w.tag)?.lessons.map((l) => ({ id: l.lessonId, title: l.title, path: lessonPath(l.phaseId, l.moduleId, l.lessonId) }));
            const lessons = fromRec ?? (idx.lessonsByTag.get(w.tag) ?? []).slice(0, 3).map((e) => ({ id: e.lesson.id, title: e.lesson.title, path: e.path }));
            return (
              <li key={w.tag} className="weak">
                <div className="weak-head">
                  <strong>{tagLabel(w.tag)}</strong>
                  <span className="num weak-score">{pct(w.average)}</span>
                </div>
                <ProgressBar value={w.average} size="sm" label={`${tagLabel(w.tag)} average`} />
                <p className="weak-meta muted">{plural(w.attempts, 'attempt')}{lessons.length ? ' · revisit:' : ''}</p>
                {lessons.length > 0 && (
                  <ul className="weak-links">
                    {lessons.map((l) => (
                      <li key={l.id}>
                        <Link to={l.path}>{l.title}</Link>
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </Section>
  );
}

/* ---------------- milestones ---------------- */

function Milestones({ s, idx }: { s: ProgressSnapshot; idx: CurriculumIndex }) {
  const { earned, upcoming } = milestones(s, idx.phases);
  const next = upcoming.slice(0, 3);
  return (
    <Section title="Upcoming milestones" aside={<span className="muted num">{earned.length} of {idx.phases.length} earned</span>}>
      {next.length === 0 ? (
        <EmptyState title="Every phase milestone is earned">All nine phase exams are passed and their projects completed.</EmptyState>
      ) : (
        <ul className="milestones">
          {next.map((m) => {
            const phase = idx.phaseById.get(m.phaseId)!;
            const projectsDone = m.projects.filter((p) => p.done).length;
            return (
              <li key={m.phaseId} className="milestone">
                <div className="milestone-head">
                  <Link to={phasePath(m.phaseId)}>
                    Phase {m.phaseNumber} · {m.title}
                  </Link>
                  <StateBadge state={phaseState(s, phase, idx.phases)} />
                </div>
                <ul className="milestone-steps">
                  <li data-done={m.examPassed || undefined}>
                    <Icon name={m.examPassed ? 'check-circle' : m.unlocked ? 'flag' : 'lock'} size={15} />
                    {m.examPassed ? (
                      'Exam passed'
                    ) : m.unlocked ? (
                      <Link to={examPath(m.phaseId)}>Pass the exam ({phase.exam.passPercent}%)</Link>
                    ) : (
                      `Exam opens after the Phase ${m.phaseNumber - 1} milestone`
                    )}
                  </li>
                  <li data-done={(m.projects.length > 0 && projectsDone === m.projects.length) || undefined}>
                    <Icon name={m.projects.length === 0 || projectsDone === m.projects.length ? 'check-circle' : 'projects'} size={15} />
                    {m.projects.length === 0 ? 'No required projects' : `${projectsDone} of ${plural(m.projects.length, 'required project')} completed`}
                  </li>
                </ul>
              </li>
            );
          })}
        </ul>
      )}
    </Section>
  );
}
