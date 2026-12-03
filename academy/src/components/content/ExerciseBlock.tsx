/**
 * An inline coding exercise. The workbench (editor + engines) is its own lazily loaded chunk,
 * so lessons without exercises never download CodeMirror or an engine.
 * The workbench records every graded attempt in the progress store itself; `onGraded` is for
 * callers that need the result too (the exam, the review session).
 */
import { lazy, Suspense } from 'react';
import type { ExecutionTier, Exercise } from '../../content/types';
import type { GradeResult } from '../../engines/types';
import { PageErrorBoundary } from '../ui/Feedback';

const ExerciseWorkbench = lazy(() => import('../workbench').then((m) => ({ default: m.ExerciseWorkbench })));

interface Props {
  exercise: Exercise;
  onGraded?: (result: GradeResult) => void;
  tier?: ExecutionTier;
  compact?: boolean;
  headingLevel?: 2 | 3 | 4;
}

function WorkbenchSkeleton({ exercise }: { exercise: Exercise }) {
  return (
    <div className="exercise-skeleton" aria-busy="true">
      <div className="exercise-skeleton-head">
        <strong>{exercise.title}</strong>
        <span className="muted">Loading the editor…</span>
      </div>
      <span className="skeleton" style={{ height: 180 }} />
    </div>
  );
}

export function ExerciseBlock({ exercise, onGraded, tier, compact, headingLevel = 3 }: Props) {
  return (
    <section className="exercise-block" aria-label={`Exercise: ${exercise.title}`}>
      <PageErrorBoundary resetKey={exercise.id} what="exercise">
        <Suspense fallback={<WorkbenchSkeleton exercise={exercise} />}>
          <ExerciseWorkbench exercise={exercise} onGraded={onGraded} tier={tier} compact={compact} headingLevel={headingLevel} />
        </Suspense>
      </PageErrorBoundary>
    </section>
  );
}
