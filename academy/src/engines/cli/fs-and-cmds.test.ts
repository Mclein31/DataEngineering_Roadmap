import { afterEach, describe, expect, it, vi } from 'vitest';
import { createShell } from './index';

describe('CLI filesystem, permissions, system commands, and completion', () => {
  it('seeds realistic POSIX directories and files and supports snapshot()', () => {
    const sh = createShell({ 'data/hello.txt': 'world\n' });
    expect(sh.cwd).toBe('/home/learner');

    const hosts = sh.exec('cat /etc/hosts');
    expect(hosts.exitCode).toBe(0);
    expect(hosts.output).toContain('127.0.0.1');

    const syslog = sh.exec('cat /var/log/syslog');
    expect(syslog.exitCode).toBe(0);
    expect(syslog.output).toContain('orders.parquet');

    const snap = sh.snapshot();
    expect(snap['/home/learner/data']).toBeNull();
    expect(snap['/home/learner/data/hello.txt']).toBe('world\n');
    expect(snap['/etc/hostname']).toBe('de-sandbox\n');
    expect(snap['/tmp']).toBeNull();
  });

  it('supports pwd, cd, cd -, cd ~, and custom initial cwd', () => {
    const sh = createShell({ 'notes.md': '# Notes\n' }, '/home/learner/workspace');
    expect(sh.cwd).toBe('/home/learner/workspace');
    expect(sh.exec('pwd').output).toBe('/home/learner/workspace\n');

    expect(sh.exec('cd /var/log').exitCode).toBe(0);
    expect(sh.cwd).toBe('/var/log');

    const back = sh.exec('cd -');
    expect(back.exitCode).toBe(0);
    expect(back.output).toBe('/home/learner/workspace\n');
    expect(sh.cwd).toBe('/home/learner/workspace');

    expect(sh.exec('cd ~').exitCode).toBe(0);
    expect(sh.cwd).toBe('/home/learner');

    const bad = sh.exec('cd /nonexistent');
    expect(bad.exitCode).toBe(1);
    expect(bad.output).toContain('No such file or directory');
  });

  it('supports ls with -l, -a, -h, -R flags', () => {
    const sh = createShell({
      '.hidden': 'secret\n',
      'a.txt': '12345\n',
      'sub/b.txt': 'hello\n',
    });

    const plain = sh.exec('ls');
    expect(plain.exitCode).toBe(0);
    expect(plain.output).toContain('a.txt');
    expect(plain.output).toContain('sub');
    expect(plain.output).not.toContain('.hidden');

    const allLong = sh.exec('ls -lah');
    expect(allLong.exitCode).toBe(0);
    expect(allLong.output).toContain('.hidden');
    expect(allLong.output).toContain('-rw-r--r--');
    expect(allLong.output).toContain('drwxr-xr-x');
    expect(allLong.output).toContain('learner');

    const rec = sh.exec('ls -R');
    expect(rec.exitCode).toBe(0);
    expect(rec.output).toContain('sub:');
    expect(rec.output).toContain('b.txt');
  });

  it('supports mkdir -p, rmdir, touch, cp -r, mv, rm -rf, ln -s, basename, dirname', () => {
    const sh = createShell({});
    expect(sh.exec('mkdir -p proj/src/utils').exitCode).toBe(0);
    expect(sh.exec('touch proj/src/app.py').exitCode).toBe(0);
    expect(sh.exec('cp -r proj proj_bak').exitCode).toBe(0);
    expect(sh.snapshot()['/home/learner/proj_bak/src/app.py']).toBe('');

    expect(sh.exec('mv proj_bak/src/app.py proj_bak/src/main.py').exitCode).toBe(0);
    expect(sh.snapshot()['/home/learner/proj_bak/src/app.py']).toBeUndefined();
    expect(sh.snapshot()['/home/learner/proj_bak/src/main.py']).toBe('');

    expect(sh.exec('ln -s proj/src/app.py latest.py').exitCode).toBe(0);
    expect(sh.exec('ls -l latest.py').output).toContain('latest.py -> proj/src/app.py');

    expect(sh.exec('mkdir empty_dir && rmdir empty_dir').exitCode).toBe(0);
    expect(sh.snapshot()['/home/learner/empty_dir']).toBeUndefined();

    // Refuse deleting directory without -r
    const rmDirErr = sh.exec('rm proj_bak');
    expect(rmDirErr.exitCode).toBe(1);
    expect(rmDirErr.output).toContain('Is a directory');

    expect(sh.exec('rm -rf proj_bak').exitCode).toBe(0);
    expect(sh.snapshot()['/home/learner/proj_bak']).toBeUndefined();

    expect(sh.exec('basename /var/log/syslog .log').output).toBe('syslog\n');
    expect(sh.exec('dirname /var/log/syslog').output).toBe('/var/log\n');
  });

  it('refuses rm -rf / safely', () => {
    const sh = createShell({ 'keep.txt': 'safe\n' });
    const res = sh.exec('rm -rf /');
    expect(res.exitCode).toBe(1);
    expect(res.output).toContain('dangerous to operate recursively');
    expect(sh.snapshot()['/home/learner/keep.txt']).toBe('safe\n');
    expect(sh.snapshot()['/etc/hosts']).toBeDefined();
  });

  it('enforces POSIX permissions with chmod (octal & symbolic), chown, stat, and file', () => {
    const sh = createShell({ 'run.sh': '#!/bin/bash\necho ok\n', 'cfg.json': '{"a":1}\n' });

    const st0 = sh.exec('stat -c %A run.sh');
    expect(st0.output).toBe('-rw-r--r--\n');

    expect(sh.exec('chmod 750 run.sh').exitCode).toBe(0);
    expect(sh.exec('stat -c %A run.sh').output).toBe('-rwxr-x---\n');

    expect(sh.exec('chmod g-x,o+r run.sh').exitCode).toBe(0);
    expect(sh.exec('stat -c %A run.sh').output).toBe('-rwxr--r--\n');

    expect(sh.exec('chmod u-r cfg.json').exitCode).toBe(0);
    const readDenied = sh.exec('cat cfg.json');
    expect(readDenied.exitCode).toBe(1);
    expect(readDenied.output).toContain('Permission denied');

    expect(sh.exec('chmod u+r cfg.json').exitCode).toBe(0);
    expect(sh.exec('chown root:sudo cfg.json').exitCode).toBe(0);
    expect(sh.exec('stat cfg.json').output).toContain('root');

    expect(sh.exec('file run.sh').output).toContain('Bourne-Again shell script');
    expect(sh.exec('file cfg.json').output).toContain('JSON text data');
  });

  it('supports globbing (*, ?, [abc], dotfiles, and literal fallback)', () => {
    const sh = createShell({
      'a1.csv': '1',
      'a2.csv': '2',
      'b1.csv': '3',
      'log.txt': '4',
      '.env': 'SECRET=1',
    });

    expect(sh.exec('echo a*.csv').output).toBe('a1.csv a2.csv\n');
    expect(sh.exec('echo ?1.csv').output).toBe('a1.csv b1.csv\n');
    expect(sh.exec('echo [ab]1.csv').output).toBe('a1.csv b1.csv\n');
    expect(sh.exec('echo *.parquet').output).toBe('*.parquet\n');
    expect(sh.exec('echo "a*.csv"').output).toBe('a*.csv\n');
    expect(sh.exec('echo .*').output).toContain('.env');
  });

  it('supports find (-name, -type, -size, -mtime) and du', () => {
    const sh = createShell({
      'logs/app.log': 'line\n'.repeat(200),
      'logs/tiny.log': 'ok\n',
      'src/main.py': 'print(1)\n',
    });

    const fLogs = sh.exec('find . -name "*.log" -type f');
    expect(fLogs.exitCode).toBe(0);
    expect(fLogs.output).toContain('./logs/app.log');
    expect(fLogs.output).toContain('./logs/tiny.log');
    expect(fLogs.output).not.toContain('main.py');

    const fBig = sh.exec('find . -type f -size +500c');
    expect(fBig.output).toBe('./logs/app.log\n');

    const fRecent = sh.exec('find logs -type f -mtime -2');
    expect(fRecent.output).toContain('logs/app.log');

    const duRes = sh.exec('du -sh logs');
    expect(duRes.exitCode).toBe(0);
    expect(duRes.output).toContain('logs');
  });

  it('supports system info, processes, kill, history, man/help, apt/brew, curl, and unknown command hints', () => {
    const sh = createShell({});
    expect(sh.exec('whoami').output).toBe('learner\n');
    expect(sh.exec('id').output).toContain('uid=1000(learner)');
    expect(sh.exec('uname -a').output).toContain('Linux de-sandbox');
    expect(sh.exec('hostname').output).toBe('de-sandbox\n');
    expect(sh.exec('date +%Y').output.trim()).toMatch(/^\d{4}$/);
    expect(sh.exec('df -h').output).toContain('/dev/vda1');
    expect(sh.exec('free -h').output).toContain('Mem:');
    expect(sh.exec('ps aux').output).toContain('python3 -m http.server');
    expect(sh.exec('top').output).toContain('Tasks:');

    expect(sh.exec('kill 890').exitCode).toBe(0);
    expect(sh.exec('ps aux').output).not.toContain('python3 -m http.server');
    expect(sh.exec('kill 99999').exitCode).toBe(1);

    expect(sh.exec('which grep').output).toBe('/usr/bin/grep\n');
    expect(sh.exec('man grep').output).toContain('SYNOPSIS');
    expect(sh.exec('help').output).toContain('filesystem');
    expect(sh.exec('sleep 2 && true').exitCode).toBe(0);
    expect(sh.exec('false').exitCode).toBe(1);

    // Simulated apt / brew
    const aptRes = sh.exec('apt install -y jq');
    expect(aptRes.exitCode).toBe(0);
    expect(aptRes.output).toContain('Setting up jq');
    expect(sh.exec('which jq').output).toBe('/usr/bin/jq\n');

    const brewRes = sh.exec('brew install duckdb');
    expect(brewRes.exitCode).toBe(0);
    expect(brewRes.output).toContain('duckdb');

    // Simulated curl
    const curlOk = sh.exec('curl -s https://api.example.com/api/orders');
    expect(curlOk.exitCode).toBe(0);
    expect(curlOk.output).toContain('"orders"');

    const curlBlocked = sh.exec('curl https://google.com');
    expect(curlBlocked.exitCode).toBe(6);
    expect(curlBlocked.output).toContain('network disabled in this sandbox');

    // Unknown command with suggestion
    const typo = sh.exec('grpe foo bar');
    expect(typo.exitCode).toBe(127);
    expect(typo.output).toContain('command not found');
    expect(typo.output).toContain("Did you mean 'grep'");

    expect(sh.exec('history').output).toContain('whoami');
    expect(sh.exec('clear').output).toContain('\x1b[2J');
  });

  it('provides full-line tab completion for commands and paths', () => {
    const sh = createShell({
      'orders.csv': 'a\n',
      'orders_2026.parquet': 'b\n',
      'scripts/etl.sh': 'echo hi\n',
    });

    const cmdComp = sh.complete('gr');
    expect(cmdComp).toEqual(['grep']);

    const pipeCmdComp = sh.complete('cat orders.csv | un');
    expect(pipeCmdComp).toEqual([
      'cat orders.csv | unalias',
      'cat orders.csv | uname',
      'cat orders.csv | uniq',
      'cat orders.csv | unset',
    ]);

    const pathComp = sh.complete('cat ord');
    expect(pathComp).toEqual(['cat orders.csv', 'cat orders_2026.parquet']);

    const dirComp = sh.complete('cd scr');
    expect(dirComp).toEqual(['cd scripts/']);

    const subPathComp = sh.complete('bash scripts/');
    expect(subPathComp).toEqual(['bash scripts/etl.sh']);
  });
});

