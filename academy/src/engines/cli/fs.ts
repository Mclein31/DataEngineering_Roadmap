export type NodeType = 'file' | 'dir' | 'symlink';

export interface FsNode {
  type: NodeType;
  name: string;
  mode: number;
  owner: string;
  group: string;
  mtime: number;
  content?: string;
  target?: string;
  children?: Map<string, FsNode>;
}

export interface ResolveResult {
  node: FsNode;
  resolvedPath: string;
}

export interface FsResult<T = void> {
  ok: boolean;
  value?: T;
  error?: string;
}

export const DEFAULT_HOME = '/home/learner';
export const DEFAULT_UMASK = 0o022;
const BASE_MTIME = Date.UTC(2026, 10, 15, 9, 30, 0);

export function normalizePath(input: string, cwd: string, home = DEFAULT_HOME): string {
  let raw = input;
  if (raw === '~') {
    raw = home;
  } else if (raw.startsWith('~/')) {
    raw = home + raw.slice(1);
  }

  const combined = raw.startsWith('/') ? raw : `${cwd === '/' ? '' : cwd}/${raw}`;
  const parts = combined.split('/');
  const stack: string[] = [];

  for (const part of parts) {
    if (part === '' || part === '.') continue;
    if (part === '..') {
      if (stack.length > 0) stack.pop();
    } else {
      stack.push(part);
    }
  }

  return '/' + stack.join('/');
}

export function dirnamePath(p: string): string {
  if (p === '/') return '/';
  const cleaned = p.length > 1 && p.endsWith('/') ? p.slice(0, -1) : p;
  const idx = cleaned.lastIndexOf('/');
  if (idx <= 0) return '/';
  return cleaned.slice(0, idx);
}

export function basenamePath(p: string, suffix?: string): string {
  if (p === '/') return '/';
  const cleaned = p.length > 1 && p.endsWith('/') ? p.slice(0, -1) : p;
  const idx = cleaned.lastIndexOf('/');
  let base = idx === -1 ? cleaned : cleaned.slice(idx + 1);
  if (suffix && base.length > suffix.length && base.endsWith(suffix)) {
    base = base.slice(0, base.length - suffix.length);
  }
  return base;
}

export function formatMode(mode: number): string {
  const m = mode & 0o777;
  const chars = [
    m & 0o400 ? 'r' : '-',
    m & 0o200 ? 'w' : '-',
    m & 0o100 ? 'x' : '-',
    m & 0o040 ? 'r' : '-',
    m & 0o020 ? 'w' : '-',
    m & 0o010 ? 'x' : '-',
    m & 0o004 ? 'r' : '-',
    m & 0o002 ? 'w' : '-',
    m & 0o001 ? 'x' : '-',
  ];
  return chars.join('');
}

export function formatLongMode(node: FsNode): string {
  const prefix = node.type === 'dir' ? 'd' : node.type === 'symlink' ? 'l' : '-';
  return prefix + formatMode(node.mode);
}

export function parseChmod(spec: string, currentMode: number, umask = DEFAULT_UMASK): number | null {
  const trimmed = spec.trim();
  if (/^[0-7]{3,4}$/.test(trimmed)) {
    return parseInt(trimmed, 8) & 0o777;
  }

  let mode = currentMode & 0o777;
  const clauses = trimmed.split(',');
  for (const clause of clauses) {
    const match = /^([ugoa]*)([+\-=])([rwxXst]*)$/.exec(clause);
    if (!match) return null;
    const whoStr = match[1];
    const op = match[2];
    const permStr = match[3];

    let permBits = 0;
    for (let i = 0; i < permStr.length; i++) {
      const ch = permStr[i];
      if (ch === 'r') permBits |= 0o4;
      else if (ch === 'w') permBits |= 0o2;
      else if (ch === 'x') permBits |= 0o1;
      else if (ch === 'X') {
        if ((currentMode & 0o111) !== 0) permBits |= 0o1;
      }
    }

    const targets: ('u' | 'g' | 'o')[] = [];
    const omittedWho = whoStr === '';
    if (omittedWho || whoStr.includes('a')) {
      targets.push('u', 'g', 'o');
    } else {
      if (whoStr.includes('u')) targets.push('u');
      if (whoStr.includes('g')) targets.push('g');
      if (whoStr.includes('o')) targets.push('o');
    }

    const shifts: Record<'u' | 'g' | 'o', number> = { u: 6, g: 3, o: 0 };
    let targetMask = 0;
    let applyBits = 0;
    for (const t of targets) {
      const shift = shifts[t];
      targetMask |= 0o7 << shift;
      applyBits |= permBits << shift;
    }

    if (omittedWho && (op === '+' || op === '-')) {
      applyBits &= ~umask & 0o777;
    }

    if (op === '+') {
      mode |= applyBits;
    } else if (op === '-') {
      mode &= ~applyBits;
    } else {
      mode = (mode & ~targetMask) | applyBits;
    }
  }

  return mode & 0o777;
}

