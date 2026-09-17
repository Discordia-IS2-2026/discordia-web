import { Link, useParams } from 'react-router-dom';

import { PageShell } from '../components/PageShell';

export function InvitePage() {
  const { code } = useParams();

  return (
    <PageShell title="Server invitation" description="Invitation details will be loaded here.">
      <p>
        Invite code: <code>{code}</code>
      </p>
      <Link to="/app">Open Discordia</Link>
    </PageShell>
  );
}
