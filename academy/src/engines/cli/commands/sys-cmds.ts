import { canExec, canRead, canWrite, normalizePath } from '../fs';
import {
  BreakSignal,
  ContinueSignal,
  ExitSignal,
  ReturnSignal,
} from '../state';
import type { CommandHandler } from '../state';
import { formatHumanSize, parseShortFlags } from './utils';

export const cmdDf: CommandHandler = (args, ctx) => {
  const { flags } = parseShortFlags(args);
  const human = flags.has('h');
  if (human) {
    ctx.stdout(
      [
        'Filesystem      Size  Used Avail Use% Mounted on',
        '/dev/vda1        32G  6.4G   24G  21% /',
        'tmpfs           3.9G  1.2M  3.9G   1% /tmp',
        'homefs           16G  1.8G   14G  12% /home/learner',
      ].join('\n') + '\n'
    );
  } else {
    ctx.stdout(
      [
        'Filesystem     1K-blocks    Used Available Use% Mounted on',
        '/dev/vda1       33554432 6710886  25165824  21% /',
        'tmpfs            4096000    1228   4094772   1% /tmp',
        'homefs          16777216 1887436  14889780  12% /home/learner',
      ].join('\n') + '\n'
    );
  }
  return 0;
};

export const cmdFree: CommandHandler = (args, ctx) => {
  const { flags } = parseShortFlags(args);
  const human = flags.has('h');
  const megabytes = flags.has('m');
  if (human) {
    ctx.stdout(
      [
        '               total        used        free      shared  buff/cache   available',
        'Mem:           7.8Gi       1.9Gi       3.4Gi        84Mi       2.5Gi       5.6Gi',
        'Swap:          2.0Gi          0B       2.0Gi',
      ].join('\n') + '\n'
    );
  } else if (megabytes) {
    ctx.stdout(
      [
        '               total        used        free      shared  buff/cache   available',
        'Mem:            7984        1945        3481          84        2558        5734',
        'Swap:           2048           0        2048',
      ].join('\n') + '\n'
    );
  } else {
    ctx.stdout(
      [
        '               total        used        free      shared  buff/cache   available',
        'Mem:         8175616     1991680     3564544       86016     2619392     5871616',
        'Swap:        2097152           0     2097152',
      ].join('\n') + '\n'
    );
  }
  return 0;
};

export const cmdPs: CommandHandler = (args, ctx) => {
  const joined = args.join(' ');
  const full = joined.includes('aux') || joined.includes('-ef') || joined.includes('-e');
  const procs = ctx.state.procs;

  if (joined.includes('aux')) {
    ctx.stdout('USER         PID %CPU %MEM    VSZ   RSS TTY      STAT START   TIME COMMAND\n');
    for (const p of procs) {
      ctx.stdout(
        `${p.user.padEnd(12, ' ')} ${String(p.pid).padStart(3, ' ')} ${p.cpu.padStart(4, ' ')} ${p.mem.padStart(4, ' ')} ${String(p.vsz).padStart(6, ' ')} ${String(p.rss).padStart(5, ' ')} ${p.tty.padEnd(8, ' ')} ${p.stat.padEnd(4, ' ')} ${p.start} ${p.time.padStart(6, ' ')} ${p.command}\n`
      );
    }
    return 0;
  }

  if (full) {
    ctx.stdout('UID          PID    PPID  C STIME TTY          TIME CMD\n');
    for (const p of procs) {
      const ppid = p.pid === 1 ? 0 : 1;
      ctx.stdout(
        `${p.user.padEnd(12, ' ')} ${String(p.pid).padStart(3, ' ')} ${String(ppid).padStart(7, ' ')}  0 ${p.start} ${p.tty.padEnd(12, ' ')} ${p.time.padStart(4, ' ')} ${p.command}\n`
      );
    }
    return 0;
  }

  ctx.stdout('    PID TTY          TIME CMD\n');
  for (const p of procs) {
    if (p.tty.startsWith('pts')) {
      ctx.stdout(`${String(p.pid).padStart(7, ' ')} ${p.tty.padEnd(12, ' ')} ${p.time.padStart(4, ' ')} ${p.command.split(' ')[0]}\n`);
    }
  }
  return 0;
};