describe('file times', () => {
  afterEach(() => vi.useRealTimers());

  it('new and modified files get the current time; seeded files keep their fixed time', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(Date.UTC(2027, 2, 9, 14, 7, 30)));
    const sh = createShell({ 'seed.txt': 'x\n' });
    sh.exec('touch fresh.txt');
    sh.exec('echo hi > seed.txt');
    const out = sh.exec('ls -l').output;
    expect(out).toMatch(/fresh\.txt/);
    expect(out.split('\n').find((l) => l.endsWith('fresh.txt'))).toContain('Mar  9 14:07');
    expect(out.split('\n').find((l) => l.endsWith('seed.txt'))).toContain('Mar  9 14:07'); // modified after seeding
    expect(sh.exec('ls -l /etc').output).toContain('Nov 15 09:3'); // untouched seeded file
  });

  it('the seeded tree is identical whatever the wall clock says', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(Date.UTC(2031, 0, 1)));
    const a = createShell({ 'a.txt': '1\n' }).exec('ls -l').output;
    vi.setSystemTime(new Date(Date.UTC(2020, 5, 5)));
    const b = createShell({ 'a.txt': '1\n' }).exec('ls -l').output;
    expect(a).toBe(b);
  });

  it('a clock that is behind the seeded files never makes a new file older than them', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(Date.UTC(2020, 5, 5)));
    const sh = createShell({ 'a.txt': '1\n' });
    sh.exec('touch new.txt');
    const lines = sh.exec('ls -lt').output.split('\n');
    expect(lines.findIndex((l) => l.endsWith('new.txt'))).toBeLessThan(lines.findIndex((l) => l.endsWith('a.txt')));
  });
});
