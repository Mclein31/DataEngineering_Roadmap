import { canExec, canRead, hasUnescapedGlob, normalizePath } from './fs';
import {
  evalArith,
  parseShell,
  ParseError,
} from './parser';
import type { Redirect, Stmt, Word, WordPart } from './parser';
import {
  BreakSignal,
  ContinueSignal,
  ExitSignal,
  ReturnSignal,
  RuntimeLimitError,
} from './state';
import type { CommandContext, ShellState, SubExecResult } from './state';
import { findClosestCommand, getCommandEntry } from './commands';

const MAX_LOOP_ITERATIONS = 10_000;
const MAX_CALL_DEPTH = 64;

interface IoStreams {
  stdin: string;
  hasStdin: boolean;
  stdoutBuf: string[];
  stderrBuf: string[];
}

export function runProgram(state: ShellState, source: string, stdin = '', hasStdin = false): SubExecResult {
  const io: IoStreams = { stdin, hasStdin, stdoutBuf: [], stderrBuf: [] };
  let stmt: Stmt | null;
  try {
    stmt = parseShell(source);
  } catch (err) {
    if (err instanceof ParseError) {
      return { stdout: '', stderr: err.message + '\n', exitCode: 2 };
    }
    return { stdout: '', stderr: String(err) + '\n', exitCode: 2 };
  }

  if (!stmt) {
    return { stdout: '', stderr: '', exitCode: state.lastExitCode };
  }

  try {
    const code = execStmt(state, stmt, io);
    state.lastExitCode = code;
    return { stdout: io.stdoutBuf.join(''), stderr: io.stderrBuf.join(''), exitCode: code };
  } catch (err) {
    if (err instanceof ExitSignal) {
      state.lastExitCode = err.code;
      return { stdout: io.stdoutBuf.join(''), stderr: io.stderrBuf.join(''), exitCode: err.code };
    }
    if (err instanceof RuntimeLimitError || err instanceof ParseError) {
      io.stderrBuf.push(err.message + '\n');
      state.lastExitCode = 1;
      return { stdout: io.stdoutBuf.join(''), stderr: io.stderrBuf.join(''), exitCode: 1 };
    }
    throw err;
  }
}

function getVarValue(state: ShellState, name: string): string | undefined {
  if (name === '?') return String(state.lastExitCode);
  if (name === '$') return '1042';
  const topFrame = state.posArgsStack[state.posArgsStack.length - 1];
  if (topFrame) {
    if (name === '0') return topFrame.argv0;
    if (name === '#') return String(topFrame.args.length);
    if (name === '@' || name === '*') return topFrame.args.join(' ');
    if (/^\d+$/.test(name)) {
      const idx = parseInt(name, 10);
      return idx === 0 ? topFrame.argv0 : topFrame.args[idx - 1];
    }
  }
  return state.env.get(name);
}

function expandPart(state: ShellState, part: WordPart): string {
  switch (part.kind) {
    case 'literal':
      return part.text;
    case 'arith': {
      const val = evalArith(
        part.expr,
        (n) => getVarValue(state, n),
        (n, v) => state.env.set(n, v)
      );
      return String(val);
    }
    case 'cmdsub': {
      const subRes = runProgram(state, part.code, '', false);
      let out = subRes.stdout;
      while (out.endsWith('\n')) out = out.slice(0, -1);
      return out;
    }
    case 'var': {
      const raw = getVarValue(state, part.name);
      if (!part.modifier) return raw ?? '';
      if (part.modifier.op === 'len') return String((raw ?? '').length);
      const isSet = raw !== undefined;
      const isNonEmpty = raw !== undefined && raw !== '';
      const argVal = part.modifier.arg.map((p) => expandPart(state, p)).join('');

      switch (part.modifier.op) {
        case ':-':
          return isNonEmpty ? raw! : argVal;
        case '-':
          return isSet ? raw! : argVal;
        case ':+':
          return isNonEmpty ? argVal : '';
        case '+':
          return isSet ? argVal : '';
        case ':=':
          if (!isNonEmpty) {
            state.env.set(part.name, argVal);
            return argVal;
          }
          return raw!;
      }
    }
  }
}

function expandWordScalar(state: ShellState, word: Word): string {
  const home = state.env.get('HOME') ?? '/home/learner';
  let out = '';
  for (let i = 0; i < word.parts.length; i++) {
    const p = word.parts[i];
    if (i === 0 && p.kind === 'literal' && !p.quoted) {
      if (p.text === '~') out += home;
      else if (p.text.startsWith('~/')) out += home + p.text.slice(1);
      else out += p.text;
    } else {
      out += expandPart(state, p);
    }
  }
  return out;
}

