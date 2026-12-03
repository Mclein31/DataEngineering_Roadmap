import { describe, expect, it } from 'vitest';
import type { CliExercise } from '../../content/types';
import { createShell, gradeCli } from './index';

describe('CLI scripts, permissions, simulated git, and grader', () => {
  it('denies direct execution of non-executable scripts until chmod +x', () => {
    const sh = createShell({
      'pipeline.sh': '#!/bin/bash\necho "ran $1"\n',
    });

    const denied = sh.exec('./pipeline.sh bronze');
    expect(denied.exitCode).toBe(126);
    expect(denied.output).toContain('Permission denied');

    // bash script.sh works with read permission
    const viaBash = sh.exec('bash pipeline.sh bronze');
    expect(viaBash.exitCode).toBe(0);
    expect(viaBash.output).toBe('ran bronze\n');

    expect(sh.exec('chmod +x pipeline.sh').exitCode).toBe(0);
    const direct = sh.exec('./pipeline.sh silver');
    expect(direct.exitCode).toBe(0);
    expect(direct.output).toBe('ran silver\n');
  });

  it('executes scripts with if/elif/else, test/[ ], for, while, arithmetic, functions, $1 $@ $#', () => {
    const script = [
      '#!/bin/bash',
      'NAME="etl"',
      'sum_all() {',
      '  total=0',
      '  for n in "$@"; do',
      '    total=$((total + n))',
      '  done',
      '  echo "count=$# sum=$total"',
      '  return 0',
      '}',
      'if [ "$1" = "prod" ]; then',
      '  echo "$NAME:prod"',
      'elif [ "$1" = "dev" ]; then',
      '  echo "$NAME:dev"',
      'else',
      '  echo "$NAME:other"',
      'fi',
      'i=1',
      'while [ $i -le 3 ]; do',
      '  echo "step-$i"',
      '  i=$((i + 1))',
      'done',
      'sum_all 10 20 30',
    ].join('\n');

    const sh = createShell({ 'job.sh': script });
    sh.exec('chmod +x job.sh');
    const res = sh.exec('./job.sh dev');
    expect(res.exitCode).toBe(0);
    expect(res.output).toBe('etl:dev\nstep-1\nstep-2\nstep-3\ncount=3 sum=60\n');
  });

  it('guards against infinite while loops without hanging', () => {
    const sh = createShell({});
    const res = sh.exec('while true; do x=1; done');
    expect(res.exitCode).toBe(1);
    expect(res.output).toContain('loop iteration limit exceeded');
  });

  it('simulates full git workflow: init, .gitignore, status, add, commit, log, branch, switch, diff, restore, merge', () => {
    const sh = createShell({
      '.gitignore': '*.tmp\nbuild/\n',
      'README.md': '# Repo\n',
      'scratch.tmp': 'ignored\n',
      'build/out.bin': 'ignored\n',
    });

    expect(sh.exec('git init').exitCode).toBe(0);
    const st1 = sh.exec('git status');
    expect(st1.output).toContain('README.md');
    expect(st1.output).not.toContain('scratch.tmp');
    expect(st1.output).not.toContain('out.bin');

    expect(sh.exec('git add .').exitCode).toBe(0);
    expect(sh.exec('git commit -m "initial commit"').exitCode).toBe(0);
    expect(sh.exec('git log --oneline').output).toContain('initial commit');

    // Branch + switch + diff + merge (fast-forward)
    expect(sh.exec('git checkout -b feat/ingest').exitCode).toBe(0);
    expect(sh.exec('echo "ingest()" > ingest.py').exitCode).toBe(0);
    expect(sh.exec('git add ingest.py && git commit -m "add ingest"').exitCode).toBe(0);

    expect(sh.exec('git switch main').exitCode).toBe(0);
    expect(sh.snapshot()['/home/learner/ingest.py']).toBeUndefined();

    const ff = sh.exec('git merge feat/ingest');
    expect(ff.exitCode).toBe(0);
    expect(ff.output).toContain('Fast-forward');
    expect(sh.snapshot()['/home/learner/ingest.py']).toBe('ingest()\n');

    // Diff & restore
    sh.exec('echo "changed" >> README.md');
    expect(sh.exec('git diff --name-only').output).toBe('README.md\n');
    expect(sh.exec('git diff').output).toContain('+changed');
    expect(sh.exec('git restore README.md').exitCode).toBe(0);
    expect(sh.snapshot()['/home/learner/README.md']).toBe('# Repo\n');

    // 3-way non-conflicting merge
    sh.exec('git switch -c feat/docs');
    sh.exec('echo "docs" > DOCS.md && git add DOCS.md && git commit -m "add docs"');
    sh.exec('git switch main');
    sh.exec('echo "v2" > VERSION && git add VERSION && git commit -m "bump version"');
    const merge3 = sh.exec('git merge feat/docs');
    expect(merge3.exitCode).toBe(0);
    expect(merge3.output).toContain('Merge made');
    expect(sh.snapshot()['/home/learner/DOCS.md']).toBe('docs\n');
    expect(sh.snapshot()['/home/learner/VERSION']).toBe('v2\n');
  });

  it('grades all CliCheck types with weights and without mutating shell history/transcript', () => {
    const exercise: CliExercise = {
      id: 'cli-test-ex',
      kind: 'cli',
      title: 'Setup workspace',
      prompt: 'Create dir, write config, chmod script, cd into dir.',
      starter: '',
      hints: [],
      solution: '',
      solutionExplanation: '',
      difficulty: 'beginner',
      fs: {
        'old.txt': 'delete me\n',
        'run.sh': '#!/bin/bash\necho ready\n',
      },
      cwd: '/home/learner',
      checks: [
        { type: 'fileExists', name: 'Output directory exists', path: 'out', weight: 1 },
        { type: 'fileMissing', name: 'Old file removed', path: 'old.txt', weight: 1 },
        { type: 'fileContains', name: 'Config has env', path: 'out/config.env', text: 'ENV=prod', weight: 2 },
        { type: 'outputContains', name: 'Printed ready', text: 'ready', weight: 1 },
        { type: 'mode', name: 'Script mode 750', path: 'run.sh', mode: 'rwxr-x---', weight: 2 },
        { type: 'cwd', name: 'Inside out dir', path: '/home/learner/out', weight: 1 },
      ],
    };

    const sh = createShell(exercise.fs, exercise.cwd);

    // Partial completion check
    sh.exec('mkdir out && rm old.txt');
    const partial = gradeCli(exercise, sh);
    expect(partial.passed).toBe(false);
    expect(partial.score).toBeCloseTo(2 / 8, 5);
    expect(partial.checks.find((c) => c.name === 'Config has env')?.message).toContain('does not exist');
    expect(partial.checks.find((c) => c.name === 'Script mode 750')?.message).toContain('rw-r--r--');

    // Complete all remaining steps
    sh.exec('echo "ENV=prod" > out/config.env');
    sh.exec('chmod 750 run.sh');
    sh.exec('./run.sh');
    sh.exec('cd out');

    const histBefore = sh.history.length;
    const transBefore = sh.transcript;
    const full = gradeCli(exercise, sh);
    expect(full.passed).toBe(true);
    expect(full.score).toBe(1);
    expect(full.checks.every((c) => c.passed)).toBe(true);
    expect(sh.history.length).toBe(histBefore);
    expect(sh.transcript).toBe(transBefore);
  });
});
