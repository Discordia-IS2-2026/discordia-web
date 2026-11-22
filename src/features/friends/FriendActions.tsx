import { useContext, useState } from 'react';

import { AuthContext, friendErrorMessage, useFriends } from '@discordia/core';

import { useToast } from '../../state/ToastContext';
import { Button } from '../../ui/Button';
import { ConfirmDialog } from '../../ui/ConfirmDialog';
import { Icon } from '../../ui/Icon';
import { IconButton } from '../../ui/IconButton';

interface FriendActionsProps {
  userId: string;
  userName: string;
  /** Las cuentas bot no se pueden agregar: no se muestra nada. */
  isBot?: boolean;
  /**
   * - buttons: botones a lo ancho (perfil de miembro, encabezado del MD).
   * - menu: ítems de un menú contextual (role="menuitem"). El menú se cierra al
   *   elegir, así que ahí no se ofrece "Eliminar amigo" (necesita confirmación).
   * - icon: un ícono para un encabezado (MD): agregar o aceptar; nada si ya son
   *   amigos o la solicitud está enviada.
   */
  variant?: 'buttons' | 'menu' | 'icon';
  /** Se llama antes de la acción (el menú contextual se cierra). */
  onSelect?: () => void;
  className?: string;
}

/**
 * Acción de amistad con un usuario, según la relación que diga FriendsProvider:
 * agregar, cancelar la solicitud, aceptar o rechazar, o eliminar al amigo.
 * Los errores se muestran con el mensaje de friendErrorMessage (por `code`).
 */
export function FriendActions({
  userId,
  userName,
  isBot = false,
  variant = 'buttons',
  onSelect,
  className,
}: FriendActionsProps) {
  // Sin sesión (o fuera del AuthProvider) no hay relación que mostrar.
  const user = useContext(AuthContext)?.user;
  const friends = useFriends();
  const toast = useToast();
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [removeError, setRemoveError] = useState<string | null>(null);

  if (isBot || !user || user.id.toLowerCase() === userId.toLowerCase()) return null;

  const relationship = friends.relationshipOf(userId);
  const busy = friends.isBusy(userId);

  /** La acción devuelve el aviso de éxito; si falla, el aviso sale del `code` del error. */
  const run = async (action: () => Promise<string>, failure: string) => {
    onSelect?.();
    const key = `friend:${userId}`;
    try {
      toast.show(await action(), { tone: 'success', key });
    } catch (error) {
      toast.show(friendErrorMessage(error, failure), { tone: 'error', key });
    }
  };
  const friendsNow = `Ahora vos y ${userName} son amigos.`;

  const send = () =>
    run(async () => {
      const result = await friends.sendRequest({ userId });
      // Si el otro ya me había mandado una, mandar la mía la acepta.
      return result.status === 'friends'
        ? friendsNow
        : `Le enviaste una solicitud de amistad a ${userName}.`;
    }, 'No se pudo enviar la solicitud.');
  const accept = () =>
    run(async () => {
      await friends.accept(userId);
      return friendsNow;
    }, 'No se pudo aceptar la solicitud.');
  const decline = () =>
    run(async () => {
      await friends.remove(userId);
      return 'Rechazaste la solicitud.';
    }, 'No se pudo rechazar la solicitud.');
  const cancel = () =>
    run(async () => {
      await friends.remove(userId);
      return 'Cancelaste la solicitud.';
    }, 'No se pudo cancelar la solicitud.');

  if (variant === 'icon') {
    if (relationship === 'none')
      return (
        <IconButton
          disabled={busy}
          icon="userPlus"
          label={`Agregar a ${userName} como amigo`}
          onClick={send}
          variant="soft"
        />
      );
    if (relationship === 'incoming')
      return (
        <IconButton
          disabled={busy}
          icon="check"
          label={`Aceptar la solicitud de amistad de ${userName}`}
          onClick={accept}
          variant="soft"
        />
      );
    return null;
  }

  if (variant === 'menu') {
    const menuItem = (label: string, onClick: () => void) => (
      <button disabled={busy} onClick={onClick} role="menuitem" type="button">
        {label}
      </button>
    );
    switch (relationship) {
      case 'none':
        return menuItem('Agregar amigo', send);
      case 'outgoing':
        return menuItem('Cancelar solicitud de amistad', cancel);
      case 'incoming':
        return (
          <>
            {menuItem('Aceptar solicitud de amistad', accept)}
            {menuItem('Rechazar solicitud de amistad', decline)}
          </>
        );
      case 'friends':
        return null;
    }
  }

  return (
    <div className={className ?? 'flex gap-2'}>
      {relationship === 'none' && (
        <Button
          className="flex-1"
          icon={<Icon name="userPlus" size={16} />}
          loading={busy}
          onClick={send}
          variant="secondary"
        >
          Agregar amigo
        </Button>
      )}
      {relationship === 'outgoing' && (
        <Button className="flex-1" loading={busy} onClick={cancel} variant="secondary">
          Solicitud enviada · Cancelar
        </Button>
      )}
      {relationship === 'incoming' && (
        <>
          <Button className="flex-1" loading={busy} onClick={accept} variant="success-soft">
            Aceptar solicitud
          </Button>
          <Button className="flex-1" disabled={busy} onClick={decline} variant="secondary">
            Rechazar
          </Button>
        </>
      )}
      {relationship === 'friends' && (
        <Button
          className="flex-1"
          icon={<Icon name="userMinus" size={16} />}
          loading={busy}
          onClick={() => {
            setRemoveError(null);
            setConfirmRemove(true);
          }}
          variant="secondary"
        >
          Eliminar amigo
        </Button>
      )}
      {confirmRemove && (
        <ConfirmDialog
          confirmLabel="Eliminar amigo"
          description={
            <>
              ¿Querés eliminar a <strong>{userName}</strong> de tus amigos? Pueden seguir hablando
              por mensaje directo.
            </>
          }
          error={removeError}
          icon="userMinus"
          onClose={() => setConfirmRemove(false)}
          onConfirm={() => {
            friends
              .remove(userId)
              .then(() => {
                setConfirmRemove(false);
                toast.show(`Eliminaste a ${userName} de tus amigos.`, {
                  key: `friend:${userId}`,
                });
              })
              .catch((error: unknown) =>
                setRemoveError(friendErrorMessage(error, 'No se pudo eliminar al amigo.')),
              );
          }}
          pending={busy}
          pendingLabel="Eliminando…"
          title="Eliminar amigo"
          tone="danger"
        />
      )}
    </div>
  );
}
