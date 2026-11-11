import { useEffect, useState } from 'react';
import { getPlatformStatus, type PlatformIncident } from '@discordia/core';

const REFRESH_MS = 15_000;

export function PlatformStatusBanner() {
  const [incidents, setIncidents] = useState<PlatformIncident[]>([]);

  useEffect(() => {
    let active = true;
    const load = () => {
      void getPlatformStatus().then((result) => {
        if (active) setIncidents(result.incidents);
      }).catch(() => undefined);
    };
    load();
    const timer = window.setInterval(load, REFRESH_MS);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, []);

  if (incidents.length === 0) return null;

  return (
    <section aria-label="Estado de la plataforma" className="mx-4 mt-3 rounded-xl border border-warning-500/40 bg-warning-500/10 px-4 py-3 text-sm text-warning-200" role="status">
      <strong>Estado de la plataforma: {incidents[0].status === 'maintenance' ? 'mantenimiento' : 'degradado'}</strong>
      {incidents.map((incident) => <p className="mt-1" key={incident.id}><strong>{incident.title}.</strong> {incident.description} Servicios afectados: {incident.affectedServices.join(', ')}.</p>)}
    </section>
  );
}
