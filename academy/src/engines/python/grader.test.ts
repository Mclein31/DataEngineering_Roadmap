import { describe, expect, it } from 'vitest';
import { buildGradeResult, scoreChecks } from './grader';
import { isWorkerRequest, isWorkerResponse } from './protocol';

const tests = [
  { name: 'a', weight: 2 },
  { name: 'b', weight: 1 },
  { name: 'c' },
];

describe('weighted scoring', () => {
  it('gives partial credit by weight', () => {
    const r = buildGradeResult(tests, {
      stdout: 'hi\n',
      testResults: [
        { name: 'a', passed: true },
        { name: 'b', passed: false, message: 'expected 3' },
        { name: 'c', passed: true },
      ],
    });
    expect(r.score).toBeCloseTo(3 / 4);
    expect(r.passed).toBe(false);
    expect(r.output).toBe('hi\n');
    expect(r.checks.map((c) => [c.name, c.passed, c.weight])).toEqual([
      ['a', true, 2],
      ['b', false, 1],
      ['c', true, 1],
    ]);
    expect(r.checks[1].message).toBe('expected 3');
    expect(r.checks[0].message).toBeUndefined();
  });

  it('passes only when everything passes', () => {
    const r = buildGradeResult(tests, {
      stdout: '',
      testResults: tests.map((t) => ({ name: t.name, passed: true })),
    });
    expect(r.score).toBe(1);
    expect(r.passed).toBe(true);
    expect(r.output).toBeUndefined();
  });

  it('fails every check when the learner code errored', () => {
    const r = buildGradeResult(tests, { stdout: '', error: 'NameError: x' });
    expect(r.score).toBe(0);
    expect(r.error).toBe('NameError: x');
    expect(r.checks.every((c) => !c.passed && /Not run/.test(c.message ?? ''))).toBe(true);
  });

  it('never rounds a failing score up to 1', () => {
    const checks = Array.from({ length: 10_000 }, (_, i) => ({ name: String(i), passed: i !== 0, weight: 1 }));
    expect(scoreChecks(checks)).toBeLessThan(1);
  });

  it('treats invalid weights as 1 and an empty test list as not passed', () => {
    const r = buildGradeResult([{ name: 'x', weight: -5 }], { stdout: '', testResults: [{ name: 'x', passed: true }] });
    expect(r.checks[0].weight).toBe(1);
    expect(buildGradeResult([], { stdout: '' }).passed).toBe(false);
  });

  it('marks missing outcomes as not run', () => {
    const r = buildGradeResult(tests, { stdout: '', testResults: [{ name: 'a', passed: true }] });
    expect(r.checks[1].passed).toBe(false);
    expect(r.checks[1].message).toBe('This check did not run.');
  });
});

describe('message protocol', () => {
  it('accepts well-formed responses', () => {
    expect(isWorkerResponse({ type: 'ready' })).toBe(true);
    expect(isWorkerResponse({ type: 'stdout', id: 1, chunk: 'x' })).toBe(true);
    expect(isWorkerResponse({ type: 'result', id: 1, payload: { stdout: '', stderr: '', files: {} } })).toBe(true);
  });
  it('rejects malformed responses', () => {
    expect(isWorkerResponse(null)).toBe(false);
    expect(isWorkerResponse({ type: 'nope' })).toBe(false);
    expect(isWorkerResponse({ type: 'stdout', id: 'x', chunk: 'x' })).toBe(false);
    expect(isWorkerResponse({ type: 'result', id: 1 })).toBe(false);
  });
  it('validates requests', () => {
    expect(isWorkerRequest({ type: 'init' })).toBe(true);
    expect(isWorkerRequest({ type: 'run', id: 1, code: '', files: {}, packages: [] })).toBe(true);
    expect(isWorkerRequest({ type: 'grade', id: 1, code: '', files: {}, packages: [] })).toBe(false);
    expect(isWorkerRequest({ type: 'grade', id: 1, code: '', files: {}, packages: [], tests: [] })).toBe(true);
    expect(isWorkerRequest({ type: 'run', id: 1 })).toBe(false);
  });
});
