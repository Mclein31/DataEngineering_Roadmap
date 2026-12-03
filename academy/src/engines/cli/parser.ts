export type WordPart =
  | { kind: 'literal'; text: string; quoted: boolean }
  | {
      kind: 'var';
      name: string;
      braced: boolean;
      quoted: boolean;
      modifier?: { op: ':-' | '-' | ':+' | '+' | ':=' | 'len'; arg: WordPart[] };
    }
  | { kind: 'cmdsub'; code: string; quoted: boolean }
  | { kind: 'arith'; expr: string; quoted: boolean };

export interface Word {
  parts: WordPart[];
}

export type RedirectType = '>' | '>>' | '<' | '2>' | '2>>' | '2>&1' | '1>&2' | '&>' | '<<<';

export interface Redirect {
  type: RedirectType;
  target?: Word;
}

export interface Assignment {
  name: string;
  value: Word;
}

export type Stmt =
  | { type: 'simple'; assignments: Assignment[]; words: Word[]; redirects: Redirect[] }
  | { type: 'pipeline'; negated: boolean; commands: Stmt[] }
  | { type: 'logical'; left: Stmt; op: '&&' | '||'; right: Stmt }
  | { type: 'sequence'; statements: Stmt[] }
  | { type: 'if'; branches: { cond: Stmt; body: Stmt }[]; elseBody?: Stmt; redirects: Redirect[] }
  | { type: 'for'; varName: string; items: Word[] | null; body: Stmt; redirects: Redirect[] }
  | { type: 'while'; until: boolean; cond: Stmt; body: Stmt; redirects: Redirect[] }
  | { type: 'funcdef'; name: string; body: Stmt }
  | { type: 'group'; body: Stmt; subshell: boolean; redirects: Redirect[] };

export class ParseError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ParseError';
  }
}

type Token =
  | { kind: 'word'; word: Word; raw: string }
  | { kind: 'op'; op: string }
  | { kind: 'redir'; redirType: RedirectType }
  | { kind: 'newline' }
  | { kind: 'eof' };

function isWordBoundaryChar(ch: string): boolean {
  return (
    ch === ' ' ||
    ch === '\t' ||
    ch === '\r' ||
    ch === '\n' ||
    ch === '|' ||
    ch === '&' ||
    ch === ';' ||
    ch === '<' ||
    ch === '>' ||
    ch === '(' ||
    ch === ')'
  );
}

function isIdentStart(ch: string): boolean {
  return (ch >= 'a' && ch <= 'z') || (ch >= 'A' && ch <= 'Z') || ch === '_';
}

function isIdentChar(ch: string): boolean {
  return isIdentStart(ch) || (ch >= '0' && ch <= '9');
}

function isSpecialVarChar(ch: string): boolean {
  return ch === '?' || ch === '#' || ch === '@' || ch === '*' || ch === '$' || (ch >= '0' && ch <= '9');
}

export function preprocessLineContinuations(input: string): string {
  let out = '';
  let inSingle = false;
  let i = 0;
  while (i < input.length) {
    const ch = input[i];
    if (ch === "'" && (i === 0 || input[i - 1] !== '\\')) {
      inSingle = !inSingle;
      out += ch;
      i++;
      continue;
    }
    if (!inSingle && ch === '\\') {
      if (input[i + 1] === '\n') {
        i += 2;
        continue;
      }
      if (input[i + 1] === '\r' && input[i + 2] === '\n') {
        i += 3;
        continue;
      }
    }
    out += ch;
    i++;
  }
  return out;
}

class Lexer {
  private readonly src: string;
  private pos = 0;

  constructor(src: string) {
    this.src = preprocessLineContinuations(src);
  }

