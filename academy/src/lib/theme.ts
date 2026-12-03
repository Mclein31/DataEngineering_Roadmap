/** Theme: <html data-theme> set from the stored setting; "system" removes the attribute so the OS decides. */
import { useEffect, useSyncExternalStore } from 'react';

export type ThemeSetting = 'system' | 'light' | 'dark';
const LOCAL_KEY = 'academy-theme';

export function applyTheme(theme: ThemeSetting): void {
  const root = document.documentElement;
  if (theme === 'system') root.removeAttribute('data-theme');
  else root.setAttribute('data-theme', theme);
  try {
    localStorage.setItem(LOCAL_KEY, theme);
  } catch {
    /* private mode */
  }
  window.dispatchEvent(new Event('academy-themechange'));
}

/** Apply the last theme before React renders, to avoid a flash of the wrong theme. */
export function applyStoredThemeEarly(): void {
  try {
    const t = localStorage.getItem(LOCAL_KEY);
    if (t === 'light' || t === 'dark') document.documentElement.setAttribute('data-theme', t);
  } catch {
    /* ignore */
  }
}

const media = () => window.matchMedia('(prefers-color-scheme: dark)');

function subscribe(cb: () => void): () => void {
  const m = media();
  m.addEventListener('change', cb);
  window.addEventListener('academy-themechange', cb);
  return () => {
    m.removeEventListener('change', cb);
    window.removeEventListener('academy-themechange', cb);
  };
}

function resolved(): 'light' | 'dark' {
  const attr = document.documentElement.getAttribute('data-theme');
  if (attr === 'light' || attr === 'dark') return attr;
  return media().matches ? 'dark' : 'light';
}

/** The theme actually showing (system resolved), re-rendering when it changes. */
export function useResolvedTheme(): 'light' | 'dark' {
  return useSyncExternalStore(subscribe, resolved, () => 'light');
}

/** Keep <html data-theme> in step with the stored setting. */
export function useApplyTheme(theme: ThemeSetting): void {
  useEffect(() => {
    applyTheme(theme);
  }, [theme]);
}
