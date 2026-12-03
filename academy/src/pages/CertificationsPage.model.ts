/** Pure logic for the certifications directory: filters, price freshness, readiness hints, URL checks. */
import type { Credential, CredentialType, Phase } from '../content/types';
import { phaseCompletion, type CredentialStatus, type ProgressSnapshot } from '../state';

export const TYPE_INFO: Record<CredentialType, { label: string; short: string; meaning: string }> = {
  'course-completion': {
    label: 'Course completion',
    short: 'Completion certificate',
    meaning: 'Shows you finished a course. Nobody checked your skills under controlled conditions, so it is not a certification.',
  },
  'skill-badge': {
    label: 'Skill badge',
    short: 'Digital badge',
    meaning: 'A digital badge for passing graded labs or an online assessment, usually unsupervised. It proves a skill, not a professional certification.',
  },
  'professional-certification': {
    label: 'Professional certification',
    short: 'Certification programme',
    meaning: 'A credential from an issuer’s certification programme, earned by passing an assessment. Some are taken online without a proctor.',
  },
  'proctored-exam': {
    label: 'Proctored exam',
    short: 'Supervised exam',
    meaning: 'A supervised exam, at a test centre or with an online proctor, with identity checks. The strongest evidence of the four.',
  },
};
export const TYPE_ORDER: CredentialType[] = ['course-completion', 'skill-badge', 'professional-certification', 'proctored-exam'];

export const LEVEL_INFO: Record<1 | 2 | 3, { label: string; title: string; blurb: string }> = {
  1: { label: 'Level 1', title: 'Free', blurb: 'No exam fee. Some use a free trial or free-tier allowance, noted in each entry.' },
  2: { label: 'Level 2', title: 'Affordable', blurb: 'Low-cost exams and monthly subscriptions, roughly USD 150 or less.' },
  3: { label: 'Level 3', title: 'Professional', blurb: 'Paid vendor and industry exams. The highest cost and the strongest evidence.' },
};

export const STATUS_OPTIONS: { id: CredentialStatus; label: string }[] = [
  { id: 'planned', label: 'Planned' },
  { id: 'studying', label: 'Studying' },
  { id: 'earned', label: 'Earned' },
];

/** "Cisco Networking Academy & OpenEDG Python Institute" -> "Cisco Networking Academy"; parentheses dropped. */
export function issuerKey(issuer: string): string {
  const base = issuer.replace(/\([^)]*\)/g, ' ').split(/\s+(?:&|\/)\s+/)[0] ?? issuer;
  return base.replace(/\s+/g, ' ').trim() || issuer.trim();
}

/** The price was checked more than six months before `now`. Invalid dates count as stale. */
export function isPriceStale(verifiedOn: string, now: Date = new Date()): boolean {
  const d = new Date(`${verifiedOn}T00:00:00`);
  if (Number.isNaN(d.getTime())) return true;
  const limit = new Date(d.getFullYear(), d.getMonth() + 6, d.getDate());
  return now.getTime() > limit.getTime();
}

/** Whole months between the check and `now` (for the warning text). */
export function monthsSince(verifiedOn: string, now: Date = new Date()): number {
  const d = new Date(`${verifiedOn}T00:00:00`);
  if (Number.isNaN(d.getTime())) return 0;
  let m = (now.getFullYear() - d.getFullYear()) * 12 + (now.getMonth() - d.getMonth());
  if (now.getDate() < d.getDate()) m--;
  return Math.max(0, m);
}

export function safeHttpUrl(url: string): boolean {
  try {
    const u = new URL(url);
    return (u.protocol === 'https:' || u.protocol === 'http:') && !!u.hostname;
  } catch {
    return false;
  }
}

