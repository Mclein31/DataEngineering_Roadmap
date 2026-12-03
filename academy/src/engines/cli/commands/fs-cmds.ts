import {
  basenamePath,
  canExec,
  canRead,
  dirnamePath,
  formatLongMode,
  globMatch,
  normalizePath,
  parseChmod,
} from '../fs';
import type { FsNode } from '../fs';
import type { CommandHandler } from '../state';
import { formatHumanSize, formatIsoDate, formatLsDate, parseShortFlags } from './utils';

export const cmdPwd: CommandHandler = (_args, ctx) => {
  ctx.stdout(ctx.state.cwd + '\n');
  return 0;
};

export const cmdCd: CommandHandler = (args, ctx) => {
  const home = ctx.state.env.get('HOME') ?? '/home/learner';
  let targetArg = args[0];

  if (targetArg === '-P' || targetArg === '-L') {
    targetArg = args[1];
  }

  let targetPath: string;
  let printAfter = false;

  if (targetArg === undefined || targetArg === '') {
    targetPath = home;
  } else if (targetArg === '-') {
    targetPath = ctx.state.prevCwd;
    printAfter = true;
  } else {
    targetPath = normalizePath(targetArg, ctx.state.cwd, home);
  }

  const res = ctx.state.fs.resolve(targetPath, { followSymlinks: true });
  if (!res) {
    ctx.stderr(`bash: cd: ${targetArg ?? targetPath}: No such file or directory\n`);
    return 1;
  }
  if (res.node.type !== 'dir') {
    ctx.stderr(`bash: cd: ${targetArg ?? targetPath}: Not a directory\n`);
    return 1;
  }
  if (!canExec(res.node)) {
    ctx.stderr(`bash: cd: ${targetArg ?? targetPath}: Permission denied\n`);
    return 1;
  }

  ctx.state.prevCwd = ctx.state.cwd;
  ctx.state.cwd = res.resolvedPath;
  ctx.state.env.set('OLDPWD', ctx.state.prevCwd);
  ctx.state.env.set('PWD', ctx.state.cwd);
  if (printAfter) {
    ctx.stdout(ctx.state.cwd + '\n');
  }
  return 0;
};