export const cmdTop: CommandHandler = (_args, ctx) => {
  const lines = [
    `top - 08:15:30 up 15 min,  1 user,  load average: 0.14, 0.09, 0.05`,
    `Tasks: ${String(ctx.state.procs.length).padStart(3, ' ')} total,   1 running, ${String(Math.max(0, ctx.state.procs.length - 1)).padStart(3, ' ')} sleeping,   0 stopped,   0 zombie`,
    `%Cpu(s):  2.1 us,  0.6 sy,  0.0 ni, 97.2 id,  0.1 wa,  0.0 hi,  0.0 si,  0.0 st`,
    `MiB Mem :   7984.0 total,   3481.2 free,   1945.4 used,   2557.4 buff/cache`,
    `MiB Swap:   2048.0 total,   2048.0 free,      0.0 used.   5734.1 avail Mem`,
    ``,
    `    PID USER      PR  NI    VIRT    RES    SHR S  %CPU  %MEM     TIME+ COMMAND`,
  ];
  for (const p of ctx.state.procs) {
    lines.push(
      `${String(p.pid).padStart(7, ' ')} ${p.user.padEnd(9, ' ')} 20   0 ${String(p.vsz).padStart(7, ' ')} ${String(p.rss).padStart(6, ' ')}   3200 ${p.stat[0].padEnd(1, ' ')} ${p.cpu.padStart(5, ' ')} ${p.mem.padStart(5, ' ')}   ${p.time.padStart(6, ' ')} ${p.command}`
    );
  }
  ctx.stdout(lines.join('\n') + '\n');
  return 0;
};

export const cmdKill: CommandHandler = (args, ctx) => {
  if (args.length === 0) {
    ctx.stderr('kill: usage: kill [-s sigspec | -n signum | -sigspec] pid | jobspec ... or kill -l [sigspec]\n');
    return 2;
  }
  if (args[0] === '-l') {
    ctx.stdout(' 1) SIGHUP\t 2) SIGINT\t 3) SIGQUIT\t 9) SIGKILL\t15) SIGTERM\n');
    return 0;
  }

  let idx = 0;
  if (args[0].startsWith('-')) {
    if (args[0] === '-s' || args[0] === '-n') idx = 2;
    else idx = 1;
  }
  const pids = args.slice(idx);
  if (pids.length === 0) {
    ctx.stderr('kill: missing pid\n');
    return 2;
  }

  let exitCode = 0;
  for (const rawPid of pids) {
    const pid = parseInt(rawPid, 10);
    if (Number.isNaN(pid)) {
      ctx.stderr(`bash: kill: ${rawPid}: arguments must be process or job IDs\n`);
      exitCode = 1;
      continue;
    }
    const foundIdx = ctx.state.procs.findIndex((p) => p.pid === pid);
    if (foundIdx === -1) {
      ctx.stderr(`bash: kill: (${pid}) - No such process\n`);
      exitCode = 1;
      continue;
    }
    if (pid === 1) {
      ctx.stderr(`bash: kill: (1) - Operation not permitted\n`);
      exitCode = 1;
      continue;
    }
    ctx.state.procs.splice(foundIdx, 1);
  }
  return exitCode;
};

export const cmdWhoami: CommandHandler = (_args, ctx) => {
  ctx.stdout((ctx.state.env.get('USER') ?? 'learner') + '\n');
  return 0;
};

export const cmdId: CommandHandler = (args, ctx) => {
  const { flags } = parseShortFlags(args);
  const user = ctx.state.env.get('USER') ?? 'learner';
  if (flags.has('u')) {
    ctx.stdout((flags.has('n') ? user : '1000') + '\n');
    return 0;
  }
  if (flags.has('g')) {
    ctx.stdout((flags.has('n') ? user : '1000') + '\n');
    return 0;
  }
  ctx.stdout(`uid=1000(${user}) gid=1000(${user}) groups=1000(${user}),27(sudo)\n`);
  return 0;
};

export const cmdUname: CommandHandler = (args, ctx) => {
  const { flags } = parseShortFlags(args);
  const all = flags.has('a');
  if (all) {
    ctx.stdout('Linux de-sandbox 6.8.0-45-generic #45-Ubuntu SMP PREEMPT_DYNAMIC x86_64 GNU/Linux\n');
    return 0;
  }
  const parts: string[] = [];
  if (flags.has('s') || flags.size === 0) parts.push('Linux');
  if (flags.has('n')) parts.push(ctx.state.env.get('HOSTNAME') ?? 'de-sandbox');
  if (flags.has('r')) parts.push('6.8.0-45-generic');
  if (flags.has('v')) parts.push('#45-Ubuntu SMP PREEMPT_DYNAMIC');
  if (flags.has('m') || flags.has('p')) parts.push('x86_64');
  if (flags.has('o')) parts.push('GNU/Linux');
  ctx.stdout(parts.join(' ') + '\n');
  return 0;
};

