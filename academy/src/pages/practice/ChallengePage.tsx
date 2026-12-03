/** One challenge on a full page: the workbench, where the exercise is taught, and previous/next in the list it came from. */
import { useMemo } from 'react';
import { Link, useParams } from 'react-router-dom';
import { EmptyState } from '../../components/ui/Feedback';
import { ExerciseWorkbench, icons } from '../../components/workbench';
import { useContent } from '../../lib/content';
import { LIST_KEY } from './ChallengesPage';
import { challengePath, collectChallenges, type ChallengeEntry } from './exercises';

function storedOrder(): string[] | null {
  try {
    const raw = sessionStorage.getItem(LIST_KEY);
    const v: unknown = raw ? JSON.parse(raw) : null;
    return Array.isArray(v) && v.every((x) => typeof x === 'string') ? v : null;
  } catch {
    return null;
  }
}

export default function ChallengePage() {
  const { exerciseId = '' } = useParams();
  const { phases, projects } = useContent();
  const all = useMemo(() => collectChallenges(phases, projects), [phases, projects]);
  const entry = all.find((e) => e.exercise.id === exerciseId);

  const { prev, next } = useMemo(() => {
    const byId = new Map(all.map((e) => [e.exercise.id, e]));
    const listed = storedOrder();
    const order: ChallengeEntry[] = listed?.includes(exerciseId)
      ? listed.map((id) => byId.get(id)).filter((e): e is ChallengeEntry => !!e)
      : all.filter((e) => e.source !== 'exam' || e.exercise.id === exerciseId);
    const i = order.findIndex((e) => e.exercise.id === exerciseId);
    return { prev: i > 0 ? order[i - 1] : undefined, next: i >= 0 ? order[i + 1] : undefined };
  }, [all, exerciseId]);

  if (!entry) {
    return (
      <div className="page page-narrow">
        <EmptyState title="This challenge does not exist" center action={<Link className="btn btn-primary" to="/practice/challenges">All challenges</Link>}>
          It may have been renamed in a newer version of the curriculum.
        </EmptyState>
      </div>
    );
  }

  return (
    <div className="page practice pr-challenge">
      <nav className="pr-challenge-nav" aria-label="Challenge navigation">
        <Link to="/practice/challenges" className="link-btn pr-back">
          <icons.IconArrowLeft size={14} /> All challenges
        </Link>
        <span className="pr-challenge-where">
          {entry.source === 'exam' ? 'From the ' : 'Taught in '}
          <Link to={entry.path}>{entry.where}</Link>
          {entry.phase && <span className="pr-muted"> · Phase {entry.phase.number}</span>}
        </span>
      </nav>

      <ExerciseWorkbench key={entry.exercise.id} exercise={entry.exercise} headingLevel={1} autoStart />

      <nav className="pr-pager" aria-label="More challenges">
        {prev ? (
          <Link to={challengePath(prev.exercise.id)} className="pr-pager-link" rel="prev">
            <span className="pr-pager-dir">
              <icons.IconArrowLeft size={14} /> Previous
            </span>
            <span className="pr-pager-title">{prev.exercise.title}</span>
          </Link>
        ) : (
          <span />
        )}
        {next && (
          <Link to={challengePath(next.exercise.id)} className="pr-pager-link pr-pager-link--next" rel="next">
            <span className="pr-pager-dir">
              Next <icons.IconArrowRight size={14} />
            </span>
            <span className="pr-pager-title">{next.exercise.title}</span>
          </Link>
        )}
      </nav>
    </div>
  );
}
