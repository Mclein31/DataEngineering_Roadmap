/**
 * Python source (run inside Pyodide, defined in the host namespace) that lets the common asyncio entry points work.
 *
 * Why: the learner's code runs through `runPythonAsync`, i.e. as a task on Pyodide's WebLoop, so the event loop is
 * ALREADY running. Python's own `asyncio.run(main())` therefore raises "cannot be called from a running event loop",
 * and `loop.run_until_complete(main())` returns an unfinished Task instead of the result. Top-level `await` does work
 * (the code is compiled with PyCF_ALLOW_TOP_LEVEL_AWAIT), so a module-level
 *
 *     asyncio.run(main())            ->   (await main())
 *     loop.run_until_complete(x)     ->   (await x)
 *
 * is rewritten textually before compiling. Only calls at module level (not inside def / lambda / class / comprehension,
 * where `await` is illegal) with exactly one positional argument are touched. The edit never adds or removes a line, so
 * traceback line numbers still match the learner's editor. Anything it cannot handle is left alone (original code returned).
 *
 * Kept free of backslashes, backticks and "${" so it can live in a TS template string. Unit-tested in asyncRewrite.test.ts
 * with the host python3 (the AST positions are the same in CPython 3.12+).
 */
export const ASYNC_REWRITE_PY = `
import ast as _ast

_BARRIERS = (_ast.FunctionDef, _ast.AsyncFunctionDef, _ast.Lambda, _ast.ClassDef,
             _ast.ListComp, _ast.SetComp, _ast.DictComp, _ast.GeneratorExp)

def _async_names(tree):
    mods, runs = set(), set()
    for n in _ast.walk(tree):
        if isinstance(n, _ast.Import):
            for a in n.names:
                if a.name == 'asyncio':
                    mods.add(a.asname or 'asyncio')
        elif isinstance(n, _ast.ImportFrom) and n.module == 'asyncio' and n.level == 0:
            for a in n.names:
                if a.name == 'run':
                    runs.add(a.asname or 'run')
    return mods, runs

def _module_calls(node, out):
    for child in _ast.iter_child_nodes(node):
        if isinstance(child, _BARRIERS):
            continue
        if isinstance(child, _ast.Call):
            out.append(child)
        _module_calls(child, out)

def rewrite_async(code):
    try:
        if 'asyncio' not in code and 'run_until_complete' not in code:
            return code
        if chr(13) in code:
            return code
        tree = _ast.parse(code)
        mods, runs = _async_names(tree)
        calls = []
        _module_calls(tree, calls)
        hits = []
        for c in calls:
            f = c.func
            ok = (
                isinstance(f, _ast.Attribute) and (
                    (f.attr == 'run' and isinstance(f.value, _ast.Name) and f.value.id in mods)
                    or f.attr == 'run_until_complete')
            ) or (isinstance(f, _ast.Name) and f.id in runs)
            if ok and len(c.args) == 1 and not c.keywords and not isinstance(c.args[0], _ast.Starred):
                hits.append(c)
        if not hits:
            return code
        raw = code.encode('utf-8')
        starts = [0]
        for i, b in enumerate(raw):
            if b == 10:
                starts.append(i + 1)
        off = lambda line, col: starts[line - 1] + col
        nl = bytes([10])
        edits = []
        last_end = -1
        for c in sorted(hits, key=lambda c: off(c.lineno, c.col_offset)):
            a = c.args[0]
            s, e = off(c.lineno, c.col_offset), off(c.end_lineno, c.end_col_offset)
            if s < last_end:
                continue  # nested inside a call we already rewrite
            last_end = e
            edits.append((s, off(a.lineno, a.col_offset), b'(await ' + nl * (a.lineno - c.lineno)))
            edits.append((off(a.end_lineno, a.end_col_offset), e, nl * (c.end_lineno - a.end_lineno) + b')'))
        out = raw
        for s, e, text in sorted(edits, reverse=True):
            out = out[:s] + text + out[e:]
        result = out.decode('utf-8')
        compile(result, '<learner>', 'exec', flags=_ast.PyCF_ALLOW_TOP_LEVEL_AWAIT)  # still valid? else keep the original
        return result
    except Exception:
        return code
`;