export type EvidenceCheck = { ok: true; url: string } | { ok: false; message: string };
/** Evidence is optional; when given it must be an https:// link (a badge page, a verification URL). */
export function checkEvidenceUrl(raw: string): EvidenceCheck {
  const v = raw.trim();
  if (!v) return { ok: true, url: '' };
  try {
    const u = new URL(v);
    if (u.protocol !== 'https:') return { ok: false, message: 'Use a link that starts with https://.' };
    if (u.username || u.password) return { ok: false, message: 'Remove the credentials from the link.' };
    return { ok: true, url: v };
  } catch {
    return { ok: false, message: 'This is not a valid link. Paste the full address of your badge or verification page.' };
  }
}

/* ---------------- readiness ---------------- */

export interface PhaseReadiness {
  number: number;
  title: string;
  phaseId?: string;
  pct: number;
}
export interface Readiness {
  phases: PhaseReadiness[];
  /** Lessons completed over lessons available across the related phases, 0..100. */
  pct: number;
  level: 'none' | 'start' | 'building' | 'ready';
  hint: string;
}

/** Hint from the completion of the credential's related phases (lesson completion only; exams and projects are separate). */
export function readiness(c: Pick<Credential, 'relatedPhases'>, snap: ProgressSnapshot, phases: Phase[]): Readiness {
  const found = c.relatedPhases.map((n) => {
    const phase = phases.find((p) => p.number === n);
    return { n, phase, comp: phase ? phaseCompletion(snap, phase) : { done: 0, total: 0, pct: 0 } };
  });
  const list: PhaseReadiness[] = found.map((f) => ({ number: f.n, title: f.phase?.title ?? `Phase ${f.n}`, phaseId: f.phase?.id, pct: f.comp.pct }));
  const done = found.reduce((a, f) => a + f.comp.done, 0);
  const total = found.reduce((a, f) => a + f.comp.total, 0);
  const pct = total === 0 ? 0 : Math.round((done / total) * 100);
  if (list.length === 0 || total === 0) {
    return { phases: list, pct: 0, level: 'none', hint: 'Not tied to a phase of the Academy curriculum.' };
  }
  const weakest = list.slice().sort((a, b) => a.pct - b.pct)[0];
  if (pct >= 80) return { phases: list, pct, level: 'ready', hint: `Your coursework covers this: ${pct}% of the related lessons are done. Start exam preparation.` };
  if (pct >= 40) return { phases: list, pct, level: 'building', hint: `${pct}% of the related lessons are done. Finish Phase ${weakest.number} (${weakest.pct}%) before you book.` };
  return {
    phases: list,
    pct,
    level: 'start',
    hint: pct === 0 ? `Not started: begin with Phase ${weakest.number}, ${weakest.title}.` : `Early days: ${pct}% of the related lessons are done. Continue with Phase ${weakest.number}.`,
  };
}

/* ---------------- filtering ---------------- */

export interface CertFilters {
  q: string;
  issuer: string;
  type: string;
  cost: string; // '' | 'free' | 'paid'
  phase: string;
  level: string; // '' | '1' | '2' | '3'
  status: string; // '' | 'untracked' | CredentialStatus
}

export function matchesFilters(c: Credential, f: CertFilters, snap: ProgressSnapshot): boolean {
  if (f.level && String(c.level) !== f.level) return false;
  if (f.type && c.type !== f.type) return false;
  if (f.issuer && issuerKey(c.issuer) !== f.issuer) return false;
  if (f.cost === 'free' && !c.free) return false;
  if (f.cost === 'paid' && c.free) return false;
  if (f.phase && !c.relatedPhases.includes(Number(f.phase))) return false;
  if (f.status) {
    const st = snap.credentials[c.id]?.status;
    if (f.status === 'untracked' ? !!st : st !== f.status) return false;
  }
  const q = f.q.trim().toLowerCase();
  if (q) {
    const hay = `${c.name} ${c.issuer} ${c.relevance} ${c.outcomes.join(' ')} ${c.prerequisites.join(' ')}`.toLowerCase();
    if (!q.split(/\s+/).every((w) => hay.includes(w))) return false;
  }
  return true;
}
