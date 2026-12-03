/**
 * Global lesson search (combobox). ⌘K / Ctrl+K or "/" focuses it; arrows move, Enter opens, Esc closes.
 * Searches the content registry in the browser.
 */
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import type { ContentRegistry } from '../../lib/content';
import { searchLessons } from '../../lib/search';
import { lessonStatus, useProgress } from '../../state';
import { Icon } from '../ui/Icon';

interface Props {
  content: ContentRegistry | null;
  /** Called after a result is opened (closes the mobile search sheet). */
  onDone?: () => void;
  autoFocus?: boolean;
  /** Register the global ⌘K / "/" shortcut (only one instance should). */
  shortcut?: boolean;
}

const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);

export function SearchBox({ content, onDone, autoFocus, shortcut }: Props) {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const navigate = useNavigate();
  const snap = useProgress();
  const id = useId();
  const listId = `${id}-list`;

  const hits = useMemo(() => (content ? searchLessons(content.phases, query) : []), [content, query]);

  useEffect(() => {
    if (!shortcut) return;
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      const typing = !!t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || !!t.closest('.cm-editor'));
      if ((e.key === 'k' || e.key === 'K') && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        inputRef.current?.focus();
        inputRef.current?.select();
      } else if (e.key === '/' && !typing) {
        e.preventDefault();
        inputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [shortcut]);

  const go = (i: number) => {
    const hit = hits[i];
    if (!hit) return;
    navigate(hit.entry.path);
    setQuery('');
    setOpen(false);
    inputRef.current?.blur();
    onDone?.();
  };

  const showList = open && query.trim().length > 0;

  return (
    <div className="search" data-open={showList || undefined}>
      <Icon name="search" className="search-icon" />
      <input
        ref={inputRef}
        className="search-input"
        type="search"
        placeholder="Search lessons"
        aria-label="Search lessons"
        role="combobox"
        aria-expanded={showList}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={showList && hits[active] ? `${listId}-${active}` : undefined}
        value={query}
        autoFocus={autoFocus}
        onChange={(e) => {
          setQuery(e.target.value);
          setActive(0);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => window.setTimeout(() => setOpen(false), 120)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') {
            e.preventDefault();
            setActive((a) => Math.min(hits.length - 1, a + 1));
          } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            setActive((a) => Math.max(0, a - 1));
          } else if (e.key === 'Enter') {
            e.preventDefault();
            go(active);
          } else if (e.key === 'Escape') {
            if (query) setQuery('');
            else inputRef.current?.blur();
            setOpen(false);
            onDone?.();
          }
        }}
      />
      {shortcut && !query && (
        <span className="search-hint" aria-hidden="true">
          <span className="kbd">{isMac ? '⌘' : 'Ctrl'}</span>
          <span className="kbd">K</span>
        </span>
      )}
      <div className="search-results" id={listId} role="listbox" aria-label="Lessons" hidden={!showList}>
        {!content && <div className="search-empty">Loading the curriculum…</div>}
        {content && hits.length === 0 && (
          <div className="search-empty">
            No lesson matches “{query.trim()}”. Try a tool or concept, such as “window”, “Parquet” or “Kafka”.
          </div>
        )}
        {hits.map((h, i) => {
          const status = lessonStatus(snap, h.entry.lesson.id);
          return (
            <div
              key={h.entry.lesson.id}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={i === active}
              className="search-hit"
              onMouseDown={(e) => {
                e.preventDefault();
                go(i);
              }}
              onMouseEnter={() => setActive(i)}
            >
              <span className="search-hit-title">
                {h.entry.lesson.title}
                {status === 'complete' && <Icon name="check" className="search-hit-done" label="Completed" />}
              </span>
              <span className="search-hit-path">
                Phase {h.entry.phase.number} · {h.entry.module.title}
              </span>
              {h.snippet && <span className="search-hit-snippet">{h.snippet}</span>}
            </div>
          );
        })}
      </div>
    </div>
  );
}