const USER_GROUPS: Record<string, string[]> = {
  learner: ['learner', 'sudo'],
  root: ['root'],
};

function checkPermBit(node: FsNode, user: string, rwxMask: number): boolean {
  if (user === 'root') return true;
  if (node.owner === user) {
    return ((node.mode >> 6) & rwxMask) !== 0;
  }
  const groups = USER_GROUPS[user] ?? [user];
  if (groups.includes(node.group)) {
    return ((node.mode >> 3) & rwxMask) !== 0;
  }
  return (node.mode & rwxMask) !== 0;
}

export function canRead(node: FsNode, user = 'learner'): boolean {
  return checkPermBit(node, user, 0o4);
}

export function canWrite(node: FsNode, user = 'learner'): boolean {
  return checkPermBit(node, user, 0o2);
}

export function canExec(node: FsNode, user = 'learner'): boolean {
  return checkPermBit(node, user, 0o1);
}

export function globMatch(pattern: string, str: string): boolean {
  return matchGlobInternal(pattern, 0, str, 0);
}

function matchGlobInternal(pat: string, pi: number, str: string, si: number): boolean {
  while (pi < pat.length) {
    const pc = pat[pi];
    if (pc === '*') {
      while (pi < pat.length && pat[pi] === '*') pi++;
      if (pi === pat.length) return true;
      for (let k = si; k <= str.length; k++) {
        if (matchGlobInternal(pat, pi, str, k)) return true;
      }
      return false;
    }
    if (pc === '?') {
      if (si >= str.length) return false;
      pi++;
      si++;
      continue;
    }
    if (pc === '[') {
      if (si >= str.length) return false;
      const closeIdx = findCharClassEnd(pat, pi + 1);
      if (closeIdx === -1) {
        if (str[si] !== '[') return false;
        pi++;
        si++;
        continue;
      }
      const matched = matchCharClass(pat.slice(pi + 1, closeIdx), str[si]);
      if (!matched) return false;
      pi = closeIdx + 1;
      si++;
      continue;
    }
    if (pc === '\\' && pi + 1 < pat.length) {
      if (si >= str.length || str[si] !== pat[pi + 1]) return false;
      pi += 2;
      si++;
      continue;
    }
    if (si >= str.length || str[si] !== pc) return false;
    pi++;
    si++;
  }
  return si === str.length;
}

function findCharClassEnd(pat: string, start: number): number {
  let i = start;
  if (i < pat.length && (pat[i] === '!' || pat[i] === '^')) i++;
  if (i < pat.length && pat[i] === ']') i++;
  while (i < pat.length) {
    if (pat[i] === ']') return i;
    i++;
  }
  return -1;
}

function matchCharClass(spec: string, ch: string): boolean {
  let negate = false;
  let i = 0;
  if (spec.length > 0 && (spec[0] === '!' || spec[0] === '^')) {
    negate = true;
    i = 1;
  }
  let matched = false;
  while (i < spec.length) {
    if (i + 2 < spec.length && spec[i + 1] === '-') {
      const startCode = spec.charCodeAt(i);
      const endCode = spec.charCodeAt(i + 2);
      const code = ch.charCodeAt(0);
      if (code >= Math.min(startCode, endCode) && code <= Math.max(startCode, endCode)) {
        matched = true;
      }
      i += 3;
    } else {
      if (spec[i] === ch) matched = true;
      i++;
    }
  }
  return negate ? !matched : matched;
}

