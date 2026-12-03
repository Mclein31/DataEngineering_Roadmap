import { canRead, normalizePath } from '../fs';
import type { FsNode } from '../fs';
import type { CommandHandler } from '../state';
import { joinLines, parseShortFlags, readInputSources, splitLines } from './utils';

export const cmdCat: CommandHandler = (args, ctx) => {
  const { flags, positional } = parseShortFlags(args);
  const numberAll = flags.has('n');
  const numberNonBlank = flags.has('b');
  const showEnds = flags.has('E');
  const squeezeBlank = flags.has('s');

  const { sources, exitCode } = readInputSources('cat', positional, ctx);
  let lineNo = 1;
  let prevBlank = false;

  for (const src of sources) {
    if (src.content === '') continue;
    if (!numberAll && !numberNonBlank && !showEnds && !squeezeBlank) {
      ctx.stdout(src.content);
      continue;
    }

    const lines = splitLines(src.content);
    const hasTrailingNl = src.content.endsWith('\n');
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      const isBlank = line === '';
      if (squeezeBlank && isBlank && prevBlank) continue;
      prevBlank = isBlank;

      let outLine = line;
      if (showEnds) outLine += '$';
      if (numberNonBlank) {
        if (!isBlank) outLine = `${String(lineNo++).padStart(6, ' ')}\t${outLine}`;
      } else if (numberAll) {
        outLine = `${String(lineNo++).padStart(6, ' ')}\t${outLine}`;
      }

      const nl = i < lines.length - 1 || hasTrailingNl ? '\n' : '';
      ctx.stdout(outLine + nl);
    }
  }
  return exitCode;
};

function interpretEscapes(raw: string): { text: string; stopped: boolean } {
  let out = '';
  for (let i = 0; i < raw.length; i++) {
    if (raw[i] === '\\' && i + 1 < raw.length) {
      const next = raw[++i];
      switch (next) {
        case 'n':
          out += '\n';
          break;
        case 't':
          out += '\t';
          break;
        case 'r':
          out += '\r';
          break;
        case '\\':
          out += '\\';
          break;
        case 'a':
          out += '\x07';
          break;
        case 'b':
          out += '\b';
          break;
        case 'v':
          out += '\v';
          break;
        case 'c':
          return { text: out, stopped: true };
        case '0': {
          let oct = '';
          while (i + 1 < raw.length && oct.length < 3 && raw[i + 1] >= '0' && raw[i + 1] <= '7') {
            oct += raw[++i];
          }
          out += String.fromCharCode(parseInt(oct || '0', 8));
          break;
        }
        default:
          out += '\\' + next;
          break;
      }
    } else {
      out += raw[i];
    }
  }
  return { text: out, stopped: false };
}

export const cmdEcho: CommandHandler = (args, ctx) => {
  let noNewline = false;
  let enableEscapes = false;
  let i = 0;

  while (i < args.length) {
    const a = args[i];
    if (/^-[neE]+$/.test(a)) {
      for (let j = 1; j < a.length; j++) {
        if (a[j] === 'n') noNewline = true;
        else if (a[j] === 'e') enableEscapes = true;
        else if (a[j] === 'E') enableEscapes = false;
      }
      i++;
    } else {
      break;
    }
  }

  let text = args.slice(i).join(' ');
  if (enableEscapes) {
    const res = interpretEscapes(text);
    text = res.text;
    if (res.stopped) {
      ctx.stdout(text);
      return 0;
    }
  }

  ctx.stdout(noNewline ? text : text + '\n');
  return 0;
};

export const cmdPrintf: CommandHandler = (args, ctx) => {
  if (args.length === 0) {
    ctx.stderr('printf: usage: printf format [arguments]\n');
    return 2;
  }
  const format = interpretEscapes(args[0]).text;
  const params = args.slice(1);
  let argIdx = 0;

  const formatOnce = (): string => {
    let out = '';
    for (let i = 0; i < format.length; i++) {
      if (format[i] !== '%' || i + 1 >= format.length) {
        out += format[i];
        continue;
      }
      i++;
      if (format[i] === '%') {
        out += '%';
        continue;
      }
      let flags = '';
      while (i < format.length && (format[i] === '-' || format[i] === '0' || format[i] === '+' || format[i] === ' ')) {
        flags += format[i++];
      }
      let widthStr = '';
      while (i < format.length && format[i] >= '0' && format[i] <= '9') {
        widthStr += format[i++];
      }
      let precStr = '';
      if (i < format.length && format[i] === '.') {
        i++;
        while (i < format.length && format[i] >= '0' && format[i] <= '9') {
          precStr += format[i++];
        }
      }
      const spec = format[i] ?? 's';
      const val = params[argIdx++] ?? '';
      const width = widthStr ? parseInt(widthStr, 10) : 0;
      const leftAlign = flags.includes('-');
      const padChar = flags.includes('0') && !leftAlign ? '0' : ' ';

      let rendered = '';
      if (spec === 's') {
        rendered = precStr ? val.slice(0, parseInt(precStr, 10)) : val;
      } else if (spec === 'd' || spec === 'i') {
        const num = parseInt(val || '0', 10);
        rendered = String(Number.isNaN(num) ? 0 : num);
      } else if (spec === 'f') {
        const num = parseFloat(val || '0');
        const prec = precStr ? parseInt(precStr, 10) : 6;
        rendered = (Number.isNaN(num) ? 0 : num).toFixed(prec);
      } else if (spec === 'x' || spec === 'X') {
        const num = parseInt(val || '0', 10) || 0;
        const hex = (num >>> 0).toString(16);
        rendered = spec === 'X' ? hex.toUpperCase() : hex;
      } else if (spec === 'b') {
        rendered = interpretEscapes(val).text;
      } else {
        rendered = val;
      }

      if (width > rendered.length) {
        rendered = leftAlign ? rendered.padEnd(width, ' ') : rendered.padStart(width, padChar);
      }
      out += rendered;
    }
    return out;
  };

  if (params.length === 0) {
    ctx.stdout(formatOnce());
    return 0;
  }

  let total = '';
  const hasSpec = /%[^%]/.test(format);
  do {
    total += formatOnce();
  } while (hasSpec && argIdx < params.length);
  ctx.stdout(total);
  return 0;
};

function parseHeadTailArgs(args: string[]): {
  nSpec: string;
  cBytes: number | null;
  quiet: boolean;
  verbose: boolean;
  follow: boolean;
  positional: string[];
  error?: string;
} {
  let nSpec = '10';
  let cBytes: number | null = null;
  let quiet = false;
  let verbose = false;
  let follow = false;
  const positional: string[] = [];

  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === '-q' || a === '--quiet' || a === '--silent') quiet = true;
    else if (a === '-v' || a === '--verbose') verbose = true;
    else if (a === '-f' || a === '--follow') follow = true;
    else if (a === '-n' || a === '--lines') {
      if (i + 1 >= args.length) return { nSpec, cBytes, quiet, verbose, follow, positional, error: "option requires an argument -- 'n'" };
      nSpec = args[++i];
    } else if (a.startsWith('-n') && a.length > 2) {
      nSpec = a.slice(2);
    } else if (a === '-c' || a === '--bytes') {
      if (i + 1 >= args.length) return { nSpec, cBytes, quiet, verbose, follow, positional, error: "option requires an argument -- 'c'" };
      cBytes = parseInt(args[++i], 10);
    } else if (/^-\d+$/.test(a)) {
      nSpec = a.slice(1);
    } else {
      positional.push(a);
    }
  }
  return { nSpec, cBytes, quiet, verbose, follow, positional };
}

export const cmdHead: CommandHandler = (args, ctx) => {
  const parsed = parseHeadTailArgs(args);
  if (parsed.error) {
    ctx.stderr(`head: ${parsed.error}\n`);
    return 1;
  }
  const n = Math.max(0, parseInt(parsed.nSpec, 10) || 0);
  const { sources, exitCode } = readInputSources('head', parsed.positional, ctx);
  const showHeader = !parsed.quiet && (parsed.verbose || sources.length > 1);

  for (let i = 0; i < sources.length; i++) {
    if (showHeader) {
      if (i > 0) ctx.stdout('\n');
      ctx.stdout(`==> ${sources[i].label === '-' ? 'standard input' : sources[i].label} <==\n`);
    }
    if (parsed.cBytes !== null) {
      ctx.stdout(sources[i].content.slice(0, parsed.cBytes));
    } else {
      const lines = splitLines(sources[i].content).slice(0, n);
      ctx.stdout(joinLines(lines));
    }
  }
  return exitCode;
};