function expandWords(state: ShellState, words: Word[]): string[] {
  const home = state.env.get('HOME') ?? '/home/learner';
  const result: string[] = [];

  for (const word of words) {
    // Special case: "$@" preserves separate positional args
    if (word.parts.length === 1 && word.parts[0].kind === 'var' && word.parts[0].name === '@' && word.parts[0].quoted) {
      const top = state.posArgsStack[state.posArgsStack.length - 1];
      if (top) result.push(...top.args);
      continue;
    }

    // Build chunks tracking whether each piece was quoted (to control word splitting and globbing)
    let currentStr = '';
    let hasUnquotedGlobChar = false;
    let producedAny = false;
    const splitTokens: { text: string; globbable: boolean }[] = [];

    for (let i = 0; i < word.parts.length; i++) {
      const p = word.parts[i];
      let text = '';
      if (i === 0 && p.kind === 'literal' && !p.quoted) {
        if (p.text === '~' && word.parts.length === 1) text = home;
        else if (p.text.startsWith('~/')) text = home + p.text.slice(1);
        else text = p.text;
      } else {
        text = expandPart(state, p);
      }

      if (p.quoted) {
        producedAny = true;
        currentStr += text;
      } else if (p.kind === 'literal') {
        producedAny = true;
        if (hasUnescapedGlob(text)) hasUnquotedGlobChar = true;
        currentStr += text;
      } else {
        // Unquoted variable/cmdsub expansion -> word split on whitespace
        const trimmed = text;
        if (trimmed === '') continue;
        const pieces = trimmed.split(/\s+/);
        for (let k = 0; k < pieces.length; k++) {
          const piece = pieces[k];
          if (k > 0) {
            if (producedAny || currentStr.length > 0) {
              splitTokens.push({ text: currentStr, globbable: hasUnquotedGlobChar });
            }
            currentStr = '';
            hasUnquotedGlobChar = false;
            producedAny = false;
          }
          if (piece.length > 0) {
            producedAny = true;
            if (hasUnescapedGlob(piece)) hasUnquotedGlobChar = true;
            currentStr += piece;
          }
        }
      }
    }

    if (producedAny || currentStr.length > 0) {
      splitTokens.push({ text: currentStr, globbable: hasUnquotedGlobChar });
    }

    for (const tok of splitTokens) {
      if (tok.globbable) {
        const matches = state.fs.expandGlob(tok.text, state.cwd, home);
        if (matches.length > 0) {
          result.push(...matches);
          continue;
        }
      }
      result.push(tok.text);
    }
  }

  return result;
}

