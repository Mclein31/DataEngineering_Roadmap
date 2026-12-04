/**
 * STATE CONTRACT — progress store (implemented in src/state/store.ts + selectors.ts, exported from src/state/index.ts).
 * Pages import ONLY from 'src/state' (index.ts). All data persists in IndexedDB; every record has updatedAt for sync merges.
 */
import type { GradeResult } from '../engines/types';

export interface QuestionResult { questionId: string; correct: boolean; score: number /*0..1, partial credit*/; tags: string[] }
export interface QuizAttempt { scopeId: string /* lesson/module/exam id */; at: string; score: number; results: QuestionResult[] }
export interface ExerciseRecord { exerciseId: string; bestScore: number; attempts: number; solvedAt?: string; lastCode: string; kind: 'sql' | 'python' | 'cli'; tags: string[]; updatedAt: string }
export interface LessonRecord { lessonId: string; visitedAt?: string; completedAt?: string; updatedAt: string }
export interface ProjectSubmission {
  projectId: string; status: 'in-progress' | 'submitted' | 'completed';
  description: string; repoUrl?: string; screenshots: string[] /* data URLs, each <= 500 KB */;
  checklist: Record<string, boolean> /* rubric criterion -> self-verified */; autogradeScore?: number;
  technologies: string[]; updatedAt: string;
}
export interface ReviewCard { id: string /* question or exercise id */; kind: 'question' | 'exercise'; scopeId: string; ease: number; intervalDays: number; due: string; lapses: number; updatedAt: string }
export type CredentialStatus = 'planned' | 'studying' | 'earned';
export interface Achievement { id: string; title: string; description: string; earnedAt: string }

export interface ProgressSnapshot {
  version: 1;
  lessons: Record<string, LessonRecord>;
  quizzes: QuizAttempt[];
  exercises: Record<string, ExerciseRecord>;
  drafts: Record<string, string>;
  projects: Record<string, ProjectSubmission>;
  reviews: Record<string, ReviewCard>;
  notes: Record<string, { md: string; updatedAt: string }>;
  bookmarks: Record<string, { at: string; removed?: boolean }>;
  credentials: Record<string, { status: CredentialStatus; updatedAt: string; earnedOn?: string; evidenceUrl?: string }>;
  studyLog: Record<string /* YYYY-MM-DD local */, { seconds: number; xp: number }>;
  achievements: Record<string, Achievement>;
  settings: { dailyGoalMinutes: number; theme: 'system' | 'light' | 'dark'; displayName: string; lastLocation?: string /* route */; updatedAt: string };
}

export interface ProgressActions {
  visitLesson(lessonId: string, route: string): void;
  /** Caller must only call this once every inline quiz/exercise in the lesson has been attempted. */
  completeLesson(lessonId: string): void;
  recordQuiz(scopeId: string, results: QuestionResult[]): QuizAttempt;
  recordExercise(exerciseId: string, kind: 'sql' | 'python' | 'cli', code: string, result: GradeResult, tags?: string[]): void;
  saveDraft(exerciseId: string, code: string): void;
  saveProject(sub: Omit<ProjectSubmission, 'updatedAt'>): void;
  /** Spaced repetition: grade 0..5 (SM-2). Wrong answers are enqueued automatically by recordQuiz/recordExercise. */
  reviewAnswered(cardId: string, grade: number): void;
  setNote(lessonId: string, md: string): void;
  toggleBookmark(lessonId: string): void;
  setCredentialStatus(credentialId: string, status: CredentialStatus, extra?: { earnedOn?: string; evidenceUrl?: string }): void;
  addStudyTime(seconds: number): void; // only while the tab is visible and the learner was active
  updateSettings(patch: Partial<ProgressSnapshot['settings']>): void;
  exportJson(): string;
  importJson(json: string): { added: number; updated: number; skipped: number };
  /** Optional sync file (File System Access API, Chromium). Falls back to export/import elsewhere. */
  connectSyncFile(): Promise<boolean>;
  /** `interactive: false` never prompts for file access (automatic sync); it reports `needsPermission` instead. */
  syncNow(opts?: { interactive?: boolean }): Promise<{ ok: boolean; message: string; needsPermission?: boolean }>;
  resetAll(): void;
}
