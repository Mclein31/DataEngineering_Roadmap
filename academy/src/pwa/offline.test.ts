import { describe, expect, it } from 'vitest';
import swSource from '../../public/sw.js?raw';
import mermaidSource from '../lib/mermaid.ts?raw';
import type { PythonExercise } from '../content/types';
import {
  CACHE_NAMES,
  MERMAID_ENTRY_URL,
  PYODIDE_CORE_FILES,
  appRootsFromDocument,
  cacheNameFor,
  checkStorage,
  collectPythonExercises,
  downloadOffline,
  formatBytes,
  importedModules,
  packageClosure,
  packageUrls,
  planOffline,
  removeOffline,
  requiredPythonPackages,
  scanReferences,
  verifyOffline,
  type OfflineEnv,
  type OfflinePlan,
} from './offline';
import { PYODIDE_BASE_URL } from '../engines/python/helpers';

const BASE = 'https://learn.example/academy/';

const LOCK = {
  packages: {
    numpy: { file_name: 'numpy-2.0.2-cp312.whl', depends: [], imports: ['numpy'] },
    pandas: { file_name: 'pandas-2.2.3-cp312.whl', depends: ['numpy', 'python-dateutil', 'pytz'], imports: ['pandas'] },
    'python-dateutil': { file_name: 'python_dateutil-2.9.0.whl', depends: ['six'], imports: ['dateutil'] },
    pytz: { file_name: 'pytz-2024.1.whl', depends: [], imports: ['pytz'] },
    six: { file_name: 'six-1.16.0.whl', depends: [], imports: ['six'] },
    sqlite3: { file_name: 'sqlite3-1.0.whl', depends: [], imports: ['sqlite3'] },
  },
};

function py(over: Partial<PythonExercise>): PythonExercise {
  return {
    id: 'x',
    kind: 'python',
    title: 't',
    prompt: '',
    starter: '',
    hints: [],
    solution: '',
    solutionExplanation: '',
    difficulty: 'beginner',
    tests: [],
    ...over,
  };
}

/* ------------------------------ in-memory Cache Storage ------------------------------ */

class FakeCache {
  entries = new Map<string, Response>();
  async match(req: string | { url: string }) {
    const hit = this.entries.get(typeof req === 'string' ? req : req.url);
    return hit ? hit.clone() : undefined;
  }
  async put(req: string | { url: string }, res: Response) {
    this.entries.set(typeof req === 'string' ? req : req.url, res);
  }
  async delete(req: string | { url: string }) {
    return this.entries.delete(typeof req === 'string' ? req : req.url);
  }
  async keys() {
    return [...this.entries.keys()].map((url) => ({ url }) as Request);
  }
}

class FakeCacheStorage {
  stores = new Map<string, FakeCache>();
  async has(name: string) {
    return this.stores.has(name);
  }
  async open(name: string) {
    if (!this.stores.has(name)) this.stores.set(name, new FakeCache());
    return this.stores.get(name)!;
  }
  async delete(name: string) {
    return this.stores.delete(name);
  }
}

function makeEnv(files: Record<string, string>, failures: Record<string, number> = {}) {
  const storage = new FakeCacheStorage();
  const calls: string[] = [];
  const left = { ...failures };
  const env: OfflineEnv = {
    baseUrl: BASE,
    caches: storage as unknown as CacheStorage,
    fetch: (async (input: RequestInfo | URL) => {
      const url = String(input);
      calls.push(url);
      if ((left[url] ?? 0) > 0) {
        left[url] -= 1;
        throw new TypeError('network down');
      }
      if (!(url in files)) return new Response('missing', { status: 404 });
      const res = new Response(files[url], { status: 200 });
      Object.defineProperty(res, 'type', { value: 'basic' });
      return res;
    }) as typeof fetch,
  };
  return { env, storage, calls };
}

function planFor(urls: Record<string, string>, entry = `${BASE}assets/index-AAA.js`): OfflinePlan {
  const items = Object.entries(urls).map(([url, body]) => ({
    url,
    kind: 'app' as const,
    cache: cacheNameFor(url, BASE),
    bytes: body.length,
  }));
  const totalBytes = items.reduce((n, i) => n + i.bytes, 0);
  return { items, packages: ['numpy'], entry, totalBytes, remainingBytes: totalBytes, remainingFiles: items.length, storageBytes: totalBytes, approximate: false };
}

const noWait = { sleep: async () => {} };

/* ------------------------------ tests ------------------------------ */