function execStmt(state: ShellState, stmt: Stmt, io: IoStreams): number {
  switch (stmt.type) {
    case 'sequence': {
      let code = state.lastExitCode;
      for (const s of stmt.statements) {
        code = execStmt(state, s, io);
        state.lastExitCode = code;
      }
      return code;
    }

    case 'logical': {
      const leftCode = execStmt(state, stmt.left, io);
      state.lastExitCode = leftCode;
      if (stmt.op === '&&') {
        if (leftCode === 0) {
          const rightCode = execStmt(state, stmt.right, io);
          state.lastExitCode = rightCode;
          return rightCode;
        }
        return leftCode;
      }
      if (leftCode !== 0) {
        const rightCode = execStmt(state, stmt.right, io);
        state.lastExitCode = rightCode;
        return rightCode;
      }
      return leftCode;
    }

    case 'pipeline': {
      let currentStdin = io.stdin;
      let currentHasStdin = io.hasStdin;
      let lastCode = 0;

      for (let i = 0; i < stmt.commands.length; i++) {
        const isLast = i === stmt.commands.length - 1;
        const stageOut: string[] = [];
        const stageIo: IoStreams = {
          stdin: currentStdin,
          hasStdin: currentHasStdin,
          stdoutBuf: isLast ? io.stdoutBuf : stageOut,
          stderrBuf: io.stderrBuf,
        };
        lastCode = execStmt(state, stmt.commands[i], stageIo);
        state.lastExitCode = lastCode;
        if (!isLast) {
          currentStdin = stageOut.join('');
          currentHasStdin = true;
        }
      }

      return stmt.negated ? (lastCode === 0 ? 1 : 0) : lastCode;
    }

    case 'funcdef': {
      state.functions.set(stmt.name, stmt.body);
      return 0;
    }

    case 'group': {
      return withRedirects(state, stmt.redirects, io, (innerIo) => {
        if (!stmt.subshell) {
          return execStmt(state, stmt.body, innerIo);
        }
        // Subshell: save cwd and env, restore after
        const savedCwd = state.cwd;
        const savedPrev = state.prevCwd;
        const savedEnv = new Map(state.env);
        const savedExported = new Set(state.exported);
        try {
          return execStmt(state, stmt.body, innerIo);
        } finally {
          state.cwd = savedCwd;
          state.prevCwd = savedPrev;
          state.env = savedEnv;
          state.exported = savedExported;
        }
      });
    }

    case 'if': {
      return withRedirects(state, stmt.redirects, io, (innerIo) => {
        for (const br of stmt.branches) {
          const condCode = execStmt(state, br.cond, { ...innerIo, stdoutBuf: innerIo.stdoutBuf, stderrBuf: innerIo.stderrBuf });
          if (condCode === 0) {
            return execStmt(state, br.body, innerIo);
          }
        }
        if (stmt.elseBody) {
          return execStmt(state, stmt.elseBody, innerIo);
        }
        return 0;
      });
    }

    case 'for': {
      return withRedirects(state, stmt.redirects, io, (innerIo) => {
        const list =
          stmt.items === null
            ? (state.posArgsStack[state.posArgsStack.length - 1]?.args ?? [])
            : expandWords(state, stmt.items);
        let code = 0;
        for (const val of list) {
          if (++state.loopCounter > MAX_LOOP_ITERATIONS) {
            throw new RuntimeLimitError('bash: loop iteration limit exceeded (10000)');
          }
          state.env.set(stmt.varName, val);
          try {
            code = execStmt(state, stmt.body, innerIo);
          } catch (sig) {
            if (sig instanceof BreakSignal) {
              if (sig.levels > 1) throw new BreakSignal(sig.levels - 1);
              break;
            }
            if (sig instanceof ContinueSignal) {
              if (sig.levels > 1) throw new ContinueSignal(sig.levels - 1);
              continue;
            }
            throw sig;
          }
        }
        return code;
      });
    }

    case 'while': {
      return withRedirects(state, stmt.redirects, io, (innerIo) => {
        let code = 0;
        while (true) {
          if (++state.loopCounter > MAX_LOOP_ITERATIONS) {
            throw new RuntimeLimitError('bash: loop iteration limit exceeded (10000)');
          }
          const condCode = execStmt(state, stmt.cond, innerIo);
          const shouldRun = stmt.until ? condCode !== 0 : condCode === 0;
          if (!shouldRun) break;
          try {
            code = execStmt(state, stmt.body, innerIo);
          } catch (sig) {
            if (sig instanceof BreakSignal) {
              if (sig.levels > 1) throw new BreakSignal(sig.levels - 1);
              break;
            }
            if (sig instanceof ContinueSignal) {
              if (sig.levels > 1) throw new ContinueSignal(sig.levels - 1);
              continue;
            }
            throw sig;
          }
        }
        return code;
      });
    }

    case 'simple': {
      // Bare variable assignments (no command words)
      if (stmt.words.length === 0) {
        return withRedirects(state, stmt.redirects, io, () => {
          for (const a of stmt.assignments) {
            const val = expandWordScalar(state, a.value);
            state.env.set(a.name, val);
          }
          return 0;
        });
      }

      let argv = expandWords(state, stmt.words);
      if (argv.length === 0) return 0;

      // Alias expansion (only if first word wasn't quoted and is in alias map)
      const firstPartQuoted = stmt.words[0]?.parts.some((p) => p.quoted) ?? false;
      if (!firstPartQuoted && state.aliases.has(argv[0])) {
        const expandedAlias = expandAliasTokens(state, argv[0]);
        if (expandedAlias.length > 0) {
          argv = [...expandedAlias, ...argv.slice(1)];
        }
      }

      // Temporary prefix env assignments for this command only
      const savedTempEnv = new Map<string, string | undefined>();
      for (const a of stmt.assignments) {
        savedTempEnv.set(a.name, state.env.get(a.name));
        state.env.set(a.name, expandWordScalar(state, a.value));
      }

      try {
        return withRedirects(state, stmt.redirects, io, (innerIo) => {
          return runArgv(state, argv, innerIo);
        });
      } finally {
        for (const [k, old] of savedTempEnv.entries()) {
          if (old === undefined) state.env.delete(k);
          else state.env.set(k, old);
        }
      }
    }
  }
}