export class VirtualFS {
  readonly root: FsNode;
  umask = DEFAULT_UMASK;
  private clock = BASE_MTIME;

  constructor() {
    this.root = {
      type: 'dir',
      name: '',
      mode: 0o755,
      owner: 'root',
      group: 'root',
      mtime: this.nextTime(),
      children: new Map(),
    };
  }

  private wallClock: (() => number) | null = null;

  private nextTime(): number {
    if (this.wallClock) {
      // Never goes backwards, so `ls -t` stays consistent even if the system clock is behind the seeded files.
      this.clock = Math.max(this.clock + 1, this.wallClock());
      return this.clock;
    }
    this.clock += 1000;
    return this.clock;
  }

  /**
   * After the seeded files exist (their mtimes are fixed so lessons and tests are deterministic), every file the learner
   * creates or changes gets the real current time.
   */
  useWallClock(now: () => number = Date.now): void {
    this.wallClock = now;
  }

  static createSeeded(): VirtualFS {
    const fs = new VirtualFS();
    const sysDirs = ['/bin', '/usr', '/usr/bin', '/usr/local', '/usr/local/bin', '/etc', '/home', '/var', '/var/log'];
    for (const d of sysDirs) {
      fs.mkdir(d, { recursive: true, mode: 0o755, owner: 'root', group: 'root' });
    }
    fs.mkdir('/tmp', { recursive: true, mode: 0o777, owner: 'root', group: 'root' });
    fs.mkdir('/home/learner', { recursive: true, mode: 0o755, owner: 'learner', group: 'learner' });

    fs.writeFile('/home/learner/.bashrc', '# ~/.bashrc: executed by bash for non-login shells.\nexport PS1="\\u@\\h:\\w\\$ "\nalias ll="ls -la"\n', {
      mode: 0o644,
      owner: 'learner',
      group: 'learner',
    });
    fs.writeFile('/home/learner/.profile', '# ~/.profile: executed by the command interpreter for login shells.\nexport PATH="$HOME/.local/bin:$PATH"\n', {
      mode: 0o644,
      owner: 'learner',
      group: 'learner',
    });

    fs.writeFile('/etc/hostname', 'de-sandbox\n', { mode: 0o644, owner: 'root', group: 'root' });
    fs.writeFile('/etc/hosts', '127.0.0.1\tlocalhost\n127.0.1.1\tde-sandbox\n::1\t\tlocalhost ip6-localhost\n', {
      mode: 0o644,
      owner: 'root',
      group: 'root',
    });
    fs.writeFile(
      '/etc/os-release',
      'PRETTY_NAME="Ubuntu 24.04.1 LTS"\nNAME="Ubuntu"\nVERSION_ID="24.04"\nVERSION="24.04.1 LTS (Noble Numbat)"\nID=ubuntu\nID_LIKE=debian\n',
      { mode: 0o644, owner: 'root', group: 'root' }
    );
    fs.writeFile(
      '/etc/passwd',
      'root:x:0:0:root:/root:/bin/bash\ndaemon:x:1:1:daemon:/usr/sbin:/usr/sbin/nologin\nlearner:x:1000:1000:Data Learner:/home/learner:/bin/bash\n',
      { mode: 0o644, owner: 'root', group: 'root' }
    );
    fs.writeFile('/etc/group', 'root:x:0:\nsudo:x:27:learner\nlearner:x:1000:\n', {
      mode: 0o644,
      owner: 'root',
      group: 'root',
    });

    fs.writeFile(
      '/var/log/syslog',
      [
        '2026-11-15T08:00:01Z de-sandbox systemd[1]: Started Data Engineering Sandbox.',
        '2026-11-15T08:05:12Z de-sandbox cron[402]: (learner) CMD (/usr/local/bin/ingest.sh)',
        '2026-11-15T08:10:45Z de-sandbox postgres[812]: database system is ready to accept connections',
        '2026-11-15T08:12:03Z de-sandbox pipeline[901]: INFO loaded 1240 rows from orders.parquet',
        '2026-11-15T08:15:20Z de-sandbox pipeline[901]: WARN slow query detected (420ms)',
      ].join('\n') + '\n',
      { mode: 0o644, owner: 'root', group: 'root' }
    );
    fs.writeFile(
      '/var/log/auth.log',
      [
        '2026-11-15T07:59:55Z de-sandbox sshd[412]: Accepted publickey for learner from 10.0.2.2 port 54321',
        '2026-11-15T08:01:10Z de-sandbox sudo: learner : TTY=pts/0 ; PWD=/home/learner ; USER=root ; COMMAND=/usr/bin/apt update',
      ].join('\n') + '\n',
      { mode: 0o640, owner: 'root', group: 'sudo' }
    );

    const coreBins = ['bash', 'sh', 'ls', 'cat', 'grep', 'sed', 'awk', 'find', 'sort', 'uniq', 'cut', 'head', 'tail', 'wc', 'git', 'curl'];
    for (const bin of coreBins) {
      fs.writeFile(`/usr/bin/${bin}`, `#!/bin/sh\n# simulated ${bin} binary\n`, {
        mode: 0o755,
        owner: 'root',
        group: 'root',
      });
    }

    return fs;
  }

