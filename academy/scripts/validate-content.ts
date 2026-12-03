/**
 * Content validation: proves that every graded exercise in the curriculum really works.
 *
 *   npx vite-node scripts/validate-content.ts [--phase 3] [--kind sql|cli|python] [--id some-exercise-id]
 *                                             [--only starter|solution] [--verbose]
 *
 * For every exercise (lesson blocks, module assignments, phase exams) and every project autograde:
 *   - the learner STARTER must NOT pass (score < 1), and
 *   - the reference SOLUTION must pass (score 1).
 *
 * SQL    graded with the real engine core (src/engines/sql/grader.ts `gradeSql`) on PGlite in Node.
 * CLI    createShell(fs, cwd), commands fed line by line exactly like CliWorkbench, then gradeCli.
 * Python run with the host `python3` using the semantics of src/engines/python/worker.ts: learner code and
 *        every test run in ONE namespace, in a temp dir holding the exercise files; a test passes if it raises nothing.
 *        Exercises that need packages the host does not have are skipped and listed.
 *
 * Exit code 1 when any exercise fails.
 */
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { phases, projects } from '../src/content';
import type { CliExercise, Exercise, PythonExercise, SqlExercise } from '../src/content/types';
import { createShell, gradeCli } from '../src/engines/cli';
import { createDb } from '../src/engines/sql/core';
import { gradeSql } from '../src/engines/sql/grader';
import type { GradeResult } from '../src/engines/types';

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
const verbose = argv.includes('--verbose');

/* ------------------------------ collecting exercises ------------------------------ */

interface Item {
  ex: Exercise;
  /** Phase number (1..9) or, for project autogrades, 100 + the project's phase. */
  phase: number;
  where: string;
  origin: 'lesson' | 'assignment' | 'exam' | 'project';
}

const PROJECT_BASE = 100;

function collect(): Item[] {
  const items: Item[] = [];
  for (const ph of phases) {
    for (const m of ph.modules) {
      for (const l of m.lessons) {
        for (const b of l.blocks) {
          if (b.type === 'exercise') items.push({ ex: b.exercise, phase: ph.number, where: `${m.id} / ${l.id}`, origin: 'lesson' });
        }
      }
      if (m.assignment?.exercise) items.push({ ex: m.assignment.exercise, phase: ph.number, where: `${m.id} / assignment`, origin: 'assignment' });
    }
    for (const e of ph.exam.exercises) items.push({ ex: e, phase: ph.number, where: `${ph.id} / exam`, origin: 'exam' });
  }
  for (const p of projects) {
    if (p.autograde) items.push({ ex: p.autograde, phase: PROJECT_BASE + p.phase, where: `project ${p.id}`, origin: 'project' });
  }
  return items;
}

/* ------------------------------ locating source files for failures ------------------------------ */

const scriptDir = dirname(fileURLToPath(import.meta.url));
const contentDir = resolve(scriptDir, '../src/content');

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
  return f ? f.file.slice(resolve(scriptDir, '..').length + 1) : '(source file not found)';
}

/* ------------------------------ grading per kind ------------------------------ */

type Variant = 'starter' | 'solution';
interface Outcome {
  /** undefined = could not be evaluated on this machine (skipped). */
  skipped?: string;
  result?: GradeResult;
  /** Exercise crashed the grader itself. */
  crash?: string;
}

function failedChecks(r: GradeResult): string {
  const bad = r.checks.filter((c) => !c.passed).map((c) => `[${c.name}] ${c.message ?? 'failed'}`);
  const err = r.error ? `error: ${r.error.split('\n').slice(0, 6).join(' | ')}` : '';
  return [err, ...bad].filter(Boolean).join('\n      ');
}

async function gradeSqlItem(ex: SqlExercise, variant: Variant): Promise<Outcome> {
  try {
    const sql = variant === 'starter' ? ex.starter : ex.solution;
    return { result: await gradeSql(ex, sql, () => createDb()) };
  } catch (e) {
    return { crash: e instanceof Error ? e.message : String(e) };
  }
}

/** Same as CliWorkbench: one command per non-empty line. */
const splitCommands = (text: string) => text.split('\n').filter((l) => l.length > 0);