export const cmdLs: CommandHandler = (args, ctx) => {
  const { flags, positional } = parseShortFlags(args);
  const longFmt = flags.has('l');
  const showAll = flags.has('a');
  const showAlmostAll = flags.has('A');
  const human = flags.has('h');
  const recursive = flags.has('R');
  const reverse = flags.has('r');
  const sortTime = flags.has('t');
  const sortSize = flags.has('S');
  const dirOnly = flags.has('d');
  const onePerLine = flags.has('1');

  const home = ctx.state.env.get('HOME') ?? '/home/learner';
  const targets = positional.length > 0 ? positional : ['.'];
  let exitCode = 0;

  const formatSize = (n: FsNode): string => {
    const raw = n.type === 'dir' ? 4096 : n.type === 'symlink' ? (n.target ?? '').length : (n.content ?? '').length;
    return human ? formatHumanSize(raw) : String(raw);
  };

  const formatLongLine = (n: FsNode, displayName: string): string => {
    const links = n.type === 'dir' ? String(2 + (n.children?.size ?? 0)) : '1';
    const size = formatSize(n).padStart(5, ' ');
    const arrow = n.type === 'symlink' ? ` -> ${n.target ?? ''}` : '';
    return `${formatLongMode(n)} ${links.padStart(2, ' ')} ${n.owner.padEnd(7, ' ')} ${n.group.padEnd(7, ' ')} ${size} ${formatLsDate(n.mtime)} ${displayName}${arrow}`;
  };

  const sortNodes = (nodes: FsNode[]): FsNode[] => {
    const copy = nodes.slice();
    copy.sort((a, b) => {
      if (sortTime && a.mtime !== b.mtime) return b.mtime - a.mtime;
      if (sortSize) {
        const sa = a.type === 'dir' ? 4096 : (a.content ?? '').length;
        const sb = b.type === 'dir' ? 4096 : (b.content ?? '').length;
        if (sa !== sb) return sb - sa;
      }
      return a.name < b.name ? -1 : a.name > b.name ? 1 : 0;
    });
    if (reverse) copy.reverse();
    return copy;
  };

  const printDir = (absPath: string, displayHeader: string | null) => {
    const res = ctx.state.fs.resolve(absPath, { followSymlinks: true });
    if (!res || res.node.type !== 'dir' || !res.node.children) return;
    if (!canRead(res.node)) {
      ctx.stderr(`ls: cannot open directory '${displayHeader ?? absPath}': Permission denied\n`);
      exitCode = 2;
      return;
    }

    if (displayHeader !== null) {
      ctx.stdout(`${displayHeader}:\n`);
    }

    let entries = Array.from(res.node.children.values());
    if (!showAll && !showAlmostAll) {
      entries = entries.filter((e) => !e.name.startsWith('.'));
    }
    entries = sortNodes(entries);

    if (longFmt) {
      const totalBlocks = entries.reduce((sum, e) => sum + Math.ceil(((e.content ?? '').length || 512) / 1024) * 4, 0);
      ctx.stdout(`total ${totalBlocks}\n`);
      if (showAll) {
        ctx.stdout(formatLongLine(res.node, '.') + '\n');
        const parentRes = ctx.state.fs.resolve(dirnamePath(absPath), { followSymlinks: true });
        ctx.stdout(formatLongLine(parentRes?.node ?? res.node, '..') + '\n');
      }
      for (const entry of entries) {
        ctx.stdout(formatLongLine(entry, entry.name) + '\n');
      }
    } else {
      const names = entries.map((e) => e.name);
      if (showAll) names.unshift('.', '..');
      if (names.length > 0) {
        ctx.stdout(names.join(onePerLine ? '\n' : '  ') + '\n');
      }
    }

    if (recursive) {
      for (const entry of entries) {
        if (entry.type === 'dir') {
          const childAbs = absPath === '/' ? `/${entry.name}` : `${absPath}/${entry.name}`;
          const childDisp = displayHeader ? `${displayHeader === '/' ? '' : displayHeader}/${entry.name}` : entry.name;
          ctx.stdout('\n');
          printDir(childAbs, childDisp);
        }
      }
    }
  };

  const fileEntries: { label: string; node: FsNode }[] = [];
  const dirTargets: { label: string; abs: string }[] = [];

  for (const t of targets) {
    const abs = normalizePath(t, ctx.state.cwd, home);
    const lres = ctx.state.fs.resolve(abs, { followSymlinks: false });
    if (!lres) {
      ctx.stderr(`ls: cannot access '${t}': No such file or directory\n`);
      exitCode = 2;
      continue;
    }
    const rres = ctx.state.fs.resolve(abs, { followSymlinks: true });
    if (dirOnly || !rres || rres.node.type !== 'dir') {
      fileEntries.push({ label: t, node: lres.node });
    } else {
      dirTargets.push({ label: t, abs: rres.resolvedPath });
    }
  }

  if (fileEntries.length > 0) {
    if (longFmt) {
      for (const fe of fileEntries) {
        ctx.stdout(formatLongLine(fe.node, fe.label) + '\n');
      }
    } else {
      ctx.stdout(fileEntries.map((f) => f.label).join(onePerLine ? '\n' : '  ') + '\n');
    }
    if (dirTargets.length > 0) ctx.stdout('\n');
  }

  const showHeader = recursive || dirTargets.length > 1 || fileEntries.length > 0;
  for (let i = 0; i < dirTargets.length; i++) {
    if (i > 0) ctx.stdout('\n');
    printDir(dirTargets[i].abs, showHeader ? dirTargets[i].label : null);
  }

  return exitCode;
};

