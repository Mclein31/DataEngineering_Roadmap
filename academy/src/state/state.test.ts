import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Phase } from '../content/types';
import type { GradeResult } from '../engines/types';
import { createProgressStore, localStorageAdapter } from './store';
import { currentStreak, longestStreak, weakAreas, levelFor, dueReviews, xpTotal, phaseUnlocked, examPassed, solvedCounts, localDate, activityHeatmap, weeklySummary } from './selectors';
import { gradeCard, newCard } from './srs';
import { emptySnapshot, mergeSnapshots, parseImport } from './sync';
import type { ProgressSnapshot } from './types';

const grade = (score: number): GradeResult => ({ score, passed: score === 1, checks: [] });
let t = new Date(2026, 2, 10, 12, 0, 0);
const clock = () => new Date(t);
const mk = () => createProgressStore({ now: clock, adapter: null });
const phase = (n: number, extra: Partial<Phase> = {}): Phase => ({
  id: `p${n}`, number: n, title: `P${n}`, tagline: '', description: '', objectives: [], prerequisites: [], estimatedHours: 1,
  modules: [{ id: 'm', title: 'm', summary: '', objectives: [], quiz: [], lessons: [
    { id: `l${n}`, title: 'L', summary: '', minutes: 5, objectives: [], commonMistakes: [], references: [], blocks: [
      { type: 'exercise', exercise: { kind: 'sql', id: `ex${n}`, title: '', prompt: '', starter: '', hints: [], solution: '', solutionExplanation: '', difficulty: 'advanced', datasets: [], checks: [] } },
    ] },
  ] }],
  exam: { minutes: 30, passPercent: 70, questions: [], exercises: [] }, requiredProjects: [`proj${n}`], ...extra,
});

beforeEach(() => { t = new Date(2026, 2, 10, 12, 0, 0); });

describe('XP', () => {
  it('awards lesson completion once', () => {
    const s = mk();
    s.progress.completeLesson('a'); s.progress.completeLesson('a');
    expect(xpTotal(s.getSnapshot())).toBe(20);
  });
  it('visiting earns nothing', () => {
    const s = mk();
    s.progress.visitLesson('a', '/lesson/a'); s.progress.visitLesson('a', '/lesson/a');
    expect(xpTotal(s.getSnapshot())).toBe(0);
    expect(s.getSnapshot().settings.lastLocation).toBe('/lesson/a');
  });
  it('quiz XP is only for improvement over the previous best', () => {
    const s = mk();
    const q = (score: number) => [{ questionId: 'q1', correct: score === 1, score, tags: ['sql'] }];
    s.progress.recordQuiz('l', q(1));
    expect(xpTotal(s.getSnapshot())).toBe(5);
    s.progress.recordQuiz('l', q(1));
    expect(xpTotal(s.getSnapshot())).toBe(5);
  });
  it('exercise partial credit awards only the improvement; difficulty from content', () => {
    const s = createProgressStore({ now: clock, adapter: null, content: { phases: [phase(1)], projects: [] } });
    s.progress.recordExercise('ex1', 'sql', 'x', grade(0.5)); // 40 * .5 = 20
    expect(xpTotal(s.getSnapshot())).toBe(20);
    s.progress.recordExercise('ex1', 'sql', 'x', grade(0.25));
    expect(xpTotal(s.getSnapshot())).toBe(20);
    s.progress.recordExercise('ex1', 'sql', 'x', grade(1));
    expect(xpTotal(s.getSnapshot())).toBe(40);
    s.progress.recordExercise('ex1', 'sql', 'x', grade(1));
    expect(xpTotal(s.getSnapshot())).toBe(40);
    expect(s.getSnapshot().exercises.ex1.solvedAt).toBeTruthy();
  });
  it('project submitted 150 then completed 300 total, never twice', () => {
    const s = mk();
    const sub = (status: 'in-progress' | 'submitted' | 'completed') => ({ projectId: 'p', status, description: '', screenshots: [], checklist: {}, technologies: [] });
    s.progress.saveProject(sub('in-progress')); expect(xpTotal(s.getSnapshot())).toBe(0);
    s.progress.saveProject(sub('submitted')); expect(xpTotal(s.getSnapshot())).toBe(150);
    s.progress.saveProject(sub('completed')); expect(xpTotal(s.getSnapshot())).toBe(300);
    s.progress.saveProject(sub('in-progress')); s.progress.saveProject(sub('completed'));
    expect(xpTotal(s.getSnapshot())).toBe(300);
    expect(s.getSnapshot().projects.p.status).toBe('completed');
  });
  it('exam pass awards 200 once and gates the next phase', () => {
    const phases = [phase(1), phase(2)];
    const s = createProgressStore({ now: clock, adapter: null, content: { phases, projects: [] } });
    const res = (n: number) => Array.from({ length: 10 }, (_, i) => ({ questionId: `e${i}`, correct: i < n, score: i < n ? 1 : 0, tags: [] }));
    s.progress.recordQuiz('exam:p1', res(5));
    expect(examPassed(s.getSnapshot(), 'p1')).toBe(false);
    const before = xpTotal(s.getSnapshot());
    s.progress.recordQuiz('exam:p1', res(8));
    s.progress.recordQuiz('exam:p1', res(9));
    const gained = xpTotal(s.getSnapshot()) - before;
    expect(gained).toBeGreaterThanOrEqual(200);
    expect(gained).toBeLessThan(200 + 10 * 5 + 1);
    expect(examPassed(s.getSnapshot(), 'p1')).toBe(true);
    expect(phaseUnlocked(s.getSnapshot(), phases[1], phases)).toBe(false); // project still missing
    s.progress.saveProject({ projectId: 'proj1', status: 'completed', description: '', screenshots: [], checklist: {}, technologies: [] });
    expect(phaseUnlocked(s.getSnapshot(), phases[1], phases)).toBe(true);
    expect(s.getSnapshot().achievements['phase-1-complete']).toBeTruthy();
  });
});

