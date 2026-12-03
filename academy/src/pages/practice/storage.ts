/**
 * Playground state kept in localStorage (code, query tabs, history, shell commands). It is scratch work, not
 * progress, so it stays out of the synced progress snapshot. Every read tolerates missing or corrupt values.
 */
import { useCallback, useEffect, useRef, useState } from 'react';

const PREFIX = 'academy:practice:';

export function readStored<T>(key: string, fallback: T, valid?: (v: unknown) => v is T): T {
  try {
    const raw = localStorage.getItem(PREFIX + key);
    if (raw === null) return fallback;
    const v: unknown = JSON.parse(raw);
    if (valid && !valid(v)) return fallback;
    return v as T;
  } catch {
    return fallback;
  }
}

/** Returns false when the browser refused to store (quota or privacy mode). */
export function writeStored(key: string, value: unknown): boolean {
  try {
    localStorage.setItem(PREFIX + key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

export function removeStored(key: string): void {
  try {
    localStorage.removeItem(PREFIX + key);
  } catch {
    /* nothing stored, nothing to remove */
  }
}

/**
 * State mirrored to localStorage, written shortly after the last change (and on unmount), so typing in an
 * editor does not serialise on every keystroke. `saveNow` writes immediately (Cmd/Ctrl+S).
 */
export function useStoredState<T>(key: string, initial: T | (() => T), valid?: (v: unknown) => v is T, delayMs = 500) {
  const [value, setValue] = useState<T>(() => readStored(key, typeof initial === 'function' ? (initial as () => T)() : initial, valid));
  const latest = useRef(value);
  latest.current = value;
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [saved, setSaved] = useState(true);

  const saveNow = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    writeStored(key, latest.current);
    setSaved(true);
  }, [key]);

  const set = useCallback((next: T | ((prev: T) => T)) => {
    setValue((prev) => {
      const v = typeof next === 'function' ? (next as (p: T) => T)(prev) : next;
      latest.current = v;
      return v;
    });
    setSaved(false);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      timer.current = null;
      writeStored(key, latest.current);
      setSaved(true);
    }, delayMs);
  }, [key, delayMs]);

  useEffect(() => () => {
    if (timer.current) {
      clearTimeout(timer.current);
      writeStored(key, latest.current);
    }
  }, [key]);

  return [value, set, { saveNow, saved }] as const;
}

export const isString = (v: unknown): v is string => typeof v === 'string';
export const isStringArray = (v: unknown): v is string[] => Array.isArray(v) && v.every((x) => typeof x === 'string');