  tokenize(): Token[] {
    const tokens: Token[] = [];
    while (this.pos < this.src.length) {
      const ch = this.src[this.pos];

      if (ch === ' ' || ch === '\t' || ch === '\r') {
        this.pos++;
        continue;
      }

      if (ch === '\n') {
        this.pos++;
        tokens.push({ kind: 'newline' });
        continue;
      }

      if (ch === '#') {
        while (this.pos < this.src.length && this.src[this.pos] !== '\n') {
          this.pos++;
        }
        continue;
      }

      // Multi-char redirections
      if (this.src.startsWith('2>&1', this.pos)) {
        this.pos += 4;
        tokens.push({ kind: 'redir', redirType: '2>&1' });
        continue;
      }
      if (this.src.startsWith('1>&2', this.pos)) {
        this.pos += 4;
        tokens.push({ kind: 'redir', redirType: '1>&2' });
        continue;
      }
      if (this.src.startsWith('2>>', this.pos)) {
        this.pos += 3;
        tokens.push({ kind: 'redir', redirType: '2>>' });
        continue;
      }
      if (this.src.startsWith('2>', this.pos)) {
        this.pos += 2;
        tokens.push({ kind: 'redir', redirType: '2>' });
        continue;
      }
      if (this.src.startsWith('1>>', this.pos)) {
        this.pos += 3;
        tokens.push({ kind: 'redir', redirType: '>>' });
        continue;
      }
      if (this.src.startsWith('1>', this.pos)) {
        this.pos += 2;
        tokens.push({ kind: 'redir', redirType: '>' });
        continue;
      }
      if (this.src.startsWith('&>', this.pos)) {
        this.pos += 2;
        tokens.push({ kind: 'redir', redirType: '&>' });
        continue;
      }
      if (this.src.startsWith('<<<', this.pos)) {
        this.pos += 3;
        tokens.push({ kind: 'redir', redirType: '<<<' });
        continue;
      }
      if (this.src.startsWith('>>', this.pos)) {
        this.pos += 2;
        tokens.push({ kind: 'redir', redirType: '>>' });
        continue;
      }
      if (ch === '>') {
        this.pos++;
        tokens.push({ kind: 'redir', redirType: '>' });
        continue;
      }
      if (ch === '<') {
        this.pos++;
        tokens.push({ kind: 'redir', redirType: '<' });
        continue;
      }

      // Operators
      if (this.src.startsWith('&&', this.pos)) {
        this.pos += 2;
        tokens.push({ kind: 'op', op: '&&' });
        continue;
      }
      if (this.src.startsWith('||', this.pos)) {
        this.pos += 2;
        tokens.push({ kind: 'op', op: '||' });
        continue;
      }
      if (ch === '|' || ch === ';' || ch === '(' || ch === ')') {
        this.pos++;
        tokens.push({ kind: 'op', op: ch });
        continue;
      }

      // Word (also check funcdef pattern like foo() )
      const start = this.pos;
      const word = this.readWord();
      const raw = this.src.slice(start, this.pos);
      tokens.push({ kind: 'word', word, raw });
    }

    tokens.push({ kind: 'eof' });
    return tokens;
  }

  private readWord(): Word {
    const parts: WordPart[] = [];
    while (this.pos < this.src.length) {
      const ch = this.src[this.pos];
      if (isWordBoundaryChar(ch)) break;

      if (ch === "'") {
        this.pos++;
        const start = this.pos;
        while (this.pos < this.src.length && this.src[this.pos] !== "'") {
          this.pos++;
        }
        if (this.pos >= this.src.length) {
          throw new ParseError("bash: unexpected EOF while looking for matching `''");
        }
        const text = this.src.slice(start, this.pos);
        this.pos++;
        parts.push({ kind: 'literal', text, quoted: true });
        continue;
      }

      if (ch === '"') {
        this.readDoubleQuoted(parts);
        continue;
      }

      if (ch === '\\') {
        this.pos++;
        if (this.pos < this.src.length) {
          parts.push({ kind: 'literal', text: this.src[this.pos], quoted: true });
          this.pos++;
        } else {
          parts.push({ kind: 'literal', text: '\\', quoted: false });
        }
        continue;
      }

      if (ch === '$') {
        parts.push(this.readDollar(false));
        continue;
      }

      if (ch === '`') {
        parts.push(this.readBacktick(false));
        continue;
      }

      // Unquoted literal run
      const start = this.pos;
      while (this.pos < this.src.length) {
        const c = this.src[this.pos];
        if (isWordBoundaryChar(c) || c === "'" || c === '"' || c === '\\' || c === '$' || c === '`') {
          break;
        }
        this.pos++;
      }
      parts.push({ kind: 'literal', text: this.src.slice(start, this.pos), quoted: false });
    }

    return { parts };
  }

