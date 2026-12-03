/**
 * CONTENT CONTRACT — Data Engineering Academy.
 * Every curriculum file, engine and page codes against these types.
 * Change only through the orchestrator: other workers depend on them.
 *
 * Markdown fields (`md`) are GitHub-flavoured Markdown rendered with `marked`.
 * Fenced ```mermaid blocks are rendered as diagrams; ```sql / ```python / ```bash
 * blocks are syntax-highlighted. Content is authored by us (trusted).
 */

export type Id = string; // kebab-case, globally unique within its kind, e.g. "sql-window-functions"

/** Where an exercise runs — shown to the learner as a badge. */
export type ExecutionTier = 'browser' | 'local' | 'container' | 'cloud';

export type Difficulty = 'beginner' | 'intermediate' | 'advanced';

export interface Reference {
  title: string;
  url: string; // official docs preferred; must be a real, working URL
  publisher?: string; // e.g. "PostgreSQL Global Development Group"
}

/* ------------------------------------------------------------------ */
/* Assessment items                                                     */
/* ------------------------------------------------------------------ */

export interface McqQuestion {
  kind: 'mcq';
  id: Id;
  prompt: string; // markdown
  options: string[]; // markdown
  answer: number | number[]; // index, or several indexes for multi-select
  explanation: string; // why the answer is right AND why the distractors are wrong
  tags?: string[]; // concept tags, used for weak-area tracking
}

export interface TrueFalseQuestion {
  kind: 'truefalse';
  id: Id;
  prompt: string;
  answer: boolean;
  explanation: string;
  tags?: string[];
}

export interface FillBlankQuestion {
  kind: 'fill';
  id: Id;
  /** Markdown with blanks written as `___` (three underscores); one entry in `answers` per blank. */
  prompt: string;
  /** Accepted answers per blank; compared case-insensitively after trimming. */
  answers: string[][];
  explanation: string;
  tags?: string[];
}

export type Question = McqQuestion | TrueFalseQuestion | FillBlankQuestion;

/* ------------------------------------------------------------------ */
/* Coding exercises                                                     */
/* ------------------------------------------------------------------ */

interface ExerciseBase {
  id: Id;
  title: string;
  prompt: string; // markdown task description
  starter: string; // code shown in the editor initially
  hints: string[]; // revealed one at a time
  solution: string; // reference solution
  solutionExplanation: string; // markdown
  difficulty: Difficulty;
  tags?: string[];
  xp?: number; // default derived from difficulty
}

/**
 * SQL exercise — runs on real PostgreSQL (PGlite, in the browser).
 * Grading: each check runs after the learner's SQL in the SAME database session.
 */
export interface SqlExercise extends ExerciseBase {
  kind: 'sql';
  /** Dataset(s) to seed before the exercise, keys of the dataset registry (e.g. "ecommerce"). Empty = blank DB. */
  datasets: string[];
  /** Extra setup SQL run after the datasets. */
  setup?: string;
  checks: SqlCheck[];
}

export type SqlCheck =
  /** Learner's LAST statement result must equal the result of `expected` (same columns count, same rows). */
  | { type: 'resultMatches'; name: string; expected: string; ordered?: boolean; weight?: number }
  /** Run `query` after the learner's SQL; its first column of first row must be truthy / equal `equals`. */
  | { type: 'assert'; name: string; query: string; equals?: string | number | boolean; weight?: number };

/** Python exercise — runs in Pyodide in a Web Worker with a timeout. */
export interface PythonExercise extends ExerciseBase {
  kind: 'python';
  /** Virtual files available to the program, path -> content (e.g. "data/orders.csv"). */
  files?: Record<string, string>;
  /** Pyodide packages to load, e.g. ["pandas"]. Keep light. */
  packages?: string[];
  /** Each test is Python code run after the learner's code in the same namespace; passes if it raises nothing. */
  tests: { name: string; code: string; weight?: number }[];
}

/** CLI exercise — runs in the simulated shell (no host access). */
export interface CliExercise extends ExerciseBase {
  kind: 'cli';
  /** Initial virtual filesystem: path -> file content. Directories are implied. */
  fs: Record<string, string>;
  cwd?: string; // default "/home/learner"
  checks: CliCheck[];
}

