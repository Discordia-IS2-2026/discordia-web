import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useFriends } from '@discordia/core';

import { useDirectBlock } from '../hooks/useDirectBlock';

function BlockConfirmation({
  blocked,
  userName,
  busy,
  error,
  onConfirm,
  onClose,
}: {
  blocked: boolean;
  userName: string;
  busy: boolean;
  error: string | null;
  onConfirm: () => Promise<void>;
  onClose: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const pendingRef = useRef(false);
  const id = useId();
  useEffect(() => {
    const dialog = dialogRef.current;
    const previousFocus = document.activeElement;
    dialog?.showModal();
    cancelRef.current?.focus();
    return () => {
      dialog?.close();
      if (previousFocus instanceof HTMLElement) previousFocus.focus();
    };
  }, []);

  return createPortal(
    <dialog
      ref={dialogRef}
      className="modal direct-block-modal"
      aria-labelledby={`${id}-title`}
      aria-describedby={`${id}-description`}
      aria-busy={busy}
      onMouseDown={(event) => event.stopPropagation()}
      onKeyDown={(event) => event.stopPropagation()}
      onCancel={(event) => {
        event.preventDefault();
        if (!busy && !pendingRef.current) onClose();
      }}
    >
      <h2 id={`${id}-title`}>{blocked ? 'Desbloquear usuario' : 'Bloquear usuario'}</h2>
      <p id={`${id}-description`}>
        ¿Querés {blocked ? 'desbloquear' : 'bloquear'} a <strong>{userName}</strong>?
        {blocked
          ? ' Se quitará tu bloqueo. Podrán intercambiar mensajes si no hay otro bloqueo activo.'
          : ' No podrán intercambiar mensajes directos y, si son amigos, dejarán de serlo. Podés desbloquearlo después.'}
      </p>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      <div className="modal-actions">
        <button
          ref={cancelRef}
          className="secondary-button"
          type="button"
          disabled={busy}
          onClick={onClose}
        >
          Cancelar
        </button>
        <button
          className={blocked ? 'primary-button' : 'danger-button'}
          type="button"
          disabled={busy}
          onClick={async () => {
            if (busy || pendingRef.current) return;
            pendingRef.current = true;
            try {
              await onConfirm();
            } finally {
              pendingRef.current = false;
            }
          }}
        >
          {busy ? 'Guardando…' : blocked ? 'Desbloquear' : 'Bloquear'}
        </button>
      </div>
    </dialog>,
    document.body,
  );
}

interface DirectBlockControlProps {
  userId: string;
  actorId?: string;
  userName?: string;
  inMenu?: boolean;
  showDescription?: boolean;
}

export function DirectBlockControl(props: DirectBlockControlProps) {
  const block = useDirectBlock(props.userId, props.actorId);
  return <DirectBlockActions {...props} block={block} />;
}

export function DirectBlockActions({
  userId,
  actorId,
  userName = 'este usuario',
  inMenu = false,
  showDescription = true,
  block,
}: DirectBlockControlProps & { block: ReturnType<typeof useDirectBlock> }) {
  const scope = `${actorId?.toLowerCase()}:${userId.toLowerCase()}`;
  const friends = useFriends();
  const [confirmation, setConfirmation] = useState<{ scope: string; blocked: boolean } | null>(
    null,
  );
  useEffect(() => setConfirmation(null), [scope]);
  const confirming = confirmation?.scope === scope && confirmation.blocked === block.blocked;
  // Keep the menu row visible while loading so the other actions do not move.
  const checking = block.blocked === null || block.canSend === null;
  if (!block.enabled) return null;
  return (
    <div className={`direct-block-control${inMenu ? ' direct-block-control-menu' : ''}`}>
      <button
        className={inMenu ? undefined : 'secondary-button'}
        type="button"
        role={inMenu ? 'menuitem' : undefined}
        disabled={block.busy}
        aria-busy={block.busy}
        onClick={() => {
          if (checking) block.reload();
          else setConfirmation({ scope, blocked: block.blocked! });
        }}
      >
        {block.busy
          ? checking
            ? 'Cargando bloqueo…'
            : 'Guardando…'
          : checking
            ? 'Reintentar consulta'
            : block.blocked
              ? 'Desbloquear usuario'
              : 'Bloquear usuario'}
      </button>
      {!inMenu && showDescription && block.blocked && (
        <p className="direct-block-description" role="status">
          Bloqueaste a {userName}. No pueden intercambiar mensajes directos.
        </p>
      )}
      {block.error && !confirming && (
        <p className="direct-block-error" role="alert">
          {block.error}
        </p>
      )}
      {confirming && (
        <BlockConfirmation
          blocked={confirmation.blocked}
          userName={userName}
          busy={block.busy}
          error={block.error}
          onConfirm={async () => {
            if (await block.toggle()) {
              setConfirmation((current) => (current === confirmation ? null : current));
              // Amigos: bloquear también corta la amistad (o la solicitud pendiente).
              // Users no se entera del bloqueo solo; si falla, queda la amistad pero ya
              // no se pueden escribir ni mandar solicitudes.
              if (!confirmation.blocked && friends.relationshipOf(userId) !== 'none') {
                void friends.remove(userId).catch(() => undefined);
              }
            }
          }}
          onClose={() => setConfirmation(null)}
        />
      )}
    </div>
  );
}
