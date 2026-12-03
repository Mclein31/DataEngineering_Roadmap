/**
 * "Make available offline": prefetch every file the app can need into the caches the service worker serves from.
 *
 * Nothing here is hand-listed. The file list is computed in three ways:
 * - App: the entry script and styles of the page that is running are crawled for chunk, worker, wasm and font
 *   references, so a new build is picked up automatically.
 * - Python: the packages are whatever the curriculum declares (`exercise.packages`) or imports, mapped through the
 *   pinned `pyodide-lock.json` the way Pyodide's `loadPackagesFromImports` does, plus their dependencies.
 * - Diagrams: the pinned Mermaid ES module is crawled for its chunks.
 *
 * Downloads go through `fetch`, so a controlling service worker stores them (cache-first handlers in public/sw.js);
 * a file the worker did not store is put into the cache here. The saved manifest only says what was expected:
 * the "ready" state is always re-derived from what Cache Storage really holds (see `verifyOffline`).
 */
import type { Exercise, Phase, Project, PythonExercise } from '../content/types';
import { PYODIDE_BASE_URL, PYODIDE_VERSION, normalizePackageName } from '../engines/python/helpers';

/* ------------------------------ constants ------------------------------ */

export const MERMAID_VERSION = '11.4.1';
export const MERMAID_BASE_URL = `https://cdn.jsdelivr.net/npm/mermaid@${MERMAID_VERSION}/`;
export const MERMAID_ENTRY_URL = `${MERMAID_BASE_URL}dist/mermaid.esm.min.mjs`;

/** Must equal the cache names in public/sw.js (offline.test.ts compares the two files). */
export const CACHE_NAMES = {
  shell: 'de-academy-shell-v1',
  assets: 'de-academy-assets-v1',
  pyodide: `de-academy-pyodide-${PYODIDE_VERSION}`,
  mermaid: `de-academy-mermaid-${MERMAID_VERSION}`,
  offline: 'de-academy-offline-v1',
} as const;

const MANIFEST_FILE = './offline-manifest.json';
const MANIFEST_VERSION = 1;
const CRAWL_CONCURRENCY = 6;
const DOWNLOAD_CONCURRENCY = 4;
const ATTEMPTS = 3;
/**
 * Brotli/gzip shrink the wasm and wheel files by 3x to 8x in transit but the browser stores them decompressed
 * (measured on the pinned Pyodide build: pandas 5.8x, DuckDB 5.4x, Polars 7.9x). Used only to check free space.
 */
const DECOMPRESSION_BOUND = 8;
/** Vite and Mermaid name built files `name-<8 base64url chars>.ext`. */
const HASHED_NAME = /-[\w-]{8}\.[A-Za-z0-9]+$/;
const ATTEMPT_TIMEOUT_MS = 300_000;
/** Keep this much of the browser's quota free after the download. */
const STORAGE_HEADROOM = 1.1;

/* ------------------------------ types ------------------------------ */

export type OfflineKind = 'app' | 'shell' | 'python' | 'package' | 'diagram';

export interface OfflineItem {
  url: string;
  cache: string;
  kind: OfflineKind;
  /**
   * In the plan: the expected download size in bytes (0 = unknown). In the saved manifest: the measured size of the
   * stored file. Browsers store files uncompressed, so for a file the server compresses the stored size is larger.
   */
  bytes: number;
  /** The server sends this file compressed (br, gzip), so `bytes` is smaller than what will be stored. */
  encoded?: boolean;
}

export interface OfflinePlan {
  items: OfflineItem[];
  /** Pyodide packages that will be stored, with dependencies. */
  packages: string[];
  /** URL of the entry script of the build this plan was made for. */
  entry: string;
  /** Download size of every file, as the servers will send it. */
  totalBytes: number;
  /** Download size of the files that are not stored yet. */
  remainingBytes: number;
  remainingFiles: number;
  /** Upper bound of the storage the files that are not stored yet will take once the browser has decompressed them. */
  storageBytes: number;
  /** True when at least one size could not be read ahead of time. */
  approximate: boolean;
}

export interface OfflineManifest {
  version: number;
  createdAt: string;
  entry: string;
  pyodide: string;
  mermaid: string;
  packages: string[];
  items: OfflineItem[];
}

export type OfflineState = 'unsupported' | 'none' | 'ready' | 'incomplete' | 'outdated';

