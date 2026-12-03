/** Announces achievements as they are earned (bottom-right on desktop, above the bottom bar on phones). */
import { useEffect, useState } from 'react';
import { onAchievement, type Achievement } from '../../state';
import { Icon } from './Icon';

interface Toast {
  key: number;
  achievement: Achievement;
}

let seq = 0;

export function Toaster() {
  const [toasts, setToasts] = useState<Toast[]>([]);

  useEffect(
    () =>
      onAchievement((a) => {
        const key = ++seq;
        setToasts((t) => [...t.slice(-2), { key, achievement: a }]);
        window.setTimeout(() => setToasts((t) => t.filter((x) => x.key !== key)), 6000);
      }),
    [],
  );

  return (
    <div className="toaster" role="status" aria-live="polite">
      {toasts.map(({ key, achievement }) => (
        <div className="toast" key={key}>
          <span className="toast-icon">
            <Icon name="trophy" size={18} />
          </span>
          <div className="toast-body">
            <strong>Achievement earned: {achievement.title}</strong>
            <span>{achievement.description}</span>
          </div>
          <button
            className="btn btn-ghost btn-icon btn-sm"
            aria-label="Dismiss"
            onClick={() => setToasts((t) => t.filter((x) => x.key !== key))}
          >
            <Icon name="x" />
          </button>
        </div>
      ))}
    </div>
  );
}
