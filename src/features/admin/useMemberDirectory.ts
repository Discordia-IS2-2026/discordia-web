import { useCallback, useMemo } from 'react';

import { getUserErrorMessage, useUserProfiles } from '@discordia/core';
import type { ServerMember } from '@discordia/core';

import { useServices } from '../../services/ServicesContext';
import { useTopRoles } from '../members/useTopRoles';
import { usePagedList } from './usePagedList';

/** Miembros del servidor para el panel de administración, con perfil y rol principal. */
export function useMemberDirectory(serverId: string) {
  const { moderation } = useServices();
  const members = usePagedList<ServerMember>(
    serverId,
    (cursor, signal) => moderation.listMembers(serverId, cursor, signal),
    (member) => member.userId,
    (error) => getUserErrorMessage(error, 'No se pudieron cargar los miembros.'),
  );

  const { byUser: topRoles } = useTopRoles(serverId);

  const ids = useMemo(() => members.items.map((member) => member.userId), [members.items]);
  const profiles = useUserProfiles(ids);
  const nameOf = useCallback(
    (userId: string) => profiles[userId]?.name ?? userId.slice(0, 8),
    [profiles],
  );

  return { ...members, profiles, nameOf, topRoles };
}
