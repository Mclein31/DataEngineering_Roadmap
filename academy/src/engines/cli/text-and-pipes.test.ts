import { describe, expect, it } from 'vitest';
import { createShell } from './index';

describe('CLI text processing, pipelines, redirection, variables, and quoting', () => {
  it('runs classic log analysis pipeline: cat | cut | sort | uniq -c | sort -rn | head -3', () => {
    const accessLog = [
      '10.0.0.5 - - [15/Nov/2026] "GET /api/orders HTTP/1.1" 200',
      '10.0.0.2 - - [15/Nov/2026] "GET /api/health HTTP/1.1" 200',
      '10.0.0.5 - - [15/Nov/2026] "POST /api/orders HTTP/1.1" 201',
      '10.0.0.9 - - [15/Nov/2026] "GET /api/users HTTP/1.1" 200',
      '10.0.0.5 - - [15/Nov/2026] "GET /api/metrics HTTP/1.1" 200',
      '10.0.0.2 - - [15/Nov/2026] "GET /api/orders HTTP/1.1" 200',
      '10.0.0.1 - - [15/Nov/2026] "GET / HTTP/1.1" 200',
      '10.0.0.5 - - [15/Nov/2026] "GET / HTTP/1.1" 200',
      '10.0.0.9 - - [15/Nov/2026] "GET / HTTP/1.1" 200',
      '10.0.0.9 - - [15/Nov/2026] "GET / HTTP/1.1" 200',
    ].join('\n') + '\n';

    const sh = createShell({ 'access.log': accessLog });
    const res = sh.exec("cat access.log | cut -d' ' -f1 | sort | uniq -c | sort -rn | head -3");
    expect(res.exitCode).toBe(0);
    const lines = res.output.trim().split('\n').map((l) => l.trim());
    expect(lines).toEqual(['4 10.0.0.5', '3 10.0.0.9', '2 10.0.0.2']);
  });

  it('supports cat -n, echo -n -e, printf, head, tail -n -f, wc, tr, seq, tee, xargs', () => {
    const sh = createShell({ 'nums.txt': 'one\ntwo\nthree\nfour\nfive\n' });

    expect(sh.exec('cat -n nums.txt | head -n 2').output).toBe('     1\tone\n     2\ttwo\n');
    expect(sh.exec('echo -n "hi"').output).toBe('hi');
    expect(sh.exec('echo -e "a\\tb\\nc"').output).toBe('a\tb\nc\n');
    expect(sh.exec('printf "%s=%03d\\n" id 7').output).toBe('id=007\n');

    expect(sh.exec('tail -2 nums.txt').output).toBe('four\nfive\n');
    expect(sh.exec('tail -f -n 1 nums.txt').output).toBe('five\n');

    const wcRes = sh.exec('wc -l -w -c nums.txt');
    expect(wcRes.exitCode).toBe(0);
    expect(wcRes.output.trim()).toMatch(/^5\s+5\s+24\s+nums\.txt$/);

    expect(sh.exec('echo "hello world" | tr "a-z" "A-Z"').output).toBe('HELLO WORLD\n');
    expect(sh.exec('seq 1 2 5 | xargs echo items:').output).toBe('items: 1 3 5\n');

    expect(sh.exec('echo "piped" | tee copy.txt').output).toBe('piped\n');
    expect(sh.snapshot()['/home/learner/copy.txt']).toBe('piped\n');
  });

  it('supports sort (-k -t -n -r -u), grep (-i -v -n -c -r -E), sed, and awk', () => {
    const csv = 'alice,engineering,120\nbob,data,150\ncarol,data,90\ndave,engineering,150\n';
    const sh = createShell({
      'salaries.csv': csv,
      'logs/a.log': 'INFO started\nERROR failed connection\nerror timeout\n',
    });

    const sorted = sh.exec('sort -t, -k3,3nr salaries.csv | head -n 2');
    expect(sorted.exitCode).toBe(0);
    expect(sorted.output.split('\n')[0]).toContain('150');

    expect(sh.exec('printf "b\\na\\na\\n" | sort -u').output).toBe('a\nb\n');

    // grep flags
    expect(sh.exec('grep -ic "error" logs/a.log').output).toBe('2\n');
    expect(sh.exec('grep -in "error" logs/a.log').output).toBe('2:ERROR failed connection\n3:error timeout\n');
    expect(sh.exec('grep -v "INFO" logs/a.log').output).toBe('ERROR failed connection\nerror timeout\n');
    expect(sh.exec('grep -rnE "ERROR|data" .').output).toContain('salaries.csv:2:bob,data,150');
    expect(sh.exec('grep "missing" logs/a.log').exitCode).toBe(1);

    // sed
    expect(sh.exec('sed -n "2,3p" salaries.csv').output).toBe('bob,data,150\ncarol,data,90\n');
    expect(sh.exec('sed -i "s/data/platform/g" salaries.csv').exitCode).toBe(0);
    expect(sh.snapshot()['/home/learner/salaries.csv']).toContain('bob,platform,150');

    // awk
    const awkSum = sh.exec("awk -F, '$2 == \"platform\" { sum += $3; count++ } END { print count, sum }' salaries.csv");
    expect(awkSum.exitCode).toBe(0);
    expect(awkSum.output).toBe('2 240\n');
  });

  it('handles redirection (>, >>, <, 2>, 2>&1), quoting, variables, comments, and command substitution', () => {
    const sh = createShell({});

    expect(sh.exec('export GREETING="hello" # inline comment').exitCode).toBe(0);
    expect(sh.exec('echo "$GREETING world"').output).toBe('hello world\n');
    expect(sh.exec("echo '$GREETING world'").output).toBe('$GREETING world\n');
    expect(sh.exec('echo ${GREETING}_2').output).toBe('hello_2\n');

    sh.exec('false');
    expect(sh.exec('echo $?').output).toBe('1\n');

    expect(sh.exec('env | grep GREETING').output).toBe('GREETING=hello\n');
    expect(sh.exec('unset GREETING && echo "[$GREETING]"').output).toBe('[]\n');

    expect(sh.exec('echo line1 > out.txt && echo line2 >> out.txt').exitCode).toBe(0);
    expect(sh.exec('wc -l < out.txt').output.trim()).toBe('2');

    expect(sh.exec('ls /no_such_file 2> err.txt').exitCode).toBe(2);
    expect(sh.snapshot()['/home/learner/err.txt']).toContain('No such file or directory');

    const both = sh.exec('ls /no_such_file 2>&1 | grep -c "No such file"');
    expect(both.output).toBe('1\n');

    expect(sh.exec('RES=$(echo "abc" | tr "a-z" "A-Z") && echo "got:$RES"').output).toBe('got:ABC\n');
    expect(sh.exec('false || echo "recovered"').output).toBe('recovered\n');
    expect(sh.exec('true && echo "ok"; echo "done"').output).toBe('ok\ndone\n');
  });
});