export const cmdTail: CommandHandler = (args, ctx) => {
  const parsed = parseHeadTailArgs(args);
  if (parsed.error) {
    ctx.stderr(`tail: ${parsed.error}\n`);
    return 1;
  }
  const { sources, exitCode } = readInputSources('tail', parsed.positional, ctx);
  const showHeader = !parsed.quiet && (parsed.verbose || sources.length > 1);

  for (let i = 0; i < sources.length; i++) {
    if (showHeader) {
      if (i > 0) ctx.stdout('\n');
      ctx.stdout(`==> ${sources[i].label === '-' ? 'standard input' : sources[i].label} <==\n`);
    }
    if (parsed.cBytes !== null) {
      ctx.stdout(sources[i].content.slice(-parsed.cBytes));
    } else {
      const lines = splitLines(sources[i].content);
      let slice: string[];
      if (parsed.nSpec.startsWith('+')) {
        const start = Math.max(1, parseInt(parsed.nSpec.slice(1), 10) || 1);
        slice = lines.slice(start - 1);
      } else {
        const n = Math.max(0, parseInt(parsed.nSpec, 10) || 0);
        slice = n === 0 ? [] : lines.slice(-n);
      }
      ctx.stdout(joinLines(slice));
    }
  }
  // -f (follow) simulated once: output current tail and return 0 without blocking
  return exitCode;
};

export const cmdWc: CommandHandler = (args, ctx) => {
  const { flags, positional } = parseShortFlags(args);
  const showAll = !flags.has('l') && !flags.has('w') && !flags.has('c') && !flags.has('m') && !flags.has('L');
  const showL = showAll || flags.has('l');
  const showW = showAll || flags.has('w');
  const showC = showAll || flags.has('c') || flags.has('m');
  const showMaxLine = flags.has('L');

  const { sources, exitCode } = readInputSources('wc', positional, ctx);
  const isSingleStdin = positional.length === 0;
  let totalL = 0;
  let totalW = 0;
  let totalC = 0;
  let totalMax = 0;

  const formatRow = (l: number, w: number, c: number, maxLen: number, label: string) => {
    const cols: string[] = [];
    const colCount = (showL ? 1 : 0) + (showW ? 1 : 0) + (showC ? 1 : 0) + (showMaxLine ? 1 : 0);
    const pad = (n: number) => (isSingleStdin && colCount === 1 ? String(n) : String(n).padStart(7, ' '));
    if (showL) cols.push(pad(l));
    if (showW) cols.push(pad(w));
    if (showC) cols.push(pad(c));
    if (showMaxLine) cols.push(pad(maxLen));
    const line = cols.join(' ') + (label ? ` ${label}` : '');
    ctx.stdout(line + '\n');
  };

  for (const src of sources) {
    let newlines = 0;
    for (let i = 0; i < src.content.length; i++) {
      if (src.content[i] === '\n') newlines++;
    }
    const trimmed = src.content.trim();
    const words = trimmed === '' ? 0 : trimmed.split(/\s+/).length;
    const bytes = src.content.length;
    const maxLen = splitLines(src.content).reduce((m, line) => Math.max(m, line.length), 0);

    totalL += newlines;
    totalW += words;
    totalC += bytes;
    totalMax = Math.max(totalMax, maxLen);

    formatRow(newlines, words, bytes, maxLen, positional.length === 0 ? '' : src.label);
  }

  if (sources.length > 1) {
    formatRow(totalL, totalW, totalC, totalMax, 'total');
  }
  return exitCode;
};

export const cmdSort: CommandHandler = (args, ctx) => {
  const { flags, values, positional } = parseShortFlags(args, new Set(['k', 't']));
  const globalNumeric = flags.has('n');
  const globalReverse = flags.has('r');
  const unique = flags.has('u');
  const ignoreCase = flags.has('f');
  const humanNumeric = flags.has('h');
  const sep = values.get('t') ?? null;
  const keySpec = values.get('k') ?? null;

  const { sources, exitCode } = readInputSources('sort', positional, ctx);
  const allLines: string[] = [];
  for (const src of sources) {
    allLines.push(...splitLines(src.content));
  }

  let keyStart = 1;
  let keyEnd = Infinity;
  let keyNumeric = globalNumeric;
  let keyReverse = globalReverse;
  let keyIgnoreCase = ignoreCase;

  if (keySpec) {
    const parts = keySpec.split(',');
    const m1 = /^(\d+)([nrfh]*)$/.exec(parts[0]);
    if (m1) {
      keyStart = parseInt(m1[1], 10);
      if (m1[2].includes('n')) keyNumeric = true;
      if (m1[2].includes('r')) keyReverse = true;
      if (m1[2].includes('f')) keyIgnoreCase = true;
    }
    if (parts[1]) {
      const m2 = /^(\d+)([nrfh]*)$/.exec(parts[1]);
      if (m2) {
        keyEnd = parseInt(m2[1], 10);
        if (m2[2].includes('n')) keyNumeric = true;
        if (m2[2].includes('r')) keyReverse = true;
        if (m2[2].includes('f')) keyIgnoreCase = true;
      }
    } else {
      keyEnd = keyStart;
    }
  }

  const extractKey = (line: string): string => {
    if (!keySpec) return line;
    const fields = sep !== null ? line.split(sep) : line.trim().split(/\s+/);
    const sIdx = Math.max(0, keyStart - 1);
    const eIdx = Math.min(fields.length, keyEnd);
    return fields.slice(sIdx, eIdx).join(sep ?? ' ');
  };

  const parseNum = (val: string): number => {
    const m = /^\s*([+-]?(?:\d+\.?\d*|\.\d+))/.exec(val);
    return m ? parseFloat(m[1]) : 0;
  };

  const parseHuman = (val: string): number => {
    const m = /^\s*([+-]?(?:\d+\.?\d*|\.\d+))\s*([KMGT]?)/i.exec(val);
    if (!m) return 0;
    const n = parseFloat(m[1]);
    const unit = m[2].toUpperCase();
    const mult = unit === 'K' ? 1e3 : unit === 'M' ? 1e6 : unit === 'G' ? 1e9 : unit === 'T' ? 1e12 : 1;
    return n * mult;
  };

  const compareLines = (a: string, b: string): number => {
    const ka = extractKey(a);
    const kb = extractKey(b);
    let cmp = 0;
    if (humanNumeric) {
      cmp = parseHuman(ka) - parseHuman(kb);
    } else if (keyNumeric) {
      cmp = parseNum(ka) - parseNum(kb);
    } else {
      const sa = keyIgnoreCase ? ka.toLowerCase() : ka;
      const sb = keyIgnoreCase ? kb.toLowerCase() : kb;
      cmp = sa < sb ? -1 : sa > sb ? 1 : 0;
    }
    if (cmp === 0) {
      cmp = a < b ? -1 : a > b ? 1 : 0;
    }
    return keyReverse ? -cmp : cmp;
  };

  allLines.sort(compareLines);

  let outLines = allLines;
  if (unique) {
    outLines = [];
    for (const line of allLines) {
      if (outLines.length === 0) {
        outLines.push(line);
      } else {
        const prev = outLines[outLines.length - 1];
        const ka = extractKey(prev);
        const kb = extractKey(line);
        const same = keyNumeric
          ? parseNum(ka) === parseNum(kb)
          : keyIgnoreCase
            ? ka.toLowerCase() === kb.toLowerCase()
            : ka === kb;
        if (!same) outLines.push(line);
      }
    }
  }

  ctx.stdout(joinLines(outLines));
  return exitCode;
};

export const cmdUniq: CommandHandler = (args, ctx) => {
  const { flags, positional } = parseShortFlags(args);
  const count = flags.has('c');
  const onlyDupes = flags.has('d');
  const onlyUnique = flags.has('u');
  const ignoreCase = flags.has('i');

  const inputFiles = positional.slice(0, 1);
  const { sources, exitCode } = readInputSources('uniq', inputFiles, ctx);
  const lines = splitLines(sources[0]?.content ?? '');

  const groups: { line: string; count: number }[] = [];
  for (const line of lines) {
    const last = groups[groups.length - 1];
    const eq = last
      ? ignoreCase
        ? last.line.toLowerCase() === line.toLowerCase()
        : last.line === line
      : false;
    if (last && eq) {
      last.count++;
    } else {
      groups.push({ line, count: 1 });
    }
  }

  const out: string[] = [];
  for (const g of groups) {
    if (onlyDupes && g.count < 2) continue;
    if (onlyUnique && g.count > 1) continue;
    if (count) {
      out.push(`${String(g.count).padStart(7, ' ')} ${g.line}`);
    } else {
      out.push(g.line);
    }
  }

  const output = joinLines(out);
  if (positional[1]) {
    const absOut = normalizePath(positional[1], ctx.state.cwd, ctx.state.env.get('HOME'));
    const wr = ctx.state.fs.writeFile(absOut, output, { user: 'learner' });
    if (!wr.ok) {
      ctx.stderr(`uniq: ${wr.error}\n`);
      return 1;
    }
  } else {
    ctx.stdout(output);
  }
  return exitCode;
};

