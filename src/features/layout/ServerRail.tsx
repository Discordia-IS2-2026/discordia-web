import { useCallback, useRef, useState } from 'react';
import type { FocusEvent, MouseEvent, ReactNode } from 'react';
import { NavLink, useMatch } from 'react-router-dom';

import {
  getUserErrorMessage,
  useFriends,
  useNotificationSettings,
  useUnread,
} from '@discordia/core';
import type { ServerSummary } from '@discordia/core';

import { BellOffIcon } from '../../components/BellOffIcon';
import { MentionBadge } from '../../components/MentionBadge';
import { ServerNotificationsMenu } from '../../components/ServerNotificationsMenu';
import { friendRequestsLabel, unreadMessagesLabel } from '../../components/mentionCount';
import { Avatar } from '../../ui/Avatar';
import { useCurrentUser } from '../profile/useCurrentUser';
import { initialsOf, toneFor } from '../../ui/avatarTone';
import { cx } from '../../ui/cx';
import { Icon } from '../../ui/Icon';
import { Spinner } from '../../ui/Spinner';
import { handleArrowNavigation } from '../../ui/arrowNavigation';
import { useContextMenuGesture } from '../../hooks/useContextMenuGesture';
import { useToast } from '../../state/ToastContext';

interface ServerRailProps {
  servers: ServerSummary[];
  isLoading: boolean;
  error: string | null;
  onCreateServer: () => void;
  onRetry: () => void;
  onOpenProfile?: () => void;
}

const TOOLTIP_ID = 'server-rail-tooltip';
const RAIL_BADGE = 'absolute -right-1 -bottom-1 border-[3px] border-surface-sunken';

const railButton =
  'relative grid h-12 w-12 shrink-0 place-items-center transition-all focus-visible:outline-2 focus-visible:outline-primary-300';

interface Tooltip {
  text: string;
  top: number;
  left: number;
}

interface ServerMenu {
  server: ServerSummary;
  x: number;
  y: number;
}

/**
 * Columna de servidores. El nombre de cada uno aparece en un globo al pasar el
 * mouse o al enfocarlo; va con position fixed porque la lista se desplaza y
 * recortaría un globo absoluto.
 */
