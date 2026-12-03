import type { CommandHandler } from '../state';
import { cmdGit } from '../git';
import {
  cmdBasename,
  cmdCd,
  cmdChmod,
  cmdChown,
  cmdCp,
  cmdDirname,
  cmdDu,
  cmdFile,
  cmdFind,
  cmdLn,
  cmdLs,
  cmdMkdir,
  cmdMv,
  cmdPwd,
  cmdRm,
  cmdRmdir,
  cmdStat,
  cmdTouch,
} from './fs-cmds';
import {
  cmdAwk,
  cmdCat,
  cmdCut,
  cmdEcho,
  cmdGrep,
  cmdHead,
  cmdPrintf,
  cmdSed,
  cmdSeq,
  cmdSort,
  cmdTail,
  cmdTee,
  cmdTr,
  cmdUniq,
  cmdWc,
  cmdXargs,
} from './text-cmds';
import {
  cmdAlias,
  cmdBash,
  cmdBreak,
  cmdClear,
  cmdContinue,
  cmdCurl,
  cmdDate,
  cmdDf,
  cmdEnv,
  cmdExit,
  cmdExport,
  cmdFalse,
  cmdFree,
  cmdHistory,
  cmdHostname,
  cmdId,
  cmdKill,
  cmdPs,
  cmdReturn,
  cmdSleep,
  cmdSource,
  cmdTop,
  cmdTrue,
  cmdUnalias,
  cmdUnset,
  cmdWhoami,
  cmdUname,
  makeCmdPkgManager,
  makeCmdTest,
  makeCmdWhich,
} from './sys-cmds';

export interface CommandEntry {
  handler: CommandHandler;
  category: 'filesystem' | 'text' | 'system' | 'shell' | 'network' | 'git';
  summary: string;
  usage: string;
  example: string;
}

