/** Download the learner's progress as a JSON file (the same file Profile → Back up and sync → Export progress writes). */
import { progress } from '../state';

export function exportProgressFile(now: Date = new Date()): string {
  const name = `academy-progress-${now.toISOString().slice(0, 10)}.json`;
  const url = URL.createObjectURL(new Blob([progress.exportJson()], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return name;
}
