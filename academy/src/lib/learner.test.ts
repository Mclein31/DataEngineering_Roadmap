import { describe, expect, it } from 'vitest';
import { tagLabel } from './learner';

describe('tagLabel', () => {
  it('capitalises the first word and keeps acronyms and product names', () => {
    expect(tagLabel('window-functions')).toBe('Window functions');
    expect(tagLabel('cli-awk')).toBe('CLI awk');
    expect(tagLabel('big-o')).toBe('Big O');
    expect(tagLabel('http-status-codes')).toBe('HTTP status codes');
    expect(tagLabel('oom-killer')).toBe('OOM killer');
    expect(tagLabel('macos-linux-diff')).toBe('macOS Linux diff');
  });
  it('leaves an empty tag alone', () => {
    expect(tagLabel('')).toBe('');
  });
});