  private readDoubleQuoted(parts: WordPart[]): void {
    this.pos++; // skip opening "
    let lit = '';
    const flushLit = () => {
      if (lit.length > 0 || parts.length === 0) {
        parts.push({ kind: 'literal', text: lit, quoted: true });
        lit = '';
      }
    };

    while (this.pos < this.src.length) {
      const ch = this.src[this.pos];
      if (ch === '"') {
        this.pos++;
        flushLit();
        return;
      }
      if (ch === '\\') {
        const next = this.src[this.pos + 1];
        if (next === '"' || next === '\\' || next === '$' || next === '`') {
          lit += next;
          this.pos += 2;
        } else if (next === '\n') {
          this.pos += 2;
        } else {
          lit += '\\';
          this.pos++;
        }
        continue;
      }
      if (ch === '$') {
        if (lit.length > 0) {
          parts.push({ kind: 'literal', text: lit, quoted: true });
          lit = '';
        }
        parts.push(this.readDollar(true));
        continue;
      }
      if (ch === '`') {
        if (lit.length > 0) {
          parts.push({ kind: 'literal', text: lit, quoted: true });
          lit = '';
        }
        parts.push(this.readBacktick(true));
        continue;
      }
      lit += ch;
      this.pos++;
    }
    throw new ParseError('bash: unexpected EOF while looking for matching `"\'');
  }

  private readBacktick(quoted: boolean): WordPart {
    this.pos++; // skip `
    let code = '';
    while (this.pos < this.src.length) {
      const ch = this.src[this.pos];
      if (ch === '\\') {
        const next = this.src[this.pos + 1];
        if (next === '`' || next === '\\' || next === '$') {
          code += next;
          this.pos += 2;
          continue;
        }
      }
      if (ch === '`') {
        this.pos++;
        return { kind: 'cmdsub', code, quoted };
      }
      code += ch;
      this.pos++;
    }
    throw new ParseError("bash: unexpected EOF while looking for matching ``'");
  }

  private readDollar(quoted: boolean): WordPart {
    this.pos++; // skip $
    if (this.pos >= this.src.length) {
      return { kind: 'literal', text: '$', quoted };
    }

    const next = this.src[this.pos];

    // Arithmetic $(( ... ))
    if (this.src.startsWith('((', this.pos)) {
      this.pos += 2;
      let depth = 1;
      const start = this.pos;
      while (this.pos < this.src.length && depth > 0) {
        if (this.src.startsWith('((', this.pos)) {
          depth++;
          this.pos += 2;
        } else if (this.src.startsWith('))', this.pos)) {
          depth--;
          if (depth === 0) {
            const expr = this.src.slice(start, this.pos);
            this.pos += 2;
            return { kind: 'arith', expr, quoted };
          }
          this.pos += 2;
        } else {
          this.pos++;
        }
      }
      throw new ParseError("bash: unexpected EOF while looking for matching `))'");
    }

    // Command substitution $( ... )
    if (next === '(') {
      this.pos++;
      let depth = 1;
      const start = this.pos;
      let inS = false;
      let inD = false;
      while (this.pos < this.src.length && depth > 0) {
        const c = this.src[this.pos];
        if (!inS && c === '\\') {
          this.pos += 2;
          continue;
        }
        if (!inD && c === "'") {
          inS = !inS;
        } else if (!inS && c === '"') {
          inD = !inD;
        } else if (!inS && !inD) {
          if (c === '(') depth++;
          else if (c === ')') {
            depth--;
            if (depth === 0) {
              const code = this.src.slice(start, this.pos);
              this.pos++;
              return { kind: 'cmdsub', code, quoted };
            }
          }
        }
        this.pos++;
      }
      throw new ParseError("bash: unexpected EOF while looking for matching `)'");
    }

    // Braced variable ${...}
    if (next === '{') {
      this.pos++;
      const start = this.pos;
      let depth = 1;
      while (this.pos < this.src.length && depth > 0) {
        const c = this.src[this.pos];
        if (c === '\\') {
          this.pos += 2;
          continue;
        }
        if (c === '{') depth++;
        else if (c === '}') {
          depth--;
          if (depth === 0) break;
        }
        this.pos++;
      }
      if (depth !== 0) {
        throw new ParseError("bash: unexpected EOF while looking for matching `}'");
      }
      const inner = this.src.slice(start, this.pos);
      this.pos++;
      return parseBracedVar(inner, quoted);
    }

    // Special single-char vars ($?, $#, $@, $*, $$, $0-$9)
    if (isSpecialVarChar(next)) {
      this.pos++;
      return { kind: 'var', name: next, braced: false, quoted };
    }

    // Normal identifier
    if (isIdentStart(next)) {
      const start = this.pos;
      while (this.pos < this.src.length && isIdentChar(this.src[this.pos])) {
        this.pos++;
      }
      return { kind: 'var', name: this.src.slice(start, this.pos), braced: false, quoted };
    }

    return { kind: 'literal', text: '$', quoted };
  }
}

