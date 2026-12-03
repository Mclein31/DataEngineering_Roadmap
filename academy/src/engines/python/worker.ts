/// Module Web Worker that hosts Pyodide. Created by index.ts; never imported directly.
/// The execution logic lives in runtime.ts (shared with scripts/validate-pyodide.ts); this file only loads Pyodide
/// from the CDN and speaks the postMessage protocol.
import { PYODIDE_BASE_URL } from './helpers';
import { isWorkerRequest } from './protocol';
import type { WorkerResponse } from './protocol';
import { errText, execute, initHost } from './runtime';
import type { PyProxy, PyodideAPI } from './runtime';

const post = (m: WorkerResponse) => (self as unknown as Worker).postMessage(m);

let pyodidePromise: Promise<{ py: PyodideAPI; host: PyProxy }> | null = null;

function getPyodide(): Promise<{ py: PyodideAPI; host: PyProxy }> {
  if (!pyodidePromise) {
    pyodidePromise = (async () => {
      const mod = (await import(/* @vite-ignore */ `${PYODIDE_BASE_URL}pyodide.mjs`)) as {
        loadPyodide(o: { indexURL: string }): Promise<PyodideAPI>;
      };
      const py = await mod.loadPyodide({ indexURL: PYODIDE_BASE_URL });
      return { py, host: initHost(py) };
    })();
    pyodidePromise.catch(() => {
      pyodidePromise = null; // allow a retry after a failed (e.g. offline) load
    });
  }
  return pyodidePromise;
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
    const { py, host } = await getPyodide();
    post({ type: 'result', id: req.id, payload: await execute(py, host, req, post) });
  } catch (e) {
    post({ type: 'fatal', id: req.id, message: errText(e) });
  }
};