function parseRangeList(spec: string): { start: number; end: number }[] {
  return spec.split(',').map((part) => {
    const dashIdx = part.indexOf('-');
    if (dashIdx === -1) {
      const n = parseInt(part, 10);
      return { start: n, end: n };
    }
    const left = part.slice(0, dashIdx);
    const right = part.slice(dashIdx + 1);
    const start = left ? parseInt(left, 10) : 1;
    const end = right ? parseInt(right, 10) : Infinity;
    return { start, end };
  });
}

export const cmdCut: CommandHandler = (args, ctx) => {
  const { flags, values, positional } = parseShortFlags(args, new Set(['d', 'f', 'c']));
  const delim = values.get('d') ?? '\t';
  const fSpec = values.get('f');
  const cSpec = values.get('c');
  const onlyDelimited = flags.has('s');

  if (!fSpec && !cSpec) {
    ctx.stderr('cut: you must specify a list of bytes, characters, or fields\n');
    return 1;
  }

  const ranges = parseRangeList((fSpec ?? cSpec)!);
  const { sources, exitCode } = readInputSources('cut', positional, ctx);
  const out: string[] = [];

  for (const src of sources) {
    for (const line of splitLines(src.content)) {
      if (cSpec) {
        let built = '';
        for (let i = 0; i < line.length; i++) {
          const pos1 = i + 1;
          if (ranges.some((r) => pos1 >= r.start && pos1 <= r.end)) {
            built += line[i];
          }
        }
        out.push(built);
      } else {
        if (!line.includes(delim)) {
          if (!onlyDelimited) out.push(line);
          continue;
        }
        const fields = line.split(delim);
        const picked: string[] = [];
        for (let i = 0; i < fields.length; i++) {
          const pos1 = i + 1;
          if (ranges.some((r) => pos1 >= r.start && pos1 <= r.end)) {
            picked.push(fields[i]);
          }
        }
        out.push(picked.join(delim));
      }
    }
  }

  ctx.stdout(joinLines(out));
  return exitCode;
};

function expandTrSet(spec: string): string[] {
  const expanded = spec
    .replace(/\[:lower:\]/g, 'a-z')
    .replace(/\[:upper:\]/g, 'A-Z')
    .replace(/\[:digit:\]/g, '0-9')
    .replace(/\[:alpha:\]/g, 'a-zA-Z')
    .replace(/\[:alnum:\]/g, 'a-zA-Z0-9')
    .replace(/\[:space:\]/g, ' \t\n\r');

  const chars: string[] = [];
  for (let i = 0; i < expanded.length; i++) {
    let ch = expanded[i];
    if (ch === '\\' && i + 1 < expanded.length) {
      const next = expanded[++i];
      ch = next === 'n' ? '\n' : next === 't' ? '\t' : next === 'r' ? '\r' : next;
      chars.push(ch);
      continue;
    }
    if (i + 2 < expanded.length && expanded[i + 1] === '-') {
      const start = ch.charCodeAt(0);
      const end = expanded[i + 2].charCodeAt(0);
      const step = start <= end ? 1 : -1;
      for (let c = start; step > 0 ? c <= end : c >= end; c += step) {
        chars.push(String.fromCharCode(c));
      }
      i += 2;
      continue;
    }
    chars.push(ch);
  }
  return chars;
}

export const cmdTr: CommandHandler = (args, ctx) => {
  const { flags, positional } = parseShortFlags(args);
  const del = flags.has('d');
  const squeeze = flags.has('s');
  const complement = flags.has('c') || flags.has('C');

  if (positional.length === 0) {
    ctx.stderr('tr: missing operand\n');
    return 1;
  }

  const set1 = expandTrSet(positional[0]);
  const set1Lookup = new Set(set1);
  const set2 = positional[1] ? expandTrSet(positional[1]) : [];
  const input = ctx.hasStdin ? ctx.stdin : '';

  const inSet1 = (ch: string) => (complement ? !set1Lookup.has(ch) : set1Lookup.has(ch));

  let out = '';
  let prevSqueezeChar: string | null = null;

  for (let i = 0; i < input.length; i++) {
    let ch = input[i];
    const matched = inSet1(ch);

    if (del) {
      if (matched) continue;
      if (squeeze && set2.length > 0 && set2.includes(ch)) {
        if (prevSqueezeChar === ch) continue;
        prevSqueezeChar = ch;
      } else {
        prevSqueezeChar = null;
      }
      out += ch;
      continue;
    }

    if (matched && set2.length > 0) {
      if (complement) {
        ch = set2[set2.length - 1];
      } else {
        const idx = set1.indexOf(ch);
        ch = set2[Math.min(idx, set2.length - 1)];
      }
    }

    if (squeeze) {
      const squeezeTarget = set2.length > 0 ? set2.includes(ch) : matched;
      if (squeezeTarget && prevSqueezeChar === ch) continue;
      prevSqueezeChar = squeezeTarget ? ch : null;
    }
    out += ch;
  }

  ctx.stdout(out);
  return 0;
};

export const cmdGrep: CommandHandler = (args, ctx) => {
  const { flags, values, positional } = parseShortFlags(args, new Set(['e', 'A', 'B', 'C', 'm']));
  const ignoreCase = flags.has('i');
  const invert = flags.has('v');
  const lineNumbers = flags.has('n');
  const countOnly = flags.has('c');
  const recursive = flags.has('r') || flags.has('R');
  const fixedStrings = flags.has('F');
  const wordMatch = flags.has('w');
  const onlyMatching = flags.has('o');
  const filesWithMatches = flags.has('l');
  const noFilename = flags.has('h');
  const withFilename = flags.has('H');
  const quiet = flags.has('q');

  let pattern = values.get('e') ?? null;
  let fileArgs = positional.slice();
  if (pattern === null) {
    if (fileArgs.length === 0) {
      ctx.stderr('grep: missing pattern\n');
      return 2;
    }
    pattern = fileArgs[0];
    fileArgs = fileArgs.slice(1);
  }

  let regex: RegExp;
  try {
    let pat = fixedStrings ? pattern.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') : pattern;
    if (wordMatch) pat = `\\b(?:${pat})\\b`;
    regex = new RegExp(pat, ignoreCase ? 'i' : '');
  } catch (err) {
    ctx.stderr(`grep: Invalid regular expression: ${(err as Error).message}\n`);
    return 2;
  }

  const home = ctx.state.env.get('HOME') ?? '/home/learner';
  const collected: { label: string; content: string }[] = [];
  let hadError = false;

  const collectRecursive = (node: FsNode, displayPath: string) => {
    if (node.type === 'dir' && node.children) {
      const sorted = Array.from(node.children.values()).sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
      for (const child of sorted) {
        const nextPath = displayPath === '/' ? `/${child.name}` : `${displayPath}/${child.name}`;
        collectRecursive(child, nextPath);
      }
    } else if (node.type === 'file' && canRead(node)) {
      collected.push({ label: displayPath, content: node.content ?? '' });
    }
  };

  if (fileArgs.length === 0) {
    if (recursive) {
      const res = ctx.state.fs.resolve(ctx.state.cwd, { followSymlinks: true });
      if (res) collectRecursive(res.node, '.');
    } else {
      collected.push({ label: '(standard input)', content: ctx.hasStdin ? ctx.stdin : '' });
    }
  } else {
    for (const f of fileArgs) {
      if (f === '-') {
        collected.push({ label: '(standard input)', content: ctx.hasStdin ? ctx.stdin : '' });
        continue;
      }
      const abs = normalizePath(f, ctx.state.cwd, home);
      const res = ctx.state.fs.resolve(abs, { followSymlinks: true });
      if (!res) {
        ctx.stderr(`grep: ${f}: No such file or directory\n`);
        hadError = true;
        continue;
      }
      if (res.node.type === 'dir') {
        if (recursive) {
          collectRecursive(res.node, f);
        } else {
          ctx.stderr(`grep: ${f}: Is a directory\n`);
          hadError = true;
        }
        continue;
      }
      if (!canRead(res.node)) {
        ctx.stderr(`grep: ${f}: Permission denied\n`);
        hadError = true;
        continue;
      }
      collected.push({ label: f, content: res.node.content ?? '' });
    }
  }

  const showPrefix = withFilename || (!noFilename && (collected.length > 1 || recursive));
  let totalMatches = 0;

  for (const src of collected) {
    const lines = splitLines(src.content);
    let fileMatches = 0;

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      const isMatch = regex.test(line);
      const keep = invert ? !isMatch : isMatch;
      if (!keep) continue;

      fileMatches++;
      totalMatches++;

      if (quiet) return 0;
      if (filesWithMatches) {
        ctx.stdout(src.label + '\n');
        break;
      }
      if (countOnly) continue;

      const prefix = `${showPrefix ? `${src.label}:` : ''}${lineNumbers ? `${i + 1}:` : ''}`;
      if (onlyMatching && !invert) {
        const gRegex = new RegExp(regex.source, (ignoreCase ? 'i' : '') + 'g');
        let m: RegExpExecArray | null;
        while ((m = gRegex.exec(line)) !== null) {
          ctx.stdout(prefix + m[0] + '\n');
          if (m[0] === '') gRegex.lastIndex++;
        }
      } else {
        ctx.stdout(prefix + line + '\n');
      }
    }

    if (countOnly && !quiet && !filesWithMatches) {
      ctx.stdout(`${showPrefix ? `${src.label}:` : ''}${fileMatches}\n`);
    }
  }

  if (hadError) return 2;
  return totalMatches > 0 ? 0 : 1;
};

