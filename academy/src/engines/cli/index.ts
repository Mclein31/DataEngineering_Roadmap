import type { CreateShell, Shell, ShellExecResult } from '../types';
import { listCommandNames } from './commands';
import { runProgram } from './exec';
import { DEFAULT_HOME, dirnamePath, normalizePath, seedExerciseFiles, VirtualFS } from './fs';
import { gradeCli } from './grader';
import { createInitialShellState, shellStateMap } from './state';
import type { ShellState } from './state';

function completeLine(state: ShellState, partial: string): string[] {
  const home = state.env.get('HOME') ?? DEFAULT_HOME;

  // Find boundary after last command separator (|, ;, &&, ||) or whitespace
  let lastSepIdx = -1;
  let inS = false;
  let inD = false;
  for (let i = 0; i < partial.length; i++) {
    const ch = partial[i];
    if (!inS && ch === '\\') {
      i++;
      continue;
    }
    if (!inD && ch === "'") inS = !inS;
    else if (!inS && ch === '"') inD = !inD;
    else if (!inS && !inD) {
      if (ch === '|' || ch === ';') {
        lastSepIdx = i;
      } else if (ch === '&' && partial[i + 1] === '&') {
        lastSepIdx = i + 1;
        i++;
      }
    }
  }

  const segment = partial.slice(lastSepIdx + 1);
  const trimmedLeft = segment.replace(/^[ \t]+/, '');
  const spaceIdx = trimmedLeft.search(/[ \t]/);
  const inCommandPos = spaceIdx === -1 && !trimmedLeft.includes('/');

  // Locate current token prefix
  let tokenStart = partial.length;
  while (tokenStart > lastSepIdx + 1 && partial[tokenStart - 1] !== ' ' && partial[tokenStart - 1] !== '\t') {
    tokenStart--;
  }
  const linePrefix = partial.slice(0, tokenStart);
  const token = partial.slice(tokenStart);

  if (inCommandPos) {
    const candidates = new Set<string>([
      ...listCommandNames(),
      ...state.aliases.keys(),
      ...Array.from(state.functions.keys()),
    ]);
    return Array.from(candidates)
      .filter((cmd) => cmd.startsWith(token))
      .sort()
      .map((cmd) => linePrefix + cmd);
  }

  // Path completion
  let dirPart = '';
  let basePrefix = token;
  const lastSlash = token.lastIndexOf('/');
  if (lastSlash !== -1) {
    dirPart = token.slice(0, lastSlash + 1);
    basePrefix = token.slice(lastSlash + 1);
  }

  let searchDirAbs: string;
  if (dirPart === '') {
    searchDirAbs = state.cwd;
  } else if (dirPart === '~/' || dirPart.startsWith('~/')) {
    searchDirAbs = normalizePath(dirPart, state.cwd, home);
  } else {
    searchDirAbs = normalizePath(dirPart, state.cwd, home);
  }

  const entries = state.fs.listDir(searchDirAbs);
  if (!entries) {
    // Fallback if dirPart ended cleanly without trailing slash check
    const parentAlt = dirnamePath(searchDirAbs);
    void parentAlt;
    return [];
  }

  const showDotfiles = basePrefix.startsWith('.');
  const out: string[] = [];
  for (const entry of entries) {
    if (!showDotfiles && entry.name.startsWith('.')) continue;
    if (!entry.name.startsWith(basePrefix)) continue;
    const suffix = entry.type === 'dir' ? '/' : '';
    out.push(`${linePrefix}${dirPart}${entry.name}${suffix}`);
  }
  return out.sort();
}

export const createShell: CreateShell = (fs, cwd = DEFAULT_HOME): Shell => {
  const vfs = VirtualFS.createSeeded();
  const initialCwd = normalizePath(cwd || DEFAULT_HOME, '/', DEFAULT_HOME);
  seedExerciseFiles(vfs, fs, initialCwd);
  vfs.useWallClock(); // seeded files keep their fixed times; new and modified files get the current time
  const state = createInitialShellState(vfs, initialCwd);

  const shell: Shell = {
    exec(line: string): ShellExecResult {
      const trimmed = line.trim();
      if (trimmed !== '') {
        state.history.push(line);
      }
      state.loopCounter = 0;

      const res = runProgram(state, line);
      const output = res.stdout + res.stderr;
      if (output) {
        state.transcript += output;
      }
      return { output, exitCode: res.exitCode };
    },

    get cwd(): string {
      return state.cwd;
    },

    get history(): string[] {
      return state.history.slice();
    },

    get transcript(): string {
      return state.transcript;
    },

    snapshot(): Record<string, string | null> {
      return state.fs.snapshot();
    },

    complete(partial: string): string[] {
      return completeLine(state, partial);
    },
  };

  shellStateMap.set(shell, state);
  return shell;
};

export { gradeCli };
