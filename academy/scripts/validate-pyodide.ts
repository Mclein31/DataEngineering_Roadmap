/**
 * Python validation on the app's REAL runtime: Pyodide 0.27.2 (CPython 3.12, pandas 2.2, numpy 2.0), loaded in Node.
 *
 *   npx vite-node scripts/validate-pyodide.ts [--phase 3] [--id some-exercise-id] [--only starter|solution]
 *                                             [--exercises file.json] [--fresh] [--verbose]
 *
 * For every Python exercise (lesson blocks, module assignments, phase exams) and every project autograde:
 *   - the learner STARTER must NOT pass (score < 1), and
 *   - the reference SOLUTION must pass (score 1),
 * graded with the very code the app's Web Worker runs: `execute()` from src/engines/python/runtime.ts (files, packages,
 * namespace, network guard, asyncio rewrite, test loop) and `buildGradeResult()` from src/engines/python/grader.ts.
 * Unlike scripts/validate-content.ts (host CPython 3.14 + pandas 3) this proves pandas 2.2 / numpy 2.0 behaviour.
 *
 * Files come from the same jsDelivr URL the app uses (PYODIDE_BASE_URL) and are cached on disk in
 * academy/.pyodide-cache/v<version>/ (gitignored), checked against the sha256 in pyodide-lock.json,
 * so repeat runs work offline. The first run downloads what the exercises need (pandas, numpy, ...).
 *
 * --exercises file.json  validate a JSON array of PythonExercise objects instead of the curriculum (scratch checks).
 * --fresh                reload Pyodide for every exercise (default: one long-lived runtime, like the app's worker).
 *
 * Exit code 1 when any exercise fails, 2 when the script itself crashes or hangs.
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Worker } from 'node:worker_threads';
import { phases, projects } from '../src/content';
import type { PythonExercise } from '../src/content/types';
import type { GradeResult } from '../src/engines/types';
import { buildGradeResult } from '../src/engines/python/grader';
import { DEFAULT_GRADE_TIMEOUT_MS, PYODIDE_BASE_URL, PYODIDE_VERSION, normalizePackageName } from '../src/engines/python/helpers';
import type { WorkerResponse } from '../src/engines/python/protocol';
import { execute, initHost } from '../src/engines/python/runtime';
import type { PyProxy, PyodideAPI } from '../src/engines/python/runtime';

// Load the pyodide npm package through Node's own CJS loader: vite-node would inline it and break its __dirname/require use.
const { loadPyodide, version: npmPyodideVersion } = createRequire(import.meta.url)('pyodide') as {
  loadPyodide(o: { indexURL: string; fullStdLib?: boolean }): Promise<unknown>;
  version: string;
};

/* ------------------------------ CLI arguments ------------------------------ */

const argv = process.argv.slice(2);
const flag = (name: string): string | undefined => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 ? argv[i + 1] : undefined;
};
const onlyPhase = flag('phase') ? Number(flag('phase')) : undefined;
const onlyKind = flag('kind');
const onlyId = flag('id');
const onlyVariant = flag('only') as 'starter' | 'solution' | undefined;
const exercisesFile = flag('exercises');
const fresh = argv.includes('--fresh');
const verbose = argv.includes('--verbose');

/** One exercise (both variants) must finish within this wall time or the script aborts (infinite loops cannot be interrupted in Node). */
const HANG_LIMIT_MS = 180_000;

/* ------------------------------ collecting exercises ------------------------------ */

interface Item {
  ex: PythonExercise;
  /** Phase number (1..9) or, for project autogrades, 100 + the project's phase; 0 for --exercises files. */
  phase: number;
  where: string;
}

const PROJECT_BASE = 100;

