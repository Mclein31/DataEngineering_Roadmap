/**
 * Lightweight syntax highlighting for lesson code blocks (sql, python, bash, json, yaml, js/ts).
 * One pass, regex rules tried in order at each position; output is escaped HTML with
 * `tok-*` spans styled from tokens.css. No dependency, ~3 KB.
 */

export function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

type TokClass = 'k' | 's' | 'n' | 'c' | 'f' | 'p' | 'v' | 'b';
interface Rule {
  re: RegExp; // must be sticky (y)
  cls: TokClass | null; // null = plain text
}

const words = (list: string) => new Set(list.split(/\s+/).filter(Boolean));

const SQL_KEYWORDS = words(`
select from where and or not in is null as on join inner left right full outer cross natural using group by order
having limit offset distinct union all intersect except insert into values update set delete create table view index
unique primary key foreign references drop alter add column constraint default check if exists case when then else end
with recursive over partition rows range between unbounded preceding following current row asc desc nulls first last
begin commit rollback transaction savepoint grant revoke cascade restrict returning lateral filter within window
materialized explain analyze vacuum truncate schema sequence serial bigserial integer int bigint smallint numeric
decimal real double precision text varchar char boolean bool date time timestamp timestamptz interval json jsonb uuid
true false like ilike similar escape any some cast coalesce nullif greatest least extract do nothing conflict upsert
temporary temp replace function returns language trigger for each execute procedure copy merge matched qualify
`);
const PY_KEYWORDS = words(`
False None True and as assert async await break class continue def del elif else except finally for from global if
import in is lambda nonlocal not or pass raise return try while with yield match case self
`);
const PY_BUILTINS = words(`
print len range list dict set tuple str int float bool open sorted enumerate zip map filter sum min max abs any all
isinstance type super round input iter next reversed
`);
const SH_KEYWORDS = words(`
if then else elif fi for while until do done case esac in function return export local readonly set unset source exit
`);
const SH_COMMANDS = words(`
ls cd pwd mkdir rmdir touch cat echo cp mv rm chmod chown grep egrep head tail wc sort uniq cut find xargs sed awk tr
tee less more git docker docker-compose kubectl python python3 pip uv psql duckdb curl wget tar gzip gunzip zip unzip
brew apt sudo ssh scp export env which man diff ps kill top df du ln date sleep make terraform aws gcloud jq dbt
airflow spark-submit kafka-topics
`);
const JS_KEYWORDS = words(`
const let var function return if else for while do break continue switch case default new class extends import export
from async await try catch finally throw typeof instanceof in of interface type enum implements this null undefined
true false
`);

function scan(code: string, rules: Rule[], classify?: (word: string, rest: string) => TokClass | null): string {
  let out = '';
  let i = 0;
  let plain = '';
  const flush = () => {
    if (plain) {
      out += escapeHtml(plain);
      plain = '';
    }
  };
  outer: while (i < code.length) {
    for (const r of rules) {
      r.re.lastIndex = i;
      const m = r.re.exec(code);
      if (m && m[0].length > 0) {
        let cls = r.cls;
        if (cls === 'v' && classify) cls = classify(m[0], code.slice(i + m[0].length));
        if (cls) {
          flush();
          out += `<span class="tok-${cls}">${escapeHtml(m[0])}</span>`;
        } else {
          plain += m[0];
        }
        i += m[0].length;
        continue outer;
      }
    }
    plain += code[i];
    i++;
  }
  flush();
  return out;
}

const NUM: Rule = { re: /\b\d+(?:\.\d+)?(?:e[+-]?\d+)?\b/iy, cls: 'n' };
const WORD: Rule = { re: /[A-Za-z_][A-Za-z0-9_]*/y, cls: 'v' };
const PUNCT: Rule = { re: /[()[\]{},;.:=<>+\-*/%|&!~^]+/y, cls: 'p' };
const SPACE: Rule = { re: /\s+/y, cls: null };

function sql(code: string): string {
  return scan(
    code,
    [
      SPACE,
      { re: /--[^\n]*/y, cls: 'c' },
      { re: /\/\*[\s\S]*?(?:\*\/|$)/y, cls: 'c' },
      { re: /'(?:[^']|'')*'?/y, cls: 's' },
      { re: /"(?:[^"]|"")*"?/y, cls: null },
      NUM,
      WORD,
      PUNCT,
    ],
    (w, rest) => (SQL_KEYWORDS.has(w.toLowerCase()) ? 'k' : /^\s*\(/.test(rest) ? 'f' : null),
  );
}

