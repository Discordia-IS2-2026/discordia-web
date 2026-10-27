import { useVoice } from '../../voice/useVoice';
import { CameraIcon, HangUpIcon, MicIcon, ScreenShareIcon } from './VoiceIcons';

/**
 * Panel "conectado a voz", arriba del panel de usuario (como en Discord). Muestra el canal,
 * permite silenciar el microfono (SCRUM-23), encender la camara, compartir pantalla y salir
 * (SCRUM-22), y los errores de conexion.
 * Solo se ve si hay una conexion en curso o un error para informar.
 */
export function VoiceBar() {
  const {
    status,
    activeChannel,
    isMuted,
    error,
    micError,
    isCameraOn,
    cameraError,
    canShareScreen,
    isSharingScreen,
    screenError,
    toggleMute,
    toggleCamera,
    toggleScreenShare,
    leave,
    dismissError,
  } = useVoice();
  const cameraLabel = isCameraOn ? 'Apagar cámara' : 'Encender cámara';
  const shareLabel = isSharingScreen ? 'Dejar de compartir pantalla' : 'Compartir pantalla';

  if (status === 'idle' && !error) return null;

  return (
    <div className="voice-bar" role="region" aria-label="Canal de voz">
      {error && (
        <div className="voice-bar-error" role="alert">
          <span>{error}</span>
          <button aria-label="Cerrar aviso" onClick={dismissError} type="button">
            ×
          </button>
        </div>
      )}

      {status !== 'idle' && activeChannel && (
        <>
          <div className="voice-bar-status">
            <span
              aria-hidden="true"
              className={`voice-status-dot${status === 'connected' ? ' online' : ''}`}
            />
            <div>
              <strong>{status === 'connected' ? 'Voz conectada' : 'Conectando…'}</strong>
              <span className="voice-bar-channel">{activeChannel.name}</span>
            </div>
          </div>

          {micError && (
            <p className="voice-bar-warning" role="status">
              {micError}
            </p>
          )}
          {cameraError && (
            <p className="voice-bar-warning" role="status">
              {cameraError}
            </p>
          )}
          {screenError && (
            <p className="voice-bar-warning" role="status">
              {screenError}
            </p>
          )}

          <div className="voice-bar-actions">
            <button
              aria-label={isMuted ? 'Activar micrófono' : 'Silenciar micrófono'}
              aria-pressed={isMuted}
              className={`voice-button${isMuted ? ' muted' : ''}`}
              disabled={status !== 'connected'}
              onClick={() => void toggleMute()}
              title={isMuted ? 'Activar micrófono' : 'Silenciar micrófono'}
              type="button"
            >
              <MicIcon slashed={isMuted} />
            </button>
            <button
              aria-label={cameraLabel}
              aria-pressed={isCameraOn}
              className={`voice-button${isCameraOn ? ' sharing' : ''}`}
              disabled={status !== 'connected'}
              onClick={() => void toggleCamera()}
              title={cameraLabel}
              type="button"
            >
              <CameraIcon slashed={!isCameraOn} />
            </button>
            {/* Sin getDisplayMedia (navegadores moviles) no se ofrece: no funcionaria. */}
            {canShareScreen && (
              <button
                aria-label={shareLabel}
                aria-pressed={isSharingScreen}
                className={`voice-button${isSharingScreen ? ' sharing' : ''}`}
                disabled={status !== 'connected'}
                onClick={() => void toggleScreenShare()}
                title={shareLabel}
                type="button"
              >
                <ScreenShareIcon slashed={isSharingScreen} />
              </button>
            )}
            <button
              aria-label="Salir del canal de voz"
              className="voice-button leave"
              onClick={() => void leave()}
              title="Salir del canal de voz"
              type="button"
            >
              <HangUpIcon />
            </button>
          </div>
        </>
      )}
    </div>
  );
}
