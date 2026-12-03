import type { Shell } from '../types';
import { VirtualFS, DEFAULT_HOME } from './fs';

export interface SimulatedProcess {
  pid: number;
  user: string;
  cpu: string;
  mem: string;
  vsz: number;
  rss: number;
  tty: string;
  stat: string;
  start: string;
  time: string;
  command: string;
}

export interface ShellState {
  fs: VirtualFS;
  cwd: string;
  prevCwd: string;
  env: Map<string, string>;
  exported: Set<string>;
  aliases: Map<string, string>;
  functions: Map<string, unknown>;
  history: string[];
  transcript: string;
  lastExitCode: number;
  installedPackages: Set<string>;
  procs: SimulatedProcess[];
  posArgsStack: { argv0: string; args: string[] }[];
  callDepth: number;
  loopCounter: number;
}

export class ExitSignal {
  readonly code: number;
  constructor(code: number) {
    this.code = code;
  }
}

export class ReturnSignal {
  readonly code: number;
  constructor(code: number) {
    this.code = code;
  }
}

export class BreakSignal {
  readonly levels: number;
  constructor(levels = 1) {
    this.levels = levels;
  }
}

export class ContinueSignal {
  readonly levels: number;
  constructor(levels = 1) {
    this.levels = levels;
  }
}

export class RuntimeLimitError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'RuntimeLimitError';
  }
}

export interface SubExecResult {
  stdout: string;
  stderr: string;
  exitCode: number;
}

export interface CommandContext {
  state: ShellState;
  stdin: string;
  hasStdin: boolean;
  stdout: (chunk: string) => void;
  stderr: (chunk: string) => void;
  runCommand: (argv: string[], stdin: string, hasStdin: boolean) => SubExecResult;
  runScript: (code: string, argv0: string, args: string[], newScope?: boolean) => SubExecResult;
}

export type CommandHandler = (args: string[], ctx: CommandContext) => number;

export const shellStateMap = new WeakMap<Shell, ShellState>();

export function createInitialShellState(fs: VirtualFS, cwd: string): ShellState {
  const env = new Map<string, string>([
    ['HOME', DEFAULT_HOME],
    ['USER', 'learner'],
    ['LOGNAME', 'learner'],
    ['SHELL', '/bin/bash'],
    ['PATH', '/usr/local/bin:/usr/bin:/bin'],
    ['PWD', cwd],
    ['OLDPWD', cwd],
    ['HOSTNAME', 'de-sandbox'],
    ['TERM', 'xterm-256color'],
    ['LANG', 'C.UTF-8'],
  ]);

  const exported = new Set<string>(env.keys());

  const installedPackages = new Set<string>([
    'bash',
    'coreutils',
    'git',
    'curl',
    'grep',
    'sed',
    'gawk',
    'findutils',
    'python3',
  ]);

  const procs: SimulatedProcess[] = [
    { pid: 1, user: 'root', cpu: '0.0', mem: '0.1', vsz: 168940, rss: 11240, tty: '?', stat: 'Ss', start: '08:00', time: '0:02', command: '/sbin/init' },
    { pid: 412, user: 'root', cpu: '0.0', mem: '0.1', vsz: 15420, rss: 5820, tty: '?', stat: 'Ss', start: '08:00', time: '0:00', command: '/usr/sbin/sshd -D' },
    { pid: 890, user: 'learner', cpu: '0.3', mem: '0.8', vsz: 112400, rss: 34800, tty: 'pts/0', stat: 'S', start: '08:05', time: '0:04', command: 'python3 -m http.server 8000' },
    { pid: 1042, user: 'learner', cpu: '0.1', mem: '0.2', vsz: 21450, rss: 6420, tty: 'pts/0', stat: 'Ss', start: '08:10', time: '0:00', command: '-bash' },
  ];

  return {
    fs,
    cwd,
    prevCwd: cwd,
    env,
    exported,
    aliases: new Map<string, string>([['ll', 'ls -la']]),
    functions: new Map<string, unknown>(),
    history: [],
    transcript: '',
    lastExitCode: 0,
    installedPackages,
    procs,
    posArgsStack: [{ argv0: 'bash', args: [] }],
    callDepth: 0,
    loopCounter: 0,
  };
}