function collect(): Item[] {
  const items: Item[] = [];
  for (const ph of phases) {
    for (const m of ph.modules) {
      for (const l of m.lessons) {
        for (const b of l.blocks) {
          if (b.type === 'exercise' && b.exercise.kind === 'python') items.push({ ex: b.exercise, phase: ph.number, where: `${m.id} / ${l.id}` });
        }
      }
      if (m.assignment?.exercise?.kind === 'python') items.push({ ex: m.assignment.exercise, phase: ph.number, where: `${m.id} / assignment` });
    }
    for (const e of ph.exam.exercises) if (e.kind === 'python') items.push({ ex: e, phase: ph.number, where: `${ph.id} / exam` });
  }
  for (const p of projects) {
    if (p.autograde?.kind === 'python') items.push({ ex: p.autograde, phase: PROJECT_BASE + p.phase, where: `project ${p.id}` });
  }
  return items;
}

function collectFromFile(path: string): Item[] {
  const data = JSON.parse(readFileSync(resolve(path), 'utf8')) as PythonExercise[];
  if (!Array.isArray(data)) throw new Error(`${path} must contain a JSON array of Python exercises`);
  return data.map((ex) => ({ ex, phase: 0, where: path }));
}

/* ------------------------------ locating source files for failures ------------------------------ */

const scriptDir = dirname(fileURLToPath(import.meta.url));
const appDir = resolve(scriptDir, '..');
const contentDir = resolve(appDir, 'src/content');

function walk(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) out.push(...walk(p));
    else if (p.endsWith('.ts')) out.push(p);
  }
  return out;
}
let sources: { file: string; text: string }[] | null = null;
function fileOf(id: string): string {
  sources ??= walk(contentDir).map((file) => ({ file, text: readFileSync(file, 'utf8') }));
  const needle = [`'${id}'`, `"${id}"`, `\`${id}\``];
  const hit = sources.find((s) => needle.some((n) => s.text.includes(`id: ${n}`)));
  const f = hit ?? sources.find((s) => needle.some((n) => s.text.includes(n)));
  return f ? f.file.slice(appDir.length + 1) : '(source file not found)';
}

/* ------------------------------ offline cache of the Pyodide distribution ------------------------------ */

const CACHE_DIR = join(appDir, '.pyodide-cache', `v${PYODIDE_VERSION}`);
const CORE_FILES = ['pyodide-lock.json', 'pyodide.asm.js', 'pyodide.asm.wasm', 'python_stdlib.zip'];

interface LockPackage {
  file_name: string;
  sha256: string;
  depends: string[];
  imports: string[];
}
let lock: Record<string, LockPackage> | null = null;
let importToPackage: Map<string, string> | null = null;
let downloaded = 0;

async function download(name: string, expectedSha?: string): Promise<void> {
  const target = join(CACHE_DIR, name);
  if (existsSync(target) && statSync(target).size > 0) return;
  mkdirSync(CACHE_DIR, { recursive: true });
  const url = PYODIDE_BASE_URL + name;
  let res: Response;
  try {
    res = await fetch(url);
  } catch (e) {
    throw new Error(`cannot download ${url} (offline? run once with a connection to fill ${CACHE_DIR}): ${e instanceof Error ? e.message : e}`);
  }
  if (!res.ok) throw new Error(`cannot download ${url}: HTTP ${res.status}`);
  const bytes = Buffer.from(await res.arrayBuffer());
  if (expectedSha) {
    const got = createHash('sha256').update(bytes).digest('hex');
    if (got !== expectedSha) throw new Error(`${name}: sha256 mismatch (expected ${expectedSha}, got ${got})`);
  }
  const tmp = `${target}.part`;
  writeFileSync(tmp, bytes);
  renameSync(tmp, target);
  downloaded++;
  console.log(`  cached ${name} (${(bytes.length / 1024 / 1024).toFixed(1)} MB)`);
}

