/** Study-activity heatmap: one column per week (Sunday first), one cell per day, five tone steps. */
import type { HeatCell } from '../../state';
import { int } from '../../lib/format';

const DAY = new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
const MONTH = new Intl.DateTimeFormat('en-GB', { month: 'short' });

function cellTitle(c: HeatCell): string {
  const d = DAY.format(new Date(`${c.date}T12:00:00`));
  if (c.future) return d;
  if (c.level === 0) return `${d}: no study`;
  return `${d}: ${c.minutes} min, ${int(c.xp)} XP`;
}

export function Heatmap({ columns }: { columns: HeatCell[][] }) {
  const cells = columns.flat().filter((c) => !c.future);
  const active = cells.filter((c) => c.level > 0).length;
  const minutes = cells.reduce((a, c) => a + c.minutes, 0);
  // Month label above the first column whose week starts in a new month.
  const months = columns.map((col, i) => {
    const first = new Date(`${col[0].date}T12:00:00`);
    const prev = i > 0 ? new Date(`${columns[i - 1][0].date}T12:00:00`) : null;
    return !prev || prev.getMonth() !== first.getMonth() ? MONTH.format(first) : '';
  });

  return (
    <figure className="heatmap">
      <div
        className="heatmap-grid"
        role="img"
        aria-label={`Study activity over the last ${columns.length} weeks: ${active} active ${active === 1 ? 'day' : 'days'}, ${int(minutes)} minutes in total.`}
        style={{ gridTemplateColumns: `auto repeat(${columns.length}, var(--heat-cell))` }}
      >
        <span />
        {months.map((m, i) => (
          <span key={`m${i}`} className="heatmap-month">
            {m}
          </span>
        ))}
        {[0, 1, 2, 3, 4, 5, 6].map((d) => (
          <Row key={d} day={d} columns={columns} />
        ))}
      </div>
      <figcaption className="heatmap-legend">
        <span>Less</span>
        {[0, 1, 2, 3, 4].map((l) => (
          <span key={l} className="heat" data-level={l} aria-hidden="true" />
        ))}
        <span>More</span>
      </figcaption>
    </figure>
  );
}

const WEEKDAY = ['Sun', 'Mon', '', 'Wed', '', 'Fri', ''];

function Row({ day, columns }: { day: number; columns: HeatCell[][] }) {
  return (
    <>
      <span className="heatmap-day">{WEEKDAY[day]}</span>
      {columns.map((col) => {
        const c = col[day];
        return <span key={c.date} className="heat" data-level={c.future ? undefined : c.level} data-future={c.future || undefined} title={cellTitle(c)} />;
      })}
    </>
  );
}