function parseBracedVar(inner: string, quoted: boolean): WordPart {
  if (inner.startsWith('#') && inner.length > 1) {
    return {
      kind: 'var',
      name: inner.slice(1),
      braced: true,
      quoted,
      modifier: { op: 'len', arg: [] },
    };
  }

  const ops: (':-' | ':+' | ':=' | '-' | '+')[] = [':-', ':+', ':=', '-', '+'];
  let foundOp: ':-' | ':+' | ':=' | '-' | '+' | null = null;
  let opIdx = -1;
  for (const op of ops) {
    const idx = inner.indexOf(op);
    if (idx > 0 && (opIdx === -1 || idx < opIdx)) {
      opIdx = idx;
      foundOp = op;
    }
  }

  if (foundOp && opIdx > 0) {
    const name = inner.slice(0, opIdx);
    const rest = inner.slice(opIdx + foundOp.length);
    const argParts = new Lexer(rest).tokenize();
    const firstWord = argParts[0]?.kind === 'word' ? argParts[0].word.parts : [{ kind: 'literal' as const, text: rest, quoted }];
    return {
      kind: 'var',
      name,
      braced: true,
      quoted,
      modifier: { op: foundOp, arg: firstWord },
    };
  }

  return { kind: 'var', name: inner, braced: true, quoted };
}

const STOP_WORDS = new Set(['then', 'elif', 'else', 'fi', 'do', 'done', '}']);

class Parser {
  private readonly tokens: Token[];
  private idx = 0;

  constructor(tokens: Token[]) {
    this.tokens = tokens;
  }

  private peek(): Token {
    return this.tokens[this.idx] ?? { kind: 'eof' };
  }

  private next(): Token {
    const t = this.peek();
    if (this.idx < this.tokens.length) this.idx++;
    return t;
  }

  private skipNewlines(): void {
    while (this.peek().kind === 'newline') this.next();
  }

  private isWordText(t: Token, text: string): boolean {
    return t.kind === 'word' && t.raw === text;
  }

  parseProgram(): Stmt {
    return this.parseCompoundList([]);
  }

  private parseCompoundList(stopWords: string[], stopOps: string[] = []): Stmt {
    const statements: Stmt[] = [];
    while (true) {
      while (
        this.peek().kind === 'newline' ||
        (this.peek().kind === 'op' && (this.peek() as { kind: 'op'; op: string }).op === ';')
      ) {
        this.next();
      }
      const t = this.peek();
      if (t.kind === 'eof') break;
      if (t.kind === 'word' && stopWords.includes(t.raw)) break;
      if (t.kind === 'op' && stopOps.includes(t.op)) break;

      const stmt = this.parseAndOr();
      statements.push(stmt);

      const sep = this.peek();
      if (sep.kind === 'newline' || (sep.kind === 'op' && sep.op === ';')) {
        this.next();
        continue;
      }
      if (sep.kind === 'eof') break;
      if (sep.kind === 'word' && stopWords.includes(sep.raw)) break;
      if (sep.kind === 'op' && stopOps.includes(sep.op)) break;
      throw new ParseError(`bash: syntax error near unexpected token \`${sep.kind === 'word' ? sep.raw : sep.kind === 'op' ? sep.op : sep.redirType}'`);
    }

    if (statements.length === 1) return statements[0];
    return { type: 'sequence', statements };
  }