function gradeCliItem(ex: CliExercise, variant: Variant): Outcome {
  try {
    const shell = createShell(ex.fs, ex.cwd);
    // The learner's starting state is an untouched shell: the starter text is not run.
    if (variant === 'solution') for (const line of splitCommands(ex.solution)) shell.exec(line);
    return { result: gradeCli(ex, shell) };
  } catch (e) {
    return { crash: e instanceof Error ? (e.stack ?? e.message) : String(e) };
  }
}

/* ---- Python ---- */

const RUNNER = `
import sys, os, json, traceback
spec = json.load(open(sys.argv[1]))
os.chdir(spec['cwd'])
sys.path.insert(0, spec['cwd'])
ns = {'__name__': '__main__'}
out = {'error': None, 'tests': []}
try:
    exec(compile(spec['code'], '<learner>', 'exec'), ns)
except SystemExit as e:
    if e.code not in (None, 0, ''):
        out['error'] = 'SystemExit: %r' % (e.code,)
except BaseException:
    out['error'] = traceback.format_exc()
if out['error'] is None:
    for t in spec['tests']:
        try:
            exec(compile(t['code'], '<test>', 'exec'), ns)
            out['tests'].append({'name': t['name'], 'passed': True})
        except SystemExit as e:
            out['tests'].append({'name': t['name'], 'passed': False, 'message': 'SystemExit %r' % (e.code,)})
        except BaseException:
            out['tests'].append({'name': t['name'], 'passed': False, 'message': traceback.format_exc().strip().splitlines()[-1]})
sys.stdout.flush()
with open(spec['result'], 'w') as f:
    json.dump(out, f)
`;

let pyTmp: string | null = null;
const importable = new Map<string, boolean>();
function canImport(mod: string): boolean {
  const known = importable.get(mod);
  if (known !== undefined) return known;
  const ok = spawnSync('python3', ['-c', `import importlib.util,sys;sys.exit(0 if importlib.util.find_spec(${JSON.stringify(mod)}) else 1)`]).status === 0;
  importable.set(mod, ok);
  return ok;
}
/** Pyodide package names whose import name differs. */
const IMPORT_NAME: Record<string, string> = { 'scikit-learn': 'sklearn', pyyaml: 'yaml', 'beautifulsoup4': 'bs4', pillow: 'PIL' };

