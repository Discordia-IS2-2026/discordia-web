import { useContext, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';

import { useOwnershipTransfers, useUnread } from '@discordia/core';
import type { Channel, ServerSummary } from '@discordia/core';

import {
  formatMentionCount,
  mentionCountLabel,
  ownershipRequestsLabel,
} from '../../components/mentionCount';
import { NotificationsPanel } from '../../components/NotificationsPanel';
import { ServerDirectoryContext } from '../../state/ServerDirectoryContext';
import { cx } from '../../ui/cx';
import { Icon } from '../../ui/Icon';
import type { IconName } from '../../ui/Icon';
import { IconButton } from '../../ui/IconButton';

const NOTIFICATIONS_PANEL_ID = 'notifications-panel';

interface AppHeaderProps {
  title: string;
  /** Debajo del título en móvil (p. ej. el servidor del canal). */
  subtitle?: string;
  icon: IconName;
  /** Servidor abierto: habilita la búsqueda de mensajes. */
  serverId?: string;
  servers: ServerSummary[];
  channels: Channel[];
  mentionCount: number;
  onOpenOwnershipTransfers: () => void;
  /** En móvil el título abre el panel de canales. */
  onOpenChannels?: () => void;
  isMembersOpen?: boolean;
  onToggleMembers?: () => void;
  /** iPhone: botón para ocultar o mostrar la barra de servidores. */
  railToggle?: { hidden: boolean; onToggle: () => void };
}

/** Cabecera del área principal: dónde estás, búsqueda y acciones globales. */
export function AppHeader({
  title,
  subtitle,
  icon,
  serverId,
  servers,
  channels,
  mentionCount,
  onOpenOwnershipTransfers,
  onOpenChannels,
  isMembersOpen,
  onToggleMembers,
  railToggle,
}: AppHeaderProps) {
  const [searchParams, setSearchParams] = useSearchParams();
  const openSearch = (text: string) => {
    if (!serverId) return;
    const next = new URLSearchParams({ search: 'messages' });
    if (text) next.set('q', text);
    const authorId = searchParams.get('authorId');
    if (authorId) next.set('authorId', authorId);
    setSearchParams(next);
  };

  return (
    <header className="z-10 flex h-header shrink-0 items-center gap-3 border-b border-white/5 bg-surface-header/95 px-4 backdrop-blur-xl">
      {railToggle && (
        <IconButton
          aria-pressed={!railToggle.hidden}
          className="-ml-1 shrink-0"
          icon="panelLeft"
          label={railToggle.hidden ? 'Mostrar servidores' : 'Ocultar servidores'}
          onClick={railToggle.onToggle}
          variant="soft"
        />
      )}
      <button
        aria-label={onOpenChannels ? `${title}: ver canales` : undefined}
        className="flex min-w-0 items-center gap-2 text-left disabled:cursor-default lg:pointer-events-none"
        disabled={!onOpenChannels}
        onClick={onOpenChannels}
        type="button"
      >
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-primary-500/15 text-primary-300">
          <Icon name={icon} />
        </span>
        <span className="min-w-0">
          <span className="block truncate text-[15px] font-bold">{title}</span>
          {subtitle && (
            <span className="block truncate text-[11px] text-fg-subtle lg:hidden">{subtitle}</span>
          )}
        </span>
        {onOpenChannels && (
          <Icon className="shrink-0 text-fg-subtle lg:hidden" name="chevron" size={16} />
        )}
      </button>

      <div className="ml-auto flex items-center gap-3">
        {serverId && (
          <>
            <form
              aria-label="Buscar mensajes en este servidor"
              className="field-compact hidden w-[clamp(200px,32vw,420px)] items-center gap-2 rounded-xl bg-field px-3 py-2 text-fg-subtle md:flex"
              onSubmit={(event) => {
                event.preventDefault();
                openSearch(String(new FormData(event.currentTarget).get('q') ?? '').trim());
              }}
              role="search"
            >
              <label className="sr-only" htmlFor="server-message-search">
                Buscar mensajes
              </label>
              <input
                className="min-w-0 flex-1 bg-transparent text-sm text-fg outline-none placeholder:text-fg-faint"
                defaultValue={searchParams.get('q') ?? ''}
                id="server-message-search"
                key={`${serverId}:${searchParams.get('q') ?? ''}`}
                maxLength={200}
                name="q"
                placeholder={`Buscar en ${title}`}
                type="search"
              />
              <IconButton
                icon="search"
                iconSize={18}
                label="Buscar mensajes o filtrar por autor"
                type="submit"
              />
            </form>
            <IconButton
              className="md:hidden"
              icon="search"
              label="Buscar mensajes"
              onClick={() => openSearch(searchParams.get('q') ?? '')}
            />
          </>
        )}
        <HeaderActions
          channels={channels}
          mentionCount={mentionCount}
          onOpenOwnershipTransfers={onOpenOwnershipTransfers}
          servers={servers}
        />
        {onToggleMembers && (
          <IconButton
            aria-controls="server-members-sidebar"
            aria-expanded={isMembersOpen}
            className={cx(isMembersOpen && 'text-fg')}
            icon="users"
            label={isMembersOpen ? 'Ocultar miembros' : 'Mostrar miembros'}
            onClick={onToggleMembers}
          />
        )}
      </div>
    </header>
  );
}

interface HeaderActionsProps extends Required<NotificationBellProps> {
  onOpenOwnershipTransfers: () => void;
}

/** Transferencias pendientes y notificaciones: están en todas las cabeceras de servidor. */
export function HeaderActions({ onOpenOwnershipTransfers, ...bell }: HeaderActionsProps) {
  // Solo solicitudes recibidas y pendientes de servidores no suspendidos (ver
  // OwnershipTransfersProvider): las enviadas no piden nada.
  const { pendingCount } = useOwnershipTransfers();
  return (
    <>
      <button
        aria-label={
          pendingCount > 0
            ? `Transferencias pendientes, ${ownershipRequestsLabel(pendingCount)}`
            : 'Transferencias pendientes'
        }
        className="relative shrink-0 text-fg-muted transition hover:text-fg focus-visible:outline-2 focus-visible:outline-primary-300"
        onClick={onOpenOwnershipTransfers}
        type="button"
      >
        <Icon name="crown" />
        {pendingCount > 0 && (
          <span
            aria-hidden="true"
            className="absolute -top-1.5 -right-2 rounded-full bg-danger-500 px-1.5 text-[10px] leading-4 font-bold text-fg"
            data-ownership-badge=""
          >
            {formatMentionCount(pendingCount, 9)}
          </span>
        )}
      </button>
      <NotificationBell {...bell} />
    </>
  );
}

interface NotificationBellProps {
  /** Por defecto, los servidores del shell (ServerDirectoryContext). */
  servers?: ServerSummary[];
  /** Canales ya cargados (los del servidor abierto): evita pedirlos de nuevo. */
  channels?: Channel[];
  /** Por defecto, todas las menciones sin leer. */
  mentionCount?: number;
}

const NO_CHANNELS: Channel[] = [];

/**
 * Campana con el badge de menciones (o un punto si hay algo sin leer) y el panel de
 * notificaciones. No depende del servidor abierto: también va en los mensajes directos.
 */
export function NotificationBell({
  servers: serversProp,
  channels = NO_CHANNELS,
  mentionCount: mentionCountProp,
}: NotificationBellProps) {
  const { unreadServerIds, totalDirectUnreadCount, totalMentionCount } = useUnread();
  // Los avisos de transferencia solo prenden el punto: no suman al número de menciones.
  const { unreadCount: ownershipUnreadCount } = useOwnershipTransfers();
  const directory = useContext(ServerDirectoryContext);
  const servers = serversProp ?? directory;
  const mentionCount = mentionCountProp ?? totalMentionCount;
  // El punto incluye los DMs y los avisos de transferencia; el badge de la campana
  // sigue contando solo menciones.
  const hasUnread =
    unreadServerIds.size > 0 || totalDirectUnreadCount > 0 || ownershipUnreadCount > 0;
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    const closeOnOutsideClick = (event: MouseEvent) => {
      if (!containerRef.current?.contains(event.target as Node)) setIsOpen(false);
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setIsOpen(false);
    };
    document.addEventListener('mousedown', closeOnOutsideClick);
    document.addEventListener('keydown', closeOnEscape);
    return () => {
      document.removeEventListener('mousedown', closeOnOutsideClick);
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, [isOpen]);

  const label =
    mentionCount > 0
      ? `Notificaciones, ${mentionCountLabel(mentionCount)}`
      : hasUnread
        ? 'Notificaciones, tiene mensajes sin leer'
        : 'Notificaciones';

  return (
    <div className="relative flex shrink-0" ref={containerRef}>
      <button
        aria-controls={NOTIFICATIONS_PANEL_ID}
        aria-expanded={isOpen}
        aria-label={label}
        className={cx(
          'relative text-fg-muted transition hover:text-fg focus-visible:outline-2 focus-visible:outline-primary-300',
          isOpen && 'text-fg',
        )}
        onClick={() => setIsOpen((open) => !open)}
        type="button"
      >
        <Icon name="bell" />
        {hasUnread && mentionCount === 0 && (
          <span
            aria-hidden="true"
            className="absolute -top-0.5 -right-0.5 h-2 w-2 rounded-full bg-danger-500"
            data-unread-dot=""
          />
        )}
        {mentionCount > 0 && (
          <span
            aria-hidden="true"
            className="absolute -top-1.5 -right-2 rounded-full bg-danger-500 px-1.5 text-[10px] leading-4 font-bold text-fg"
          >
            {formatMentionCount(mentionCount, 9)}
          </span>
        )}
      </button>
      {isOpen && (
        <NotificationsPanel
          channels={channels}
          id={NOTIFICATIONS_PANEL_ID}
          onClose={() => setIsOpen(false)}
          servers={servers}
        />
      )}
    </div>
  );
}
