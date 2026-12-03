/** Number, time and date formatting. Tabular figures are applied in CSS (.num). */

export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export const pct = (ratio: number) => `${Math.round(ratio * 100)}%`;

export const int = (n: number) => Math.round(n).toLocaleString('en-US');

/** 42 → "42 min", 80 → "1 h 20 min", 120 → "2 h". */
export function minutes(total: number): string {
  const m = Math.max(0, Math.round(total));
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  const rest = m % 60;
  return rest ? `${h} h ${rest} min` : `${h} h`;
}

/** Hours with one decimal when small: 1.5 → "1.5 h", 40 → "40 h". */
export function hours(h: number): string {
  if (!Number.isFinite(h) || h <= 0) return '0 h';
  return h < 10 ? `${Math.round(h * 10) / 10} h` : `${Math.round(h)} h`;
}

/** "mm:ss" or "h:mm:ss" for a countdown. */
export function clock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const mm = String(m).padStart(h ? 2 : 1, '0');
  const ss = String(sec).padStart(2, '0');
  return h ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

const DATE_FMT = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
const SHORT_FMT = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short' });
const TIME_FMT = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit' });

export const date = (iso: string | Date) => DATE_FMT.format(typeof iso === 'string' ? new Date(iso) : iso);
export const shortDate = (iso: string | Date) => SHORT_FMT.format(typeof iso === 'string' ? new Date(iso) : iso);
export const time = (iso: string | Date) => TIME_FMT.format(typeof iso === 'string' ? new Date(iso) : iso);

/** "Today", "Yesterday", "3 days ago", else a date. */
export function relativeDay(iso: string, now: Date = new Date()): string {
  const d = new Date(iso);
  const start = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const days = Math.round((start(now) - start(d)) / 86_400_000);
  if (days <= 0) return 'Today';
  if (days === 1) return 'Yesterday';
  if (days < 7) return `${days} days ago`;
  return date(d);
}

/** When a review card is due, in words. */
export function dueIn(iso: string, now: Date = new Date()): string {
  const due = new Date(iso);
  if (due.getTime() <= now.getTime()) return 'Due now';
  const start = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const days = Math.round((start(due) - start(now)) / 86_400_000);
  if (days === 0) return `Due at ${time(due)}`;
  if (days === 1) return 'Due tomorrow';
  return `Due in ${days} days`;
}
