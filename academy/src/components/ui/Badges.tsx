import type { Difficulty, ExecutionTier } from '../../content/types';
import type { PathState } from '../../lib/curriculum';
import { STATE_LABEL } from '../../lib/curriculum';
import { Icon, type IconName } from './Icon';

const TIER: Record<ExecutionTier, { label: string; icon: IconName; title: string }> = {
  browser: { label: 'Runs in browser', icon: 'browser', title: 'Runs right here in your browser. Nothing to install.' },
  local: { label: 'Local machine', icon: 'laptop', title: 'Runs on your own computer with free tools.' },
  container: { label: 'Docker', icon: 'container', title: 'Runs in Docker containers on your computer.' },
  cloud: { label: 'Cloud account', icon: 'cloud', title: 'Needs a cloud account. Check the free tier before you start.' },
};

export function TierBadge({ tier = 'browser' }: { tier?: ExecutionTier }) {
  const t = TIER[tier] ?? TIER.browser;
  return (
    <span className="tier" data-tier={tier} title={t.title}>
      <Icon name={t.icon} />
      {t.label}
    </span>
  );
}

const STATE_CLASS: Record<PathState, string> = {
  locked: 'pill',
  available: 'pill pill-outline',
  'in-progress': 'pill pill-accent',
  complete: 'pill pill-success',
};
const STATE_ICON: Partial<Record<PathState, IconName>> = { locked: 'lock', complete: 'check' };

export function StateBadge({ state }: { state: PathState }) {
  const icon = STATE_ICON[state];
  return (
    <span className={STATE_CLASS[state]}>
      {icon && <Icon name={icon} />}
      {STATE_LABEL[state]}
    </span>
  );
}

const DIFF_LABEL: Record<Difficulty, string> = { beginner: 'Beginner', intermediate: 'Intermediate', advanced: 'Advanced' };

export function DifficultyBadge({ level }: { level: Difficulty }) {
  return <span className="pill pill-outline">{DIFF_LABEL[level] ?? level}</span>;
}