  private parseAndOr(): Stmt {
    let left = this.parsePipeline();
    while (this.peek().kind === 'op') {
      const op = (this.peek() as { kind: 'op'; op: string }).op;
      if (op !== '&&' && op !== '||') break;
      this.next();
      this.skipNewlines();
      const right = this.parsePipeline();
      left = { type: 'logical', left, op, right };
    }
    return left;
  }

  private parsePipeline(): Stmt {
    let negated = false;
    if (this.isWordText(this.peek(), '!')) {
      negated = true;
      this.next();
    }

    const commands: Stmt[] = [this.parseCommand()];
    while (this.peek().kind === 'op' && (this.peek() as { kind: 'op'; op: string }).op === '|') {
      this.next();
      this.skipNewlines();
      commands.push(this.parseCommand());
    }

    if (commands.length === 1 && !negated) return commands[0];
    return { type: 'pipeline', negated, commands };
  }

  private parseCommand(): Stmt {
    const t = this.peek();

    if (t.kind === 'op' && t.op === '(') {
      return this.parseSubshell();
    }

    if (t.kind === 'word') {
      if (t.raw === 'if') return this.parseIf();
      if (t.raw === 'for') return this.parseFor();
      if (t.raw === 'while') return this.parseWhile(false);
      if (t.raw === 'until') return this.parseWhile(true);
      if (t.raw === '{') return this.parseBraceGroup();
      if (t.raw === 'function') return this.parseFunctionKeyword();

      // Check for `name() { ... }`
      const nextTok = this.tokens[this.idx + 1];
      const nextNextTok = this.tokens[this.idx + 2];
      if (
        isValidFuncName(t.raw) &&
        nextTok?.kind === 'op' &&
        nextTok.op === '(' &&
        nextNextTok?.kind === 'op' &&
        nextNextTok.op === ')'
      ) {
        this.next(); // name
        this.next(); // (
        this.next(); // )
        this.skipNewlines();
        const body = this.parseCommand();
        return { type: 'funcdef', name: t.raw, body };
      }
    }

    return this.parseSimpleCommand();
  }

  private parseRedirects(): Redirect[] {
    const redirects: Redirect[] = [];
    while (this.peek().kind === 'redir') {
      const r = this.next() as { kind: 'redir'; redirType: RedirectType };
      if (r.redirType === '2>&1' || r.redirType === '1>&2') {
        redirects.push({ type: r.redirType });
      } else {
        const targetTok = this.peek();
        if (targetTok.kind !== 'word') {
          throw new ParseError('bash: syntax error near unexpected token `newline\'');
        }
        this.next();
        redirects.push({ type: r.redirType, target: targetTok.word });
      }
    }
    return redirects;
  }

  private parseIf(): Stmt {
    this.next(); // consume 'if'
    const branches: { cond: Stmt; body: Stmt }[] = [];
    const firstCond = this.parseCompoundList(['then']);
    if (!this.isWordText(this.peek(), 'then')) {
      throw new ParseError("bash: syntax error: expected `then'");
    }
    this.next();
    const firstBody = this.parseCompoundList(['elif', 'else', 'fi']);
    branches.push({ cond: firstCond, body: firstBody });

    while (this.isWordText(this.peek(), 'elif')) {
      this.next();
      const cond = this.parseCompoundList(['then']);
      if (!this.isWordText(this.peek(), 'then')) {
        throw new ParseError("bash: syntax error: expected `then'");
      }
      this.next();
      const body = this.parseCompoundList(['elif', 'else', 'fi']);
      branches.push({ cond, body });
    }

    let elseBody: Stmt | undefined;
    if (this.isWordText(this.peek(), 'else')) {
      this.next();
      elseBody = this.parseCompoundList(['fi']);
    }

    if (!this.isWordText(this.peek(), 'fi')) {
      throw new ParseError("bash: syntax error: expected `fi'");
    }
    this.next();
    const redirects = this.parseRedirects();
    return { type: 'if', branches, elseBody, redirects };
  }