describe('streaks', () => {
  const snap = (days: Record<string, number>): ProgressSnapshot => {
    const s = emptySnapshot('2026-01-01T00:00:00.000Z');
    for (const [d, sec] of Object.entries(days)) s.studyLog[d] = { seconds: sec, xp: 0 };
    return s;
  };
  it('counts consecutive local days and stays alive until the day ends', () => {
    const s = snap({ '2026-03-07': 120, '2026-03-08': 60, '2026-03-09': 600 });
    expect(currentStreak(s, new Date(2026, 2, 9, 23, 59))).toBe(3);
    expect(currentStreak(s, new Date(2026, 2, 10, 0, 1))).toBe(3); // today not yet studied
    expect(currentStreak(s, new Date(2026, 2, 11, 0, 1))).toBe(0); // a full day missed
    expect(longestStreak(s)).toBe(3);
  });
  it('handles month and DST boundaries', () => {
    const s = snap({ '2026-03-07': 60, '2026-03-08': 60, '2026-03-09': 60, '2026-02-28': 60, '2026-03-01': 60 });
    expect(longestStreak(s)).toBe(3);
    expect(currentStreak(s, new Date(2026, 2, 9, 12))).toBe(3);
  });
  it('under a minute and zero XP is not an active day', () => {
    expect(currentStreak(snap({ '2026-03-09': 59 }), new Date(2026, 2, 9, 12))).toBe(0);
  });
  it('study time logs to the local date at the moment of the action', () => {
    const s = mk();
    t = new Date(2026, 2, 10, 23, 59, 30); s.progress.addStudyTime(120);
    t = new Date(2026, 2, 11, 0, 0, 30); s.progress.addStudyTime(120);
    const log = s.getSnapshot().studyLog;
    expect(Object.keys(log).sort()).toEqual(['2026-03-10', '2026-03-11']);
    expect(currentStreak(s.getSnapshot(), t)).toBe(2);
    expect(localDate(new Date(2026, 2, 10, 23, 59))).toBe('2026-03-10');
  });
  it('summaries and heatmap are consistent', () => {
    const s = emptySnapshot('2026-01-01T00:00:00.000Z');
    s.studyLog['2026-03-10'] = { seconds: 1800, xp: 50 };
    s.studyLog['2026-03-01'] = { seconds: 600, xp: 10 };
    const w = weeklySummary(s, new Date(2026, 2, 10, 9));
    expect(w.current.minutes).toBe(30); expect(w.previous.minutes).toBe(10);
    const hm = activityHeatmap(s, 4, new Date(2026, 2, 10, 9));
    expect(hm).toHaveLength(4);
    expect(hm.flat().find((c) => c.date === '2026-03-10')?.level).toBe(3);
  });
});