async function ensureCore(): Promise<void> {
  // pyodide.asm.js is a CommonJS file; academy/package.json says "type": "module", so mark the cache folder as CommonJS.
  mkdirSync(CACHE_DIR, { recursive: true });
  writeFileSync(join(CACHE_DIR, 'package.json'), '{ "type": "commonjs" }\n');
  for (const f of CORE_FILES) await download(f);
  const raw = JSON.parse(readFileSync(join(CACHE_DIR, 'pyodide-lock.json'), 'utf8')) as {
    info: { version: string };
    packages: Record<string, LockPackage>;
  };
  if (raw.info.version !== PYODIDE_VERSION) throw new Error(`lock file is for Pyodide ${raw.info.version}, the app uses ${PYODIDE_VERSION}`);
  lock = raw.packages;
  importToPackage = new Map();
  for (const [name, p] of Object.entries(lock)) for (const imp of p.imports ?? []) if (!importToPackage.has(imp)) importToPackage.set(imp, name);
}

/** Download a package and everything it depends on (what loadPackage will then read from disk). */
async function ensurePackages(names: string[]): Promise<void> {
  const pkgs = lock!;
  const seen = new Set<string>();
  const stack = names.map(normalizePackageName);
  while (stack.length) {
    const n = stack.pop()!;
    if (seen.has(n)) continue;
    seen.add(n);
    const p = pkgs[n];
    if (!p) continue; // unknown name: the engine reports "not available in the browser runtime"
    await download(p.file_name, p.sha256);
    for (const d of p.depends ?? []) stack.push(normalizePackageName(d));
  }
}

/** Packages the engine will load for this code: those declared + those the code imports (as loadPackagesFromImports does). */
function packagesFor(py: PyodideAPI, ex: PythonExercise): string[] {
  const names = [...(ex.packages ?? [])];
  const pc = (py as unknown as { pyimport(n: string): { find_imports(code: string): { toJs(): string[]; destroy(): void } } }).pyimport('pyodide.code');
  const codes = [ex.starter, ex.solution, ...ex.tests.map((t) => t.code)];
  for (const code of codes) {
    try {
      const found = pc.find_imports(code);
      for (const imp of found.toJs()) {
        const pkg = importToPackage!.get(imp);
        if (pkg) names.push(pkg);
      }
      found.destroy();
    } catch {
      /* a syntax error in the starter: the run itself reports it */
    }
  }
  return names;
}

/* ------------------------------ runtime ------------------------------ */

interface Runtime {
  py: PyodideAPI;
  host: PyProxy;
}
let runtime: Runtime | null = null;

async function boot(): Promise<Runtime> {
  const py = (await loadPyodide({ indexURL: `${CACHE_DIR}/`, fullStdLib: false })) as unknown as PyodideAPI & { version: string };
  if (py.version !== PYODIDE_VERSION) throw new Error(`loaded Pyodide ${py.version}, expected ${PYODIDE_VERSION}`);
  return { py, host: initHost(py) };
}

/* ------------------------------ watchdog ------------------------------ */

/** A worker thread that kills the process when the deadline passes (a Python infinite loop blocks the main thread). */
const deadline = new Float64Array(new SharedArrayBuffer(8));
function startWatchdog(): void {
  const w = new Worker(
    `const { workerData, parentPort } = require('node:worker_threads');
     const { deadline } = workerData;
     setInterval(() => {
       const d = deadline[0];
       if (d > 0 && Date.now() > d) { parentPort.postMessage('hang'); }
     }, 1000);`,
    { eval: true, workerData: { deadline } },
  );
  w.on('message', () => {
    console.error(`\nHANG: "${watchdogLabel}" ran longer than ${HANG_LIMIT_MS / 1000} s on the main thread (infinite loop?). Aborting.`);
    process.kill(process.pid, 'SIGKILL');
  });
  w.unref();
}
let watchdogLabel = '';
const arm = (label: string) => {
  watchdogLabel = label;
  deadline[0] = Date.now() + HANG_LIMIT_MS;
};
const disarm = () => {
  deadline[0] = 0;
};