export const cmdHostname: CommandHandler = (_args, ctx) => {
  ctx.stdout((ctx.state.env.get('HOSTNAME') ?? 'de-sandbox') + '\n');
  return 0;
};

export const cmdDate: CommandHandler = (args, ctx) => {
  const d = new Date();
  const utc = args.includes('-u') || args.includes('--utc');
  const fmtArg = args.find((a) => a.startsWith('+'));

  const yr = utc ? d.getUTCFullYear() : d.getFullYear();
  const mo = (utc ? d.getUTCMonth() : d.getMonth()) + 1;
  const da = utc ? d.getUTCDate() : d.getDate();
  const hr = utc ? d.getUTCHours() : d.getHours();
  const mi = utc ? d.getUTCMinutes() : d.getMinutes();
  const sc = utc ? d.getUTCSeconds() : d.getSeconds();
  const pad = (n: number) => String(n).padStart(2, '0');

  if (fmtArg) {
    const fmt = fmtArg.slice(1);
    const rendered = fmt
      .replace(/%Y/g, String(yr))
      .replace(/%m/g, pad(mo))
      .replace(/%d/g, pad(da))
      .replace(/%H/g, pad(hr))
      .replace(/%M/g, pad(mi))
      .replace(/%S/g, pad(sc))
      .replace(/%F/g, `${yr}-${pad(mo)}-${pad(da)}`)
      .replace(/%T/g, `${pad(hr)}:${pad(mi)}:${pad(sc)}`)
      .replace(/%s/g, String(Math.floor(d.getTime() / 1000)))
      .replace(/%Z/g, utc ? 'UTC' : 'LOCAL');
    ctx.stdout(rendered + '\n');
    return 0;
  }

  ctx.stdout(utc ? d.toUTCString() + '\n' : d.toString() + '\n');
  return 0;
};

export const makeCmdWhich = (hasCommand: (name: string) => boolean): CommandHandler => {
  return (args, ctx) => {
    if (args.length === 0) return 1;
    let exitCode = 0;
    for (const name of args) {
      if (ctx.state.aliases.has(name)) {
        ctx.stdout(`alias ${name}='${ctx.state.aliases.get(name)}'\n`);
        continue;
      }
      if (ctx.state.fs.isFile(`/usr/bin/${name}`) || ctx.state.fs.isFile(`/usr/local/bin/${name}`)) {
        const p = ctx.state.fs.isFile(`/usr/local/bin/${name}`) ? `/usr/local/bin/${name}` : `/usr/bin/${name}`;
        ctx.stdout(p + '\n');
        continue;
      }
      if (hasCommand(name)) {
        ctx.stdout(`/usr/bin/${name}\n`);
        continue;
      }
      ctx.stderr(`which: no ${name} in (${ctx.state.env.get('PATH') ?? '/usr/bin'})\n`);
      exitCode = 1;
    }
    return exitCode;
  };
};

export const cmdHistory: CommandHandler = (args, ctx) => {
  if (args.includes('-c')) {
    ctx.state.history.length = 0;
    return 0;
  }
  const limit = args.length > 0 && /^\d+$/.test(args[0]) ? parseInt(args[0], 10) : ctx.state.history.length;
  const start = Math.max(0, ctx.state.history.length - limit);
  for (let i = start; i < ctx.state.history.length; i++) {
    ctx.stdout(`${String(i + 1).padStart(5, ' ')}  ${ctx.state.history[i]}\n`);
  }
  return 0;
};

export const cmdClear: CommandHandler = (_args, ctx) => {
  ctx.stdout('\x1b[2J\x1b[H');
  return 0;
};

export const cmdSleep: CommandHandler = (args, ctx) => {
  if (args.length === 0) {
    ctx.stderr('sleep: missing operand\n');
    return 1;
  }
  const val = Number(args[0].replace(/[smhd]$/, ''));
  if (Number.isNaN(val) || val < 0) {
    ctx.stderr(`sleep: invalid time interval '${args[0]}'\n`);
    return 1;
  }
  return 0;
};

