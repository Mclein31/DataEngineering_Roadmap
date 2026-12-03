/**
 * Renders lesson Markdown. Adds behaviour the static HTML cannot have:
 * copy buttons on code, in-page anchors that work under HashRouter (?section=id),
 * and mermaid diagrams rendered only when they scroll into view (re-themed on theme change).
 */
import { useEffect, useMemo, useRef, type MouseEvent } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { renderMarkdown } from '../../lib/markdown';
import { renderMermaidBlock } from '../../lib/mermaid';
import { useResolvedTheme } from '../../lib/theme';

interface Props {
  md: string;
  className?: string;
  /** `#` in the source renders as h(1 + offset). Default 1 (lesson page owns the h1). */
  headingOffset?: number;
  idPrefix?: string;
}

const reducedMotion = () =>
  typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

export function scrollToSection(id: string): boolean {
  const el = document.getElementById(id);
  if (!el) return false;
  el.scrollIntoView({ behavior: reducedMotion() ? 'auto' : 'smooth', block: 'start' });
  return true;
}

export function Markdown({ md, className = '', headingOffset, idPrefix }: Props) {
  const html = useMemo(() => renderMarkdown(md ?? '', { headingOffset, idPrefix }), [md, headingOffset, idPrefix]);
  const ref = useRef<HTMLDivElement>(null);
  const theme = useResolvedTheme();
  const navigate = useNavigate();
  const location = useLocation();

  // Diagrams: load mermaid only when a diagram is near the viewport.
  useEffect(() => {
    const root = ref.current;
    if (!root) return;
    const figures = Array.from(root.querySelectorAll<HTMLElement>('.mermaid-block'));
    if (!figures.length || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (!e.isIntersecting) continue;
          io.unobserve(e.target);
          void renderMermaidBlock(e.target as HTMLElement);
        }
      },
      { rootMargin: '240px 0px' },
    );
    figures.forEach((f) => io.observe(f));
    return () => io.disconnect();
  }, [html, theme]);

  // Deep link to a section inside this block.
  useEffect(() => {
    const id = new URLSearchParams(location.search).get('section');
    if (!id || !ref.current?.querySelector(`#${CSS.escape(id)}`)) return;
    const t = window.setTimeout(() => scrollToSection(id), 60);
    return () => window.clearTimeout(t);
  }, [html, location.search]);

  const onClick = (e: MouseEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement;
    const copy = target.closest<HTMLButtonElement>('[data-copy]');
    if (copy) {
      const code = copy.closest('.code-block')?.querySelector('pre code')?.textContent ?? '';
      const label = copy.querySelector('span');
      const done = (text: string) => {
        if (!label) return;
        label.textContent = text;
        window.setTimeout(() => {
          label.textContent = 'Copy';
        }, 1600);
      };
      if (navigator.clipboard?.writeText) {
        navigator.clipboard.writeText(code).then(
          () => done('Copied'),
          () => done('Copy failed'),
        );
      } else {
        done('Copy failed');
      }
      return;
    }
    const link = target.closest<HTMLAnchorElement>('a[href^="#"]');
    if (link) {
      const href = link.getAttribute('href') ?? '';
      if (href.startsWith('#/')) return; // an app route
      const id = decodeURIComponent(href.slice(1));
      if (!id) return;
      e.preventDefault();
      if (scrollToSection(id)) {
        const params = new URLSearchParams(location.search);
        params.set('section', id);
        navigate({ pathname: location.pathname, search: `?${params.toString()}` }, { replace: true });
      }
    }
  };

  return (
    // Delegated clicks: the copy buttons and anchors inside are real <button>/<a> elements.
    <div ref={ref} className={`prose ${className}`} onClick={onClick} dangerouslySetInnerHTML={{ __html: html }} />
  );
}

/** Inline Markdown in a span (quiz options, short labels). */
export function InlineMarkdown({ html, className }: { html: string; className?: string }) {
  return <span className={className} dangerouslySetInnerHTML={{ __html: html }} />;
}
