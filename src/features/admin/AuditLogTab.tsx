import { useEffect, useState } from 'react';
import {
  ApiError,
  auditActionLabel,
  serversApi,
  useServerAuditLog,
  useUserProfiles,
} from '@discordia/core';
import type { AuditLogFilters, AuditLogParticipants } from '@discordia/core';

import { Avatar } from '../../ui/Avatar';
import { EmptyState } from '../../ui/EmptyState';
import { Icon } from '../../ui/Icon';
import type { IconName } from '../../ui/Icon';
import { AdminSectionHeader, ListStatus, LoadMore } from './AdminSection';
import { AuditLogFilter } from './AuditLogFilter';

const dates = new Intl.DateTimeFormat('es-AR', { dateStyle: 'medium', timeStyle: 'short' });
const actionIcons: Record<string, IconName> = {
  SERVER_BANNED: 'ban',
  SERVER_UNBANNED: 'check',
  SERVER_KICKED: 'userMinus',
  TIMEOUT_APPLIED: 'micOff',
  TIMEOUT_REMOVED: 'mic',
};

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
  const [participantsDenied, setParticipantsDenied] = useState<string | null>(null);
  const [participantsAttempt, setParticipantsAttempt] = useState(0);
  const options = participants?.serverId === serverId ? participants.data : null;
  useEffect(() => {
    const controller = new AbortController();
    setParticipantsError(null);
    setParticipantsDenied(null);
    void (async () => {
      try {
        const data = await serversApi.getAuditLogParticipants(serverId, controller.signal);
        if (!controller.signal.aborted) setParticipants({ serverId, data });
      } catch (error) {
        if (!controller.signal.aborted) {
          if (error instanceof ApiError && [401, 403].includes(error.status)) {
            setParticipantsDenied(serverId);
            setParticipants(null);
          }
          setParticipantsError('No se pudieron cargar los responsables y usuarios afectados.');
        }
      }
    })();
    return () => controller.abort();
  }, [serverId, participantsAttempt]);
  const log = useServerAuditLog(serverId, filters, participantsDenied !== serverId);
  const accessDenied = log.accessDenied || participantsDenied === serverId;
  const profiles = useUserProfiles(
    accessDenied
      ? []
      : [
          ...log.entries.flatMap((entry) => [
            entry.userId,
            ...(entry.actorId ? [entry.actorId] : []),
          ]),
          ...(options?.actorIds.filter((id): id is string => id !== null) ?? []),
          ...(options?.userIds ?? []),
        ],
  );
  const nameOf = (id: string | null) =>
    id ? (profiles[id]?.name ?? `Usuario ${id}`) : 'No registrado';

  if (accessDenied)
    return (
      <section aria-label="Registro de auditoría">
        <AdminSectionHeader
          title="Registro de auditoría"
          description="Acceso restringido a miembros con permisos de moderación."
        />
        <p
          role="alert"
          className="rounded-xl border border-danger-400/20 bg-danger-500/5 p-4 text-sm text-danger-300"
        >
          No tenés permiso para consultar el registro de auditoría.
        </p>
      </section>
    );

  return (
    <section aria-label="Registro de auditoría">
      <AdminSectionHeader
        title="Registro de auditoría"
        description="Baneos, expulsiones y aislamientos, incluidos sus levantamientos."
      />
      {participantsError && (
        <ListStatus
          isLoading={false}
          error={participantsError}
          onRetry={() => setParticipantsAttempt((current) => current + 1)}
          loadingLabel=""
        />
      )}
      {log.entries.length > 0 && (
        <p className="mb-3 text-xs font-bold text-fg-subtle uppercase">
          {log.entries.length} acciones registradas
        </p>
      )}
      <div className="overflow-hidden rounded-2xl border border-white/5">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[800px] table-fixed text-left text-sm">
            <colgroup>
              <col className="w-[18%]" />
              <col className="w-[24%]" />
              <col className="w-[24%]" />
              <col className="w-[14%]" />
              <col className="w-[20%]" />
            </colgroup>
            <thead className="bg-white/[0.025] text-[10px] font-bold text-fg-faint uppercase">
              <tr>
                <th className="px-3 py-3 md:px-4" scope="col">
                  <AuditLogFilter
                    label="Acción"
                    value={filters.action ?? ''}
                    onChange={(action) => setFilters({ action })}
                    options={[
                      {
                        value: '',
                        label: 'Todas las acciones',
                        shortLabel: 'Todas',
                        icon: 'shield',
                      },
                      ...Object.entries(actionIcons).map(([value, icon]) => ({
                        value,
                        label: auditActionLabel(value),
                        icon,
                      })),
                    ]}
                  />
                </th>
                <th className="px-3 py-3 md:px-4" scope="col">
                  <AuditLogFilter
                    label="Responsable"
                    value={filters.actorId ?? ''}
                    disabled={!options}
                    onChange={(actorId) => setFilters({ actorId })}
                    options={[
                      {
                        value: '',
                        label: 'Todos los responsables',
                        shortLabel: 'Todos',
                        icon: 'users',
                      },
                      ...[...(options?.actorIds ?? [])]
                        .sort((a, b) => nameOf(a).localeCompare(nameOf(b), 'es'))
                        .map((id) => ({
                          value: id ?? 'none',
                          label: nameOf(id),
                          userId: id ?? undefined,
                          avatarUrl: id ? profiles[id]?.avatar_url : null,
                        })),
                    ]}
                  />
                </th>
                <th className="px-3 py-3 md:px-4" scope="col">
                  <AuditLogFilter
                    label="Afectado"
                    value={filters.userId ?? ''}
                    disabled={!options}
                    onChange={(userId) => setFilters({ userId })}
                    options={[
                      {
                        value: '',
                        label: 'Todos los afectados',
                        shortLabel: 'Todos',
                        icon: 'users',
                      },
                      ...[...(options?.userIds ?? [])]
                        .sort((a, b) => nameOf(a).localeCompare(nameOf(b), 'es'))
                        .map((id) => ({
                          value: id,
                          label: nameOf(id),
                          userId: id,
                          avatarUrl: profiles[id]?.avatar_url,
                        })),
                    ]}
                  />
                </th>
                <th className="px-3 py-3 md:px-4" scope="col">
                  <AuditLogFilter
                    label="Fecha y hora"
                    value={filters.order ?? 'desc'}
                    onChange={(order) => setFilters({ order: order as 'asc' | 'desc' })}
                    options={[
                      { value: 'desc', label: 'Más recientes', shortLabel: 'Recientes' },
                      { value: 'asc', label: 'Más antiguos', shortLabel: 'Antiguos' },
                    ]}
                  />
                </th>
                <th className="px-3 py-3 md:px-4" scope="col">
                  Motivo
                </th>
              </tr>
            </thead>
            <tbody>
              {(log.isLoading || log.error) && (
                <tr>
                  <td colSpan={5} className="px-4">
                    <ListStatus
                      isLoading={log.isLoading}
                      error={log.error}
                      onRetry={() => void log.reload()}
                      loadingLabel="Cargando registro de auditoría..."
                    />
                  </td>
                </tr>
              )}
              {!log.isLoading && !log.error && log.entries.length === 0 && (
                <tr>
                  <td colSpan={5}>
                    <EmptyState
                      icon="shield"
                      title={
                        filters.action || filters.actorId || filters.userId
                          ? 'No hay acciones que coincidan con los filtros.'
                          : 'No hay acciones de moderación registradas.'
                      }
                    />
                  </td>
                </tr>
              )}
              {log.entries.map((entry) => (
                <tr className="animate-enter border-t border-white/5 align-middle" key={entry.id}>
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
                    <span className="flex min-w-0 items-center gap-3">
                      {entry.actorId && (
                        <Avatar
                          id={entry.actorId}
                          name={nameOf(entry.actorId)}
                          src={profiles[entry.actorId]?.avatar_url}
                          tone="tone-brand"
                        />
                      )}
                      <span
                        className="min-w-0 truncate text-sm font-semibold"
                        title={nameOf(entry.actorId)}
                      >
                        {nameOf(entry.actorId)}
                      </span>
                    </span>
                  </td>
                  <td className="p-3 md:px-4" title={entry.userId}>
                    <span className="flex min-w-0 items-center gap-3">
                      <Avatar
                        id={entry.userId}
                        name={nameOf(entry.userId)}
                        src={profiles[entry.userId]?.avatar_url}
                        tone="tone-brand"
                      />
                      <span
                        className="min-w-0 truncate text-sm font-semibold"
                        title={nameOf(entry.userId)}
                      >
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
      <LoadMore
        hasMore={log.hasMore}
        isLoading={log.isLoadingMore}
        onLoadMore={() => void log.loadMore()}
      />
    </section>
  );
}
