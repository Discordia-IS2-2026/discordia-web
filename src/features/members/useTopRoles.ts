import { useEffect, useState } from 'react';

import type { ServerRole } from '@discordia/core';

import { useServices } from '../../services/ServicesContext';

export interface TopRoles {
  /** Roles del servidor, del más alto al más bajo. */
  roles: ServerRole[];
  /** El rol más alto de cada miembro, por userId. */
  byUser: Record<string, ServerRole>;
}

const EMPTY: TopRoles = { roles: [], byUser: {} };

/**
 * Rol principal de cada miembro (el de mayor posición). Sale de
 * /roles/:id/members (primera página de cada rol): alcanza para agrupar y
 * mostrar el rol principal. Sin roles, todos quedan como "Miembro".
 */
export function useTopRoles(serverId: string, refreshKey = 0): TopRoles {
  const { moderation } = useServices();
  const [state, setState] = useState<TopRoles>(EMPTY);

  useEffect(() => {
    const controller = new AbortController();
    void (async () => {
      try {
        const roles = await moderation.listRoles(serverId, controller.signal);
        const pages = await Promise.all(
          roles.map((role) => moderation.listRoleMembers(serverId, role.id, controller.signal)),
        );
        const byUser: Record<string, ServerRole> = {};
        roles.forEach((role, index) => {
          for (const member of pages[index].data) {
            const current = byUser[member.userId];
            if (!current || role.position > current.position) byUser[member.userId] = role;
          }
        });
        if (!controller.signal.aborted)
          setState({ roles: [...roles].sort((a, b) => b.position - a.position), byUser });
      } catch {
        if (!controller.signal.aborted) setState(EMPTY);
      }
    })();
    return () => controller.abort();
  }, [moderation, serverId, refreshKey]);

  return state;
}
