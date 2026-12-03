/** Pure helpers for the Python engine (no Pyodide, no DOM): unit-tested in helpers.test.ts. */

export const PYODIDE_VERSION = '0.27.2';
export const PYODIDE_BASE_URL = `https://cdn.jsdelivr.net/pyodide/v${PYODIDE_VERSION}/full/`;

/** Virtual working directory inside Pyodide. */
export const HOME_DIR = '/home/pyodide';

/**
 * Packages that may be installed from PyPI with micropip (needs network, pure-Python wheels only).
 * Empty by default: everything exercises need ships in the Pyodide distribution.
 */
export const MICROPIP_ALLOW: readonly string[] = [];

/** Largest returned file (bytes) and largest captured output (chars). */
export const MAX_FILE_BYTES = 200 * 1024;
export const MAX_OUTPUT_CHARS = 200_000;

export const DEFAULT_RUN_TIMEOUT_MS = 10_000;
export const DEFAULT_GRADE_TIMEOUT_MS = 20_000;

/* ------------------------------ messages ------------------------------ */

export function timeoutMessage(ms: number): string {
  const s = ms / 1000;
  const text = Number.isInteger(s) ? String(s) : s.toFixed(1);
  return `Execution stopped after ${text} s (infinite loop?)`;
}

export const STOPPED_MESSAGE = 'Execution stopped.';

/** Append to a captured buffer without letting it grow forever. */
export function appendCapped(buf: string, chunk: string, cap = MAX_OUTPUT_CHARS): string {
  if (buf.length >= cap) return buf;
  if (buf.length + chunk.length <= cap) return buf + chunk;
  return buf + chunk.slice(0, cap - buf.length) + '\n[output truncated]\n';
}

/* ------------------------------ paths & files ------------------------------ */

/**
 * Turn a virtual path from exercise content into a path relative to HOME_DIR,
 * or null if it escapes the directory ("..", other absolute roots, empty).
 */
export function normalizeVirtualPath(p: string): string | null {
  let path = p.replace(/\\/g, '/').trim();
  if (path.startsWith(HOME_DIR + '/')) path = path.slice(HOME_DIR.length + 1);
  else if (path.startsWith('/')) return null;
  const parts: string[] = [];
  for (const seg of path.split('/')) {
    if (seg === '' || seg === '.') continue;
    if (seg === '..') return null;
    parts.push(seg);
  }
  return parts.length ? parts.join('/') : null;
}

/** True if the bytes look like UTF-8 text we may hand back to the UI. */
export function isTextContent(bytes: Uint8Array): boolean {
  if (bytes.length > MAX_FILE_BYTES) return false;
  if (bytes.includes(0)) return false;
  try {
    new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    return true;
  } catch {
    return false;
  }
}

/* ------------------------------ packages ------------------------------ */

const PKG_NAME_RE = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;

export function normalizePackageName(name: string): string {
  return name.toLowerCase().replace(/[-_.]+/g, '-');
}

export interface PackagePlan {
  /** Load from the Pyodide distribution with loadPackage. */
  load: string[];
  /** Install from PyPI with micropip (allow-listed only). */
  micropip: string[];
  /** Names that are not even valid package names. */
  invalid: string[];
}

export function partitionPackages(packages: readonly string[], allow: readonly string[] = MICROPIP_ALLOW): PackagePlan {
  const allowed = new Set(allow.map(normalizePackageName));
  const plan: PackagePlan = { load: [], micropip: [], invalid: [] };
  const seen = new Set<string>();
  for (const raw of packages) {
    const name = raw.trim();
    if (!PKG_NAME_RE.test(name)) {
      plan.invalid.push(raw);
      continue;
    }
    const key = normalizePackageName(name);
    if (seen.has(key)) continue;
    seen.add(key);
    (allowed.has(key) ? plan.micropip : plan.load).push(name);
  }
  return plan;
}

export function unavailablePackageMessage(name: string): string {
  return `Package "${name}" is not available in the browser runtime; see local setup.`;
}

/* ------------------------------ tracebacks ------------------------------ */

export interface TbFrame {
  file: string;
  line: number;
  fn?: string;
  /** Indented source/caret lines Python printed under the frame (if any). */
  extra: string[];
}

export interface ParsedTraceback {
  frames: TbFrame[];
  /** Exception class name, e.g. "KeyError" ('' if unparseable). */
  type: string;
  message: string;
  /** Raw lines of the final "Type: message" block. */
  excLines: string[];
}

const FRAME_RE = /^ {2}File "(.+)", line (\d+)(?:, in (.+))?$/;
const CHAIN_RE =
  /\n(?:During handling of the above exception, another exception occurred:|The above exception was the direct cause of the following exception:)\n/;
const EXC_RE = /^([A-Za-z_][\w.]*)(?::[ ]?([\s\S]*))?$/;

