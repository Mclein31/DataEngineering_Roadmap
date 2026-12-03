/** Types shared by the lazy CodeMirror editor and its callers (kept apart so importing them never pulls CodeMirror in). */

export type EditorLanguage = 'sql' | 'python';

export interface CodeEditorHandle {
  focus(): void;
  /** Insert text at the cursor (replacing the selection) and focus the editor. */
  insertText(text: string): void;
  /** The selected text, or null when the selection is empty. */
  getSelection(): string | null;
}

export interface CodeEditorProps {
  value: string;
  onChange?: (value: string) => void;
  language: EditorLanguage;
  /** SQL completion schema: table -> column names. */
  sqlSchema?: Record<string, string[]>;
  /** Cmd/Ctrl+Enter. Receives the selected text when there is a selection. */
  onRun?: (selection: string | null) => void;
  /** Shift+Cmd/Ctrl+Enter. */
  onSubmit?: () => void;
  /** Cmd/Ctrl+S. */
  onSave?: () => void;
  onFocus?: () => void;
  readOnly?: boolean;
  /** Accessible name of the editing surface, e.g. "SQL editor". */
  ariaLabel: string;
  /** Minimum editor height in px (default 160). */
  minHeight?: number;
  /** Fill the parent's height instead of growing with content. */
  fill?: boolean;
  className?: string;
}
