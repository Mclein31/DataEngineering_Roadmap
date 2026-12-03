/**
 * Host-independent core of the Python engine: everything the Web Worker does once Pyodide is loaded.
 * worker.ts wires it to postMessage in the browser; scripts/validate-pyodide.ts calls it from Node, so the validator grades
 * with exactly the code the app runs (no DOM, no `self`; output goes through the injected `post`).
 */
import { ASYNC_REWRITE_PY } from './asyncRewrite';
import {
  HOME_DIR,
  MAX_FILE_BYTES,
  MICROPIP_ALLOW,
  appendCapped,
  friendlyError,
  isCleanExit,
  isTextContent,
  normalizePackageName,
  normalizeVirtualPath,
  partitionPackages,
  testFailureMessage,
  unavailablePackageMessage,
} from './helpers';
import type { ExecPayload, TestOutcome, TestSpec, WorkerRequest, WorkerResponse } from './protocol';

/* Minimal slice of the Pyodide API we use. */
export interface PyProxy {
  get(key: string): any; // eslint-disable-line @typescript-eslint/no-explicit-any
  set(key: string, value: unknown): void;
  destroy(): void;
  (...args: unknown[]): unknown;
}
export interface Fs {
  mkdirTree(path: string): void;
  writeFile(path: string, data: string): void;
  readFile(path: string): Uint8Array;
  readdir(path: string): string[];
  stat(path: string): { mode: number; size: number };
  isDir(mode: number): boolean;
}
export interface PyodideAPI {
  FS: Fs;
  globals: PyProxy;
  loadedPackages: Record<string, string>;
  loadPackage(names: string | string[], opts?: { messageCallback?: (m: string) => void; errorCallback?: (m: string) => void }): Promise<unknown>;
  loadPackagesFromImports(code: string, opts?: { messageCallback?: (m: string) => void; errorCallback?: (m: string) => void }): Promise<void>;
  pyimport(name: string): { install(req: string[]): Promise<void> };
  runPython(code: string, opts?: { globals?: PyProxy; filename?: string }): unknown;
  runPythonAsync(code: string, opts?: { globals?: PyProxy; filename?: string }): Promise<unknown>;
  setStdout(o: { write: (b: Uint8Array) => number }): void;
  setStderr(o: { write: (b: Uint8Array) => number }): void;
  setStdin(o: { stdin: () => string | null | undefined }): void;
}

/** Python helpers kept in a private namespace the learner's globals cannot see. */
export const HOST_SETUP = `
import os, sys, shutil
HOME = ${JSON.stringify(HOME_DIR)}
_baseline = set(sys.modules)
_path0 = list(sys.path)

def _drop_http():
    for n in [n for n in sys.modules if n == 'pyodide.http' or n.startswith('pyodide.http.')]:
        sys.modules.pop(n, None)
    pkg = sys.modules.get('pyodide')
    if pkg is not None and hasattr(pkg, 'http'):
        try: delattr(pkg, 'http')
        except Exception: pass

def prepare_run():
    os.makedirs(HOME, exist_ok=True)
    os.chdir(HOME)
    for name in os.listdir(HOME):
        p = os.path.join(HOME, name)
        if os.path.isdir(p) and not os.path.islink(p):
            shutil.rmtree(p, ignore_errors=True)
        else:
            try: os.remove(p)
            except OSError: pass
    sys.path[:] = _path0
    _drop_http()

def cleanup():
    try: os.chdir(HOME)
    except OSError: pass
    sys.path[:] = _path0
    for n in list(sys.modules):
        if n in _baseline: continue
        f = getattr(sys.modules.get(n), '__file__', None) or ''
        if f.startswith(HOME) or n == 'micropip' or n.startswith('micropip.'):
            sys.modules.pop(n, None)
    _drop_http()

def drop(ns):
    ns.clear()
${ASYNC_REWRITE_PY}
# Runs learner / test code. SystemExit and KeyboardInterrupt are returned as a traceback string instead of raised: asyncio
# re-raises them out of the event loop callback, which would surface as an uncaught JS error (it crashes the worker in the
# browser and the process in Node) instead of a normal failed test / "program exited" result.
async def run_code(code, ns, filename):
    import traceback
    from pyodide.code import eval_code_async
    try:
        await eval_code_async(rewrite_async(code), ns, return_mode='none', filename=filename)
    except (SystemExit, KeyboardInterrupt):
        return traceback.format_exc()
    return None
`;


