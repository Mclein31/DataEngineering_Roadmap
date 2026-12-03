import { spawnSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import { ASYNC_REWRITE_PY } from './asyncRewrite';

/**
 * The rewriter is Python source that runs inside Pyodide. These tests run the same source with the host python3
 * (no Pyodide): the ast module and its positions behave identically in CPython 3.12+. Skipped when python3 is missing.
 * The behaviour inside real Pyodide (asyncio.run, gather with sleeps, pydantic, polars, duckdb) is proven by
 * scripts/validate-pyodide.ts; see docs/PYTHON_ENGINE.md.
 */
const probe = spawnSync('python3', ['-I', '-c', 'import sys; sys.exit(0 if sys.version_info >= (3, 12) else 1)']);
const hasPython = probe.status === 0;

function rewrite(code: string): string {
  const driver = `${ASYNC_REWRITE_PY}
import sys, json
sys.stdout.write(json.dumps(rewrite_async(json.loads(sys.stdin.read()))))
`;
  const r = spawnSync('python3', ['-I', '-c', driver], { input: JSON.stringify(code), encoding: 'utf8' });
  if (r.status !== 0) throw new Error(r.stderr);
  return JSON.parse(r.stdout) as string;
}

describe.skipIf(!hasPython)('asyncio.run rewrite (host python3)', () => {
  it('turns a module-level asyncio.run(main()) into a top-level await', () => {
    const out = rewrite('import asyncio\nasync def main():\n    return 1\nresult = asyncio.run(main())\n');
    expect(out).toBe('import asyncio\nasync def main():\n    return 1\nresult = (await main())\n');
  });

  it('handles aliases, from-imports, run_until_complete and calls inside if/try/with/for', () => {
    const out = rewrite(
      [
        'import asyncio as aio',
        'from asyncio import run as go',
        'if True:',
        '    aio.run(a())',
        'try:',
        '    go(b())',
        'finally:',
        '    loop.run_until_complete(c())',
        '',
      ].join('\n'),
    );
    expect(out).toContain('    (await a())');
    expect(out).toContain('    (await b())');
    expect(out).toContain('    (await c())');
    expect(out).not.toMatch(/aio\.run|go\(|run_until_complete/);
  });

  it('keeps every line number (multi-line calls) and non-ASCII text intact', () => {
    const code = "import asyncio\nprint('é ü')\nx = asyncio.run(\n    main()\n)  # ñ\n";
    const out = rewrite(code);
    expect(out.split('\n').length).toBe(code.split('\n').length);
    expect(out).toContain("print('é ü')");
    expect(out).toContain('# ñ');
    expect(out).toContain('(await');
    expect(out).not.toContain('asyncio.run');
  });

  it('leaves calls where await is illegal: inside def, lambda, class and comprehensions', () => {
    const code = [
      'import asyncio',
      'def f():',
      '    return asyncio.run(main())',
      'g = lambda: asyncio.run(main())',
      'class C:',
      '    x = asyncio.run(main())',
      'y = [asyncio.run(main()) for _ in range(2)]',
      '',
    ].join('\n');
    expect(rewrite(code)).toBe(code);
  });

  it('leaves unsupported shapes alone: keyword arguments, several arguments, other receivers', () => {
    const code = 'import asyncio\nasyncio.run(main(), debug=True)\nasyncio.run(*args)\nother.run(main())\nasyncio.gather(a(), b())\n';
    expect(rewrite(code)).toBe(code);
  });

  it('returns code unchanged when it does not mention asyncio, has CR characters, or does not parse', () => {
    const plain = 'x = 1\nprint(x)\n';
    expect(rewrite(plain)).toBe(plain);
    const crlf = 'import asyncio\r\nasyncio.run(main())\r\n';
    expect(rewrite(crlf)).toBe(crlf);
    const broken = 'import asyncio\nasyncio.run(main(\n';
    expect(rewrite(broken)).toBe(broken);
  });

  it('rewrites only the outer call when asyncio.run calls are nested', () => {
    const out = rewrite('import asyncio\nasyncio.run(asyncio.run(m()))\n');
    expect(out).toBe('import asyncio\n(await asyncio.run(m()))\n');
  });
});
