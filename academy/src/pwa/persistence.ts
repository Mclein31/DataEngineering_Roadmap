/**
 * What the browser does with this site's storage (learner progress in IndexedDB, offline files in Cache Storage),
 * and what the learner can do about it. Pure logic: the panel feeds in what the page can observe and renders the advice.
 *
 * Every rule below comes from an official source read on 2026-12-03 (see `PERSISTENCE_SOURCES`) or from the Chromium
 * source tree, and was checked in a headed Chrome for Testing 159 and Chrome 155 (see academy/docs/SETUP.md §11).
 * Where a rule could not be sourced, the text says so instead of guessing.
 */

export type BrowserFamily = 'chromium' | 'firefox' | 'safari' | 'other';

export interface BrowserInfo {
  family: BrowserFamily;
  /** Name shown to the learner, e.g. "Chrome", "Edge", "Firefox", "Safari". */
  name: string;
}

/** Where the learner opened the app from, as far as storage rules care. */
export type HostKind = 'localhost' | 'ip' | 'domain';

export interface StorageContext {
  browser: BrowserInfo;
  /** `navigator.storage.persisted()`; null when the browser cannot say. */
  persisted: boolean | null;
  /** True when `navigator.storage.persist` exists. */
  canAsk: boolean;
  hostname: string;
  protocol: string;
  /** Running as an installed app / web app window (display-mode: standalone). */
  standalone: boolean;
}

export interface StorageAdvice {
  status: 'persistent' | 'not-persistent' | 'unknown';
  headline: string;
  /** Plain explanation, one short paragraph. */
  detail: string;
  /** Ordered steps that can change the answer; empty when already persistent. */
  steps: string[];
  /** A warning about data loss the learner should act on (export a backup); null when none applies. */
  warning: string | null;
  /** Show "Ask the browser again". */
  canAsk: boolean;
  /** Show "Export progress now". */
  offerExport: boolean;
}

export const RULES_CHECKED_ON = '2026-12-03';

/** Official pages the advice rests on; each returned HTTP 200 when read on 2026-12-03. */
export const PERSISTENCE_SOURCES: { label: string; url: string }[] = [
  { label: 'MDN: StorageManager.persist()', url: 'https://developer.mozilla.org/en-US/docs/Web/API/StorageManager/persist' },
  { label: 'MDN: Storage quotas and eviction criteria', url: 'https://developer.mozilla.org/en-US/docs/Web/API/Storage_API/Storage_quotas_and_eviction_criteria' },
  { label: 'web.dev: Persistent storage', url: 'https://web.dev/articles/persistent-storage' },
  { label: 'WebKit: Updates to Storage Policy', url: 'https://webkit.org/blog/14403/updates-to-storage-policy/' },
  { label: 'WebKit: Tracking Prevention (7-day cap)', url: 'https://webkit.org/tracking-prevention/' },
  { label: 'Apple: Use Safari web apps on Mac', url: 'https://support.apple.com/en-us/104996' },
];

