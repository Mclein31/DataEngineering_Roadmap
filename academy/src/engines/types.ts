/** ENGINE CONTRACT — shared by the SQL, Python and CLI engines and the exercise UI. */

export interface CheckResult {
  name: string;
  passed: boolean;
  weight: number;
  message?: string; // learner-facing explanation when it fails
}

export interface GradeResult {
  score: number; // 0..1, weighted partial credit
  passed: boolean; // score === 1
  checks: CheckResult[];
  error?: string; // runtime/syntax error, learner-facing
  output?: string; // stdout / rendered text output
}

export interface SqlResultSet {
  columns: string[];
  rows: unknown[][];
  rowCount: number;
  command?: string; // e.g. "SELECT", "INSERT"
}

export interface SqlRunResult {
  results: SqlResultSet[]; // one per statement
  error?: string;
  timeMs: number;
}

/* ---------------- Engine module APIs (each engine's index.ts exports these) ---------------- */
import type { SqlExercise, PythonExercise, CliExercise } from '../content/types';

/** src/engines/sql/index.ts exports `sqlEngine: SqlEngine` and `datasetCatalog: DatasetInfo[]`. */
export interface DatasetInfo { key: string; title: string; description: string; tables: string[] }
export interface SqlEngine {
  /** Create (or replace) an isolated database session seeded with datasets + setup SQL. */
  open(sessionKey: string, datasets: string[], setup?: string): Promise<void>;
  /** Run one or more statements; returns one result set per statement. Timeout ~10 s. */
  run(sessionKey: string, sql: string): Promise<SqlRunResult>;
  /** Drop the session and re-seed it from scratch. */
  reset(sessionKey: string): Promise<void>;
  close(sessionKey: string): Promise<void>;
  /** Grade in a fresh, throwaway session (never the learner's playground). */
  grade(ex: SqlExercise, userSql: string): Promise<GradeResult>;
}

/** src/engines/python/index.ts exports `pythonEngine: PythonEngine`. */
export interface PythonRunOptions {
  files?: Record<string, string>;
  packages?: string[];
  timeoutMs?: number; // default 10000; the worker is terminated on timeout
  onStdout?: (chunk: string) => void;
}
export interface PythonRunResult { stdout: string; stderr: string; error?: string; timeMs: number; files: Record<string, string> }
export interface PythonEngine {
  /** Resolves when Pyodide is loaded (first call downloads it, then it is cached). */
  ready(): Promise<void>;
  run(code: string, opts?: PythonRunOptions): Promise<PythonRunResult>;
  grade(ex: PythonExercise, code: string): Promise<GradeResult>;
  /** Kill the worker (stop button). */
  interrupt(): void;
}

/** src/engines/cli/index.ts exports `createShell` and `gradeCli`. Pure TS, synchronous, no host access. */
export interface ShellExecResult { output: string; exitCode: number }
export interface Shell {
  exec(line: string): ShellExecResult;
  readonly cwd: string;
  readonly history: string[];
  /** Every output produced in the session, for outputContains checks. */
  readonly transcript: string;
  /** Snapshot: path -> content for files, path -> null for directories. */
  snapshot(): Record<string, string | null>;
  /** Tab-completion candidates for the partial line. */
  complete(partial: string): string[];
}
export type CreateShell = (fs: Record<string, string>, cwd?: string) => Shell;
export type GradeCli = (ex: CliExercise, shell: Shell) => GradeResult;
