import { useEffect, useState } from 'react';
import { getPlatformStatus, usePlatformStatusUpdates, type PlatformStatusResponse } from '@discordia/core';

const labels = { operational: 'Operativo', degraded: 'Degradado', maintenance: 'En mantenimiento' };

export function PlatformStatusPage() {
  const [data, setData] = useState<PlatformStatusResponse | null>(null);
  const [error, setError] = useState(false);
  const [loading, setLoading] = useState(true);
  const [refresh, setRefresh] = useState(0);
  usePlatformStatusUpdates(() => setRefresh((value) => value + 1));

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      setLoading(true);
      try {
        const result = await getPlatformStatus(controller.signal);
        if (!controller.signal.aborted) { setData(result); setError(false); }
      } catch {
        if (!controller.signal.aborted) setError(true);
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }
    void load();
    return () => { controller.abort(); };
  }, [refresh]);

  return (
    <div className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-8">
      <div className="mx-auto max-w-3xl space-y-6">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold">Estado de la plataforma</h1>
            <p className="mt-1 text-sm text-fg-subtle">Consultá el estado actual y los incidentes activos. Los cambios se actualizan en tiempo real.</p>
          </div>
          <button className="secondary-button" disabled={loading} onClick={() => setRefresh((value) => value + 1)} type="button">{loading ? 'Actualizando...' : 'Actualizar'}</button>
        </header>
        {error && <p className="rounded-xl border border-danger-500/30 bg-danger-500/10 p-4 text-sm" role="alert">No se pudo consultar el estado actual. Intentá nuevamente.</p>}
        {loading && !data && <p role="status">Consultando estado...</p>}
        {data && !error && <>
          <section className={`rounded-xl border p-5 ${data.status === 'operational' ? 'border-success-500/30 bg-success-500/10' : 'border-warning-500/30 bg-warning-500/10'}`} aria-label="Estado actual">
            <p className="text-sm text-fg-subtle">Estado actual</p>
            <p className="mt-1 text-xl font-semibold" role="status">{labels[data.status]}</p>
          </section>
          <section aria-labelledby="active-incidents-title" className="space-y-3">
            <h2 id="active-incidents-title" className="text-lg font-semibold">Incidentes activos</h2>
            {data.incidents.length === 0 && <p className="text-sm text-fg-subtle">No hay incidentes activos. Todos los servicios funcionan con normalidad.</p>}
            {data.incidents.map((incident) => (
              <article className="space-y-3 rounded-xl border border-white/10 bg-surface-raised p-5 [overflow-wrap:anywhere]" key={incident.id}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-semibold">{incident.title}</h3>
                  <span className="rounded-full bg-warning-500/10 px-2 py-1 text-xs text-warning-200">{labels[incident.status]}</span>
                </div>
                <p className="whitespace-pre-wrap text-sm leading-relaxed">{incident.description}</p>
                <p className="text-sm text-fg-subtle">Servicios afectados: {incident.affectedServices.join(', ')}</p>
                <p className="text-xs text-fg-subtle">Publicado: <time dateTime={incident.createdAt}>{new Date(incident.createdAt).toLocaleString('es-AR')}</time></p>
              </article>
            ))}
          </section>
        </>}
      </div>
    </div>
  );
}