/* ------------------------------------------------------------------ */
/* sed                                                                 */
/* ------------------------------------------------------------------ */

interface SedCommand {
  addr1?: number | RegExp | '$';
  addr2?: number | RegExp | '$';
  op: 's' | 'p' | 'd' | 'q';
  pattern?: string;
  replacement?: string;
  global?: boolean;
  ignoreCase?: boolean;
  printOnSub?: boolean;
}

function parseSedScript(script: string): SedCommand[] {
  const cmds: SedCommand[] = [];
  let i = 0;

  const skipWs = () => {
    while (i < script.length && (script[i] === ' ' || script[i] === '\t' || script[i] === ';' || script[i] === '\n')) {
      i++;
    }
  };

  const readAddr = (): number | RegExp | '$' | undefined => {
    skipWs();
    if (i >= script.length) return undefined;
    if (script[i] === '$') {
      i++;
      return '$';
    }
    if (script[i] >= '0' && script[i] <= '9') {
      const start = i;
      while (i < script.length && script[i] >= '0' && script[i] <= '9') i++;
      return parseInt(script.slice(start, i), 10);
    }
    if (script[i] === '/') {
      i++;
      let pat = '';
      while (i < script.length && script[i] !== '/') {
        if (script[i] === '\\' && i + 1 < script.length) {
          pat += script[i] + script[i + 1];
          i += 2;
        } else {
          pat += script[i++];
        }
      }
      if (script[i] === '/') i++;
      return new RegExp(pat);
    }
    return undefined;
  };

  while (i < script.length) {
    skipWs();
    if (i >= script.length) break;

    const addr1 = readAddr();
    let addr2: number | RegExp | '$' | undefined;
    skipWs();
    if (script[i] === ',') {
      i++;
      addr2 = readAddr();
      skipWs();
    }

    const op = script[i++];
    if (op === 's') {
      const delim = script[i++];
      if (!delim) break;
      const readDelimPart = () => {
        let part = '';
        while (i < script.length && script[i] !== delim) {
          if (script[i] === '\\' && i + 1 < script.length) {
            if (script[i + 1] === delim) {
              part += delim;
              i += 2;
              continue;
            }
            part += script[i] + script[i + 1];
            i += 2;
            continue;
          }
          part += script[i++];
        }
        if (script[i] === delim) i++;
        return part;
      };
      const pattern = readDelimPart();
      const replacement = readDelimPart();
      let global = false;
      let ignoreCase = false;
      let printOnSub = false;
      while (i < script.length && script[i] !== ';' && script[i] !== '\n' && script[i] !== ' ') {
        const f = script[i++];
        if (f === 'g') global = true;
        else if (f === 'i' || f === 'I') ignoreCase = true;
        else if (f === 'p') printOnSub = true;
      }
      cmds.push({ addr1, addr2, op: 's', pattern, replacement, global, ignoreCase, printOnSub });
    } else if (op === 'p' || op === 'd' || op === 'q') {
      cmds.push({ addr1, addr2, op });
    }
  }
  return cmds;
}

export const cmdSed: CommandHandler = (args, ctx) => {
  let quiet = false;
  let inPlace = false;
  let extended = false;
  const scripts: string[] = [];
  const files: string[] = [];

  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === '-n') quiet = true;
    else if (a === '-E' || a === '-r') extended = true;
    else if (a === '-i') {
      inPlace = true;
      // Support BSD `sed -i ''` or `sed -i .bak` where next arg is empty backup suffix
      if (args[i + 1] === '') i++;
    } else if (a.startsWith('-i')) {
      inPlace = true;
    } else if (a === '-e' && i + 1 < args.length) {
      scripts.push(args[++i]);
    } else if (/^-[nEi]+$/.test(a)) {
      if (a.includes('n')) quiet = true;
      if (a.includes('E')) extended = true;
      if (a.includes('i')) inPlace = true;
    } else if (scripts.length === 0 && !a.startsWith('-')) {
      scripts.push(a);
    } else {
      files.push(a);
    }
  }

  if (scripts.length === 0) {
    ctx.stderr('sed: missing script\n');
    return 1;
  }

  const cmds = parseSedScript(scripts.join('\n'));
  const home = ctx.state.env.get('HOME') ?? '/home/learner';

  const runOnLines = (lines: string[], hasTrailingNl: boolean): string => {
    const out: string[] = [];
    const activeRanges = new Array<boolean>(cmds.length).fill(false);

    const matchAddr = (addr: number | RegExp | '$', lineNo: number, total: number, text: string): boolean => {
      if (addr === '$') return lineNo === total;
      if (typeof addr === 'number') return lineNo === addr;
      return addr.test(text);
    };

    for (let idx = 0; idx < lines.length; idx++) {
      let line = lines[idx];
      const lineNo = idx + 1;
      let deleted = false;
      let quit = false;

      for (let cIdx = 0; cIdx < cmds.length; cIdx++) {
        const cmd = cmds[cIdx];
        let applies = true;
        if (cmd.addr1 !== undefined && cmd.addr2 !== undefined) {
          if (!activeRanges[cIdx]) {
            if (matchAddr(cmd.addr1, lineNo, lines.length, line)) {
              activeRanges[cIdx] = true;
              applies = true;
              if (matchAddr(cmd.addr2, lineNo, lines.length, line) && cmd.addr1 !== cmd.addr2) {
                activeRanges[cIdx] = false;
              }
            } else {
              applies = false;
            }
          } else {
            applies = true;
            if (matchAddr(cmd.addr2, lineNo, lines.length, line)) {
              activeRanges[cIdx] = false;
            }
          }
        } else if (cmd.addr1 !== undefined) {
          applies = matchAddr(cmd.addr1, lineNo, lines.length, line);
        }

        if (!applies) continue;

        if (cmd.op === 'd') {
          deleted = true;
          break;
        } else if (cmd.op === 'p') {
          out.push(line);
        } else if (cmd.op === 'q') {
          quit = true;
          break;
        } else if (cmd.op === 's' && cmd.pattern !== undefined && cmd.replacement !== undefined) {
          const patSrc = extended ? cmd.pattern : cmd.pattern.replace(/\\\(/g, '(').replace(/\\\)/g, ')').replace(/\\\+/g, '+');
          const flags = (cmd.global ? 'g' : '') + (cmd.ignoreCase ? 'i' : '');
          const re = new RegExp(patSrc, flags);
          let replaced = false;
          line = line.replace(re, (...matchArgs) => {
            replaced = true;
            const fullMatch = matchArgs[0] as string;
            const groups = matchArgs.slice(1, -2) as string[];
            return cmd.replacement!.replace(/\\([1-9&])|&/g, (m, g) => {
              if (m === '&') return fullMatch;
              if (g === '&') return '&';
              return groups[parseInt(g, 10) - 1] ?? '';
            });
          });
          if (replaced && cmd.printOnSub) {
            out.push(line);
          }
        }
      }

      if (!deleted && !quiet) {
        out.push(line);
      }
      if (quit) break;
    }

    if (out.length === 0) return '';
    return out.join('\n') + (hasTrailingNl ? '\n' : '');
  };

  if (inPlace && files.length > 0) {
    let exitCode = 0;
    for (const f of files) {
      const abs = normalizePath(f, ctx.state.cwd, home);
      const rd = ctx.state.fs.readFile(abs, 'learner');
      if (!rd.ok) {
        ctx.stderr(`sed: can't read ${rd.error}\n`);
        exitCode = 1;
        continue;
      }
      const result = runOnLines(splitLines(rd.value ?? ''), (rd.value ?? '').endsWith('\n'));
      const wr = ctx.state.fs.writeFile(abs, result, { user: 'learner' });
      if (!wr.ok) {
        ctx.stderr(`sed: ${wr.error}\n`);
        exitCode = 1;
      }
    }
    return exitCode;
  }

  const { sources, exitCode } = readInputSources('sed', files, ctx);
  for (const src of sources) {
    const result = runOnLines(splitLines(src.content), src.content.endsWith('\n'));
    ctx.stdout(result);
  }
  return exitCode;
};

