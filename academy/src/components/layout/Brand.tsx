/** The Academy mark: a three-node pipeline (extract → transform → load, with a branch) in a teal tile. */
export function BrandMark({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 28 28" aria-hidden="true" className="brand-mark">
      <rect width="28" height="28" rx="7" fill="var(--accent)" />
      <g stroke="var(--accent-ink)" strokeWidth="1.8" strokeLinecap="round" fill="none">
        <path d="M8.5 14h4.2M15.3 14l3.6-4.4M15.3 14l3.6 4.4" />
      </g>
      <g fill="var(--accent-ink)">
        <circle cx="7" cy="14" r="2.4" />
        <circle cx="14" cy="14" r="2.4" />
        <circle cx="20.5" cy="8.5" r="2.1" />
        <circle cx="20.5" cy="19.5" r="2.1" />
      </g>
    </svg>
  );
}

export function Brand() {
  return (
    <span className="brand" title="Data Engineering Academy">
      <BrandMark />
      <span className="brand-name">
        <span className="brand-line">Data Engineering</span>
        <span className="brand-line brand-sub">Academy</span>
      </span>
    </span>
  );
}
