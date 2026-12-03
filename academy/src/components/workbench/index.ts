/**
 * Exercise workbench and building blocks for the practice pages.
 * CodeMirror and every engine load lazily: importing this module does not pull them into a bundle.
 */
export { ExerciseWorkbench, type ExerciseWorkbenchProps } from './ExerciseWorkbench';
export { CodeEditor, preloadEditor } from './LazyCodeEditor';
export type { CodeEditorHandle, CodeEditorProps, EditorLanguage } from './editorTypes';
export { SqlResultTable, DISPLAY_ROW_CAP } from './SqlResultTable';
export { SqlOutput } from './SqlOutput';
export { SchemaExplorer, useSqlSchema, completionSchema, type SchemaTable } from './SchemaExplorer';
export { Terminal, promptFor, linesFor, HOME, type TermLine, type TerminalHandle } from './Terminal';
export { ResultsPanel } from './ResultsPanel';
export { HintsList, SolutionBlock } from './HintsPanel';
export { OutputPanel, type OutputTab } from './OutputPanel';
export { EngineStatus } from './EngineStatus';
export { PythonConsole, usePythonRunner } from './PythonConsole';
export { FilesPanel, mergeRunFiles, downloadText, type VirtualFile } from './FilesPanel';
export { TierBadge, DifficultyMark, KIND_LABEL } from './WorkbenchFrame';
export { buildShell, snapshotFiles } from './CliWorkbench';
export {
  loadSqlModule,
  loadCliModule,
  ensureSqlSession,
  resetSqlSession,
  dropSqlSession,
  retainSqlSession,
  releaseSqlSession,
  isSqlSessionOpen,
  wasSqlOpened,
  useTaskStatus,
  errorMessage,
} from './engines';
export { toCsv, csvToSql, parseCsv } from './csv';
export { formatMs, formatCount, mutates, touchesSchema, relativeTime } from './format';
export * as icons from './icons';
