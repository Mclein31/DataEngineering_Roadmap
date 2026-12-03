/**
 * Shell exercise: the terminal is the input. Commands are saved as the draft and replayed on return
 * (the shell is deterministic), so the session's files come back exactly as they were. Check grades the shell state.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { CliExercise, ExecutionTier } from '../../content/types';
import type { GradeResult, Shell } from '../../engines/types';
import { progress } from '../../state';
import { EngineStatus } from './EngineStatus';
import { loadCliModule, useTaskStatus } from './engines';
import { ActionBar, GradeNote, TaskPane } from './ExerciseParts';
import { FilesPanel, type VirtualFile } from './FilesPanel';
import { OutputPanel } from './OutputPanel';
import { ResultsPanel } from './ResultsPanel';
import { HOME, Terminal, linesFor, promptFor, type TermLine, type TerminalHandle } from './Terminal';
import { exerciseXp, useExercise, type GradeOutcome } from './useExercise';
import { WorkbenchFrame } from './WorkbenchFrame';

/** Build a shell from a filesystem and replay saved commands into it. */
export async function buildShell(fs: Record<string, string>, cwd: string | undefined, commands: string[]): Promise<{ shell: Shell; lines: TermLine[] }> {
  const { createShell } = await loadCliModule();
  const shell = createShell(fs, cwd);
  const lines: TermLine[] = [];
  for (const cmd of commands) {
    if (cmd.trim() === 'clear') {
      lines.length = 0;
      continue;
    }
    const prompt = promptFor(shell.cwd);
    try {
      lines.push(...linesFor(prompt, cmd, shell.exec(cmd)));
    } catch (e) {
      lines.push({ kind: 'cmd', text: cmd, prompt }, { kind: 'err', text: String(e) });
    }
  }
  return { shell, lines };
}

export function snapshotFiles(shell: Shell | null, home = HOME): VirtualFile[] {
  if (!shell) return [];
  const snap = shell.snapshot();
  return Object.entries(snap)
    .filter(([, c]) => c !== null)
    .map(([p, c]) => ({ path: p.startsWith(`${home}/`) ? `~/${p.slice(home.length + 1)}` : p, content: c }))
    .sort((a, b) => a.path.localeCompare(b.path));
}

const splitCommands = (draft: string | undefined) => (draft ? draft.split('\n').filter((l) => l.length > 0) : []);