/* ------------------------------------------------------------------ */
/* awk (safe pure-TS interpreter, zero eval)                           */
/* ------------------------------------------------------------------ */

type AwkVal = string | number;
type AwkExpr =
  | { kind: 'num'; value: number }
  | { kind: 'str'; value: string }
  | { kind: 'var'; name: string }
  | { kind: 'field'; index: AwkExpr }
  | { kind: 'array'; name: string; key: AwkExpr }
  | { kind: 'bin'; op: string; left: AwkExpr; right: AwkExpr }
  | { kind: 'unary'; op: string; expr: AwkExpr }
  | { kind: 'assign'; op: string; target: AwkExpr; value: AwkExpr }
  | { kind: 'incdec'; op: '++' | '--'; prefix: boolean; target: AwkExpr }
  | { kind: 'call'; name: string; args: AwkExpr[] };

type AwkStmt =
  | { kind: 'block'; stmts: AwkStmt[] }
  | { kind: 'expr'; expr: AwkExpr }
  | { kind: 'print'; args: AwkExpr[] }
  | { kind: 'printf'; args: AwkExpr[] }
  | { kind: 'if'; cond: AwkExpr; thenBranch: AwkStmt; elseBranch?: AwkStmt }
  | { kind: 'while'; cond: AwkExpr; body: AwkStmt }
  | { kind: 'for'; init?: AwkExpr; cond?: AwkExpr; step?: AwkExpr; body: AwkStmt }
  | { kind: 'forin'; varName: string; arrayName: string; body: AwkStmt }
  | { kind: 'next' };

interface AwkRule {
  pattern: 'BEGIN' | 'END' | AwkExpr | null;
  action: AwkStmt;
}

class AwkParser {
  private pos = 0;
  private readonly src: string;

  constructor(src: string) {
    this.src = src;
  }

  private skipWs(): void {
    while (this.pos < this.src.length) {
      const ch = this.src[this.pos];
      if (ch === ' ' || ch === '\t' || ch === '\r' || ch === '\n') {
        this.pos++;
      } else if (ch === '#') {
        while (this.pos < this.src.length && this.src[this.pos] !== '\n') this.pos++;
      } else {
        break;
      }
    }
  }

  private peekChar(): string {
    this.skipWs();
    return this.src[this.pos] ?? '';
  }

  private peekWord(): string {
    this.skipWs();
    let i = this.pos;
    while (i < this.src.length && /[a-zA-Z0-9_]/.test(this.src[i])) i++;
    return this.src.slice(this.pos, i);
  }

  parseProgram(): AwkRule[] {
    const rules: AwkRule[] = [];
    while (this.peekChar() !== '') {
      while (this.peekChar() === ';') this.pos++;
      if (this.peekChar() === '') break;

      let pattern: AwkRule['pattern'] = null;
      const w = this.peekWord();
      if (w === 'BEGIN') {
        this.pos += 5;
        pattern = 'BEGIN';
      } else if (w === 'END') {
        this.pos += 3;
        pattern = 'END';
      } else if (this.peekChar() !== '{') {
        pattern = this.parseExpr();
      }

      if (this.peekChar() === '{') {
        const action = this.parseBlock();
        rules.push({ pattern, action });
      } else {
        rules.push({ pattern, action: { kind: 'print', args: [{ kind: 'field', index: { kind: 'num', value: 0 } }] } });
      }
    }
    return rules;
  }

  private parseBlock(): AwkStmt {
    this.skipWs();
    this.pos++; // {
    const stmts: AwkStmt[] = [];
    while (this.peekChar() !== '' && this.peekChar() !== '}') {
      while (this.peekChar() === ';') this.pos++;
      if (this.peekChar() === '}') break;
      stmts.push(this.parseStmt());
    }
    if (this.peekChar() === '}') this.pos++;
    return { kind: 'block', stmts };
  }

  private parseStmt(): AwkStmt {
    this.skipWs();
    if (this.src[this.pos] === '{') return this.parseBlock();

    const w = this.peekWord();
    if (w === 'if') {
      this.pos += 2;
      this.skipWs();
      if (this.src[this.pos] === '(') this.pos++;
      const cond = this.parseExpr();
      this.skipWs();
      if (this.src[this.pos] === ')') this.pos++;
      const thenBranch = this.parseStmt();
      let elseBranch: AwkStmt | undefined;
      if (this.peekWord() === 'else') {
        this.pos += 4;
        elseBranch = this.parseStmt();
      }
      return { kind: 'if', cond, thenBranch, elseBranch };
    }

    if (w === 'while') {
      this.pos += 5;
      this.skipWs();
      if (this.src[this.pos] === '(') this.pos++;
      const cond = this.parseExpr();
      this.skipWs();
      if (this.src[this.pos] === ')') this.pos++;
      const body = this.parseStmt();
      return { kind: 'while', cond, body };
    }

    if (w === 'for') {
      this.pos += 3;
      this.skipWs();
      if (this.src[this.pos] === '(') this.pos++;
      const save = this.pos;
      const vName = this.peekWord();
      if (vName) {
        this.pos += vName.length;
        if (this.peekWord() === 'in') {
          this.pos += 2;
          const arrName = this.peekWord();
          this.pos += arrName.length;
          this.skipWs();
          if (this.src[this.pos] === ')') this.pos++;
          const body = this.parseStmt();
          return { kind: 'forin', varName: vName, arrayName: arrName, body };
        }
      }
      this.pos = save;
      const init = this.peekChar() === ';' ? undefined : this.parseExpr();
      if (this.peekChar() === ';') this.pos++;
      const cond = this.peekChar() === ';' ? undefined : this.parseExpr();
      if (this.peekChar() === ';') this.pos++;
      const step = this.peekChar() === ')' ? undefined : this.parseExpr();
      if (this.peekChar() === ')') this.pos++;
      const body = this.parseStmt();
      return { kind: 'for', init, cond, step, body };
    }

    if (w === 'next') {
      this.pos += 4;
      if (this.peekChar() === ';') this.pos++;
      return { kind: 'next' };
    }

    if (w === 'print' || w === 'printf') {
      const isPrintf = w === 'printf';
      this.pos += w.length;
      const args: AwkExpr[] = [];
      while (true) {
        while (this.pos < this.src.length && (this.src[this.pos] === ' ' || this.src[this.pos] === '\t')) this.pos++;
        const ch = this.src[this.pos];
        if (!ch || ch === ';' || ch === '\n' || ch === '}') break;
        args.push(this.parseExpr());
        while (this.pos < this.src.length && (this.src[this.pos] === ' ' || this.src[this.pos] === '\t')) this.pos++;
        if (this.src[this.pos] === ',') {
          this.pos++;
          continue;
        }
        break;
      }
      if (this.src[this.pos] === ';') this.pos++;
      return { kind: isPrintf ? 'printf' : 'print', args };
    }

    const expr = this.parseExpr();
    if (this.peekChar() === ';') this.pos++;
    return { kind: 'expr', expr };
  }

  private parseExpr(): AwkExpr {
    return this.parseAssign();
  }

  private parseAssign(): AwkExpr {
    const left = this.parseOr();
    this.skipWs();
    for (const op of ['+=', '-=', '*=', '/=', '=']) {
      if (this.src.startsWith(op, this.pos) && !(op === '=' && this.src.startsWith('==', this.pos))) {
        this.pos += op.length;
        const right = this.parseAssign();
        return { kind: 'assign', op, target: left, value: right };
      }
    }
    return left;
  }

