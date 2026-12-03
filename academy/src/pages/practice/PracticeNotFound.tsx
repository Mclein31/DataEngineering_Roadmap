import { Link } from 'react-router-dom';
import { EmptyState } from '../../components/ui/Feedback';

export default function PracticeNotFound() {
  return (
    <div className="page page-narrow">
      <EmptyState title="There is no playground at this address" center action={<Link className="btn btn-primary" to="/practice">Open Practice</Link>}>
        The link may be from an older version of the Academy.
      </EmptyState>
    </div>
  );
}