export interface OfflineStatus {
  state: OfflineState;
  /** Why the state is what it is, for the learner. */
  detail: string;
  /** Bytes of the manifest files that are present in Cache Storage. */
  bytes: number;
  files: number;
  missing: number;
  /** When the manifest was written. */
  savedAt: string | null;
  /** When Cache Storage was last compared with the manifest. */
  checkedAt: string;
  persisted: boolean | null;
  controlled: boolean;
}

export interface DownloadProgress {
  filesDone: number;
  filesTotal: number;
  bytesDone: number;
  bytesTotal: number;
  failed: number;
  current: string[];
}

export interface DownloadResult {
  ok: boolean;
  cancelled: boolean;
  failed: { item: OfflineItem; error: string }[];
  bytes: number;
}

export interface OfflineEnv {
  fetch: typeof fetch;
  caches: CacheStorage;
  /** Directory URL of the app (ends with "/"), without the hash. */
  baseUrl: string;
}

interface PyodideLock {
  packages: Record<string, { file_name: string; depends?: string[]; imports?: string[] }>;
}

/* ------------------------------ small helpers ------------------------------ */

const errText = (e: unknown) => (e instanceof Error ? e.message : String(e));
const isScannable = (url: string) => /\.(?:m?js|css)(?:[?#].*)?$/i.test(url);

/** Which service-worker cache holds this URL (mirrors the routing in public/sw.js). */
export function cacheNameFor(url: string, baseUrl: string): string {
  if (url.startsWith(PYODIDE_BASE_URL)) return CACHE_NAMES.pyodide;
  if (url.startsWith(MERMAID_BASE_URL)) return CACHE_NAMES.mermaid;
  if (url.startsWith(new URL('./assets/', baseUrl).href)) return CACHE_NAMES.assets;
  return CACHE_NAMES.shell;
}

export function isCacheable(res: Response): boolean {
  return res.status === 200 && (res.type === 'basic' || res.type === 'cors');
}

async function pool<T>(items: readonly T[], size: number, worker: (item: T) => Promise<void>, signal?: AbortSignal) {
  let next = 0;
  let broken = false;
  const run = async () => {
    while (next < items.length && !signal?.aborted && !broken) {
      const item = items[next++];
      try {
        await worker(item);
      } catch (e) {
        broken = true; // stop handing out work; the first error rejects the pool
        throw e;
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(size, items.length) }, run));
}

export function formatBytes(n: number): string {
  if (!Number.isFinite(n) || n <= 0) return '0 MB';
  const mb = n / 1_000_000;
  if (mb < 0.1) return '<0.1 MB';
  if (mb < 10) return `${mb.toFixed(1)} MB`;
  if (mb < 1000) return `${Math.round(mb)} MB`;
  return `${(mb / 1000).toFixed(1)} GB`;
}

/* ------------------------------ reference scanning ------------------------------ */

/**
 * URLs a built file points at: relative imports and Vite's preload list in JS, `new URL('x', import.meta.url)`
 * assets (workers, wasm, data), and `url(...)` in CSS. Results are absolute and de-duplicated.
 */
export function scanReferences(text: string, fileUrl: string): string[] {
  const out = new Set<string>();
  const add = (ref: string) => {
    // Only relative references are followed; the pinned CDN files are planned explicitly.
    if (!ref || /^[a-z][a-z0-9+.-]*:/i.test(ref) || ref.startsWith('//')) return;
    try {
      out.add(new URL(ref, fileUrl).href);
    } catch {
      /* not a URL */
    }
  };
  if (/\.css(?:[?#].*)?$/i.test(fileUrl)) {
    for (const m of text.matchAll(/url\(\s*(["']?)([^)"']+)\1\s*\)/g)) add(m[2].trim());
    return [...out];
  }
  for (const m of text.matchAll(/(["'`])(\.{1,2}\/[\w@.\-/]+\.(?:m?js|css))\1/g)) add(m[2]);
  for (const m of text.matchAll(/new URL\(\s*(["'])([\w@.\-/]+\.[A-Za-z0-9]+)\1\s*,\s*import\.meta\.url/g)) add(m[2]);
  return [...out];
}

/* ------------------------------ Python packages ------------------------------ */

/** Top-level module names a piece of Python source imports. */
export function importedModules(code: string): string[] {
  const names = new Set<string>();
  for (const m of code.matchAll(/^[ \t]*(?:from[ \t]+([A-Za-z_]\w*)|import[ \t]+([^\n#;]+))/gm)) {
    if (m[1]) names.add(m[1]);
    else if (m[2]) {
      for (const part of m[2].split(',')) {
        const mod = part.trim().split(/[\s.]/)[0];
        if (/^[A-Za-z_]\w*$/.test(mod)) names.add(mod);
      }
    }
  }
  return [...names];
}

/** Every Python exercise in the curriculum: lessons, assignments, exams and project autograders. */
export function collectPythonExercises(phases: readonly Phase[], projects: readonly Project[]): PythonExercise[] {
  const out: PythonExercise[] = [];
  const take = (ex: Exercise | undefined) => {
    if (ex && ex.kind === 'python') out.push(ex);
  };
  for (const phase of phases) {
    for (const mod of phase.modules) {
      for (const lesson of mod.lessons) {
        for (const block of lesson.blocks) if (block.type === 'exercise') take(block.exercise);
      }
      take(mod.assignment?.exercise);
    }
    phase.exam.exercises.forEach(take);
  }
  for (const project of projects) take(project.autograde);
  return out;
}

/** Packages (before dependencies) the exercises will ask Pyodide to load. */
export function requiredPythonPackages(
  exercises: readonly PythonExercise[],
  lock: PyodideLock,
): { packages: string[]; unknown: string[] } {
  const known = new Map(Object.keys(lock.packages).map((n) => [normalizePackageName(n), n]));
  const byImport = new Map<string, string>();
  for (const [name, info] of Object.entries(lock.packages)) {
    for (const imp of info.imports ?? []) {
      const top = imp.split('.')[0];
      if (!byImport.has(top)) byImport.set(top, name);
    }
  }
  const wanted = new Set<string>();
  const unknown = new Set<string>();
  for (const ex of exercises) {
    for (const p of ex.packages ?? []) {
      const key = known.get(normalizePackageName(p));
      if (key) wanted.add(key);
      else unknown.add(p);
    }
    const sources = [ex.starter, ex.solution, ...ex.tests.map((t) => t.code), ...Object.values(ex.files ?? {})];
    for (const src of sources) {
      for (const mod of importedModules(src)) {
        const pkg = byImport.get(mod);
        if (pkg) wanted.add(pkg);
      }
    }
  }
  return { packages: [...wanted].sort(), unknown: [...unknown].sort() };
}

/** The packages plus everything they depend on, sorted. */
export function packageClosure(lock: PyodideLock, names: readonly string[]): string[] {
  const known = new Map(Object.keys(lock.packages).map((n) => [normalizePackageName(n), n]));
  const seen = new Set<string>();
  const queue = [...names];
  while (queue.length) {
    const key = known.get(normalizePackageName(queue.pop()!));
    if (!key || seen.has(key)) continue;
    seen.add(key);
    queue.push(...(lock.packages[key].depends ?? []));
  }
  return [...seen].sort();
}

/** The files `loadPyodide` fetches from its index URL. */
export const PYODIDE_CORE_FILES = ['pyodide.mjs', 'pyodide.asm.js', 'pyodide.asm.wasm', 'python_stdlib.zip', 'pyodide-lock.json'];

export function packageUrls(lock: PyodideLock, names: readonly string[]): string[] {
  return names.map((n) => new URL(lock.packages[n].file_name, PYODIDE_BASE_URL).href);
}

/* ------------------------------ planning ------------------------------ */

interface Probe {
  ok: boolean;
  bytes: number;
  encoded?: boolean;
  text?: string;
}

async function probe(env: OfflineEnv, url: string, wantText: boolean): Promise<Probe> {
  const notHtml = (res: Response) => /\.html?$/i.test(url) || !/text\/html/i.test(res.headers.get('content-type') ?? '');
  try {
    if (wantText) {
      const res = await env.fetch(url);
      if (!res.ok || !notHtml(res)) return { ok: false, bytes: 0 };
      const buf = await res.arrayBuffer();
      return { ok: true, bytes: buf.byteLength, text: new TextDecoder().decode(buf) };
    }
    const res = await env.fetch(url, { method: 'HEAD' });
    if (!res.ok || !notHtml(res)) return { ok: false, bytes: 0 };
    const len = Number(res.headers.get('content-length'));
    // fetch() hides the compression from the body but not from the headers.
    const encoded = /^(?:br|gzip|deflate|zstd)$/i.test(res.headers.get('content-encoding') ?? '');
    return { ok: true, bytes: Number.isFinite(len) && len > 0 ? len : 0, encoded };
  } catch {
    return { ok: false, bytes: 0 };
  }
}

/**
 * Breadth-first crawl from `roots`. A root must exist (otherwise the plan is wrong and this throws);
 * files that were only guessed from text are dropped silently when they do not exist.
 */
async function crawl(
  env: OfflineEnv,
  roots: readonly string[],
  follow: (url: string) => boolean,
  onFile: (count: number) => void,
): Promise<Map<string, { bytes: number; encoded: boolean }>> {
  const found = new Map<string, { bytes: number; encoded: boolean }>();
  const tried = new Set<string>(roots);
  let frontier = [...roots];
  const rootSet = new Set(roots);
  let dead = false;
  while (frontier.length) {
    const next: string[] = [];
    const level = pool(frontier, CRAWL_CONCURRENCY, async (url) => {
      const wantText = isScannable(url) || /\.webmanifest$/i.test(url);
      // A name found in text may not be a file. Hosts that answer unknown paths with index.html would otherwise
      // hand the service worker a "file" to cache, so guesses are confirmed with a HEAD request first.
      if (wantText && !rootSet.has(url) && !(await probe(env, url, false)).ok) return;
      const r = await probe(env, url, wantText);
      if (!r.ok) {
        if (rootSet.has(url)) throw new Error(`Could not read ${url}`);
        return;
      }
      found.set(url, { bytes: r.bytes, encoded: !!r.encoded });
      if (!dead) onFile(found.size);
      let refs: string[] = [];
      if (r.text !== undefined && isScannable(url)) {
        refs = scanReferences(r.text, url);
        // Built files are content-hashed ("name-Ab12Cd34.js"); other names in source text are just strings.
        if (!url.endsWith('.css')) refs = refs.filter((ref) => HASHED_NAME.test(ref));
      }
      else if (r.text !== undefined) {
        try {
          const icons = (JSON.parse(r.text) as { icons?: { src?: string }[] }).icons ?? [];
          refs = icons.flatMap((i) => (i.src ? [new URL(i.src, url).href] : []));
        } catch {
          /* a manifest we cannot parse still counts as a file */
        }
      }
      for (const ref of refs) {
        if (!tried.has(ref) && follow(ref)) {
          tried.add(ref);
          next.push(ref);
        }
      }
    });
    try {
      await level;
    } catch (e) {
      dead = true; // requests still in flight must not report progress after the failure
      throw e;
    }
    frontier = next;
  }
  return found;
}

/** URLs the running page was built from: its entry script, styles, preloads, manifest and icon. */
export function appRootsFromDocument(doc: Document, baseUrl: string): { entry: string; roots: string[] } {
  const entryEl = doc.querySelector<HTMLScriptElement>('script[type="module"][src]');
  const entry = entryEl ? new URL(entryEl.getAttribute('src') ?? '', baseUrl).href : '';
  const roots = new Set<string>([new URL('./index.html', baseUrl).href]);
  if (entry) roots.add(entry);
  for (const el of doc.querySelectorAll('script[src], link[href]')) {
    const ref = el.getAttribute('src') ?? el.getAttribute('href');
    if (!ref) continue;
    const rel = (el.getAttribute('rel') ?? '').toLowerCase();
    if (el.tagName === 'LINK' && !/stylesheet|modulepreload|manifest|icon/.test(rel)) continue;
    try {
      const url = new URL(ref, baseUrl);
      if (url.origin === new URL(baseUrl).origin) roots.add(url.href);
    } catch {
      /* ignore */
    }
  }
  return { entry, roots: [...roots] };
}

export interface PlanInputs {
  phases: readonly Phase[];
  projects: readonly Project[];
  document: Document;
}

export async function planOffline(
  env: OfflineEnv,
  input: PlanInputs,
  onStep: (text: string) => void = () => {},
): Promise<OfflinePlan> {
  const { entry, roots } = appRootsFromDocument(input.document, env.baseUrl);
  if (!entry) throw new Error('This page was not built from the production bundle, so its files cannot be listed.');
  const sameOriginApp = (url: string) => url.startsWith(new URL('./assets/', env.baseUrl).href);
  const inApp = (url: string) => url.startsWith(new URL('./', env.baseUrl).href);

  onStep('Reading the app files…');
  const app = await crawl(env, roots, inApp, (n) => onStep(`Reading the app files… ${n} found`));

  onStep('Reading the Python package list…');
  const lockUrl = `${PYODIDE_BASE_URL}pyodide-lock.json`;
  const lockRes = await env.fetch(lockUrl);
  if (!lockRes.ok) throw new Error(`Could not read the Python package list (HTTP ${lockRes.status}).`);
  const lock = (await lockRes.json()) as PyodideLock;
  const { packages: direct } = requiredPythonPackages(collectPythonExercises(input.phases, input.projects), lock);
  const packages = packageClosure(lock, direct);
  const pythonUrls = PYODIDE_CORE_FILES.map((f) => `${PYODIDE_BASE_URL}${f}`);
  const packageFiles = packageUrls(lock, packages);

  onStep('Reading the diagram renderer…');
  const mermaid = await crawl(
    env,
    [MERMAID_ENTRY_URL],
    (u) => u.startsWith(MERMAID_BASE_URL) && u.endsWith('.mjs'),
    (n) => onStep(`Reading the diagram renderer… ${n} files`),
  );

  onStep('Measuring the Python files…');
  const sizes = new Map<string, { bytes: number; encoded: boolean }>();
  let approximate = false;
  await pool([...pythonUrls, ...packageFiles], CRAWL_CONCURRENCY, async (url) => {
    const r = await probe(env, url, false);
    if (!r.ok) throw new Error(`The Python runtime file ${url.slice(PYODIDE_BASE_URL.length)} is not available.`);
    sizes.set(url, { bytes: r.bytes, encoded: !!r.encoded });
  });

  const items: OfflineItem[] = [];
  const push = (url: string, kind: OfflineKind, size: { bytes: number; encoded: boolean } = { bytes: 0, encoded: false }) => {
    if (!size.bytes) approximate = true;
    items.push({ url, kind, bytes: size.bytes, encoded: size.encoded, cache: cacheNameFor(url, env.baseUrl) });
  };
  for (const [url, size] of app) push(url, sameOriginApp(url) ? 'app' : 'shell', size);
  for (const url of pythonUrls) push(url, 'python', sizes.get(url));
  for (const url of packageFiles) push(url, 'package', sizes.get(url));
  for (const [url, size] of mermaid) push(url, 'diagram', size);

  onStep('Checking what is already stored…');
  const present = await presentUrls(env.caches, items.map((i) => i.cache));
  let totalBytes = 0;
  let remainingBytes = 0;
  let remainingFiles = 0;
  let storageBytes = 0;
  for (const it of items) {
    totalBytes += it.bytes;
    if (!present.get(it.cache)?.has(it.url)) {
      remainingBytes += it.bytes;
      remainingFiles += 1;
      storageBytes += it.encoded ? it.bytes * DECOMPRESSION_BOUND : it.bytes;
    }
  }
  return { items, packages, entry, totalBytes, remainingBytes, remainingFiles, storageBytes, approximate };
}

/* ------------------------------ Cache Storage ------------------------------ */

/** The URLs each named cache really holds (keys only; no bodies are read). */
async function presentUrls(cs: CacheStorage, names: readonly string[]): Promise<Map<string, Set<string>>> {
  const out = new Map<string, Set<string>>();
  for (const name of new Set(names)) {
    const urls = new Set<string>();
    if (await cs.has(name)) {
      const cache = await cs.open(name);
      for (const req of await cache.keys()) urls.add(req.url);
    }
    out.set(name, urls);
  }
  return out;
}

async function sizeOfCached(cache: Cache, url: string): Promise<number> {
  const res = await cache.match(url);
  if (!res) return 0;
  return (await res.blob()).size;
}

/* ------------------------------ download ------------------------------ */

async function fetchOnce(env: OfflineEnv, item: OfflineItem, signal?: AbortSignal): Promise<number> {
  const ctl = new AbortController();
  const onAbort = () => ctl.abort();
  signal?.addEventListener('abort', onAbort);
  const timer = setTimeout(() => ctl.abort(), ATTEMPT_TIMEOUT_MS);
  try {
    const res = await env.fetch(item.url, { signal: ctl.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    if (!isCacheable(res)) throw new Error('The server answered with a response that cannot be stored.');
    // Keep a copy to put into the cache if the service worker did not store it.
    const copy = res.clone();
    const bytes = (await res.arrayBuffer()).byteLength;
    const cache = await env.caches.open(item.cache);
    if (!(await cache.match(item.url))) await cache.put(item.url, copy);
    return bytes;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', onAbort);
  }
}

export interface DownloadHooks {
  signal?: AbortSignal;
  onProgress?: (p: DownloadProgress) => void;
  /** Wait between attempts; replaced in tests. */
  sleep?: (ms: number) => Promise<void>;
}

/** Fetch every missing file of the plan. Files already stored are kept (so a retry resumes). Writes the manifest when all are stored. */
export async function downloadOffline(env: OfflineEnv, plan: OfflinePlan, hooks: DownloadHooks = {}): Promise<DownloadResult> {
  const sleep = hooks.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const present = await presentUrls(env.caches, plan.items.map((i) => i.cache));
  const progress: DownloadProgress = {
    filesDone: 0,
    filesTotal: plan.items.length,
    bytesDone: 0,
    bytesTotal: plan.totalBytes,
    failed: 0,
    current: [],
  };
  const emit = () => hooks.onProgress?.({ ...progress, current: [...progress.current] });
  const failed: DownloadResult['failed'] = [];
  const measured = new Map<string, number>();
  emit();

  await pool(
    plan.items,
    DOWNLOAD_CONCURRENCY,
    async (item) => {
      const label = item.url.slice(item.url.lastIndexOf('/') + 1);
      progress.current.push(label);
      emit();
      try {
        let bytes = 0;
        if (present.get(item.cache)?.has(item.url)) {
          bytes = await sizeOfCached(await env.caches.open(item.cache), item.url);
        } else {
          let lastError = 'unknown error';
          for (let attempt = 1; attempt <= ATTEMPTS; attempt++) {
            if (hooks.signal?.aborted) return;
            try {
              bytes = await fetchOnce(env, item, hooks.signal);
              lastError = '';
              break;
            } catch (e) {
              if (hooks.signal?.aborted) return;
              lastError = errText(e);
              if (attempt < ATTEMPTS) await sleep(500 * 2 ** (attempt - 1));
            }
          }
          if (lastError) {
            failed.push({ item, error: lastError });
            progress.failed += 1;
            return;
          }
        }
        measured.set(item.url, bytes);
        progress.filesDone += 1;
        // Count in the units of the plan (download size) so the bar and the totals agree.
        progress.bytesDone += item.bytes || bytes;
        // Keep the bar honest when a size was unknown or differs from the estimate.
        progress.bytesTotal = Math.max(progress.bytesTotal, progress.bytesDone);
      } finally {
        progress.current = progress.current.filter((c) => c !== label);
        emit();
      }
    },
    hooks.signal,
  );

  const cancelled = !!hooks.signal?.aborted;
  if (failed.length || cancelled) return { ok: false, cancelled, failed, bytes: progress.bytesDone };

  const items = plan.items.map((i) => ({ ...i, bytes: measured.get(i.url) ?? i.bytes }));
  await saveManifest(env, {
    version: MANIFEST_VERSION,
    createdAt: new Date().toISOString(),
    entry: plan.entry,
    pyodide: PYODIDE_VERSION,
    mermaid: MERMAID_VERSION,
    packages: plan.packages,
    items,
  });
  await pruneAssets(env, items);
  return { ok: true, cancelled: false, failed: [], bytes: progress.bytesDone };
}

/** Drop hashed app files of older builds, which the new manifest no longer lists. */
async function pruneAssets(env: OfflineEnv, items: readonly OfflineItem[]): Promise<void> {
  try {
    if (!(await env.caches.has(CACHE_NAMES.assets))) return;
    const keep = new Set(items.filter((i) => i.cache === CACHE_NAMES.assets).map((i) => i.url));
    const cache = await env.caches.open(CACHE_NAMES.assets);
    for (const req of await cache.keys()) if (!keep.has(req.url)) await cache.delete(req);
  } catch {
    /* pruning is only housekeeping */
  }
}

/* ------------------------------ manifest + verification ------------------------------ */

const manifestKey = (env: OfflineEnv) => new URL(MANIFEST_FILE, env.baseUrl).href;

async function saveManifest(env: OfflineEnv, manifest: OfflineManifest): Promise<void> {
  const cache = await env.caches.open(CACHE_NAMES.offline);
  await cache.put(
    manifestKey(env),
    new Response(JSON.stringify(manifest), { headers: { 'Content-Type': 'application/json' } }),
  );
}

function isManifest(x: unknown): x is OfflineManifest {
  const m = x as OfflineManifest | null;
  return (
    !!m &&
    m.version === MANIFEST_VERSION &&
    typeof m.entry === 'string' &&
    typeof m.createdAt === 'string' &&
    Array.isArray(m.items) &&
    m.items.every((i) => i && typeof i.url === 'string' && typeof i.cache === 'string' && typeof i.bytes === 'number')
  );
}

async function readManifest(env: OfflineEnv): Promise<OfflineManifest | null> {
  try {
    if (!(await env.caches.has(CACHE_NAMES.offline))) return null;
    const res = await (await env.caches.open(CACHE_NAMES.offline)).match(manifestKey(env));
    if (!res) return null;
    const parsed: unknown = await res.json();
    return isManifest(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export interface VerifyContext {
  /** Entry script URL of the running build; when it differs from the manifest the saved files are for an older build. */
  entry?: string;
  persisted: boolean | null;
  controlled: boolean;
  now?: Date;
}

/** Compare the saved manifest with what Cache Storage holds right now. */
export async function verifyOffline(env: OfflineEnv, ctx: VerifyContext): Promise<OfflineStatus> {
  const checkedAt = (ctx.now ?? new Date()).toISOString();
  const base = { checkedAt, persisted: ctx.persisted, controlled: ctx.controlled };
  const manifest = await readManifest(env);
  if (!manifest) {
    return { ...base, state: 'none', detail: 'Nothing has been saved for offline use yet.', bytes: 0, files: 0, missing: 0, savedAt: null };
  }
  const present = await presentUrls(env.caches, manifest.items.map((i) => i.cache));
  let bytes = 0;
  let files = 0;
  let missing = 0;
  for (const item of manifest.items) {
    if (present.get(item.cache)?.has(item.url)) {
      bytes += item.bytes;
      files += 1;
    } else missing += 1;
  }
  const savedAt = manifest.createdAt;
  if (missing > 0) {
    return {
      ...base,
      state: 'incomplete',
      detail: `${missing} of ${manifest.items.length} saved files are no longer in this browser's storage (it may have cleared them).`,
      bytes,
      files,
      missing,
      savedAt,
    };
  }
  if (
    (ctx.entry && ctx.entry !== manifest.entry) ||
    manifest.pyodide !== PYODIDE_VERSION ||
    manifest.mermaid !== MERMAID_VERSION
  ) {
    return {
      ...base,
      state: 'outdated',
      detail: 'The app was updated after these files were saved, so the saved copy is for an older version.',
      bytes,
      files,
      missing,
      savedAt,
    };
  }
  return { ...base, state: 'ready', detail: 'Every saved file is present.', bytes, files, missing, savedAt };
}

/** Delete the offline files: the Python and diagram caches, the hashed app files and the manifest. The app shell stays. */
export async function removeOffline(env: OfflineEnv): Promise<void> {
  for (const name of [CACHE_NAMES.offline, CACHE_NAMES.pyodide, CACHE_NAMES.mermaid, CACHE_NAMES.assets]) {
    if (await env.caches.has(name)) await env.caches.delete(name);
  }
}

/* ------------------------------ storage ------------------------------ */

export interface StorageCheck {
  ok: boolean;
  /** Bytes still free in the quota; null when the browser does not say. */
  free: number | null;
  message: string;
}

/** Is there room for `bytes` more? Unknown quotas pass: the browser will raise its own error if it runs out. */
export function checkStorage(estimate: StorageEstimate, bytes: number): StorageCheck {
  if (typeof estimate.quota !== 'number' || typeof estimate.usage !== 'number') {
    return { ok: true, free: null, message: 'This browser does not report how much storage is free.' };
  }
  const free = Math.max(0, estimate.quota - estimate.usage);
  if (free < bytes * STORAGE_HEADROOM) {
    return {
      ok: false,
      free,
      message: `Not enough free browser storage: about ${formatBytes(free)} is free and up to ${formatBytes(bytes)} is needed. Free up disk space, or close private windows, and try again.`,
    };
  }
  return { ok: true, free, message: `${formatBytes(free)} of browser storage is free.` };
}
