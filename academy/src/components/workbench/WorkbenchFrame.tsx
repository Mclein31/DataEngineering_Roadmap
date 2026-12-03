/** Shared layout of every exercise kind: header, task column (prompt, hints, solution), work column (editor/terminal, actions, output). */
import type { ReactNode } from 'react';
import type { Difficulty, ExecutionTier } from '../../content/types';
import { useScrollTabIndex } from './scrollFocus';
import { IconBox, IconBrowser, IconCircleCheck, IconCloud, IconLaptop } from './icons';

export const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
export const MOD = isMac ? '⌘' : 'Ctrl+';
export const SHIFT = isMac ? '⇧' : 'Shift+';
export const ENTER = isMac ? '↵' : 'Enter';

const TIER: Record<ExecutionTier, { label: string; title: string; Icon: typeof IconBrowser }> = {
  browser: { label: 'Runs in your browser', title: 'Runs entirely in this browser tab. Nothing is installed or sent anywhere.', Icon: IconBrowser },
  local: { label: 'Local machine', title: 'Needs tools installed on your own computer.', Icon: IconLaptop },
  container: { label: 'Docker', title: 'Runs in a Docker container on your computer.', Icon: IconBox },
  cloud: { label: 'Cloud account', title: 'Needs a cloud account; mind the free-tier limits.', Icon: IconCloud },
};

export function TierBadge({ tier = 'browser' }: { tier?: ExecutionTier }) {
  const t = TIER[tier];
  return (
    <span className="tier" data-tier={tier} title={t.title}>
      <t.Icon />
      {t.label}
    </span>
  );
}

const DIFF_LABEL: Record<Difficulty, string> = { beginner: 'Beginner', intermediate: 'Intermediate', advanced: 'Advanced' };

export function DifficultyMark({ level }: { level: Difficulty }) {
  const n = level === 'beginner' ? 1 : level === 'intermediate' ? 2 : 3;
  return (
    <span className="wb-diff" data-level={level} title={`Difficulty: ${DIFF_LABEL[level]}`}>
      <span className="wb-diff-bars" aria-hidden="true">
        {[1, 2, 3].map((i) => (
          <span key={i} data-on={i <= n || undefined} />
        ))}
      </span>
      {DIFF_LABEL[level]}
    </span>
  );
}

export const KIND_LABEL = { sql: 'SQL', python: 'Python', cli: 'Shell' } as const;

export function WorkbenchFrame({
  title,
  headingLevel = 3,
  kind,
  difficulty,
  tier,
  solved,
  xp,
  task,
  work,
  compact,
  status,
  examMode,
}: {
  title: string;
  headingLevel?: 1 | 2 | 3 | 4;
  kind: 'sql' | 'python' | 'cli';
  difficulty: Difficulty;
  tier?: ExecutionTier;
  solved: boolean;
  xp: number;
  task: ReactNode;
  work: ReactNode;
  compact?: boolean;
  /** Live region text (e.g. "All checks passed"). */
  status?: string;
  /** Exam attempt: shown in the header so the missing Hint and Solution buttons are explained. */
  examMode?: boolean;
}) {
  const [taskRef, taskTab] = useScrollTabIndex<HTMLDivElement>();
  const H = `h${headingLevel}` as 'h1' | 'h2' | 'h3' | 'h4';
  return (
    <div className={`wb${compact ? ' wb--compact' : ''}`} data-kind={kind}>
      <header className="wb-head">
        <H className="wb-title">{title}</H>
        <div className="wb-meta">
          <span className="wb-kind">{KIND_LABEL[kind]}</span>
          <DifficultyMark level={difficulty} />
          <span className="wb-xp tabular" title="XP for a full score">{xp} XP</span>
          <TierBadge tier={tier} />
          {examMode && <span className="pill">Exam: hints and solution are off</span>}
          {solved && (
            <span className="pill pill-success">
              <IconCircleCheck /> Solved
            </span>
          )}
        </div>
      </header>
      <div className="wb-body">
        <div className="wb-task" ref={taskRef} tabIndex={taskTab} role={taskTab === 0 ? 'region' : undefined} aria-label={taskTab === 0 ? `Task for ${title}` : undefined}>{task}</div>
        <div className="wb-work">{work}</div>
      </div>
      <p className="sr-only" role="status" aria-live="polite">
        {status}
      </p>
    </div>
  );
}

/** Small "Saved" indicator next to the editor. */
export function SaveIndicator({ state }: { state: 'idle' | 'pending' | 'saved' }) {
  if (state === 'idle') return null;
  return <span className="wb-save" data-state={state}>{state === 'pending' ? 'Editing…' : 'Draft saved'}</span>;
}

export function ShortcutHint({ run = true, check = true, save = true }: { run?: boolean; check?: boolean; save?: boolean }) {
  return (
    <p className="wb-shortcuts" aria-hidden="true">
      {run && (
        <span>
          <kbd>{MOD}{ENTER}</kbd> run
        </span>
      )}
      {check && (
        <span>
          <kbd>{SHIFT}{MOD}{ENTER}</kbd> check
        </span>
      )}
      {save && (
        <span>
          <kbd>{MOD}S</kbd> save
        </span>
      )}
      <span>
        <kbd>Esc</kbd><kbd>Tab</kbd> leave editor
      </span>
    </p>
  );
}