function expandAliasTokens(state: ShellState, name: string): string[] {
  const seen = new Set<string>();
  let current = name;
  const result: string[] = [];

  while (state.aliases.has(current) && !seen.has(current)) {
    seen.add(current);
    const body = state.aliases.get(current)!;
    const stmt = parseShell(body);
    if (!stmt || stmt.type !== 'simple') break;
    const expanded = expandWords(state, stmt.words);
    if (expanded.length === 0) break;
    if (state.aliases.has(expanded[0]) && !seen.has(expanded[0])) {
      result.push(...expanded.slice(1));
      current = expanded[0];
      // Prepend remaining parts cleanly in reverse order
      return [...expandAliasTokens(state, expanded[0]), ...expanded.slice(1)];
    }
    return expanded;
  }
  return result;
}

function withRedirects(
  state: ShellState,
  redirects: Redirect[],
  outerIo: IoStreams,
  fn: (innerIo: IoStreams) => number
): number {
  if (redirects.length === 0) {
    return fn(outerIo);
  }

  const home = state.env.get('HOME') ?? '/home/learner';
  let stdin = outerIo.stdin;
  let hasStdin = outerIo.hasStdin;
  let stdoutTarget: { path: string; append: boolean } | null = null;
  let stderrTarget: { path: string; append: boolean } | null = null;
  let stderrToStdout = false;
  let stdoutToStderr = false;

  for (const r of redirects) {
    if (r.type === '2>&1') {
      stderrToStdout = true;
      continue;
    }
    if (r.type === '1>&2') {
      stdoutToStderr = true;
      continue;
    }

    const rawTarget = r.target ? expandWordScalar(state, r.target) : '';
    if (r.type === '<<<') {
      stdin = rawTarget + '\n';
      hasStdin = true;
      continue;
    }

    const abs = normalizePath(rawTarget, state.cwd, home);
    if (r.type === '<') {
      const rd = state.fs.readFile(abs, 'learner');
      if (!rd.ok) {
        outerIo.stderrBuf.push(`bash: ${rd.error}\n`);
        return 1;
      }
      stdin = rd.value ?? '';
      hasStdin = true;
    } else if (r.type === '>' || r.type === '>>') {
      stdoutTarget = { path: abs, append: r.type === '>>' };
      stderrToStdout = false;
    } else if (r.type === '2>' || r.type === '2>>') {
      stderrTarget = { path: abs, append: r.type === '2>>' };
      stderrToStdout = false;
    } else if (r.type === '&>') {
      stdoutTarget = { path: abs, append: false };
      stderrTarget = { path: abs, append: false };
    }
  }

  const localOut: string[] = [];
  const localErr: string[] = [];

  const innerIo: IoStreams = {
    stdin,
    hasStdin,
    stdoutBuf: stdoutTarget || stdoutToStderr ? localOut : outerIo.stdoutBuf,
    stderrBuf: stderrTarget || stderrToStdout ? localErr : outerIo.stderrBuf,
  };

  let code = 0;
  try {
    code = fn(innerIo);
  } finally {
    const outText = localOut.join('');
    const errText = localErr.join('');

    if (stdoutToStderr && outText) {
      if (stderrTarget) {
        state.fs.writeFile(stderrTarget.path, outText, { append: stderrTarget.append, user: 'learner' });
      } else {
        outerIo.stderrBuf.push(outText);
      }
    } else if (stdoutTarget) {
      const combined = stdoutTarget.path === stderrTarget?.path ? outText + errText : outText;
      const wr = state.fs.writeFile(stdoutTarget.path, combined, { append: stdoutTarget.append, user: 'learner' });
      if (!wr.ok) {
        outerIo.stderrBuf.push(`bash: ${wr.error}\n`);
        code = 1;
      }
    }

    if (stderrToStdout && errText) {
      if (stdoutTarget) {
        state.fs.writeFile(stdoutTarget.path, errText, { append: true, user: 'learner' });
      } else {
        outerIo.stdoutBuf.push(errText);
      }
    } else if (stderrTarget && stderrTarget.path !== stdoutTarget?.path) {
      const wr = state.fs.writeFile(stderrTarget.path, errText, { append: stderrTarget.append, user: 'learner' });
      if (!wr.ok) {
        outerIo.stderrBuf.push(`bash: ${wr.error}\n`);
        code = 1;
      }
    }
  }

  return code;
}

