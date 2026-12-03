/**
 * The public editor component: loads CodeMirror on first render (its own chunk) and shows the code
 * in a same-size static block meanwhile, so the layout does not shift when the editor arrives.
 */
import { Component, Suspense, forwardRef, lazy, useState, type ReactNode } from 'react';
import type { CodeEditorHandle, CodeEditorProps } from './editorTypes';

const loadEditor = () => import('./CodeEditor');

function Fallback({ value, minHeight = 160, fill }: Pick<CodeEditorProps, 'value' | 'minHeight' | 'fill'>) {
  const lines = value.split('\n');
  return (
    <div className={`wb-editor wb-editor--static${fill ? ' wb-editor--fill' : ''}`} style={{ minHeight }} aria-busy="true">
      <pre className="wb-editor-static" tabIndex={0} aria-label="Code, editor is loading">
        {lines.map((l, i) => (
          <span key={i} className="wb-editor-static-line">
            <span className="wb-editor-static-gutter" aria-hidden="true">{i + 1}</span>
            {l || ' '}
            {'\n'}
          </span>
        ))}
      </pre>
    </div>
  );
}

class LoadBoundary extends Component<{ onRetry: () => void; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    if (this.state.failed) {
      return (
        <div className="wb-editor wb-editor--error" role="alert">
          <p>The code editor could not be loaded{typeof navigator !== 'undefined' && !navigator.onLine ? ' because you are offline' : ''}.</p>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => {
              this.setState({ failed: false });
              this.props.onRetry();
            }}
          >
            Retry
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

export const CodeEditor = forwardRef<CodeEditorHandle, CodeEditorProps>(function LazyCodeEditor(props, ref) {
  // A new lazy() per attempt: React caches a rejected import, so retrying needs a fresh component.
  const [attempt, setAttempt] = useState(0);
  const [Impl, setImpl] = useState(() => lazy(loadEditor));
  return (
    <LoadBoundary
      key={attempt}
      onRetry={() => {
        setImpl(() => lazy(loadEditor));
        setAttempt((a) => a + 1);
      }}
    >
      <Suspense fallback={<Fallback value={props.value} minHeight={props.minHeight} fill={props.fill} />}>
        <Impl ref={ref} {...props} />
      </Suspense>
    </LoadBoundary>
  );
});

/** Start downloading the editor chunk early (e.g. on hover of a link that opens a workbench). */
export function preloadEditor(): void {
  void loadEditor().catch(() => undefined);
}
