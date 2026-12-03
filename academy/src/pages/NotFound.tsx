/** Unknown routes, and missing phases / modules / lessons (e.g. an old link after the curriculum changed). */
import { Link } from 'react-router-dom';
import { Icon } from '../components/ui/Icon';

export function NotFoundPanel({ title, detail }: { title: string; detail?: string }) {
  return (
    <div className="page page-narrow">
      <div className="notfound">
        <h1>{title}</h1>
        <p className="muted">
          {detail ?? 'The link may be out of date, or the page was moved when the curriculum changed.'} Your progress is not affected.
        </p>
        <div className="row row-wrap">
          <Link className="btn btn-primary" to="/">
            Go to dashboard
          </Link>
          <Link className="btn btn-secondary" to="/roadmap">
            <Icon name="roadmap" />
            Open the roadmap
          </Link>
        </div>
      </div>
    </div>
  );
}

export default function NotFound() {
  return <NotFoundPanel title="Page not found" detail="Nothing lives at this address." />;
}