export function parseTraceback(tb: string): ParsedTraceback {
  const segments = tb.split(CHAIN_RE);
  const lines = segments[segments.length - 1].replace(/^\s*\n/, '').replace(/\s+$/, '').split('\n');
  let i = 0;
  if (lines[0]?.startsWith('Traceback')) i = 1;
  const frames: TbFrame[] = [];
  while (i < lines.length) {
    const m = FRAME_RE.exec(lines[i]);
    if (!m) break;
    const frame: TbFrame = { file: m[1], line: Number(m[2]), fn: m[3], extra: [] };
    i++;
    while (i < lines.length && (/^ {4,}/.test(lines[i]) || /^ {2}\[Previous line repeated/.test(lines[i]))) {
      frame.extra.push(lines[i]);
      i++;
    }
    frames.push(frame);
  }
  const excLines = lines.slice(i);
  const joined = excLines.join('\n');
  const m = EXC_RE.exec(joined);
  return { frames, type: m ? m[1] : '', message: m ? (m[2] ?? '') : joined, excLines };
}

const SYNTAX_TYPES = new Set(['SyntaxError', 'IndentationError', 'TabError']);

function isLearnerFile(file: string): boolean {
  return file === '<learner>' || file.startsWith(HOME_DIR + '/');
}

export function isCleanExit(tb: string): boolean {
  const p = parseTraceback(tb);
  return p.type === 'SystemExit' && ['', '0', 'None'].includes(p.message.trim());
}

/** One-line, learner-facing advice for common errors (undefined when we have nothing useful to add). */
export function hintFor(type: string, message: string): string | undefined {
  switch (type) {
    case 'NameError': {
      const m = /name '([^']+)' is not defined/.exec(message);
      return m
        ? `'${m[1]}' is used before it exists. Check the spelling and capitalization, and that you assigned or imported it earlier.`
        : 'A name is used before it exists. Check spelling and that you assigned or imported it earlier.';
    }
    case 'UnboundLocalError':
      return 'A variable is read before it is assigned inside this function. Assign it first, or pass it in as a parameter.';
    case 'IndentationError':
    case 'TabError':
      return 'Python groups code by indentation. Start every line of a block with the same number of spaces (4 is standard) and do not mix tabs with spaces.';
    case 'SyntaxError':
      return 'Look at the marked line and the one above it for a missing colon, bracket, quote or comma.';
    case 'KeyError':
      return 'That key is not in the dict or row. Print the available keys (d.keys()) or use d.get(key) to avoid the error.';
    case 'IndexError':
      return 'The index is past the end of the list. Remember indexes start at 0; check len(...) first.';
    case 'TypeError':
      if (/NoneType/.test(message)) {
        return 'A value is None here, usually because a function returned nothing (missing `return`?) or a lookup found nothing.';
      }
      if (/unsupported operand|can only concatenate|must be str|not supported between/.test(message)) {
        return 'The two values have different types (for example str and int). Convert one with int(), float() or str().';
      }
      return undefined;
    case 'AttributeError':
      return /NoneType/.test(message)
        ? 'A value is None where an object was expected, so it has no such attribute. Check what produced it.'
        : 'That object has no such attribute or method. Check the spelling and the object type with type(x).';
    case 'ValueError':
      return 'The value has the right type but an unusable content (for example int("abc")). Check the input you pass in.';
    case 'ZeroDivisionError':
      return 'Something is divided by zero. Guard the denominator or check the data for zeros.';
    case 'FileNotFoundError':
      return 'That file is not in the exercise files. Paths are relative to the working folder; check the exact name.';
    case 'RuntimeError':
      if (/cannot be called from a running event loop|event loop is already running/.test(message)) {
        return 'In the browser the event loop is already running. A top-level asyncio.run(main()) works as is; inside a function, make that function async and `await main()` instead.';
      }
      if (/can't start new thread/.test(message)) {
        return 'Threads are not available in the browser runtime. Use asyncio (await asyncio.gather(...)) for concurrent waits.';
      }
      return undefined;
    case 'EOFError':
      return 'input() is not available in the browser exercises. Use the values given in the exercise instead.';
    case 'ModuleNotFoundError':
    case 'ImportError': {
      const m = /No module named '([^'.]+)/.exec(message);
      const who = m ? `"${m[1]}"` : 'This package';
      return `${who} is not available in the browser runtime; see local setup to run it on your own machine.`;
    }
    default:
      return /Network access is disabled/.test(message)
        ? 'Exercises cannot call the network. Read the provided files instead (they simulate the API responses).'
        : undefined;
  }
}

/**
 * Trim a Pyodide traceback to the learner's own code (line numbers are relative to their editor,
 * because the code is compiled as "<learner>" with no wrapper) and append a one-line hint.
 */
export function friendlyError(tb: string, code: string): string {
  const p = parseTraceback(tb);
  if (!p.type && p.frames.length === 0) return tb.trim();

  const sourceLines = code.split('\n');
  const out: string[] = [];
  const mine = p.frames.filter((f) => isLearnerFile(f.file));
  if (mine.length) out.push('Traceback (most recent call last):');

  const lastFrame = p.frames[p.frames.length - 1];
  for (const f of mine) {
    const where = f.file === '<learner>' ? `Line ${f.line}` : `${f.file.slice(HOME_DIR.length + 1)}, line ${f.line}`;
    out.push(`  ${where}${f.fn && f.fn !== '<module>' ? `, in ${f.fn}` : ''}`);
    if (SYNTAX_TYPES.has(p.type) && f === lastFrame && f.extra.length) {
      out.push(...f.extra);
    } else if (f.file === '<learner>') {
      const src = sourceLines[f.line - 1]?.trim();
      if (src) out.push(`    ${src}`);
    }
  }
  if (lastFrame && !isLearnerFile(lastFrame.file) && mine.length) {
    out.push('  (the error was raised inside library code)');
  }
  out.push(...p.excLines);

  const hint = hintFor(p.type, p.message);
  if (hint) out.push('', `Hint: ${hint}`);
  return out.join('\n');
}

/** Short failure message for one grading test (AssertionError message, or "Type: message"). */
export function testFailureMessage(tb: string): string {
  const p = parseTraceback(tb);
  if (!p.type) return tb.trim().split('\n').pop() ?? 'The check failed.';
  if (p.type === 'AssertionError') return p.message.trim() || 'Assertion failed.';
  const base = p.message.trim() ? `${p.type}: ${p.message.trim()}` : p.type;
  const hint = hintFor(p.type, p.message);
  return hint ? `${base} (${hint})` : base;
}
