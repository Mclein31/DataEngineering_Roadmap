import { canRead, normalizePath } from '../fs';
import type { CommandContext } from '../state';

export function splitLines(text: string): string[] {
  if (text === '') return [];
  const trimmed = text.endsWith('\n') ? text.slice(0, -1) : text;
  return trimmed.split('\n');
}

export function joinLines(lines: string[]): string {
  if (lines.length === 0) return '';
  return lines.join('\n') + '\n';
}

export function formatHumanSize(bytes: number): string {
  if (bytes < 1024) return String(bytes);
  const units = ['K', 'M', 'G', 'T'];
  let val = bytes / 1024;
  let idx = 0;
  while (val >= 1024 && idx < units.length - 1) {
    val /= 1024;
    idx++;
  }
  return val >= 10 ? `${Math.round(val)}${units[idx]}` : `${val.toFixed(1).replace(/\.0$/, '')}${units[idx]}`;
}

export function formatLsDate(mtime: number): string {
  const d = new Date(mtime);
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const mon = months[d.getUTCMonth()];
  const day = String(d.getUTCDate()).padStart(2, ' ');
  const hh = String(d.getUTCHours()).padStart(2, '0');
  const mm = String(d.getUTCMinutes()).padStart(2, '0');
  return `${mon} ${day} ${hh}:${mm}`;
}

export function formatIsoDate(mtime: number): string {
  const d = new Date(mtime);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}.000000000 +0000`;
}

export interface InputSource {
  label: string;
  content: string;
}

export function readInputSources(
  cmdName: string,
  fileArgs: string[],
  ctx: CommandContext
): { sources: InputSource[]; exitCode: number } {
  if (fileArgs.length === 0) {
    return { sources: [{ label: '-', content: ctx.hasStdin ? ctx.stdin : '' }], exitCode: 0 };
  }

  const home = ctx.state.env.get('HOME');
  const sources: InputSource[] = [];
  let exitCode = 0;

  for (const f of fileArgs) {
    if (f === '-') {
      sources.push({ label: '-', content: ctx.hasStdin ? ctx.stdin : '' });
      continue;
    }
    const abs = normalizePath(f, ctx.state.cwd, home);
    const res = ctx.state.fs.resolve(abs, { followSymlinks: true });
    if (!res) {
      ctx.stderr(`${cmdName}: ${f}: No such file or directory\n`);
      exitCode = 1;
      continue;
    }
    if (res.node.type === 'dir') {
      ctx.stderr(`${cmdName}: ${f}: Is a directory\n`);
      exitCode = 1;
      continue;
    }
    if (!canRead(res.node)) {
      ctx.stderr(`${cmdName}: ${f}: Permission denied\n`);
      exitCode = 1;
      continue;
    }
    sources.push({ label: f, content: res.node.content ?? '' });
  }

  return { sources, exitCode };
}

export function parseShortFlags(
  args: string[],
  valueFlags: Set<string> = new Set()
): { flags: Set<string>; values: Map<string, string>; positional: string[] } {
  const flags = new Set<string>();
  const values = new Map<string, string>();
  const positional: string[] = [];
  let endOfFlags = false;

  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (!endOfFlags && arg === '--') {
      endOfFlags = true;
      continue;
    }
    if (!endOfFlags && arg.startsWith('-') && arg.length > 1 && !arg.startsWith('--')) {
      for (let j = 1; j < arg.length; j++) {
        const ch = arg[j];
        if (valueFlags.has(ch)) {
          const rest = arg.slice(j + 1);
          if (rest.length > 0) {
            values.set(ch, rest);
          } else if (i + 1 < args.length) {
            values.set(ch, args[++i]);
          }
          break;
        }
        flags.add(ch);
      }
      continue;
    }
    positional.push(arg);
  }

  return { flags, values, positional };
}
