import { Link, useLocation } from 'react-router-dom';
import { levelFor, useProgress, xpTotal } from '../../state';
import { Icon, type IconName } from '../ui/Icon';
import { Brand } from './Brand';

export interface NavItem {
  key: string;
  label: string;
  icon: IconName;
  to: string;
  /** Path prefixes that make this item current. */
  match: string[];
  count?: number;
  countLabel?: string;
}

export function buildNav(learnTo: string, due: number): NavItem[] {
  return [
    { key: 'dashboard', label: 'Dashboard', icon: 'dashboard', to: '/', match: [] },
    { key: 'roadmap', label: 'Roadmap', icon: 'roadmap', to: '/roadmap', match: ['/roadmap'] },
    { key: 'learn', label: 'Learn', icon: 'learn', to: learnTo, match: ['/learn', '/exam'] },
    { key: 'practice', label: 'Practice', icon: 'practice', to: '/practice', match: ['/practice'] },
    { key: 'review', label: 'Review', icon: 'review', to: '/review', match: ['/review'], count: due, countLabel: `${due} review ${due === 1 ? 'card' : 'cards'} due` },
    { key: 'projects', label: 'Projects', icon: 'projects', to: '/projects', match: ['/projects'] },
    { key: 'certifications', label: 'Certifications', icon: 'certifications', to: '/certifications', match: ['/certifications'] },
    { key: 'profile', label: 'Profile', icon: 'profile', to: '/profile', match: ['/profile'] },
  ];
}

export function isCurrent(item: NavItem, pathname: string): boolean {
  if (item.match.length === 0) return pathname === '/';
  return item.match.some((m) => pathname === m || pathname.startsWith(`${m}/`));
}

export function NavItemLink({ item, onNavigate }: { item: NavItem; onNavigate?: () => void }) {
  const { pathname } = useLocation();
  const current = isCurrent(item, pathname);
  return (
    <Link
      to={item.to}
      className="nav-item"
      aria-current={current ? 'page' : undefined}
      data-current={current || undefined}
      onClick={onNavigate}
    >
      <Icon name={item.icon} size={18} />
      <span className="nav-label">{item.label}</span>
      {item.count ? (
        <span className="count" aria-label={item.countLabel}>
          {item.count > 99 ? '99+' : item.count}
        </span>
      ) : null}
    </Link>
  );
}

export function Sidebar({ items }: { items: NavItem[] }) {
  const snap = useProgress();
  const { pathname } = useLocation();
  const lvl = levelFor(xpTotal(snap));
  const main = items.filter((i) => i.key !== 'profile');
  const profile = items.find((i) => i.key === 'profile');
  const name = snap.settings.displayName?.trim();
  return (
    <aside className="sidebar" aria-label="Primary">
      <Link to="/" className="sidebar-brand" aria-label="Data Engineering Academy, dashboard">
        <Brand />
      </Link>
      <nav className="sidebar-nav" aria-label="Main">
        {main.map((item) => (
          <NavItemLink key={item.key} item={item} />
        ))}
      </nav>
      {profile && (
        <Link to="/profile" className="sidebar-profile" aria-current={isCurrent(profile, pathname) ? 'page' : undefined}>
          <span className="avatar" aria-hidden="true">
            {(name || 'Learner').slice(0, 1).toUpperCase()}
          </span>
          <span className="sidebar-profile-text">
            <span className="sidebar-profile-name">{name || 'Learner'}</span>
            <span className="sidebar-profile-meta">
              Level {lvl.level} · {lvl.title}
            </span>
          </span>
        </Link>
      )}
    </aside>
  );
}