const REGISTRY: Record<string, CommandEntry> = {
  pwd: { handler: cmdPwd, category: 'filesystem', summary: 'Print name of current/working directory', usage: 'pwd', example: 'pwd' },
  cd: { handler: cmdCd, category: 'filesystem', summary: 'Change the shell working directory', usage: 'cd [DIR | -]', example: 'cd /var/log' },
  ls: { handler: cmdLs, category: 'filesystem', summary: 'List directory contents', usage: 'ls [-laRh1tSr] [FILE...]', example: 'ls -lah' },
  mkdir: { handler: cmdMkdir, category: 'filesystem', summary: 'Create directories', usage: 'mkdir [-p] [-m MODE] DIR...', example: 'mkdir -p data/raw' },
  rmdir: { handler: cmdRmdir, category: 'filesystem', summary: 'Remove empty directories', usage: 'rmdir [-p] DIR...', example: 'rmdir empty_dir' },
  touch: { handler: cmdTouch, category: 'filesystem', summary: 'Create empty files or update timestamps', usage: 'touch FILE...', example: 'touch pipeline.py' },
  cp: { handler: cmdCp, category: 'filesystem', summary: 'Copy files and directories', usage: 'cp [-r] SOURCE... DEST', example: 'cp -r src/ backup/' },
  mv: { handler: cmdMv, category: 'filesystem', summary: 'Move or rename files and directories', usage: 'mv SOURCE... DEST', example: 'mv raw.csv clean.csv' },
  rm: { handler: cmdRm, category: 'filesystem', summary: 'Remove files or directories', usage: 'rm [-rf] FILE...', example: 'rm -rf build/' },
  ln: { handler: cmdLn, category: 'filesystem', summary: 'Make links between files', usage: 'ln [-s] TARGET LINK_NAME', example: 'ln -s current.log latest.log' },
  chmod: { handler: cmdChmod, category: 'filesystem', summary: 'Change file mode bits', usage: 'chmod [-R] MODE FILE...', example: 'chmod +x run.sh' },
  chown: { handler: cmdChown, category: 'filesystem', summary: 'Change file owner and group', usage: 'chown [-R] OWNER[:GROUP] FILE...', example: 'chown learner:learner data.csv' },
  stat: { handler: cmdStat, category: 'filesystem', summary: 'Display file or filesystem status', usage: 'stat [-c FORMAT] FILE...', example: 'stat script.sh' },
  file: { handler: cmdFile, category: 'filesystem', summary: 'Determine file type', usage: 'file FILE...', example: 'file run.sh' },
  find: { handler: cmdFind, category: 'filesystem', summary: 'Search for files in a directory hierarchy', usage: 'find [PATH...] [-name PAT] [-type f|d] [-size N]', example: 'find . -name "*.log" -type f' },
  du: { handler: cmdDu, category: 'filesystem', summary: 'Estimate file space usage', usage: 'du [-hs] [FILE...]', example: 'du -sh *' },
  basename: { handler: cmdBasename, category: 'filesystem', summary: 'Strip directory and suffix from filenames', usage: 'basename PATH [SUFFIX]', example: 'basename /var/log/syslog' },
  dirname: { handler: cmdDirname, category: 'filesystem', summary: 'Strip last component from file name', usage: 'dirname PATH', example: 'dirname /var/log/syslog' },

  cat: { handler: cmdCat, category: 'text', summary: 'Concatenate files and print on stdout', usage: 'cat [-nbEs] [FILE...]', example: 'cat -n access.log' },
  echo: { handler: cmdEcho, category: 'text', summary: 'Display a line of text', usage: 'echo [-ne] [STRING...]', example: 'echo "hello"' },
  printf: { handler: cmdPrintf, category: 'text', summary: 'Format and print data', usage: 'printf FORMAT [ARGS...]', example: 'printf "%s: %d\\n" rows 42' },
  head: { handler: cmdHead, category: 'text', summary: 'Output the first part of files', usage: 'head [-n N | -N] [FILE...]', example: 'head -n 5 data.csv' },
  tail: { handler: cmdTail, category: 'text', summary: 'Output the last part of files', usage: 'tail [-n N | -N | -f] [FILE...]', example: 'tail -n 20 /var/log/syslog' },
  wc: { handler: cmdWc, category: 'text', summary: 'Print newline, word, and byte counts', usage: 'wc [-lwc] [FILE...]', example: 'wc -l access.log' },
  sort: { handler: cmdSort, category: 'text', summary: 'Sort lines of text files', usage: 'sort [-nruf] [-k POS] [-t SEP] [FILE...]', example: 'sort -rn counts.txt' },
  uniq: { handler: cmdUniq, category: 'text', summary: 'Report or omit repeated lines', usage: 'uniq [-cdui] [INPUT [OUTPUT]]', example: 'sort ips.txt | uniq -c' },
  cut: { handler: cmdCut, category: 'text', summary: 'Remove sections from each line of files', usage: 'cut -d DELIM -f LIST [FILE...]', example: 'cut -d, -f1,3 users.csv' },
  tr: { handler: cmdTr, category: 'text', summary: 'Translate or delete characters', usage: 'tr [-dsc] SET1 [SET2]', example: 'tr "a-z" "A-Z"' },
  grep: { handler: cmdGrep, category: 'text', summary: 'Print lines that match patterns', usage: 'grep [-ivncrEwo] PATTERN [FILE...]', example: 'grep -in "error" app.log' },
  sed: { handler: cmdSed, category: 'text', summary: 'Stream editor for filtering and transforming text', usage: 'sed [-niE] [-e SCRIPT] [SCRIPT] [FILE...]', example: 'sed "s/foo/bar/g" file.txt' },
  awk: { handler: cmdAwk, category: 'text', summary: 'Pattern scanning and processing language', usage: 'awk [-F SEP] [-v var=val] PROGRAM [FILE...]', example: 'awk -F, "{sum += $2} END {print sum}" sales.csv' },
  tee: { handler: cmdTee, category: 'text', summary: 'Read from stdin and write to stdout and files', usage: 'tee [-a] FILE...', example: 'echo ok | tee status.txt' },
  xargs: { handler: cmdXargs, category: 'text', summary: 'Build and execute command lines from stdin', usage: 'xargs [-n N] [-I REPL] [CMD [ARGS...]]', example: 'cat files.txt | xargs rm' },
  seq: { handler: cmdSeq, category: 'text', summary: 'Print a sequence of numbers', usage: 'seq [-w] [-s SEP] [FIRST [INCR]] LAST', example: 'seq 1 5' },

  df: { handler: cmdDf, category: 'system', summary: 'Report file system space usage', usage: 'df [-h]', example: 'df -h' },
  free: { handler: cmdFree, category: 'system', summary: 'Display amount of free and used memory', usage: 'free [-hm]', example: 'free -h' },
  ps: { handler: cmdPs, category: 'system', summary: 'Report a snapshot of current processes', usage: 'ps [aux | -ef]', example: 'ps aux' },
  top: { handler: cmdTop, category: 'system', summary: 'Display Linux processes (snapshot)', usage: 'top', example: 'top' },
  kill: { handler: cmdKill, category: 'system', summary: 'Send a signal to a process', usage: 'kill [-9 | -15] PID...', example: 'kill 890' },
  whoami: { handler: cmdWhoami, category: 'system', summary: 'Print effective user name', usage: 'whoami', example: 'whoami' },
  id: { handler: cmdId, category: 'system', summary: 'Print real and effective user and group IDs', usage: 'id [-ugn]', example: 'id' },
  uname: { handler: cmdUname, category: 'system', summary: 'Print system information', usage: 'uname [-asnrm]', example: 'uname -a' },
  hostname: { handler: cmdHostname, category: 'system', summary: 'Show system host name', usage: 'hostname', example: 'hostname' },
  date: { handler: cmdDate, category: 'system', summary: 'Print the system date and time', usage: 'date [-u] [+FORMAT]', example: 'date +%F' },
  history: { handler: cmdHistory, category: 'system', summary: 'Display or clear command history', usage: 'history [-c | N]', example: 'history 10' },
  clear: { handler: cmdClear, category: 'system', summary: 'Clear the terminal screen', usage: 'clear', example: 'clear' },
  sleep: { handler: cmdSleep, category: 'system', summary: 'Delay for a specified time (instant in sandbox)', usage: 'sleep NUMBER', example: 'sleep 1' },
  apt: { handler: makeCmdPkgManager('apt'), category: 'system', summary: 'Simulated Debian/Ubuntu package manager', usage: 'apt <update|install|remove|search|list> [PKG...]', example: 'apt install -y jq' },
  'apt-get': { handler: makeCmdPkgManager('apt-get'), category: 'system', summary: 'Simulated APT package utility', usage: 'apt-get <update|install|remove> [PKG...]', example: 'apt-get install jq' },
  brew: { handler: makeCmdPkgManager('brew'), category: 'system', summary: 'Simulated Homebrew package manager', usage: 'brew <install|uninstall|search|list> [PKG...]', example: 'brew install duckdb' },

  env: { handler: cmdEnv, category: 'shell', summary: 'Display or modify environment for a command', usage: 'env [NAME=VALUE...] [COMMAND]', example: 'env' },
  export: { handler: cmdExport, category: 'shell', summary: 'Set export attribute for shell variables', usage: 'export [NAME[=VALUE]...]', example: 'export ENV=prod' },
  unset: { handler: cmdUnset, category: 'shell', summary: 'Unset values of shell variables and functions', usage: 'unset NAME...', example: 'unset TEMP_VAR' },
  alias: { handler: cmdAlias, category: 'shell', summary: 'Define or display aliases', usage: 'alias [NAME[=VALUE]...]', example: 'alias ll="ls -la"' },
  unalias: { handler: cmdUnalias, category: 'shell', summary: 'Remove alias definitions', usage: 'unalias [-a] NAME...', example: 'unalias ll' },
  true: { handler: cmdTrue, category: 'shell', summary: 'Return a successful exit status (0)', usage: 'true', example: 'true' },
  false: { handler: cmdFalse, category: 'shell', summary: 'Return an unsuccessful exit status (1)', usage: 'false', example: 'false' },
  test: { handler: makeCmdTest(false), category: 'shell', summary: 'Evaluate conditional expressions', usage: 'test EXPRESSION', example: 'test -f data.csv' },
  '[': { handler: makeCmdTest(true), category: 'shell', summary: 'Evaluate conditional expressions', usage: '[ EXPRESSION ]', example: '[ -d logs ]' },
  bash: { handler: cmdBash, category: 'shell', summary: 'Execute shell script or command string', usage: 'bash [-c CMD | SCRIPT [ARGS...]]', example: 'bash pipeline.sh arg1' },
  sh: { handler: cmdBash, category: 'shell', summary: 'Execute POSIX shell script', usage: 'sh [-c CMD | SCRIPT [ARGS...]]', example: 'sh setup.sh' },
  source: { handler: cmdSource, category: 'shell', summary: 'Execute commands from a file in current shell', usage: 'source FILE [ARGS...]', example: 'source .env' },
  '.': { handler: cmdSource, category: 'shell', summary: 'Execute commands from a file in current shell', usage: '. FILE [ARGS...]', example: '. ./env.sh' },
  exit: { handler: cmdExit, category: 'shell', summary: 'Exit the shell with a status code', usage: 'exit [N]', example: 'exit 0' },
  return: { handler: cmdReturn, category: 'shell', summary: 'Return from a shell function', usage: 'return [N]', example: 'return 0' },
  break: { handler: cmdBreak, category: 'shell', summary: 'Exit from a for or while loop', usage: 'break [N]', example: 'break' },
  continue: { handler: cmdContinue, category: 'shell', summary: 'Resume the next iteration of a loop', usage: 'continue [N]', example: 'continue' },

  curl: { handler: cmdCurl, category: 'network', summary: 'Simulated HTTP client (sandboxed to example.com)', usage: 'curl [-siIo] URL', example: 'curl -s https://api.example.com/api/orders' },
  git: { handler: cmdGit, category: 'git', summary: 'Simulated Git version control system', usage: 'git <subcommand> [ARGS...]', example: 'git status' },
};

