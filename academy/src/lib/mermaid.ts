/**
 * Mermaid, loaded from a pinned CDN build only when a diagram scrolls into view.
 * Themed from the live CSS tokens; when the CDN is unreachable the diagram source stays visible as text.
 */
const MERMAID_URL = 'https://cdn.jsdelivr.net/npm/mermaid@11.4.1/dist/mermaid.esm.min.mjs';

interface MermaidApi {
  initialize(config: Record<string, unknown>): void;
  render(id: string, text: string): Promise<{ svg: string }>;
}

let loading: Promise<MermaidApi> | null = null;
let configuredFor = '';
let counter = 0;

function load(): Promise<MermaidApi> {
  if (!loading) {
    const timeout = new Promise<never>((_, reject) => {
      window.setTimeout(() => reject(new Error('The diagram renderer timed out')), 20_000);
    });
    loading = Promise.race([import(/* @vite-ignore */ MERMAID_URL), timeout])
      .then((m: { default: MermaidApi }) => m.default)
      .catch((err: unknown) => {
        loading = null; // allow a retry later (e.g. when back online)
        throw err;
      });
  }
  return loading;
}

function token(name: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

function themeKey(): string {
  return [token('--bg'), token('--ink'), token('--accent')].join('|');
}

function configure(m: MermaidApi): void {
  const key = themeKey();
  if (key === configuredFor) return;
  configuredFor = key;
  const surface = token('--surface');
  const surface2 = token('--surface-2');
  const ink = token('--ink');
  const muted = token('--muted');
  const line = token('--control');
  const accent = token('--accent');
  const accentSoft = token('--accent-soft');
  m.initialize({
    startOnLoad: false,
    securityLevel: 'strict',
    theme: 'base',
    fontFamily: token('--font-body') || 'sans-serif',
    flowchart: { htmlLabels: false, curve: 'basis' },
    themeVariables: {
      background: surface,
      fontSize: '14px',
      primaryColor: accentSoft,
      primaryTextColor: ink,
      primaryBorderColor: accent,
      secondaryColor: surface2,
      secondaryTextColor: ink,
      secondaryBorderColor: line,
      tertiaryColor: surface,
      tertiaryTextColor: ink,
      tertiaryBorderColor: line,
      lineColor: muted,
      textColor: ink,
      mainBkg: accentSoft,
      nodeBorder: accent,
      clusterBkg: surface2,
      clusterBorder: line,
      edgeLabelBackground: surface,
      titleColor: ink,
      actorBkg: accentSoft,
      actorBorder: accent,
      actorTextColor: ink,
      signalColor: muted,
      signalTextColor: ink,
      noteBkgColor: surface2,
      noteTextColor: ink,
      noteBorderColor: line,
    },
  });
}

/** Render one `.mermaid-block` figure in place. Resolves once rendered or once the fallback is shown. */
export async function renderMermaidBlock(figure: HTMLElement): Promise<void> {
  const source = decodeURIComponent(figure.dataset.mermaid ?? '');
  const target = figure.querySelector<HTMLElement>('.mermaid-render');
  const status = figure.querySelector<HTMLElement>('.mermaid-status');
  const details = figure.querySelector<HTMLDetailsElement>('.mermaid-source');
  if (!source || !target) return;
  const key = themeKey();
  if (figure.dataset.renderedFor === key) return;
  figure.dataset.state = 'loading';
  if (status) status.textContent = 'Loading diagram…';
  const id = `mermaid-${++counter}`;
  try {
    const m = await load();
    configure(m);
    const { svg } = await m.render(id, source);
    target.innerHTML = svg;
    target.removeAttribute('aria-hidden');
    target.setAttribute('role', 'img');
    target.setAttribute('aria-label', 'Diagram. Its source is available under "Diagram source".');
    if (details) details.open = false;
    figure.dataset.state = 'ready';
    figure.dataset.renderedFor = key;
    if (status) status.textContent = 'Diagram';
  } catch (err) {
    document.getElementById(`d${id}`)?.remove(); // mermaid leaves its error graphic in <body>
    figure.dataset.state = 'fallback';
    if (details) details.open = true;
    const offline = typeof navigator !== 'undefined' && navigator.onLine === false;
    if (status) {
      status.textContent = offline
        ? 'Offline: the diagram renderer could not load, so its source is shown.'
        : err instanceof Error && /parse|syntax|lexical/i.test(err.message)
          ? 'This diagram could not be drawn; its source is shown.'
          : 'The diagram renderer could not load, so its source is shown.';
    }
  }
}
