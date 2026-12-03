/**
 * Lesson Markdown → HTML with `marked` (GFM): anchored headings, wrapped tables, highlighted code
 * blocks with a language label + copy button, ```mermaid placeholders hydrated by <Markdown/>,
 * external links opening in a new tab. Content is authored by us (trusted), so raw HTML is allowed.
 */
import { Lexer, Marked, type Tokens } from 'marked';
import { escapeHtml, highlight, languageLabel } from './highlight';

export function slugify(text: string): string {
  return text
    .toLowerCase()
    .replace(/<[^>]+>/g, '')
    .replace(/&[a-z]+;/g, '')
    .replace(/[^\p{L}\p{N}\s-]/gu, '')
    .trim()
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-');
}

/** Strip Markdown to plain text (for search and summaries). */
export function plainText(md: string): string {
  return md
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`([^`]*)`/g, '$1')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/[#>*_~|-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export interface RenderOptions {
  /** Heading levels shift so a lesson's `#` renders as h2 inside the page (the page owns h1). */
  headingOffset?: number;
  /** Prefix for heading ids, to keep anchors unique when several Markdown blocks share a page. */
  idPrefix?: string;
}

const COPY_ICON =
  '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/></svg>';

function createMarked(opts: RenderOptions, usedIds: Map<string, number>): Marked {
  const offset = opts.headingOffset ?? 1;
  const prefix = opts.idPrefix ? `${opts.idPrefix}-` : '';
  return new Marked({
    gfm: true,
    breaks: false,
    renderer: {
      heading(this, token: Tokens.Heading) {
        const inner = this.parser.parseInline(token.tokens);
        const level = Math.min(6, token.depth + offset);
        const base = prefix + (slugify(token.text) || 'section');
        const n = usedIds.get(base) ?? 0;
        usedIds.set(base, n + 1);
        const id = n === 0 ? base : `${base}-${n}`;
        return `<h${level} id="${id}" class="md-heading"><a class="md-anchor" href="#${id}" aria-label="Link to this section" data-anchor="${id}">#</a>${inner}</h${level}>\n`;
      },
      code(token: Tokens.Code) {
        const lang = (token.lang ?? '').trim().split(/\s+/)[0] ?? '';
        const source = token.text.replace(/\n$/, '');
        if (lang.toLowerCase() === 'mermaid') {
          return `<figure class="mermaid-block" data-mermaid="${encodeURIComponent(source)}"><div class="mermaid-render" aria-hidden="true"></div><details class="mermaid-source" open><summary>Diagram source</summary><pre tabindex="0"><code>${escapeHtml(source)}</code></pre></details><figcaption class="mermaid-status">Diagram</figcaption></figure>\n`;
        }
        const label = languageLabel(lang || undefined);
        return `<div class="code-block" data-lang="${escapeHtml(lang || 'text')}"><div class="code-head"><span class="code-lang">${escapeHtml(label)}</span><button type="button" class="code-copy" data-copy>${COPY_ICON}<span>Copy</span></button></div><pre tabindex="0"><code>${highlight(source, lang || undefined)}</code></pre></div>\n`;
      },
      table(this, token: Tokens.Table) {
        const cell = (c: Tokens.TableCell, tag: 'th' | 'td') => {
          const align = c.align ? ` style="text-align:${c.align}"` : '';
          return `<${tag}${align}>${this.parser.parseInline(c.tokens)}</${tag}>`;
        };
        const head = `<tr>${token.header.map((c) => cell(c, 'th')).join('')}</tr>`;
        const body = token.rows.map((r) => `<tr>${r.map((c) => cell(c, 'td')).join('')}</tr>`).join('');
        return `<div class="md-table"><table><thead>${head}</thead><tbody>${body}</tbody></table></div>\n`;
      },
      link(this, token: Tokens.Link) {
        const inner = this.parser.parseInline(token.tokens);
        const href = token.href ?? '';
        const title = token.title ? ` title="${escapeHtml(token.title)}"` : '';
        if (/^https?:\/\//i.test(href)) {
          return `<a href="${escapeHtml(href)}"${title} target="_blank" rel="noopener noreferrer" class="md-external">${inner}</a>`;
        }
        return `<a href="${escapeHtml(href)}"${title}>${inner}</a>`;
      },
    },
  });
}

const cache = new Map<string, string>();
const CACHE_LIMIT = 300;

/** Render Markdown to HTML. Results are cached by (options, source). */
export function renderMarkdown(md: string, opts: RenderOptions = {}): string {
  const key = `${opts.headingOffset ?? 1}|${opts.idPrefix ?? ''}|${md}`;
  const hit = cache.get(key);
  if (hit !== undefined) return hit;
  const html = createMarked(opts, new Map()).parse(md ?? '', { async: false }) as string;
  if (cache.size >= CACHE_LIMIT) cache.delete(cache.keys().next().value as string);
  cache.set(key, html);
  return html;
}

/** Inline Markdown (no paragraphs) — for quiz options, short prompts. */
export function renderInline(md: string): string {
  const key = `inline|${md}`;
  const hit = cache.get(key);
  if (hit !== undefined) return hit;
  const html = createMarked({}, new Map()).parseInline(md ?? '', { async: false }) as string;
  if (cache.size >= CACHE_LIMIT) cache.delete(cache.keys().next().value as string);
  cache.set(key, html);
  return html;
}

/** Marker that survives Markdown rendering untouched (letters and digits only). */
export const blankMarker = (i: number) => `QZBLANK${i}QZ`;
const BLANK_MARKER_RE = /QZBLANK(\d+)QZ/g;

/**
 * Fill-in-the-blank prompt: every `___` becomes an empty `<span data-blank="i">` slot that the
 * quiz component fills with an input through a portal. Works in text and inside code.
 */
export function renderBlanks(prompt: string): { html: string; count: number } {
  let count = 0;
  const marked = prompt.replace(/_{3,}/g, () => blankMarker(count++));
  const html = renderMarkdown(marked, { headingOffset: 2 }).replace(
    BLANK_MARKER_RE,
    (_m, i: string) => `<span class="blank-slot" data-blank="${i}"></span>`,
  );
  return { html, count };
}

/** Number of `___` blanks in a fill prompt. */
export function countBlanks(prompt: string): number {
  return (prompt.match(/_{3,}/g) ?? []).length;
}

export interface OutlineItem {
  depth: number; // Markdown depth (1 = "#")
  text: string;
  id: string; // the id renderMarkdown gives the heading
}

/** Headings of a Markdown block (up to `maxDepth`), with the same ids renderMarkdown assigns. */
export function outline(md: string, maxDepth = 2, idPrefix = ''): OutlineItem[] {
  const used = new Map<string, number>();
  const prefix = idPrefix ? `${idPrefix}-` : '';
  const out: OutlineItem[] = [];
  for (const t of Lexer.lex(md ?? '', { gfm: true })) {
    if (t.type !== 'heading') continue;
    const h = t as Tokens.Heading;
    const base = prefix + (slugify(h.text) || 'section');
    const n = used.get(base) ?? 0;
    used.set(base, n + 1);
    if (h.depth <= maxDepth) out.push({ depth: h.depth, text: h.text.replace(/[`*]/g, "").replace(/\[([^\]]*)\]\([^)]*\)/g, "$1"), id: n === 0 ? base : `${base}-${n}` });
  }
  return out;
}
