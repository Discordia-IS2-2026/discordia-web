import { Link } from 'react-router-dom';

import { PageShell } from '../components/PageShell';

export function NotFoundPage() {
  return (
    <PageShell title="Page not found" description="The requested page does not exist.">
      <Link to="/">Go home</Link>
    </PageShell>
  );
}
