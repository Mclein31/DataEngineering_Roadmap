import { describe, expect, it } from 'vitest';
import {
  appendCapped,
  friendlyError,
  hintFor,
  isCleanExit,
  isTextContent,
  normalizeVirtualPath,
  parseTraceback,
  partitionPackages,
  testFailureMessage,
  timeoutMessage,
} from './helpers';

const PYODIDE_FRAMES = `Traceback (most recent call last):
  File "/lib/python312.zip/_pyodide/_base.py", line 574, in eval_code_async
    await CodeRunner(
  File "/lib/python312.zip/_pyodide/_base.py", line 396, in run_async
    coroutine = eval(self.code, globals, locals)
                ^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^
`;

describe('traceback trimming', () => {
  it('keeps only learner frames, quotes the learner source line and appends a hint', () => {
    const code = 'rows = {"a": 1}\nx = 2\nprint(rows["b"])';
    const tb = `${PYODIDE_FRAMES}  File "<learner>", line 3, in <module>\nKeyError: 'b'\n`;
    const out = friendlyError(tb, code);
    expect(out).toContain('Line 3');
    expect(out).toContain('print(rows["b"])');
    expect(out).toContain("KeyError: 'b'");
    expect(out).not.toContain('_pyodide');
    expect(out).toContain('Hint:');
  });

  it('shows function names and drops library frames but notes them', () => {
    const code = 'import json\ndef f():\n    return json.loads("{")\nf()';
    const tb = `${PYODIDE_FRAMES}  File "<learner>", line 4, in <module>
  File "<learner>", line 3, in f
  File "/lib/python312.zip/json/__init__.py", line 346, in loads
  File "/lib/python312.zip/json/decoder.py", line 355, in raw_decode
json.decoder.JSONDecodeError: Expecting property name enclosed in double quotes: line 1 column 2 (char 1)
`;
    const out = friendlyError(tb, code);
    expect(out).toContain('Line 4');
    expect(out).toContain('Line 3, in f');
    expect(out).toContain('return json.loads("{")');
    expect(out).toContain('raised inside library code');
    expect(out).not.toContain('decoder.py');
  });

  it('keeps the caret block for syntax errors', () => {
    const tb = `${PYODIDE_FRAMES}  File "<learner>", line 2
    print("x"
         ^
SyntaxError: '(' was never closed
`;
    const out = friendlyError(tb, 'a = 1\nprint("x"');
    expect(out).toContain('    print("x"');
    expect(out).toContain('^');
    expect(out).toContain("SyntaxError: '(' was never closed");
    expect(out).toContain('Hint:');
  });

  it('parses chained exceptions by their last segment', () => {
    const tb = `Traceback (most recent call last):
  File "<learner>", line 1, in <module>
KeyError: 'a'

During handling of the above exception, another exception occurred:

Traceback (most recent call last):
  File "<learner>", line 3, in <module>
ValueError: bad
`;
    const p = parseTraceback(tb);
    expect(p.type).toBe('ValueError');
    expect(p.frames).toHaveLength(1);
    expect(p.frames[0].line).toBe(3);
  });

  it('passes through text that is not a Python traceback', () => {
    expect(friendlyError('  weird failure \n', 'x')).toBe('weird failure');
  });

  it('detects a clean sys.exit()', () => {
    expect(isCleanExit('Traceback (most recent call last):\n  File "<learner>", line 1, in <module>\nSystemExit\n')).toBe(true);
    expect(isCleanExit('Traceback (most recent call last):\n  File "<learner>", line 1, in <module>\nSystemExit: 1\n')).toBe(false);
  });
});