  private parseFor(): Stmt {
    this.next(); // consume 'for'
    const varTok = this.next();
    if (varTok.kind !== 'word' || !isValidVarName(varTok.raw)) {
      throw new ParseError('bash: syntax error near `for\'');
    }
    const varName = varTok.raw;
    this.skipNewlines();

    let items: Word[] | null = null;
    if (this.isWordText(this.peek(), 'in')) {
      this.next();
      items = [];
      while (this.peek().kind === 'word') {
        const w = this.peek() as { kind: 'word'; word: Word; raw: string };
        if (w.raw === 'do') break;
        this.next();
        items.push(w.word);
      }
    }

    if (this.peek().kind === 'op' && (this.peek() as { kind: 'op'; op: string }).op === ';') {
      this.next();
    }
    this.skipNewlines();

    if (!this.isWordText(this.peek(), 'do')) {
      throw new ParseError("bash: syntax error: expected `do'");
    }
    this.next();
    const body = this.parseCompoundList(['done']);
    if (!this.isWordText(this.peek(), 'done')) {
      throw new ParseError("bash: syntax error: expected `done'");
    }
    this.next();
    const redirects = this.parseRedirects();
    return { type: 'for', varName, items, body, redirects };
  }

  private parseWhile(until: boolean): Stmt {
    this.next(); // consume 'while'/'until'
    const cond = this.parseCompoundList(['do']);
    if (!this.isWordText(this.peek(), 'do')) {
      throw new ParseError("bash: syntax error: expected `do'");
    }
    this.next();
    const body = this.parseCompoundList(['done']);
    if (!this.isWordText(this.peek(), 'done')) {
      throw new ParseError("bash: syntax error: expected `done'");
    }
    this.next();
    const redirects = this.parseRedirects();
    return { type: 'while', until, cond, body, redirects };
  }

  private parseBraceGroup(): Stmt {
    this.next(); // consume '{'
    const body = this.parseCompoundList(['}']);
    if (!this.isWordText(this.peek(), '}')) {
      throw new ParseError("bash: syntax error: expected `}'");
    }
    this.next();
    const redirects = this.parseRedirects();
    return { type: 'group', body, subshell: false, redirects };
  }

  private parseSubshell(): Stmt {
    this.next(); // consume '('
    const body = this.parseCompoundList([], [')']);
    if (!(this.peek().kind === 'op' && (this.peek() as { kind: 'op'; op: string }).op === ')')) {
      throw new ParseError("bash: syntax error: expected `)'");
    }
    this.next();
    const redirects = this.parseRedirects();
    return { type: 'group', body, subshell: true, redirects };
  }

  private parseFunctionKeyword(): Stmt {
    this.next(); // consume 'function'
    const nameTok = this.next();
    if (nameTok.kind !== 'word' || !isValidFuncName(nameTok.raw)) {
      throw new ParseError('bash: syntax error near `function\'');
    }
    if (
      this.peek().kind === 'op' &&
      (this.peek() as { kind: 'op'; op: string }).op === '(' &&
      this.tokens[this.idx + 1]?.kind === 'op' &&
      (this.tokens[this.idx + 1] as { kind: 'op'; op: string }).op === ')'
    ) {
      this.next();
      this.next();
    }
    this.skipNewlines();
    const body = this.parseCommand();
    return { type: 'funcdef', name: nameTok.raw, body };
  }

