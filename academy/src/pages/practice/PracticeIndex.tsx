/** Practice overview: the four playgrounds and a count of every graded challenge by kind and difficulty. */
import { useMemo, type ComponentType } from 'react';
import { Link } from 'react-router-dom';
import type { Difficulty } from '../../content/types';
import { PageHeader, Section } from '../../components/ui/Page';
import { KIND_LABEL, formatCount, icons } from '../../components/workbench';
import { datasetCatalog } from '../../engines/sql/catalog';
import { useContent } from '../../lib/content';
import { useProgress } from '../../state';
import { DIFFICULTIES, KINDS, collectChallenges, countChallenges, type Kind } from './exercises';
import { PYTHON_EXAMPLES, PYTHON_SAMPLE_FILES } from './samples';

const DIFF_LABEL: Record<Difficulty, string> = { beginner: 'Beginner', intermediate: 'Intermediate', advanced: 'Advanced' };

interface Playground {
  to: string;
  name: string;
  Icon: ComponentType<{ size?: number }>;
  what: string;
  facts: string[];
}

export default function PracticeIndex() {
  const { phases, projects } = useContent();
  const snap = useProgress();
  const all = useMemo(() => collectChallenges(phases, projects), [phases, projects]);
  const open = useMemo(() => all.filter((e) => e.source !== 'exam'), [all]);
  const counts = useMemo(() => countChallenges(open), [open]);
  const examCount = all.length - open.length;

  const solved = useMemo(() => {
    const byKind: Record<Kind, number> = { sql: 0, python: 0, cli: 0 };
    let total = 0;
    for (const e of open) {
      if (snap.exercises[e.exercise.id]?.solvedAt) {
        byKind[e.exercise.kind]++;
        total++;
      }
    }
    return { byKind, total };
  }, [open, snap.exercises]);

  const tableCount = datasetCatalog.reduce((n, d) => n + d.tables.length, 0);

  const playgrounds: Playground[] = [
    {
      to: '/practice/sql',
      name: 'SQL playground',
      Icon: icons.IconDatabase,
      what: 'Real PostgreSQL in this tab. Query the practice datasets, or build your own tables in a blank database that is kept between visits.',
      facts: [`${datasetCatalog.length} datasets`, `${tableCount} tables`, 'CSV export'],
    },
    {
      to: '/practice/python',
      name: 'Python playground',
      Icon: icons.IconPython,
      what: 'Python 3 with sample files to read and write: an orders extract, product events and a paginated customers API.',
      facts: [`${Object.keys(PYTHON_SAMPLE_FILES).length} sample files`, `${PYTHON_EXAMPLES.length} example programs`, 'pandas on demand'],
    },
    {
      to: '/practice/cli',
      name: 'Shell playground',
      Icon: icons.IconTerminal,
      what: 'A Linux-style shell over a sample home directory: pipeline logs, CSV files and a small git repository.',
      facts: ['logs and CSVs', 'pipes and redirection', 'git'],
    },
    {
      to: '/practice/pipelines',
      name: 'Pipeline playground',
      Icon: icons.IconPipeline,
      what: 'Python and SQL together: transform raw files in Python, load the CSV it writes into PostgreSQL, then query the result.',
      facts: ['extract, load, query', 'guided walkthrough'],
    },
  ];

  const filterLink = (q: Record<string, string>) => `/practice/challenges?${new URLSearchParams(q).toString()}`;

  return (
    <div className="page practice">
      <PageHeader
        title="Practice"
        lead="Playgrounds for trying things out, and every graded challenge from the curriculum in one list. Everything runs in this browser tab."
      />

      <Section title="Playgrounds" id="playgrounds">
        <ul className="pr-playgrounds">
          {playgrounds.map((p) => (
            <li key={p.to}>
              <Link to={p.to} className="pr-playground">
                <span className="pr-playground-icon">
                  <p.Icon size={20} />
                </span>
                <span className="pr-playground-body">
                  <span className="pr-playground-name">{p.name}</span>
                  <span className="pr-playground-what">{p.what}</span>
                  <span className="pr-playground-facts">
                    {p.facts.map((f) => (
                      <span key={f}>{f}</span>
                    ))}
                  </span>
                </span>
                <icons.IconArrowRight className="pr-playground-go" />
              </Link>
            </li>
          ))}
        </ul>
      </Section>

      <Section
        title="Challenges"
        id="challenges"
        aside={
          <Link className="btn btn-secondary btn-sm" to="/practice/challenges">
            Browse all {formatCount(counts.total)}
          </Link>
        }
      >
        {counts.total === 0 ? (
          <p className="pr-muted">No graded exercises are in the curriculum yet.</p>
        ) : (
          <>
            <div className="table-wrap pr-counts-wrap">
              <table className="table pr-counts">
                <caption className="sr-only">Challenges by kind and difficulty, with how many you have solved</caption>
                <thead>
                  <tr>
                    <th scope="col">Kind</th>
                    {DIFFICULTIES.map((d) => (
                      <th key={d} scope="col" className="num">
                        {DIFF_LABEL[d]}
                      </th>
                    ))}
                    <th scope="col" className="num">
                      All
                    </th>
                    <th scope="col" className="num">
                      Solved
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {KINDS.map((k) => (
                    <tr key={k}>
                      <th scope="row">
                        <Link to={filterLink({ kind: k })}>{KIND_LABEL[k]}</Link>
                      </th>
                      {DIFFICULTIES.map((d) => (
                        <td key={d} className="num">
                          {counts.grid[k][d] > 0 ? (
                            <Link to={filterLink({ kind: k, difficulty: d })} aria-label={`${counts.grid[k][d]} ${DIFF_LABEL[d].toLowerCase()} ${KIND_LABEL[k]} challenges`}>
                              {counts.grid[k][d]}
                            </Link>
                          ) : (
                            <span className="pr-muted">0</span>
                          )}
                        </td>
                      ))}
                      <td className="num">{counts.byKind[k]}</td>
                      <td className="num">
                        <SolvedCell solved={solved.byKind[k]} total={counts.byKind[k]} />
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr>
                    <th scope="row">Total</th>
                    {DIFFICULTIES.map((d) => (
                      <td key={d} className="num">
                        {counts.byDifficulty[d]}
                      </td>
                    ))}
                    <td className="num">{counts.total}</td>
                    <td className="num">
                      <SolvedCell solved={solved.total} total={counts.total} />
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
            {examCount > 0 && (
              <p className="pr-note">
                {examCount} more {examCount === 1 ? 'exercise belongs' : 'exercises belong'} to phase exams. They stay out of this count so the exam is new
                to you; the challenge list can show them.
              </p>
            )}
          </>
        )}
      </Section>
    </div>
  );
}

function SolvedCell({ solved, total }: { solved: number; total: number }) {
  if (total === 0) return <span className="pr-muted">–</span>;
  return (
    <span className="pr-solved" data-done={solved === total || undefined}>
      {solved}
      <span className="pr-muted"> / {total}</span>
    </span>
  );
}