export const cmdTrue: CommandHandler = () => 0;
export const cmdFalse: CommandHandler = () => 1;

export const cmdEnv: CommandHandler = (args, ctx) => {
  let idx = 0;
  const extraEnv = new Map<string, string>();
  while (idx < args.length && args[idx].includes('=')) {
    const eq = args[idx].indexOf('=');
    extraEnv.set(args[idx].slice(0, eq), args[idx].slice(eq + 1));
    idx++;
  }

  if (idx < args.length) {
    const saved = new Map<string, string | undefined>();
    for (const [k, v] of extraEnv.entries()) {
      saved.set(k, ctx.state.env.get(k));
      ctx.state.env.set(k, v);
    }
    const res = ctx.runCommand(args.slice(idx), ctx.stdin, ctx.hasStdin);
    for (const [k, old] of saved.entries()) {
      if (old === undefined) ctx.state.env.delete(k);
      else ctx.state.env.set(k, old);
    }
    if (res.stdout) ctx.stdout(res.stdout);
    if (res.stderr) ctx.stderr(res.stderr);
    return res.exitCode;
  }

  const keys = Array.from(ctx.state.exported).sort();
  for (const k of keys) {
    const v = ctx.state.env.get(k);
    if (v !== undefined) {
      ctx.stdout(`${k}=${v}\n`);
    }
  }
  return 0;
};

export const cmdExport: CommandHandler = (args, ctx) => {
  if (args.length === 0 || (args.length === 1 && args[0] === '-p')) {
    const keys = Array.from(ctx.state.exported).sort();
    for (const k of keys) {
      const v = ctx.state.env.get(k) ?? '';
      ctx.stdout(`declare -x ${k}="${v}"\n`);
    }
    return 0;
  }

  for (const arg of args) {
    if (arg === '-n' || arg === '-p') continue;
    const eq = arg.indexOf('=');
    if (eq > 0) {
      const name = arg.slice(0, eq);
      const val = arg.slice(eq + 1);
      ctx.state.env.set(name, val);
      ctx.state.exported.add(name);
    } else {
      ctx.state.exported.add(arg);
      if (!ctx.state.env.has(arg)) ctx.state.env.set(arg, '');
    }
  }
  return 0;
};

export const cmdUnset: CommandHandler = (args, ctx) => {
  for (const arg of args) {
    if (arg === '-v' || arg === '-f') continue;
    ctx.state.env.delete(arg);
    ctx.state.exported.delete(arg);
    ctx.state.functions.delete(arg);
  }
  return 0;
};

export const cmdAlias: CommandHandler = (args, ctx) => {
  if (args.length === 0) {
    const entries = Array.from(ctx.state.aliases.entries()).sort((a, b) => (a[0] < b[0] ? -1 : 1));
    for (const [k, v] of entries) {
      ctx.stdout(`alias ${k}='${v}'\n`);
    }
    return 0;
  }

  let exitCode = 0;
  for (const arg of args) {
    const eq = arg.indexOf('=');
    if (eq > 0) {
      const name = arg.slice(0, eq);
      const val = arg.slice(eq + 1);
      ctx.state.aliases.set(name, val);
    } else if (ctx.state.aliases.has(arg)) {
      ctx.stdout(`alias ${arg}='${ctx.state.aliases.get(arg)}'\n`);
    } else {
      ctx.stderr(`bash: alias: ${arg}: not found\n`);
      exitCode = 1;
    }
  }
  return exitCode;
};

export const cmdUnalias: CommandHandler = (args, ctx) => {
  if (args.includes('-a')) {
    ctx.state.aliases.clear();
    return 0;
  }
  let exitCode = 0;
  for (const name of args) {
    if (!ctx.state.aliases.delete(name)) {
      ctx.stderr(`bash: unalias: ${name}: not found\n`);
      exitCode = 1;
    }
  }
  return exitCode;
};