describe('SM-2', () => {
  it('walks 1, 3, then ×ease, and resets on lapse', () => {
    const now = new Date(2026, 2, 10, 12);
    let c = newCard('q', 'question', 's', now);
    expect(c.ease).toBe(2.5); expect(c.intervalDays).toBe(0);
    c = gradeCard(c, 5, now); expect(c.intervalDays).toBe(1);
    c = gradeCard(c, 5, now); expect(c.intervalDays).toBe(3);
    c = gradeCard(c, 4, now); expect(c.intervalDays).toBe(Math.round(3 * c.ease));
    const big = c.intervalDays;
    c = gradeCard(c, 1, now);
    expect(c.lapses).toBe(1); expect(c.intervalDays).toBe(1); expect(c.ease).toBeLessThan(2.6); expect(big).toBeGreaterThan(3);
    c = gradeCard(c, 4, now); expect(c.intervalDays).toBe(3);
  });
  it('ease never drops below 1.3', () => {
    let c = newCard('q', 'question', 's', new Date());
    for (let i = 0; i < 20; i++) c = gradeCard(c, 0, new Date());
    expect(c.ease).toBe(1.3);
  });
  it('wrong answers enqueue cards; reviews pay 2 XP only when due', () => {
    const s = mk();
    s.progress.recordQuiz('l', [{ questionId: 'q1', correct: false, score: 0, tags: ['joins'] }]);
    s.progress.recordExercise('e1', 'python', 'x', grade(0.3));
    expect(Object.keys(s.getSnapshot().reviews).sort()).toEqual(['e1', 'q1']);
    expect(dueReviews(s.getSnapshot(), t)).toHaveLength(0);
    const xp0 = xpTotal(s.getSnapshot());
    s.progress.reviewAnswered('q1', 5); // not due yet: no XP
    expect(xpTotal(s.getSnapshot())).toBe(xp0);
    t = new Date(2026, 2, 12, 9);
    expect(dueReviews(s.getSnapshot(), t)).toHaveLength(2);
    s.progress.reviewAnswered('q1', 5);
    expect(xpTotal(s.getSnapshot())).toBe(xp0 + 2);
    expect(dueReviews(s.getSnapshot(), t)).toHaveLength(1);
  });
});

describe('weak areas & levels', () => {
  it('needs 2 graded items under 70% over the last 10, worst first; one item alone is not enough', () => {
    const s = mk();
    const r = (id: string, score: number, tag: string) => ({ questionId: id, correct: score === 1, score, tags: [tag] });
    s.progress.recordQuiz('a', [r('1', 0, 'joins')]);
    expect(weakAreas(s.getSnapshot())).toHaveLength(0); // a single item
    s.progress.recordQuiz('a', [r('2', 0, 'joins'), r('3', 0, 'window'), r('4', 0, 'window'), r('5', 0.5, 'window')]);
    s.progress.recordQuiz('a', [r('7', 1, 'ok'), r('8', 1, 'ok'), r('9', 1, 'ok')]);
    const w = weakAreas(s.getSnapshot());
    expect(w.map((x) => x.tag)).toEqual(['joins', 'window']); // joins averages 0%, window 17%
    expect(w[1].attempts).toBe(3);
  });
  it('one failed module quiz is enough to surface a weak area', () => {
    const s = mk();
    s.progress.recordQuiz('module:m1', [
      { questionId: 'q1', correct: false, score: 0, tags: ['indexes'] },
      { questionId: 'q2', correct: false, score: 0, tags: ['indexes'] },
      { questionId: 'q3', correct: true, score: 1, tags: ['joins'] },
      { questionId: 'q4', correct: true, score: 1, tags: ['joins'] },
    ]);
    expect(weakAreas(s.getSnapshot()).map((x) => x.tag)).toEqual(['indexes']);
  });
  it('a failed exercise plus a wrong question on the same tag is weak even when the average is higher', () => {
    const s = mk();
    s.progress.recordExercise('e1', 'sql', 'x', { ...grade(0.9), passed: false }, ['cte']);
    expect(weakAreas(s.getSnapshot())).toHaveLength(0); // the exercise alone
    s.progress.recordQuiz('a', [{ questionId: 'q1', correct: false, score: 0.8, tags: ['cte'] }]);
    const w = weakAreas(s.getSnapshot());
    expect(w.map((x) => x.tag)).toEqual(['cte']);
    expect(w[0].average).toBeGreaterThan(0.7);
    // solving the exercise removes the mixed signal
    s.progress.recordExercise('e1', 'sql', 'x', grade(1), ['cte']);
    expect(weakAreas(s.getSnapshot())).toHaveLength(0);
  });
  it('old failures roll out of the 10-attempt window', () => {
    const snap = emptySnapshot('2026-01-01T00:00:00.000Z');
    for (let i = 0; i < 15; i++) snap.quizzes.push({ scopeId: 's', at: new Date(2026, 0, 1 + i).toISOString(), score: 0, results: [{ questionId: `q${i}`, correct: i >= 5, score: i >= 5 ? 1 : 0, tags: ['x'] }] });
    expect(weakAreas(snap)).toHaveLength(0);
  });
  it('levels grow monotonically with titles', () => {
    expect(levelFor(0)).toMatchObject({ level: 1, title: 'Newcomer', nextAt: 100 });
    expect(levelFor(100).level).toBe(2);
    expect(levelFor(99).level).toBe(1);
    expect(levelFor(300).level).toBe(3);
    expect(levelFor(150).progressPct).toBe(25);
  });
});

