/** Python run output: streamed stdout, stderr in red, the error (traceback + hint) last. Also the run-with-streaming helper. */
import { useCallback, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import type { PythonRunOptions, PythonRunResult } from '../../engines/types';
import { formatMs } from './format';
import { IconAlert } from './icons';
import { errorMessage, isPythonReady, loadPythonModule, readyPython, stopPython, wasPythonLoaded, type useTaskStatus } from './engines';

export interface PyOutputState {
  stdout: string;
  result: PythonRunResult | null;
  running: boolean;
  startedAt: number | null;
}

export function PythonConsole({ state, empty, label = 'Program output' }: { state: PyOutputState; empty?: ReactNode; /** Include the exercise title when several consoles share a page. */ label?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const { stdout, result, running } = state;
  useLayoutEffect(() => {
    const el = ref.current;
    if (el && running) el.scrollTop = el.scrollHeight;
  }, [stdout, running]);

  if (!running && !result && !stdout) return <div className="wb-output-empty">{empty}</div>;
  const out = result ? result.stdout : stdout;
  const nothing = result && !result.stdout && !result.stderr && !result.error;
  return (
    <div className="wb-console" ref={ref} tabIndex={0} role="region" aria-label={label}>
      {out && <pre className="wb-console-out">{out}</pre>}
      {result?.stderr && <pre className="wb-console-err">{result.stderr}</pre>}
      {result?.error && (
        <div className="wb-error" role="alert">
          <IconAlert />
          <pre>{result.error}</pre>
        </div>
      )}
      {nothing && <p className="wb-console-note">The program finished without printing anything.</p>}
      {running && <p className="wb-console-note wb-console-running">Running…</p>}
      {result && !running && (
        <p className="wb-console-meta tabular">
          {result.error ? (/^Execution stopped/.test(result.error) ? 'Stopped' : 'Stopped with an error') : 'Finished'} in {formatMs(result.timeMs)}
        </p>
      )}
    </div>
  );
}

/** Run Python with streamed stdout (batched per animation frame), loading the runtime first with a visible status. */
export function usePythonRunner(track: ReturnType<typeof useTaskStatus>['track']) {
  const [state, setState] = useState<PyOutputState>({ stdout: '', result: null, running: false, startedAt: null });
  const buf = useRef('');
  const raf = useRef<number | null>(null);

  const prepare = useCallback(async (packages: string[] = []) => {
    if (isPythonReady()) return;
    const again = wasPythonLoaded();
    await track(() => readyPython(), {
      label: again ? 'Restarting Python…' : 'Loading Python…',
      detail: again
        ? 'Reloading the runtime from the browser cache.'
        : `First time downloads about 10 MB${packages.length ? ` (plus ${packages.join(', ')})` : ''}; after that it is cached.`,
      expectedMs: again ? 2500 : 9000,
    });
  }, [track]);

  const run = useCallback(async (code: string, opts: Omit<PythonRunOptions, 'onStdout'> = {}): Promise<PythonRunResult | null> => {
    try {
      await prepare(opts.packages);
    } catch {
      return null; // EngineStatus shows the failure with Retry
    }
    buf.current = '';
    setState({ stdout: '', result: null, running: true, startedAt: performance.now() });
    const flush = () => {
      raf.current = null;
      const text = buf.current;
      setState((s) => (s.running ? { ...s, stdout: text } : s));
    };
    try {
      const engine = await loadPythonModule();
      const res = await engine.run(code, {
        ...opts,
        onStdout: (chunk) => {
          buf.current += chunk;
          if (raf.current === null) raf.current = requestAnimationFrame(flush);
        },
      });
      if (raf.current !== null) cancelAnimationFrame(raf.current);
      raf.current = null;
      setState({ stdout: res.stdout, result: res, running: false, startedAt: null });
      return res;
    } catch (e) {
      const res: PythonRunResult = { stdout: buf.current, stderr: '', error: errorMessage(e), timeMs: 0, files: {} };
      setState({ stdout: buf.current, result: res, running: false, startedAt: null });
      return res;
    }
  }, [prepare]);

  const stop = useCallback(() => {
    void stopPython();
  }, []);

  const clear = useCallback(() => setState({ stdout: '', result: null, running: false, startedAt: null }), []);

  return { state, run, stop, prepare, clear };
}