  resolve(path: string, opts: { followSymlinks?: boolean } = {}): ResolveResult | null {
    const follow = opts.followSymlinks !== false;
    return this.resolveInternal(normalizePath(path, '/'), follow, 0);
  }

  private resolveInternal(absPath: string, followFinal: boolean, depth: number): ResolveResult | null {
    if (depth > 16) return null;
    if (absPath === '/') {
      return { node: this.root, resolvedPath: '/' };
    }
    const parts = absPath.split('/').filter((p) => p.length > 0);
    let current: FsNode = this.root;
    let currentPath = '';

    for (let i = 0; i < parts.length; i++) {
      const part = parts[i];
      if (current.type !== 'dir' || !current.children) return null;
      const child = current.children.get(part);
      if (!child) return null;
      currentPath = `${currentPath}/${part}`;

      const isLast = i === parts.length - 1;
      if (child.type === 'symlink' && (!isLast || followFinal)) {
        const target = child.target ?? '';
        const nextAbs = target.startsWith('/')
          ? normalizePath(target, '/')
          : normalizePath(target, dirnamePath(currentPath));
        const remaining = parts.slice(i + 1);
        const fullTarget = remaining.length > 0 ? normalizePath(remaining.join('/'), nextAbs) : nextAbs;
        return this.resolveInternal(fullTarget, followFinal, depth + 1);
      }
      current = child;
    }

    return { node: current, resolvedPath: currentPath || '/' };
  }

  exists(path: string): boolean {
    return this.resolve(path) !== null;
  }

  stat(path: string): FsNode | null {
    return this.resolve(path, { followSymlinks: true })?.node ?? null;
  }

  lstat(path: string): FsNode | null {
    return this.resolve(path, { followSymlinks: false })?.node ?? null;
  }

  isDir(path: string): boolean {
    return this.stat(path)?.type === 'dir';
  }

  isFile(path: string): boolean {
    return this.stat(path)?.type === 'file';
  }

  mkdir(
    path: string,
    opts: { recursive?: boolean; mode?: number; owner?: string; group?: string; user?: string } = {}
  ): FsResult<FsNode> {
    const abs = normalizePath(path, '/');
    if (abs === '/') {
      return opts.recursive ? { ok: true, value: this.root } : { ok: false, error: `cannot create directory '/': File exists` };
    }

    const parts = abs.split('/').filter(Boolean);
    const mode = opts.mode ?? (0o777 & ~this.umask);
    const owner = opts.owner ?? 'learner';
    const group = opts.group ?? owner;
    let current = this.root;

    for (let i = 0; i < parts.length; i++) {
      const part = parts[i];
      const isLast = i === parts.length - 1;
      if (current.type !== 'dir' || !current.children) {
        return { ok: false, error: `cannot create directory '${path}': Not a directory` };
      }

      let next = current.children.get(part);
      if (next && next.type === 'symlink') {
        const resolved = this.resolve('/' + parts.slice(0, i + 1).join('/'), { followSymlinks: true });
        if (resolved) next = resolved.node;
      }

      if (!next) {
        if (!isLast && !opts.recursive) {
          return { ok: false, error: `cannot create directory '${path}': No such file or directory` };
        }
        if (opts.user && !canWrite(current, opts.user)) {
          return { ok: false, error: `cannot create directory '${path}': Permission denied` };
        }
        const created: FsNode = {
          type: 'dir',
          name: part,
          mode,
          owner,
          group,
          mtime: this.nextTime(),
          children: new Map(),
        };
        current.children.set(part, created);
        current.mtime = this.nextTime();
        current = created;
      } else {
        if (isLast) {
          if (opts.recursive && next.type === 'dir') {
            return { ok: true, value: next };
          }
          return { ok: false, error: `cannot create directory '${path}': File exists` };
        }
        if (next.type !== 'dir') {
          return { ok: false, error: `cannot create directory '${path}': Not a directory` };
        }
        current = next;
      }
    }

    return { ok: true, value: current };
  }