export const cmdMkdir: CommandHandler = (args, ctx) => {
  const { flags, values, positional } = parseShortFlags(args, new Set(['m']));
  if (positional.length === 0) {
    ctx.stderr('mkdir: missing operand\n');
    return 1;
  }
  const recursive = flags.has('p');
  let mode: number | undefined;
  if (values.has('m')) {
    const parsed = parseChmod(values.get('m')!, 0o777, ctx.state.fs.umask);
    if (parsed === null) {
      ctx.stderr(`mkdir: invalid mode '${values.get('m')}'\n`);
      return 1;
    }
    mode = parsed;
  }

  const home = ctx.state.env.get('HOME') ?? '/home/learner';
  let exitCode = 0;
  for (const p of positional) {
    const abs = normalizePath(p, ctx.state.cwd, home);
    const res = ctx.state.fs.mkdir(abs, { recursive, mode, owner: 'learner', group: 'learner', user: 'learner' });
    if (!res.ok) {
      ctx.stderr(`mkdir: ${res.error}\n`);
      exitCode = 1;
    }
  }
  return exitCode;
};

export const cmdRmdir: CommandHandler = (args, ctx) => {
  const { flags, positional } = parseShortFlags(args);
  if (positional.length === 0) {
    ctx.stderr('rmdir: missing operand\n');
    return 1;
  }
  const parents = flags.has('p');
  const home = ctx.state.env.get('HOME') ?? '/home/learner';
  let exitCode = 0;

  for (const p of positional) {
    let cur = normalizePath(p, ctx.state.cwd, home);
    const res = ctx.state.fs.remove(cur, { dirOnly: true, user: 'learner' });
    if (!res.ok) {
      ctx.stderr(`rmdir: ${res.error}\n`);
      exitCode = 1;
      continue;
    }
    if (parents) {
      cur = dirnamePath(cur);
      while (cur !== '/') {
        const parentRes = ctx.state.fs.remove(cur, { dirOnly: true, user: 'learner' });
        if (!parentRes.ok) break;
        cur = dirnamePath(cur);
      }
    }
  }
  return exitCode;
};

export const cmdTouch: CommandHandler = (args, ctx) => {
  const { positional } = parseShortFlags(args, new Set(['d', 't', 'r']));
  if (positional.length === 0) {
    ctx.stderr('touch: missing file operand\n');
    return 1;
  }
  const home = ctx.state.env.get('HOME') ?? '/home/learner';
  let exitCode = 0;
  for (const f of positional) {
    const abs = normalizePath(f, ctx.state.cwd, home);
    const res = ctx.state.fs.touch(abs, 'learner');
    if (!res.ok) {
      ctx.stderr(`touch: cannot touch '${f}': ${res.error}\n`);
      exitCode = 1;
    }
  }
  return exitCode;
};

export const cmdCp: CommandHandler = (args, ctx) => {
  const { flags, positional } = parseShortFlags(args);
  if (positional.length < 2) {
    ctx.stderr(`cp: missing ${positional.length === 0 ? 'file operand' : `destination file operand after '${positional[0]}'`}\n`);
    return 1;
  }
  const recursive = flags.has('r') || flags.has('R') || flags.has('a');
  const preserve = flags.has('p') || flags.has('a');
  const verbose = flags.has('v');
  const home = ctx.state.env.get('HOME') ?? '/home/learner';

  const dstRaw = positional[positional.length - 1];
  const srcs = positional.slice(0, -1);
  const dstAbs = normalizePath(dstRaw, ctx.state.cwd, home);
  if (srcs.length > 1 && !ctx.state.fs.isDir(dstAbs)) {
    ctx.stderr(`cp: target '${dstRaw}' is not a directory\n`);
    return 1;
  }

  let exitCode = 0;
  for (const s of srcs) {
    const srcAbs = normalizePath(s, ctx.state.cwd, home);
    const res = ctx.state.fs.copy(srcAbs, dstAbs, { recursive, preserve, user: 'learner' });
    if (!res.ok) {
      ctx.stderr(`cp: ${res.error}\n`);
      exitCode = 1;
    } else if (verbose) {
      ctx.stdout(`'${s}' -> '${dstRaw}'\n`);
    }
  }
  return exitCode;
};