export type CliCheck =
  | { type: 'fileExists'; name: string; path: string; weight?: number }
  | { type: 'fileMissing'; name: string; path: string; weight?: number }
  | { type: 'fileContains'; name: string; path: string; text: string; weight?: number }
  | { type: 'outputContains'; name: string; text: string; weight?: number } // any command output in the session
  | { type: 'mode'; name: string; path: string; mode: string; weight?: number } // e.g. "rwxr-x---"
  | { type: 'cwd'; name: string; path: string; weight?: number };

export type Exercise = SqlExercise | PythonExercise | CliExercise;

/* ------------------------------------------------------------------ */
/* Curriculum                                                           */
/* ------------------------------------------------------------------ */

/** A lesson is an ordered list of blocks: teaching and doing are interleaved. */
export type LessonBlock =
  | { type: 'text'; md: string }
  | { type: 'callout'; tone: 'info' | 'warning' | 'mistake' | 'tip'; title: string; md: string }
  | { type: 'quiz'; questions: Question[] } // inline knowledge check
  | { type: 'exercise'; exercise: Exercise };

export interface Lesson {
  id: Id;
  title: string;
  summary: string; // one sentence
  minutes: number; // realistic study time
  objectives: string[];
  blocks: LessonBlock[];
  /** Common mistakes and troubleshooting are also allowed as callouts; these lists are rendered at the end. */
  commonMistakes: string[];
  troubleshooting?: { problem: string; fix: string }[];
  references: Reference[];
  tier?: ExecutionTier; // default 'browser'
}

export interface Module {
  id: Id;
  title: string;
  summary: string;
  objectives: string[];
  lessons: Lesson[];
  /** End-of-module check; mix of question kinds. Passing = >= 70%. */
  quiz: Question[];
  /** Practical assignment (written task + optional graded exercise). */
  assignment?: { title: string; md: string; exercise?: Exercise };
}

export interface Phase {
  id: Id; // "p1-foundations"
  number: number; // 1..9
  title: string;
  tagline: string;
  description: string; // markdown
  objectives: string[];
  prerequisites: string[]; // phase ids or plain-language prerequisites
  estimatedHours: number;
  modules: Module[];
  /** Phase examination: timed. Passing unlocks the phase milestone. */
  exam: { minutes: number; passPercent: number; questions: Question[]; exercises: Exercise[] };
  /** Project ids (see projects) required for the phase milestone. */
  requiredProjects: Id[];
}

/* ------------------------------------------------------------------ */
/* Projects                                                             */
/* ------------------------------------------------------------------ */

export interface Project {
  id: Id;
  title: string;
  level: Difficulty;
  phase: number; // phase it belongs to
  tier: ExecutionTier;
  problem: string; // markdown problem statement
  objectives: string[];
  requirements: string[];
  architecture: string; // mermaid source
  technologies: string[];
  starterFiles: Record<string, string>; // path -> content; shown + downloadable as zip-less individual files
  datasets?: string[]; // dataset registry keys
  tasks: { title: string; md: string }[]; // step-by-step
  testing: string[]; // testing requirements
  expectedOutputs: string[];
  rubric: { criterion: string; points: number }[];
  stretch: string[]; // advanced optional challenges
  /** Optional automated check that runs in the browser. */
  autograde?: Exercise;
  hardware?: string; // resource notes, e.g. "Runs on 8 GB RAM with Spark local[2]"
}

/* ------------------------------------------------------------------ */
/* Credentials                                                          */
/* ------------------------------------------------------------------ */

export type CredentialType =
  | 'course-completion'
  | 'skill-badge'
  | 'professional-certification'
  | 'proctored-exam';

export interface Credential {
  id: Id;
  name: string; // official name
  issuer: string;
  level: 1 | 2 | 3; // 1 free, 2 affordable (< ~USD 100), 3 paid professional
  type: CredentialType;
  cost: string; // e.g. "Free", "USD 150 exam fee"
  costVerifiedOn: string; // ISO date the price/availability was checked
  free: boolean;
  prepHours: number;
  prerequisites: string[];
  outcomes: string[];
  relevance: string; // why it matters for a data engineer
  url: string; // official enrollment / exam page
  relatedPhases: number[];
}
