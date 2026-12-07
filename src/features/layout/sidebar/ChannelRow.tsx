import type { DragEvent, KeyboardEvent, MouseEvent, ReactNode } from 'react';
import { NavLink, useMatch, useNavigate } from 'react-router-dom';

import { useNotificationSettings } from '@discordia/core';
import type {
  Channel,
  ChannelUnreadWithThreads,
  UnreadSummary,
  VoiceParticipant,
} from '@discordia/core';

import { BellOffIcon } from '../../../components/BellOffIcon';
import { MentionBadge } from '../../../components/MentionBadge';
import { useContextMenuGesture } from '../../../hooks/useContextMenuGesture';
import { VoiceParticipantList } from '../../voice/VoiceParticipantList';
import { cx } from '../../../ui/cx';
import { Icon } from '../../../ui/Icon';
import { IconButton } from '../../../ui/IconButton';
import { useVoice } from '../../../voice/useVoice';
import { setDragPreview } from './useSidebarReorder';
import type { SidebarReorder } from './useSidebarReorder';

interface ChannelRowProps {
  channel: Channel;
  serverId: string;
  reorder: SidebarReorder;
  participants: VoiceParticipant[];
  /** No leídos del canal más los de sus hilos (useChannelUnreadWithThreads). */
  unreadState: ChannelUnreadWithThreads;
  onOpenMenu: (channel: Channel, origin: HTMLElement, x: number, y: number) => void;
  onCloseMenu: () => void;
  onViewTopic: (channel: Channel) => void;
  /** Se eligió un canal: en móvil se cierra el panel lateral. */
  onNavigate: () => void;
}

const rowBase =
  'flex min-w-0 flex-1 items-center gap-2 rounded-xl px-3 py-1.5 text-left text-sm transition-colors focus-visible:outline-2 focus-visible:outline-primary-300';