export function ServerRail({
  servers,
  isLoading,
  error,
  onCreateServer,
  onRetry,
  onOpenProfile = () => {},
}: ServerRailProps) {
  const { user, avatarUrl } = useCurrentUser();
  const { unreadServerIds, serverMentionCount, totalDirectUnreadCount } = useUnread();
  const { serverSetting, updateServer } = useNotificationSettings();
  const toast = useToast();
  // Click derecho o mantener apretado un servidor: silenciar y notificaciones, como
  // el menú del nombre en la cabecera de canales.
  const [menu, setMenu] = useState<ServerMenu | null>(null);
  const menuOrigin = useRef<HTMLElement | null>(null);
  const openMenu = useCallback(
    (server: ServerSummary, x: number, y: number, origin: HTMLElement) => {
      menuOrigin.current = origin;
      setTooltip(null);
      setMenu({ server, x, y });
    },
    [],
  );
  const closeMenu = useCallback((restoreFocus = true) => {
    if (restoreFocus) menuOrigin.current?.focus();
    setMenu(null);
  }, []);
  const messagesMatch = useMatch('/messages/*');
  const friendsMatch = useMatch('/friends');
  const isDirectMessages = Boolean(messagesMatch || friendsMatch);
  const [tooltip, setTooltip] = useState<Tooltip | null>(null);
  const showTooltip = (text: string) => (event: MouseEvent | FocusEvent) => {
    const rect = event.currentTarget.getBoundingClientRect();
    setTooltip({ text, top: rect.top + rect.height / 2, left: rect.right + 12 });
  };
  const tooltipHandlers = (text: string) => ({
    onMouseEnter: showTooltip(text),
    onFocus: showTooltip(text),
    onMouseLeave: () => setTooltip(null),
    onBlur: () => setTooltip(null),
  });
  // Amigos: las solicitudes recibidas también suman en el ícono de MD (como Discord).
  const { pendingCount } = useFriends();
  const directsLabel = [
    'Mensajes directos',
    totalDirectUnreadCount > 0 && unreadMessagesLabel(totalDirectUnreadCount),
    pendingCount > 0 && friendRequestsLabel(pendingCount),
  ]
    .filter(Boolean)
    .join(', ');

  return (
    <aside
      aria-label="Servidores"
      onKeyDown={(event) => handleArrowNavigation(event, 'a[href], button, [tabindex="0"]')}
      className="z-40 flex h-full w-rail shrink-0 flex-col items-center gap-3 border-r border-white/5 bg-surface-sunken pt-4 pb-[max(1rem,env(safe-area-inset-bottom))]"
    >
      <NavLink
        aria-label={directsLabel}
        className={cx(
          railButton,
          'shadow-lg hover:rounded-xl',
          isDirectMessages
            ? 'rounded-server-active bg-primary-500 shadow-primary-500/20'
            : 'rounded-server bg-primary-500/80',
        )}
        to="/messages"
        {...tooltipHandlers('Mensajes directos')}
      >
        {/* El logo de la app (como en mobile), recortado con la forma del botón: redondeado
            y, abierto, la del servidor activo. */}
        <span
          aria-hidden="true"
          className="absolute inset-0 overflow-hidden rounded-[inherit]"
          data-app-logo=""
        >
          <img alt="" className="h-full w-full object-cover" src="/icons/app-logo.png" />
        </span>
        {/* La pastilla de los servidores: alta si está abierto, un punto con MDs sin leer. */}
        <Indicator active={isDirectMessages} unread={totalDirectUnreadCount > 0} />
        <MentionBadge
          className={RAIL_BADGE}
          count={totalDirectUnreadCount + pendingCount}
          label={pendingCount > 0 ? (count) => `${count} avisos sin ver` : unreadMessagesLabel}
        />
      </NavLink>
      <div aria-hidden="true" className="h-px w-8 shrink-0 bg-white/10" />

      <nav
        aria-label="Tus servidores"
        className="-mx-4 flex min-h-0 flex-col items-center gap-3 overflow-y-auto px-4 [scrollbar-width:none]"
      >
        {isLoading && servers.length === 0 && (
          <span
            aria-label="Cargando servidores"
            className="grid h-12 place-items-center"
            role="status"
          >
            <Spinner className="text-fg-subtle" />
          </span>
        )}
        {error && servers.length === 0 && (
          <button
            aria-label={`No se pudieron cargar los servidores: ${error}. Reintentar`}
            className={cx(railButton, 'rounded-server bg-danger-500/15 font-black text-danger-400')}
            onClick={onRetry}
            type="button"
          >
            !
          </button>
        )}
        {servers.map((server) =>
          server.status === 'suspended' ? (
            // Suspendido: se ve en la lista pero no se puede entrar (todo responde 403).
            <span
              aria-describedby={tooltip ? TOOLTIP_ID : undefined}
              aria-disabled="true"
              className={cx(railButton, 'cursor-not-allowed rounded-server opacity-40 grayscale')}
              data-suspended=""
              key={server.id}
              tabIndex={0}
              {...tooltipHandlers(`${server.name} está suspendido por el staff de Discordia`)}
            >
              <ServerIcon server={server} />
              <span className="sr-only">{server.name} (suspendido)</span>
              <span
                aria-hidden="true"
                className="absolute -right-1 -bottom-1 grid h-5 w-5 place-items-center rounded-full border-2 border-surface-sunken bg-warning-400 text-[10px] font-black text-surface-base"
              >
                !
              </span>
            </span>
          ) : (
            <ServerLink
              key={server.id}
              isMenuOpen={menu?.server.id === server.id}
              mentions={serverMentionCount(server.id)}
              onOpenMenu={openMenu}
              muted={serverSetting(server.id)?.muted ?? false}
              server={server}
              tooltip={tooltipHandlers}
              unread={unreadServerIds.has(server.id)}
            />
          ),
        )}
      </nav>

      <button
        className={cx(
          railButton,
          'rounded-server bg-surface-raised text-success-400 hover:rounded-server-active hover:bg-success-500 hover:text-fg',
        )}
        onClick={onCreateServer}
        type="button"
        {...tooltipHandlers('Crear un servidor')}
      >
        <Icon name="plus" />
        <span className="sr-only">Crear un servidor</span>
      </button>

      {/* Desde lg el panel de usuario (barra de canales o lista de DMs) siempre está a la
          vista y ya abre el perfil: este acceso solo queda en pantallas chicas, donde
          ese panel vive en un panel desplegable. */}
      <button
        aria-label="Ver perfil"
        className="mt-auto h-10 w-10 shrink-0 rounded-avatar-md tone-self p-[2px] focus-visible:outline-2 focus-visible:outline-primary-300 lg:hidden"
        onClick={onOpenProfile}
        type="button"
      >
        {user && avatarUrl ? (
          <Avatar className="h-full w-full rounded-avatar-xs" name={user.name} src={avatarUrl} />
        ) : (
          <span className="grid h-full w-full place-items-center rounded-avatar-xs bg-field text-xs font-bold">
            {initialsOf(user?.name ?? '?', 2)}
          </span>
        )}
      </button>

      {menu && (
        <ServerNotificationsMenu
          name={menu.server.name}
          onChange={(setting) => {
            const { id } = menu.server;
            closeMenu();
            // Optimista, como en la cabecera: si el backend lo rechaza vuelve atrás.
            updateServer(id, setting).catch((caught: unknown) =>
              toast.show(
                getUserErrorMessage(caught, 'No se pudo guardar la preferencia de notificaciones.'),
                { tone: 'error' },
              ),
            );
          }}
          onClose={closeMenu}
          serverId={menu.server.id}
          x={menu.x}
          y={menu.y}
        />
      )}
      {tooltip && (
        <div
          className="pointer-events-none fixed z-50 -translate-y-1/2 animate-enter rounded-lg bg-surface-tooltip px-3 py-2 text-xs font-semibold whitespace-nowrap shadow-xl"
          id={TOOLTIP_ID}
          role="tooltip"
          style={{ top: tooltip.top, left: tooltip.left }}
        >
          {tooltip.text}
        </div>
      )}
    </aside>
  );
}

