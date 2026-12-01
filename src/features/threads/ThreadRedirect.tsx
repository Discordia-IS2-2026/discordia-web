import { useEffect, useState } from 'react';
import { Navigate } from 'react-router-dom';

import { getThreadCached } from '@discordia/core';

import { Spinner } from '../../ui/Spinner';

/**
 * `/servers/S/channels/<id>` con un id que no está en la lista de canales: si es un
 * hilo (getThread, con caché), redirige a su canal padre con el hilo abierto y el
 * mensaje; si no, o si falla, al servidor (que abre el canal predeterminado).
 */
export function ThreadRedirect({
  serverId,
  channelId,
  messageId,
}: {
  serverId: string;
  channelId: string;
  messageId?: string;
}) {
  const [target, setTarget] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setTarget(null);
    void getThreadCached(serverId, channelId).then((thread) => {
      if (!active) return;
      const server = `/servers/${encodeURIComponent(serverId)}`;
      if (!thread?.parentChannelId) {
        setTarget(server);
        return;
      }
      const query = new URLSearchParams({ thread: thread.id });
      if (messageId) query.set('threadMessage', messageId);
      setTarget(`${server}/channels/${encodeURIComponent(thread.parentChannelId)}?${query}`);
    });
    return () => {
      active = false;
    };
  }, [serverId, channelId, messageId]);

  if (target) return <Navigate to={target} replace />;
  return (
    <div
      className="flex flex-1 items-center justify-center gap-2 p-8 text-sm text-fg-subtle"
      role="status"
    >
      <Spinner /> Abriendo…
    </div>
  );
}
