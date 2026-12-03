/** Phones and tablets: a bottom bar of four destinations plus "More", which opens a drawer with everything. */
import { useEffect, useRef } from 'react';
import { useLocation } from 'react-router-dom';
import { Icon } from '../ui/Icon';
import { Brand } from './Brand';
import { isCurrent, NavItemLink, type NavItem } from './Sidebar';

const BAR_KEYS = ['dashboard', 'learn', 'practice', 'review'];

export function BottomBar({ items, onMore, moreOpen }: { items: NavItem[]; onMore: () => void; moreOpen: boolean }) {
  const { pathname } = useLocation();
  const bar = BAR_KEYS.map((k) => items.find((i) => i.key === k)).filter(Boolean) as NavItem[];
  const moreCurrent = items.filter((i) => !BAR_KEYS.includes(i.key)).some((i) => isCurrent(i, pathname));
  return (
    <nav className="bottombar" aria-label="Main">
      {bar.map((item) => (
        <NavItemLink key={item.key} item={item} />
      ))}
      <button
        type="button"
        className="nav-item"
        data-current={moreCurrent || undefined}
        aria-haspopup="dialog"
        aria-expanded={moreOpen}
        onClick={onMore}
      >
        <Icon name="menu" size={18} />
        <span className="nav-label">More</span>
      </button>
    </nav>
  );
}

export function Drawer({ items, open, onClose }: { items: NavItem[]; open: boolean; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const { pathname } = useLocation();

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  // Close when the route changes.
  useEffect(() => {
    onClose();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname]);

  return (
    <dialog
      ref={ref}
      className="drawer"
      aria-label="Navigation"
      onClose={onClose}
      onClick={(e) => {
        if (e.target === ref.current) onClose(); // backdrop click
      }}
    >
      <div className="drawer-inner">
        <div className="drawer-head">
          <Brand />
          <button type="button" className="btn btn-ghost btn-icon" aria-label="Close navigation" onClick={onClose}>
            <Icon name="x" size={18} />
          </button>
        </div>
        <nav className="drawer-nav" aria-label="All sections">
          {items.map((item) => (
            <NavItemLink key={item.key} item={item} onNavigate={onClose} />
          ))}
        </nav>
      </div>
    </dialog>
  );
}
