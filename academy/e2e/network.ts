/**
 * Keeps the browser tests independent of the internet.
 *
 * The app loads Pyodide (CPython + packages) and Mermaid from cdn.jsdelivr.net. In the tests those requests are
 * answered from local files, and every other request that leaves localhost is aborted and recorded:
 *
 * - https://cdn.jsdelivr.net/pyodide/v<ver>/full/<file>  -> node_modules/pyodide/<file> (core files), otherwise
 *                                                           .pyodide-cache/v<ver>/<file> (written by `npm run validate:pyodide`)
 * - https://cdn.jsdelivr.net/npm/mermaid@<ver>/<path>    -> .pyodide-cache/mermaid@<ver>/<path>
 *
 * A file that is in neither place is fetched once, here in Node, into the cache folder (so the next run is offline).
 * If that download fails too, the test fails with a message that says what to run. The browser never sends a request
 * to the network: `assertNoExternalRequests` fails a test when a request was aborted or a file could not be served.
 */
import { existsSync, readFileSync } from 'node:fs';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname, extname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { BrowserContext, Route } from '@playwright/test';

const ACADEMY_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const CACHE_DIR = join(ACADEMY_DIR, '.pyodide-cache');
const NPM_PYODIDE_DIR = join(ACADEMY_DIR, 'node_modules', 'pyodide');

/** Version of the `pyodide` npm package; its files are the CDN files of the same version. */
const NPM_PYODIDE_VERSION: string = (JSON.parse(readFileSync(join(NPM_PYODIDE_DIR, 'package.json'), 'utf8')) as { version: string }).version;

const PYODIDE_RE = /^https:\/\/cdn\.jsdelivr\.net\/pyodide\/v(\d+\.\d+\.\d+)\/full\/([^?#]+)(?:[?#].*)?$/;
const MERMAID_RE = /^https:\/\/cdn\.jsdelivr\.net\/npm\/mermaid@(\d+\.\d+\.\d+)\/([^?#]+)(?:[?#].*)?$/;

const CONTENT_TYPES: Record<string, string> = {
  '.js': 'text/javascript',
  '.mjs': 'text/javascript',
  '.json': 'application/json',
  '.wasm': 'application/wasm',
  '.zip': 'application/zip',
  '.whl': 'application/octet-stream',
  '.map': 'application/json',
  '.css': 'text/css',
};

export interface NetworkReport {
  /** Requests answered from a local file. */
  served: string[];
  /** Requests to anything except localhost that were aborted. The test fails when this is not empty. */
  aborted: string[];
  /** Files the local copy could not provide (with the reason). The test fails when this is not empty. */
  missing: string[];
}

const isLocal = (url: URL) => url.hostname === '127.0.0.1' || url.hostname === 'localhost' || url.hostname === '[::1]';

/** True for the URLs a page can request without touching the network (data:, blob:, about:). */
const isInternalScheme = (url: URL) => url.protocol !== 'http:' && url.protocol !== 'https:';

async function readOrFetch(localPaths: string[], cachePath: string, remoteUrl: string): Promise<Buffer> {
  for (const p of [...localPaths, cachePath]) {
    if (existsSync(p)) return readFile(p);
  }
  let res: Response;
  try {
    res = await fetch(remoteUrl);
  } catch (err) {
    throw new Error(
      `${remoteUrl} is not in the local cache (${cachePath}) and downloading it failed (${err instanceof Error ? err.message : String(err)}). ` +
        'Run `npm run validate:pyodide` once with internet to fill academy/.pyodide-cache, then run the browser tests again.',
    );
  }
  if (!res.ok) throw new Error(`${remoteUrl} is not in the local cache (${cachePath}) and the download answered HTTP ${res.status}. Run \`npm run validate:pyodide\` first.`);
  const body = Buffer.from(await res.arrayBuffer());
  await mkdir(dirname(cachePath), { recursive: true });
  const tmp = `${cachePath}.${process.pid}.tmp`;
  await writeFile(tmp, body);
  await rename(tmp, cachePath); // atomic: two workers may fetch the same file
  return body;
}

/** Resolve a file inside `root`, refusing paths that climb out of it. */
function inside(root: string, rel: string): string {
  const full = resolve(root, rel);
  if (full !== root && !full.startsWith(root + sep)) throw new Error(`refusing path outside ${root}: ${rel}`);
  return full;
}

async function localBody(url: string): Promise<Buffer | null> {
  const py = PYODIDE_RE.exec(url);
  if (py) {
    const [, version, file] = py;
    const name = decodeURIComponent(file);
    return readOrFetch(
      version === NPM_PYODIDE_VERSION ? [inside(NPM_PYODIDE_DIR, name)] : [],
      inside(join(CACHE_DIR, `v${version}`), name),
      url.replace(/[?#].*$/, ''),
    );
  }
  const mm = MERMAID_RE.exec(url);
  if (mm) {
    const [, version, path] = mm;
    return readOrFetch([], inside(join(CACHE_DIR, `mermaid@${version}`), decodeURIComponent(path)), url.replace(/[?#].*$/, ''));
  }
  return null;
}

/**
 * Install the network guard on a browser context. Call it before the first navigation.
 * Returns the report that `assertNoExternalRequests` checks.
 */
export async function installNetworkGuard(context: BrowserContext): Promise<NetworkReport> {
  const report: NetworkReport = { served: [], aborted: [], missing: [] };

  const handler = async (route: Route) => {
    const request = route.request();
    const href = request.url();
    let url: URL;
    try {
      url = new URL(href);
    } catch {
      return route.abort();
    }
    if (isLocal(url) || isInternalScheme(url)) return route.continue();

    if (PYODIDE_RE.test(href) || MERMAID_RE.test(href)) {
      try {
        const body = await localBody(href);
        if (body) {
          report.served.push(href);
          return route.fulfill({
            status: 200,
            body,
            headers: {
              'content-type': CONTENT_TYPES[extname(url.pathname)] ?? 'application/octet-stream',
              'access-control-allow-origin': '*',
              'cache-control': 'no-store',
            },
          });
        }
      } catch (err) {
        report.missing.push(`${href} (${err instanceof Error ? err.message : String(err)})`);
        return route.fulfill({ status: 404, body: 'not available locally' });
      }
    }
    report.aborted.push(`${request.method()} ${href}`);
    return route.abort('blockedbyclient');
  };

  await context.route(() => true, handler);
  return report;
}

/** Fails with a readable message when a request left localhost or a local copy was missing. */
export function assertNoExternalRequests(report: NetworkReport): void {
  const problems: string[] = [];
  if (report.missing.length) problems.push(`Files that could not be served locally:\n  ${report.missing.join('\n  ')}`);
  if (report.aborted.length) problems.push(`Requests to the network (all aborted, none is allowed):\n  ${[...new Set(report.aborted)].join('\n  ')}`);
  if (problems.length) throw new Error(`The browser tests must not need the internet.\n${problems.join('\n')}`);
}