  writeFile(
    path: string,
    content: string,
    opts: {
      append?: boolean;
      mode?: number;
      owner?: string;
      group?: string;
      createParents?: boolean;
      user?: string;
    } = {}
  ): FsResult<FsNode> {
    const abs = normalizePath(path, '/');
    const parentPath = dirnamePath(abs);
    const name = basenamePath(abs);
    if (abs === '/') {
      return { ok: false, error: `${path}: Is a directory` };
    }

    if (opts.createParents) {
      const mk = this.mkdir(parentPath, { recursive: true, owner: opts.owner ?? 'learner', group: opts.group ?? 'learner' });
      if (!mk.ok) return { ok: false, error: mk.error };
    }

    const parentRes = this.resolve(parentPath, { followSymlinks: true });
    if (!parentRes) {
      return { ok: false, error: `${path}: No such file or directory` };
    }
    if (parentRes.node.type !== 'dir' || !parentRes.node.children) {
      return { ok: false, error: `${path}: Not a directory` };
    }

    const existing = parentRes.node.children.get(name);
    if (existing) {
      let targetNode = existing;
      if (existing.type === 'symlink') {
        const resolved = this.resolve(abs, { followSymlinks: true });
        if (resolved) {
          targetNode = resolved.node;
        } else {
          // Dangling symlink: write to target path if parent exists
          const symTarget = existing.target ?? '';
          const resolvedTargetPath = symTarget.startsWith('/')
            ? normalizePath(symTarget, '/')
            : normalizePath(symTarget, parentPath);
          return this.writeFile(resolvedTargetPath, content, opts);
        }
      }
      if (targetNode.type === 'dir') {
        return { ok: false, error: `${path}: Is a directory` };
      }
      if (opts.user && !canWrite(targetNode, opts.user)) {
        return { ok: false, error: `${path}: Permission denied` };
      }
      targetNode.content = opts.append ? (targetNode.content ?? '') + content : content;
      targetNode.mtime = this.nextTime();
      if (opts.mode !== undefined) targetNode.mode = opts.mode & 0o777;
      return { ok: true, value: targetNode };
    }

    if (opts.user && !canWrite(parentRes.node, opts.user)) {
      return { ok: false, error: `${path}: Permission denied` };
    }

    const owner = opts.owner ?? 'learner';
    const group = opts.group ?? owner;
    const node: FsNode = {
      type: 'file',
      name,
      mode: opts.mode ?? (0o666 & ~this.umask),
      owner,
      group,
      mtime: this.nextTime(),
      content,
    };
    parentRes.node.children.set(name, node);
    parentRes.node.mtime = this.nextTime();
    return { ok: true, value: node };
  }

  readFile(path: string, user?: string): FsResult<string> {
    const res = this.resolve(path, { followSymlinks: true });
    if (!res) {
      return { ok: false, error: `${path}: No such file or directory` };
    }
    if (res.node.type === 'dir') {
      return { ok: false, error: `${path}: Is a directory` };
    }
    if (user && !canRead(res.node, user)) {
      return { ok: false, error: `${path}: Permission denied` };
    }
    return { ok: true, value: res.node.content ?? '' };
  }

