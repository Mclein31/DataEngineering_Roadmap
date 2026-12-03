/** Message protocol between the main thread (index.ts) and the Pyodide worker (worker.ts). Pure types + guards. */

export interface TestSpec {
  name: string;
  code: string;
}

export interface TestOutcome {
  name: string;
  passed: boolean;
  /** Learner-facing reason when the test failed. */
  message?: string;
}

export type WorkerRequest =
  | { type: 'init' }
  | { type: 'run'; id: number; code: string; files: Record<string, string>; packages: string[] }
  | { type: 'grade'; id: number; code: string; files: Record<string, string>; packages: string[]; tests: TestSpec[] };

/** What one run / grade call produced inside the worker. */
export interface ExecPayload {
  stdout: string;
  stderr: string;
  /** Friendly, already trimmed error text (traceback + hint). */
  error?: string;
  /** Changed or created text files under /home/pyodide (run mode only). */
  files: Record<string, string>;
  /** Grade mode only; empty when the learner code failed before the tests could run. */
  tests?: TestOutcome[];
}

export type WorkerResponse =
  | { type: 'ready' }
  | { type: 'init-error'; message: string }
  /** Packages are loaded and user code is about to run: the execution timeout starts here. */
  | { type: 'started'; id: number }
  | { type: 'stdout'; id: number; chunk: string }
  | { type: 'stderr'; id: number; chunk: string }
  | { type: 'result'; id: number; payload: ExecPayload }
  | { type: 'fatal'; id: number; message: string };

const RESPONSE_TYPES = new Set(['ready', 'init-error', 'started', 'stdout', 'stderr', 'result', 'fatal']);
const REQUEST_TYPES = new Set(['init', 'run', 'grade']);

function hasType(x: unknown): x is { type: string } {
  return typeof x === 'object' && x !== null && typeof (x as { type?: unknown }).type === 'string';
}

export function isWorkerResponse(x: unknown): x is WorkerResponse {
  if (!hasType(x) || !RESPONSE_TYPES.has(x.type)) return false;
  const m = x as Record<string, unknown>;
  switch (x.type) {
    case 'ready':
      return true;
    case 'init-error':
      return typeof m.message === 'string';
    case 'started':
      return typeof m.id === 'number';
    case 'stdout':
    case 'stderr':
      return typeof m.id === 'number' && typeof m.chunk === 'string';
    case 'result':
      return (
        typeof m.id === 'number' &&
        typeof m.payload === 'object' &&
        m.payload !== null &&
        typeof (m.payload as ExecPayload).stdout === 'string'
      );
    case 'fatal':
      return typeof m.id === 'number' && typeof m.message === 'string';
    default:
      return false;
  }
}

export function isWorkerRequest(x: unknown): x is WorkerRequest {
  if (!hasType(x) || !REQUEST_TYPES.has(x.type)) return false;
  if (x.type === 'init') return true;
  const m = x as Record<string, unknown>;
  const base =
    typeof m.id === 'number' &&
    typeof m.code === 'string' &&
    typeof m.files === 'object' &&
    m.files !== null &&
    Array.isArray(m.packages);
  if (!base) return false;
  return x.type === 'run' ? true : Array.isArray(m.tests);
}
