import { afterEach, describe, expect, it } from 'vitest';
import { HOST_SETUP, blockNetwork } from './runtime';

describe('host setup', () => {
  it('defines the helpers the worker calls by name', () => {
    for (const fn of ['prepare_run', 'cleanup', 'drop', 'rewrite_async', 'run_code']) {
      expect(HOST_SETUP).toContain(`def ${fn}(`);
    }
    expect(HOST_SETUP).toContain('async def run_code(');
  });

  it('turns SystemExit into a returned traceback instead of letting asyncio re-raise it', () => {
    expect(HOST_SETUP).toMatch(/except \(SystemExit, KeyboardInterrupt\):\n\s+return traceback\.format_exc\(\)/);
  });
});

describe('network guard', () => {
  const g = globalThis as unknown as Record<string, unknown>;
  const originalFetch = g.fetch;
  afterEach(() => {
    g.fetch = originalFetch;
  });

  it('blocks fetch while active and restores it afterwards', () => {
    const marker = () => 'real';
    g.fetch = marker;
    const unblock = blockNetwork();
    expect(g.fetch).not.toBe(marker);
    expect(() => (g.fetch as () => void)()).toThrow(/Network access is disabled/);
    unblock();
    expect(g.fetch).toBe(marker);
  });
});
