import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { getPlatformStatus, usePlatformStatusUpdates, type PlatformIncident } from '@discordia/core';

import { PLATFORM_STATUS_PATH } from '../routes/paths';

export function PlatformStatusBanner() {
  const [incidents, setIncidents] = useState<PlatformIncident[]>([]);
  const [dismissedIds, setDismissedIds] = useState<string[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [revision, setRevision] = useState(0);
  usePlatformStatusUpdates(() => setRevision((value) => value + 1));

  useEffect(() => {
    let active = true;
    const load = () => {
      void getPlatformStatus().then((result) => {
        if (active) setIncidents(result.incidents);
      }).catch(() => undefined);
    };
    load();
    return () => {
      active = false;
    };
  }, [revision]);

  const visibleIncidents = incidents.filter((incident) => !dismissedIds.includes(incident.id));
  const selectedIndex = Math.max(0, visibleIncidents.findIndex((incident) => incident.id === selectedId));
  const incident = visibleIncidents[selectedIndex];

  if (!incident) return null;

  function move(direction: number) {
    setSelectedId(visibleIncidents[(selectedIndex + direction + visibleIncidents.length) % visibleIncidents.length].id);
  }

  return (
    <section aria-label="Estado de la plataforma" className="absolute top-3 right-3 z-30 max-h-[calc(100%-1.5rem)] w-[calc(100%-1.5rem)] max-w-sm overflow-y-auto rounded-xl border border-warning-500/40 bg-[#242119] px-3 py-2 text-xs text-warning-200 shadow-xl" >
      <div className="mb-2 flex items-center justify-between gap-2">
        <p className="text-xs font-medium uppercase tracking-wide opacity-75">Estado de la plataforma</p>
        <button aria-label="Cerrar avisos de incidentes" className="flex size-8 shrink-0 items-center justify-center rounded-lg text-xl hover:bg-warning-500/15 focus-visible:outline-2 focus-visible:outline-offset-2" onClick={() => setDismissedIds(incidents.map((item) => item.id))} type="button">×</button>
      </div>
      <div aria-atomic="true" aria-live="polite">
          <article className="space-y-1.5" key={incident.id}>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <h2 className="min-w-0 break-words text-sm font-semibold [overflow-wrap:anywhere]">{incident.title}</h2>
              <span className="rounded-full border border-warning-500/30 bg-warning-500/10 px-2 py-0.5 text-xs font-medium">
                {incident.status === 'maintenance' ? 'Mantenimiento' : 'Degradado'}
              </span>
            </div>
            <p className="whitespace-pre-wrap break-words leading-relaxed opacity-90 [overflow-wrap:anywhere]">{incident.description}</p>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="opacity-75">Servicios afectados:</span>
              {incident.affectedServices.map((service, index) => (
                <span className="max-w-full rounded-md bg-warning-500/10 px-2 py-1 [overflow-wrap:anywhere]" key={`${service}-${index}`}>{service}</span>
              ))}
            </div>
          </article>
      </div>
      {/* El detalle de todos los incidentes, en Ajustes de la cuenta → Ayuda. */}
      <Link className="mt-2 inline-block font-semibold text-warning-100 underline underline-offset-2 hover:text-fg focus-visible:outline-2 focus-visible:outline-offset-2" to={PLATFORM_STATUS_PATH}>Ver estado</Link>
      {visibleIncidents.length > 1 && (
        <nav aria-label="Navegar incidentes" className="mt-2 flex items-center justify-between border-t border-warning-500/20 pt-2">
          <button aria-label="Incidente anterior" className="rounded-lg px-3 py-1.5 hover:bg-warning-500/15 focus-visible:outline-2 focus-visible:outline-offset-2" onClick={() => move(-1)} type="button">← Anterior</button>
          <span className="text-xs opacity-75">{selectedIndex + 1} de {visibleIncidents.length}</span>
          <button aria-label="Incidente siguiente" className="rounded-lg px-3 py-1.5 hover:bg-warning-500/15 focus-visible:outline-2 focus-visible:outline-offset-2" onClick={() => move(1)} type="button">Siguiente →</button>
        </nav>
      )}
    </section>
  );
}