describe('achievements', () => {
  it('awards once, persists in the snapshot and emits an event', () => {
    const s = mk();
    const seen: string[] = [];
    s.onAchievement((a) => seen.push(a.id));
    s.progress.completeLesson('a');
    s.progress.completeLesson('b');
    s.progress.recordExercise('x', 'sql', 'select 1', grade(1));
    expect(seen).toEqual(['first-lesson', 'sql-first']);
    expect(Object.keys(s.getSnapshot().achievements).sort()).toEqual(['first-lesson', 'sql-first']);
    expect(solvedCounts(s.getSnapshot()).sql).toBe(1);
  });
});

describe('merge & import', () => {
  const base = () => emptySnapshot('2026-01-01T00:00:00.000Z');
  it('newer record wins; monotonic facts survive; quizzes merge by identity', () => {
    const a = base(), b = base();
    a.notes.n = { md: 'old', updatedAt: '2026-02-01T00:00:00.000Z' };
    b.notes.n = { md: 'new', updatedAt: '2026-02-02T00:00:00.000Z' };
    a.lessons.l = { lessonId: 'l', completedAt: '2026-02-01T00:00:00.000Z', updatedAt: '2026-02-01T00:00:00.000Z' };
    b.lessons.l = { lessonId: 'l', visitedAt: '2026-02-03T00:00:00.000Z', updatedAt: '2026-02-03T00:00:00.000Z' };
    a.exercises.e = { exerciseId: 'e', bestScore: 1, attempts: 3, solvedAt: '2026-02-01T00:00:00.000Z', lastCode: 'A', kind: 'sql', tags: [], updatedAt: '2026-02-01T00:00:00.000Z' };
    b.exercises.e = { ...a.exercises.e, bestScore: 0.4, attempts: 1, solvedAt: undefined, lastCode: 'B', updatedAt: '2026-02-05T00:00:00.000Z' };
    const q = { scopeId: 's', at: '2026-02-01T00:00:00.000Z', score: 1, results: [] };
    a.quizzes.push(q); b.quizzes.push(q, { ...q, at: '2026-02-02T00:00:00.000Z' });
    a.studyLog['2026-02-01'] = { seconds: 100, xp: 10 }; b.studyLog['2026-02-01'] = { seconds: 50, xp: 30 };
    const r = mergeSnapshots(a, b);
    expect(r.merged.notes.n.md).toBe('new');
    expect(r.merged.lessons.l.completedAt).toBeTruthy(); expect(r.merged.lessons.l.visitedAt).toBeTruthy();
    expect(r.merged.exercises.e).toMatchObject({ bestScore: 1, attempts: 3, lastCode: 'B' });
    expect(r.merged.exercises.e.solvedAt).toBe('2026-02-01T00:00:00.000Z');
    expect(r.merged.quizzes).toHaveLength(2);
    expect(r.merged.studyLog['2026-02-01']).toEqual({ seconds: 100, xp: 30 });
    expect(mergeSnapshots(r.merged, b).added).toBe(0); // idempotent
  });
  it('local wins ties and older remote data', () => {
    const a = base(), b = base();
    a.notes.n = { md: 'mine', updatedAt: '2026-02-02T00:00:00.000Z' };
    b.notes.n = { md: 'theirs', updatedAt: '2026-02-01T00:00:00.000Z' };
    expect(mergeSnapshots(a, b).merged.notes.n.md).toBe('mine');
  });
  it('rejects malformed input', () => {
    const now = new Date().toISOString();
    for (const bad of ['', 'not json', '[]', '42', 'null', '{"version":2}', '{"version":1,"lessons":[]}x']) {
      expect(() => parseImport(bad, now)).toThrow();
    }
    const s = mk();
    expect(() => s.progress.importJson('{"nope":true}')).toThrow(/version/);
    expect(xpTotal(s.getSnapshot())).toBe(0);
  });
  it('drops bad records and prototype-pollution keys but keeps good ones', () => {
    const now = new Date().toISOString();
    const json = `{"version":1,"lessons":{"ok":{"updatedAt":"2026-02-01T00:00:00.000Z","completedAt":"2026-02-01T00:00:00.000Z"},"bad":{"updatedAt":"yesterday"},"__proto__":{"updatedAt":"2026-02-01T00:00:00.000Z"}},"studyLog":{"2026-02-01":{"seconds":-5,"xp":1}},"quizzes":[{"scopeId":1}]}`;
    const { snapshot, skipped } = parseImport(json, now);
    expect(Object.keys(snapshot.lessons)).toEqual(['ok']);
    expect(skipped).toBe(4);
    expect(({} as Record<string, unknown>).updatedAt).toBeUndefined();
  });
  it('export → import round trip merges into a fresh store', () => {
    const a = mk();
    a.progress.completeLesson('x'); a.progress.recordExercise('e', 'cli', 'ls', grade(1));
    const b = mk();
    const res = b.progress.importJson(a.progress.exportJson());
    expect(res.added).toBeGreaterThan(0);
    expect(b.getSnapshot().lessons.x.completedAt).toBeTruthy();
    expect(xpTotal(b.getSnapshot())).toBe(xpTotal(a.getSnapshot()));
  });
});

