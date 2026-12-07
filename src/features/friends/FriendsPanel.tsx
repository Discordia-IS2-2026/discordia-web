import { useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';

import {
  formatCustomStatus,
  friendErrorMessage,
  useFriends,
  useUserPresence,
} from '@discordia/core';
import type { FriendEntry, UserPresenceStatus } from '@discordia/core';

import { MentionBadge } from '../../components/MentionBadge';
import { PRESENCE_DISPLAY } from '../../presence/presenceDisplay';
import { useToast } from '../../state/ToastContext';
import { FriendInviteLink } from './FriendInviteLink';
import { Avatar } from '../../ui/Avatar';
import type { Presence } from '../../ui/Avatar';
import { Button } from '../../ui/Button';
import { ConfirmDialog } from '../../ui/ConfirmDialog';
import { cx } from '../../ui/cx';
import { EmptyState } from '../../ui/EmptyState';
import { Icon } from '../../ui/Icon';
import { IconButton } from '../../ui/IconButton';
import { NotificationBell } from '../layout/AppHeader';
import { Spinner } from '../../ui/Spinner';
import { TextField } from '../../ui/TextField';

export type FriendsTab = 'online' | 'all' | 'pending' | 'add';

const pendingLabel = (count: number) =>
  count === 1 ? '1 solicitud pendiente' : `${count} solicitudes pendientes`;

interface FriendsPanelProps {
  /** Móvil: vuelve a la lista de conversaciones. */
  onBack?: () => void;
}

/**
 * Vista de Amigos (US Amigos), en la home de mensajes directos:
 * - En línea / Todos: amigos con su presencia, para escribirles o eliminarlos.
 * - Pendientes: solicitudes entrantes (aceptar o rechazar) y salientes (cancelar).
 * - Agregar amigo: solicitud por nombre de usuario exacto.
 *
 * Los datos salen de FriendsProvider, que se mantiene al día con el socket de
 * notificaciones (friend.updated): no hace falta recargar la página.
 */
export function FriendsPanel({ onBack }: FriendsPanelProps) {
  const friends = useFriends();
  const [tab, setTab] = useState<FriendsTab>(() =>
    friends.pendingCount > 0 ? 'pending' : 'online',
  );
  const [query, setQuery] = useState('');
  const ids = friends.friends.map((entry) => entry.user.id);
  const { presence } = useUserPresence(ids);
  const isOnline = (id: string) => (presence[id] ?? 'offline') !== 'offline';

  const normalized = query.trim().toLowerCase();
  const matches = (entry: FriendEntry) =>
    !normalized || entry.user.name.toLowerCase().includes(normalized);
  const shownFriends = friends.friends
    .filter((entry) => tab !== 'online' || isOnline(entry.user.id))
    .filter(matches);

  const tabButton = (id: FriendsTab, label: string, badge = 0) => (
    <button
      aria-selected={tab === id}
      className={cx(
        'flex items-center gap-2 rounded-lg px-3 py-1.5 text-sm font-semibold transition-colors',
        id === 'add'
          ? tab === id
            ? 'bg-success-500/15 text-success-400'
            : 'bg-success-500 text-fg hover:bg-success-400'
          : tab === id
            ? 'bg-white/10 text-fg'
            : 'text-fg-muted hover:bg-white/5 hover:text-fg',
      )}
      onClick={() => setTab(id)}
      role="tab"
      type="button"
    >
      {label}
      <MentionBadge count={badge} label={pendingLabel} />
    </button>
  );

  return (
    <section aria-label="Amigos" className="flex min-w-0 flex-1 flex-col bg-surface">
      <header className="z-10 flex h-header shrink-0 items-center gap-3 border-b border-white/5 px-4">
        {/* Las pestañas scrollean solas: un overflow en el header recortaría el panel de la campana. */}
        <div className="flex h-full min-w-0 flex-1 items-center gap-3 overflow-x-auto">
          {onBack && (
            <IconButton
              className="rotate-90"
              icon="chevron"
              label="Conversaciones"
              onClick={onBack}
            />
          )}
          <span className="flex items-center gap-2 font-bold">
            <Icon className="text-fg-subtle" name="users" />
            Amigos
          </span>
          <span aria-hidden="true" className="h-6 w-px shrink-0 bg-white/10" />
          <div aria-label="Secciones de amigos" className="flex shrink-0 gap-1" role="tablist">
            {tabButton('online', 'En línea')}
            {tabButton('all', 'Todos')}
            {tabButton('pending', 'Pendientes', friends.pendingCount)}
            {tabButton('add', 'Agregar amigo')}
          </div>
        </div>
        <NotificationBell />
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto p-4 md:px-8">
        {tab === 'add' ? (
          <>
            <AddFriendForm />
            <FriendInviteLink />
          </>
        ) : (
          <>
            {friends.loadError && (
              <div
                className="mb-4 flex items-center justify-between gap-3 rounded-xl bg-danger-500/5 p-3 text-xs text-danger-300"
                role="alert"
              >
                <p>No se pudo actualizar la lista de amigos.</p>
                <Button onClick={friends.reload} size="sm" variant="secondary">
                  Reintentar
                </Button>
              </div>
            )}
            <TextField
              className="mb-4"
              compact
              hideLabel
              icon="search"
              label="Buscar"
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Buscar"
              type="search"
              value={query}
            />
            {friends.loading ? (
              <p className="flex items-center gap-2 py-3 text-sm text-fg-subtle" role="status">
                <Spinner /> Cargando amigos…
              </p>
            ) : tab === 'pending' ? (
              <PendingLists matches={matches} />
            ) : (
              <FriendList
                entries={shownFriends}
                presence={presence}
                title={
                  tab === 'online'
                    ? `En línea — ${shownFriends.length}`
                    : `Todos los amigos — ${shownFriends.length}`
                }
                emptyState={
                  normalized ? (
                    <p className="px-2 py-3 text-xs text-fg-subtle">Ningún amigo coincide.</p>
                  ) : (
                    <EmptyState
                      action={
                        <Button onClick={() => setTab('add')} size="sm">
                          Agregar amigo
                        </Button>
                      }
                      description={
                        tab === 'online' && friends.friends.length > 0
                          ? 'Ninguno de tus amigos está conectado ahora.'
                          : 'Mandale una solicitud a alguien con su nombre de usuario.'
                      }
                      icon="users"
                      title={
                        tab === 'online' && friends.friends.length > 0
                          ? 'Nadie en línea'
                          : 'Todavía no tenés amigos'
                      }
                    />
                  )
                }
              />
            )}
          </>
        )}
      </div>
    </section>
  );
}

function SectionTitle({ children }: { children: string }) {
  return (
    <h2 className="mb-2 px-2 text-[10px] font-bold tracking-wider text-fg-faint uppercase">
      {children}
    </h2>
  );
}

interface FriendListProps {
  entries: FriendEntry[];
  title: string;
  presence: Record<string, UserPresenceStatus>;
  emptyState: ReactNode;
}

function FriendList({ entries, title, presence, emptyState }: FriendListProps) {
  const navigate = useNavigate();
  const friends = useFriends();
  const toast = useToast();
  const [removing, setRemoving] = useState<FriendEntry | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (entries.length === 0) return <>{emptyState}</>;
  return (
    <>
      <SectionTitle>{title}</SectionTitle>
      <ul>
        {entries.map((entry) => {
          const status = PRESENCE_DISPLAY[presence[entry.user.id] ?? 'offline'];
          return (
            <FriendRow
              entry={entry}
              key={entry.user.id}
              presence={status.dot}
              subtitle={formatCustomStatus(entry.user) || status.label}
              actions={
                <>
                  <IconButton
                    icon="message"
                    label={`Mandar MD a ${entry.user.name}`}
                    onClick={() => navigate(`/messages/new/${entry.user.id}`)}
                    variant="tile"
                  />
                  <IconButton
                    disabled={friends.isBusy(entry.user.id)}
                    icon="userMinus"
                    label={`Eliminar a ${entry.user.name} de tus amigos`}
                    onClick={() => {
                      setError(null);
                      setRemoving(entry);
                    }}
                    variant="tile"
                  />
                </>
              }
            />
          );
        })}
      </ul>
      {removing && (
        <ConfirmDialog
          confirmLabel="Eliminar amigo"
          description={
            <>
              ¿Querés eliminar a <strong>{removing.user.name}</strong> de tus amigos? Pueden seguir
              hablando por mensaje directo.
            </>
          }
          error={error}
          icon="userMinus"
          onClose={() => setRemoving(null)}
          onConfirm={() => {
            const target = removing;
            friends
              .remove(target.user.id)
              .then(() => {
                setRemoving(null);
                toast.show(`Eliminaste a ${target.user.name} de tus amigos.`, {
                  key: `friend:${target.user.id}`,
                });
              })
              .catch((reason: unknown) =>
                setError(friendErrorMessage(reason, 'No se pudo eliminar al amigo.')),
              );
          }}
          pending={friends.isBusy(removing.user.id)}
          pendingLabel="Eliminando…"
          title="Eliminar amigo"
          tone="danger"
        />
      )}
    </>
  );
}

function PendingLists({ matches }: { matches: (entry: FriendEntry) => boolean }) {
  const friends = useFriends();
  const toast = useToast();
  const incoming = friends.incoming.filter(matches);
  const outgoing = friends.outgoing.filter(matches);

  const act = (entry: FriendEntry, action: Promise<void>, success: string, failure: string) =>
    action
      .then(() => toast.show(success, { tone: 'success', key: `friend:${entry.user.id}` }))
      .catch((error: unknown) =>
        toast.show(friendErrorMessage(error, failure), {
          tone: 'error',
          key: `friend:${entry.user.id}`,
        }),
      );

  if (incoming.length === 0 && outgoing.length === 0) {
    return (
      <EmptyState
        description="Acá vas a ver las solicitudes que te manden y las que envíes."
        icon="users"
        title="No hay solicitudes pendientes"
      />
    );
  }
  return (
    <>
      {incoming.length > 0 && (
        <section className="mb-6">
          <SectionTitle>{`Recibidas — ${incoming.length}`}</SectionTitle>
          <ul>
            {incoming.map((entry) => (
              <FriendRow
                actions={
                  <>
                    <IconButton
                      disabled={friends.isBusy(entry.user.id)}
                      icon="check"
                      label={`Aceptar la solicitud de ${entry.user.name}`}
                      onClick={() =>
                        void act(
                          entry,
                          friends.accept(entry.user.id),
                          `Ahora vos y ${entry.user.name} son amigos.`,
                          'No se pudo aceptar la solicitud.',
                        )
                      }
                      variant="tile"
                    />
                    <IconButton
                      disabled={friends.isBusy(entry.user.id)}
                      icon="x"
                      label={`Rechazar la solicitud de ${entry.user.name}`}
                      onClick={() =>
                        void act(
                          entry,
                          friends.remove(entry.user.id),
                          'Rechazaste la solicitud.',
                          'No se pudo rechazar la solicitud.',
                        )
                      }
                      variant="tile"
                    />
                  </>
                }
                entry={entry}
                key={entry.user.id}
                subtitle="Te envió una solicitud de amistad"
              />
            ))}
          </ul>
        </section>
      )}
      {outgoing.length > 0 && (
        <section>
          <SectionTitle>{`Enviadas — ${outgoing.length}`}</SectionTitle>
          <ul>
            {outgoing.map((entry) => (
              <FriendRow
                actions={
                  <IconButton
                    disabled={friends.isBusy(entry.user.id)}
                    icon="x"
                    label={`Cancelar la solicitud a ${entry.user.name}`}
                    onClick={() =>
                      void act(
                        entry,
                        friends.remove(entry.user.id),
                        'Cancelaste la solicitud.',
                        'No se pudo cancelar la solicitud.',
                      )
                    }
                    variant="tile"
                  />
                }
                entry={entry}
                key={entry.user.id}
                subtitle="Solicitud enviada"
              />
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

interface FriendRowProps {
  entry: FriendEntry;
  subtitle: string;
  actions: ReactNode;
  presence?: Presence;
}

function FriendRow({ entry, subtitle, actions, presence }: FriendRowProps) {
  return (
    <li className="group flex items-center gap-3 rounded-xl border-t border-white/5 px-2 py-2.5 hover:bg-white/[0.03]">
      <Avatar
        className="rounded-avatar-md"
        id={entry.user.id}
        name={entry.user.name}
        presence={presence}
        size="md"
        src={entry.user.avatar_url}
      />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-semibold">{entry.user.name}</span>
        <span className="block truncate text-[11px] text-fg-subtle">{subtitle}</span>
      </span>
      <span className="flex shrink-0 gap-2">{actions}</span>
    </li>
  );
}

function AddFriendForm() {
  const friends = useFriends();
  const [username, setUsername] = useState('');
  const [pending, setPending] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const name = username.trim();
    if (!name || pending) return;
    setPending(true);
    setFeedback(null);
    try {
      const result = await friends.sendRequest({ username: name });
      setUsername('');
      setFeedback({
        ok: true,
        text:
          result.status === 'friends'
            ? `${result.user.name} ya te había enviado una solicitud: ahora son amigos.`
            : `Le enviaste una solicitud de amistad a ${result.user.name}.`,
      });
    } catch (error) {
      setFeedback({
        ok: false,
        text: friendErrorMessage(error, 'No se pudo enviar la solicitud.'),
      });
    } finally {
      setPending(false);
    }
  };

  return (
    <form className="max-w-xl" onSubmit={(event) => void submit(event)}>
      <h2 className="text-base font-bold">Agregar amigo</h2>
      <p className="mt-1 mb-4 text-sm text-fg-subtle">
        Escribí su nombre de usuario exacto. No importa si usás mayúsculas o minúsculas.
      </p>
      <TextField
        autoComplete="off"
        hideLabel
        label="Nombre de usuario"
        maxLength={255}
        message={feedback?.text}
        onChange={(event) => {
          setUsername(event.target.value);
          setFeedback(null);
        }}
        placeholder="Nombre de usuario"
        state={feedback ? (feedback.ok ? 'valid' : 'invalid') : 'idle'}
        trailing={
          <Button disabled={!username.trim()} loading={pending} size="sm" type="submit">
            Enviar solicitud
          </Button>
        }
        value={username}
      />
    </form>
  );
}
