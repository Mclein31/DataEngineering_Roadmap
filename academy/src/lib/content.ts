/**
 * The curriculum registry is large, so it is loaded as its own chunk after the shell paints.
 * `useContent()` suspends until it is there; `loadContent()` can be called to start it early.
 */
import type { Credential, Phase, Project } from '../content/types';

export interface ContentRegistry {
  phases: Phase[];
  projects: Project[];
  credentials: Credential[];
}

let loaded: ContentRegistry | null = null;
let pending: Promise<ContentRegistry> | null = null;
let failure: unknown = null;

export function loadContent(): Promise<ContentRegistry> {
  if (!pending) {
    pending = import('../content').then(
      (m) => {
        loaded = {
          phases: [...(m.phases ?? [])].filter(Boolean).sort((a, b) => a.number - b.number),
          projects: [...(m.projects ?? [])].filter(Boolean),
          credentials: [...(m.credentials ?? [])].filter(Boolean),
        };
        return loaded;
      },
      (err: unknown) => {
        failure = err;
        pending = null;
        throw err;
      },
    );
  }
  return pending;
}

/** Suspends (throws the pending promise) until the curriculum is loaded. */
export function useContent(): ContentRegistry {
  if (loaded) return loaded;
  if (failure) {
    const err = failure;
    failure = null;
    throw err;
  }
  throw loadContent();
}

/** For tests: inject a registry without the dynamic import. */
export function setContentForTests(c: ContentRegistry | null): void {
  loaded = c;
  pending = c ? Promise.resolve(c) : null;
  failure = null;
}