describe('persistence (localStorage fallback)', () => {
  beforeEach(() => {
    // Node's experimental global localStorage can shadow jsdom's; use a plain in-memory Storage so the test is environment-independent
    const mem = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, String(v)),
      removeItem: (k: string) => void mem.delete(k), clear: () => mem.clear(),
    });
  });
  it('saves debounced and reloads', async () => {
    const s = createProgressStore({ now: clock, adapter: localStorageAdapter(), debounceMs: 10 });
    await s.ready;
    s.progress.completeLesson('persisted');
    await new Promise((r) => setTimeout(r, 40));
    expect(localStorage.getItem('progress-v1')).toContain('persisted');
    const s2 = createProgressStore({ now: clock, adapter: localStorageAdapter(), debounceMs: 10 });
    await s2.ready;
    expect(s2.getSnapshot().lessons.persisted.completedAt).toBeTruthy();
    expect(xpTotal(s2.getSnapshot())).toBe(20);
  });
  it('actions before load finishes are kept and the stored data is not overwritten by defaults', async () => {
    const s = createProgressStore({ now: clock, adapter: localStorageAdapter(), debounceMs: 5 });
    await s.ready; s.progress.updateSettings({ displayName: 'Ada' }); s.progress.completeLesson('old');
    await s.flush();
    const s2 = createProgressStore({ now: clock, adapter: localStorageAdapter(), debounceMs: 5 });
    s2.progress.completeLesson('early');
    await s2.ready;
    expect(s2.getSnapshot().settings.displayName).toBe('Ada');
    expect(Object.keys(s2.getSnapshot().lessons).sort()).toEqual(['early', 'old']);
  });
  it('corrupt stored data does not crash', async () => {
    localStorage.setItem('progress-v1', '{broken');
    const s = createProgressStore({ now: clock, adapter: localStorageAdapter() });
    await s.ready;
    expect(Object.keys(s.getSnapshot().lessons)).toHaveLength(0);
  });
});
