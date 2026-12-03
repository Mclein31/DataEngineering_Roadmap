import { describe, expect, it } from 'vitest';
import { buildAdvice, classifyHost, describeAsk, detectBrowser, PERSISTENCE_SOURCES, type StorageContext } from './persistence';

const UA = {
  chromeMac: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/155.0.0.0 Safari/537.36',
  edge: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/155.0.0.0 Safari/537.36 Edg/155.0.0.0',
  firefoxLinux: 'Mozilla/5.0 (X11; Linux x86_64; rv:140.0) Gecko/20100101 Firefox/140.0',
  safariMac: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/19.0 Safari/605.1.15',
  chromeIos: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/140.0.0.0 Mobile/15E148 Safari/604.1',
};

function ctx(over: Partial<StorageContext> = {}): StorageContext {
  return {
    browser: detectBrowser(UA.chromeMac),
    persisted: false,
    canAsk: true,
    hostname: 'localhost',
    protocol: 'http:',
    standalone: false,
    ...over,
  };
}

describe('detectBrowser', () => {
  it('tells the families apart', () => {
    expect(detectBrowser(UA.chromeMac)).toEqual({ family: 'chromium', name: 'Chrome' });
    expect(detectBrowser(UA.edge)).toEqual({ family: 'chromium', name: 'Edge' });
    expect(detectBrowser(UA.chromeMac, { brave: true })).toEqual({ family: 'chromium', name: 'Brave' });
    expect(detectBrowser(UA.firefoxLinux)).toEqual({ family: 'firefox', name: 'Firefox' });
    expect(detectBrowser(UA.safariMac)).toEqual({ family: 'safari', name: 'Safari' });
    expect(detectBrowser(UA.chromeIos).family).toBe('safari'); // WebKit underneath
    expect(detectBrowser('curl/8').family).toBe('other');
  });
});

describe('classifyHost', () => {
  it('separates localhost, IP literals and domains', () => {
    expect(classifyHost('localhost')).toBe('localhost');
    expect(classifyHost('app.localhost')).toBe('localhost');
    expect(classifyHost('127.0.0.1')).toBe('ip');
    expect(classifyHost('[::1]')).toBe('ip');
    expect(classifyHost('academy.example.org')).toBe('domain');
  });
});

describe('buildAdvice', () => {
  it('persistent: no steps, no warning, no ask button (outside Safari)', () => {
    const a = buildAdvice(ctx({ persisted: true }));
    expect(a.status).toBe('persistent');
    expect(a.steps).toEqual([]);
    expect(a.warning).toBeNull();
    expect(a.canAsk).toBe(false);
    expect(a.offerExport).toBe(false);
  });

  it('Chromium at localhost: says it will not be granted and points to 127.0.0.1', () => {
    const a = buildAdvice(ctx());
    expect(a.status).toBe('not-persistent');
    expect(a.canAsk).toBe(true);
    expect(a.offerExport).toBe(true);
    expect(a.warning).toMatch(/disk runs low/);
    const text = a.steps.join(' ');
    expect(text).toMatch(/"localhost"/);
    expect(text).toMatch(/127\.0\.0\.1/);
    expect(text).toMatch(/Export progress now/);
  });

  it('Chromium at an IP address: install does not count over http', () => {
    const text = buildAdvice(ctx({ hostname: '127.0.0.1' })).steps.join(' ');
    expect(text).toMatch(/does not help at an http address/);
    expect(text).toMatch(/bookmark/);
  });

  it('Chromium on https: install is the first step; on http with a domain it is ruled out', () => {
    expect(buildAdvice(ctx({ hostname: 'academy.example.org', protocol: 'https:' })).steps[0]).toMatch(/install icon in the address bar/);
    expect(buildAdvice(ctx({ hostname: 'academy.example.org', protocol: 'http:' })).steps[0]).toMatch(/only on https/);
  });

  it('Firefox: ask and accept the popup; no install route', () => {
    const a = buildAdvice(ctx({ browser: detectBrowser(UA.firefoxLinux) }));
    expect(a.steps[0]).toMatch(/Allow in the popup/);
    expect(a.steps.join(' ')).toMatch(/without an extension/);
  });

  it('Safari in a tab: the 7-day cap warning always shows, even when persisted() is true', () => {
    const safari = detectBrowser(UA.safariMac);
    for (const persisted of [true, false]) {
      const a = buildAdvice(ctx({ browser: safari, persisted }));
      expect(a.warning).toMatch(/7 days/);
      expect(a.warning).toMatch(/no exception for localhost/);
      expect(a.offerExport).toBe(true);
    }
    expect(buildAdvice(ctx({ browser: safari, hostname: 'academy.example.org' })).warning).not.toMatch(/localhost/);
  });

  it('Safari as a web app (standalone) does not show the 7-day cap', () => {
    const a = buildAdvice(ctx({ browser: detectBrowser(UA.safariMac), persisted: true, standalone: true }));
    expect(a.warning).toBeNull();
  });

  it('unknown state when the Storage API cannot answer: still offers an export', () => {
    const a = buildAdvice(ctx({ persisted: null, canAsk: false }));
    expect(a.status).toBe('unknown');
    expect(a.canAsk).toBe(false);
    expect(a.offerExport).toBe(true);
  });

  it('only cites sources that exist in the list', () => {
    expect(PERSISTENCE_SOURCES.every((s) => s.url.startsWith('https://'))).toBe(true);
  });
});

describe('describeAsk', () => {
  it('reports the real answer', () => {
    expect(describeAsk({ granted: true }, 'chromium')).toMatch(/said yes/);
    expect(describeAsk({ granted: false }, 'chromium')).toMatch(/said no/);
    expect(describeAsk({ granted: false }, 'firefox')).toMatch(/choose Allow/);
    expect(describeAsk({ granted: false, error: 'boom' }, 'chromium')).toMatch(/boom/);
  });
});
