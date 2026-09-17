import { useParams } from 'react-router-dom';

import { PageShell } from '../components/PageShell';

export function ServerPage() {
  const { serverId } = useParams();

  return (
    <PageShell title="Server" description="Server channels and members will be displayed here.">
      <p>
        Server ID: <code>{serverId}</code>
      </p>
    </PageShell>
  );
}