/* ------------------------------ grading ------------------------------ */

type Variant = 'starter' | 'solution';
interface Outcome {
  result?: GradeResult;
  /** The runtime itself failed (not an exercise verdict). */
  crash?: string;
  /** Wall time from "code starts" (packages loaded) to the end of the tests, like the app's execution timer. */
  runMs?: number;
}

let seq = 0;

async function gradeItem(ex: PythonExercise, variant: Variant): Promise<Outcome> {
  try {
    runtime ??= await boot();
    const { py, host } = runtime;
    await ensurePackages(packagesFor(py, ex));
    let startedAt = 0;
    const post = (m: WorkerResponse) => {
      if (m.type === 'started') startedAt = performance.now();
    };
    const payload = await execute(
      py,
      host,
      {
        type: 'grade',
        id: ++seq,
        code: variant === 'starter' ? ex.starter : ex.solution,
        files: ex.files ?? {},
        packages: ex.packages ?? [],
        tests: ex.tests.map((t) => ({ name: t.name, code: t.code })),
      },
      post,
    );
    return {
      result: buildGradeResult(ex.tests, { stdout: payload.stdout, error: payload.error, testResults: payload.tests }),
      runMs: startedAt ? performance.now() - startedAt : 0,
    };
  } catch (e) {
    runtime = null; // a fatal Pyodide error leaves the interpreter unusable: start a new one for the next exercise
    return { crash: e instanceof Error ? e.message : String(e) };
  }
}

function failedChecks(r: GradeResult): string {
  const bad = r.checks.filter((c) => !c.passed).map((c) => `[${c.name}] ${c.message ?? 'failed'}`);
  const err = r.error ? `error: ${r.error.split('\n').slice(0, 6).join(' | ')}` : '';
  return [err, ...bad].filter(Boolean).join('\n      ');
}

/* ------------------------------ driver ------------------------------ */

interface Failure {
  item: Item;
  variant: Variant | 'both';
  reason: string;
}

const label = (phase: number) => (phase === 0 ? 'file' : phase > PROJECT_BASE ? `proj${phase - PROJECT_BASE}` : `p${phase}`);
type Cell = { total: number; ok: number; fail: number };
const table = new Map<number, Cell>();
const cell = (phase: number): Cell => {
  let c = table.get(phase);
  if (!c) table.set(phase, (c = { total: 0, ok: 0, fail: 0 }));
  return c;
};

