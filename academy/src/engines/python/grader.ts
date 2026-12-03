/** Pure grading logic: turns what the worker reported into a GradeResult. Unit-tested in grader.test.ts. */
import type { CheckResult, GradeResult } from '../types';
import type { TestOutcome } from './protocol';

export interface GradableTest {
  name: string;
  weight?: number;
}

export interface GradeOutcome {
  /** Learner code's stdout. */
  stdout: string;
  /** Set when the learner code failed (or the run timed out / the runtime failed) before tests could run. */
  error?: string;
  /** One entry per test that actually ran. */
  testResults?: TestOutcome[];
}

export function weightOf(t: GradableTest): number {
  return typeof t.weight === 'number' && Number.isFinite(t.weight) && t.weight > 0 ? t.weight : 1;
}

/** Weighted fraction of passed checks, 0..1. Exactly 1 only when every check passed. */
export function scoreChecks(checks: CheckResult[]): number {
  const total = checks.reduce((s, c) => s + c.weight, 0);
  if (total <= 0) return 0;
  if (checks.every((c) => c.passed)) return 1;
  const got = checks.reduce((s, c) => s + (c.passed ? c.weight : 0), 0);
  return Math.min(got / total, 0.9999);
}

export function buildGradeResult(tests: readonly GradableTest[], outcome: GradeOutcome): GradeResult {
  const byIndex = outcome.testResults ?? [];
  const checks: CheckResult[] = tests.map((t, i) => {
    const r = byIndex[i];
    const weight = weightOf(t);
    if (!r) {
      return {
        name: t.name,
        passed: false,
        weight,
        message: outcome.error ? 'Not run: fix the error shown above first.' : 'This check did not run.',
      };
    }
    return r.passed
      ? { name: t.name, passed: true, weight }
      : { name: t.name, passed: false, weight, message: r.message || 'The check failed.' };
  });
  const score = scoreChecks(checks);
  const result: GradeResult = {
    score,
    passed: checks.length > 0 && !outcome.error && score === 1,
    checks,
  };
  if (outcome.error) result.error = outcome.error;
  if (outcome.stdout) result.output = outcome.stdout;
  return result;
}