export const cmdMv: CommandHandler = (args, ctx) => {
  const { flags, positional } = parseShortFlags(args);
  if (positional.length < 2) {
    ctx.stderr(`mv: missing ${positional.length === 0 ? 'file operand' : `destination file operand after '${positional[0]}'`}\n`);
    return 1;
  }
  const verbose = flags.has('v');
  const home = ctx.state.env.get('HOME') ?? '/home/learner';
  const dstRaw = positional[positional.length - 1];
  const srcs = positional.slice(0, -1);
  const dstAbs = normalizePath(dstRaw, ctx.state.cwd, home);

  if (srcs.length > 1 && !ctx.state.fs.isDir(dstAbs)) {
    ctx.stderr(`mv: target '${dstRaw}' is not a directory\n`);
    return 1;
  }

  let exitCode = 0;
  for (const s of srcs) {
    const srcAbs = normalizePath(s, ctx.state.cwd, home);
    const res = ctx.state.fs.move(srcAbs, dstAbs);
    if (!res.ok) {
      ctx.stderr(`mv: ${res.error}\n`);
      exitCode = 1;
    } else if (verbose) {
      ctx.stdout(`renamed '${s}' -> '${dstRaw}'\n`);
    }
  }
  return exitCode;
};

export const cmdRm: CommandHandler = (args, ctx) => {
  const { flags, positional } = parseShortFlags(args);
  const recursive = flags.has('r') || flags.has('R');
  const force = flags.has('f');
  const dirOnly = flags.has('d');
  const verbose = flags.has('v');

  if (positional.length === 0) {
    if (force) return 0;
    ctx.stderr('rm: missing operand\n');
    return 1;
  }

  const home = ctx.state.env.get('HOME') ?? '/home/learner';
  let exitCode = 0;

  for (const target of positional) {
    const abs = normalizePath(target, ctx.state.cwd, home);
    if (abs === '/') {
      ctx.stderr("rm: it is dangerous to operate recursively on '/'\n");
      ctx.stderr("rm: use --no-preserve-root to override this failsafe\n");
      exitCode = 1;
      continue;
    }
    const res = ctx.state.fs.remove(abs, { recursive, force, dirOnly, user: 'learner' });
    if (!res.ok) {
      ctx.stderr(`rm: ${res.error}\n`);
      exitCode = 1;
    } else if (verbose) {
      ctx.stdout(`removed '${target}'\n`);
    }
  }

  return exitCode;
};

export const cmdLn: CommandHandler = (args, ctx) => {
  const { flags, positional } = parseShortFlags(args);
  if (positional.length < 2) {
    ctx.stderr('ln: missing file operand\n');
    return 1;
  }
  const symbolic = flags.has('s');
  const force = flags.has('f');
  const home = ctx.state.env.get('HOME') ?? '/home/learner';
  const target = positional[0];
  let linkPath = normalizePath(positional[1], ctx.state.cwd, home);
  if (ctx.state.fs.isDir(linkPath)) {
    linkPath = normalizePath(basenamePath(target), linkPath, home);
  }

  if (symbolic) {
    const res = ctx.state.fs.symlink(target, linkPath, { force, owner: 'learner' });
    if (!res.ok) {
      ctx.stderr(`ln: ${res.error}\n`);
      return 1;
    }
    return 0;
  }

  const targetAbs = normalizePath(target, ctx.state.cwd, home);
  const res = ctx.state.fs.copy(targetAbs, linkPath, { recursive: false, user: 'learner' });
  if (!res.ok) {
    ctx.stderr(`ln: ${res.error}\n`);
    return 1;
  }
  return 0;
};