export function detectBrowser(userAgent: string, opts: { brave?: boolean } = {}): BrowserInfo {
  const ua = userAgent;
  if (/Firefox\/|FxiOS\//.test(ua)) return { family: /FxiOS\//.test(ua) ? 'safari' : 'firefox', name: 'Firefox' };
  if (opts.brave) return { family: 'chromium', name: 'Brave' };
  if (/Edg(e|A|iOS)?\//.test(ua)) return { family: /EdgiOS\//.test(ua) ? 'safari' : 'chromium', name: 'Edge' };
  if (/OPR\/|Opera/.test(ua)) return { family: 'chromium', name: 'Opera' };
  if (/Vivaldi\//.test(ua)) return { family: 'chromium', name: 'Vivaldi' };
  // Chrome on iOS ("CriOS") is WebKit underneath: WebKit's storage rules apply to it.
  if (/CriOS\//.test(ua)) return { family: 'safari', name: 'Chrome (on iOS)' };
  if (/Chrome\/|Chromium\//.test(ua)) return { family: 'chromium', name: /Chromium\//.test(ua) ? 'Chromium' : 'Chrome' };
  if (/Safari\//.test(ua) && /Version\//.test(ua)) return { family: 'safari', name: 'Safari' };
  return { family: 'other', name: 'This browser' };
}

export function classifyHost(hostname: string): HostKind {
  const h = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (h === 'localhost' || h.endsWith('.localhost')) return 'localhost';
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(h) || h.includes(':')) return 'ip';
  return 'domain';
}

const EXPORT_FIRST_NOTE = 'Progress is stored per address, so a different address starts empty: use Export progress now first, then Import progress on the new address.';

function evictionWarning(): string {
  return 'The browser may delete this site\'s data, including your progress and offline files, if the disk runs low. It deletes whole sites, least recently used first. A backup file protects you either way.';
}

function chromiumSteps(host: HostKind, secure: boolean, name: string): string[] {
  const ask = 'Come back here and press "Ask the browser again". Chromium never shows a prompt; it silently says yes or no.';
  if (host === 'localhost') {
    return [
      `${name} decides from site engagement, bookmarks and installed apps, all keyed by a site's registrable domain or IP address. The bare name "localhost" has neither, so ${name} will not grant it at this address (checked in Chrome for Testing 159 with the app installed and engagement at its maximum).`,
      `Open the same server by its IP address instead: change "localhost" to "127.0.0.1" in the address bar (same port). It is the same app; only the address differs. ${EXPORT_FIRST_NOTE}`,
      `Use the app there for about a day (the default threshold is 15 engagement points and at most 15 are added per day) or bookmark the page.`,
      ask,
    ];
  }
  if (host === 'ip') {
    return [
      `Use the app at this address for about a day (the default threshold is 15 engagement points and at most 15 are added per day), or bookmark the page.`,
      `Installing the app from the address bar does not help at an http address: Chromium counts installed apps only on https sites (checked: installing from http://127.0.0.1 left persisted() false).`,
      ask,
    ];
  }
  return [
    secure
      ? 'Install the app: click the install icon in the address bar (Chrome and Edge show one when the page can be installed). Chromium counts installed apps on https sites.'
      : 'Installing does not help at an http address: Chromium counts installed apps only on https sites. Serve the app over https to use that route.',
    'Or use the app regularly for about a day (default threshold: 15 engagement points, at most 15 added per day), or bookmark the page.',
    ask,
  ];
}

export function buildAdvice(ctx: StorageContext): StorageAdvice {
  const { browser, persisted, canAsk, standalone } = ctx;
  const host = classifyHost(ctx.hostname);
  const secure = ctx.protocol === 'https:';
  const safariCap = browser.family === 'safari' && !standalone;

  const safariWarning =
    'Safari deletes a site\'s script-written storage (IndexedDB, localStorage and service-worker caches) after 7 days of Safari use without you interacting with the site. ' +
    (host === 'localhost'
      ? 'WebKit\'s documentation lists no exception for localhost, so treat this address as covered. '
      : '') +
    'Apple documents an exemption for Home Screen web apps. Export a backup now and again at least once a week.';

  if (persisted === null || !canAsk) {
    return {
      status: 'unknown',
      headline: 'This browser cannot say whether storage is protected',
      detail: 'Persistent storage needs a secure context (https or localhost) and a browser that supports navigator.storage.persist().',
      steps: [],
      warning: safariCap ? safariWarning : evictionWarning(),
      canAsk: false,
      offerExport: true,
    };
  }

  if (persisted) {
    return {
      status: 'persistent',
      headline: 'Protected: the browser marked this site\'s storage persistent',
      detail:
        'Your progress and offline files are not cleared when the disk runs low; only you can remove them, from the browser\'s settings. A backup file is still the only copy that survives a browser reinstall or a different profile.',
      steps: [],
      warning: safariCap ? safariWarning : null,
      canAsk: false,
      offerExport: safariCap,
    };
  }

  const base = { status: 'not-persistent' as const, canAsk: true, offerExport: true };
  switch (browser.family) {
    case 'chromium':
      return {
        ...base,
        headline: 'Not protected yet: the browser has not marked this site\'s storage persistent',
        detail:
          'Your progress (IndexedDB) and offline files (Cache Storage) live in this site\'s storage, so they are the first to go when the disk runs low.' +
          (browser.name === 'Brave' ? ' Brave is built on Chromium; its own rules were not checked, only Chromium\'s.' : ''),
        steps: chromiumSteps(host, secure, browser.name),
        warning: evictionWarning(),
      };
    case 'firefox':
      return {
        ...base,
        headline: 'Not protected yet: Firefox has not marked this site\'s storage persistent',
        detail: 'Firefox asks you. Your progress (IndexedDB) and offline files (Cache Storage) live in this site\'s storage.',
        steps: [
          'Press "Ask the browser again" and choose Allow in the popup Firefox shows.',
          'If no popup appears, check this site\'s permissions in Firefox\'s site information panel.',
          'Firefox on the desktop cannot install this app as a web app without an extension, so asking is the route.',
        ],
        warning: evictionWarning(),
      };
    case 'safari':
      return {
        ...base,
        headline: 'Not protected yet: Safari has not marked this site\'s storage persistent',
        detail: 'Safari decides by itself, without a prompt. WebKit says it grants the request based on heuristics such as whether the site is opened as a web app.',
        steps: [
          'On macOS Sonoma 14 or later: in Safari choose File → Add to Dock, then open the app from the Dock or Spotlight (Apple Support: "Use Safari web apps on Mac").',
          'A web app keeps its own website data, separate from Safari (WebKit documents this for Home Screen web apps), so Export progress now here first and Import progress inside the web app.',
          'In the web app, come back here and press "Ask the browser again".',
        ],
        warning: safariCap ? `${safariWarning} ${evictionWarning()}` : evictionWarning(),
      };
    default:
      return {
        ...base,
        headline: 'Not protected yet: the browser has not marked this site\'s storage persistent',
        detail: 'This browser\'s rules are not documented here. Pressing the button asks it again; if it says no, rely on backups.',
        steps: ['Press "Ask the browser again".'],
        warning: evictionWarning(),
      };
  }
}

/** The sentence shown after the learner presses "Ask the browser again". */
export function describeAsk(result: { granted: boolean | null; error?: string }, family: BrowserFamily): string {
  if (result.error) return `The browser refused to answer: ${result.error}`;
  if (result.granted) return 'The browser said yes: storage is now persistent.';
  if (family === 'firefox') return 'The answer is still no. If Firefox showed a popup, you may have declined it; ask again and choose Allow.';
  return 'The browser said no. The steps above are what can change its answer; export a backup meanwhile.';
}