async function main() {
  const t0 = Date.now();
  if (npmPyodideVersion !== PYODIDE_VERSION) {
    throw new Error(`the pyodide npm package is ${npmPyodideVersion} but the app loads ${PYODIDE_VERSION}: keep them equal (package.json devDependency "pyodide")`);
  }
  startWatchdog();
  const all = exercisesFile ? collectFromFile(exercisesFile) : collect();
  const items = all.filter(
    (i) =>
      (onlyPhase === undefined || i.phase === onlyPhase) &&
      (!onlyKind || onlyKind === 'python') &&
      (!onlyId || i.ex.id === onlyId),
  );
  const failures: Failure[] = [];
  const timings: { id: string; ms: number }[] = [];

  const seen = new Set<string>();
  for (const i of all) {
    if (seen.has(i.ex.id)) failures.push({ item: i, variant: 'both', reason: `duplicate exercise id "${i.ex.id}"` });
    seen.add(i.ex.id);
  }

  console.log(`Pyodide ${PYODIDE_VERSION} from ${PYODIDE_BASE_URL} (cache: ${CACHE_DIR.slice(appDir.length + 1)})`);
  await ensureCore();
  console.log(`Validating ${items.length} Python exercise(s)${items.length !== all.length ? ` of ${all.length}` : ''}…`);

  let n = 0;
  for (const item of items) {
    n++;
    const ex = item.ex;
    const c = cell(item.phase);
    c.total++;
    let bad = false;
    if (fresh) runtime = null;
    arm(ex.id);
    for (const variant of ['starter', 'solution'] as const) {
      if (onlyVariant && onlyVariant !== variant) continue;
      const o = await gradeItem(ex, variant);
      if (o.crash) {
        bad = true;
        failures.push({ item, variant, reason: `runtime crashed: ${o.crash}` });
        continue;
      }
      const r = o.result!;
      if (o.runMs !== undefined) timings.push({ id: `${ex.id} (${variant})`, ms: o.runMs });
      if (variant === 'solution' && !(r.passed && r.score === 1)) {
        bad = true;
        failures.push({ item, variant, reason: `SOLUTION does not pass (score ${r.score}):\n      ${failedChecks(r)}` });
      }
      if (variant === 'starter' && (r.passed || r.score >= 1)) {
        bad = true;
        failures.push({ item, variant, reason: 'STARTER already passes every check (score 1): the exercise is solved before the learner does anything' });
      }
      if (o.runMs !== undefined && o.runMs > DEFAULT_GRADE_TIMEOUT_MS) {
        bad = true;
        failures.push({
          item,
          variant,
          reason: `took ${(o.runMs / 1000).toFixed(1)} s here; the app stops grading after ${DEFAULT_GRADE_TIMEOUT_MS / 1000} s (and learner laptops are slower)`,
        });
      }
    }
    disarm();
    if (bad) c.fail++;
    else c.ok++;
    if (verbose || bad) console.log(`  [${n}/${items.length}] ${bad ? 'FAIL' : 'ok  '} ${label(item.phase).padEnd(5)} python ${ex.id}`);
    else if (n % 25 === 0) console.log(`  … ${n}/${items.length}`);
  }

  /* ---- summary ---- */
  const rows = [...table.keys()].sort((a, b) => a - b);
  const pad = (s: string | number, w: number) => String(s).padStart(w);
  console.log('\nSummary (ok / failed, of total):');
  console.log(`  phase  ${pad('python', 16)}`);
  const grand: Cell = { total: 0, ok: 0, fail: 0 };
  for (const p of rows) {
    const x = table.get(p)!;
    grand.total += x.total;
    grand.ok += x.ok;
    grand.fail += x.fail;
    console.log(`  ${label(p).padEnd(6)} ${pad(`${x.ok}/${x.fail} of ${x.total}`, 16)}`);
  }
  console.log(`  ${'TOTAL'.padEnd(6)} ${pad(`${grand.ok}/${grand.fail} of ${grand.total}`, 16)}`);
  console.log('  (p1..p9 = curriculum exercises; projN = project autogrades, N = the phase they belong to)');

  const slow = timings.sort((a, b) => b.ms - a.ms).slice(0, 5);
  if (slow.length) {
    console.log(`\nSlowest runs (code start to end of tests; the app's limit is ${DEFAULT_GRADE_TIMEOUT_MS / 1000} s):`);
    for (const s of slow) console.log(`  ${(s.ms / 1000).toFixed(1).padStart(5)} s  ${s.id}`);
  }

  if (failures.length) {
    console.log(`\nFAILURES (${failures.length}):`);
    for (const f of failures) {
      console.log(`  ✗ ${f.item.ex.id} — python, ${label(f.item.phase)}, ${f.item.where}`);
      console.log(`      file: ${exercisesFile ? exercisesFile : fileOf(f.item.ex.id)}`);
      console.log(`      ${f.variant}: ${f.reason}`);
    }
  }
  const dl = downloaded ? `, ${downloaded} file(s) downloaded to the cache` : '';
  console.log(`\n${failures.length ? 'FAILED' : 'OK'} — ${grand.ok} ok, ${grand.fail} failed in ${((Date.now() - t0) / 1000).toFixed(1)} s${dl}`);
  process.exit(failures.length ? 1 : 0);
}

main().catch((e) => {
  console.error(e);
  process.exit(2);
});
