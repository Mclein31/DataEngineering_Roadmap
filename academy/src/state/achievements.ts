/** Achievements: a catalog of meaningful milestones, evaluated after every store action; each is awarded once. */
import type { Phase, Project } from '../content/types';
import type { Achievement, ProgressSnapshot } from './types';
import { activeDays, currentStreak, parseLocalDate, phaseMilestoneEarned, solvedCounts, xpTotal } from './selectors';

export interface ContentContext { phases: Phase[]; projects: Project[] }

interface Def { id: string; title: string; description: string; test: (s: ProgressSnapshot, now: Date) => boolean }

const lessonsDone = (s: ProgressSnapshot) => Object.values(s.lessons).filter((l) => l.completedAt).length;
const projectsAtLeast = (s: ProgressSnapshot, status: 'submitted' | 'completed') =>
  Object.values(s.projects).filter((p) => p.status === 'completed' || (status === 'submitted' && p.status === 'submitted')).length;
/** Cards do not store a review counter, so this is a lower bound rebuilt from the interval ladder (1, 3, then ×ease) plus lapses. */
function reviewsDone(s: ProgressSnapshot): number {
  let n = 0;
  for (const c of Object.values(s.reviews)) {
    const rungs = c.intervalDays < 1 ? 0 : c.intervalDays < 3 ? 1 : c.intervalDays < 4 ? 2 : 3 + Math.floor(Math.log(c.intervalDays / 3) / Math.log(Math.max(c.ease, 1.3)));
    n += rungs + c.lapses;
  }
  return n;
}

/** True when the learner came back to studying after a break of 7+ days. */
function hasComeback(s: ProgressSnapshot): boolean {
  const days = activeDays(s);
  for (let i = 1; i < days.length; i++) {
    const gap = Math.round((parseLocalDate(days[i]).getTime() - parseLocalDate(days[i - 1]).getTime()) / 86_400_000);
    if (gap >= 7) return true;
  }
  return false;
}

function baseDefs(): Def[] {
  const sql = (n: number, title: string, description: string, id: string): Def => ({ id, title, description, test: (s) => solvedCounts(s).sql >= n });
  return [
    { id: 'first-lesson', title: 'First Steps', description: 'Complete your first lesson.', test: (s) => lessonsDone(s) >= 1 },
    { id: 'lessons-25', title: 'Bookworm', description: 'Complete 25 lessons.', test: (s) => lessonsDone(s) >= 25 },
    { id: 'lessons-100', title: 'Scholar', description: 'Complete 100 lessons.', test: (s) => lessonsDone(s) >= 100 },
    { id: 'perfect-quiz', title: 'Flawless', description: 'Score 100% on a quiz with at least 3 questions.', test: (s) => s.quizzes.some((q) => q.score >= 1 && q.results.length >= 3) },
    sql(1, 'First Query', 'Solve your first SQL challenge.', 'sql-first'),
    sql(10, 'Query Apprentice', 'Solve 10 SQL challenges.', 'sql-10'),
    sql(50, 'Query Craftsperson', 'Solve 50 SQL challenges.', 'sql-50'),
    sql(100, 'SQL Centurion', 'Solve 100 SQL challenges.', 'sql-100'),
    { id: 'python-first', title: 'Green Tests', description: 'Pass your first Python test suite.', test: (s) => solvedCounts(s).python >= 1 },
    { id: 'python-25', title: 'Pythonista', description: 'Pass 25 Python exercises.', test: (s) => solvedCounts(s).python >= 25 },
    { id: 'cli-navigator', title: 'CLI Navigator', description: 'Solve 10 command-line challenges.', test: (s) => solvedCounts(s).cli >= 10 },
    { id: 'streak-7', title: 'One Week Strong', description: 'Study 7 days in a row.', test: (s, now) => currentStreak(s, now) >= 7 },
    { id: 'streak-30', title: 'Unstoppable', description: 'Study 30 days in a row.', test: (s, now) => currentStreak(s, now) >= 30 },
    { id: 'project-first', title: 'Shipped', description: 'Submit your first portfolio project.', test: (s) => projectsAtLeast(s, 'submitted') >= 1 },
    { id: 'portfolio-3', title: 'Portfolio Started', description: 'Submit 3 portfolio projects.', test: (s) => projectsAtLeast(s, 'submitted') >= 3 },
    { id: 'portfolio-5', title: 'Portfolio Ready', description: 'Submit 5 portfolio projects.', test: (s) => projectsAtLeast(s, 'submitted') >= 5 },
    { id: 'review-master', title: 'Review Master', description: 'Answer 100 spaced-repetition reviews.', test: (s) => reviewsDone(s) >= 100 },
    { id: 'comeback', title: 'Comeback', description: 'Return to studying after a break of a week or more.', test: (s) => hasComeback(s) },
    { id: 'xp-1000', title: 'Four-Digit Club', description: 'Earn 1,000 XP.', test: (s) => xpTotal(s) >= 1000 },
  ];
}

function phaseDefs(phases: Phase[]): Def[] {
  return phases.map((p) => ({
    id: `phase-${p.number}-complete`,
    title: `Phase ${p.number} Complete`,
    description: `Pass the “${p.title}” exam and complete its required projects.`,
    test: (s: ProgressSnapshot) => phaseMilestoneEarned(s, p),
  }));
}

/** All achievements that exist (for showing locked ones in the UI). */
export function achievementCatalog(ctx?: ContentContext): { id: string; title: string; description: string }[] {
  return [...baseDefs(), ...phaseDefs(ctx?.phases ?? [])].map(({ id, title, description }) => ({ id, title, description }));
}

/** Achievements newly satisfied by `s` and not yet in `s.achievements`. */
export function evaluateAchievements(s: ProgressSnapshot, ctx: ContentContext | undefined, now: Date): Achievement[] {
  const out: Achievement[] = [];
  for (const d of [...baseDefs(), ...phaseDefs(ctx?.phases ?? [])]) {
    if (s.achievements[d.id]) continue;
    if (d.test(s, now)) out.push({ id: d.id, title: d.title, description: d.description, earnedAt: now.toISOString() });
  }
  return out;
}
