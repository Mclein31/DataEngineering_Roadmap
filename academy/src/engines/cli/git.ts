import { dirnamePath, globMatch, normalizePath } from './fs';
import type { FsNode, VirtualFS } from './fs';
import type { CommandHandler } from './state';

interface GitCommit {
  id: string;
  parents: string[];
  message: string;
  author: string;
  timestamp: string;
  files: Record<string, string>;
}

interface GitIndex {
  staged: Record<string, string | null>; // path -> content (or null if staged deletion)
}

interface GitConfig {
  userName?: string;
  userEmail?: string;
}

function deterministicSha1(input: string): string {
  // Deterministic 40-char hex digest (pure TS, no host crypto required)
  let h1 = 0x67452301;
  let h2 = 0xefcdab89;
  let h3 = 0x98badcfe;
  let h4 = 0x10325476;
  let h5 = 0xc3d2e1f0;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 = (Math.imul(h1, 31) ^ ch) >>> 0;
    h2 = (Math.imul(h2, 33) ^ (ch + i)) >>> 0;
    h3 = (Math.imul(h3, 37) ^ (ch * 7)) >>> 0;
    h4 = (Math.imul(h4, 39) ^ (ch * 13)) >>> 0;
    h5 = (Math.imul(h5, 41) ^ (ch + 17)) >>> 0;
  }
  const hex = (n: number) => (n >>> 0).toString(16).padStart(8, '0');
  return hex(h1) + hex(h2) + hex(h3) + hex(h4) + hex(h5);
}

function findRepoRoot(fs: VirtualFS, startDir: string): string | null {
  let cur = normalizePath(startDir, '/');
  while (true) {
    if (fs.isDir(cur === '/' ? '/.git' : `${cur}/.git`)) {
      return cur;
    }
    if (cur === '/') return null;
    cur = dirnamePath(cur);
  }
}

function gitFilePath(repoRoot: string, rel: string): string {
  return repoRoot === '/' ? `/.git/${rel}` : `${repoRoot}/.git/${rel}`;
}

function workFilePath(repoRoot: string, rel: string): string {
  return repoRoot === '/' ? `/${rel}` : `${repoRoot}/${rel}`;
}

function toRelPath(repoRoot: string, absPath: string): string {
  if (repoRoot === '/') return absPath.slice(1);
  if (absPath === repoRoot) return '';
  if (absPath.startsWith(repoRoot + '/')) return absPath.slice(repoRoot.length + 1);
  return absPath;
}

function readGitignoreRules(fs: VirtualFS, repoRoot: string): { pattern: string; dirOnly: boolean; negate: boolean; anchored: boolean }[] {
  const rd = fs.readFile(workFilePath(repoRoot, '.gitignore'));
  if (!rd.ok || !rd.value) return [];
  const rules: { pattern: string; dirOnly: boolean; negate: boolean; anchored: boolean }[] = [];
  for (const rawLine of rd.value.split('\n')) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    let negate = false;
    let pat = line;
    if (pat.startsWith('!')) {
      negate = true;
      pat = pat.slice(1);
    }
    const dirOnly = pat.endsWith('/');
    if (dirOnly) pat = pat.slice(0, -1);
    const anchored = pat.startsWith('/');
    if (anchored) pat = pat.slice(1);
    if (pat) rules.push({ pattern: pat, dirOnly, negate, anchored });
  }
  return rules;
}

function isIgnored(
  relPath: string,
  isDir: boolean,
  rules: { pattern: string; dirOnly: boolean; negate: boolean; anchored: boolean }[]
): boolean {
  let ignored = false;
  const parts = relPath.split('/');
  for (const r of rules) {
    if (r.dirOnly && !isDir) {
      // Also match files inside an ignored directory
      const matchesAncestorDir = parts.slice(0, -1).some((seg, idx) => {
        const subPath = parts.slice(0, idx + 1).join('/');
        return r.anchored ? globMatch(r.pattern, subPath) : globMatch(r.pattern, seg);
      });
      if (matchesAncestorDir) ignored = !r.negate;
      continue;
    }

    let matched = false;
    if (r.anchored || r.pattern.includes('/')) {
      matched = globMatch(r.pattern, relPath);
    } else {
      matched = parts.some((seg) => globMatch(r.pattern, seg));
    }
    if (matched) ignored = !r.negate;
  }
  return ignored;
}