  private parseOr(): AwkExpr {
    let left = this.parseAnd();
    while (this.peekChar() === '|' && this.src.startsWith('||', this.pos)) {
      this.pos += 2;
      left = { kind: 'bin', op: '||', left, right: this.parseAnd() };
    }
    return left;
  }

  private parseAnd(): AwkExpr {
    let left = this.parseIn();
    while (this.peekChar() === '&' && this.src.startsWith('&&', this.pos)) {
      this.pos += 2;
      left = { kind: 'bin', op: '&&', left, right: this.parseIn() };
    }
    return left;
  }

  private parseIn(): AwkExpr {
    let left = this.parseMatch();
    if (this.peekWord() === 'in') {
      this.pos += 2;
      const arr = this.peekWord();
      this.pos += arr.length;
      left = { kind: 'bin', op: 'in', left, right: { kind: 'var', name: arr } };
    }
    return left;
  }

  private parseMatch(): AwkExpr {
    let left = this.parseCmp();
    while (true) {
      this.skipWs();
      if (this.src.startsWith('!~', this.pos)) {
        this.pos += 2;
        left = { kind: 'bin', op: '!~', left, right: this.parseCmp() };
      } else if (this.src[this.pos] === '~') {
        this.pos += 1;
        left = { kind: 'bin', op: '~', left, right: this.parseCmp() };
      } else {
        break;
      }
    }
    return left;
  }

  private parseCmp(): AwkExpr {
    let left = this.parseConcat();
    while (true) {
      this.skipWs();
      let matchedOp: string | null = null;
      for (const op of ['==', '!=', '<=', '>=', '<', '>']) {
        if (this.src.startsWith(op, this.pos)) {
          matchedOp = op;
          break;
        }
      }
      if (!matchedOp) break;
      this.pos += matchedOp.length;
      left = { kind: 'bin', op: matchedOp, left, right: this.parseConcat() };
    }
    return left;
  }

  private parseConcat(): AwkExpr {
    let left = this.parseAdd();
    while (true) {
      // Concatenation only on same line when next token can start a primary
      let j = this.pos;
      while (j < this.src.length && (this.src[j] === ' ' || this.src[j] === '\t')) j++;
      const ch = this.src[j];
      if (!ch || ch === '\n' || ch === ';' || ch === '{' || ch === '}' || ch === ')' || ch === ',' || ch === ']') break;
      if ('+-*/%<>=!&|~'.includes(ch)) break;
      const rem = this.src.slice(j);
      if (/^(?:in|else)\b/.test(rem)) break;
      this.pos = j;
      left = { kind: 'bin', op: 'concat', left, right: this.parseAdd() };
    }
    return left;
  }

  private parseAdd(): AwkExpr {
    let left = this.parseMul();
    while (true) {
      this.skipWs();
      const ch = this.src[this.pos];
      if (
        (ch === '+' && !this.src.startsWith('++', this.pos) && !this.src.startsWith('+=', this.pos)) ||
        (ch === '-' && !this.src.startsWith('--', this.pos) && !this.src.startsWith('-=', this.pos))
      ) {
        this.pos++;
        left = { kind: 'bin', op: ch, left, right: this.parseMul() };
      } else {
        break;
      }
    }
    return left;
  }

  private parseMul(): AwkExpr {
    let left = this.parseUnary();
    while (true) {
      this.skipWs();
      const ch = this.src[this.pos];
      if (
        (ch === '*' && !this.src.startsWith('*=', this.pos)) ||
        (ch === '/' && !this.src.startsWith('/=', this.pos)) ||
        (ch === '%' && !this.src.startsWith('%=', this.pos))
      ) {
        this.pos++;
        left = { kind: 'bin', op: ch, left, right: this.parseUnary() };
      } else {
        break;
      }
    }
    return left;
  }

  private parseUnary(): AwkExpr {
    this.skipWs();
    if (this.src[this.pos] === '!' && !this.src.startsWith('!=', this.pos)) {
      this.pos++;
      return { kind: 'unary', op: '!', expr: this.parseUnary() };
    }
    if (this.src[this.pos] === '-' && !this.src.startsWith('--', this.pos)) {
      this.pos++;
      return { kind: 'unary', op: '-', expr: this.parseUnary() };
    }
    if (this.src.startsWith('++', this.pos) || this.src.startsWith('--', this.pos)) {
      const op = this.src.slice(this.pos, this.pos + 2) as '++' | '--';
      this.pos += 2;
      return { kind: 'incdec', op, prefix: true, target: this.parsePrimary() };
    }
    return this.parsePostfix();
  }

  private parsePostfix(): AwkExpr {
    const expr = this.parsePrimary();
    if (this.src.startsWith('++', this.pos) || this.src.startsWith('--', this.pos)) {
      const op = this.src.slice(this.pos, this.pos + 2) as '++' | '--';
      this.pos += 2;
      return { kind: 'incdec', op, prefix: false, target: expr };
    }
    return expr;
  }

  private parsePrimary(): AwkExpr {
    this.skipWs();
    const ch = this.src[this.pos];

    if (ch === '(') {
      this.pos++;
      const e = this.parseExpr();
      this.skipWs();
      if (this.src[this.pos] === ')') this.pos++;
      return e;
    }

    if (ch === '$') {
      this.pos++;
      return { kind: 'field', index: this.parsePrimary() };
    }

    if (ch === '"') {
      this.pos++;
      let s = '';
      while (this.pos < this.src.length && this.src[this.pos] !== '"') {
        if (this.src[this.pos] === '\\' && this.pos + 1 < this.src.length) {
          const esc = this.src[this.pos + 1];
          s += esc === 'n' ? '\n' : esc === 't' ? '\t' : esc;
          this.pos += 2;
        } else {
          s += this.src[this.pos++];
        }
      }
      if (this.src[this.pos] === '"') this.pos++;
      return { kind: 'str', value: s };
    }

    if (ch === '/') {
      this.pos++;
      let pat = '';
      while (this.pos < this.src.length && this.src[this.pos] !== '/') {
        if (this.src[this.pos] === '\\' && this.pos + 1 < this.src.length) {
          pat += this.src[this.pos] + this.src[this.pos + 1];
          this.pos += 2;
        } else {
          pat += this.src[this.pos++];
        }
      }
      if (this.src[this.pos] === '/') this.pos++;
      return { kind: 'str', value: pat };
    }

    if ((ch >= '0' && ch <= '9') || (ch === '.' && this.src[this.pos + 1] >= '0' && this.src[this.pos + 1] <= '9')) {
      const start = this.pos;
      while (this.pos < this.src.length && ((this.src[this.pos] >= '0' && this.src[this.pos] <= '9') || this.src[this.pos] === '.')) {
        this.pos++;
      }
      return { kind: 'num', value: parseFloat(this.src.slice(start, this.pos)) };
    }

    if (/[a-zA-Z_]/.test(ch)) {
      const start = this.pos;
      while (this.pos < this.src.length && /[a-zA-Z0-9_]/.test(this.src[this.pos])) this.pos++;
      const name = this.src.slice(start, this.pos);
      if (this.src[this.pos] === '(') {
        this.pos++;
        const args: AwkExpr[] = [];
        while (this.peekChar() !== '' && this.peekChar() !== ')') {
          args.push(this.parseExpr());
          if (this.peekChar() === ',') this.pos++;
        }
        if (this.peekChar() === ')') this.pos++;
        return { kind: 'call', name, args };
      }
      if (this.src[this.pos] === '[') {
        this.pos++;
        const key = this.parseExpr();
        this.skipWs();
        if (this.src[this.pos] === ']') this.pos++;
        return { kind: 'array', name, key };
      }
      return { kind: 'var', name };
    }

    this.pos++;
    return { kind: 'num', value: 0 };
  }
}

