/// Module Web Worker that hosts Pyodide. Created by index.ts; never imported directly.
import {
  HOME_DIR,
  MAX_FILE_BYTES,
  MICROPIP_ALLOW,
  PYODIDE_BASE_URL,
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
import { isWorkerRequest } from './protocol';
import type { ExecPayload, TestOutcome, TestSpec, WorkerRequest, WorkerResponse } from './protocol';

/* Minimal slice of the Pyodide API we use. */
interface PyProxy {
  get(key: string): any; // eslint-disable-line @typescript-eslint/no-explicit-any
  set(key: string, value: unknown): void;
  destroy(): void;
  (...args: unknown[]): unknown;
}
interface Fs {
  mkdirTree(path: string): void;
  writeFile(path: string, data: string): void;
  readFile(path: string): Uint8Array;
  readdir(path: string): string[];
  stat(path: string): { mode: number; size: number };
  isDir(mode: number): boolean;
}
interface PyodideAPI {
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

const post = (m: WorkerResponse) => (self as unknown as Worker).postMessage(m);

/** Python helpers kept in a private namespace the learner's globals cannot see. */
const HOST_SETUP = `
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
`;

let pyodidePromise: Promise<{ py: PyodideAPI; host: PyProxy }> | null = null;

function getPyodide(): Promise<{ py: PyodideAPI; host: PyProxy }> {
  if (!pyodidePromise) {
    pyodidePromise = (async () => {
      const mod = (await import(/* @vite-ignore */ `${PYODIDE_BASE_URL}pyodide.mjs`)) as {
        loadPyodide(o: { indexURL: string }): Promise<PyodideAPI>;
      };
      const py = await mod.loadPyodide({ indexURL: PYODIDE_BASE_URL });
      const host = py.globals.get('dict')() as PyProxy;
      py.runPython(HOST_SETUP, { globals: host });
      py.setStdin({ stdin: () => null }); // input() hits EOF instead of a blocking prompt
      return { py, host };
    })();
    pyodidePromise.catch(() => {
      pyodidePromise = null; // allow a retry after a failed (e.g. offline) load
    });
  }
  return pyodidePromise;
}

/* ------------------------------ network guard ------------------------------ */

const NET_GLOBALS = ['fetch', 'XMLHttpRequest', 'WebSocket', 'EventSource'] as const;
const NET_MESSAGE =
  'Network access is disabled in exercises. Use the files provided with the exercise instead.';

function blockNetwork(): () => void {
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

function errText(e: unknown): string {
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

async function execute(req: Extract<WorkerRequest, { type: 'run' | 'grade' }>): Promise<ExecPayload> {
  const { py, host } = await getPyodide();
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
      await py.runPythonAsync(req.code, { globals: ns, filename: '<learner>' });
    } catch (e) {
      const tb = errText(e);
      if (!isCleanExit(tb)) error = friendlyError(tb, req.code);
    }
    capture = false; // test code output is not shown to the learner
    if (req.type === 'grade' && !error) {
      testResults = [];
      for (const t of tests) {
        try {
          await py.runPythonAsync(t.code, { globals: ns, filename: '<test>' });
          testResults.push({ name: t.name, passed: true });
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

self.onmessage = async (ev: MessageEvent<unknown>) => {
  const req = ev.data;
  if (!isWorkerRequest(req)) return;
  if (req.type === 'init') {
    try {
      await getPyodide();
      post({ type: 'ready' });
    } catch (e) {
      post({ type: 'init-error', message: errText(e) });
    }
    return;
  }
  try {
    post({ type: 'result', id: req.id, payload: await execute(req) });
  } catch (e) {
    post({ type: 'fatal', id: req.id, message: errText(e) });
  }
};