export function CliWorkbench({
  exercise: ex,
  onGraded,
  compact,
  tier,
  headingLevel,
  examMode,
}: {
  exercise: CliExercise;
  onGraded?: (r: GradeResult) => void;
  compact?: boolean;
  tier?: ExecutionTier;
  headingLevel?: 1 | 2 | 3 | 4;
  /** Exam attempt: no hints, no solution, nothing written to the exercise record. */
  examMode?: boolean;
}) {
  // For shell exercises the "code" is the list of commands typed (one per line); the starter is not run.
  const keepDraft = useCallback((v: string | undefined) => v ?? '', []);
  const st = useExercise(ex, keepDraft, { examMode });
  const { status, track } = useTaskStatus();
  const [shell, setShell] = useState<Shell | null>(null);
  const [initial, setInitial] = useState<TermLine[]>([]);
  const [version, setVersion] = useState(0); // bumps when files may have changed
  const [grading, setGrading] = useState(false);
  const [outcome, setOutcome] = useState<GradeOutcome | null>(null);
  const [tab, setTab] = useState('checks');
  const [live, setLive] = useState('');
  const term = useRef<TerminalHandle>(null);
  const commands = useRef<string[]>([]);
  const builtFor = useRef<string | null>(null);

  const start = useCallback(async (cmds: string[]) => {
    const { shell: sh, lines } = await track(() => buildShell(ex.fs, ex.cwd, cmds), { label: 'Starting the shell…', expectedMs: 400 });
    commands.current = [...cmds];
    const restored: TermLine[] = cmds.length
      ? [{ kind: 'info', text: `Restored your session: replayed ${cmds.length} command${cmds.length === 1 ? '' : 's'}.` }, ...lines]
      : [];
    setInitial(restored);
    setShell(sh);
    setVersion((v) => v + 1);
  }, [ex.fs, ex.cwd, track]);

  // Build once the stored draft is known (the store hydrates asynchronously) and again when the exercise changes.
  useEffect(() => {
    const sig = `${ex.id}`;
    if (builtFor.current === sig) return;
    builtFor.current = sig;
    void start(splitCommands(st.code)).catch(() => {
      builtFor.current = null;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ex.id, start]);

  // If the saved commands arrive after the shell was built empty (first paint before hydration), replay them.
  useEffect(() => {
    const saved = splitCommands(st.code);
    if (shell && commands.current.length === 0 && saved.length > 0) void start(saved).catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [st.code, shell]);

  const onCommand = useCallback((line: string) => {
    if (line.trim()) commands.current.push(line);
    st.setCode(commands.current.join('\n'));
    setVersion((v) => v + 1);
  }, [st]);

  const doCheck = useCallback(async () => {
    if (!shell) return;
    setGrading(true);
    setTab('checks');
    try {
      const { gradeCli } = await loadCliModule();
      const result = gradeCli(ex, shell);
      const o = st.recordGrade(result, commands.current.join('\n'));
      setOutcome(o);
      setLive(result.passed ? 'All checks passed.' : `${result.checks.filter((c) => c.passed).length} of ${result.checks.length} checks passed.`);
      onGraded?.(result);
    } finally {
      setGrading(false);
    }
  }, [shell, ex, st, onGraded]);

  const doReset = useCallback(async () => {
    commands.current = [];
    progress.saveDraft(ex.id, '');
    st.setCode('');
    setOutcome(null);
    await start([]).catch(() => undefined);
    setLive('Fresh shell with the starting files.');
    term.current?.focus();
  }, [ex.id, st, start]);

  // eslint-disable-next-line react-hooks/exhaustive-deps
  const files = useMemo(() => snapshotFiles(shell), [shell, version]);
  const starterLine = ex.starter.trim() && !ex.starter.includes('\n') && !ex.starter.trim().startsWith('#') ? ex.starter.trim() : '';
  useEffect(() => {
    if (shell && starterLine && commands.current.length === 0) term.current?.type(starterLine);
  }, [shell, starterLine]);

  return (
    <WorkbenchFrame
      title={ex.title}
      headingLevel={headingLevel}
      kind="cli"
      difficulty={ex.difficulty}
      tier={tier}
      solved={st.solved}
      xp={exerciseXp(ex)}
      compact={compact}
      examMode={examMode}
      status={live}
      task={<TaskPane ex={ex} st={st} solutionLanguage="bash" />}
      work={
        <>
          <Terminal
            ref={term}
            shell={shell}
            initialLines={initial}
            onCommand={onCommand}
            ariaLabel={`Terminal for ${ex.title}`}
            minHeight={compact ? 220 : 300}
          />
          <p className="wb-shortcuts" aria-hidden="true">
            <span><kbd>↑</kbd><kbd>↓</kbd> history</span>
            <span><kbd>Tab</kbd> complete</span>
            <span><kbd>Ctrl+L</kbd> clear</span>
            <span><kbd>Ctrl+C</kbd> cancel line</span>
          </p>
          <ActionBar ex={ex} st={st} running={false} grading={grading} onCheck={() => void doCheck()} onReset={() => void doReset()} />
          <EngineStatus status={status} onRetry={() => void start(commands.current).catch(() => undefined)} />
          <OutputPanel
            idBase={`wb-${ex.id}`}
            label={`Output for ${ex.title}`}
            active={tab}
            onChange={setTab}
            tabs={[
              {
                id: 'checks',
                label: 'Checks',
                badge: outcome ? <span className="wb-tab-badge tabular" data-passed={outcome.result.passed || undefined}>{Math.round(outcome.result.score * 100)}%</span> : null,
                content: (
                  <ResultsPanel
                    result={outcome?.result ?? null}
                    grading={grading}
                    note={<GradeNote outcome={outcome} />}
                    empty={<>Check looks at the files, folders and output of your session ({ex.checks.length} {ex.checks.length === 1 ? 'check' : 'checks'}).</>}
                  />
                ),
              },
              {
                id: 'files',
                label: 'Files',
                badge: <span className="wb-tab-count tabular">{files.length}</span>,
                content: <FilesPanel files={files} emptyLabel="The filesystem is empty." />,
              },
            ]}
          />
        </>
      }
    />
  );
}