export const cmdChmod: CommandHandler = (args, ctx) => {
  const { flags, positional } = parseShortFlags(args);
  if (positional.length < 2) {
    ctx.stderr('chmod: missing operand\n');
    return 1;
  }
  const recursive = flags.has('R');
  const spec = positional[0];
  const home = ctx.state.env.get('HOME') ?? '/home/learner';
  let exitCode = 0;

  const applyNode = (node: FsNode, label: string): boolean => {
    const next = parseChmod(spec, node.mode, ctx.state.fs.umask);
    if (next === null) {
      ctx.stderr(`chmod: invalid mode: '${spec}'\n`);
      exitCode = 1;
      return false;
    }
    node.mode = next;
    if (recursive && node.type === 'dir' && node.children) {
      for (const child of node.children.values()) {
        if (!applyNode(child, `${label}/${child.name}`)) return false;
      }
    }
    return true;
  };

  for (const target of positional.slice(1)) {
    const abs = normalizePath(target, ctx.state.cwd, home);
    const res = ctx.state.fs.resolve(abs, { followSymlinks: true });
    if (!res) {
      ctx.stderr(`chmod: cannot access '${target}': No such file or directory\n`);
      exitCode = 1;
      continue;
    }
    applyNode(res.node, target);
  }
  return exitCode;
};

export const cmdChown: CommandHandler = (args, ctx) => {
  const { flags, positional } = parseShortFlags(args);
  if (positional.length < 2) {
    ctx.stderr('chown: missing operand\n');
    return 1;
  }
  const recursive = flags.has('R');
  const spec = positional[0];
  const colonIdx = spec.indexOf(':');
  const newOwner = colonIdx === -1 ? spec : spec.slice(0, colonIdx);
  const newGroup = colonIdx === -1 ? '' : spec.slice(colonIdx + 1);
  const home = ctx.state.env.get('HOME') ?? '/home/learner';
  let exitCode = 0;

  const applyNode = (node: FsNode) => {
    if (newOwner) node.owner = newOwner;
    if (newGroup) node.group = newGroup;
    if (recursive && node.type === 'dir' && node.children) {
      for (const child of node.children.values()) applyNode(child);
    }
  };

  for (const target of positional.slice(1)) {
    const abs = normalizePath(target, ctx.state.cwd, home);
    const res = ctx.state.fs.resolve(abs, { followSymlinks: true });
    if (!res) {
      ctx.stderr(`chown: cannot access '${target}': No such file or directory\n`);
      exitCode = 1;
      continue;
    }
    applyNode(res.node);
  }
  return exitCode;
};

export const cmdStat: CommandHandler = (args, ctx) => {
  const { values, positional } = parseShortFlags(args, new Set(['c']));
  if (positional.length === 0) {
    ctx.stderr('stat: missing operand\n');
    return 1;
  }
  const fmt = values.get('c');
  const home = ctx.state.env.get('HOME') ?? '/home/learner';
  let exitCode = 0;

  for (const target of positional) {
    const abs = normalizePath(target, ctx.state.cwd, home);
    const res = ctx.state.fs.resolve(abs, { followSymlinks: false });
    if (!res) {
      ctx.stderr(`stat: cannot statx '${target}': No such file or directory\n`);
      exitCode = 1;
      continue;
    }
    const n = res.node;
    const size = n.type === 'dir' ? 4096 : n.type === 'symlink' ? (n.target ?? '').length : (n.content ?? '').length;
    const octal = (n.mode & 0o777).toString(8).padStart(4, '0');
    const perms = formatLongMode(n);
    const typeDesc = n.type === 'dir' ? 'directory' : n.type === 'symlink' ? 'symbolic link' : size === 0 ? 'regular empty file' : 'regular file';

    if (fmt !== undefined) {
      const rendered = fmt
        .replace(/%a/g, (n.mode & 0o777).toString(8))
        .replace(/%A/g, perms)
        .replace(/%s/g, String(size))
        .replace(/%n/g, target)
        .replace(/%U/g, n.owner)
        .replace(/%G/g, n.group)
        .replace(/%F/g, typeDesc);
      ctx.stdout(rendered + '\n');
      continue;
    }

    const uid = n.owner === 'root' ? '0' : '1000';
    const gid = n.group === 'root' ? '0' : '1000';
    const fileLabel = n.type === 'symlink' ? `${target} -> ${n.target ?? ''}` : target;
    ctx.stdout(
      [
        `  File: ${fileLabel}`,
        `  Size: ${String(size).padEnd(10, ' ')}\tBlocks: ${Math.ceil(size / 512) * 8 || 0}\tIO Block: 4096   ${typeDesc}`,
        `Access: (${octal}/${perms})  Uid: (${uid.padStart(5, ' ')}/${n.owner.padStart(8, ' ')})   Gid: (${gid.padStart(5, ' ')}/${n.group.padStart(8, ' ')})`,
        `Modify: ${formatIsoDate(n.mtime)}`,
      ].join('\n') + '\n'
    );
  }
  return exitCode;
};