  private parseSimpleCommand(): Stmt {
    const assignments: Assignment[] = [];
    const words: Word[] = [];
    const redirects: Redirect[] = [];

    while (true) {
      const t = this.peek();
      if (t.kind === 'redir') {
        const rs = this.parseRedirects();
        redirects.push(...rs);
        continue;
      }
      if (t.kind === 'word') {
        if (words.length === 0 && STOP_WORDS.has(t.raw)) {
          break;
        }
        if (words.length === 0) {
          const assign = trySplitAssignment(t.word);
          if (assign) {
            this.next();
            assignments.push(assign);
            continue;
          }
        }
        this.next();
        words.push(t.word);
        continue;
      }
      break;
    }

    if (assignments.length === 0 && words.length === 0 && redirects.length === 0) {
      const t = this.peek();
      const label = t.kind === 'word' ? t.raw : t.kind === 'op' ? t.op : 'newline';
      throw new ParseError(`bash: syntax error near unexpected token \`${label}'`);
    }

    return { type: 'simple', assignments, words, redirects };
  }
}

function isValidVarName(name: string): boolean {
  return /^[a-zA-Z_][a-zA-Z0-9_]*$/.test(name);
}

function isValidFuncName(name: string): boolean {
  return /^[a-zA-Z_][a-zA-Z0-9_-]*$/.test(name);
}

function trySplitAssignment(word: Word): Assignment | null {
  if (word.parts.length === 0) return null;
  const first = word.parts[0];
  if (first.kind !== 'literal' || first.quoted) return null;
  const eqIdx = first.text.indexOf('=');
  if (eqIdx <= 0) return null;
  const name = first.text.slice(0, eqIdx);
  if (!isValidVarName(name)) return null;

  const restFirst = first.text.slice(eqIdx + 1);
  const valParts: WordPart[] = [];
  if (restFirst.length > 0) {
    valParts.push({ kind: 'literal', text: restFirst, quoted: false });
  }
  for (let i = 1; i < word.parts.length; i++) {
    valParts.push(word.parts[i]);
  }
  return { name, value: { parts: valParts } };
}

export function parseShell(input: string): Stmt | null {
  const tokens = new Lexer(input).tokenize();
  const hasContent = tokens.some((t) => t.kind !== 'newline' && t.kind !== 'eof');
  if (!hasContent) return null;
  return new Parser(tokens).parseProgram();
}

/* ------------------------------------------------------------------ */
/* Safe recursive-descent arithmetic evaluator ($(( ... )))            */
/* ------------------------------------------------------------------ */

