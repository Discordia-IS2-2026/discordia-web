import { useEffect, useState } from 'react';
import { auditActionLabel, serversApi, useServerAuditLog, useUserProfiles } from '@discordia/core';
import type { AuditLogFilters, AuditLogParticipants } from '@discordia/core';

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
const selectClass =
  'mt-1.5 w-full rounded-xl border border-white/5 bg-surface-sunken px-3 py-2.5 text-sm text-fg outline-none focus-visible:outline-2 focus-visible:outline-primary-300 disabled:opacity-50';

export function AuditLogTab({ serverId }: { serverId: string }) {
  const [selection, setSelection] = useState<{ serverId: string; filters: AuditLogFilters }>({
    serverId,
    filters: {},
  });
  const filters = selection.serverId === serverId ? selection.filters : {};
  const setFilters = (patch: AuditLogFilters) =>
    setSelection({ serverId, filters: { ...filters, ...patch } });
  const [participants, setParticipants] = useState<{
    serverId: string;
    data: AuditLogParticipants;
  } | null>(null);
  const [participantsError, setParticipantsError] = useState<string | null>(null);
  const [participantsAttempt, setParticipantsAttempt] = useState(0);
  const options = participants?.serverId === serverId ? participants.data : null;
  useEffect(() => {
    const controller = new AbortController();
    setParticipantsError(null);
    void (async () => {
      try {
        const data = await serversApi.getAuditLogParticipants(serverId, controller.signal);
        if (!controller.signal.aborted) setParticipants({ serverId, data });
      } catch {
        if (!controller.signal.aborted)
          setParticipantsError('No se pudieron cargar los responsables y usuarios afectados.');
      }
    })();
    return () => controller.abort();
  }, [serverId, participantsAttempt]);
  const log = useServerAuditLog(serverId, filters);
  const profiles = useUserProfiles([
    ...log.entries.flatMap((entry) => [entry.userId, ...(entry.actorId ? [entry.actorId] : [])]),
    ...(options?.actorIds.filter((id): id is string => id !== null) ?? []),
    ...(options?.userIds ?? []),
  ]);
  const nameOf = (id: string | null) =>
    id ? (profiles[id]?.name ?? `Usuario ${id}`) : 'No registrado';

  return (
    <section aria-label="Registro de auditoría">
      <AdminSectionHeader
        title="Registro de auditoría"
        description="Baneos, expulsiones y aislamientos, incluidos sus levantamientos."
      />
      <div className="mb-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <label className="text-xs font-bold text-fg-subtle">
          Acción
          <select
            className={selectClass}
            value={filters.action ?? ''}
            onChange={(event) => setFilters({ action: event.target.value })}
          >
            <option value="">Todas las acciones</option>
            {Object.keys(actionIcons).map((action) => (
              <option key={action} value={action}>
                {auditActionLabel(action)}
              </option>
            ))}
          </select>
        </label>
        <label className="text-xs font-bold text-fg-subtle">
          Responsable
          <select
            className={selectClass}
            disabled={!options}
            value={filters.actorId ?? ''}
            onChange={(event) => setFilters({ actorId: event.target.value })}
          >
            <option value="">Todos los responsables</option>
            {[...(options?.actorIds ?? [])]
              .sort((a, b) => nameOf(a).localeCompare(nameOf(b), 'es'))
              .map((id) => (
                <option key={id ?? 'none'} value={id ?? 'none'}>
                  {nameOf(id)}
                </option>
              ))}
          </select>
        </label>
        <label className="text-xs font-bold text-fg-subtle">
          Afectado
          <select
            className={selectClass}
            disabled={!options}
            value={filters.userId ?? ''}
            onChange={(event) => setFilters({ userId: event.target.value })}
          >
            <option value="">Todos los afectados</option>
            {[...(options?.userIds ?? [])]
              .sort((a, b) => nameOf(a).localeCompare(nameOf(b), 'es'))
              .map((id) => (
                <option key={id} value={id}>
                  {nameOf(id)}
                </option>
              ))}
          </select>
        </label>
        <label className="text-xs font-bold text-fg-subtle">
          Orden
          <select
            className={selectClass}
            value={filters.order ?? 'desc'}
            onChange={(event) => setFilters({ order: event.target.value as 'asc' | 'desc' })}
          >
            <option value="desc">Más recientes primero</option>
            <option value="asc">Más antiguos primero</option>
          </select>
        </label>
      </div>
      {participantsError && (
        <ListStatus
          isLoading={false}
          error={participantsError}
          onRetry={() => setParticipantsAttempt((current) => current + 1)}
          loadingLabel=""
        />
      )}
      <ListStatus
        isLoading={log.isLoading}
        error={log.error}
        onRetry={() => void log.reload()}
        loadingLabel="Cargando registro de auditoría..."
      />
      {!log.isLoading && !log.error && log.entries.length === 0 && (
        <EmptyState
          icon="shield"
          title={
            filters.action || filters.actorId || filters.userId
              ? 'No hay acciones que coincidan con los filtros.'
              : 'No hay acciones de moderación registradas.'
          }
        />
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
