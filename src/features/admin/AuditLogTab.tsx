import { auditActionLabel, useServerAuditLog, useUserProfiles } from '@discordia/core';

import { Avatar } from '../../ui/Avatar';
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
        <>
          <p className="mb-3 text-xs font-bold text-fg-subtle uppercase">
            {log.entries.length} acciones registradas
          </p>
          <div className="overflow-hidden rounded-2xl border border-white/5">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-white/[0.025] text-[10px] font-bold text-fg-faint uppercase">
                  <tr>
                    <th className="px-3 py-3 md:px-4" scope="col">
                      Acción
                    </th>
                    <th className="px-3 py-3 md:px-4" scope="col">
                      Responsable
                    </th>
                    <th className="px-3 py-3 md:px-4" scope="col">
                      Usuario afectado
                    </th>
                    <th className="px-3 py-3 md:px-4" scope="col">
                      Fecha y hora
                    </th>
                    <th className="px-3 py-3 md:px-4" scope="col">
                      Motivo
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {log.entries.map((entry) => (
                    <tr
                      className="animate-enter border-t border-white/5 align-middle"
                      key={entry.id}
                    >
                      <td className="p-3 text-fg-muted md:px-4">
                        <span className="flex items-center gap-2">
                          <Icon
                            className="shrink-0 text-fg-subtle"
                            name={actionIcons[entry.action] ?? 'shield'}
                          />
                          <span>{auditActionLabel(entry.action)}</span>
                        </span>
                        {entry.until && (
                          <p className="mt-1 text-[11px] text-fg-faint">
                            Hasta {dates.format(new Date(entry.until))}
                          </p>
                        )}
                      </td>
                      <td className="p-3 md:px-4" title={entry.actorId ?? undefined}>
                        <span className="flex items-center gap-3">
                          {entry.actorId && (
                            <Avatar
                              id={entry.actorId}
                              name={nameOf(entry.actorId)}
                              src={profiles[entry.actorId]?.avatar_url}
                              tone="tone-brand"
                            />
                          )}
                          <span className="text-sm font-semibold whitespace-nowrap">
                            {nameOf(entry.actorId)}
                          </span>
                        </span>
                      </td>
                      <td className="p-3 md:px-4" title={entry.userId}>
                        <span className="flex items-center gap-3">
                          <Avatar
                            id={entry.userId}
                            name={nameOf(entry.userId)}
                            src={profiles[entry.userId]?.avatar_url}
                            tone="tone-brand"
                          />
                          <span className="text-sm font-semibold whitespace-nowrap">
                            {nameOf(entry.userId)}
                          </span>
                        </span>
                      </td>
                      <td className="p-3 text-[11px] text-fg-faint md:px-4">
                        <time dateTime={entry.occurredAt}>
                          {dates.format(new Date(entry.occurredAt))}
                        </time>
                      </td>
                      <td className="p-3 text-sm whitespace-pre-wrap break-words text-fg-muted md:px-4">
                        {entry.reason || 'Sin motivo registrado'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
      <LoadMore
        hasMore={log.hasMore}
        isLoading={log.isLoadingMore}
        onLoadMore={() => void log.loadMore()}
      />
    </section>
  );
}
