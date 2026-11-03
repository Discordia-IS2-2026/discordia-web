import { useMemo } from 'react';

import { useAuth, useUserProfiles } from '@discordia/core';

/** El usuario de la sesión con su foto (la sesión no la trae; sale del perfil público). */
export function useCurrentUser() {
  const { user } = useAuth();
  const ids = useMemo(() => (user ? [user.id] : []), [user]);
  const profiles = useUserProfiles(ids);
  return { user, avatarUrl: user ? (profiles[user.id]?.avatar_url ?? null) : null };
}
