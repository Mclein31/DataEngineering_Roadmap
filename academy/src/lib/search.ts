/** Client-side lesson search over the content registry: titles, summaries, objectives, tags and body text. */
import type { Phase } from '../content/types';
import { buildIndex, type LessonEntry } from './curriculum';
import { plainText } from './markdown';

interface Doc {
  entry: LessonEntry;
  title: string;
  head: string; // summary + objectives + tags + module title
  body: string;
}

export interface SearchHit {
  entry: LessonEntry;
  score: number;
  snippet: string;
}

const docsCache = new WeakMap<Phase[], Doc[]>();

function docsFor(phases: Phase[]): Doc[] {
  const hit = docsCache.get(phases);
  if (hit) return hit;
  const docs = buildIndex(phases).lessons.map((entry): Doc => {
    const l = entry.lesson;
    const tags = new Set<string>();
    const text: string[] = [];
    for (const b of l.blocks ?? []) {
      if (b.type === 'text') text.push(b.md);
      else if (b.type === 'callout') text.push(b.title, b.md);
      else if (b.type === 'quiz') b.questions.forEach((q) => q.tags?.forEach((t) => tags.add(t)));
      else if (b.type === 'exercise') {
        text.push(b.exercise.title);
        b.exercise.tags?.forEach((t) => tags.add(t));
      }
    }
    return {
      entry,
      title: l.title.toLowerCase(),
      head: [l.summary, ...(l.objectives ?? []), ...tags, entry.module.title, entry.phase.title].join(' ').toLowerCase(),
      body: plainText(text.join('\n')),
    };
  });
  docsCache.set(phases, docs);
  return docs;
}

function snippetAround(body: string, term: string): string {
  const i = body.toLowerCase().indexOf(term);
  if (i < 0) return '';
  const start = Math.max(0, i - 50);
  const end = Math.min(body.length, i + term.length + 70);
  return `${start > 0 ? '…' : ''}${body.slice(start, end).trim()}${end < body.length ? '…' : ''}`;
}

export function searchLessons(phases: Phase[], query: string, limit = 8): SearchHit[] {
  const terms = query.toLowerCase().trim().split(/\s+/).filter((t) => t.length > 0);
  if (!terms.length) return [];
  const hits: SearchHit[] = [];
  for (const d of docsFor(phases)) {
    let score = 0;
    let all = true;
    for (const t of terms) {
      let s = 0;
      if (d.title.includes(t)) s += d.title.startsWith(t) ? 12 : 8;
      if (d.head.includes(t)) s += 4;
      if (d.body.toLowerCase().includes(t)) s += 1;
      if (s === 0) {
        all = false;
        break;
      }
      score += s;
    }
    if (!all) continue;
    const snippet = d.title.includes(terms[0]) ? d.entry.lesson.summary : snippetAround(d.body, terms[0]) || d.entry.lesson.summary;
    hits.push({ entry: d.entry, score, snippet });
  }
  return hits.sort((a, b) => b.score - a.score || a.entry.order - b.entry.order).slice(0, limit);
}