export const cmdFile: CommandHandler = (args, ctx) => {
  const { positional } = parseShortFlags(args);
  if (positional.length === 0) {
    ctx.stderr('file: missing file operand\n');
    return 1;
  }
  const home = ctx.state.env.get('HOME') ?? '/home/learner';
  let exitCode = 0;

  for (const target of positional) {
    const abs = normalizePath(target, ctx.state.cwd, home);
    const res = ctx.state.fs.resolve(abs, { followSymlinks: false });
    if (!res) {
      ctx.stderr(`${target}: cannot open '${target}' (No such file or directory)\n`);
      exitCode = 1;
      continue;
    }
    const n = res.node;
    if (n.type === 'dir') {
      ctx.stdout(`${target}: directory\n`);
    } else if (n.type === 'symlink') {
      ctx.stdout(`${target}: symbolic link to ${n.target ?? ''}\n`);
    } else {
      const content = n.content ?? '';
      let desc = 'ASCII text';
      if (content.length === 0) {
        desc = 'empty';
      } else if (content.startsWith('#!/bin/bash') || content.startsWith('#!/usr/bin/env bash')) {
        desc = 'Bourne-Again shell script, ASCII text executable';
      } else if (content.startsWith('#!/bin/sh')) {
        desc = 'POSIX shell script, ASCII text executable';
      } else if (content.startsWith('#!/') && content.includes('python')) {
        desc = 'Python script, ASCII text executable';
      } else if (target.endsWith('.json') || content.trim().startsWith('{') || content.trim().startsWith('[')) {
        desc = 'JSON text data';
      } else if (target.endsWith('.csv')) {
        desc = 'CSV text';
      } else if (target.endsWith('.py')) {
        desc = 'Python script, ASCII text';
      } else if (target.endsWith('.sql')) {
        desc = 'SQL query text, ASCII text';
      }
      ctx.stdout(`${target}: ${desc}\n`);
    }
  }
  return exitCode;
};

