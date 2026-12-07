import { useState } from 'react';

import { friendErrorMessage, friendInvitesApi, friendInviteUrl } from '@discordia/core';
import type { FriendInvite } from '@discordia/core';

import { Button } from '../../ui/Button';
import { ConfirmDialog } from '../../ui/ConfirmDialog';

type CopyState = 'idle' | 'copied' | 'error';

function expiresLabel(expiresAt: string) {
  return new Date(expiresAt).toLocaleDateString('es-AR', {
    day: 'numeric',
    month: 'long',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/**
 * "Invitar con link" en Amigos → Agregar amigo (US Amigos: link de invitación).
 *
 * El link no se crea al abrir la pestaña: recién cuando se aprieta el botón
 * (POST /users/me/friends/invites, que devuelve el mismo link mientras siga
 * vigente). Quien lo abre ve la página /friend-invite/{code} y, si acepta, quedan
 * amigos sin solicitud. Vence a los 7 días; "Revocar" lo invalida para todos.
 */
export function FriendInviteLink() {
  const [invite, setInvite] = useState<FriendInvite | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copyState, setCopyState] = useState<CopyState>('idle');
  const [confirmRevoke, setConfirmRevoke] = useState(false);
  const [revoking, setRevoking] = useState(false);
  const [revokeError, setRevokeError] = useState<string | null>(null);

  const url = invite ? friendInviteUrl(window.location.origin, invite.code) : '';

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      setInvite(await friendInvitesApi.mine());
      setCopyState('idle');
    } catch (err) {
      setError(friendErrorMessage(err, 'No se pudo crear el link. Probá de nuevo.'));
    } finally {
      setLoading(false);
    }
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopyState('copied');
    } catch {
      setCopyState('error');
    }
  };

  const revoke = async () => {
    setRevoking(true);
    setRevokeError(null);
    try {
      await friendInvitesApi.revoke();
      setInvite(null);
      setConfirmRevoke(false);
    } catch (err) {
      setRevokeError(friendErrorMessage(err, 'No se pudo revocar el link.'));
    } finally {
      setRevoking(false);
    }
  };

  return (
    <section
      aria-labelledby="friend-invite-title"
      className="mt-8 max-w-xl border-t border-white/5 pt-6"
    >
      <h2 className="text-base font-bold" id="friend-invite-title">
        Invitar con link
      </h2>
      <p className="mt-1 mb-4 text-sm text-fg-subtle">
        Compartí tu link: quien lo abra y lo acepte queda como tu amigo, sin solicitud. Sirve para
        varias personas y vence a los 7 días.
      </p>

      {invite ? (
        <>
          <div className="flex items-center gap-2 rounded-xl bg-black/20 p-2">
            <input
              aria-label="Link de invitación de amistad"
              className="min-w-0 flex-1 bg-transparent px-2 text-sm text-fg outline-none"
              onFocus={(event) => event.target.select()}
              readOnly
              value={url}
            />
            <Button onClick={() => void copy()} size="sm">
              {copyState === 'copied' ? '¡Copiado!' : 'Copiar'}
            </Button>
          </div>
          <p className="mt-2 text-xs text-fg-subtle" role="status">
            {copyState === 'error'
              ? 'No se pudo copiar: seleccioná el link y copialo a mano.'
              : `Vence el ${expiresLabel(invite.expires_at)}.`}
          </p>
          <Button
            className="mt-3"
            onClick={() => setConfirmRevoke(true)}
            size="sm"
            variant="danger-soft"
          >
            Revocar link
          </Button>
        </>
      ) : (
        <>
          <Button loading={loading} onClick={() => void load()} size="sm" variant="secondary">
            Crear link de invitación
          </Button>
          {error && (
            <p className="mt-2 text-xs text-danger-400" role="alert">
              {error}
            </p>
          )}
        </>
      )}

      {confirmRevoke && (
        <ConfirmDialog
          confirmLabel="Revocar link"
          description="El link deja de funcionar para todos. Las personas que ya lo aceptaron siguen siendo tus amigos."
          error={revokeError}
          icon="userPlus"
          onClose={() => {
            if (!revoking) setConfirmRevoke(false);
          }}
          onConfirm={() => void revoke()}
          pending={revoking}
          pendingLabel="Revocando..."
          title="¿Revocar tu link de invitación?"
          tone="danger"
        />
      )}
    </section>
  );
}
