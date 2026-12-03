# CLI Engine (`src/engines/cli/`)

Pure TypeScript, synchronous, zero-dependency simulated Linux POSIX shell and virtual filesystem for browser-based Data Engineering Academy exercises.

- **No host access**: no `fs`, no `child_process`, no `eval` / `new Function`, no network calls.
- **Contracts**: implements `CreateShell`, `Shell`, and `GradeCli` from `src/engines/types.ts` and all `CliCheck` variants from `src/content/types.ts`.

---

## Public API (`src/engines/cli/index.ts`)

```ts
export const createShell: CreateShell = (fs, cwd = '/home/learner') => Shell;
export const gradeCli: GradeCli = (ex, shell) => GradeResult;
```

- `shell.exec(line)` parses and executes one or more statements, appends non-empty commands to `shell.history`, appends combined stdout/stderr to `shell.transcript`, and returns `{ output, exitCode }`.
- `shell.cwd` returns the current working directory.
- `shell.snapshot()` returns `Record<string, string | null>` (`content` for files, `null` for directories).
- `shell.complete(partial)` returns sorted **full-line** completion candidates (each candidate completes the full `partial` string, appending `/` for directories and hiding dotfiles unless the typed prefix starts with `.`).

---

## Virtual POSIX Filesystem (`src/engines/cli/fs.ts`)

- Nodes: files, directories, and symbolic links (`ln -s`, max resolution depth 16).
- Permissions: default `umask 022` (`0644` files, `0755` directories), owner/group (`learner:learner` for learner files, `root:root` for system directories), mtimes.
- Seeded base filesystem:
  - `/home/learner` (`learner:learner`, `0755`) with `.bashrc` and `.profile`
  - `/etc` (`hosts`, `hostname` = `de-sandbox`, `os-release` = Ubuntu 24.04 LTS, `passwd`, `group`)
  - `/tmp` (`0777`)
  - `/var/log` (`syslog`, `auth.log` with realistic sample log lines)
  - `/usr/bin` populated with core simulated command stubs
- Exercise `fs` overlay files are seeded relative to `cwd` with mode `0644` (`learner:learner`) so permission exercises (such as `chmod +x script.sh`) work authentically.

---

## Parser & Execution Engine (`parser.ts`, `exec.ts`)

- **Quoting & Escaping**: single quotes `'...'`, double quotes `"..."`, backslash escapes `\x`, line continuations `\\\n`, `#` comments.
- **Expansions**:
  - Tilde `~` and `~/...`
  - Variables `$VAR`, `${VAR}`, `${VAR:-default}`, `${#VAR}`, `$?`, `$#`, `$0`, `$1`..`$9`, `$@`, `$*`, `$$`
  - Command substitution `$(...)` and backticks `` `...` ``
  - Safe integer arithmetic `$((...))` (recursive-descent parser, no `eval`)
  - Pathname globbing (`*`, `?`, `[abc]`, `[!abc]`, `[a-z]`) on unquoted wildcards; preserves literal word when nothing matches
- **Operators & Redirections**: `|`, `&&`, `||`, `;`, `\n`, `!`, `>`, `>>`, `<`, `2>`, `2>>`, `2>&1`, `1>&2`, `&>`, `<<<`.
- **Control Flow & Scripts**:
  - `if` / `elif` / `else` / `fi` with `test` / `[ ... ]`
  - `for ... in ...; do ... done`, `while` / `until`, `break`, `continue`
  - Functions (`fn() { ... }` and `function fn { ... }`) with `return` and positional args (`$1`, `$@`, `$#`)
  - `bash script.sh` / `sh script.sh` / `source script.sh` / `./script.sh` (executable bit enforced for direct `./script.sh` invocation -> `Permission denied`, exit 126)
- **Safety Caps**: loop iteration limit (`10,000` per `exec`), function/script call depth limit (`64`), `rm -rf /` failsafe refusal.
- **Unknown Command**: prints `bash: <cmd>: command not found` with exit code `127` and a Levenshtein-based `Did you mean '<cmd>'?` hint when close.

---

## Supported Commands (`commands/*.ts`, `git.ts`)

| Category | Commands |
|---|---|
| **Filesystem** | `pwd`, `cd` (`-`, `~`), `ls` (`-l -a -A -h -R -1 -t -r -S -d`), `mkdir` (`-p -m`), `rmdir` (`-p`), `touch`, `cp` (`-r -p -v`), `mv` (`-v`), `rm` (`-r -f -d -v`), `ln` (`-s -f`), `chmod` (`-R`, octal & symbolic), `chown` (`-R`), `stat` (`-c`), `file`, `find` (`-name -iname -type -size -mtime -maxdepth -mindepth -not -exec`), `du` (`-h -s -a -d`), `basename`, `dirname` |
| **Text & Streams** | `cat` (`-n -b -E -s`), `echo` (`-n -e -E`), `printf`, `head` (`-n -N -c -q -v`), `tail` (`-n -N -c -f -q -v`), `wc` (`-l -w -c -m -L`), `sort` (`-n -r -u -f -h -k -t`), `uniq` (`-c -d -u -i`), `cut` (`-d -f -c -s`), `tr` (`-d -s -c`), `grep` (`-i -v -n -c -r -E -F -w -o -l -h -H -q -e`), `sed` (`-n -i -e -E`, `s///gip`, addresses, `p`, `d`, `q`), `awk` (`-F -v`, `BEGIN`/`END`, `NR`/`NF`/`FS`/`OFS`, arrays, `if`/`for`/`while`, `print`/`printf`), `tee` (`-a`), `xargs` (`-n -I -d -r`), `seq` (`-w -s`) |
| **System & Shell** | `df`, `free`, `ps`, `top`, `kill`, `whoami`, `id`, `uname`, `hostname`, `date`, `which`, `history`, `clear`, `man`, `help`, `env`, `export`, `unset`, `alias`, `unalias`, `sleep`, `true`, `false`, `test`, `[`, `bash`, `sh`, `source`, `.`, `exit`, `return`, `break`, `continue`, `apt`, `apt-get`, `brew` |
| **Network (Sandboxed)** | `curl` (`-s -i -I -o -O -X -H -d -L`; returns deterministic JSON for `example.com` / `api.example.com` endpoints; all other hosts fail with `network disabled in this sandbox`, exit `6`) |
| **Git (In-Memory `.git/`)** | `git init`, `status`, `add`, `commit`, `log`, `branch`, `checkout`, `switch`, `merge` (fast-forward + 3-way + conflict markers), `diff` (`--staged`, `--name-only`, unified), `restore`, `config`, `.gitignore` support |

---

## Grader (`src/engines/cli/grader.ts`)

`gradeCli(ex, shell)` evaluates all 6 `CliCheck` types without mutating `shell.history` or `shell.transcript`:

- `fileExists` / `fileMissing`
- `fileContains`
- `outputContains` (checks `shell.transcript`)
- `mode` (accepts 9-char `"rwxr-x---"`, 10-char `"-rwxr-x---"`, or octal `"750"` / `"0750"`)
- `cwd`

Returns weighted `score` (`0..1`), `passed` (`checks.every(c => c.passed)`), per-check `message` on failures, and `output: shell.transcript`.
