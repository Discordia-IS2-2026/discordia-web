import { Link } from 'react-router-dom';

import { PageShell } from '../components/PageShell';

export function RegisterPage() {
  return (
    <PageShell title="Register" description="Account registration will be implemented here.">
      <Link to="/login">Back to login</Link>
    </PageShell>
  );
}
