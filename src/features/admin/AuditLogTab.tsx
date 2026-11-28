import { auditActionLabel, useServerAuditLog, useUserProfiles } from '@discordia/core';

import { Button } from '../../ui/Button';
import { EmptyState } from '../../ui/EmptyState';
import { AdminSectionHeader, ListStatus, LoadMore } from './AdminSection';

const dates = new Intl.DateTimeFormat('es-AR', { dateStyle: 'medium', timeStyle: 'short' });

export function AuditLogTab({ serverId }: { serverId: string }) {
  const log = useServerAuditLog(serverId);
  const profiles = useUserProfiles(
    log.entries.flatMap((entry) => [entry.userId, ...(entry.actorId ? [entry.actorId] : [])]),
  );
  const nameOf = (id: string | null) =>
    id ? (profiles[id]?.name ?? `Usuario ${id}`) : 'No registrado';

  return (
    <section aria-label="Registro de auditoría">
      <AdminSectionHeader
        title="Registro de auditoría"
        description="Baneos, expulsiones y aislamientos, incluidos sus levantamientos. Más recientes primero."
        action={
          <Button
            disabled={log.isLoading || log.isLoadingMore}
            onClick={() => void log.reload()}
            size="sm"
            variant="secondary"
          >
            Actualizar
          </Button>
        }
      />
      <ListStatus
        isLoading={log.isLoading}
        error={log.error}
        onRetry={() => void log.reload()}
        loadingLabel="Cargando registro de auditoría..."
      />
      {!log.isLoading && !log.error && log.entries.length === 0 && (
        <EmptyState icon="shield" title="No hay acciones de moderación registradas." />
      )}
      {log.entries.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="text-fg-subtle">
              <tr>
                <th className="p-3" scope="col">
                  Acción
                </th>
                <th className="p-3" scope="col">
                  Responsable
                </th>
                <th className="p-3" scope="col">
                  Usuario afectado
                </th>
                <th className="p-3" scope="col">
                  Fecha y hora
                </th>
                <th className="p-3" scope="col">
                  Motivo
                </th>
              </tr>
            </thead>
            <tbody>
              {log.entries.map((entry) => (
                <tr className="border-t border-white/5 align-top" key={entry.id}>
                  <td className="p-3">
                    {auditActionLabel(entry.action)}
                    {entry.until && (
                      <p className="mt-1 text-xs text-fg-subtle">
                        Hasta {dates.format(new Date(entry.until))}
                      </p>
                    )}
                  </td>
                  <td className="p-3 break-words" title={entry.actorId ?? undefined}>
                    {nameOf(entry.actorId)}
                  </td>
                  <td className="p-3 break-words" title={entry.userId}>
                    {nameOf(entry.userId)}
                  </td>
                  <td className="p-3">
                    <time dateTime={entry.occurredAt}>
                      {dates.format(new Date(entry.occurredAt))}
                    </time>
                  </td>
                  <td className="p-3 whitespace-pre-wrap break-words">
                    {entry.reason || 'Sin motivo registrado'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <LoadMore
        hasMore={log.hasMore}
        isLoading={log.isLoadingMore}
        onLoadMore={() => void log.loadMore()}
      />
    </section>
  );
}
