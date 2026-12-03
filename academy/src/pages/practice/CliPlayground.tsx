/**
 * Free shell playground over a sample home directory (logs, CSVs, a git repo). The terminal is the input.
 * Commands are saved and replayed on return (the shell is deterministic), so the session's files come back.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Shell } from '../../engines/types';
import { PageHeader } from '../../components/ui/Page';
import { EngineStatus, FilesPanel, Terminal, icons, snapshotFiles, useTaskStatus, type TermLine, type TerminalHandle } from '../../components/workbench';
import { buildPlaygroundShell } from './cliHome';
import { CLI_SUGGESTIONS } from './samples';
import { isStringArray, readStored, removeStored, writeStored } from './storage';

const CMDS_KEY = 'cli:commands';
const MAX_SAVED = 1000;

export default function CliPlayground() {
  const { status, track } = useTaskStatus();
  const [shell, setShell] = useState<Shell | null>(null);
  const [initial, setInitial] = useState<TermLine[]>([]);
  const [version, setVersion] = useState(0);
  const [live, setLive] = useState('');
  const commands = useRef<string[]>([]);
  const term = useRef<TerminalHandle>(null);

  const start = useCallback(async (saved: string[]) => {
    const { shell: sh, lines } = await track(() => buildPlaygroundShell(saved), { label: 'Starting the shell…', expectedMs: 400 });
    commands.current = [...saved];
    setInitial(
      saved.length
        ? [{ kind: 'info', text: `Restored your session: replayed ${saved.length} command${saved.length === 1 ? '' : 's'}. Reset gives you a fresh home directory.` }, ...lines]
        : [{ kind: 'info', text: 'Sample home directory: logs/, data/, projects/etl-pipeline (a git repo) and notes.txt. Type help for the command list.' }],
    );
    setShell(sh);
    setVersion((v) => v + 1);
  }, [track]);

  useEffect(() => {
    void start(readStored<string[]>(CMDS_KEY, [], isStringArray)).catch(() => undefined);
  }, [start]);

  const onCommand = useCallback((line: string) => {
    if (line.trim()) {
      commands.current.push(line);
      if (commands.current.length <= MAX_SAVED) writeStored(CMDS_KEY, commands.current);
    }
    setVersion((v) => v + 1);
  }, []);

  const reset = async () => {
    removeStored(CMDS_KEY);
    await start([]).catch(() => undefined);
    setLive('Fresh shell with the sample home directory.');
    term.current?.focus();
  };

  // eslint-disable-next-line react-hooks/exhaustive-deps
  const files = useMemo(() => snapshotFiles(shell).filter((f) => f.path.startsWith('~/') && !f.path.includes('/.git/')), [shell, version]);

  return (
    <div className="page practice pr-wide">
      <PageHeader
        title="Shell playground"
        lead="A Linux-style shell over a sample home directory. It is simulated in the browser: nothing touches your real files."
        actions={
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => void reset()}>
            <icons.IconReset /> Reset home directory
          </button>
        }
      />

      <div className="pr-split">
        <div className="pr-split-main">
          <Terminal ref={term} shell={shell} initialLines={initial} onCommand={onCommand} ariaLabel="Shell playground" minHeight={380} />
          <p className="wb-shortcuts pr-term-keys" aria-hidden="true">
            <span><kbd>↑</kbd><kbd>↓</kbd> history</span>
            <span><kbd>Tab</kbd> complete</span>
            <span><kbd>Ctrl+L</kbd> clear</span>
            <span><kbd>Ctrl+C</kbd> cancel line</span>
          </p>
          <EngineStatus status={status} onRetry={() => void start(commands.current).catch(() => undefined)} />

          <section className="pr-files-section" aria-labelledby="pr-cli-files">
            <h2 id="pr-cli-files" className="pr-section-title">
              Files in your home directory <span className="pr-muted tabular">{files.length}</span>
            </h2>
            <div className="wb-output-body pr-files-body">
              <FilesPanel files={files} emptyLabel="Your home directory is empty." />
            </div>
          </section>
          <p className="sr-only" role="status" aria-live="polite">
            {live}
          </p>
        </div>

        <aside className="pr-split-side" aria-label="Commands to try">
          <section className="pr-side-section" aria-labelledby="pr-cli-try">
            <h2 id="pr-cli-try" className="pr-side-title">Try these</h2>
            <ul className="pr-examples">
              {CLI_SUGGESTIONS.map((s) => (
                <li key={s.command}>
                  <button type="button" className="pr-example" onClick={() => term.current?.type(s.command)} disabled={!shell}>
                    <code className="pr-example-cmd">{s.command}</code>
                    <span className="pr-example-desc">{s.what}</span>
                  </button>
                </li>
              ))}
            </ul>
            <p className="pr-side-note">A click puts the command on the prompt; press Enter to run it.</p>
          </section>
        </aside>
      </div>
    </div>
  );
}