export function ChannelRow({
  channel,
  serverId,
  reorder,
  participants,
  unreadState,
  onOpenMenu,
  onCloseMenu,
  onViewTopic,
  onNavigate,
}: ChannelRowProps) {
  const { channelSetting } = useNotificationSettings();
  const voice = useVoice();
  const isVoice = channel.type === 'VOICE';
  const isActiveVoice = voice.activeChannel?.id === channel.id;
  // Los canales de voz también tienen chat de texto (como en Discord): se abre
  // aparte, sin unirse a la llamada.
  const chatPath = `/servers/${serverId}/channels/${channel.id}`;
  const isChatOpen = Boolean(useMatch(chatPath));
  const navigate = useNavigate();
  // Lo del canal (UnreadProvider ya excluye el abierto en ChannelView) más lo de sus hilos.
  const { unread } = unreadState;
  // Abierto, lo del canal se está leyendo: solo se muestra lo de sus hilos.
  const shownFor = (isOpen: boolean): UnreadSummary => (isOpen ? unreadState.threads : unreadState);
  // Solo si ESTE canal está silenciado (también uno de voz, por su chat).
  const muted = Boolean(channelSetting(channel.id)?.muted);
  const drop = reorder.dropHint?.kind === 'channel' && reorder.dropHint.id === channel.id;

  const dragProps = {
    draggable: reorder.canMove,
    onDragStart: (event: DragEvent) => {
      if (!reorder.canMove) {
        event.preventDefault();
        return;
      }
      event.dataTransfer.effectAllowed = 'move';
      event.dataTransfer.setData('text/plain', channel.id);
      setDragPreview(event, `#${channel.name}`);
      reorder.startChannel(channel);
    },
    onDragEnd: reorder.endDrag,
  };

  const content = ({ unread: showUnread, mentions }: UnreadSummary): ReactNode => (
    <>
      {showUnread && (
        <span
          aria-label="tiene mensajes sin leer"
          className="absolute -left-1 h-2 w-1 rounded-r-full bg-fg"
          role="img"
        />
      )}
      <Icon className="shrink-0" name={isVoice ? 'volume' : 'hash'} size={18} />
      <span className="truncate">{channel.name}</span>
      {muted && <BellOffIcon className="shrink-0 text-fg-faint" label="Silenciado" size={14} />}
      {showUnread && <MentionBadge className="ml-auto" count={mentions} />}
      {isVoice && participants.length > 0 && (
        <span className="ml-auto text-[10px] text-fg-faint">{participants.length}</span>
      )}
    </>
  );

  // Click derecho y, en pantallas táctiles (también iPhone, que no dispara
  // contextmenu), mantener apretado. El menú sale del link del canal.
  const menuGesture = useContextMenuGesture<HTMLDivElement>((x, y, row) =>
    onOpenMenu(channel, row.querySelector<HTMLElement>('[data-channel-link]')!, x, y),
  );

  const openMenuFromKeyboard = (event: KeyboardEvent<HTMLElement>) => {
    if (!(event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10'))) return;
    event.preventDefault();
    const origin = event.target as HTMLElement;
    const bounds = origin.getBoundingClientRect();
    onOpenMenu(channel, origin, bounds.left, bounds.bottom);
  };

  return (
    <li>
      <div
        className={cx(
          'group relative mb-1 flex items-center rounded-xl select-none [-webkit-touch-callout:none]',
          reorder.draggedChannel?.id === channel.id && 'opacity-40',
          drop &&
            (reorder.dropHint!.edge === 'before'
              ? 'shadow-[inset_0_2px_0_var(--color-primary-400)]'
              : 'shadow-[inset_0_-2px_0_var(--color-primary-400)]'),
        )}
        data-drop={drop ? reorder.dropHint!.edge : undefined}
        data-channel-row=""
        onClickCapture={(event: MouseEvent<HTMLDivElement>) => {
          // Soltar después de un long press: ni entra al canal ni cierra el menú recién abierto.
          menuGesture.onClickCapture(event);
          if (!event.isPropagationStopped()) onCloseMenu();
        }}
        onContextMenu={menuGesture.onContextMenu}
        onTouchStart={menuGesture.onTouchStart}
        onTouchMove={menuGesture.onTouchMove}
        onTouchEnd={menuGesture.onTouchEnd}
        onTouchCancel={menuGesture.onTouchCancel}
        onDragOver={(event) => reorder.overChannel(event, channel)}
        onDragStartCapture={onCloseMenu}
        onDrop={(event) => void reorder.dropOnChannel(event, channel)}
        onKeyDown={openMenuFromKeyboard}
      >
        {isVoice ? (
          // Click en un canal de voz: te conecta a la voz. Su chat se abre con el botón #.
          <button
            {...dragProps}
            aria-label={`Unirse al canal de voz ${channel.name}`}
            className={cx(
              rowBase,
              isActiveVoice
                ? 'bg-success-500/15 text-success-300'
                : isChatOpen
                  ? 'bg-primary-500/15 text-primary-200'
                  : unread
                    ? 'font-semibold text-fg hover:bg-white/5'
                    : 'text-fg-muted hover:bg-white/5 hover:text-fg',
            )}
            data-channel-link=""
            data-selected={isActiveVoice || undefined}
            data-unread={unread || undefined}
            disabled={voice.status === 'connecting'}
            onClick={() => {
              void voice.join({ id: channel.id, name: channel.name, serverId: channel.serverId });
              onNavigate();
            }}
            title={channel.topic ?? undefined}
            type="button"
          >
            {content(shownFor(isChatOpen))}
          </button>
        ) : (
          <NavLink
            {...dragProps}
            className={({ isActive }) =>
              cx(
                rowBase,
                isActive
                  ? 'bg-primary-500/15 text-primary-200'
                  : unread
                    ? 'font-semibold text-fg hover:bg-white/5'
                    : 'text-fg-muted hover:bg-white/5 hover:text-fg',
              )
            }
            data-channel-link=""
            data-unread={unread || undefined}
            onClick={onNavigate}
            title={channel.topic ?? undefined}
            to={`/servers/${serverId}/channels/${channel.id}`}
          >
            {({ isActive }) => content(shownFor(isActive))}
          </NavLink>
        )}

        <div className="absolute right-2 flex gap-0.5 opacity-0 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100 [@media(hover:none)]:opacity-100">
          {isVoice && (
            <IconButton
              icon="hash"
              iconSize={14}
              label={`Abrir el chat de ${channel.name}`}
              onClick={() => {
                navigate(chatPath);
                onNavigate();
              }}
              variant="soft"
            />
          )}
          <IconButton
            icon="message"
            iconSize={14}
            label={`Ver tema de ${channel.name}`}
            onClick={() => onViewTopic(channel)}
            variant="soft"
          />
          <IconButton
            aria-haspopup="menu"
            icon="more"
            iconSize={14}
            label={`Opciones de ${channel.name}`}
            onClick={(event) => {
              const bounds = event.currentTarget.getBoundingClientRect();
              onOpenMenu(channel, event.currentTarget, bounds.left, bounds.bottom);
            }}
            variant="soft"
          />
        </div>
      </div>
      {/* Quienes están conectados, en tiempo real, debajo del canal de voz. */}
      {isVoice && (
        <VoiceParticipantList
          liveMuted={isActiveVoice ? voice.liveMuted : undefined}
          liveStreaming={isActiveVoice ? voice.liveStreaming : undefined}
          locallyMuted={isActiveVoice ? voice.locallyMuted : undefined}
          onToggleLocalMute={isActiveVoice ? voice.toggleLocalMute : undefined}
          localVolumes={isActiveVoice ? voice.localVolumes : undefined}
          onVolumeChange={isActiveVoice ? voice.setLocalVolume : undefined}
          selfId={voice.callParticipants?.find((person) => person.isLocal)?.identity}
          onWatchScreen={isActiveVoice ? voice.watchScreenShare : undefined}
          participants={participants}
          speaking={isActiveVoice ? voice.speaking : undefined}
        />
      )}
    </li>
  );
}
