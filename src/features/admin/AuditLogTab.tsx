import { auditActionLabel, useServerAuditLog, useUserProfiles } from '@discordia/core';

import { Avatar } from '../../ui/Avatar';
import { Button } from '../../ui/Button';
import { EmptyState } from '../../ui/EmptyState';
import { Icon } from '../../ui/Icon';
import type { IconName } from '../../ui/Icon';
import { AdminSectionHeader, ListStatus, LoadMore } from './AdminSection';

const dates = new Intl.DateTimeFormat('es-AR', { dateStyle: 'medium', timeStyle: 'short' });
const actionIcons: Record<string, IconName> = {
  SERVER_BANNED: 'ban',
  SERVER_UNBANNED: 'check',
  SERVER_KICKED: 'userMinus',
  TIMEOUT_APPLIED: 'micOff',
  TIMEOUT_REMOVED: 'mic',
};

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
                    <span className="flex items-center gap-2">
                      <Icon
                        className="shrink-0 text-fg-subtle"
                        name={actionIcons[entry.action] ?? 'shield'}
                      />
                      <span>{auditActionLabel(entry.action)}</span>
                    </span>
                    {entry.until && (
                      <p className="mt-1 text-xs text-fg-subtle">
                        Hasta {dates.format(new Date(entry.until))}
                      </p>
                    )}
                  </td>
                  <td className="p-3 break-words" title={entry.actorId ?? undefined}>
                    <span className="flex items-center gap-3">
                      {entry.actorId && (
                        <Avatar
                          id={entry.actorId}
                          name={nameOf(entry.actorId)}
                          src={profiles[entry.actorId]?.avatar_url}
                          tone="tone-brand"
                        />
                      )}
                      <span className="font-semibold">{nameOf(entry.actorId)}</span>
                    </span>
                  </td>
                  <td className="p-3 break-words" title={entry.userId}>
                    <span className="flex items-center gap-3">
                      <Avatar
                        id={entry.userId}
                        name={nameOf(entry.userId)}
                        src={profiles[entry.userId]?.avatar_url}
                        tone="tone-brand"
                      />
                      <span className="font-semibold">{nameOf(entry.userId)}</span>
                    </span>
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