/** Create the host namespace (helpers the learner's globals cannot see) and make `input()` hit EOF instead of blocking. */
export function initHost(py: PyodideAPI): PyProxy {
  const host = py.globals.get('dict')() as PyProxy;
  py.runPython(HOST_SETUP, { globals: host });
  py.setStdin({ stdin: () => null });
  return host;
}

export type Post = (m: WorkerResponse) => void;

/* ------------------------------ network guard ------------------------------ */

const NET_GLOBALS = ['fetch', 'XMLHttpRequest', 'WebSocket', 'EventSource'] as const;
const NET_MESSAGE =
  'Network access is disabled in exercises. Use the files provided with the exercise instead.';

export function blockNetwork(): () => void {
  const g = globalThis as unknown as Record<string, unknown>;
  const saved = new Map<string, unknown>();
  for (const name of NET_GLOBALS) {
    saved.set(name, g[name]);
    g[name] = function blocked() {
      throw new Error(NET_MESSAGE);
    };
  }
  return () => {
    for (const [name, value] of saved) g[name] = value;
  };
}

/* ------------------------------ helpers ------------------------------ */

export function errText(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

function writeFiles(py: PyodideAPI, files: Record<string, string>): string | undefined {
  for (const [rawPath, content] of Object.entries(files)) {
    const rel = normalizeVirtualPath(rawPath);
    if (!rel) return `Invalid file path in the exercise: "${rawPath}".`;
    const full = `${HOME_DIR}/${rel}`;
    const dir = full.slice(0, full.lastIndexOf('/'));
    py.FS.mkdirTree(dir);
    py.FS.writeFile(full, content);
  }
  return undefined;
}

async function loadPackages(py: PyodideAPI, packages: string[], codes: string[]): Promise<string | undefined> {
  const plan = partitionPackages(packages, MICROPIP_ALLOW);
  if (plan.invalid.length) return `Invalid package name: "${plan.invalid[0]}".`;
  const errors: string[] = [];
  const quiet = { messageCallback: () => {}, errorCallback: (m: string) => errors.push(m) };

  if (plan.load.length) {
    await py.loadPackage(plan.load, quiet);
    const loaded = new Set(Object.keys(py.loadedPackages).map(normalizePackageName));
    const missing = plan.load.find((n) => !loaded.has(normalizePackageName(n)));
    if (missing) return unavailablePackageMessage(missing);
  }
  if (plan.micropip.length) {
    await py.loadPackage('micropip', quiet);
    const mp = py.pyimport('micropip');
    try {
      await mp.install(plan.micropip);
    } catch (e) {
      return `Could not install ${plan.micropip.join(', ')}: ${errText(e).split('\n').pop()}`;
    }
  }
  // Packages the code imports that ship with Pyodide (e.g. `import pandas`) are loaded on demand.
  for (const code of codes) {
    try {
      await py.loadPackagesFromImports(code, quiet);
    } catch {
      /* unknown imports surface later as ModuleNotFoundError with a hint */
    }
  }
  return undefined;
}

function collectChangedFiles(py: PyodideAPI, original: Record<string, string>): Record<string, string> {
  const before = new Map<string, string>();
  for (const [p, c] of Object.entries(original)) {
    const rel = normalizeVirtualPath(p);
    if (rel) before.set(rel, c);
  }
  const out: Record<string, string> = {};
  const decoder = new TextDecoder();
  const walk = (dir: string, rel: string) => {
    for (const name of py.FS.readdir(dir)) {
      if (name === '.' || name === '..' || name === '__pycache__') continue;
      const full = `${dir}/${name}`;
      const r = rel ? `${rel}/${name}` : name;
      let st;
      try {
        st = py.FS.stat(full);
      } catch {
        continue;
      }
      if (py.FS.isDir(st.mode)) {
        walk(full, r);
      } else if (st.size <= MAX_FILE_BYTES && !name.endsWith('.pyc')) {
        const bytes = py.FS.readFile(full);
        if (!isTextContent(bytes)) continue;
        const text = decoder.decode(bytes);
        if (before.get(r) !== text) out[r] = text;
      }
    }
  };
  walk(HOME_DIR, '');
  return out;
}

/* ------------------------------ execution ------------------------------ */

/**
 * Run learner or test code in `ns` (top-level `await` allowed; module-level asyncio.run(x) becomes `await x`, see asyncRewrite.ts).
 * Resolves with a traceback string when the code ended with sys.exit(), undefined when it finished; rejects on any other error.
 */
async function runCode(host: PyProxy, ns: PyProxy, code: string, filename: string): Promise<string | undefined> {
  const out = await (host.get('run_code') as PyProxy)(code, ns, filename);
  return typeof out === 'string' ? out : undefined;
}

export async function execute(
  py: PyodideAPI,
  host: PyProxy,
  req: Extract<WorkerRequest, { type: 'run' | 'grade' }>,
  post: Post,
): Promise<ExecPayload> {
  const tests: TestSpec[] = req.type === 'grade' ? req.tests : [];
  let stdout = '';
  let stderr = '';
  let capture = true;
  const outDecoder = new TextDecoder();
  const errDecoder = new TextDecoder();

  (host.get('prepare_run') as PyProxy)();
  const badFile = writeFiles(py, req.files);
  if (badFile) return { stdout, stderr, error: badFile, files: {} };

  const pkgError = await loadPackages(py, req.packages, [req.code, ...tests.map((t) => t.code)]);
  if (pkgError) return { stdout, stderr, error: pkgError, files: {} };

  py.setStdout({
    write: (b) => {
      const s = outDecoder.decode(b, { stream: true });
      if (capture && s) {
        const next = appendCapped(stdout, s);
        if (next !== stdout) post({ type: 'stdout', id: req.id, chunk: next.slice(stdout.length) });
        stdout = next;
      }
      return b.length;
    },
  });
  py.setStderr({
    write: (b) => {
      const s = errDecoder.decode(b, { stream: true });
      if (capture && s) {
        const next = appendCapped(stderr, s);
        if (next !== stderr) post({ type: 'stderr', id: req.id, chunk: next.slice(stderr.length) });
        stderr = next;
      }
      return b.length;
    },
  });

  post({ type: 'started', id: req.id });

  const ns = py.globals.get('dict')() as PyProxy; // fresh globals every run: no state leaks between runs
  ns.set('__name__', '__main__');
  const unblock = blockNetwork();
  let error: string | undefined;
  let testResults: TestOutcome[] | undefined;
  let files: Record<string, string> = {};
  try {
    try {
      const exited = await runCode(host, ns, req.code, '<learner>');
      if (exited && !isCleanExit(exited)) error = friendlyError(exited, req.code);
    } catch (e) {
      error = friendlyError(errText(e), req.code);
    }
    capture = false; // test code output is not shown to the learner
    if (req.type === 'grade' && !error) {
      testResults = [];
      for (const t of tests) {
        try {
          const exited = await runCode(host, ns, t.code, '<test>');
          testResults.push(exited ? { name: t.name, passed: false, message: testFailureMessage(exited) } : { name: t.name, passed: true });
        } catch (e) {
          testResults.push({ name: t.name, passed: false, message: testFailureMessage(errText(e)) });
        }
      }
    }
    if (req.type === 'run') files = collectChangedFiles(py, req.files);
  } finally {
    unblock();
    try {
      (host.get('drop') as PyProxy)(ns);
      ns.destroy();
    } catch {
      /* already gone */
    }
    try {
      (host.get('cleanup') as PyProxy)();
    } catch {
      /* best effort */
    }
  }
  return { stdout, stderr, error, files, tests: testResults };
}

