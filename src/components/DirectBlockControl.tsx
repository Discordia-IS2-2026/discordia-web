import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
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
          : ' No podrán intercambiar mensajes directos. Podés desbloquearlo después.'}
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
  const [confirmation, setConfirmation] = useState<{ scope: string; blocked: boolean } | null>(
    null,
  );
  useEffect(() => setConfirmation(null), [scope]);
  const confirming = confirmation?.scope === scope && confirmation.blocked === block.blocked;
  // Only offer a member action once its actual block state is known.
  // Reopening the context menu mounts this control again and retries the lookup.
  const checking = block.blocked === null || block.canSend === null;
  if (!block.enabled || (inMenu && checking)) return null;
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
            }
          }}
          onClose={() => setConfirmation(null)}
        />
      )}
    </div>
  );
}