export const makeCmdTest = (bracket: boolean): CommandHandler => {
  return (args, ctx) => {
    let tokens = args.slice();
    if (bracket) {
      if (tokens.length === 0 || tokens[tokens.length - 1] !== ']') {
        ctx.stderr("bash: [: missing `]'\n");
        return 2;
      }
      tokens = tokens.slice(0, -1);
    }

    const home = ctx.state.env.get('HOME') ?? '/home/learner';
    let pos = 0;

    const evalPrimary = (): boolean => {
      if (pos >= tokens.length) return false;
      const t = tokens[pos];

      if (t === '!') {
        pos++;
        return !evalPrimary();
      }

      if (t === '(') {
        pos++;
        const v = evalOr();
        if (tokens[pos] === ')') pos++;
        return v;
      }

      const unaryOps = new Set(['-e', '-f', '-d', '-L', '-h', '-r', '-w', '-x', '-s', '-z', '-n']);
      if (unaryOps.has(t) && pos + 1 < tokens.length) {
        pos++;
        const operand = tokens[pos++];
        if (t === '-z') return operand.length === 0;
        if (t === '-n') return operand.length > 0;
        const abs = normalizePath(operand, ctx.state.cwd, home);
        if (t === '-L' || t === '-h') return ctx.state.fs.lstat(abs)?.type === 'symlink';
        const res = ctx.state.fs.resolve(abs, { followSymlinks: true });
        if (!res) return false;
        const node = res.node;
        if (t === '-e') return true;
        if (t === '-f') return node.type === 'file';
        if (t === '-d') return node.type === 'dir';
        if (t === '-r') return canRead(node);
        if (t === '-w') return canWrite(node);
        if (t === '-x') return canExec(node);
        if (t === '-s') return node.type === 'file' && (node.content ?? '').length > 0;
        return false;
      }

      const left = tokens[pos++];
      const op = tokens[pos];
      if (
        pos + 1 < tokens.length &&
        (op === '=' || op === '==' || op === '!=' || op === '-eq' || op === '-ne' || op === '-lt' || op === '-le' || op === '-gt' || op === '-ge')
      ) {
        pos++;
        const right = tokens[pos++];
        if (op === '=' || op === '==') return left === right;
        if (op === '!=') return left !== right;
        const ln = parseInt(left, 10);
        const rn = parseInt(right, 10);
        if (Number.isNaN(ln) || Number.isNaN(rn)) return false;
        if (op === '-eq') return ln === rn;
        if (op === '-ne') return ln !== rn;
        if (op === '-lt') return ln < rn;
        if (op === '-le') return ln <= rn;
        if (op === '-gt') return ln > rn;
        if (op === '-ge') return ln >= rn;
      }

      return left.length > 0;
    };

    const evalAnd = (): boolean => {
      let val = evalPrimary();
      while (tokens[pos] === '-a') {
        pos++;
        val = evalPrimary() && val;
      }
      return val;
    };

    const evalOr = (): boolean => {
      let val = evalAnd();
      while (tokens[pos] === '-o') {
        pos++;
        val = evalAnd() || val;
      }
      return val;
    };

    if (tokens.length === 0) return 1;
    return evalOr() ? 0 : 1;
  };
};

export const cmdBash: CommandHandler = (args, ctx) => {
  if (args.length === 0) {
    return 0;
  }
  if (args[0] === '-c') {
    const code = args[1] ?? '';
    const scriptName = args[2] ?? 'bash';
    const scriptArgs = args.slice(3);
    const res = ctx.runScript(code, scriptName, scriptArgs, true);
    if (res.stdout) ctx.stdout(res.stdout);
    if (res.stderr) ctx.stderr(res.stderr);
    return res.exitCode;
  }

  const scriptPath = args[0];
  const home = ctx.state.env.get('HOME') ?? '/home/learner';
  const abs = normalizePath(scriptPath, ctx.state.cwd, home);
  const rd = ctx.state.fs.readFile(abs, 'learner');
  if (!rd.ok) {
    ctx.stderr(`bash: ${rd.error}\n`);
    return 127;
  }

  const res = ctx.runScript(rd.value ?? '', scriptPath, args.slice(1), true);
  if (res.stdout) ctx.stdout(res.stdout);
  if (res.stderr) ctx.stderr(res.stderr);
  return res.exitCode;
};

export const cmdSource: CommandHandler = (args, ctx) => {
  if (args.length === 0) {
    ctx.stderr('bash: source: filename argument required\n');
    return 2;
  }
  const home = ctx.state.env.get('HOME') ?? '/home/learner';
  const abs = normalizePath(args[0], ctx.state.cwd, home);
  const rd = ctx.state.fs.readFile(abs, 'learner');
  if (!rd.ok) {
    ctx.stderr(`bash: ${rd.error}\n`);
    return 1;
  }
  const res = ctx.runScript(rd.value ?? '', args[0], args.slice(1), false);
  if (res.stdout) ctx.stdout(res.stdout);
  if (res.stderr) ctx.stderr(res.stderr);
  return res.exitCode;
};

