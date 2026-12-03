/** Level tabs of the certifications page: which tab the URL selects and how many credentials each tab holds. */
import type { Credential } from '../content/types';

export type CertLevel = 1 | 2 | 3;
export const CERT_LEVELS: readonly CertLevel[] = [1, 2, 3];

/** `?level=2` selects the second tab; anything else falls back to Level 1 (free credentials come first). */
export function parseLevelParam(raw: string | null | undefined): CertLevel {
  return raw === '2' ? 2 : raw === '3' ? 3 : 1;
}

/** Number of credentials per level among those that already passed the other filters. */
export function levelCounts(matching: readonly Pick<Credential, 'level'>[]): Record<CertLevel, number> {
  const out: Record<CertLevel, number> = { 1: 0, 2: 0, 3: 0 };
  for (const c of matching) if (c.level === 1 || c.level === 2 || c.level === 3) out[c.level]++;
  return out;
}