export function evalArith(
  expr: string,
  getVar: (name: string) => string | undefined,
  setVar: (name: string, val: string) => void
): number {
  let pos = 0;
  const s = expr;

  const skipWs = () => {
    while (pos < s.length && (s[pos] === ' ' || s[pos] === '\t' || s[pos] === '\n')) pos++;
  };

  const peekStr = (target: string): boolean => {
    skipWs();
    return s.startsWith(target, pos);
  };

  const readIdent = (): string => {
    skipWs();
    if (s[pos] === '$') pos++;
    const start = pos;
    while (pos < s.length && isIdentChar(s[pos])) pos++;
    return s.slice(start, pos);
  };

  const getNumVar = (name: string): number => {
    const raw = getVar(name);
    if (!raw) return 0;
    const n = parseInt(raw.trim(), 10);
    return Number.isNaN(n) ? 0 : n;
  };

  const parseAssign = (): number => {
    skipWs();
    const save = pos;
    if (pos < s.length && (isIdentStart(s[pos]) || (s[pos] === '$' && isIdentStart(s[pos + 1] ?? '')))) {
      const name = readIdent();
      skipWs();
      const ops = ['+=', '-=', '*=', '/=', '%=', '='];
      for (const op of ops) {
        if (s.startsWith(op, pos) && !(op === '=' && s.startsWith('==', pos))) {
          pos += op.length;
          const rhs = parseAssign();
          const cur = getNumVar(name);
          let next = rhs;
          if (op === '+=') next = cur + rhs;
          else if (op === '-=') next = cur - rhs;
          else if (op === '*=') next = cur * rhs;
          else if (op === '/=') next = rhs === 0 ? 0 : Math.trunc(cur / rhs);
          else if (op === '%=') next = rhs === 0 ? 0 : cur % rhs;
          setVar(name, String(next));
          return next;
        }
      }
      pos = save;
    }
    return parseOr();
  };

  const parseOr = (): number => {
    let left = parseAnd();
    while (peekStr('||')) {
      pos += 2;
      const right = parseAnd();
      left = left !== 0 || right !== 0 ? 1 : 0;
    }
    return left;
  };

  const parseAnd = (): number => {
    let left = parseEq();
    while (peekStr('&&')) {
      pos += 2;
      const right = parseEq();
      left = left !== 0 && right !== 0 ? 1 : 0;
    }
    return left;
  };

  const parseEq = (): number => {
    let left = parseRel();
    while (true) {
      if (peekStr('==')) {
        pos += 2;
        left = left === parseRel() ? 1 : 0;
      } else if (peekStr('!=')) {
        pos += 2;
        left = left !== parseRel() ? 1 : 0;
      } else {
        break;
      }
    }
    return left;
  };

  const parseRel = (): number => {
    let left = parseAdd();
    while (true) {
      if (peekStr('<=')) {
        pos += 2;
        left = left <= parseAdd() ? 1 : 0;
      } else if (peekStr('>=')) {
        pos += 2;
        left = left >= parseAdd() ? 1 : 0;
      } else if (peekStr('<')) {
        pos += 1;
        left = left < parseAdd() ? 1 : 0;
      } else if (peekStr('>')) {
        pos += 1;
        left = left > parseAdd() ? 1 : 0;
      } else {
        break;
      }
    }
    return left;
  };

  const parseAdd = (): number => {
    let left = parseMul();
    while (true) {
      if (peekStr('+') && !peekStr('++')) {
        pos++;
        left += parseMul();
      } else if (peekStr('-') && !peekStr('--')) {
        pos++;
        left -= parseMul();
      } else {
        break;
      }
    }
    return left;
  };

  const parseMul = (): number => {
    let left = parseUnary();
    while (true) {
      if (peekStr('*')) {
        pos++;
        left *= parseUnary();
      } else if (peekStr('/')) {
        pos++;
        const rhs = parseUnary();
        if (rhs === 0) throw new ParseError('bash: division by 0');
        left = Math.trunc(left / rhs);
      } else if (peekStr('%')) {
        pos++;
        const rhs = parseUnary();
        if (rhs === 0) throw new ParseError('bash: division by 0');
        left = left % rhs;
      } else {
        break;
      }
    }
    return left;
  };

  const parseUnary = (): number => {
    skipWs();
    if (s[pos] === '!' && !s.startsWith('!=', pos)) {
      pos++;
      return parseUnary() === 0 ? 1 : 0;
    }
    if (s[pos] === '-') {
      pos++;
      return -parseUnary();
    }
    if (s[pos] === '+') {
      pos++;
      return parseUnary();
    }
    return parsePrimary();
  };

  const parsePrimary = (): number => {
    skipWs();
    if (s[pos] === '(') {
      pos++;
      const val = parseAssign();
      skipWs();
      if (s[pos] === ')') pos++;
      return val;
    }
    if (pos < s.length && s[pos] >= '0' && s[pos] <= '9') {
      const start = pos;
      while (pos < s.length && ((s[pos] >= '0' && s[pos] <= '9') || s[pos] === 'x' || s[pos] === 'X' || (s[pos] >= 'a' && s[pos] <= 'f') || (s[pos] >= 'A' && s[pos] <= 'F'))) {
        pos++;
      }
      return parseInt(s.slice(start, pos), 0) || 0;
    }
    if (pos < s.length && (isIdentStart(s[pos]) || s[pos] === '$')) {
      const name = readIdent();
      skipWs();
      if (s.startsWith('++', pos)) {
        pos += 2;
        const cur = getNumVar(name);
        setVar(name, String(cur + 1));
        return cur;
      }
      if (s.startsWith('--', pos)) {
        pos += 2;
        const cur = getNumVar(name);
        setVar(name, String(cur - 1));
        return cur;
      }
      return getNumVar(name);
    }
    return 0;
  };

  const trimmed = expr.trim();
  if (trimmed === '') return 0;
  return parseAssign();
}