  touch(path: string, user = 'learner'): FsResult<FsNode> {
    const res = this.resolve(path, { followSymlinks: true });
    if (res) {
      res.node.mtime = this.nextTime();
      return { ok: true, value: res.node };
    }
    return this.writeFile(path, '', { owner: user, group: user, user });
  }

  symlink(target: string, linkPath: string, opts: { force?: boolean; owner?: string } = {}): FsResult<FsNode> {
    const abs = normalizePath(linkPath, '/');
    const parentRes = this.resolve(dirnamePath(abs), { followSymlinks: true });
    if (!parentRes || parentRes.node.type !== 'dir' || !parentRes.node.children) {
      return { ok: false, error: `failed to create symbolic link '${linkPath}': No such file or directory` };
    }
    const name = basenamePath(abs);
    if (parentRes.node.children.has(name)) {
      if (!opts.force) {
        return { ok: false, error: `failed to create symbolic link '${linkPath}': File exists` };
      }
      parentRes.node.children.delete(name);
    }
    const owner = opts.owner ?? 'learner';
    const node: FsNode = {
      type: 'symlink',
      name,
      mode: 0o777,
      owner,
      group: owner,
      mtime: this.nextTime(),
      target,
    };
    parentRes.node.children.set(name, node);
    parentRes.node.mtime = this.nextTime();
    return { ok: true, value: node };
  }

  remove(path: string, opts: { recursive?: boolean; force?: boolean; dirOnly?: boolean; user?: string } = {}): FsResult {
    const abs = normalizePath(path, '/');
    if (abs === '/') {
      return { ok: false, error: `it is dangerous to operate recursively on '/'` };
    }
    const parentPath = dirnamePath(abs);
    const name = basenamePath(abs);
    const parentRes = this.resolve(parentPath, { followSymlinks: true });
    const target = parentRes?.node.children?.get(name);

    if (!target || !parentRes || !parentRes.node.children) {
      if (opts.force) return { ok: true };
      return { ok: false, error: `cannot remove '${path}': No such file or directory` };
    }

    if (opts.user && !canWrite(parentRes.node, opts.user)) {
      return { ok: false, error: `cannot remove '${path}': Permission denied` };
    }

    if (target.type === 'dir') {
      if (opts.dirOnly) {
        if ((target.children?.size ?? 0) > 0) {
          return { ok: false, error: `failed to remove '${path}': Directory not empty` };
        }
      } else if (!opts.recursive) {
        return { ok: false, error: `cannot remove '${path}': Is a directory` };
      }
    }

    parentRes.node.children.delete(name);
    parentRes.node.mtime = this.nextTime();
    return { ok: true };
  }

  private cloneNode(node: FsNode, newName: string): FsNode {
    const copy: FsNode = {
      type: node.type,
      name: newName,
      mode: node.mode,
      owner: node.owner,
      group: node.group,
      mtime: this.nextTime(),
      content: node.content,
      target: node.target,
    };
    if (node.type === 'dir' && node.children) {
      copy.children = new Map();
      for (const [k, child] of node.children.entries()) {
        copy.children.set(k, this.cloneNode(child, k));
      }
    }
    return copy;
  }

  copy(src: string, dst: string, opts: { recursive?: boolean; preserve?: boolean; user?: string } = {}): FsResult {
    const srcAbs = normalizePath(src, '/');
    const dstAbs = normalizePath(dst, '/');
    const srcRes = this.resolve(srcAbs, { followSymlinks: true });
    if (!srcRes) {
      return { ok: false, error: `cannot stat '${src}': No such file or directory` };
    }

    if (srcRes.node.type === 'dir' && !opts.recursive) {
      return { ok: false, error: `-r not specified; omitting directory '${src}'` };
    }

    if (srcRes.node.type === 'dir' && (dstAbs === srcAbs || dstAbs.startsWith(srcAbs + '/'))) {
      return { ok: false, error: `cannot copy a directory, '${src}', into itself, '${dst}'` };
    }

    let finalDst = dstAbs;
    const dstRes = this.resolve(dstAbs, { followSymlinks: true });
    if (dstRes && dstRes.node.type === 'dir') {
      finalDst = normalizePath(basenamePath(srcAbs), dstAbs);
    }

    const parentPath = dirnamePath(finalDst);
    const parentRes = this.resolve(parentPath, { followSymlinks: true });
    if (!parentRes || parentRes.node.type !== 'dir' || !parentRes.node.children) {
      return { ok: false, error: `cannot create '${dst}': No such file or directory` };
    }

    const dstName = basenamePath(finalDst);
    const cloned = this.cloneNode(srcRes.node, dstName);
    if (!opts.preserve && opts.user) {
      cloned.owner = opts.user;
      cloned.group = opts.user;
    }
    parentRes.node.children.set(dstName, cloned);
    parentRes.node.mtime = this.nextTime();
    return { ok: true };
  }

