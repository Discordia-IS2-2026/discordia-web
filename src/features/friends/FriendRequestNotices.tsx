import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';

import { useFriends } from '@discordia/core';

import { useToast } from '../../state/ToastContext';

/**
 * Aviso en vivo de una solicitud de amistad nueva (US Amigos). FriendsProvider lo
 * dispara cuando llega `friend.updated` request_received por el socket de
 * notificaciones y la lista recargada ya tiene el perfil de quien la mandó.
 */
export function FriendRequestNotices() {
  const friends = useFriends();
  const toast = useToast();
  const navigate = useNavigate();
  const { onIncomingRequest } = friends;

  useEffect(
    () =>
      onIncomingRequest((user) => {
        toast.show(`${user.name} te envió una solicitud de amistad.`, {
          key: `friend-request:${user.id}`,
          duration: 10_000,
          action: { label: 'Ver', onClick: () => navigate('/friends') },
        });
      }),
    [onIncomingRequest, toast, navigate],
  );

  return null;
}