describe('cache names stay in step with their owners', () => {
  it('matches the cache names used by public/sw.js', () => {
    for (const name of Object.values(CACHE_NAMES)) {
      expect(swSource, name).toContain(`'${name}'`);
    }
  });
  it('keeps the offline cache in the worker allow-list so updates do not delete it', () => {
    expect(swSource).toMatch(/ACTIVE_CACHES = new Set\(\[[^\]]*OFFLINE_CACHE/);
  });
  it('plans the same Mermaid build that src/lib/mermaid.ts imports', () => {
    expect(mermaidSource).toContain(MERMAID_ENTRY_URL);
  });
  it('routes URLs to the caches the worker uses', () => {
    expect(cacheNameFor(`${PYODIDE_BASE_URL}pyodide.asm.wasm`, BASE)).toBe(CACHE_NAMES.pyodide);
    expect(cacheNameFor(MERMAID_ENTRY_URL, BASE)).toBe(CACHE_NAMES.mermaid);
    expect(cacheNameFor(`${BASE}assets/a-1.js`, BASE)).toBe(CACHE_NAMES.assets);
    expect(cacheNameFor(`${BASE}index.html`, BASE)).toBe(CACHE_NAMES.shell);
  });
});

describe('scanReferences', () => {
  it('finds relative imports, preload lists and new URL assets in JS', () => {
    const js = `import{a}from"./chunk-AB.js";const m=["./Page-X1.js","../up.mjs","assets/ignored.js"];
      new URL(""+new URL("worker-Q9.js",import.meta.url),import.meta.url); const w=new URL('pglite-Z.wasm', import.meta.url);
      fetch("https://cdn.example/x.js"); const s="data:text/javascript,1";`;
    const refs = scanReferences(js, `${BASE}assets/index-A.js`);
    expect(refs).toEqual(
      expect.arrayContaining([`${BASE}assets/chunk-AB.js`, `${BASE}assets/Page-X1.js`, `${BASE}up.mjs`, `${BASE}assets/worker-Q9.js`, `${BASE}assets/pglite-Z.wasm`]),
    );
    expect(refs.some((r) => r.includes('cdn.example') || r.includes('ignored'))).toBe(false);
  });
  it('finds fonts and images in CSS but not data URIs', () => {
    const css = `@font-face{src:url(./f-1.woff2) format("woff2"),url('f-2.woff')} .a{background:url(data:image/png;base64,AAA)} .b{background:url("../i/x.svg")}`;
    expect(scanReferences(css, `${BASE}assets/index-A.css`).sort()).toEqual([`${BASE}assets/f-1.woff2`, `${BASE}assets/f-2.woff`, `${BASE}i/x.svg`].sort());
  });
  it('resolves Mermaid chunk imports against the file that imports them', () => {
    const refs = scanReferences('import{a}from"./chunk-1.mjs";import("./chunks/mermaid.esm.min/d-2.mjs")', MERMAID_ENTRY_URL);
    expect(refs).toContain(MERMAID_ENTRY_URL.replace('mermaid.esm.min.mjs', 'chunk-1.mjs'));
    expect(refs).toContain(MERMAID_ENTRY_URL.replace('mermaid.esm.min.mjs', 'chunks/mermaid.esm.min/d-2.mjs'));
  });
});

describe('Python packages from content', () => {
  it('reads top-level imports', () => {
    expect(importedModules('import os, numpy as np\nfrom pandas.core import x\n  import a.b.c  # note\nx = "import hidden"').sort()).toEqual(
      ['a', 'numpy', 'os', 'pandas'],
    );
  });
  it('combines declared packages with imports found in starter, solution and tests', () => {
    const { packages, unknown } = requiredPythonPackages(
      [
        py({ packages: ['pandas', 'nothere'] }),
        py({ solution: 'import sqlite3' }),
        py({ tests: [{ name: 'a', code: 'import pytz' }] }),
        py({ starter: 'import csv, json' }),
      ],
      LOCK,
    );
    expect(packages).toEqual(['pandas', 'pytz', 'sqlite3']);
    expect(unknown).toEqual(['nothere']);
  });
  it('adds dependencies transitively and builds wheel URLs', () => {
    const all = packageClosure(LOCK, ['pandas']);
    expect(all).toEqual(['numpy', 'pandas', 'python-dateutil', 'pytz', 'six']);
    expect(packageUrls(LOCK, ['six'])).toEqual([`${PYODIDE_BASE_URL}six-1.16.0.whl`]);
    expect(PYODIDE_CORE_FILES).toContain('pyodide-lock.json');
  });
  it('collects exercises from lessons, assignments, exams and project autograders', () => {
    const e = (id: string) => py({ id });
    const phases = [
      {
        modules: [
          { lessons: [{ blocks: [{ type: 'text' }, { type: 'exercise', exercise: e('a') }] }], assignment: { exercise: e('b') } },
        ],
        exam: { exercises: [e('c'), { ...e('sql'), kind: 'sql' }] },
      },
    ] as never;
    const ids = collectPythonExercises(phases, [{ autograde: e('d') }] as never).map((x) => x.id);
    expect(ids).toEqual(['a', 'b', 'c', 'd']);
  });
});

describe('appRootsFromDocument', () => {
  it('reads the entry script, styles, preloads and manifest from the running page', () => {
    const doc = document.implementation.createHTMLDocument('x');
    doc.head.innerHTML = `<link rel="manifest" href="./manifest.webmanifest"><link rel="icon" href="./icons/icon.svg">
      <script type="module" crossorigin src="./assets/index-A.js"></script><link rel="stylesheet" href="./assets/index-A.css">
      <link rel="modulepreload" href="./assets/vendor-B.js"><link rel="preconnect" href="https://fonts.example"><script>1</script>`;
    const { entry, roots } = appRootsFromDocument(doc, BASE);
    expect(entry).toBe(`${BASE}assets/index-A.js`);
    expect(roots).toEqual(
      expect.arrayContaining([`${BASE}index.html`, `${BASE}assets/index-A.css`, `${BASE}assets/vendor-B.js`, `${BASE}manifest.webmanifest`, `${BASE}icons/icon.svg`]),
    );
    expect(roots.some((r) => r.includes('fonts.example'))).toBe(false);
  });
});

describe('download, verify, remove', () => {
  const files = {
    [`${BASE}index.html`]: '<html>',
    [`${BASE}assets/index-AAA.js`]: 'console.log(1)',
    [`${PYODIDE_BASE_URL}pyodide.asm.wasm`]: 'wasm-bytes',
  };

  it('stores every file, writes a manifest, and the verified state follows Cache Storage', async () => {
    const { env, storage } = makeEnv(files);
    const plan = planFor(files);
    const seen: number[] = [];
    const result = await downloadOffline(env, plan, { ...noWait, onProgress: (p) => seen.push(p.filesDone) });
    expect(result.ok).toBe(true);
    expect(seen.at(-1)).toBe(3);
    expect(result.bytes).toBe('<html>'.length + 'console.log(1)'.length + 'wasm-bytes'.length);

    const ctx = { entry: plan.entry, persisted: true, controlled: true };
    const ready = await verifyOffline(env, ctx);
    expect(ready.state).toBe('ready');
    expect(ready.files).toBe(3);
    expect(ready.bytes).toBe(result.bytes);

    // Deleting one stored file flips the state: the answer comes from Cache Storage, not from a flag.
    await (await storage.open(CACHE_NAMES.assets)).delete(`${BASE}assets/index-AAA.js`);
    const broken = await verifyOffline(env, ctx);
    expect(broken.state).toBe('incomplete');
    expect(broken.missing).toBe(1);

    // A newer build than the saved one is reported as outdated even though every file is present.
    await (await storage.open(CACHE_NAMES.assets)).put(`${BASE}assets/index-AAA.js`, new Response('x'));
    expect((await verifyOffline(env, { ...ctx, entry: `${BASE}assets/index-BBB.js` })).state).toBe('outdated');
  });

  it('reports "none" before anything is saved and after removal, and keeps the app shell', async () => {
    const { env, storage } = makeEnv(files);
    expect((await verifyOffline(env, { persisted: null, controlled: false })).state).toBe('none');
    await downloadOffline(env, planFor(files), noWait);
    await removeOffline(env);
    expect((await verifyOffline(env, { persisted: null, controlled: false })).state).toBe('none');
    expect(await storage.has(CACHE_NAMES.pyodide)).toBe(false);
    expect(await storage.has(CACHE_NAMES.assets)).toBe(false);
    expect(await storage.has(CACHE_NAMES.shell)).toBe(true);
  });

  it('retries a flaky file and succeeds', async () => {
    const { env, calls } = makeEnv(files, { [`${BASE}assets/index-AAA.js`]: 2 });
    const result = await downloadOffline(env, planFor(files), noWait);
    expect(result.ok).toBe(true);
    expect(calls.filter((u) => u.endsWith('index-AAA.js'))).toHaveLength(3);
  });

  it('reports files that keep failing, writes no manifest, and a second run only fetches what is missing', async () => {
    const { env, calls } = makeEnv(files, { [`${BASE}assets/index-AAA.js`]: 3 });
    const plan = planFor(files);
    const first = await downloadOffline(env, plan, noWait);
    expect(first.ok).toBe(false);
    expect(first.failed.map((f) => f.item.url)).toEqual([`${BASE}assets/index-AAA.js`]);
    expect((await verifyOffline(env, { persisted: null, controlled: true })).state).toBe('none');

    const before = calls.length;
    const second = await downloadOffline(env, plan, noWait);
    expect(second.ok).toBe(true);
    expect(calls.slice(before)).toEqual([`${BASE}assets/index-AAA.js`]);
    expect((await verifyOffline(env, { entry: plan.entry, persisted: null, controlled: true })).state).toBe('ready');
  });

  it('stops when cancelled and keeps what was stored', async () => {
    const { env } = makeEnv(files);
    const ctl = new AbortController();
    ctl.abort();
    const result = await downloadOffline(env, planFor(files), { ...noWait, signal: ctl.signal });
    expect(result).toMatchObject({ ok: false, cancelled: true });
    expect((await verifyOffline(env, { persisted: null, controlled: true })).state).toBe('none');
  });

  it('removes hashed app files of older builds after a successful save', async () => {
    const { env, storage } = makeEnv(files);
    await (await storage.open(CACHE_NAMES.assets)).put(`${BASE}assets/old-ZZZ.js`, new Response('old'));
    await downloadOffline(env, planFor(files), noWait);
    expect([...(await storage.open(CACHE_NAMES.assets) as FakeCache).entries.keys()]).toEqual([`${BASE}assets/index-AAA.js`]);
  });
});

describe('storage checks', () => {
  it('blocks when the free quota is too small', () => {
    const r = checkStorage({ quota: 100_000_000, usage: 90_000_000 }, 50_000_000);
    expect(r.ok).toBe(false);
    expect(r.free).toBe(10_000_000);
    expect(r.message).toContain('Not enough free browser storage');
  });
  it('passes with room, and when the browser reports no quota', () => {
    expect(checkStorage({ quota: 1_000_000_000, usage: 100_000_000 }, 50_000_000).ok).toBe(true);
    expect(checkStorage({}, 50_000_000)).toMatchObject({ ok: true, free: null });
  });
  it('formats sizes', () => {
    expect(formatBytes(0)).toBe('0 MB');
    expect(formatBytes(1_234_567)).toBe('1.2 MB');
    expect(formatBytes(45_600_000)).toBe('46 MB');
    expect(formatBytes(2_500_000_000)).toBe('2.5 GB');
  });
});

describe('planOffline', () => {
  const lock = JSON.stringify(LOCK);
  const site: Record<string, { type: string; body: string; encoded?: boolean }> = {
    [`${BASE}index.html`]: { type: 'text/html', body: '<html>' },
    [`${BASE}manifest.webmanifest`]: { type: 'application/manifest+json', body: JSON.stringify({ icons: [{ src: 'icons/a.png' }] }) },
    [`${BASE}icons/a.png`]: { type: 'image/png', body: 'png' },
    [`${BASE}assets/index-AAAAAAAA.js`]: {
      type: 'text/javascript',
      // "./not-a-file.js" is just a string in the source; "./Lazy-BBBBBBBB.js" is a real chunk.
      body: 'import("./Lazy-BBBBBBBB.js");const x="./not-a-file.js";const y="./ghost-CCCCCCCC.js";new URL("db-DDDDDDDD.wasm",import.meta.url)',
    },
    [`${BASE}assets/Lazy-BBBBBBBB.js`]: { type: 'text/javascript', body: 'export default 1' },
    [`${BASE}assets/index-EEEEEEEE.css`]: { type: 'text/css', body: '@font-face{src:url(./f-FFFFFFFF.woff2)}' },
    [`${BASE}assets/f-FFFFFFFF.woff2`]: { type: 'font/woff2', body: 'font' },
    [`${BASE}assets/db-DDDDDDDD.wasm`]: { type: 'application/wasm', body: 'wasm' },
    [`${MERMAID_ENTRY_URL}`]: { type: 'text/javascript', body: 'import"./chunks/mermaid.esm.min/chunk-AAAAAAAA.mjs";import("./chunks/mermaid.esm.min/flow-BBBBBBBB.mjs")' },
    [`${MERMAID_ENTRY_URL.replace('mermaid.esm.min.mjs', 'chunks/mermaid.esm.min/chunk-AAAAAAAA.mjs')}`]: { type: 'text/javascript', body: 'export{}' },
    [`${MERMAID_ENTRY_URL.replace('mermaid.esm.min.mjs', 'chunks/mermaid.esm.min/flow-BBBBBBBB.mjs')}`]: { type: 'text/javascript', body: 'export{}' },
    [`${PYODIDE_BASE_URL}pyodide-lock.json`]: { type: 'application/json', body: lock },
    [`${PYODIDE_BASE_URL}pyodide.mjs`]: { type: 'text/javascript', body: 'x' },
    [`${PYODIDE_BASE_URL}pyodide.asm.js`]: { type: 'text/javascript', body: 'x' },
    [`${PYODIDE_BASE_URL}pyodide.asm.wasm`]: { type: 'application/wasm', body: 'wasm-bytes', encoded: true },
    [`${PYODIDE_BASE_URL}python_stdlib.zip`]: { type: 'application/zip', body: 'zip' },
    [`${PYODIDE_BASE_URL}numpy-2.0.2-cp312.whl`]: { type: 'application/zip', body: 'n'.repeat(100), encoded: true },
    [`${PYODIDE_BASE_URL}pandas-2.2.3-cp312.whl`]: { type: 'application/zip', body: 'p'.repeat(200), encoded: true },
    [`${PYODIDE_BASE_URL}python_dateutil-2.9.0.whl`]: { type: 'application/zip', body: 'd' },
    [`${PYODIDE_BASE_URL}pytz-2024.1.whl`]: { type: 'application/zip', body: 'z' },
    [`${PYODIDE_BASE_URL}six-1.16.0.whl`]: { type: 'application/zip', body: 's' },
  };

  function siteEnv(present: string[] = []) {
    const storage = new FakeCacheStorage();
    const env: OfflineEnv = {
      baseUrl: BASE,
      caches: storage as unknown as CacheStorage,
      fetch: (async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        // A single-page-app host: unknown paths answer 200 with index.html, never 404.
        const f = site[url] ?? { type: 'text/html', body: '<html>' };
        const headers: Record<string, string> = { 'content-type': f.type, 'content-length': String(f.body.length) };
        if (f.encoded) headers['content-encoding'] = 'br';
        return new Response(init?.method === 'HEAD' ? null : f.body, { status: 200, headers });
      }) as typeof fetch,
    };
    return { env, storage, present };
  }

  const doc = () => {
    const d = document.implementation.createHTMLDocument('x');
    d.head.innerHTML = `<link rel="manifest" href="./manifest.webmanifest"><script type="module" src="./assets/index-AAAAAAAA.js"></script><link rel="stylesheet" href="./assets/index-EEEEEEEE.css">`;
    return d;
  };

  it('lists app, shell, Python and diagram files without following guesses that are not files', async () => {
    const { env } = siteEnv();
    const exercises = [{ id: 'e', kind: 'python', packages: ['pandas'], starter: '', solution: '', tests: [], files: {} }];
    const phases = [{ modules: [{ lessons: [{ blocks: [{ type: 'exercise', exercise: exercises[0] }] }] }], exam: { exercises: [] } }] as never;
    const plan = await planOffline(env, { phases, projects: [], document: doc() });
    const urls = plan.items.map((i) => i.url.replace(BASE, '').replace(PYODIDE_BASE_URL, 'py:').replace(/^https:\/\/cdn.*chunks\/mermaid.esm.min\//, 'mm:'));
    expect(urls).toEqual(
      expect.arrayContaining([
        'index.html', 'manifest.webmanifest', 'icons/a.png', 'assets/index-AAAAAAAA.js', 'assets/Lazy-BBBBBBBB.js', 'assets/db-DDDDDDDD.wasm',
        'assets/index-EEEEEEEE.css', 'assets/f-FFFFFFFF.woff2', 'py:pyodide.asm.wasm', 'py:pandas-2.2.3-cp312.whl', 'py:numpy-2.0.2-cp312.whl',
        'py:python_dateutil-2.9.0.whl', 'py:pytz-2024.1.whl', 'py:six-1.16.0.whl', 'mm:chunk-AAAAAAAA.mjs', 'mm:flow-BBBBBBBB.mjs',
      ]),
    );
    expect(urls.some((u) => u.includes('not-a-file') || u.includes('ghost'))).toBe(false);
    expect(plan.packages).toEqual(['numpy', 'pandas', 'python-dateutil', 'pytz', 'six']);
    expect(plan.entry).toBe(`${BASE}assets/index-AAAAAAAA.js`);
    // Compressed files make the storage bound larger than the download size.
    expect(plan.storageBytes).toBeGreaterThan(plan.remainingBytes);
    expect(plan.remainingFiles).toBe(plan.items.length);
  });

  it('fails clearly when the page is not a production build', async () => {
    const { env } = siteEnv();
    const d = document.implementation.createHTMLDocument('x');
    await expect(planOffline(env, { phases: [], projects: [], document: d })).rejects.toThrow('production bundle');
  });
});
