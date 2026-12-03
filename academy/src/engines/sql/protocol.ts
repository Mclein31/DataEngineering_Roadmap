/** Messages between the SQL engine (index.ts, main thread) and its Web Worker (worker.ts). */
import type { SqlExercise } from '../../content/types';

/** The learner's own playground database: kept in IndexedDB so it survives reloads. */
export const PLAYGROUND_SESSION = 'playground';
export const PLAYGROUND_DATA_DIR = 'idb://academy-playground';

export type GradePhase = 'seed' | 'user' | 'checks';

export type WorkerRequest =
  | { id: number; type: 'open'; key: string; datasets: string[]; setup?: string; persistent: boolean }
  | { id: number; type: 'run'; key: string; sql: string }
  | { id: number; type: 'reset'; key: string }
  | { id: number; type: 'close'; key: string }
  | { id: number; type: 'grade'; ex: Pick<SqlExercise, 'datasets' | 'setup' | 'checks'>; sql: string }
  | { id: number; type: 'prewarm' };

export type WorkerResponse =
  | { id: number; type: 'ok'; value: unknown }
  | { id: number; type: 'err'; message: string; fatal: boolean }
  | { id: number; type: 'phase'; phase: GradePhase };

/** Stable signature of how a database was seeded (FNV-1a, two lanes). */
export function seedSignature(datasets: readonly string[], setup?: string): string {
  const text = JSON.stringify([[...new Set(datasets)].sort(), setup ?? '']);
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193 ^ text.length;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ c, 0x5bd1e995) >>> 0;
  }
  return `${h1.toString(16).padStart(8, '0')}${h2.toString(16).padStart(8, '0')}`;
}