  move(src: string, dst: string): FsResult {
    const srcAbs = normalizePath(src, '/');
    const dstAbs = normalizePath(dst, '/');
    if (srcAbs === '/') {
      return { ok: false, error: `cannot move '/'` };
    }
    const srcParentRes = this.resolve(dirnamePath(srcAbs), { followSymlinks: true });
    const srcName = basenamePath(srcAbs);
    const srcNode = srcParentRes?.node.children?.get(srcName);
    if (!srcNode || !srcParentRes?.node.children) {
      return { ok: false, error: `cannot stat '${src}': No such file or directory` };
    }

    let finalDst = dstAbs;
    const dstRes = this.resolve(dstAbs, { followSymlinks: true });
    if (dstRes && dstRes.node.type === 'dir') {
      finalDst = normalizePath(srcName, dstAbs);
    }

    if (srcNode.type === 'dir' && (finalDst === srcAbs || finalDst.startsWith(srcAbs + '/'))) {
      return { ok: false, error: `cannot move '${src}' to a subdirectory of itself, '${dst}'` };
    }

    if (finalDst === srcAbs) return { ok: true };

    const dstParentRes = this.resolve(dirnamePath(finalDst), { followSymlinks: true });
    if (!dstParentRes || dstParentRes.node.type !== 'dir' || !dstParentRes.node.children) {
      return { ok: false, error: `cannot move '${src}' to '${dst}': No such file or directory` };
    }

    const dstName = basenamePath(finalDst);
    srcParentRes.node.children.delete(srcName);
    srcNode.name = dstName;
    srcNode.mtime = this.nextTime();
    dstParentRes.node.children.set(dstName, srcNode);
    dstParentRes.node.mtime = this.nextTime();
    return { ok: true };
  }

  listDir(path: string): FsNode[] | null {
    const res = this.resolve(path, { followSymlinks: true });
    if (!res || res.node.type !== 'dir' || !res.node.children) return null;
    return Array.from(res.node.children.values()).sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  }

  snapshot(): Record<string, string | null> {
    const out: Record<string, string | null> = { '/': null };
    const walk = (node: FsNode, currentPath: string) => {
      if (!node.children) return;
      const entries = Array.from(node.children.entries()).sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
      for (const [name, child] of entries) {
        const full = currentPath === '/' ? `/${name}` : `${currentPath}/${name}`;
        if (child.type === 'dir') {
          out[full] = null;
          walk(child, full);
        } else if (child.type === 'file') {
          out[full] = child.content ?? '';
        } else {
          const resolved = this.resolve(full, { followSymlinks: true });
          out[full] = resolved && resolved.node.type === 'file' ? (resolved.node.content ?? '') : null;
        }
      }
    };
    walk(this.root, '/');
    return out;
  }