export const cmdExit: CommandHandler = (args) => {
  const code = args[0] !== undefined ? parseInt(args[0], 10) || 0 : 0;
  throw new ExitSignal(code & 0xff);
};

export const cmdReturn: CommandHandler = (args, ctx) => {
  const code = args[0] !== undefined ? parseInt(args[0], 10) || 0 : ctx.state.lastExitCode;
  throw new ReturnSignal(code & 0xff);
};

export const cmdBreak: CommandHandler = (args) => {
  const n = args[0] !== undefined ? Math.max(1, parseInt(args[0], 10) || 1) : 1;
  throw new BreakSignal(n);
};

export const cmdContinue: CommandHandler = (args) => {
  const n = args[0] !== undefined ? Math.max(1, parseInt(args[0], 10) || 1) : 1;
  throw new ContinueSignal(n);
};

/* ------------------------------------------------------------------ */
/* Simulated package managers (apt, apt-get, brew)                     */
/* ------------------------------------------------------------------ */

interface PackageSpec {
  name: string;
  version: string;
  sizeBytes: number;
  summary: string;
}

const PACKAGE_CATALOG: Record<string, PackageSpec> = {
  jq: { name: 'jq', version: '1.7.1', sizeBytes: 312000, summary: 'lightweight and flexible command-line JSON processor' },
  htop: { name: 'htop', version: '3.3.0', sizeBytes: 420000, summary: 'interactive processes viewer' },
  tree: { name: 'tree', version: '2.1.1', sizeBytes: 98000, summary: 'displays an indented directory tree, in color' },
  duckdb: { name: 'duckdb', version: '1.1.3', sizeBytes: 18400000, summary: 'in-process SQL OLAP database management system' },
  'postgresql-client': { name: 'postgresql-client', version: '16.4', sizeBytes: 2400000, summary: 'front-end programs for PostgreSQL (psql)' },
  sqlite3: { name: 'sqlite3', version: '3.45.1', sizeBytes: 1120000, summary: 'command line interface for SQLite 3' },
  tmux: { name: 'tmux', version: '3.4', sizeBytes: 580000, summary: 'terminal multiplexer' },
  ripgrep: { name: 'ripgrep', version: '14.1.0', sizeBytes: 2100000, summary: 'recursively searches directories for a regex pattern' },
  fd: { name: 'fd', version: '9.0.0', sizeBytes: 1400000, summary: 'simple, fast and user-friendly alternative to find' },
  bat: { name: 'bat', version: '0.24.0', sizeBytes: 2900000, summary: 'cat clone with syntax highlighting and git integration' },
  awscli: { name: 'awscli', version: '2.17.0', sizeBytes: 31000000, summary: 'Universal Command Line Interface for Amazon Web Services' },
  docker: { name: 'docker', version: '27.3.1', sizeBytes: 42000000, summary: 'container runtime CLI' },
  terraform: { name: 'terraform', version: '1.9.8', sizeBytes: 27000000, summary: 'infrastructure as code provisioning tool' },
  uv: { name: 'uv', version: '0.4.20', sizeBytes: 12000000, summary: 'extremely fast Python package and project manager' },
  'dbt-core': { name: 'dbt-core', version: '1.8.7', sizeBytes: 15000000, summary: 'SQL-first data transformation workflow tool' },
  python3: { name: 'python3', version: '3.12.3', sizeBytes: 9800000, summary: 'interactive high-level object-oriented language' },
  git: { name: 'git', version: '2.43.0', sizeBytes: 7500000, summary: 'fast, scalable, distributed revision control system' },
  curl: { name: 'curl', version: '8.5.0', sizeBytes: 620000, summary: 'command line tool for transferring data with URL syntax' },
  bash: { name: 'bash', version: '5.2.21', sizeBytes: 1400000, summary: 'GNU Bourne Again SHell' },
  coreutils: { name: 'coreutils', version: '9.4', sizeBytes: 3100000, summary: 'GNU core utilities' },
  grep: { name: 'grep', version: '3.11', sizeBytes: 410000, summary: 'GNU grep, egrep and fgrep' },
  sed: { name: 'sed', version: '4.9', sizeBytes: 320000, summary: 'GNU stream editor for filtering/transforming text' },
  gawk: { name: 'gawk', version: '5.2.1', sizeBytes: 1250000, summary: 'GNU awk pattern scanning and processing language' },
  findutils: { name: 'findutils', version: '4.9.0', sizeBytes: 710000, summary: 'utilities for finding files' },
};

