import { useCallback, useEffect, useMemo, useState } from 'react';

import { getUserErrorMessage, useUserProfiles } from '@discordia/core';
import type { ServerMember, ServerRole } from '@discordia/core';

import { useServices } from '../../services/ServicesContext';
import { usePagedList } from './usePagedList';

/**
 * Miembros del servidor para el panel de administración, con su perfil público
 * y el rol más alto de cada uno. Los roles salen de /roles/:id/members (primera
 * página de cada rol): alcanza para mostrar el rol principal.
 */
export function useMemberDirectory(serverId: string) {
  const { moderation } = useServices();
  const members = usePagedList<ServerMember>(
    serverId,
    (cursor, signal) => moderation.listMembers(serverId, cursor, signal),
    (member) => member.userId,
    (error) => getUserErrorMessage(error, 'No se pudieron cargar los miembros.'),
  );

  const [topRoles, setTopRoles] = useState<Record<string, ServerRole>>({});
  const loadRoles = useCallback(
    async (signal?: AbortSignal) => {
      try {
        const roles = await moderation.listRoles(serverId, signal);
        const pages = await Promise.all(
          roles.map((role) => moderation.listRoleMembers(serverId, role.id, signal)),
        );
        const byUser: Record<string, ServerRole> = {};
        roles.forEach((role, index) => {
          for (const member of pages[index].data) {
            const current = byUser[member.userId];
            if (!current || role.position > current.position) byUser[member.userId] = role;
          }
        });
        if (!signal?.aborted) setTopRoles(byUser);
      } catch {
        // Sin roles la tabla sigue siendo útil: la columna muestra "Miembro".
      }
    },
    [moderation, serverId],
  );
  useEffect(() => {
    const controller = new AbortController();
    void loadRoles(controller.signal);
    return () => controller.abort();
  }, [loadRoles]);

  const ids = useMemo(() => members.items.map((member) => member.userId), [members.items]);
  const profiles = useUserProfiles(ids);
  const nameOf = useCallback(
    (userId: string) => profiles[userId]?.name ?? userId.slice(0, 8),
    [profiles],
  );

  return { ...members, profiles, nameOf, topRoles };
}