export const cmdAwk: CommandHandler = (args, ctx) => {
  let fs = ' ';
  const vars = new Map<string, AwkVal>();
  let program: string | null = null;
  const files: string[] = [];

  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === '-F' && i + 1 < args.length) {
      fs = args[++i];
    } else if (a.startsWith('-F') && a.length > 2) {
      fs = a.slice(2);
    } else if (a === '-v' && i + 1 < args.length) {
      const kv = args[++i];
      const eq = kv.indexOf('=');
      if (eq > 0) vars.set(kv.slice(0, eq), kv.slice(eq + 1));
    } else if (program === null && !a.startsWith('-')) {
      program = a;
    } else {
      files.push(a);
    }
  }

  if (!program) {
    ctx.stderr('awk: missing program\n');
    return 1;
  }

  let rules: AwkRule[];
  try {
    rules = new AwkParser(program).parseProgram();
  } catch (err) {
    ctx.stderr(`awk: syntax error: ${(err as Error).message}\n`);
    return 2;
  }

  const arrays = new Map<string, Map<string, AwkVal>>();
  let currentLine = '';
  let fields: string[] = [];
  let nr = 0;
  let ofs = ' ';

  const getVar = (name: string): AwkVal => {
    if (name === 'NR') return nr;
    if (name === 'NF') return fields.length;
    if (name === 'FS') return fs;
    if (name === 'OFS') return ofs;
    return vars.get(name) ?? '';
  };

  const setVar = (name: string, val: AwkVal) => {
    if (name === 'FS') fs = String(val);
    else if (name === 'OFS') ofs = String(val);
    else vars.set(name, val);
  };

  const getArr = (name: string): Map<string, AwkVal> => {
    let m = arrays.get(name);
    if (!m) {
      m = new Map();
      arrays.set(name, m);
    }
    return m;
  };

  const toNum = (v: AwkVal): number => {
    if (typeof v === 'number') return v;
    const n = parseFloat(v.trim());
    return Number.isNaN(n) ? 0 : n;
  };

  const isTruthy = (v: AwkVal): boolean => (typeof v === 'number' ? v !== 0 : v !== '');

  const evalExpr = (e: AwkExpr): AwkVal => {
    switch (e.kind) {
      case 'num':
        return e.value;
      case 'str':
        return e.value;
      case 'var':
        return getVar(e.name);
      case 'field': {
        const idx = Math.trunc(toNum(evalExpr(e.index)));
        if (idx === 0) return currentLine;
        return fields[idx - 1] ?? '';
      }
      case 'array':
        return getArr(e.name).get(String(evalExpr(e.key))) ?? '';
      case 'unary': {
        const v = evalExpr(e.expr);
        return e.op === '!' ? (isTruthy(v) ? 0 : 1) : -toNum(v);
      }
      case 'assign': {
        const rhs = evalExpr(e.value);
        const applyOp = (cur: AwkVal): AwkVal => {
          if (e.op === '=') return rhs;
          if (e.op === '+=') return toNum(cur) + toNum(rhs);
          if (e.op === '-=') return toNum(cur) - toNum(rhs);
          if (e.op === '*=') return toNum(cur) * toNum(rhs);
          if (e.op === '/=') return toNum(rhs) === 0 ? 0 : toNum(cur) / toNum(rhs);
          return rhs;
        };
        if (e.target.kind === 'var') {
          const next = applyOp(getVar(e.target.name));
          setVar(e.target.name, next);
          return next;
        }
        if (e.target.kind === 'array') {
          const key = String(evalExpr(e.target.key));
          const arr = getArr(e.target.name);
          const next = applyOp(arr.get(key) ?? 0);
          arr.set(key, next);
          return next;
        }
        if (e.target.kind === 'field') {
          const idx = Math.trunc(toNum(evalExpr(e.target.index)));
          const next = applyOp(idx === 0 ? currentLine : fields[idx - 1] ?? '');
          if (idx === 0) {
            currentLine = String(next);
          } else {
            while (fields.length < idx) fields.push('');
            fields[idx - 1] = String(next);
            currentLine = fields.join(ofs);
          }
          return next;
        }
        return rhs;
      }
      case 'incdec': {
        const delta = e.op === '++' ? 1 : -1;
        if (e.target.kind === 'var') {
          const cur = toNum(getVar(e.target.name));
          const next = cur + delta;
          setVar(e.target.name, next);
          return e.prefix ? next : cur;
        }
        if (e.target.kind === 'array') {
          const key = String(evalExpr(e.target.key));
          const arr = getArr(e.target.name);
          const cur = toNum(arr.get(key) ?? 0);
          const next = cur + delta;
          arr.set(key, next);
          return e.prefix ? next : cur;
        }
        return 0;
      }
      case 'bin': {
        if (e.op === '&&') return isTruthy(evalExpr(e.left)) && isTruthy(evalExpr(e.right)) ? 1 : 0;
        if (e.op === '||') return isTruthy(evalExpr(e.left)) || isTruthy(evalExpr(e.right)) ? 1 : 0;
        if (e.op === 'in' && e.right.kind === 'var') {
          const key = String(evalExpr(e.left));
          return getArr(e.right.name).has(key) ? 1 : 0;
        }
        const l = evalExpr(e.left);
        const r = evalExpr(e.right);
        switch (e.op) {
          case 'concat':
            return String(l) + String(r);
          case '+':
            return toNum(l) + toNum(r);
          case '-':
            return toNum(l) - toNum(r);
          case '*':
            return toNum(l) * toNum(r);
          case '/':
            return toNum(r) === 0 ? 0 : toNum(l) / toNum(r);
          case '%':
            return toNum(r) === 0 ? 0 : toNum(l) % toNum(r);
          case '~':
            return new RegExp(String(r)).test(String(l)) ? 1 : 0;
          case '!~':
            return new RegExp(String(r)).test(String(l)) ? 0 : 1;
          case '==':
          case '!=':
          case '<':
          case '<=':
          case '>':
          case '>=': {
            const bothNum =
              typeof l === 'number' ||
              typeof r === 'number' ||
              (/^-?\d+(?:\.\d+)?$/.test(String(l).trim()) && /^-?\d+(?:\.\d+)?$/.test(String(r).trim()));
            const a = bothNum ? toNum(l) : String(l);
            const b = bothNum ? toNum(r) : String(r);
            if (e.op === '==') return a === b ? 1 : 0;
            if (e.op === '!=') return a !== b ? 1 : 0;
            if (e.op === '<') return a < b ? 1 : 0;
            if (e.op === '<=') return a <= b ? 1 : 0;
            if (e.op === '>') return a > b ? 1 : 0;
            return a >= b ? 1 : 0;
          }
          default:
            return 0;
        }
      }
      case 'call': {
        const name = e.name;
        const evArgs = e.args.map((a) => evalExpr(a));
        if (name === 'length') return String(evArgs[0] ?? currentLine).length;
        if (name === 'tolower') return String(evArgs[0] ?? '').toLowerCase();
        if (name === 'toupper') return String(evArgs[0] ?? '').toUpperCase();
        if (name === 'int') return Math.trunc(toNum(evArgs[0] ?? 0));
        if (name === 'substr') {
          const s = String(evArgs[0] ?? '');
          const start = Math.max(1, Math.trunc(toNum(evArgs[1] ?? 1)));
          const len = evArgs[2] !== undefined ? Math.max(0, Math.trunc(toNum(evArgs[2]))) : s.length;
          return s.slice(start - 1, start - 1 + len);
        }
        if (name === 'split' && e.args[1]?.kind === 'var') {
          const str = String(evArgs[0] ?? '');
          const arr = getArr(e.args[1].name);
          arr.clear();
          const sep = evArgs[2] !== undefined ? String(evArgs[2]) : fs;
          const parts = sep === ' ' ? (str.trim() === '' ? [] : str.trim().split(/\s+/)) : str.split(sep);
          for (let i = 0; i < parts.length; i++) arr.set(String(i + 1), parts[i]);
          return parts.length;
        }
        if (name === 'gsub' || name === 'sub') {
          const pat = new RegExp(String(evArgs[0] ?? ''), name === 'gsub' ? 'g' : '');
          const rep = String(evArgs[1] ?? '');
          const targetArg = e.args[2];
          const srcStr = targetArg ? String(evalExpr(targetArg)) : currentLine;
          let count = 0;
          const next = srcStr.replace(pat, () => {
            count++;
            return rep;
          });
          if (!targetArg) currentLine = next;
          else if (targetArg.kind === 'var') setVar(targetArg.name, next);
          return count;
        }
        if (name === 'sprintf') {
          return formatAwkPrintf(String(evArgs[0] ?? ''), evArgs.slice(1));
        }
        return 0;
      }
    }
  };

  const formatAwkPrintf = (fmt: string, vals: AwkVal[]): string => {
    let idx = 0;
    return fmt.replace(/%(-?\d*(?:\.\d+)?)([sdfx])/g, (_m, specMod: string, spec: string) => {
      const v = vals[idx++] ?? '';
      if (spec === 'd') return String(Math.trunc(toNum(v))).padStart(parseInt(specMod, 10) || 0, ' ');
      if (spec === 'f') {
        const dot = specMod.indexOf('.');
        const prec = dot >= 0 ? parseInt(specMod.slice(dot + 1), 10) : 6;
        return toNum(v).toFixed(prec);
      }
      if (spec === 'x') return Math.trunc(toNum(v)).toString(16);
      const width = parseInt(specMod, 10);
      const s = String(v);
      if (!Number.isNaN(width) && width !== 0) {
        return width < 0 ? s.padEnd(-width, ' ') : s.padStart(width, ' ');
      }
      return s;
    });
  };

  const NEXT_SIGNAL = Symbol('next');
  let opsCount = 0;

  const execStmt = (st: AwkStmt): symbol | void => {
    if (++opsCount > 100_000) return;
    switch (st.kind) {
      case 'block':
        for (const s of st.stmts) {
          if (execStmt(s) === NEXT_SIGNAL) return NEXT_SIGNAL;
        }
        return;
      case 'expr':
        evalExpr(st.expr);
        return;
      case 'print':
        if (st.args.length === 0) {
          ctx.stdout(currentLine + '\n');
        } else {
          ctx.stdout(st.args.map((a) => String(evalExpr(a))).join(ofs) + '\n');
        }
        return;
      case 'printf': {
        const vals = st.args.map((a) => evalExpr(a));
        ctx.stdout(formatAwkPrintf(String(vals[0] ?? ''), vals.slice(1)));
        return;
      }
      case 'if':
        if (isTruthy(evalExpr(st.cond))) {
          return execStmt(st.thenBranch);
        } else if (st.elseBranch) {
          return execStmt(st.elseBranch);
        }
        return;
      case 'while':
        while (isTruthy(evalExpr(st.cond)) && opsCount < 100_000) {
          if (execStmt(st.body) === NEXT_SIGNAL) return NEXT_SIGNAL;
        }
        return;
      case 'for':
        if (st.init) evalExpr(st.init);
        while ((!st.cond || isTruthy(evalExpr(st.cond))) && opsCount < 100_000) {
          if (execStmt(st.body) === NEXT_SIGNAL) return NEXT_SIGNAL;
          if (st.step) evalExpr(st.step);
        }
        return;
      case 'forin': {
        const arr = getArr(st.arrayName);
        for (const k of arr.keys()) {
          setVar(st.varName, k);
          if (execStmt(st.body) === NEXT_SIGNAL) return NEXT_SIGNAL;
        }
        return;
      }
      case 'next':
        return NEXT_SIGNAL;
    }
  };

  for (const r of rules) {
    if (r.pattern === 'BEGIN') execStmt(r.action);
  }

  const hasRecordRules = rules.some((r) => r.pattern !== 'BEGIN' && r.pattern !== 'END');
  let exitCode = 0;

  if (hasRecordRules || rules.some((r) => r.pattern === 'END')) {
    const srcRes = readInputSources('awk', files, ctx);
    exitCode = srcRes.exitCode;
    if (hasRecordRules) {
      for (const src of srcRes.sources) {
        const lines = splitLines(src.content);
        for (const line of lines) {
          nr++;
          currentLine = line;
          if (fs === ' ') {
            const t = line.trim();
            fields = t === '' ? [] : t.split(/\s+/);
          } else if (fs.length === 1) {
            fields = line.split(fs);
          } else {
            fields = line.split(new RegExp(fs));
          }
          for (const r of rules) {
            if (r.pattern === 'BEGIN' || r.pattern === 'END') continue;
            const match = r.pattern === null ? true : isTruthy(evalExpr(r.pattern));
            if (match) {
              if (execStmt(r.action) === NEXT_SIGNAL) break;
            }
          }
        }
      }
    }
  }

  for (const r of rules) {
    if (r.pattern === 'END') execStmt(r.action);
  }

  return exitCode;
};

