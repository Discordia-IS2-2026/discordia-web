import { Link } from 'react-router-dom';

import { PageShell } from '../components/PageShell';

export function NotFoundPage() {
  return (
    <PageShell title="Página no encontrada" description="La página solicitada no existe.">
      <Link to="/">Ir al inicio</Link>
    </PageShell>
  );
}