describe('hints', () => {
  it('maps common errors', () => {
    expect(hintFor('NameError', "name 'total' is not defined")).toContain("'total'");
    expect(hintFor('IndentationError', 'unexpected indent')).toMatch(/indent/i);
    expect(hintFor('KeyError', "'x'")).toMatch(/get/);
    expect(hintFor('TypeError', "'NoneType' object is not subscriptable")).toMatch(/None/);
    expect(hintFor('ModuleNotFoundError', "No module named 'sklearn'")).toBe(
      '"sklearn" is not available in the browser runtime; see local setup to run it on your own machine.',
    );
    expect(hintFor('Whatever', 'x')).toBeUndefined();
    expect(hintFor('RuntimeError', 'asyncio.run() cannot be called from a running event loop')).toMatch(/await main\(\)/);
    expect(hintFor('RuntimeError', "can't start new thread")).toMatch(/Threads/);
    expect(hintFor('RuntimeError', 'something else')).toBeUndefined();
  });

  it('has no hint for an unrelated TypeError', () => {
    expect(hintFor('TypeError', 'f() takes 1 positional argument but 2 were given')).toBeUndefined();
  });

  it('explains blocked network access', () => {
    expect(hintFor('Error', 'Network access is disabled in exercises.')).toMatch(/provided files/);
  });
});

describe('test failure messages', () => {
  it('uses the AssertionError message', () => {
    expect(testFailureMessage('Traceback (most recent call last):\n  File "<test>", line 1, in <module>\nAssertionError: expected 3 rows, got 2\n')).toBe(
      'expected 3 rows, got 2',
    );
  });
  it('falls back for a bare assert', () => {
    expect(testFailureMessage('Traceback (most recent call last):\n  File "<test>", line 1, in <module>\nAssertionError\n')).toBe('Assertion failed.');
  });
  it('reports other exceptions with type and hint', () => {
    const m = testFailureMessage('Traceback (most recent call last):\n  File "<test>", line 1, in <module>\nNameError: name \'clean\' is not defined\n');
    expect(m).toMatch(/^NameError: name 'clean' is not defined/);
    expect(m).toContain('Check the spelling');
  });
});

describe('small helpers', () => {
  it('formats the timeout message', () => {
    expect(timeoutMessage(10000)).toBe('Execution stopped after 10 s (infinite loop?)');
    expect(timeoutMessage(2500)).toBe('Execution stopped after 2.5 s (infinite loop?)');
  });

  it('caps captured output', () => {
    expect(appendCapped('ab', 'cd', 10)).toBe('abcd');
    const capped = appendCapped('abcde', 'fghijklm', 8);
    expect(capped.startsWith('abcdefgh')).toBe(true);
    expect(capped).toContain('[output truncated]');
    expect(appendCapped(capped, 'more', 8)).toBe(capped);
  });

  it('normalizes virtual paths and rejects escapes', () => {
    expect(normalizeVirtualPath('data/orders.csv')).toBe('data/orders.csv');
    expect(normalizeVirtualPath('./a//b.txt')).toBe('a/b.txt');
    expect(normalizeVirtualPath('/home/pyodide/x/y.py')).toBe('x/y.py');
    expect(normalizeVirtualPath('../etc/passwd')).toBeNull();
    expect(normalizeVirtualPath('a/../../b')).toBeNull();
    expect(normalizeVirtualPath('/etc/passwd')).toBeNull();
    expect(normalizeVirtualPath('')).toBeNull();
  });

  it('only returns small UTF-8 text files', () => {
    expect(isTextContent(new TextEncoder().encode('id,name\n1,Ana\n'))).toBe(true);
    expect(isTextContent(new Uint8Array([0x89, 0x50, 0x00, 0x47]))).toBe(false);
    expect(isTextContent(new Uint8Array([0xff, 0xfe, 0xfd]))).toBe(false);
    expect(isTextContent(new Uint8Array(200 * 1024 + 1).fill(97))).toBe(false);
    expect(isTextContent(new Uint8Array(200 * 1024).fill(97))).toBe(true);
  });
});

describe('package plan', () => {
  it('loads from the distribution by default and rejects bad names', () => {
    expect(partitionPackages(['pandas', 'numpy', 'pandas', 'Bad Name!'])).toEqual({
      load: ['pandas', 'numpy'],
      micropip: [],
      invalid: ['Bad Name!'],
    });
  });
  it('routes allow-listed packages to micropip only', () => {
    expect(partitionPackages(['pandas', 'tabulate'], ['Tabulate'])).toEqual({
      load: ['pandas'],
      micropip: ['tabulate'],
      invalid: [],
    });
  });
});
