import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  applyServiceWorkerUpdate,
  registerServiceWorker,
  registerServiceWorkerRuntime,
  requestPersistentStorage,
  storageEstimate,
} from './register';

type Listener = (event?: unknown) => void;

function makeEventTarget() {
  const listeners = new Map<string, Listener[]>();
  return {
    addEventListener(type: string, cb: Listener) {
      const list = listeners.get(type) ?? [];
      list.push(cb);
      listeners.set(type, list);
    },
    emit(type: string) {
      for (const cb of listeners.get(type) ?? []) cb();
    },
  };
}

describe('pwa/register', () => {
  const originalServiceWorker = Object.getOwnPropertyDescriptor(navigator, 'serviceWorker');
  const originalStorage = Object.getOwnPropertyDescriptor(navigator, 'storage');

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    if (originalServiceWorker) {
      Object.defineProperty(navigator, 'serviceWorker', originalServiceWorker);
    } else {
      delete (navigator as unknown as Record<string, unknown>).serviceWorker;
    }
    if (originalStorage) {
      Object.defineProperty(navigator, 'storage', originalStorage);
    } else {
      delete (navigator as unknown as Record<string, unknown>).storage;
    }
  });

  it('registerServiceWorker is a no-op outside production builds', async () => {
    const registerMock = vi.fn();
    Object.defineProperty(navigator, 'serviceWorker', {
      configurable: true,
      value: { register: registerMock, controller: {} },
    });

    const result = await registerServiceWorker();
    expect(result).toBeNull();
    expect(registerMock).not.toHaveBeenCalled();
  });

  it('registers ./sw.js with relative scope and notifies when a waiting worker exists', async () => {
    const regEvents = makeEventTarget();
    const registration = {
      waiting: { postMessage: vi.fn() },
      installing: null,
      addEventListener: regEvents.addEventListener,
    } as unknown as ServiceWorkerRegistration;

    const registerMock = vi.fn().mockResolvedValue(registration);
    Object.defineProperty(navigator, 'serviceWorker', {
      configurable: true,
      value: { register: registerMock, controller: {} },
    });

    const onUpdate = vi.fn();
    const result = await registerServiceWorkerRuntime(onUpdate);

    expect(result).toBe(registration);
    expect(registerMock).toHaveBeenCalledWith('./sw.js', { scope: './' });
    expect(onUpdate).toHaveBeenCalledTimes(1);
  });

  it('notifies via updatefound only when an existing controller is present', async () => {
    const regEvents = makeEventTarget();
    const workerEvents = makeEventTarget();
    const installingWorker = {
      state: 'installing',
      addEventListener: workerEvents.addEventListener,
    };
    const registration = {
      waiting: null as ServiceWorker | null,
      installing: installingWorker as unknown as ServiceWorker | null,
      addEventListener: regEvents.addEventListener,
    };

    const swContainer = {
      register: vi.fn().mockResolvedValue(registration as unknown as ServiceWorkerRegistration),
      controller: null as unknown,
    };
    Object.defineProperty(navigator, 'serviceWorker', {
      configurable: true,
      value: swContainer,
    });

    const onUpdate = vi.fn();
    await registerServiceWorkerRuntime(onUpdate);

    // First install (no controller): should NOT trigger update callback.
    regEvents.emit('updatefound');
    installingWorker.state = 'installed';
    workerEvents.emit('statechange');
    expect(onUpdate).not.toHaveBeenCalled();

    // Subsequent update with active controller (new installing worker): SHOULD trigger update callback.
    const nextWorkerEvents = makeEventTarget();
    const nextInstallingWorker = {
      state: 'installing',
      addEventListener: nextWorkerEvents.addEventListener,
    };
    registration.installing = nextInstallingWorker as unknown as ServiceWorker;
    swContainer.controller = {};
    regEvents.emit('updatefound');
    nextInstallingWorker.state = 'installed';
    nextWorkerEvents.emit('statechange');
    expect(onUpdate).toHaveBeenCalledTimes(1);
  });

  it('swallows registration errors gracefully', async () => {
    Object.defineProperty(navigator, 'serviceWorker', {
      configurable: true,
      value: { register: vi.fn().mockRejectedValue(new Error('SecurityError')), controller: null },
    });

    const result = await registerServiceWorkerRuntime();
    expect(result).toBeNull();
  });

  it('applyServiceWorkerUpdate posts SKIP_WAITING when a waiting worker exists', async () => {
    const postMessage = vi.fn();
    Object.defineProperty(navigator, 'serviceWorker', {
      configurable: true,
      value: {
        getRegistration: vi.fn().mockResolvedValue({ waiting: { postMessage } }),
      },
    });

    const applied = await applyServiceWorkerUpdate();
    expect(applied).toBe(true);
    expect(postMessage).toHaveBeenCalledWith({ type: 'SKIP_WAITING' });
  });

  it('storageEstimate delegates to navigator.storage.estimate and falls back to {}', async () => {
    Object.defineProperty(navigator, 'storage', {
      configurable: true,
      value: { estimate: vi.fn().mockResolvedValue({ usage: 1024, quota: 10240 }) },
    });
    await expect(storageEstimate()).resolves.toEqual({ usage: 1024, quota: 10240 });

    Object.defineProperty(navigator, 'storage', { configurable: true, value: undefined });
    await expect(storageEstimate()).resolves.toEqual({});
  });

  it('requestPersistentStorage checks persisted() first, then calls persist()', async () => {
    const persistMock = vi.fn().mockResolvedValue(true);
    const persistedMock = vi.fn().mockResolvedValueOnce(true).mockResolvedValueOnce(false);

    Object.defineProperty(navigator, 'storage', {
      configurable: true,
      value: { persisted: persistedMock, persist: persistMock },
    });

    await expect(requestPersistentStorage()).resolves.toBe(true);
    expect(persistMock).not.toHaveBeenCalled();

    await expect(requestPersistentStorage()).resolves.toBe(true);
    expect(persistMock).toHaveBeenCalledTimes(1);

    Object.defineProperty(navigator, 'storage', {
      configurable: true,
      value: { persist: vi.fn().mockRejectedValue(new Error('denied')) },
    });
    await expect(requestPersistentStorage()).resolves.toBe(false);
  });
});