function runArgv(state: ShellState, argv: string[], io: IoStreams): number {
  const cmdName = argv[0];
  const args = argv.slice(1);

  // 1. User-defined shell function
  const funcBody = state.functions.get(cmdName) as Stmt | undefined;
  if (funcBody) {
    if (state.callDepth >= MAX_CALL_DEPTH) {
      throw new RuntimeLimitError(`bash: ${cmdName}: maximum function recursion depth (${MAX_CALL_DEPTH}) exceeded`);
    }
    state.callDepth++;
    state.posArgsStack.push({ argv0: cmdName, args });
    try {
      return execStmt(state, funcBody, io);
    } catch (sig) {
      if (sig instanceof ReturnSignal) {
        return sig.code;
      }
      throw sig;
    } finally {
      state.posArgsStack.pop();
      state.callDepth--;
    }
  }

  // 2. Built-in or simulated command
  const entry = getCommandEntry(cmdName);
  if (entry) {
    const ctx: CommandContext = {
      state,
      stdin: io.stdin,
      hasStdin: io.hasStdin,
      stdout: (chunk: string) => io.stdoutBuf.push(chunk),
      stderr: (chunk: string) => io.stderrBuf.push(chunk),
      runCommand: (subArgv, subStdin, subHasStdin) => {
        const subIo: IoStreams = { stdin: subStdin, hasStdin: subHasStdin, stdoutBuf: [], stderrBuf: [] };
        const exitCode = runArgv(state, subArgv, subIo);
        return { stdout: subIo.stdoutBuf.join(''), stderr: subIo.stderrBuf.join(''), exitCode };
      },
      runScript: (code, argv0, scriptArgs, newScope = true) => {
        return runScriptBlock(state, code, argv0, scriptArgs, io.stdin, io.hasStdin, newScope);
      },
    };
    return entry.handler(args, ctx);
  }

  // 3. Executable path (contains '/')
  if (cmdName.includes('/')) {
    const home = state.env.get('HOME') ?? '/home/learner';
    const abs = normalizePath(cmdName, state.cwd, home);
    const res = state.fs.resolve(abs, { followSymlinks: true });
    if (!res) {
      io.stderrBuf.push(`bash: ${cmdName}: No such file or directory\n`);
      return 127;
    }
    if (res.node.type === 'dir') {
      io.stderrBuf.push(`bash: ${cmdName}: Is a directory\n`);
      return 126;
    }
    if (!canExec(res.node)) {
      io.stderrBuf.push(`bash: ${cmdName}: Permission denied\n`);
      return 126;
    }
    if (!canRead(res.node)) {
      io.stderrBuf.push(`bash: ${cmdName}: Permission denied\n`);
      return 126;
    }
    const sub = runScriptBlock(state, res.node.content ?? '', cmdName, args, io.stdin, io.hasStdin, true);
    if (sub.stdout) io.stdoutBuf.push(sub.stdout);
    if (sub.stderr) io.stderrBuf.push(sub.stderr);
    return sub.exitCode;
  }

  // 4. Unknown command -> exit 127 + "did you mean" suggestion
  const suggestion = findClosestCommand(cmdName, Array.from(state.functions.keys()));
  io.stderrBuf.push(`bash: ${cmdName}: command not found\n`);
  if (suggestion) {
    io.stderrBuf.push(`Did you mean '${suggestion}'?\n`);
  }
  return 127;
}

function runScriptBlock(
  state: ShellState,
  code: string,
  argv0: string,
  args: string[],
  stdin: string,
  hasStdin: boolean,
  newScope: boolean
): SubExecResult {
  if (state.callDepth >= MAX_CALL_DEPTH) {
    return { stdout: '', stderr: `bash: maximum script nesting depth (${MAX_CALL_DEPTH}) exceeded\n`, exitCode: 1 };
  }

  // Strip optional shebang line (already processed as comment by parser too, keep line numbers clean)
  const savedCwd = state.cwd;
  const savedPrev = state.prevCwd;
  const savedEnv = newScope ? new Map(state.env) : null;
  const savedExported = newScope ? new Set(state.exported) : null;
  const savedFuncs = newScope ? new Map(state.functions) : null;

  state.callDepth++;
  state.posArgsStack.push({ argv0, args });

  try {
    return runProgram(state, code, stdin, hasStdin);
  } finally {
    state.posArgsStack.pop();
    state.callDepth--;
    if (newScope && savedEnv && savedExported && savedFuncs) {
      state.cwd = savedCwd;
      state.prevCwd = savedPrev;
      state.env = savedEnv;
      state.exported = savedExported;
      state.functions = savedFuncs;
    }
  }
}
