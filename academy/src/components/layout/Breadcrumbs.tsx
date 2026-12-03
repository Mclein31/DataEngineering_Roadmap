/** Breadcrumb trail computed from the route and the curriculum. The last item is the current page. */
import { Link, useLocation } from 'react-router-dom';
import type { ContentRegistry } from '../../lib/content';
import { buildIndex, modulePath, phasePath } from '../../lib/curriculum';
import { Icon } from '../ui/Icon';

interface Crumb {
  label: string;
  to?: string;
}

const TOP: Record<string, string> = {
  roadmap: 'Roadmap',
  review: 'Review',
  profile: 'Profile',
  practice: 'Practice',
  projects: 'Projects',
  certifications: 'Certifications',
};

export function crumbsFor(pathname: string, content: ContentRegistry | null): Crumb[] {
  const parts = pathname.split('/').filter(Boolean).map(decodeURIComponent);
  if (parts.length === 0) return [{ label: 'Dashboard' }];
  const [head, a, b, c] = parts;
  const idx = content ? buildIndex(content.phases) : null;
  const phase = a && idx ? idx.phaseById.get(a) : undefined;
  const phaseLabel = phase ? `Phase ${phase.number}` : a ? 'Phase' : '';

  if (head === 'learn' && a) {
    const crumbs: Crumb[] = [{ label: 'Roadmap', to: '/roadmap' }, { label: phaseLabel, to: phasePath(a) }];
    if (b) {
      const mod = idx?.moduleById.get(b)?.module;
      crumbs.push({ label: mod?.title ?? 'Module', to: modulePath(a, b) });
    }
    if (c) crumbs.push({ label: idx?.lessonById.get(c)?.lesson.title ?? 'Lesson' });
    crumbs[crumbs.length - 1] = { label: crumbs[crumbs.length - 1].label };
    return crumbs;
  }
  if (head === 'exam' && a) {
    return [{ label: 'Roadmap', to: '/roadmap' }, { label: phaseLabel, to: phasePath(a) }, { label: 'Exam' }];
  }
  if (TOP[head]) {
    if (parts.length === 1) return [{ label: TOP[head] }];
    return deepCrumbs(head, parts, idx, content);
  }
  return [{ label: 'Not found' }];
}

/** Must equal the PageHeader title of each page under src/pages/practice (checked by Breadcrumbs.test.ts). */
export const PRACTICE_TOOLS: Record<string, string> = {
  sql: 'SQL playground',
  python: 'Python playground',
  cli: 'Shell playground',
  pipelines: 'Pipeline playground',
  challenges: 'Challenges',
};

/** Sub-pages of Practice and Projects: real titles from the content, never URL slugs. */
function deepCrumbs(
  head: string,
  parts: string[],
  idx: ReturnType<typeof buildIndex> | null,
  content: ContentRegistry | null,
): Crumb[] {
  const root: Crumb = { label: TOP[head], to: `/${head}` };
  const last = parts[parts.length - 1];
  if (head === 'practice') {
    if (parts[1] === 'challenges' && parts[2]) {
      const title = idx?.exerciseById.get(parts[2])?.exercise.title;
      const projectTitle = content?.projects.find((p) => p.autograde?.id === parts[2])?.autograde?.title;
      return [root, { label: PRACTICE_TOOLS.challenges, to: '/practice/challenges' }, { label: title ?? projectTitle ?? 'Challenge' }];
    }
    return [root, { label: PRACTICE_TOOLS[parts[1]] ?? prettify(last) }];
  }
  if (head === 'projects') {
    if (parts[1] === 'portfolio') return [root, { label: 'Portfolio' }];
    const title = content?.projects.find((p) => p.id === parts[1])?.title;
    return [root, { label: title ?? (content ? 'Project' : '…') }];
  }
  return [root, { label: prettify(last) }];
}

function prettify(seg: string): string {
  const s = seg.replace(/[-_]+/g, ' ').trim();
  return s ? s[0].toUpperCase() + s.slice(1) : seg;
}

export function Breadcrumbs({ content }: { content: ContentRegistry | null }) {
  const { pathname } = useLocation();
  const crumbs = crumbsFor(pathname, content);
  return (
    <nav className="crumbs" aria-label="Breadcrumb">
      <ol>
        {crumbs.map((c, i) => {
          const last = i === crumbs.length - 1;
          return (
            <li key={`${i}-${c.label}`} className={last ? 'crumb-current' : undefined}>
              {c.to && !last ? <Link to={c.to}>{c.label}</Link> : <span aria-current={last ? 'page' : undefined}>{c.label}</span>}
              {!last && <Icon name="chevron-right" size={14} className="crumb-sep" />}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