interface ServerLinkProps {
  server: ServerSummary;
  muted: boolean;
  unread: boolean;
  mentions: number;
  isMenuOpen: boolean;
  onOpenMenu: (server: ServerSummary, x: number, y: number, origin: HTMLElement) => void;
  tooltip: (text: string) => Record<string, (event: MouseEvent | FocusEvent) => void>;
}

function ServerLink({
  server,
  muted,
  unread,
  mentions,
  isMenuOpen,
  onOpenMenu,
  tooltip,
}: ServerLinkProps) {
  const isActive = Boolean(useMatch(`/servers/${server.id}/*`));
  const menuGesture = useContextMenuGesture<HTMLAnchorElement>((x, y, origin) =>
    onOpenMenu(server, x, y, origin),
  );
  return (
    <NavLink
      {...menuGesture}
      aria-expanded={isMenuOpen}
      aria-haspopup="menu"
      className={cx(
        railButton,
        'text-sm font-bold select-none [-webkit-touch-callout:none]',
        isActive
          ? 'rounded-server-active'
          : 'rounded-server opacity-70 hover:rounded-server-active hover:opacity-100',
      )}
      data-unread={unread || undefined}
      to={`/servers/${server.id}`}
      {...tooltip(muted ? `${server.name} (silenciado)` : server.name)}
    >
      <span
        className={cx(
          'absolute inset-0 grid place-items-center overflow-hidden rounded-[inherit]',
          !server.iconUrl && toneFor(server.id),
        )}
      >
        <ServerIcon server={server} />
      </span>
      <span className="sr-only">{server.name}</span>
      <Indicator active={isActive} unread={unread} />
      {muted && (
        <span
          aria-label="Silenciado"
          className="absolute -right-1 -bottom-1 grid h-5 w-5 place-items-center rounded-full border-2 border-surface-sunken bg-surface-raised text-fg-muted"
          data-muted-badge=""
          role="img"
        >
          <BellOffIcon size={10} />
        </span>
      )}
      {unread && <span aria-label="tiene mensajes sin leer" className="sr-only" role="img" />}
      <MentionBadge className={RAIL_BADGE} count={mentions} />
    </NavLink>
  );
}

/** Pastilla blanca a la izquierda: alta si está activo, un punto si hay sin leer. */
function Indicator({ active, unread }: { active: boolean; unread: boolean }) {
  if (!active && !unread) return null;
  return (
    <span
      aria-hidden="true"
      className={cx(
        'absolute top-1/2 -left-[14px] w-1 -translate-y-1/2 rounded-r-full bg-white transition-all',
        active ? 'h-8' : 'h-2',
      )}
    />
  );
}

function ServerIcon({ server }: { server: ServerSummary }): ReactNode {
  if (server.iconUrl)
    return <img alt="" className="h-full w-full object-cover" src={server.iconUrl} />;
  return <span aria-hidden="true">{initialsOf(server.name, 2)}</span>;
}
