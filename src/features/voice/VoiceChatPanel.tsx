import { useCallback, useEffect, useState } from 'react';

import { getUserErrorMessage, serversApi } from '@discordia/core';
import type { VisibleChannel } from '@discordia/core';

import { ChannelView } from '../chat/ChannelView';
import { Button } from '../../ui/Button';
import { Icon } from '../../ui/Icon';
import { IconButton } from '../../ui/IconButton';
import { Spinner } from '../../ui/Spinner';

interface VoiceChatPanelProps {
  serverId: string;
  serverName?: string;
  channelId: string;
  channelName: string;
  onClose: () => void;
}

/**
 * Chat de texto del canal de voz, al costado de la sala (como en Discord). Los
 * mensajes viven en messaging bajo el id del canal de voz; los permisos efectivos
 * se piden a servers porque la sala puede estar abierta desde otro servidor.
 */
export function VoiceChatPanel({
  serverId,
  serverName,
  channelId,
  channelName,
  onClose,
}: VoiceChatPanelProps) {
  const [channel, setChannel] = useState<VisibleChannel | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(
    async (signal?: AbortSignal) => {
      setError(null);
      try {
        const channels = await serversApi.listChannels(serverId, signal);
        if (signal?.aborted) return;
        const found = channels.find((item) => item.id === channelId) ?? null;
        setChannel(found);
        if (!found) setError('Ya no tenés acceso al chat de este canal.');
      } catch (caught) {
        if (signal?.aborted) return;
        setError(getUserErrorMessage(caught, 'No se pudo abrir el chat del canal.'));
      }
    },
    [channelId, serverId],
  );

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  return (
    <aside
      aria-label={`Chat de ${channelName}`}
      className="absolute inset-0 z-10 flex min-h-0 flex-col border-white/10 bg-surface md:static md:w-[380px] md:shrink-0 md:border-l"
    >
      <header className="flex shrink-0 items-center gap-3 border-b border-white/5 bg-surface-header/95 px-4 py-3">
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-primary-500/15 text-primary-300">
          <Icon name="hash" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-[15px] font-bold">Chat de {channelName}</h2>
          <p className="truncate text-[11px] text-fg-subtle">
            Lo ven todos los que pueden ver el canal
          </p>
        </div>
        <IconButton icon="x" label="Cerrar chat" onClick={onClose} variant="soft" />
      </header>

      {channel ? (
        <div className="flex min-h-0 flex-1 flex-col">
          <ChannelView
            channel={channel}
            channelId={channel.id}
            key={`${serverId}:${channel.id}`}
            serverId={serverId}
            serverName={serverName}
          />
        </div>
      ) : (
        <div
          className="flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center text-sm text-fg-subtle"
          role={error ? 'alert' : 'status'}
        >
          {error ? (
            <>
              <p>{error}</p>
              <Button onClick={() => void load()} size="sm" variant="secondary">
                Reintentar
              </Button>
            </>
          ) : (
            <p className="flex items-center gap-2">
              <Spinner /> Abriendo el chat…
            </p>
          )}
        </div>
      )}
    </aside>
  );
}
