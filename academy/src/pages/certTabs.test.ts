import { describe, expect, it } from 'vitest';
import { levelCounts, parseLevelParam } from './certTabs';

describe('certification level tabs', () => {
  it('reads the level from the URL and defaults to Level 1', () => {
    expect(parseLevelParam('1')).toBe(1);
    expect(parseLevelParam('2')).toBe(2);
    expect(parseLevelParam('3')).toBe(3);
    expect(parseLevelParam(null)).toBe(1);
    expect(parseLevelParam('')).toBe(1);
    expect(parseLevelParam('9')).toBe(1);
    expect(parseLevelParam('<script>')).toBe(1);
  });
  it('counts credentials per level', () => {
    expect(levelCounts([{ level: 1 }, { level: 1 }, { level: 3 }])).toEqual({ 1: 2, 2: 0, 3: 1 });
    expect(levelCounts([])).toEqual({ 1: 0, 2: 0, 3: 0 });
  });
});