function gradePythonItem(ex: PythonExercise, variant: Variant): Outcome {
  for (const pkg of ex.packages ?? []) {
    const mod = IMPORT_NAME[pkg.toLowerCase()] ?? pkg.toLowerCase().replace(/-/g, '_');
    if (!canImport(mod)) return { skipped: `package "${pkg}" is not installed on this host` };
  }
  pyTmp ??= mkdtempSync(join(tmpdir(), 'academy-py-'));
  const dir = mkdtempSync(join(pyTmp, 'ex-'));
  try {
    const work = join(dir, 'home');
    mkdirSync(work, { recursive: true });
    for (const [p, content] of Object.entries(ex.files ?? {})) {
      const rel = p.replace(/^\/home\/pyodide\//, '').replace(/^\/+/, '');
      const full = join(work, rel);
      mkdirSync(dirname(full), { recursive: true });
      writeFileSync(full, content);
    }
    const specPath = join(dir, 'spec.json');
    const resultPath = join(dir, 'result.json');
    writeFileSync(join(dir, 'runner.py'), RUNNER);
    writeFileSync(
      specPath,
      JSON.stringify({
        cwd: work,
        code: variant === 'starter' ? ex.starter : ex.solution,
        tests: ex.tests.map((t) => ({ name: t.name, code: t.code })),
        result: resultPath,
      }),
    );
    const run = spawnSync('python3', [join(dir, 'runner.py'), specPath], {
      cwd: work,
      encoding: 'utf8',
      timeout: 60_000,
      input: '', // input() hits EOF, as in the browser
      maxBuffer: 20 * 1024 * 1024,
    });
    if (run.error) return { crash: `python3 did not finish: ${run.error.message}` };
    let parsed: { error: string | null; tests: { name: string; passed: boolean; message?: string }[] };
    try {
      parsed = JSON.parse(readFileSync(resultPath, 'utf8'));
    } catch {
      return { crash: `python3 produced no result (exit ${run.status}): ${(run.stderr || '').trim().split('\n').slice(-4).join(' | ')}` };
    }
    // A missing third-party module on the host is not an exercise bug.
    const miss = parsed.error ? /ModuleNotFoundError: No module named '([^']+)'/.exec(parsed.error) : null;
    if (miss && !['__main__'].includes(miss[1]) && !(ex.files && Object.keys(ex.files).some((f) => f.endsWith(`${miss[1]}.py`)))) {
      return { skipped: `host lacks Python module "${miss[1]}"` };
    }
    const checks = ex.tests.map((t, i) => {
      const r = parsed.tests[i];
      const weight = typeof t.weight === 'number' && t.weight > 0 ? t.weight : 1;
      if (!r) return { name: t.name, passed: false, weight, message: parsed.error ? 'not run (learner code failed)' : 'did not run' };
      return { name: t.name, passed: r.passed, weight, message: r.message };
    });
    const total = checks.reduce((s, c) => s + c.weight, 0);
    const got = checks.reduce((s, c) => s + (c.passed ? c.weight : 0), 0);
    const all = checks.length > 0 && checks.every((c) => c.passed);
    const result: GradeResult = {
      score: all ? 1 : Math.min(got / (total || 1), 0.9999),
      passed: all && !parsed.error,
      checks,
      ...(parsed.error ? { error: parsed.error.trim().split('\n').slice(-6).join('\n') } : {}),
    };
    return { result };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/* ------------------------------ driver ------------------------------ */

interface Failure {
  item: Item;
  variant: Variant;
  reason: string;
}

const label = (phase: number) => (phase > PROJECT_BASE ? `proj${phase - PROJECT_BASE}` : `p${phase}`);
const kinds = ['sql', 'cli', 'python'] as const;
type Cell = { total: number; ok: number; fail: number; skip: number };
const table = new Map<string, Cell>();
const cell = (phase: number, kind: string): Cell => {
  const key = `${phase}|${kind}`;
  let c = table.get(key);
  if (!c) table.set(key, (c = { total: 0, ok: 0, fail: 0, skip: 0 }));
  return c;
};

async function main() {
  const t0 = Date.now();
  const all = collect();
  const items = all.filter(
    (i) => (onlyPhase === undefined || i.phase === onlyPhase) && (!onlyKind || i.ex.kind === onlyKind) && (!onlyId || i.ex.id === onlyId),
  );
  const failures: Failure[] = [];
  const skipped: { item: Item; reason: string }[] = [];

  // Duplicate ids would make a failure ambiguous.
  const seen = new Set<string>();
  for (const i of all) {
    if (seen.has(i.ex.id)) failures.push({ item: i, variant: 'solution', reason: `duplicate exercise id "${i.ex.id}"` });
    seen.add(i.ex.id);
  }

  console.log(`Validating ${items.length} exercise(s)${items.length !== all.length ? ` of ${all.length}` : ''}…`);
  let n = 0;
  for (const item of items) {
    n++;
    const ex = item.ex;
    const c = cell(item.phase, ex.kind);
    c.total++;
    let bad = false;
    let wasSkipped = false;
    for (const variant of ['starter', 'solution'] as const) {
      if (onlyVariant && onlyVariant !== variant) continue;
      let o: Outcome;
      if (ex.kind === 'sql') o = await gradeSqlItem(ex, variant);
      else if (ex.kind === 'cli') o = gradeCliItem(ex, variant);
      else o = gradePythonItem(ex, variant);

      if (o.skipped) {
        if (!wasSkipped) skipped.push({ item, reason: o.skipped });
        wasSkipped = true;
        break;
      }
      if (o.crash) {
        bad = true;
        failures.push({ item, variant, reason: `grader crashed: ${o.crash}` });
        continue;
      }
      const r = o.result!;
      if (variant === 'solution' && !(r.passed && r.score === 1)) {
        bad = true;
        failures.push({ item, variant, reason: `SOLUTION does not pass (score ${r.score}):\n      ${failedChecks(r)}` });
      }
      if (variant === 'starter' && (r.passed || r.score >= 1)) {
        bad = true;
        failures.push({ item, variant, reason: 'STARTER already passes every check (score 1): the exercise is solved before the learner does anything' });
      }
    }
    if (wasSkipped) c.skip++;
    else if (bad) c.fail++;
    else c.ok++;
    if (verbose || bad) console.log(`  [${n}/${items.length}] ${bad ? 'FAIL' : wasSkipped ? 'skip' : 'ok  '} ${label(item.phase).padEnd(5)} ${ex.kind.padEnd(6)} ${ex.id}`);
    else if (n % 25 === 0) console.log(`  … ${n}/${items.length}`);
  }
  if (pyTmp) rmSync(pyTmp, { recursive: true, force: true });

  /* ---- summary ---- */
  const rows = [...new Set([...table.keys()].map((k) => Number(k.split('|')[0])))].sort((a, b) => a - b);
  const pad = (s: string | number, w: number) => String(s).padStart(w);
  console.log('\nSummary (ok / failed / skipped, of total):');
  console.log(`  phase  ${kinds.map((k) => k.padStart(16)).join('')}${'all'.padStart(16)}`);
  const totals: Record<string, Cell> = {};
  const line = (label: string, get: (k: string) => Cell | undefined) => {
    let tot: Cell = { total: 0, ok: 0, fail: 0, skip: 0 };
    const cols = kinds.map((k) => {
      const x = get(k);
      if (!x) return pad('-', 16);
      tot = { total: tot.total + x.total, ok: tot.ok + x.ok, fail: tot.fail + x.fail, skip: tot.skip + x.skip };
      const t = (totals[k] ??= { total: 0, ok: 0, fail: 0, skip: 0 });
      t.total += x.total;
      t.ok += x.ok;
      t.fail += x.fail;
      t.skip += x.skip;
      return pad(`${x.ok}/${x.fail}/${x.skip} of ${x.total}`, 16);
    });
    console.log(`  ${label.padEnd(6)} ${cols.join('')}${pad(`${tot.ok}/${tot.fail}/${tot.skip} of ${tot.total}`, 16)}`);
    return tot;
  };
  for (const p of rows) line(label(p), (k) => table.get(`${p}|${k}`));
  const grand = { total: 0, ok: 0, fail: 0, skip: 0 };
  for (const k of kinds) {
    const t = totals[k];
    if (t) {
      grand.total += t.total;
      grand.ok += t.ok;
      grand.fail += t.fail;
      grand.skip += t.skip;
    }
  }
  console.log(`  ${'TOTAL'.padEnd(6)} ${kinds.map((k) => pad(totals[k] ? `${totals[k].ok}/${totals[k].fail}/${totals[k].skip} of ${totals[k].total}` : '-', 16)).join('')}${pad(`${grand.ok}/${grand.fail}/${grand.skip} of ${grand.total}`, 16)}`);
  console.log('  (p1..p9 = curriculum exercises; projN = project autogrades, N = the phase they belong to)');

  if (skipped.length) {
    console.log(`\nSkipped (${skipped.length}):`);
    for (const s of skipped) console.log(`  ${s.item.ex.id} (p${s.item.phase}, ${fileOf(s.item.ex.id)}): ${s.reason}`);
  }

  if (failures.length) {
    console.log(`\nFAILURES (${failures.length}):`);
    for (const f of failures) {
      console.log(`  ✗ ${f.item.ex.id} — ${f.item.ex.kind}, ${label(f.item.phase)}, ${f.item.where}`);
      console.log(`      file: ${fileOf(f.item.ex.id)}`);
      console.log(`      ${f.variant}: ${f.reason}`);
    }
  }
  console.log(`\n${failures.length ? 'FAILED' : 'OK'} — ${grand.ok} ok, ${grand.fail} failed, ${grand.skip} skipped in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  process.exit(failures.length ? 1 : 0);
}

main().catch((e) => {
  console.error(e);
  process.exit(2);
});