function python(code: string): string {
  return scan(
    code,
    [
      SPACE,
      { re: /#[^\n]*/y, cls: 'c' },
      { re: /[rbfRBF]{0,2}("""[\s\S]*?(?:"""|$)|'''[\s\S]*?(?:'''|$))/y, cls: 's' },
      { re: /[rbfRBF]{0,2}("(?:\\.|[^"\\\n])*"?|'(?:\\.|[^'\\\n])*'?)/y, cls: 's' },
      { re: /@[A-Za-z_][\w.]*/y, cls: 'f' },
      NUM,
      WORD,
      PUNCT,
    ],
    (w, rest) => (PY_KEYWORDS.has(w) ? 'k' : PY_BUILTINS.has(w) || /^\(/.test(rest) ? 'f' : null),
  );
}

function bash(code: string): string {
  return scan(
    code,
    [
      { re: /[ \t]+/y, cls: null },
      { re: /\n/y, cls: null },
      { re: /#[^\n]*/y, cls: 'c' },
      { re: /"(?:\\.|[^"\\])*"?|'[^']*'?/y, cls: 's' },
      { re: /\$\{?[A-Za-z_][A-Za-z0-9_]*\}?|\$[0-9?#@*$!]/y, cls: 'b' },
      { re: /(?<=^|\s)--?[A-Za-z0-9][\w-]*/y, cls: 'n' },
      { re: /[A-Za-z_][\w.-]*/y, cls: 'v' },
      { re: /[|&;<>()]+/y, cls: 'p' },
    ],
    (w) => (SH_KEYWORDS.has(w) ? 'k' : SH_COMMANDS.has(w) ? 'f' : null),
  );
}

function json(code: string): string {
  return scan(code, [
    SPACE,
    { re: /"(?:\\.|[^"\\])*"(?=\s*:)/y, cls: 'f' },
    { re: /"(?:\\.|[^"\\])*"?/y, cls: 's' },
    { re: /-?\b\d+(?:\.\d+)?(?:e[+-]?\d+)?\b/iy, cls: 'n' },
    { re: /\b(?:true|false|null)\b/y, cls: 'k' },
    PUNCT,
  ]);
}

function yaml(code: string): string {
  return scan(code, [
    { re: /[ \t]+|\n/y, cls: null },
    { re: /#[^\n]*/y, cls: 'c' },
    { re: /[A-Za-z_][\w.-]*(?=\s*:(?:\s|$))/y, cls: 'f' },
    { re: /"(?:\\.|[^"\\])*"?|'[^']*'?/y, cls: 's' },
    { re: /\b(?:true|false|null|yes|no)\b/y, cls: 'k' },
    NUM,
    { re: /[A-Za-z_][\w.-]*/y, cls: null },
    { re: /[:\-[\]{},|>&*!]+/y, cls: 'p' },
  ]);
}

function js(code: string): string {
  return scan(
    code,
    [
      SPACE,
      { re: /\/\/[^\n]*/y, cls: 'c' },
      { re: /\/\*[\s\S]*?(?:\*\/|$)/y, cls: 'c' },
      { re: /`(?:\\.|[^`\\])*`?|"(?:\\.|[^"\\\n])*"?|'(?:\\.|[^'\\\n])*'?/y, cls: 's' },
      NUM,
      WORD,
      PUNCT,
    ],
    (w, rest) => (JS_KEYWORDS.has(w) ? 'k' : /^\(/.test(rest) ? 'f' : null),
  );
}

const LANGS: Record<string, (code: string) => string> = {
  sql,
  postgres: sql,
  postgresql: sql,
  psql: sql,
  python: python,
  py: python,
  bash,
  sh: bash,
  shell: bash,
  zsh: bash,
  console: bash,
  terminal: bash,
  json,
  yaml,
  yml: yaml,
  js,
  javascript: js,
  ts: js,
  typescript: js,
};

/** Highlight `code` as `lang`; unknown languages are escaped and returned as plain text. */
export function highlight(code: string, lang?: string): string {
  const fn = lang ? LANGS[lang.toLowerCase()] : undefined;
  return fn ? fn(code) : escapeHtml(code);
}

/** Display label for a fence language. */
export function languageLabel(lang?: string): string {
  if (!lang) return 'Text';
  const l = lang.toLowerCase();
  const map: Record<string, string> = {
    sql: 'SQL',
    postgres: 'SQL',
    postgresql: 'SQL',
    psql: 'psql',
    python: 'Python',
    py: 'Python',
    bash: 'Bash',
    sh: 'Shell',
    shell: 'Shell',
    zsh: 'zsh',
    console: 'Terminal',
    terminal: 'Terminal',
    json: 'JSON',
    yaml: 'YAML',
    yml: 'YAML',
    js: 'JavaScript',
    javascript: 'JavaScript',
    ts: 'TypeScript',
    typescript: 'TypeScript',
    text: 'Text',
    txt: 'Text',
    csv: 'CSV',
    dockerfile: 'Dockerfile',
    toml: 'TOML',
    ini: 'INI',
    hcl: 'HCL',
    terraform: 'HCL',
  };
  return map[l] ?? lang;
}
