import type { ReactNode } from 'react';
import { Icon, type IconName } from '../ui/Icon';
import { Markdown } from './Markdown';

export type CalloutTone = 'info' | 'warning' | 'mistake' | 'tip';

const ICON: Record<CalloutTone, IconName> = { info: 'info', warning: 'alert', mistake: 'bug', tip: 'tip' };

interface Props {
  tone: CalloutTone;
  title: string;
  md?: string;
  children?: ReactNode;
}

export function Callout({ tone, title, md, children }: Props) {
  return (
    <aside className="callout" data-tone={tone}>
      <span className="callout-icon">
        <Icon name={ICON[tone] ?? 'info'} />
      </span>
      <span className="callout-title">{title}</span>
      <div className="callout-body">
        {md !== undefined && <Markdown md={md} headingOffset={3} className="prose-compact" />}
        {children}
      </div>
    </aside>
  );
}
