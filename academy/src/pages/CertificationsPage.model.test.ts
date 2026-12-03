import { describe, expect, it } from 'vitest';
import type { Credential, Phase } from '../content/types';
import type { ProgressSnapshot } from '../state';
import { checkEvidenceUrl, isPriceStale, issuerKey, matchesFilters, monthsSince, readiness, safeHttpUrl, type CertFilters } from './CertificationsPage.model';

const cred = (over: Partial<Credential> = {}): Credential => ({
  id: 'c1',
  name: 'AWS Certified Data Engineer – Associate',
  issuer: 'Amazon Web Services',
  level: 3,
  type: 'proctored-exam',
  cost: 'USD 150 exam fee',
  costVerifiedOn: '2026-12-02',
  free: false,
  prepHours: 80,
  prerequisites: [],
  outcomes: ['Build pipelines on AWS'],
  relevance: 'Cloud data engineering.',
  url: 'https://aws.amazon.com/certification/',
  relatedPhases: [3, 6],
  ...over,
});

const phase = (number: number, lessonIds: string[]): Phase =>
  ({ id: `p${number}`, number, title: `Phase ${number} title`, modules: [{ lessons: lessonIds.map((id) => ({ id })) }] }) as unknown as Phase;

const snap = (done: string[] = [], credentials: ProgressSnapshot['credentials'] = {}): ProgressSnapshot =>
  ({
    version: 1,
    lessons: Object.fromEntries(done.map((id) => [id, { lessonId: id, completedAt: 'x', updatedAt: 'x' }])),
    quizzes: [], exercises: {}, drafts: {}, projects: {}, reviews: {}, notes: {}, bookmarks: {}, credentials, studyLog: {}, achievements: {},
    settings: { dailyGoalMinutes: 30, theme: 'system', displayName: '', updatedAt: '' },
  }) as ProgressSnapshot;

const none: CertFilters = { q: '', issuer: '', type: '', cost: '', phase: '', level: '', status: '' };

describe('price freshness', () => {
  const now = new Date(2026, 11, 2); // 2 Dec 2026
  it('warns only when the check is more than six months old', () => {
    expect(isPriceStale('2026-12-02', now)).toBe(false);
    expect(isPriceStale('2026-06-02', now)).toBe(false); // exactly six months
    expect(isPriceStale('2026-06-01', now)).toBe(true);
    expect(isPriceStale('2025-01-15', now)).toBe(true);
    expect(isPriceStale('not a date', now)).toBe(true);
  });
  it('counts whole months', () => {
    expect(monthsSince('2026-06-01', now)).toBe(6);
    expect(monthsSince('2026-06-03', now)).toBe(5);
    expect(monthsSince('2026-12-02', now)).toBe(0);
  });
});

describe('issuerKey', () => {
  it.each([
    ['The Linux Foundation (CNCF & CDF)', 'The Linux Foundation'],
    ['Cisco Networking Academy & OpenEDG Python Institute', 'Cisco Networking Academy'],
    ['IBM (via Coursera)', 'IBM'],
    ['GitHub / Microsoft', 'GitHub'],
    ['Amazon Web Services (AWS Skill Builder)', 'Amazon Web Services'],
    ['Kaggle', 'Kaggle'],
  ])('%s -> %s', (a, b) => expect(issuerKey(a)).toBe(b));
});

describe('urls', () => {
  it('accepts only http(s) for official links', () => {
    expect(safeHttpUrl('https://aws.amazon.com/x')).toBe(true);
    expect(safeHttpUrl('javascript:alert(1)')).toBe(false);
    expect(safeHttpUrl('nope')).toBe(false);
  });
  it('evidence links are optional but must be https', () => {
    expect(checkEvidenceUrl('')).toEqual({ ok: true, url: '' });
    expect(checkEvidenceUrl(' https://www.credly.com/badges/abc ')).toEqual({ ok: true, url: 'https://www.credly.com/badges/abc' });
    expect(checkEvidenceUrl('http://x.com').ok).toBe(false);
    expect(checkEvidenceUrl('credly.com/abc').ok).toBe(false);
    expect(checkEvidenceUrl('https://u:p@x.com').ok).toBe(false);
  });
});

describe('readiness', () => {
  const phases = [phase(3, ['a', 'b', 'c', 'd']), phase(6, ['e', 'f', 'g', 'h'])];
  it('says "not started" with no progress', () => {
    const r = readiness(cred(), snap(), phases);
    expect(r.level).toBe('start');
    expect(r.pct).toBe(0);
    expect(r.hint).toMatch(/Not started/);
  });
  it('is building from 40% and ready from 80%, across all related phases', () => {
    expect(readiness(cred(), snap(['a', 'b', 'c', 'e']), phases)).toMatchObject({ level: 'building', pct: 50 });
    expect(readiness(cred(), snap(['a', 'b', 'c', 'd', 'e', 'f', 'g']), phases)).toMatchObject({ level: 'ready', pct: 88 });
    expect(readiness(cred(), snap(['a']), phases)).toMatchObject({ level: 'start', pct: 13 });
  });
  it('names the weakest phase', () => {
    expect(readiness(cred(), snap(['a', 'b', 'c', 'd', 'e']), phases).hint).toMatch(/Phase 6 \(25%\)/);
  });
  it('has no hint when no phase is related', () => {
    expect(readiness(cred({ relatedPhases: [] }), snap(), phases).level).toBe('none');
    expect(readiness(cred({ relatedPhases: [42] }), snap(), phases).level).toBe('none');
  });
});

describe('matchesFilters', () => {
  const free = cred({ id: 'f', name: 'Kaggle Pandas', issuer: 'Kaggle', level: 1, type: 'course-completion', free: true, relatedPhases: [2] });
  const paid = cred();
  const s = snap([], { f: { status: 'studying', updatedAt: 'x' } });
  it('filters each facet', () => {
    expect(matchesFilters(free, { ...none, cost: 'free' }, s)).toBe(true);
    expect(matchesFilters(paid, { ...none, cost: 'free' }, s)).toBe(false);
    expect(matchesFilters(paid, { ...none, cost: 'paid' }, s)).toBe(true);
    expect(matchesFilters(free, { ...none, type: 'proctored-exam' }, s)).toBe(false);
    expect(matchesFilters(free, { ...none, level: '1' }, s)).toBe(true);
    expect(matchesFilters(free, { ...none, issuer: 'Kaggle' }, s)).toBe(true);
    expect(matchesFilters(paid, { ...none, phase: '6' }, s)).toBe(true);
    expect(matchesFilters(paid, { ...none, phase: '2' }, s)).toBe(false);
  });
  it('filters by personal status', () => {
    expect(matchesFilters(free, { ...none, status: 'studying' }, s)).toBe(true);
    expect(matchesFilters(free, { ...none, status: 'earned' }, s)).toBe(false);
    expect(matchesFilters(free, { ...none, status: 'untracked' }, s)).toBe(false);
    expect(matchesFilters(paid, { ...none, status: 'untracked' }, s)).toBe(true);
  });
  it('searches name, issuer and outcomes, all words required', () => {
    expect(matchesFilters(paid, { ...none, q: 'aws pipelines' }, s)).toBe(true);
    expect(matchesFilters(paid, { ...none, q: 'aws kafka' }, s)).toBe(false);
  });
});
