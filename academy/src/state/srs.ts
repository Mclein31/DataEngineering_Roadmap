/**
 * Spaced repetition (SM-2). Pure functions over ReviewCard.
 * Interval ladder after a successful review: 1 day, 3 days, then previous × ease.
 * A new or lapsed card is due the next local day; `intervalDays` records the last successful step
 * (0 = never recalled, 1 = recalled once / lapsed), which is what drives the ladder.
 */
import type { ReviewCard } from './types';

export const START_EASE = 2.5;
export const MIN_EASE = 1.3;

/** Start of the local day `days` days after `from`, as an ISO string (cards become due in the morning). */
export function dueIn(from: Date, days: number): string {
  return new Date(from.getFullYear(), from.getMonth(), from.getDate() + days, 0, 0, 0, 0).toISOString();
}

export function newCard(id: string, kind: ReviewCard['kind'], scopeId: string, now: Date): ReviewCard {
  return { id, kind, scopeId, ease: START_EASE, intervalDays: 0, due: dueIn(now, 1), lapses: 0, updatedAt: now.toISOString() };
}

/** Grade 0..5 (SM-2). < 3 is a lapse. Returns the rescheduled card. */
export function gradeCard(card: ReviewCard, gradeIn: number, now: Date): ReviewCard {
  const q = Math.max(0, Math.min(5, Math.round(Number.isFinite(gradeIn) ? gradeIn : 0)));
  if (q < 3) {
    return {
      ...card, lapses: card.lapses + 1, ease: Math.max(MIN_EASE, round2(card.ease - 0.2)), intervalDays: 1,
      due: dueIn(now, 1), updatedAt: now.toISOString(),
    };
  }
  const ease = Math.max(MIN_EASE, round2(card.ease + 0.1 - (5 - q) * (0.08 + (5 - q) * 0.02)));
  let interval: number;
  if (card.intervalDays < 1) interval = 1;
  else if (card.intervalDays < 2) interval = 3;
  else interval = Math.max(card.intervalDays + 1, Math.round(card.intervalDays * ease));
  return { ...card, ease, intervalDays: interval, due: dueIn(now, interval), updatedAt: now.toISOString() };
}

/** A wrong quiz answer / failed exercise: create the card, or treat an existing graduated card as a lapse. */
export function enqueueMiss(existing: ReviewCard | undefined, id: string, kind: ReviewCard['kind'], scopeId: string, now: Date): ReviewCard {
  if (!existing) return newCard(id, kind, scopeId, now);
  if (existing.intervalDays === 0) return existing; // still waiting for its first review
  return gradeCard(existing, 1, now);
}

const round2 = (n: number) => Math.round(n * 100) / 100;