export const cmdFind: CommandHandler = (args, ctx) => {
  const roots: string[] = [];
  let idx = 0;
  while (idx < args.length && !args[idx].startsWith('-') && args[idx] !== '!') {
    roots.push(args[idx]);
    idx++;
  }
  if (roots.length === 0) roots.push('.');

  let namePat: string | null = null;
  let inamePat: string | null = null;
  let typeFilter: string | null = null;
  let maxDepth = Infinity;
  let minDepth = 0;
  let sizeCond: { op: '+' | '-' | '='; bytes: number; unit: string } | null = null;
  let mtimeCond: { op: '+' | '-' | '='; days: number } | null = null;
  let execTemplate: string[] | null = null;
  let negateNext = false;
  let negateName = false;

  while (idx < args.length) {
    const tok = args[idx];
    if (tok === '!' || tok === '-not') {
      negateNext = !negateNext;
      idx++;
      continue;
    }
    if (tok === '-name' && idx + 1 < args.length) {
      namePat = args[++idx];
      negateName = negateNext;
      negateNext = false;
    } else if (tok === '-iname' && idx + 1 < args.length) {
      inamePat = args[++idx].toLowerCase();
      negateName = negateNext;
      negateNext = false;
    } else if (tok === '-type' && idx + 1 < args.length) {
      typeFilter = args[++idx];
      negateNext = false;
    } else if (tok === '-maxdepth' && idx + 1 < args.length) {
      maxDepth = parseInt(args[++idx], 10);
      if (Number.isNaN(maxDepth)) maxDepth = Infinity;
    } else if (tok === '-mindepth' && idx + 1 < args.length) {
      minDepth = parseInt(args[++idx], 10) || 0;
    } else if (tok === '-size' && idx + 1 < args.length) {
      const raw = args[++idx];
      const m = /^([+-]?)(\d+)([cwbkMG]?)$/.exec(raw);
      if (!m) {
        ctx.stderr(`find: invalid argument \`${raw}' to \`-size'\n`);
        return 1;
      }
      const op = (m[1] || '=') as '+' | '-' | '=';
      const num = parseInt(m[2], 10);
      const unit = m[3] || 'b';
      const mult =
        unit === 'c'
          ? 1
          : unit === 'w'
            ? 2
            : unit === 'k'
              ? 1024
              : unit === 'M'
                ? 1024 * 1024
                : unit === 'G'
                  ? 1024 * 1024 * 1024
                  : 512;
      sizeCond = { op, bytes: num * mult, unit };
    } else if (tok === '-mtime' && idx + 1 < args.length) {
      const raw = args[++idx];
      const m = /^([+-]?)(\d+)$/.exec(raw);
      if (!m) {
        ctx.stderr(`find: invalid argument \`${raw}' to \`-mtime'\n`);
        return 1;
      }
      mtimeCond = { op: (m[1] || '=') as '+' | '-' | '=', days: parseInt(m[2], 10) };
    } else if (tok === '-exec') {
      execTemplate = [];
      idx++;
      while (idx < args.length && args[idx] !== ';' && args[idx] !== '+') {
        execTemplate.push(args[idx]);
        idx++;
      }
    } else if (tok === '-print' || tok === '-a' || tok === '-and') {
      // default behavior
    }
    idx++;
  }

  const home = ctx.state.env.get('HOME') ?? '/home/learner';
  const nowMs = Date.UTC(2026, 10, 15, 9, 30, 0) + 100000;
  let exitCode = 0;

  const matchesNode = (node: FsNode, displayPath: string, depth: number): boolean => {
    if (depth < minDepth) return false;
    if (typeFilter !== null) {
      const tChar = node.type === 'dir' ? 'd' : node.type === 'symlink' ? 'l' : 'f';
      if (tChar !== typeFilter) return false;
    }
    const base = displayPath === '.' ? '.' : basenamePath(displayPath);
    if (namePat !== null) {
      const matched = globMatch(namePat, base);
      if (negateName ? matched : !matched) return false;
    }
    if (inamePat !== null) {
      const matched = globMatch(inamePat, base.toLowerCase());
      if (negateName ? matched : !matched) return false;
    }
    if (sizeCond !== null) {
      const actual = node.type === 'dir' ? 4096 : (node.content ?? '').length;
      if (sizeCond.op === '+' && !(actual > sizeCond.bytes)) return false;
      if (sizeCond.op === '-' && !(actual < sizeCond.bytes)) return false;
      if (sizeCond.op === '=' && actual !== sizeCond.bytes) return false;
    }
    if (mtimeCond !== null) {
      const ageDays = Math.floor(Math.max(0, nowMs - node.mtime) / (86400 * 1000));
      if (mtimeCond.op === '+' && !(ageDays > mtimeCond.days)) return false;
      if (mtimeCond.op === '-' && !(ageDays < mtimeCond.days)) return false;
      if (mtimeCond.op === '=' && ageDays !== mtimeCond.days) return false;
    }
    return true;
  };

  const walk = (node: FsNode, displayPath: string, depth: number) => {
    if (matchesNode(node, displayPath, depth)) {
      if (execTemplate && execTemplate.length > 0) {
        const cmdArgs = execTemplate.map((t) => (t === '{}' ? displayPath : t));
        const res = ctx.runCommand(cmdArgs, '', false);
        if (res.stdout) ctx.stdout(res.stdout);
        if (res.stderr) ctx.stderr(res.stderr);
      } else {
        ctx.stdout(displayPath + '\n');
      }
    }
    if (depth >= maxDepth || node.type !== 'dir' || !node.children) return;
    const sorted = Array.from(node.children.values()).sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
    for (const child of sorted) {
      const nextDisp = displayPath === '/' ? `/${child.name}` : displayPath.endsWith('/') ? `${displayPath}${child.name}` : `${displayPath}/${child.name}`;
      walk(child, nextDisp, depth + 1);
    }
  };

  for (const r of roots) {
    const abs = normalizePath(r, ctx.state.cwd, home);
    const res = ctx.state.fs.resolve(abs, { followSymlinks: false });
    if (!res) {
      ctx.stderr(`find: '${r}': No such file or directory\n`);
      exitCode = 1;
      continue;
    }
    walk(res.node, r, 0);
  }

  return exitCode;
};