export const makeCmdPkgManager = (toolName: 'apt' | 'apt-get' | 'brew'): CommandHandler => {
  return (args, ctx) => {
    const positional = args.filter((a) => !a.startsWith('-'));
    const sub = positional[0];
    const pkgs = positional.slice(1);

    if (!sub || sub === 'help') {
      ctx.stdout(`Usage: ${toolName} <update|install|remove|search|list> [package...]\n`);
      return 0;
    }

    if (sub === 'update') {
      if (toolName === 'brew') {
        ctx.stdout('Already up-to-date.\n');
      } else {
        ctx.stdout('Hit:1 http://archive.ubuntu.com/ubuntu noble InRelease\nReading package lists... Done\nAll packages are up to date.\n');
      }
      return 0;
    }

    if (sub === 'list') {
      const onlyInstalled = args.includes('--installed') || toolName === 'brew';
      const names = onlyInstalled
        ? Array.from(ctx.state.installedPackages).sort()
        : Object.keys(PACKAGE_CATALOG).sort();
      for (const name of names) {
        const spec = PACKAGE_CATALOG[name];
        const ver = spec ? spec.version : '1.0.0';
        const tag = ctx.state.installedPackages.has(name) ? ' [installed]' : '';
        ctx.stdout(toolName === 'brew' ? `${name} ${ver}\n` : `${name}/noble ${ver} amd64${tag}\n`);
      }
      return 0;
    }

    if (sub === 'search') {
      const term = (pkgs[0] ?? '').toLowerCase();
      for (const spec of Object.values(PACKAGE_CATALOG)) {
        if (!term || spec.name.toLowerCase().includes(term) || spec.summary.toLowerCase().includes(term)) {
          ctx.stdout(`${spec.name} (${spec.version}) - ${spec.summary}\n`);
        }
      }
      return 0;
    }

    if (sub === 'install') {
      if (pkgs.length === 0) {
        ctx.stderr(`${toolName}: missing package name\n`);
        return 1;
      }
      for (const pkg of pkgs) {
        const spec = PACKAGE_CATALOG[pkg];
        if (!spec) {
          ctx.stderr(
            toolName === 'brew'
              ? `Error: No available formula with the name "${pkg}"\n`
              : `E: Unable to locate package ${pkg}\n`
          );
          return 100;
        }
        if (ctx.state.installedPackages.has(pkg)) {
          ctx.stdout(
            toolName === 'brew'
              ? `Warning: ${pkg} ${spec.version} is already installed and up-to-date.\n`
              : `${pkg} is already the newest version (${spec.version}).\n`
          );
          continue;
        }
        ctx.state.installedPackages.add(pkg);
        ctx.state.fs.writeFile(`/usr/bin/${pkg}`, `#!/bin/sh\n# simulated ${pkg} ${spec.version}\n`, {
          mode: 0o755,
          owner: 'root',
          group: 'root',
        });
        if (toolName === 'brew') {
          ctx.stdout(`==> Downloading ${pkg}--${spec.version}\n==> Pouring ${pkg}--${spec.version}.bottle.tar.gz\n🍺  /usr/local/Cellar/${pkg}/${spec.version}: installed (${formatHumanSize(spec.sizeBytes)})\n`);
        } else {
          ctx.stdout(
            [
              `Reading package lists... Done`,
              `Building dependency tree... Done`,
              `The following NEW packages will be installed:`,
              `  ${pkg}`,
              `Unpacking ${pkg} (${spec.version}) ...`,
              `Setting up ${pkg} (${spec.version}) ...`,
            ].join('\n') + '\n'
          );
        }
      }
      return 0;
    }

    if (sub === 'remove' || sub === 'uninstall') {
      if (pkgs.length === 0) {
        ctx.stderr(`${toolName}: missing package name\n`);
        return 1;
      }
      for (const pkg of pkgs) {
        if (!ctx.state.installedPackages.has(pkg)) {
          ctx.stderr(`${toolName}: package '${pkg}' is not installed\n`);
          return 1;
        }
        ctx.state.installedPackages.delete(pkg);
        ctx.state.fs.remove(`/usr/bin/${pkg}`, { force: true });
        ctx.stdout(`Removing ${pkg} ...\n`);
      }
      return 0;
    }

    ctx.stderr(`${toolName}: invalid operation ${sub}\n`);
    return 1;
  };
};

