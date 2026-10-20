import { useMemo } from 'react';
import { useAuth, useUserProfiles } from '@discordia/core';
import type { PublicUser } from '@discordia/core';

/** El otro participante de una conversación de DM; undefined si todavía no se conoce. */
export function directPeerId(
  participantIds: readonly string[],
  userId: string | undefined,
): string | undefined {
  return participantIds.find((id) => id !== userId);
}

/** Nombre del otro participante, con un genérico mientras su perfil no llegó. */
export function directPeerName(profile: PublicUser | undefined): string {
  return profile?.name ?? 'Usuario';
}

/** Perfiles de los otros participantes de `conversations` (id -> perfil, solo los ya cargados). */
export function useDirectPeerProfiles(
  conversations: readonly { participantIds: readonly string[] }[],
): Record<string, PublicUser> {
  const { user } = useAuth();
  const peerIds = useMemo(
    () =>
      conversations.flatMap((conversation) =>
        conversation.participantIds.filter((id) => id !== user?.id),
      ),
    [conversations, user?.id],
  );
  return useUserProfiles(peerIds);
}
