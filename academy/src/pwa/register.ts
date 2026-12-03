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
