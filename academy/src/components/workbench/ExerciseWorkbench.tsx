/** Coddy-style workbench for any exercise kind: task + editor/terminal + output, with grading and progress. */
import type { ExecutionTier, Exercise } from '../../content/types';
import type { GradeResult } from '../../engines/types';
import { CliWorkbench } from './CliWorkbench';
import { PythonWorkbench } from './PythonWorkbench';
import { SqlWorkbench } from './SqlWorkbench';
import './workbench.css';

export interface ExerciseWorkbenchProps {
  exercise: Exercise;
  /** Called after every graded attempt (Check). */
  onGraded?: (result: GradeResult) => void;
  /** Tighter heights for embedding several exercises in a lesson. */
  compact?: boolean;
  /** Start the engine as soon as the workbench mounts (a page that holds only this exercise). Default: on first use. */
  autoStart?: boolean;
  /** Where the surrounding lesson runs; exercises themselves always run in the browser. */
  tier?: ExecutionTier;
  /** Heading level of the exercise title within the page (default 3). */
  headingLevel?: 1 | 2 | 3 | 4;
  /**
   * Exam attempt: hides Hint, Solution and the explanation, and does not write graded attempts to the exercise record
   * (the exam records one result when it is submitted). `onGraded` still fires after every Check.
   */
  examMode?: boolean;
}

export function ExerciseWorkbench({ exercise, onGraded, compact, autoStart, tier = 'browser', headingLevel, examMode }: ExerciseWorkbenchProps) {
  switch (exercise.kind) {
    case 'sql':
      return <SqlWorkbench key={exercise.id} exercise={exercise} onGraded={onGraded} compact={compact} autoStart={autoStart} tier={tier} headingLevel={headingLevel} examMode={examMode} />;
    case 'python':
      return <PythonWorkbench key={exercise.id} exercise={exercise} onGraded={onGraded} compact={compact} tier={tier} headingLevel={headingLevel} examMode={examMode} />;
    case 'cli':
      return <CliWorkbench key={exercise.id} exercise={exercise} onGraded={onGraded} compact={compact} tier={tier} headingLevel={headingLevel} examMode={examMode} />;
    default: {
      const unknown = exercise as { kind?: string; title?: string };
      return (
        <div className="wb wb--unsupported" role="alert">
          <p>
            This exercise ({unknown.title ?? 'untitled'}) has an unsupported kind “{String(unknown.kind)}”.
          </p>
        </div>
      );
    }
  }
}
