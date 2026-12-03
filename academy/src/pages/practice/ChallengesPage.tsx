/** Every graded exercise in one filterable list (kind, difficulty, tag, phase, solved state). Filters live in the URL. */
import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import type { Difficulty } from '../../content/types';
import { EmptyState } from '../../components/ui/Feedback';
import { PageHeader } from '../../components/ui/Page';
import { DifficultyMark, KIND_LABEL, formatCount, icons, preloadEditor } from '../../components/workbench';
import { useContent } from '../../lib/content';
import { useProgress, type ExerciseRecord } from '../../state';
import { DIFFICULTIES, KINDS, challengePath, collectChallenges, sortChallenges, type ChallengeEntry, type Kind } from './exercises';

type Status = 'solved' | 'attempted' | 'new';
const STATUS_LABEL: Record<Status, string> = { solved: 'Solved', attempted: 'Attempted', new: 'Not started' };
const DIFF_LABEL: Record<Difficulty, string> = { beginner: 'Beginner', intermediate: 'Intermediate', advanced: 'Advanced' };
const SOURCE_LABEL = { lesson: 'Lesson', assignment: 'Assignment', exam: 'Exam', project: 'Project' } as const;

export const LIST_KEY = 'academy:practice:challenge-order';

function statusOf(rec: ExerciseRecord | undefined): Status {
  if (rec?.solvedAt) return 'solved';
  if (rec && rec.attempts > 0) return 'attempted';
  return 'new';
}

export default function ChallengesPage() {
  const { phases, projects } = useContent();
  const snap = useProgress();
  const [params, setParams] = useSearchParams();
  const all = useMemo(() => collectChallenges(phases, projects), [phases, projects]);

  const q = params.get('q') ?? '';
  const kind = (KINDS as readonly string[]).includes(params.get('kind') ?? '') ? (params.get('kind') as Kind) : '';
  const difficulty = (DIFFICULTIES as string[]).includes(params.get('difficulty') ?? '') ? (params.get('difficulty') as Difficulty) : '';
  const tag = params.get('tag') ?? '';
  const phase = params.get('phase') ?? '';
  const status = (['solved', 'attempted', 'new'] as string[]).includes(params.get('status') ?? '') ? (params.get('status') as Status) : '';
  const sort = (['curriculum', 'difficulty', 'title'] as const).find((s) => s === params.get('sort')) ?? 'curriculum';
  const exams = params.get('exams') === '1';

  // The search box filters as you type; the URL follows after a short pause so history is not flooded.
  const [query, setQuery] = useState(q);
  useEffect(() => setQuery(q), [q]);
  useEffect(() => {
    if (query === q) return;
    const t = window.setTimeout(() => update({ q: query }), 250);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query]);

  function update(patch: Record<string, string>) {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(patch)) {
      if (v) next.set(k, v);
      else next.delete(k);
    }
    setParams(next, { replace: true });
  }

  const pool = useMemo(() => (exams ? all : all.filter((e) => e.source !== 'exam')), [all, exams]);
  const tags = useMemo(() => {
    const set = new Set<string>();
    for (const e of pool) e.exercise.tags?.forEach((t) => set.add(t.toLowerCase()));
    return [...set].sort();
  }, [pool]);
  const phaseOptions = useMemo(() => phases.filter((p) => pool.some((e) => e.phase?.id === p.id)), [phases, pool]);

  const needle = query.trim().toLowerCase();
  const filtered = useMemo(() => {
    const list = pool.filter((e) => {
      const ex = e.exercise;
      if (kind && ex.kind !== kind) return false;
      if (difficulty && ex.difficulty !== difficulty) return false;
      if (tag && !ex.tags?.some((t) => t.toLowerCase() === tag)) return false;
      if (phase && e.phase?.id !== phase) return false;
      if (status && statusOf(snap.exercises[ex.id]) !== status) return false;
      if (needle) {
        const hay = `${ex.title} ${e.where} ${(ex.tags ?? []).join(' ')}`.toLowerCase();
        if (!needle.split(/\s+/).every((w) => hay.includes(w))) return false;
      }
      return true;
    });
    return sortChallenges(list, sort);
  }, [pool, kind, difficulty, tag, phase, status, needle, sort, snap.exercises]);

  // Remember the order so a challenge page can offer "next" within the same filtered list.
  useEffect(() => {
    try {
      sessionStorage.setItem(LIST_KEY, JSON.stringify(filtered.map((e) => e.exercise.id)));
    } catch {
      /* next/previous then follow the curriculum order */
    }
  }, [filtered]);

  const solvedHere = filtered.filter((e) => snap.exercises[e.exercise.id]?.solvedAt).length;
  const activeFilters = [q, kind, difficulty, tag, phase, status].filter(Boolean).length;

  return (
    <div className="page practice">
      <PageHeader
        title="Challenges"
        lead="Every graded SQL, Python and shell exercise in the curriculum. Solving one here counts the same as solving it in its lesson."
      />

      <form className="pr-filters" role="search" aria-label="Filter challenges" onSubmit={(e) => e.preventDefault()}>
        <label className="pr-filter pr-filter--search">
          <span className="sr-only">Search challenges</span>
          <icons.IconSearch className="pr-filter-icon" />
          <input className="input" type="search" placeholder="Search by title, lesson or tag" value={query} onChange={(e) => setQuery(e.target.value)} />
        </label>
        <label className="pr-filter">
          <span className="pr-filter-label">Kind</span>
          <select className="select" value={kind} onChange={(e) => update({ kind: e.target.value })}>
            <option value="">All kinds</option>
            {KINDS.map((k) => (
              <option key={k} value={k}>
                {KIND_LABEL[k]}
              </option>
            ))}
          </select>
        </label>
        <label className="pr-filter">
          <span className="pr-filter-label">Difficulty</span>
          <select className="select" value={difficulty} onChange={(e) => update({ difficulty: e.target.value })}>
            <option value="">Any difficulty</option>
            {DIFFICULTIES.map((d) => (
              <option key={d} value={d}>
                {DIFF_LABEL[d]}
              </option>
            ))}
          </select>
        </label>
        <label className="pr-filter">
          <span className="pr-filter-label">Tag</span>
          <select className="select" value={tag} onChange={(e) => update({ tag: e.target.value })}>
            <option value="">Any tag</option>
            {tag && !tags.includes(tag) && <option value={tag}>{tag}</option>}
            {tags.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </label>
        <label className="pr-filter">
          <span className="pr-filter-label">Phase</span>
          <select className="select" value={phase} onChange={(e) => update({ phase: e.target.value })}>
            <option value="">All phases</option>
            {phaseOptions.map((p) => (
              <option key={p.id} value={p.id}>
                Phase {p.number}: {p.title}
              </option>
            ))}
          </select>
        </label>
        <label className="pr-filter">
          <span className="pr-filter-label">Progress</span>
          <select className="select" value={status} onChange={(e) => update({ status: e.target.value })}>
            <option value="">Any progress</option>
            {(Object.keys(STATUS_LABEL) as Status[]).map((s) => (
              <option key={s} value={s}>
                {STATUS_LABEL[s]}
              </option>
            ))}
          </select>
        </label>
        <label className="pr-filter">
          <span className="pr-filter-label">Sort</span>
          <select className="select" value={sort} onChange={(e) => update({ sort: e.target.value === 'curriculum' ? '' : e.target.value })}>
            <option value="curriculum">Curriculum order</option>
            <option value="difficulty">Easiest first</option>
            <option value="title">Title A–Z</option>
          </select>
        </label>
      </form>

      <div className="pr-list-bar">
        <p className="pr-list-count" role="status" aria-live="polite">
          <strong className="tabular">{formatCount(filtered.length)}</strong> {filtered.length === 1 ? 'challenge' : 'challenges'}
          {filtered.length > 0 && <span className="pr-muted"> · {solvedHere} solved</span>}
        </p>
        <label className="pr-check">
          <input type="checkbox" checked={exams} onChange={(e) => update({ exams: e.target.checked ? '1' : '' })} />
          Include phase exam exercises
        </label>
        {activeFilters > 0 && (
          <button
            type="button"
            className="link-btn"
            onClick={() => {
              setQuery('');
              setParams(exams ? new URLSearchParams({ exams: '1' }) : new URLSearchParams(), { replace: true });
            }}
          >
            Clear filters
          </button>
        )}
      </div>

      {filtered.length === 0 ? (
        <EmptyState title={pool.length === 0 ? 'No graded exercises yet' : 'Nothing matches these filters'}>
          {pool.length === 0 ? 'The curriculum has no coding exercises yet.' : 'Try another tag or difficulty, or clear the filters.'}
        </EmptyState>
      ) : (
        <ChallengeTable entries={filtered} records={snap.exercises} />
      )}
    </div>
  );
}