function scanWorkingTree(
  fs: VirtualFS,
  repoRoot: string,
  ignoreRules: { pattern: string; dirOnly: boolean; negate: boolean; anchored: boolean }[]
): { trackedOrVisible: Map<string, string>; ignoredDirs: Set<string> } {
  const files = new Map<string, string>();
  const ignoredDirs = new Set<string>();

  const walk = (node: FsNode, relPrefix: string) => {
    if (!node.children) return;
    const entries = Array.from(node.children.values()).sort((a, b) => (a.name < b.name ? -1 : 1));
    for (const child of entries) {
      if (child.name === '.git') continue;
      const rel = relPrefix ? `${relPrefix}/${child.name}` : child.name;
      if (isIgnored(rel, child.type === 'dir', ignoreRules)) {
        if (child.type === 'dir') ignoredDirs.add(rel);
        continue;
      }
      if (child.type === 'dir') {
        walk(child, rel);
      } else if (child.type === 'file') {
        files.set(rel, child.content ?? '');
      }
    }
  };

  const rootRes = fs.resolve(repoRoot);
  if (rootRes) walk(rootRes.node, '');
  return { trackedOrVisible: files, ignoredDirs };
}

function readHead(fs: VirtualFS, repoRoot: string): { branch: string | null; detachedId: string | null } {
  const rd = fs.readFile(gitFilePath(repoRoot, 'HEAD'));
  const raw = (rd.value ?? '').trim();
  if (raw.startsWith('ref: refs/heads/')) {
    return { branch: raw.slice('ref: refs/heads/'.length), detachedId: null };
  }
  return { branch: null, detachedId: raw || null };
}

function resolveRef(fs: VirtualFS, repoRoot: string, refOrSha: string): string | null {
  if (refOrSha === 'HEAD') {
    const head = readHead(fs, repoRoot);
    if (head.branch) {
      const refRd = fs.readFile(gitFilePath(repoRoot, `refs/heads/${head.branch}`));
      return refRd.ok && refRd.value ? refRd.value.trim() : null;
    }
    return head.detachedId;
  }

  const branchRd = fs.readFile(gitFilePath(repoRoot, `refs/heads/${refOrSha}`));
  if (branchRd.ok && branchRd.value) return branchRd.value.trim();

  // Check full or prefix commit SHA in objects/
  const objectsDir = fs.listDir(gitFilePath(repoRoot, 'objects'));
  if (objectsDir) {
    const match = objectsDir.find((n) => n.name.startsWith(refOrSha) && n.name.endsWith('.json'));
    if (match) return match.name.slice(0, -5);
  }
  return null;
}

function readCommit(fs: VirtualFS, repoRoot: string, id: string | null): GitCommit | null {
  if (!id) return null;
  const rd = fs.readFile(gitFilePath(repoRoot, `objects/${id}.json`));
  if (!rd.ok || !rd.value) return null;
  return JSON.parse(rd.value) as GitCommit;
}

function writeCommit(fs: VirtualFS, repoRoot: string, commit: GitCommit): void {
  fs.writeFile(gitFilePath(repoRoot, `objects/${commit.id}.json`), JSON.stringify(commit, null, 2) + '\n', {
    createParents: true,
    owner: 'learner',
    group: 'learner',
  });
}

function readIndex(fs: VirtualFS, repoRoot: string): GitIndex {
  const rd = fs.readFile(gitFilePath(repoRoot, 'index.json'));
  if (!rd.ok || !rd.value) return { staged: {} };
  return JSON.parse(rd.value) as GitIndex;
}

function writeIndex(fs: VirtualFS, repoRoot: string, index: GitIndex): void {
  fs.writeFile(gitFilePath(repoRoot, 'index.json'), JSON.stringify(index, null, 2) + '\n', {
    createParents: true,
    owner: 'learner',
    group: 'learner',
  });
}

function readGitConfig(fs: VirtualFS, repoRoot: string): GitConfig {
  const rd = fs.readFile(gitFilePath(repoRoot, 'config.json'));
  if (!rd.ok || !rd.value) return {};
  return JSON.parse(rd.value) as GitConfig;
}

function listBranches(fs: VirtualFS, repoRoot: string): string[] {
  const baseDir = gitFilePath(repoRoot, 'refs/heads');
  const rootRes = fs.resolve(baseDir);
  if (!rootRes || rootRes.node.type !== 'dir') return [];
  const branches: string[] = [];
  const walk = (node: FsNode, prefix: string) => {
    if (!node.children) return;
    for (const child of node.children.values()) {
      const name = prefix ? `${prefix}/${child.name}` : child.name;
      if (child.type === 'dir') walk(child, name);
      else if (child.type === 'file') branches.push(name);
    }
  };
  walk(rootRes.node, '');
  return branches.sort();
}

function getEffectiveIndexMap(headCommit: GitCommit | null, index: GitIndex): Map<string, string> {
  const map = new Map<string, string>();
  if (headCommit) {
    for (const [k, v] of Object.entries(headCommit.files)) {
      map.set(k, v);
    }
  }
  for (const [k, v] of Object.entries(index.staged)) {
    if (v === null) map.delete(k);
    else map.set(k, v);
  }
  return map;
}

