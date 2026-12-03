/**
 * PWA service worker registration and storage persistence helpers.
 *
 * `registerServiceWorker` registers `./sw.js` with relative scope `./` only in
 * production builds (`import.meta.env.PROD`), and invokes `onUpdate` whenever
 * a newer service worker is waiting to activate.
 */

export const SW_URL = './sw.js';
export const SW_SCOPE = './';

function watchRegistration(reg: ServiceWorkerRegistration, onUpdate?: () => void): void {
  if (!onUpdate) return;

  if (reg.waiting && navigator.serviceWorker.controller) {
    onUpdate();
  }

  reg.addEventListener('updatefound', () => {
    const installing = reg.installing;
    if (!installing) return;
    installing.addEventListener('statechange', () => {
      if (installing.state === 'installed' && navigator.serviceWorker.controller) {
        onUpdate();
      }
    });
  });
}

/**
 * Core registration routine (factored out for direct testing alongside the
 * `import.meta.env.PROD` guard in `registerServiceWorker`).
 */
export async function registerServiceWorkerRuntime(
  onUpdate?: () => void,
): Promise<ServiceWorkerRegistration | null> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
    return null;
  }
  try {
    const reg = await navigator.serviceWorker.register(SW_URL, { scope: SW_SCOPE });
    watchRegistration(reg, onUpdate);
    return reg;
  } catch {
    return null;
  }
}

/**
 * Register the offline service worker in production builds (`import.meta.env.PROD`).
 * Uses a relative script URL and scope (`./`) so it works under any base path.
 */
export async function registerServiceWorker(
  onUpdate?: () => void,
): Promise<ServiceWorkerRegistration | null> {
  if (!import.meta.env.PROD) {
    return null;
  }
  return registerServiceWorkerRuntime(onUpdate);
}

/**
 * Ask a waiting service worker (if any) to activate immediately.
 */
export async function applyServiceWorkerUpdate(): Promise<boolean> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
    return false;
  }
  try {
    const reg = await navigator.serviceWorker.getRegistration(SW_SCOPE);
    if (!reg?.waiting) return false;
    reg.waiting.postMessage({ type: 'SKIP_WAITING' });
    return true;
  } catch {
    return false;
  }
}

/**
 * Return the browser's storage quota & usage estimate (e.g. for the profile page).
 */
export function storageEstimate(): Promise<StorageEstimate> {
  if (typeof navigator === 'undefined' || !navigator.storage?.estimate) {
    return Promise.resolve({});
  }
  return navigator.storage.estimate().catch(() => ({}));
}

/**
 * Request persistent storage so IndexedDB learning progress is not evicted
 * under storage pressure.
 */
export async function requestPersistentStorage(): Promise<boolean> {
  if (typeof navigator === 'undefined' || !navigator.storage) {
    return false;
  }
  try {
    if (navigator.storage.persisted && (await navigator.storage.persisted())) {
      return true;
    }
    if (navigator.storage.persist) {
      return await navigator.storage.persist();
    }
    return false;
  } catch {
    return false;
  }
}

/**
 * `navigator.storage.persisted()` as a tri-state: true / false, or null when the browser cannot say
 * (no Storage API, insecure context, or the call threw).
 */
export async function readPersisted(): Promise<boolean | null> {
  if (typeof navigator === 'undefined' || !navigator.storage?.persisted) return null;
  try {
    return await navigator.storage.persisted();
  } catch {
    return null;
  }
}

/**
 * Ask the browser for persistent storage right now, even if an earlier ask was refused, and report the real
 * state afterwards. Unlike `requestPersistentStorage` it never short-circuits and it surfaces errors, so the
 * UI can show the browser's actual answer. Call it from a click: Firefox only shows its prompt for a user gesture.
 */
export async function askForPersistence(): Promise<{ granted: boolean; persisted: boolean | null; error?: string }> {
  if (typeof navigator === 'undefined' || !navigator.storage?.persist) {
    return { granted: false, persisted: await readPersisted(), error: 'this browser has no navigator.storage.persist()' };
  }
  try {
    const granted = await navigator.storage.persist();
    const persisted = await readPersisted();
    return { granted: granted && persisted !== false, persisted };
  } catch (e) {
    return { granted: false, persisted: await readPersisted(), error: e instanceof Error ? e.message : 'the request failed' };
  }
}

/** Fired on `window` after anything may have changed the persisted() answer, so open panels re-read it. */
export const STORAGE_CHANGED_EVENT = 'academy:storage-changed';

/**
 * Can this page save files for offline use? Needs the production build (the worker is only registered there),
 * a secure context (HTTPS or localhost) and Cache Storage.
 */
export function offlineSupport(): { supported: boolean; reason: string } {
  if (!import.meta.env.PROD) {
    return {
      supported: false,
      reason: 'The development server does not register the offline worker. Run npm run build and npm run preview to try this.',
    };
  }
  if (typeof window === 'undefined' || !window.isSecureContext) {
    return { supported: false, reason: 'Offline use needs HTTPS or localhost; this address is neither.' };
  }
  if (!('serviceWorker' in navigator) || typeof caches === 'undefined') {
    return { supported: false, reason: 'This browser has no service worker or Cache Storage support.' };
  }
  return { supported: true, reason: '' };
}

/**
 * Resolve true once a service worker controls this page (it does after the first load has activated it),
 * false if none does within `timeoutMs`.
 */
export async function serviceWorkerControls(timeoutMs = 5000): Promise<boolean> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return false;
  if (navigator.serviceWorker.controller) return true;
  return new Promise<boolean>((resolve) => {
    const done = (v: boolean) => {
      clearTimeout(timer);
      navigator.serviceWorker.removeEventListener('controllerchange', onChange);
      resolve(v);
    };
    const onChange = () => done(!!navigator.serviceWorker.controller);
    const timer = setTimeout(() => done(!!navigator.serviceWorker.controller), timeoutMs);
    navigator.serviceWorker.addEventListener('controllerchange', onChange);
  });
}