function ChallengeTable({ entries, records }: { entries: ChallengeEntry[]; records: Record<string, ExerciseRecord> }) {
  return (
    <div className="pr-challenges-wrap">
      <table className="table pr-challenges">
        <thead>
          <tr>
            <th scope="col">Challenge</th>
            <th scope="col">Kind</th>
            <th scope="col">Difficulty</th>
            <th scope="col">Phase</th>
            <th scope="col">Progress</th>
          </tr>
        </thead>
        <tbody>
          {entries.map((e) => {
            const ex = e.exercise;
            const rec = records[ex.id];
            const st = statusOf(rec);
            return (
              <tr key={ex.id} data-status={st}>
                <td className="pr-ch-main">
                  <Link to={challengePath(ex.id)} className="pr-ch-title" onPointerEnter={preloadEditor} onFocus={preloadEditor}>
                    {ex.title}
                  </Link>
                  <span className="pr-ch-where">
                    {e.where.toLowerCase().startsWith(SOURCE_LABEL[e.source].toLowerCase()) || e.source === 'exam' ? e.where : `${SOURCE_LABEL[e.source]}: ${e.where}`}
                  </span>
                  {ex.tags && ex.tags.length > 0 && (
                    <span className="pr-ch-tags">
                      {ex.tags.slice(0, 4).map((t) => (
                        <span key={t} className="pr-tag">
                          {t.toLowerCase()}
                        </span>
                      ))}
                    </span>
                  )}
                </td>
                <td className="pr-ch-kind" data-label="Kind">
                  {KIND_LABEL[ex.kind]}
                </td>
                <td data-label="Difficulty">
                  <DifficultyMark level={ex.difficulty} />
                </td>
                <td className="pr-ch-phase tabular" data-label="Phase">
                  {e.phase ? `Phase ${e.phase.number}` : '–'}
                </td>
                <td data-label="Progress">
                  <span className="pr-status" data-status={st}>
                    {st === 'solved' && <icons.IconCircleCheck size={14} />}
                    {st === 'solved' ? 'Solved' : st === 'attempted' ? `Best ${Math.round((rec?.bestScore ?? 0) * 100)}%` : 'Not started'}
                  </span>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