REGISTRY['which'] = {
  handler: makeCmdWhich((name) => Object.prototype.hasOwnProperty.call(REGISTRY, name)),
  category: 'system',
  summary: 'Locate a command',
  usage: 'which COMMAND...',
  example: 'which grep',
};

REGISTRY['help'] = {
  handler: (args, ctx) => {
    if (args[0]) {
      return REGISTRY['man'].handler([args[0]], ctx);
    }
    const groups: Record<string, string[]> = {};
    for (const [name, entry] of Object.entries(REGISTRY)) {
      if (!groups[entry.category]) groups[entry.category] = [];
      groups[entry.category].push(name);
    }
    ctx.stdout('Simulated Linux Shell — available commands (use `man <cmd>` for details):\n');
    for (const cat of ['filesystem', 'text', 'system', 'shell', 'network', 'git']) {
      const list = (groups[cat] ?? []).sort().join(', ');
      if (list) ctx.stdout(`  ${cat.padEnd(11, ' ')}: ${list}\n`);
    }
    return 0;
  },
  category: 'shell',
  summary: 'Display information about builtin and simulated commands',
  usage: 'help [COMMAND]',
  example: 'help grep',
};

REGISTRY['man'] = {
  handler: (args, ctx) => {
    if (args.length === 0) {
      ctx.stderr('What manual page do you want?\nFor example, try \'man ls\'.\n');
      return 1;
    }
    const name = args[0];
    const entry = REGISTRY[name];
    if (!entry) {
      ctx.stderr(`No manual entry for ${name}\n`);
      return 16;
    }
    ctx.stdout(
      [
        `NAME`,
        `       ${name} - ${entry.summary}`,
        ``,
        `SYNOPSIS`,
        `       ${entry.usage}`,
        ``,
        `EXAMPLE`,
        `       ${entry.example}`,
      ].join('\n') + '\n'
    );
    return 0;
  },
  category: 'shell',
  summary: 'Display manual page for a command',
  usage: 'man COMMAND',
  example: 'man sort',
};

export function getCommandEntry(name: string): CommandEntry | undefined {
  return REGISTRY[name];
}

export function listCommandNames(): string[] {
  return Object.keys(REGISTRY).sort();
}

function levenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  const dp: number[][] = Array.from({ length: m + 1 }, () => new Array<number>(n + 1).fill(0));
  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
    }
  }
  return dp[m][n];
}

export function findClosestCommand(name: string, extraNames: string[] = []): string | null {
  const all = [...Object.keys(REGISTRY), ...extraNames];
  const maxDist = name.length <= 3 ? 1 : 2;
  let best: string | null = null;
  let bestDist = Infinity;

  for (const cand of all) {
    if (cand === name) continue;
    const d = levenshtein(name, cand);
    if (d <= maxDist && d < bestDist) {
      bestDist = d;
      best = cand;
    }
  }
  return best;
}
