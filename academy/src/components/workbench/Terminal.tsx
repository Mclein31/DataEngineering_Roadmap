/**
 * Terminal over the simulated shell: prompt, history (↑/↓), Tab completion, Ctrl+L clear, Ctrl+C cancel.
 * The input is a real <input>, so mobile keyboards and screen readers work; output is a live log.
 */
import { forwardRef, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import type { Shell, ShellExecResult } from '../../engines/types';

export interface TermLine {
  kind: 'cmd' | 'out' | 'err' | 'info';
  text: string;
  /** Prompt shown before a command line. */
  prompt?: string;
}

export interface TerminalHandle {
  focus(): void;
  /** Put text on the input line (e.g. from a "try this" list) and focus. */
  type(text: string): void;
  clear(): void;
}

export const HOME = '/home/learner';
const MAX_LINES = 4000;

export function promptFor(cwd: string, home = HOME): string {
  const dir = cwd === home ? '~' : cwd.startsWith(`${home}/`) ? `~${cwd.slice(home.length)}` : cwd;
  return `learner@academy:${dir}$`;
}

/** Turn one exec into terminal lines (used for live commands and for replaying a saved session). */
export function linesFor(prompt: string, line: string, res: ShellExecResult): TermLine[] {
  const out: TermLine[] = [{ kind: 'cmd', text: line, prompt }];
  const text = res.output.replace(/\n$/, '');
  if (text) out.push({ kind: res.exitCode === 0 ? 'out' : 'err', text });
  return out;
}

function commonPrefix(items: string[]): string {
  if (items.length === 0) return '';
  let p = items[0];
  for (const s of items.slice(1)) {
    let i = 0;
    while (i < p.length && i < s.length && p[i] === s[i]) i++;
    p = p.slice(0, i);
  }
  return p;
}

/** Apply completion candidates to the line. Candidates may be whole lines or just the last word (bare or with its directory). */
export function applyCompletion(line: string, candidates: string[]): { line: string; list: string[] } {
  if (candidates.length === 0) return { line, list: [] };
  const head = line.slice(0, line.lastIndexOf(' ') + 1);
  const word = line.slice(head.length);
  const items = head && candidates.every((c) => c.startsWith(head)) ? candidates.map((c) => c.slice(head.length)) : candidates;
  const dirPart = word.includes('/') ? word.slice(0, word.lastIndexOf('/') + 1) : '';
  const full = items.map((c) => (dirPart && !c.startsWith(dirPart) && !c.startsWith('/') ? dirPart + c : c));
  if (full.length === 1) {
    if (!full[0].startsWith(word)) return { line, list: [] };
    return { line: head + full[0] + (full[0].endsWith('/') ? '' : ' '), list: [] };
  }
  const prefix = commonPrefix(full);
  const list = full.map((c) => (dirPart && c.startsWith(dirPart) ? c.slice(dirPart.length) : c));
  return { line: prefix.length > word.length && prefix.startsWith(word) ? head + prefix : line, list };
}

export const Terminal = forwardRef<TerminalHandle, {
  shell: Shell | null;
  initialLines?: TermLine[];
  onCommand?: (line: string, result: ShellExecResult) => void;
  ariaLabel?: string;
  /** Shown while the shell is not ready (null). */
  loadingLabel?: string;
  className?: string;
  minHeight?: number;
}>(function Terminal({ shell, initialLines, onCommand, ariaLabel = 'Terminal', loadingLabel = 'Starting shell…', className, minHeight = 260 }, ref) {
  const [lines, setLines] = useState<TermLine[]>(initialLines ?? []);
  const [input, setInput] = useState('');
  const [cwd, setCwd] = useState(shell?.cwd ?? HOME);
  const historyRef = useRef<string[]>(shell ? [...shell.history] : []);
  const histIdx = useRef<number | null>(null);
  const draftRef = useRef('');
  const escaped = useRef(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setLines(initialLines ?? []);
    historyRef.current = shell ? [...shell.history] : [];
    histIdx.current = null;
    if (shell) setCwd(shell.cwd);
  }, [shell, initialLines]);

  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [lines]);

  const push = (more: TermLine[]) => setLines((ls) => {
    const next = ls.concat(more);
    return next.length > MAX_LINES ? next.slice(next.length - MAX_LINES) : next;
  });

  useImperativeHandle(ref, () => ({
    focus: () => inputRef.current?.focus(),
    type: (text: string) => {
      setInput(text);
      histIdx.current = null;
      requestAnimationFrame(() => {
        const el = inputRef.current;
        if (el) {
          el.focus();
          el.setSelectionRange(text.length, text.length);
        }
      });
    },
    clear: () => setLines([]),
  }), []);

  const prompt = promptFor(cwd);

  function submit() {
    if (!shell) return;
    const line = input;
    setInput('');
    histIdx.current = null;
    if (line.trim()) {
      const h = historyRef.current;
      if (h[h.length - 1] !== line) h.push(line);
    }
    if (line.trim() === 'clear') {
      setLines([]);
      onCommand?.(line, { output: '', exitCode: 0 });
      return;
    }
    if (!line.trim()) {
      push([{ kind: 'cmd', text: '', prompt }]);
      return;
    }
    let res: ShellExecResult;
    try {
      res = shell.exec(line);
    } catch (e) {
      res = { output: `shell error: ${e instanceof Error ? e.message : String(e)}\n`, exitCode: 1 };
    }
    push(linesFor(prompt, line, res));
    setCwd(shell.cwd);
    onCommand?.(line, res);
  }

  function onKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    const wasEscaped = escaped.current;
    escaped.current = e.key === 'Escape';
    if (e.key === 'Enter') {
      e.preventDefault();
      submit();
      return;
    }
    if (e.ctrlKey && !e.metaKey && !e.altKey) {
      const k = e.key.toLowerCase();
      if (k === 'l') {
        e.preventDefault();
        setLines([]);
        return;
      }
      if (k === 'c') {
        // Copy still works with a selection; otherwise cancel the line like a shell.
        if (window.getSelection()?.toString()) return;
        e.preventDefault();
        push([{ kind: 'cmd', text: `${input}^C`, prompt }]);
        setInput('');
        histIdx.current = null;
        return;
      }
      if (k === 'u') {
        e.preventDefault();
        setInput('');
        return;
      }
    }
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      const h = historyRef.current;
      if (h.length === 0) return;
      e.preventDefault();
      if (histIdx.current === null) {
        if (e.key === 'ArrowDown') return;
        draftRef.current = input;
        histIdx.current = h.length - 1;
      } else if (e.key === 'ArrowUp') {
        histIdx.current = Math.max(0, histIdx.current - 1);
      } else {
        histIdx.current += 1;
        if (histIdx.current >= h.length) {
          histIdx.current = null;
          setInput(draftRef.current);
          return;
        }
      }
      setInput(h[histIdx.current]);
      return;
    }
    if (e.key === 'Tab' && !e.shiftKey && !wasEscaped) {
      e.preventDefault();
      if (!shell) return;
      let candidates: string[] = [];
      try {
        candidates = shell.complete(input);
      } catch {
        candidates = [];
      }
      const { line, list } = applyCompletion(input, candidates);
      setInput(line);
      if (list.length > 1) push([{ kind: 'cmd', text: input, prompt }, { kind: 'info', text: list.join('  ') }]);
    }
  }

  return (
    <div
      className={`wb-term${className ? ` ${className}` : ''}`}
      style={{ minHeight }}
      onMouseUp={() => {
        // Clicking the terminal focuses the input unless the learner is selecting output to copy.
        if (!window.getSelection()?.toString()) inputRef.current?.focus();
      }}
    >
      <div ref={scrollRef} className="wb-term-scroll">
        <div className="wb-term-log" role="log" aria-live="polite" aria-label={`${ariaLabel} output`}>
          {lines.map((l, i) =>
            l.kind === 'cmd' ? (
              <div key={i} className="wb-term-line">
                <span className="wb-term-prompt">{l.prompt}</span> <span className="wb-term-cmd">{l.text}</span>
              </div>
            ) : (
              <pre key={i} className={`wb-term-out wb-term-out--${l.kind}`}>{l.text}</pre>
            ),
          )}
        </div>
        <div className="wb-term-input-row">
          <span className="wb-term-prompt" aria-hidden="true">
            {shell ? prompt : loadingLabel}
          </span>
          <input
            ref={inputRef}
            className="wb-term-input"
            value={input}
            onChange={(e) => {
              setInput(e.target.value);
              histIdx.current = null;
            }}
            onKeyDown={onKeyDown}
            disabled={!shell}
            aria-label={`${ariaLabel} command line. Enter runs, Tab completes, arrow keys browse history. Press Escape then Tab to leave.`}
            autoCapitalize="off"
            autoCorrect="off"
            autoComplete="off"
            spellCheck={false}
            enterKeyHint="send"
          />
        </div>
      </div>
    </div>
  );
});