describe('readPersisted / askForPersistence', () => {
  const setStorage = (value: unknown) => Object.defineProperty(navigator, 'storage', { configurable: true, value });

  it('readPersisted is tri-state', async () => {
    const { readPersisted } = await import('./register');
    setStorage(undefined);
    await expect(readPersisted()).resolves.toBeNull();
    setStorage({ persisted: vi.fn().mockResolvedValue(false) });
    await expect(readPersisted()).resolves.toBe(false);
    setStorage({ persisted: vi.fn().mockRejectedValue(new Error('x')) });
    await expect(readPersisted()).resolves.toBeNull();
  });

  it('askForPersistence always calls persist() and reports the re-read state', async () => {
    const { askForPersistence } = await import('./register');
    const persist = vi.fn().mockResolvedValue(true);
    setStorage({ persisted: vi.fn().mockResolvedValue(true), persist });
    await expect(askForPersistence()).resolves.toEqual({ granted: true, persisted: true });
    expect(persist).toHaveBeenCalledTimes(1);

    setStorage({ persisted: vi.fn().mockResolvedValue(false), persist: vi.fn().mockResolvedValue(false) });
    await expect(askForPersistence()).resolves.toEqual({ granted: false, persisted: false });

    setStorage({ persisted: vi.fn().mockResolvedValue(false), persist: vi.fn().mockRejectedValue(new Error('denied')) });
    await expect(askForPersistence()).resolves.toMatchObject({ granted: false, error: 'denied' });

    setStorage({});
    await expect(askForPersistence()).resolves.toMatchObject({ granted: false, error: expect.stringContaining('no navigator.storage.persist') });
  });
});