export const cmdTee: CommandHandler = (args, ctx) => {
  const { flags, positional } = parseShortFlags(args);
  const append = flags.has('a');
  const input = ctx.hasStdin ? ctx.stdin : '';
  const home = ctx.state.env.get('HOME') ?? '/home/learner';
  let exitCode = 0;

  for (const f of positional) {
    const abs = normalizePath(f, ctx.state.cwd, home);
    const res = ctx.state.fs.writeFile(abs, input, { append, user: 'learner' });
    if (!res.ok) {
      ctx.stderr(`tee: ${res.error}\n`);
      exitCode = 1;
    }
  }

  ctx.stdout(input);
  return exitCode;
};

export const cmdXargs: CommandHandler = (args, ctx) => {
  let maxArgs = Infinity;
  let replaceStr: string | null = null;
  let delim: string | null = null;
  let noRunIfEmpty = false;
  let idx = 0;

  while (idx < args.length) {
    const a = args[idx];
    if (a === '-n' && idx + 1 < args.length) {
      maxArgs = Math.max(1, parseInt(args[++idx], 10) || 1);
    } else if (a.startsWith('-n') && a.length > 2) {
      maxArgs = Math.max(1, parseInt(a.slice(2), 10) || 1);
    } else if (a === '-I' && idx + 1 < args.length) {
      replaceStr = args[++idx];
    } else if (a === '-d' && idx + 1 < args.length) {
      delim = args[++idx];
    } else if (a === '-r' || a === '--no-run-if-empty') {
      noRunIfEmpty = true;
    } else {
      break;
    }
    idx++;
  }

  const baseCmd = idx < args.length ? args.slice(idx) : ['echo'];
  const rawInput = ctx.hasStdin ? ctx.stdin : '';
  const items =
    delim !== null
      ? rawInput.split(delim).filter((s) => s.length > 0)
      : replaceStr !== null
        ? splitLines(rawInput).filter((s) => s.length > 0)
        : rawInput.trim() === ''
          ? []
          : rawInput.trim().split(/\s+/);

  if (items.length === 0) {
    if (noRunIfEmpty) return 0;
    const res = ctx.runCommand(baseCmd, '', false);
    if (res.stdout) ctx.stdout(res.stdout);
    if (res.stderr) ctx.stderr(res.stderr);
    return res.exitCode;
  }

  let exitCode = 0;
  if (replaceStr !== null) {
    for (const item of items) {
      const cmd = baseCmd.map((part) => part.split(replaceStr!).join(item));
      const res = ctx.runCommand(cmd, '', false);
      if (res.stdout) ctx.stdout(res.stdout);
      if (res.stderr) ctx.stderr(res.stderr);
      if (res.exitCode !== 0) exitCode = res.exitCode;
    }
    return exitCode;
  }

  const chunkSize = Number.isFinite(maxArgs) ? maxArgs : items.length;
  for (let i = 0; i < items.length; i += chunkSize) {
    const chunk = items.slice(i, i + chunkSize);
    const res = ctx.runCommand([...baseCmd, ...chunk], '', false);
    if (res.stdout) ctx.stdout(res.stdout);
    if (res.stderr) ctx.stderr(res.stderr);
    if (res.exitCode !== 0) exitCode = res.exitCode;
  }
  return exitCode;
};

export const cmdSeq: CommandHandler = (args, ctx) => {
  const { flags, values, positional } = parseShortFlags(args, new Set(['s']));
  const sep = values.get('s') ?? '\n';
  const equalWidth = flags.has('w');

  if (positional.length === 0 || positional.length > 3) {
    ctx.stderr('seq: missing or invalid operand\n');
    return 1;
  }

  let first = 1;
  let incr = 1;
  let last = 1;
  if (positional.length === 1) {
    last = Number(positional[0]);
  } else if (positional.length === 2) {
    first = Number(positional[0]);
    last = Number(positional[1]);
    if (first > last) incr = -1;
  } else {
    first = Number(positional[0]);
    incr = Number(positional[1]);
    last = Number(positional[2]);
  }

  if (Number.isNaN(first) || Number.isNaN(incr) || Number.isNaN(last) || incr === 0) {
    ctx.stderr('seq: invalid floating point argument\n');
    return 1;
  }

  const nums: number[] = [];
  for (let v = first; incr > 0 ? v <= last + 1e-9 : v >= last - 1e-9; v += incr) {
    nums.push(Math.round(v * 1e9) / 1e9);
    if (nums.length > 100_000) break;
  }

  if (nums.length === 0) return 0;
  const maxWidth = equalWidth ? Math.max(...nums.map((n) => String(n).length)) : 0;
  const rendered = nums.map((n) => (equalWidth ? String(n).padStart(maxWidth, '0') : String(n)));
  ctx.stdout(rendered.join(sep) + '\n');
  return 0;
};