/* ------------------------------------------------------------------ */
/* Simulated curl (safe sandboxed JSON responses for example.com only) */
/* ------------------------------------------------------------------ */

const FAKE_ENDPOINTS: Record<string, string> = {
  '/': JSON.stringify({ service: 'data-engineering-sandbox', status: 'ok', version: '2026.1' }, null, 2) + '\n',
  '/api/health': JSON.stringify({ status: 'healthy', uptimeSeconds: 912, database: 'connected' }, null, 2) + '\n',
  '/api/orders':
    JSON.stringify(
      {
        count: 3,
        orders: [
          { order_id: 1001, customer_id: 42, status: 'delivered', total: 149.5 },
          { order_id: 1002, customer_id: 17, status: 'shipped', total: 89.0 },
          { order_id: 1003, customer_id: 88, status: 'placed', total: 215.25 },
        ],
      },
      null,
      2
    ) + '\n',
  '/api/users':
    JSON.stringify(
      {
        users: [
          { id: 1, name: 'Ada Lovelace', role: 'data_engineer' },
          { id: 2, name: 'Grace Hopper', role: 'analytics_engineer' },
        ],
      },
      null,
      2
    ) + '\n',
  '/api/metrics':
    JSON.stringify({ rows_ingested: 12400, failed_batches: 0, latency_p95_ms: 42 }, null, 2) + '\n',
};

export const cmdCurl: CommandHandler = (args, ctx) => {
  let includeHeaders = false;
  let headOnly = false;
  let outFile: string | null = null;
  let url: string | null = null;

  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === '-s' || a === '--silent' || a === '-S' || a === '-L' || a === '--location' || a === '-f') continue;
    if (a === '-i' || a === '--include') includeHeaders = true;
    else if (a === '-I' || a === '--head') headOnly = true;
    else if ((a === '-o' || a === '--output') && i + 1 < args.length) outFile = args[++i];
    else if (a === '-O' || a === '--remote-name') outFile = '__REMOTE__';
    else if ((a === '-X' || a === '--request' || a === '-H' || a === '--header' || a === '-d' || a === '--data') && i + 1 < args.length) i++;
    else if (!a.startsWith('-')) url = a;
  }

  if (!url) {
    ctx.stderr('curl: try \'curl --help\' for more information\n');
    return 2;
  }

  const normalizedUrl = url.includes('://') ? url : `https://${url}`;
  const m = /^https?:\/\/([^/?#]+)(\/[^?#]*)?/.exec(normalizedUrl);
  if (!m) {
    ctx.stderr(`curl: (3) URL using bad/illegal format or missing URL\n`);
    return 3;
  }

  const host = m[1].toLowerCase();
  const path = m[2] || '/';

  if (host !== 'example.com' && host !== 'api.example.com' && host !== 'www.example.com') {
    ctx.stderr(`curl: (6) Could not resolve host: ${host} (network disabled in this sandbox)\n`);
    return 6;
  }

  const body = FAKE_ENDPOINTS[path];
  if (body === undefined) {
    const notFound = JSON.stringify({ error: 'Not Found', path }, null, 2) + '\n';
    if (includeHeaders || headOnly) {
      ctx.stdout(`HTTP/1.1 404 Not Found\r\nContent-Type: application/json\r\nContent-Length: ${notFound.length}\r\n\r\n`);
    }
    if (!headOnly) ctx.stdout(notFound);
    return 0;
  }

  const headers = `HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: ${body.length}\r\n\r\n`;
  if (headOnly) {
    ctx.stdout(headers);
    return 0;
  }

  const payload = includeHeaders ? headers + body : body;
  if (outFile) {
    const targetName = outFile === '__REMOTE__' ? (path.split('/').pop() || 'index.json') : outFile;
    const abs = normalizePath(targetName, ctx.state.cwd, ctx.state.env.get('HOME'));
    const wr = ctx.state.fs.writeFile(abs, body, { user: 'learner' });
    if (!wr.ok) {
      ctx.stderr(`curl: ${wr.error}\n`);
      return 23;
    }
    return 0;
  }

  ctx.stdout(payload);
  return 0;
};