export const cmdDu: CommandHandler = (args, ctx) => {
  const { flags, values, positional } = parseShortFlags(args, new Set(['d']));
  const human = flags.has('h');
  const summary = flags.has('s');
  const all = flags.has('a');
  const maxDepth = values.has('d') ? parseInt(values.get('d')!, 10) : Infinity;

  const home = ctx.state.env.get('HOME') ?? '/home/learner';
  const targets = positional.length > 0 ? positional : ['.'];
  let exitCode = 0;

  const fmt = (bytes: number): string => {
    if (human) return formatHumanSize(bytes);
    return String(Math.max(4, Math.ceil(bytes / 1024)));
  };

  const calcSize = (node: FsNode, displayPath: string, depth: number, printList: { size: number; path: string }[]): number => {
    if (node.type !== 'dir') {
      const sz = Math.max(4096, (node.content ?? '').length);
      if (all && !summary && depth <= maxDepth) {
        printList.push({ size: sz, path: displayPath });
      }
      return (node.content ?? '').length;
    }
    let total = 4096;
    if (node.children) {
      const sorted = Array.from(node.children.values()).sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
      for (const child of sorted) {
        const childPath = displayPath === '/' ? `/${child.name}` : `${displayPath}/${child.name}`;
        total += calcSize(child, childPath, depth + 1, printList);
      }
    }
    if (!summary && depth <= maxDepth) {
      printList.push({ size: total, path: displayPath });
    }
    return total;
  };

  for (const t of targets) {
    const abs = normalizePath(t, ctx.state.cwd, home);
    const res = ctx.state.fs.resolve(abs, { followSymlinks: false });
    if (!res) {
      ctx.stderr(`du: cannot access '${t}': No such file or directory\n`);
      exitCode = 1;
      continue;
    }
    const items: { size: number; path: string }[] = [];
    const total = calcSize(res.node, t, 0, items);
    if (summary) {
      ctx.stdout(`${fmt(total)}\t${t}\n`);
    } else {
      for (const item of items) {
        ctx.stdout(`${fmt(item.size)}\t${item.path}\n`);
      }
    }
  }
  return exitCode;
};

export const cmdBasename: CommandHandler = (args, ctx) => {
  if (args.length === 0) {
    ctx.stderr('basename: missing operand\n');
    return 1;
  }
  ctx.stdout(basenamePath(args[0], args[1]) + '\n');
  return 0;
};

export const cmdDirname: CommandHandler = (args, ctx) => {
  if (args.length === 0) {
    ctx.stderr('dirname: missing operand\n');
    return 1;
  }
  ctx.stdout(dirnamePath(args[0]) + '\n');
  return 0;
};
