/** The CLI playground's shell: sample home directory, a sample git repo with history, and replay of saved commands. */
import type { Shell } from '../../engines/types';
import { linesFor, promptFor, type TermLine } from '../../components/workbench/Terminal';
import { CLI_HOME_FILES, CLI_SETUP_COMMANDS } from './samples';

/**
 * Wrap a shell so the commands run before this call (the silent setup) are not part of the learner's
 * history or transcript. Everything else passes straight through.
 */
export function hideSetup(shell: Shell): Shell {
  const historyStart = shell.history.length;
  const transcriptStart = shell.transcript.length;
  return {
    exec: (line) => shell.exec(line),
    get cwd() {
      return shell.cwd;
    },
    get history() {
      return shell.history.slice(historyStart);
    },
    get transcript() {
      return shell.transcript.slice(transcriptStart);
    },
    snapshot: () => shell.snapshot(),
    complete: (partial) => shell.complete(partial),
  };
}

/** Fresh playground shell, then the learner's saved commands replayed into it (the shell is deterministic). */
export async function buildPlaygroundShell(saved: string[]): Promise<{ shell: Shell; lines: TermLine[] }> {
  // Same module (and chunk) the workbench loads, so the shell engine is fetched once.
  const { createShell } = await import('../../engines/cli');
  const raw = createShell(CLI_HOME_FILES);
  for (const cmd of CLI_SETUP_COMMANDS) raw.exec(cmd);
  const shell = hideSetup(raw);
  const lines: TermLine[] = [];
  for (const cmd of saved) {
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