function computeUnifiedDiff(path: string, oldText: string, newText: string): string {
  const a = oldText === '' ? [] : (oldText.endsWith('\n') ? oldText.slice(0, -1) : oldText).split('\n');
  const b = newText === '' ? [] : (newText.endsWith('\n') ? newText.slice(0, -1) : newText).split('\n');

  // Simple LCS matrix (fast for typical lesson files)
  const m = a.length;
  const n = b.length;
  const dp: number[][] = Array.from({ length: m + 1 }, () => new Array<number>(n + 1).fill(0));
  for (let i = m - 1; i >= 0; i--) {
    for (let j = n - 1; j >= 0; j--) {
      if (a[i] === b[j]) dp[i][j] = 1 + dp[i + 1][j + 1];
      else dp[i][j] = Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
  }

  const hunks: string[] = [];
  let i = 0;
  let j = 0;
  while (i < m || j < n) {
    if (i < m && j < n && a[i] === b[j]) {
      hunks.push(` ${a[i]}`);
      i++;
      j++;
    } else if (j < n && (i === m || dp[i][j + 1] >= dp[i + 1][j])) {
      hunks.push(`+${b[j]}`);
      j++;
    } else if (i < m) {
      hunks.push(`-${a[i]}`);
      i++;
    }
  }

  return [
    `diff --git a/${path} b/${path}`,
    `--- a/${path}`,
    `+++ b/${path}`,
    `@@ -1,${m} +1,${n} @@`,
    ...hunks,
  ].join('\n') + '\n';
}

function findMergeBase(fs: VirtualFS, repoRoot: string, c1: string, c2: string): string | null {
  const ancestors1 = new Set<string>();
  const queue1 = [c1];
  while (queue1.length > 0) {
    const id = queue1.shift()!;
    if (ancestors1.has(id)) continue;
    ancestors1.add(id);
    const c = readCommit(fs, repoRoot, id);
    if (c) queue1.push(...c.parents);
  }
  const queue2 = [c2];
  const visited2 = new Set<string>();
  while (queue2.length > 0) {
    const id = queue2.shift()!;
    if (ancestors1.has(id)) return id;
    if (visited2.has(id)) continue;
    visited2.add(id);
    const c = readCommit(fs, repoRoot, id);
    if (c) queue2.push(...c.parents);
  }
  return null;
}

export const cmdGit: CommandHandler = (args, ctx) => {
  const sub = args[0];
  const rest = args.slice(1);
  const home = ctx.state.env.get('HOME') ?? '/home/learner';

  if (!sub || sub === '--help' || sub === 'help') {
    ctx.stdout('usage: git <init|status|add|commit|log|branch|checkout|switch|merge|diff|restore|config>\n');
    return 0;
  }

  if (sub === 'init') {
    let defaultBranch = 'main';
    let targetDir = ctx.state.cwd;
    for (let i = 0; i < rest.length; i++) {
      if ((rest[i] === '-b' || rest[i] === '--initial-branch') && i + 1 < rest.length) {
        defaultBranch = rest[++i];
      } else if (!rest[i].startsWith('-')) {
        targetDir = normalizePath(rest[i], ctx.state.cwd, home);
      }
    }
    ctx.state.fs.mkdir(targetDir, { recursive: true, owner: 'learner', group: 'learner' });
    const already = ctx.state.fs.isDir(gitFilePath(targetDir, '.').slice(0, -2));
    ctx.state.fs.mkdir(gitFilePath(targetDir, 'refs/heads'), { recursive: true, owner: 'learner', group: 'learner' });
    ctx.state.fs.mkdir(gitFilePath(targetDir, 'objects'), { recursive: true, owner: 'learner', group: 'learner' });
    ctx.state.fs.writeFile(gitFilePath(targetDir, 'HEAD'), `ref: refs/heads/${defaultBranch}\n`, { owner: 'learner', group: 'learner' });
    if (!ctx.state.fs.exists(gitFilePath(targetDir, 'index.json'))) {
      writeIndex(ctx.state.fs, targetDir, { staged: {} });
    }
    ctx.stdout(`${already ? 'Reinitialized existing' : 'Initialized empty'} Git repository in ${targetDir === '/' ? '/.git/' : `${targetDir}/.git/`}\n`);
    return 0;
  }

  const repoRoot = findRepoRoot(ctx.state.fs, ctx.state.cwd);
  if (!repoRoot) {
    ctx.stderr('fatal: not a git repository (or any of the parent directories): .git\n');
    return 128;
  }

  const head = readHead(ctx.state.fs, repoRoot);
  const headSha = resolveRef(ctx.state.fs, repoRoot, 'HEAD');
  const headCommit = readCommit(ctx.state.fs, repoRoot, headSha);
  const index = readIndex(ctx.state.fs, repoRoot);
  const ignoreRules = readGitignoreRules(ctx.state.fs, repoRoot);

  if (sub === 'config') {
    const cfg = readGitConfig(ctx.state.fs, repoRoot);
    const filtered = rest.filter((a) => a !== '--global' && a !== '--local');
    const key = filtered[0];
    const val = filtered[1];
    if (key === 'user.name') {
      if (val === undefined) ctx.stdout((cfg.userName ?? 'Data Learner') + '\n');
      else {
        cfg.userName = val;
        ctx.state.fs.writeFile(gitFilePath(repoRoot, 'config.json'), JSON.stringify(cfg, null, 2));
      }
      return 0;
    }
    if (key === 'user.email') {
      if (val === undefined) ctx.stdout((cfg.userEmail ?? 'learner@academy.local') + '\n');
      else {
        cfg.userEmail = val;
        ctx.state.fs.writeFile(gitFilePath(repoRoot, 'config.json'), JSON.stringify(cfg, null, 2));
      }
      return 0;
    }
    return 0;
  }

  if (sub === 'status') {
    const short = rest.includes('-s') || rest.includes('--short');
    const { trackedOrVisible } = scanWorkingTree(ctx.state.fs, repoRoot, ignoreRules);
    const effectiveIndex = getEffectiveIndexMap(headCommit, index);
    const headFiles = headCommit?.files ?? {};

    const stagedChanges: { code: string; path: string }[] = [];
    const unstagedChanges: { code: string; path: string }[] = [];
    const untracked: string[] = [];

    const allIndexKeys = new Set([...Object.keys(headFiles), ...effectiveIndex.keys()]);
    for (const p of Array.from(allIndexKeys).sort()) {
      const inHead = Object.prototype.hasOwnProperty.call(headFiles, p);
      const inIdx = effectiveIndex.has(p);
      if (!inHead && inIdx) stagedChanges.push({ code: 'new file', path: p });
      else if (inHead && !inIdx) stagedChanges.push({ code: 'deleted', path: p });
      else if (inHead && inIdx && headFiles[p] !== effectiveIndex.get(p)) stagedChanges.push({ code: 'modified', path: p });
    }

    for (const [p, idxContent] of Array.from(effectiveIndex.entries()).sort((a, b) => (a[0] < b[0] ? -1 : 1))) {
      if (!trackedOrVisible.has(p)) {
        unstagedChanges.push({ code: 'deleted', path: p });
      } else if (trackedOrVisible.get(p) !== idxContent) {
        unstagedChanges.push({ code: 'modified', path: p });
      }
    }

    for (const p of Array.from(trackedOrVisible.keys()).sort()) {
      if (!effectiveIndex.has(p)) {
        untracked.push(p);
      }
    }

    if (short) {
      for (const s of stagedChanges) {
        const ch = s.code === 'new file' ? 'A' : s.code === 'deleted' ? 'D' : 'M';
        ctx.stdout(`${ch}  ${s.path}\n`);
      }
      for (const u of unstagedChanges) {
        const ch = u.code === 'deleted' ? 'D' : 'M';
        ctx.stdout(` ${ch} ${u.path}\n`);
      }
      for (const u of untracked) {
        ctx.stdout(`?? ${u}\n`);
      }
      return 0;
    }

    ctx.stdout(head.branch ? `On branch ${head.branch}\n` : `HEAD detached at ${headSha?.slice(0, 7) ?? 'unknown'}\n`);
    if (!headCommit) ctx.stdout('\nNo commits yet\n');

    if (stagedChanges.length > 0) {
      ctx.stdout('\nChanges to be committed:\n  (use "git restore --staged <file>..." to unstage)\n');
      for (const s of stagedChanges) {
        ctx.stdout(`\t${s.code}:   ${s.path}\n`);
      }
    }
    if (unstagedChanges.length > 0) {
      ctx.stdout('\nChanges not staged for commit:\n  (use "git add <file>..." to update what will be committed)\n');
      for (const u of unstagedChanges) {
        ctx.stdout(`\t${u.code}:   ${u.path}\n`);
      }
    }
    if (untracked.length > 0) {
      ctx.stdout('\nUntracked files:\n  (use "git add <file>..." to include in what will be committed)\n');
      for (const u of untracked) {
        ctx.stdout(`\t${u}\n`);
      }
    }
    if (stagedChanges.length === 0 && unstagedChanges.length === 0 && untracked.length === 0) {
      ctx.stdout('nothing to commit, working tree clean\n');
    }
    return 0;
  }

  if (sub === 'add') {
    if (rest.length === 0) {
      ctx.stderr('Nothing specified, nothing added.\n');
      return 0;
    }
    const { trackedOrVisible } = scanWorkingTree(ctx.state.fs, repoRoot, ignoreRules);
    const effectiveIndex = getEffectiveIndexMap(headCommit, index);

    const stagePath = (rel: string) => {
      if (trackedOrVisible.has(rel)) {
        index.staged[rel] = trackedOrVisible.get(rel)!;
      } else if (effectiveIndex.has(rel) || Object.prototype.hasOwnProperty.call(headCommit?.files ?? {}, rel)) {
        index.staged[rel] = null;
      }
    };

    for (const target of rest) {
      if (target === '.' || target === '-A' || target === '--all') {
        for (const rel of trackedOrVisible.keys()) stagePath(rel);
        for (const rel of effectiveIndex.keys()) {
          if (!trackedOrVisible.has(rel)) index.staged[rel] = null;
        }
        continue;
      }
      const abs = normalizePath(target, ctx.state.cwd, home);
      const rel = toRelPath(repoRoot, abs);
      if (ctx.state.fs.isDir(abs)) {
        const prefix = rel ? rel + '/' : '';
        for (const p of trackedOrVisible.keys()) {
          if (p.startsWith(prefix)) stagePath(p);
        }
        continue;
      }
      if (!ctx.state.fs.exists(abs) && !effectiveIndex.has(rel)) {
        ctx.stderr(`fatal: pathspec '${target}' did not match any files\n`);
        return 128;
      }
      if (isIgnored(rel, false, ignoreRules)) {
        ctx.stderr(`The following paths are ignored by one of your .gitignore files:\n${rel}\n`);
        return 1;
      }
      stagePath(rel);
    }
    writeIndex(ctx.state.fs, repoRoot, index);
    return 0;
  }

  if (sub === 'commit') {
    let message: string | null = null;
    let stageAllTracked = false;
    for (let i = 0; i < rest.length; i++) {
      if (rest[i] === '-m' && i + 1 < rest.length) {
        message = rest[++i];
      } else if (rest[i] === '-am' && i + 1 < rest.length) {
        stageAllTracked = true;
        message = rest[++i];
      } else if (rest[i] === '-a' || rest[i] === '--all') {
        stageAllTracked = true;
      }
    }

    if (message === null) {
      ctx.stderr('error: switch `m\' requires a value (use git commit -m "message")\n');
      return 128;
    }

    if (stageAllTracked) {
      const { trackedOrVisible } = scanWorkingTree(ctx.state.fs, repoRoot, ignoreRules);
      const eff = getEffectiveIndexMap(headCommit, index);
      for (const rel of eff.keys()) {
        if (trackedOrVisible.has(rel)) index.staged[rel] = trackedOrVisible.get(rel)!;
        else index.staged[rel] = null;
      }
    }

    const headFiles = headCommit?.files ?? {};
    const nextFilesMap = getEffectiveIndexMap(headCommit, index);
    const nextFiles: Record<string, string> = {};
    for (const k of Array.from(nextFilesMap.keys()).sort()) {
      nextFiles[k] = nextFilesMap.get(k)!;
    }

    const changed =
      Object.keys(headFiles).length !== Object.keys(nextFiles).length ||
      Object.keys(nextFiles).some((k) => !Object.prototype.hasOwnProperty.call(headFiles, k) || headFiles[k] !== nextFiles[k]);

    if (!changed) {
      ctx.stdout(head.branch ? `On branch ${head.branch}\nnothing to commit, working tree clean\n` : 'nothing to commit\n');
      return 1;
    }

    const cfg = readGitConfig(ctx.state.fs, repoRoot);
    const author = `${cfg.userName ?? 'Data Learner'} <${cfg.userEmail ?? 'learner@academy.local'}>`;
    const parents = headSha ? [headSha] : [];
    const payload = JSON.stringify({ parents, message, files: nextFiles, seq: ctx.state.history.length });
    const id = deterministicSha1(payload);
    const commit: GitCommit = {
      id,
      parents,
      message,
      author,
      timestamp: new Date().toISOString(),
      files: nextFiles,
    };

    writeCommit(ctx.state.fs, repoRoot, commit);
    if (head.branch) {
      ctx.state.fs.writeFile(gitFilePath(repoRoot, `refs/heads/${head.branch}`), id + '\n', {
        createParents: true,
        owner: 'learner',
        group: 'learner',
      });
    } else {
      ctx.state.fs.writeFile(gitFilePath(repoRoot, 'HEAD'), id + '\n');
    }
    writeIndex(ctx.state.fs, repoRoot, { staged: {} });

    const branchLabel = head.branch ?? 'detached HEAD';
    const rootMarker = parents.length === 0 ? ' (root-commit)' : '';
    ctx.stdout(`[${branchLabel}${rootMarker} ${id.slice(0, 7)}] ${message}\n`);
    return 0;
  }

  if (sub === 'log') {
    const oneline = rest.includes('--oneline');
    let limit = Infinity;
    const nIdx = rest.indexOf('-n');
    if (nIdx !== -1 && rest[nIdx + 1]) limit = parseInt(rest[nIdx + 1], 10) || Infinity;
    for (const r of rest) {
      if (/^-\d+$/.test(r)) limit = parseInt(r.slice(1), 10);
    }

    if (!headSha) {
      ctx.stderr(`fatal: your current branch '${head.branch ?? 'main'}' does not have any commits yet\n`);
      return 128;
    }

    // Build branch pointer labels
    const branchTips = new Map<string, string[]>();
    for (const b of listBranches(ctx.state.fs, repoRoot)) {
      const tip = resolveRef(ctx.state.fs, repoRoot, b);
      if (tip) {
        const list = branchTips.get(tip) ?? [];
        list.push(b);
        branchTips.set(tip, list);
      }
    }

    let curId: string | null = headSha;
    let count = 0;
    while (curId && count < limit) {
      const c = readCommit(ctx.state.fs, repoRoot, curId);
      if (!c) break;
      const tips = branchTips.get(c.id);
      let deco = '';
      if (tips && tips.length > 0) {
        const parts = tips.map((b) => (b === head.branch && c.id === headSha ? `HEAD -> ${b}` : b));
        deco = ` (${parts.join(', ')})`;
      }
      if (oneline) {
        ctx.stdout(`${c.id.slice(0, 7)}${deco} ${c.message}\n`);
      } else {
        if (count > 0) ctx.stdout('\n');
        ctx.stdout(`commit ${c.id}${deco}\nAuthor: ${c.author}\nDate:   ${c.timestamp}\n\n    ${c.message}\n`);
      }
      curId = c.parents[0] ?? null;
      count++;
    }
    return 0;
  }

  if (sub === 'branch') {
    const delFlag = rest.includes('-d') || rest.includes('-D');
    const names = rest.filter((a) => !a.startsWith('-'));

    if (delFlag) {
      if (names.length === 0) {
        ctx.stderr('fatal: branch name required\n');
        return 128;
      }
      const target = names[0];
      if (target === head.branch) {
        ctx.stderr(`error: Cannot delete branch '${target}' checked out at '${repoRoot}'.\n`);
        return 1;
      }
      const refPath = gitFilePath(repoRoot, `refs/heads/${target}`);
      if (!ctx.state.fs.exists(refPath)) {
        ctx.stderr(`error: branch '${target}' not found.\n`);
        return 1;
      }
      ctx.state.fs.remove(refPath);
      ctx.stdout(`Deleted branch ${target}.\n`);
      return 0;
    }

    if (names.length === 0) {
      const branches = listBranches(ctx.state.fs, repoRoot);
      if (branches.length === 0 && head.branch && !headSha) {
        return 0;
      }
      for (const b of branches) {
        ctx.stdout(`${b === head.branch ? '* ' : '  '}${b}\n`);
      }
      return 0;
    }

    if (!headSha) {
      ctx.stderr(`fatal: not a valid object name: '${head.branch ?? 'HEAD'}'\n`);
      return 128;
    }
    const newBranch = names[0];
    ctx.state.fs.writeFile(gitFilePath(repoRoot, `refs/heads/${newBranch}`), headSha + '\n', {
      createParents: true,
      owner: 'learner',
      group: 'learner',
    });
    return 0;
  }

  if (sub === 'checkout' || sub === 'switch') {
    const createFlag = rest.includes('-b') || rest.includes('-c');
    const dashDashIdx = rest.indexOf('--');

    if (sub === 'checkout' && dashDashIdx !== -1) {
      const files = rest.slice(dashDashIdx + 1);
      const eff = getEffectiveIndexMap(headCommit, index);
      for (const f of files) {
        const rel = toRelPath(repoRoot, normalizePath(f, ctx.state.cwd, home));
        if (eff.has(rel)) {
          ctx.state.fs.writeFile(workFilePath(repoRoot, rel), eff.get(rel)!, { createParents: true, owner: 'learner', group: 'learner' });
        } else {
          ctx.stderr(`error: pathspec '${f}' did not match any file(s) known to git\n`);
          return 1;
        }
      }
      return 0;
    }

    const target = rest.find((a) => !a.startsWith('-'));
    if (!target) {
      ctx.stderr(`git ${sub}: missing branch or commit\n`);
      return 1;
    }

    if (createFlag) {
      if (ctx.state.fs.exists(gitFilePath(repoRoot, `refs/heads/${target}`))) {
        ctx.stderr(`fatal: a branch named '${target}' already exists\n`);
        return 128;
      }
      if (headSha) {
        ctx.state.fs.writeFile(gitFilePath(repoRoot, `refs/heads/${target}`), headSha + '\n', {
          createParents: true,
          owner: 'learner',
          group: 'learner',
        });
      }
      ctx.state.fs.writeFile(gitFilePath(repoRoot, 'HEAD'), `ref: refs/heads/${target}\n`);
      ctx.stdout(`Switched to a new branch '${target}'\n`);
      return 0;
    }

    const branchExists = ctx.state.fs.exists(gitFilePath(repoRoot, `refs/heads/${target}`));
    const targetSha = resolveRef(ctx.state.fs, repoRoot, target);
    if (!targetSha) {
      ctx.stderr(`error: pathspec '${target}' did not match any file(s) known to git\n`);
      return 1;
    }

    const targetCommit = readCommit(ctx.state.fs, repoRoot, targetSha);
    if (targetCommit) {
      // Update working tree for tracked files
      const oldFiles = headCommit?.files ?? {};
      for (const oldPath of Object.keys(oldFiles)) {
        if (!Object.prototype.hasOwnProperty.call(targetCommit.files, oldPath)) {
          ctx.state.fs.remove(workFilePath(repoRoot, oldPath), { force: true });
        }
      }
      for (const [p, content] of Object.entries(targetCommit.files)) {
        ctx.state.fs.writeFile(workFilePath(repoRoot, p), content, { createParents: true, owner: 'learner', group: 'learner' });
      }
    }

    writeIndex(ctx.state.fs, repoRoot, { staged: {} });
    if (branchExists) {
      ctx.state.fs.writeFile(gitFilePath(repoRoot, 'HEAD'), `ref: refs/heads/${target}\n`);
      ctx.stdout(`Switched to branch '${target}'\n`);
    } else {
      ctx.state.fs.writeFile(gitFilePath(repoRoot, 'HEAD'), targetSha + '\n');
      ctx.stdout(`Note: switching to '${target}'.\nHEAD is now at ${targetSha.slice(0, 7)}\n`);
    }
    return 0;
  }

  if (sub === 'merge') {
    const sourceBranch = rest.find((a) => !a.startsWith('-'));
    if (!sourceBranch) {
      ctx.stderr('git merge: specify a branch to merge\n');
      return 1;
    }
    const sourceSha = resolveRef(ctx.state.fs, repoRoot, sourceBranch);
    if (!sourceSha) {
      ctx.stderr(`merge: ${sourceBranch} - not something we can merge\n`);
      return 1;
    }
    if (!headSha) {
      ctx.stderr('fatal: cannot merge into an unborn branch\n');
      return 128;
    }
    if (headSha === sourceSha) {
      ctx.stdout('Already up to date.\n');
      return 0;
    }

    const baseSha = findMergeBase(ctx.state.fs, repoRoot, headSha, sourceSha);
    if (baseSha === sourceSha) {
      ctx.stdout('Already up to date.\n');
      return 0;
    }

    const targetCommit = readCommit(ctx.state.fs, repoRoot, sourceSha)!;
    // Fast-forward
    if (baseSha === headSha) {
      if (head.branch) {
        ctx.state.fs.writeFile(gitFilePath(repoRoot, `refs/heads/${head.branch}`), sourceSha + '\n', {
          createParents: true,
          owner: 'learner',
          group: 'learner',
        });
      } else {
        ctx.state.fs.writeFile(gitFilePath(repoRoot, 'HEAD'), sourceSha + '\n');
      }
      const oldFiles = headCommit?.files ?? {};
      for (const oldPath of Object.keys(oldFiles)) {
        if (!Object.prototype.hasOwnProperty.call(targetCommit.files, oldPath)) {
          ctx.state.fs.remove(workFilePath(repoRoot, oldPath), { force: true });
        }
      }
      for (const [p, content] of Object.entries(targetCommit.files)) {
        ctx.state.fs.writeFile(workFilePath(repoRoot, p), content, { createParents: true, owner: 'learner', group: 'learner' });
      }
      writeIndex(ctx.state.fs, repoRoot, { staged: {} });
      ctx.stdout(`Updating ${headSha.slice(0, 7)}..${sourceSha.slice(0, 7)}\nFast-forward\n`);
      return 0;
    }

    // 3-way merge
    const baseCommit = readCommit(ctx.state.fs, repoRoot, baseSha);
    const baseFiles = baseCommit?.files ?? {};
    const oursFiles = headCommit?.files ?? {};
    const theirsFiles = targetCommit.files;
    const allPaths = new Set([...Object.keys(baseFiles), ...Object.keys(oursFiles), ...Object.keys(theirsFiles)]);
    const mergedFiles: Record<string, string> = {};
    const conflicts: string[] = [];

    for (const p of Array.from(allPaths).sort()) {
      const b = baseFiles[p];
      const o = oursFiles[p];
      const t = theirsFiles[p];
      if (o === t) {
        if (o !== undefined) mergedFiles[p] = o;
      } else if (o === b) {
        if (t !== undefined) mergedFiles[p] = t;
      } else if (t === b) {
        if (o !== undefined) mergedFiles[p] = o;
      } else {
        conflicts.push(p);
        mergedFiles[p] = `<<<<<<< HEAD\n${o ?? ''}=======\n${t ?? ''}>>>>>>> ${sourceBranch}\n`;
      }
    }

    for (const oldPath of Object.keys(oursFiles)) {
      if (!Object.prototype.hasOwnProperty.call(mergedFiles, oldPath)) {
        ctx.state.fs.remove(workFilePath(repoRoot, oldPath), { force: true });
      }
    }
    for (const [p, content] of Object.entries(mergedFiles)) {
      ctx.state.fs.writeFile(workFilePath(repoRoot, p), content, { createParents: true, owner: 'learner', group: 'learner' });
    }

    if (conflicts.length > 0) {
      for (const c of conflicts) {
        ctx.stdout(`CONFLICT (content): Merge conflict in ${c}\n`);
      }
      ctx.stdout('Automatic merge failed; fix conflicts and then commit the result.\n');
      return 1;
    }

    const cfg = readGitConfig(ctx.state.fs, repoRoot);
    const msg = `Merge branch '${sourceBranch}' into ${head.branch ?? 'HEAD'}`;
    const id = deterministicSha1(JSON.stringify({ parents: [headSha, sourceSha], msg, mergedFiles }));
    const mergeCommit: GitCommit = {
      id,
      parents: [headSha, sourceSha],
      message: msg,
      author: `${cfg.userName ?? 'Data Learner'} <${cfg.userEmail ?? 'learner@academy.local'}>`,
      timestamp: new Date().toISOString(),
      files: mergedFiles,
    };
    writeCommit(ctx.state.fs, repoRoot, mergeCommit);
    if (head.branch) {
      ctx.state.fs.writeFile(gitFilePath(repoRoot, `refs/heads/${head.branch}`), id + '\n', {
        createParents: true,
        owner: 'learner',
        group: 'learner',
      });
    } else {
      ctx.state.fs.writeFile(gitFilePath(repoRoot, 'HEAD'), id + '\n');
    }
    writeIndex(ctx.state.fs, repoRoot, { staged: {} });
    ctx.stdout(`Merge made by the 'ort' strategy.\n`);
    return 0;
  }

  if (sub === 'diff') {
    const staged = rest.includes('--staged') || rest.includes('--cached');
    const nameOnly = rest.includes('--name-only');
    const { trackedOrVisible } = scanWorkingTree(ctx.state.fs, repoRoot, ignoreRules);
    const effectiveIndex = getEffectiveIndexMap(headCommit, index);
    const headFiles = headCommit?.files ?? {};

    let leftMap: Map<string, string>;
    let rightMap: Map<string, string>;

    if (staged) {
      leftMap = new Map(Object.entries(headFiles));
      rightMap = effectiveIndex;
    } else {
      leftMap = effectiveIndex;
      rightMap = new Map<string, string>();
      for (const k of effectiveIndex.keys()) {
        if (trackedOrVisible.has(k)) rightMap.set(k, trackedOrVisible.get(k)!);
      }
    }

    const allPaths = Array.from(new Set([...leftMap.keys(), ...rightMap.keys()])).sort();
    for (const p of allPaths) {
      const oldVal = leftMap.get(p) ?? '';
      const newVal = rightMap.get(p) ?? '';
      if (leftMap.has(p) === rightMap.has(p) && oldVal === newVal) continue;
      if (nameOnly) {
        ctx.stdout(p + '\n');
      } else {
        ctx.stdout(computeUnifiedDiff(p, oldVal, newVal));
      }
    }
    return 0;
  }

  if (sub === 'restore') {
    const staged = rest.includes('--staged');
    const paths = rest.filter((a) => !a.startsWith('-'));
    if (paths.length === 0) {
      ctx.stderr('fatal: you must specify path(s) to restore\n');
      return 128;
    }

    for (const p of paths) {
      const rel = toRelPath(repoRoot, normalizePath(p, ctx.state.cwd, home));
      if (staged) {
        delete index.staged[rel];
        writeIndex(ctx.state.fs, repoRoot, index);
      } else {
        const eff = getEffectiveIndexMap(headCommit, index);
        if (!eff.has(rel)) {
          ctx.stderr(`error: pathspec '${p}' did not match any file(s) known to git\n`);
          return 1;
        }
        ctx.state.fs.writeFile(workFilePath(repoRoot, rel), eff.get(rel)!, { createParents: true, owner: 'learner', group: 'learner' });
      }
    }
    return 0;
  }

  ctx.stderr(`git: '${sub}' is not a git command. See 'git --help'.\n`);
  return 1;
};
