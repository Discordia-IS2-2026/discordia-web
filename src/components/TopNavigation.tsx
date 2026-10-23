import { useEffect, useRef, useState } from 'react';
import { NavLink, useMatch, useSearchParams } from 'react-router-dom';

import { useUnread } from '@discordia/core';
import type { Channel, ServerSummary } from '@discordia/core';
import { formatMentionCount, mentionCountLabel } from './mentionCount';
import { NotificationsPanel } from './NotificationsPanel';

const NOTIFICATIONS_PANEL_ID = 'notifications-panel';

interface TopNavigationProps {
  serverName?: string;
  servers?: ServerSummary[];
  channels?: Channel[];
  isMembersOpen?: boolean;
  onToggleMembers?: () => void;
  onOpenOwnershipTransfers: () => void;
  /** Menciones sin leer en total (suma de los read-states), para el badge de la campana. */
  mentionCount?: number;
}

export function TopNavigation({
  serverName,
  servers = [],
  channels = [],
  isMembersOpen,
  onToggleMembers,
  onOpenOwnershipTransfers,
  mentionCount = 0,
}: TopNavigationProps) {
  const isDirectMessages = Boolean(useMatch('/messages/*'));
  const serverId = useMatch('/servers/:serverId/*')?.params.serverId;
  const [searchParams, setSearchParams] = useSearchParams();
  const { unreadServerIds, totalDirectUnreadCount } = useUnread();
  // El punto incluye los DMs; el badge de la campana sigue contando solo menciones.
  const hasUnread = unreadServerIds.size > 0 || totalDirectUnreadCount > 0;
  const [isNotificationsOpen, setIsNotificationsOpen] = useState(false);
  const notificationsRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isNotificationsOpen) return;

    const closeOnOutsideClick = (event: MouseEvent) => {
      if (!notificationsRef.current?.contains(event.target as Node)) setIsNotificationsOpen(false);
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setIsNotificationsOpen(false);
    };
    document.addEventListener('mousedown', closeOnOutsideClick);
    document.addEventListener('keydown', closeOnEscape);
    return () => {
      document.removeEventListener('mousedown', closeOnOutsideClick);
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, [isNotificationsOpen]);

  const notificationsLabel = hasUnread
    ? 'Notificaciones, tiene mensajes sin leer'
    : 'Notificaciones';

  return (
    <header className="top-navigation">
      <div className="channel-heading">
        <span aria-hidden="true">{isDirectMessages ? '@' : '#'}</span>
        <strong>
          {isDirectMessages ? 'Mensajes directos' : serverName ? 'general' : 'servidores'}
        </strong>
        <span className="channel-topic">
          {isDirectMessages
            ? 'Conversaciones privadas'
            : serverName
              ? `${serverName} · Conversación de todo el equipo`
              : 'Encuentra tu comunidad'}
        </span>
      </div>

      <nav className="top-tabs" aria-label="Principal">
        <NavLink className={`top-tab${!isDirectMessages ? ' active' : ''}`} to="/app">
          <span aria-hidden="true">▣</span> Servidores
        </NavLink>
        <NavLink className={`top-tab${isDirectMessages ? ' active' : ''}`} to="/messages">
          <span aria-hidden="true">▤</span> Mensajes
        </NavLink>
      </nav>

      <div className="top-tools">
        {!isDirectMessages && (
          <form
            className="search-field"
            role="search"
            aria-label="Buscar mensajes en este servidor"
            onSubmit={(event) => {
              event.preventDefault();
              if (!serverId) return;
              const text = String(new FormData(event.currentTarget).get('q') ?? '').trim();
              const next = new URLSearchParams({ search: 'messages' });
              if (text) next.set('q', text);
              const authorId = searchParams.get('authorId');
              if (authorId) next.set('authorId', authorId);
              setSearchParams(next);
            }}
          >
            <label className="visually-hidden" htmlFor="server-message-search">
              Buscar mensajes
            </label>
            <input
              id="server-message-search"
              key={`${serverId ?? ''}:${searchParams.get('q') ?? ''}`}
              name="q"
              placeholder={serverId ? 'Buscar mensajes...' : 'Elige un servidor para buscar'}
              type="search"
              maxLength={200}
              defaultValue={searchParams.get('q') ?? ''}
              disabled={!serverId}
            />
            <button
              type="submit"
              aria-label="Buscar mensajes o filtrar por autor"
              title="Buscar mensajes o filtrar por autor"
              disabled={!serverId}
            >
              <span aria-hidden="true">⌕</span>
            </button>
          </form>
        )}
        {onToggleMembers && (
          <button
            aria-controls="server-members-sidebar"
            aria-expanded={isMembersOpen}
            aria-label={isMembersOpen ? 'Ocultar miembros' : 'Mostrar miembros'}
            className="icon-button members-toggle"
            onClick={onToggleMembers}
            title={isMembersOpen ? 'Ocultar miembros' : 'Mostrar miembros'}
            type="button"
          >
            <span aria-hidden="true">♟</span>
          </button>
        )}
        <button
          aria-label="Transferencias pendientes"
          className="icon-button ownership-transfers-toggle"
          onClick={onOpenOwnershipTransfers}
          title="Transferencias pendientes"
          type="button"
        >
          <span aria-hidden="true">⇄</span>
        </button>
        <div className="notifications-menu" ref={notificationsRef}>
          <button
            aria-controls={NOTIFICATIONS_PANEL_ID}
            aria-expanded={isNotificationsOpen}
            aria-label={
              mentionCount > 0
                ? `Notificaciones, ${mentionCountLabel(mentionCount)}`
                : notificationsLabel
            }
            className="icon-button notifications-toggle"
            onClick={() => setIsNotificationsOpen((open) => !open)}
            title={notificationsLabel}
            type="button"
          >
            <span aria-hidden="true">♢</span>
            {hasUnread && <span aria-hidden="true" className="notifications-toggle-dot" />}
            {mentionCount > 0 && (
              <span aria-hidden="true" className="mention-badge">
                {formatMentionCount(mentionCount, 9)}
              </span>
            )}
          </button>
          {isNotificationsOpen && (
            <NotificationsPanel
              channels={channels}
              id={NOTIFICATIONS_PANEL_ID}
              onClose={() => setIsNotificationsOpen(false)}
              servers={servers}
            />
          )}
        </div>
        <button aria-label="Ayuda" className="icon-button" type="button">
          ?
        </button>
      </div>
    </header>
  );
}
