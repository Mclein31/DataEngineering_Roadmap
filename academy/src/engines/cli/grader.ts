import type { CliCheck, CliExercise } from '../../content/types';
import type { CheckResult, GradeCli, GradeResult } from '../types';
import { DEFAULT_HOME, formatMode, normalizePath } from './fs';
import { shellStateMap } from './state';

function normalizeModeExpectation(expected: string): string | null {
  const trimmed = expected.trim();
  if (/^[0-7]{3,4}$/.test(trimmed)) {
    return formatMode(parseInt(trimmed, 8));
  }
  if (/^[rwx-]{9}$/.test(trimmed)) {
    return trimmed;
  }
  if (/^[dl-][rwx-]{9}$/.test(trimmed)) {
    return trimmed.slice(1);
  }
  return null;
}

export const gradeCli: GradeCli = (ex: CliExercise, shell): GradeResult => {
  const state = shellStateMap.get(shell);
  const home = state?.env.get('HOME') ?? DEFAULT_HOME;
  const baseCwd = ex.cwd ? normalizePath(ex.cwd, '/', home) : DEFAULT_HOME;
  const snap = state ? null : shell.snapshot();

  const evaluateCheck = (check: CliCheck): CheckResult => {
    const weight = check.weight ?? 1;

    switch (check.type) {
      case 'fileExists': {
        const target = normalizePath(check.path, baseCwd, home);
        const exists = state ? state.fs.exists(target) : Object.prototype.hasOwnProperty.call(snap, target);
        return {
          name: check.name,
          passed: exists,
          weight,
          message: exists ? undefined : `Expected '${check.path}' (resolved to '${target}') to exist.`,
        };
      }

      case 'fileMissing': {
        const target = normalizePath(check.path, baseCwd, home);
        const exists = state ? state.fs.exists(target) : Object.prototype.hasOwnProperty.call(snap, target);
        return {
          name: check.name,
          passed: !exists,
          weight,
          message: !exists ? undefined : `Expected '${check.path}' (resolved to '${target}') to be removed or absent.`,
        };
      }

      case 'fileContains': {
        const target = normalizePath(check.path, baseCwd, home);
        let content: string | null = null;
        let exists = false;
        let isDir = false;

        if (state) {
          const res = state.fs.resolve(target, { followSymlinks: true });
          if (res) {
            exists = true;
            isDir = res.node.type === 'dir';
            if (!isDir) content = res.node.content ?? '';
          }
        } else if (snap && Object.prototype.hasOwnProperty.call(snap, target)) {
          exists = true;
          const val = snap[target];
          isDir = val === null;
          content = val;
        }

        if (!exists) {
          return {
            name: check.name,
            passed: false,
            weight,
            message: `File '${check.path}' does not exist.`,
          };
        }
        if (isDir || content === null) {
          return {
            name: check.name,
            passed: false,
            weight,
            message: `'${check.path}' is a directory, expected a file containing "${check.text}".`,
          };
        }
        const ok = content.includes(check.text);
        return {
          name: check.name,
          passed: ok,
          weight,
          message: ok ? undefined : `Expected '${check.path}' to contain "${check.text}".`,
        };
      }

      case 'outputContains': {
        const ok = shell.transcript.includes(check.text);
        return {
          name: check.name,
          passed: ok,
          weight,
          message: ok ? undefined : `Expected terminal output to contain "${check.text}".`,
        };
      }

      case 'mode': {
        const target = normalizePath(check.path, baseCwd, home);
        if (!state) {
          return {
            name: check.name,
            passed: false,
            weight,
            message: `Unable to inspect POSIX mode bits on '${check.path}'.`,
          };
        }
        const node = state.fs.stat(target);
        if (!node) {
          return {
            name: check.name,
            passed: false,
            weight,
            message: `Cannot check permissions: '${check.path}' does not exist.`,
          };
        }
        const actual = formatMode(node.mode);
        const expectedNorm = normalizeModeExpectation(check.mode);
        const ok = expectedNorm !== null && actual === expectedNorm;
        return {
          name: check.name,
          passed: ok,
          weight,
          message: ok
            ? undefined
            : `Expected '${check.path}' permissions to be '${expectedNorm ?? check.mode}', got '${actual}'.`,
        };
      }

      case 'cwd': {
        const expected = normalizePath(check.path, baseCwd, home);
        const actual = normalizePath(shell.cwd, '/', home);
        const ok = actual === expected;
        return {
          name: check.name,
          passed: ok,
          weight,
          message: ok ? undefined : `Expected current directory '${expected}', but shell is in '${actual}'.`,
        };
      }
    }
  };

  const checks = ex.checks.map(evaluateCheck);
  const totalWeight = checks.reduce((sum, c) => sum + c.weight, 0);
  const earnedWeight = checks.reduce((sum, c) => sum + (c.passed ? c.weight : 0), 0);
  const passed = checks.every((c) => c.passed);
  const score = checks.length === 0 ? 1 : totalWeight === 0 ? (passed ? 1 : 0) : passed ? 1 : earnedWeight / totalWeight;

  return {
    score,
    passed,
    checks,
    output: shell.transcript,
  };
};