  expandGlob(pattern: string, cwd: string, home = DEFAULT_HOME): string[] {
    let working = pattern;
    const isTilde = working === '~' || working.startsWith('~/');
    if (working === '~') working = home;
    else if (working.startsWith('~/')) working = home + working.slice(1);

    const isAbs = working.startsWith('/');
    const hasTrailingSlash = working.length > 1 && working.endsWith('/');
    const rawSegs = working.split('/').filter((s) => s.length > 0);

    if (rawSegs.length === 0) {
      return isAbs ? ['/'] : [];
    }

    let candidates: { node: FsNode; display: string; abs: string }[] = [];
    if (isAbs) {
      candidates.push({ node: this.root, display: '', abs: '' });
    } else {
      const startRes = this.resolve(cwd, { followSymlinks: true });
      if (!startRes || startRes.node.type !== 'dir') return [];
      candidates.push({ node: startRes.node, display: '', abs: cwd === '/' ? '' : cwd });
    }

    for (let i = 0; i < rawSegs.length; i++) {
      const seg = rawSegs[i];
      const nextCandidates: { node: FsNode; display: string; abs: string }[] = [];
      const hasWildcard = hasUnescapedGlob(seg);

      for (const cand of candidates) {
        let dirNode = cand.node;
        if (dirNode.type === 'symlink') {
          const resolved = this.resolve(cand.abs || '/', { followSymlinks: true });
          if (!resolved) continue;
          dirNode = resolved.node;
        }
        if (dirNode.type !== 'dir' || !dirNode.children) continue;

        if (seg === '.') {
          const disp = cand.display ? `${cand.display}/.` : '.';
          nextCandidates.push({ node: dirNode, display: disp, abs: cand.abs });
        } else if (seg === '..') {
          const parentAbs = dirnamePath(cand.abs || '/');
          const parentRes = this.resolve(parentAbs, { followSymlinks: true });
          if (parentRes) {
            const disp = cand.display ? `${cand.display}/..` : '..';
            nextCandidates.push({ node: parentRes.node, display: disp, abs: parentAbs === '/' ? '' : parentAbs });
          }
        } else if (!hasWildcard) {
          const unescaped = unescapeGlobSegment(seg);
          const child = dirNode.children.get(unescaped);
          if (child) {
            const nextAbs = `${cand.abs}/${unescaped}`;
            const nextDisp = isAbs ? nextAbs : cand.display ? `${cand.display}/${unescaped}` : unescaped;
            nextCandidates.push({ node: child, display: nextDisp, abs: nextAbs });
          }
        } else {
          const matchHidden = seg.startsWith('.');
          for (const [childName, childNode] of dirNode.children.entries()) {
            if (!matchHidden && childName.startsWith('.')) continue;
            if (globMatch(seg, childName)) {
              const nextAbs = `${cand.abs}/${childName}`;
              const nextDisp = isAbs ? nextAbs : cand.display ? `${cand.display}/${childName}` : childName;
              nextCandidates.push({ node: childNode, display: nextDisp, abs: nextAbs });
            }
          }
        }
      }

      candidates = nextCandidates;
      if (candidates.length === 0) return [];
    }

    let results = candidates.map((c) => {
      let out = c.display || '/';
      if (isTilde && out.startsWith(home)) {
        // Keep expanded home path just like bash
      }
      if (hasTrailingSlash && !out.endsWith('/')) {
        out += '/';
      }
      return out;
    });

    if (hasTrailingSlash) {
      results = results.filter((_, idx) => {
        const n = candidates[idx].node;
        if (n.type === 'dir') return true;
        if (n.type === 'symlink') {
          const r = this.resolve(candidates[idx].abs, { followSymlinks: true });
          return r?.node.type === 'dir';
        }
        return false;
      });
    }

    results.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
    return results;
  }
}

export function hasUnescapedGlob(str: string): boolean {
  for (let i = 0; i < str.length; i++) {
    const ch = str[i];
    if (ch === '\\') {
      i++;
      continue;
    }
    if (ch === '*' || ch === '?' || ch === '[') return true;
  }
  return false;
}

function unescapeGlobSegment(str: string): string {
  let out = '';
  for (let i = 0; i < str.length; i++) {
    if (str[i] === '\\' && i + 1 < str.length) {
      out += str[i + 1];
      i++;
    } else {
      out += str[i];
    }
  }
  return out;
}

export function seedExerciseFiles(fs: VirtualFS, initialFs: Record<string, string>, cwd: string): void {
  fs.mkdir(cwd, { recursive: true, mode: 0o755, owner: 'learner', group: 'learner' });
  const entries = Object.entries(initialFs);
  for (const [rawPath, content] of entries) {
    const abs = normalizePath(rawPath, cwd);
    fs.writeFile(abs, content, {
      mode: 0o644,
      owner: 'learner',
      group: 'learner',
      createParents: true,
    });
  }
}
