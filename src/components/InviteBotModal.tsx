import { useState } from 'react';

import { getUserErrorMessage } from '@discordia/core';

import type { CreatedInvite, MusicJoinResult } from '@discordia/core';
import { Modal } from '../ui/Modal';

interface InviteBotModalProps {
  serverName: string;
  onClose: () => void;
  /** Crea la invitación con el usuario logueado. */
  createInvite: () => Promise<CreatedInvite>;
  /** Pide al bot que canjee la invitación (por el gateway). */
  joinBot: (code: string) => Promise<MusicJoinResult>;
}

type Status = 'idle' | 'working' | 'joined' | 'fallback';
type CopyState = 'idle' | 'copied' | 'error';

/**
 * Agrega el bot de música al servidor en un paso. Crea una invitación normal y
 * le pide al bot que la canjee con su propia cuenta. Si el bot no está
 * disponible, la invitación ya creada sirve como `BOT_INVITE_CODE`.
 */
export function InviteBotModal({
  serverName,
  onClose,
  createInvite,
  joinBot,
}: InviteBotModalProps) {
  const [status, setStatus] = useState<Status>('idle');
  const [invite, setInvite] = useState<CreatedInvite | null>(null);
  const [result, setResult] = useState<MusicJoinResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copyState, setCopyState] = useState<CopyState>('idle');
  const isWorking = status === 'working';

  const start = async () => {
    setError(null);
    setStatus('working');

    let created: CreatedInvite;
    try {
      created = await createInvite();
      setInvite(created);
    } catch (caughtError) {
      setError(getUserErrorMessage(caughtError, 'No pudimos crear la invitación para el bot.'));
      setStatus('idle');
      return;
    }

    try {
      setResult(await joinBot(created.code));
      setStatus('joined');
    } catch (caughtError) {
      // El bot puede estar apagado o no tener el endpoint: la invitación ya
      // existe, así que se muestra el código para configurarlo a mano.
      setError(
        getUserErrorMessage(caughtError, 'El bot de música no respondió. Puede estar apagado.'),
      );
      setStatus('fallback');
    }
  };

  return (
    <Modal busy={isWorking} labelledBy="invite-bot-title" className="modal" onClose={onClose}>
      <div className="modal-icon" aria-hidden="true">
        ♪
      </div>
      <h2 id="invite-bot-title">Invitar bot de música</h2>

      {status === 'joined' && result ? (
        <>
          <p>
            <strong>El bot de música ya está en {serverName}.</strong>{' '}
            {result.alreadyMember
              ? 'Ya era miembro: no hizo falta usar la invitación.'
              : 'Entrá a un canal de voz y escribí !play para empezar.'}
          </p>
          <div className="modal-actions">
            <button className="primary-button" onClick={onClose} type="button">
              Listo
            </button>
          </div>
        </>
      ) : status === 'fallback' ? (
        <>
          <p>
            La invitación para <strong>{serverName}</strong> se creó, pero el bot no pudo unirse.
            Configurá este código como <code>BOT_INVITE_CODE</code> en <code>discordia-music</code>{' '}
            y reiniciá el bot para que se una.
          </p>
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
          {invite && (
            <div className="invite-result">
              <span className="invite-result-label">Código para el bot</span>
              <code>{invite.code}</code>
              <div className="invite-link-row">
                <input aria-label="Código para el bot" readOnly value={invite.code} />
                <button
                  className="primary-button copy-invite-button"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(invite.code);
                      setCopyState('copied');
                    } catch {
                      setCopyState('error');
                    }
                  }}
                  type="button"
                >
                  {copyState === 'copied' ? '¡Copiado!' : 'Copiar'}
                </button>
              </div>
              {copyState === 'error' && (
                <p className="form-error" role="alert">
                  No se pudo acceder al portapapeles. Selecciona y copia el código manualmente.
                </p>
              )}
            </div>
          )}
          <div className="modal-actions">
            <button className="secondary-button" onClick={onClose} type="button">
              Cerrar
            </button>
            <button className="primary-button" onClick={() => void start()} type="button">
              Reintentar
            </button>
          </div>
        </>
      ) : (
        <>
          <p>
            Agrega el bot de música a <strong>{serverName}</strong> para reproducir audio en los
            canales de voz. Se une con una invitación creada por vos; no comparte tus credenciales.
          </p>
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
          <div className="modal-actions">
            <button
              className="secondary-button"
              disabled={isWorking}
              onClick={onClose}
              type="button"
            >
              Cancelar
            </button>
            <button
              className="primary-button"
              disabled={isWorking}
              onClick={() => void start()}
              type="button"
            >
              {isWorking ? (
                <>
                  <span className="spinner" aria-hidden="true" /> Invitando...
                </>
              ) : (
                'Invitar bot'
              )}
            </button>
          </div>
        </>
      )}
    </Modal>
  );
}
