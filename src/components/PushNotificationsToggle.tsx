import { usePushNotifications } from '../hooks/usePushNotifications';

const HINTS = {
  unsupported: 'Este navegador no soporta notificaciones push.',
  checking: 'Comprobando…',
  denied: null, // La ayuda para desbloquearlas llega como `error`.
  off: 'Activalas para enterarte de menciones y mensajes directos con Discordia cerrada.',
  on: 'Te avisamos de menciones y mensajes directos cuando no estés mirando Discordia.',
} as const;

/** Interruptor de notificaciones push de este navegador (configuración del usuario). */
export function PushNotificationsToggle() {
  const { status, isBusy, error, enable, disable } = usePushNotifications();
  const isOn = status === 'on';
  const hint = HINTS[status];

  return (
    <div className="push-toggle">
      <div className="push-toggle-row">
        <span className="push-toggle-label" id="push-toggle-label">
          Notificaciones push
        </span>
        <button
          aria-checked={isOn}
          aria-describedby="push-toggle-hint"
          aria-labelledby="push-toggle-label"
          className={`push-toggle-switch${isOn ? ' on' : ''}`}
          disabled={status === 'unsupported' || status === 'checking' || isBusy}
          onClick={() => void (isOn ? disable() : enable())}
          role="switch"
          type="button"
        >
          <span aria-hidden="true" className="push-toggle-knob" />
        </button>
      </div>
      <p className="push-toggle-hint" id="push-toggle-hint">
        {isBusy ? (isOn ? 'Desactivando…' : 'Activando…') : hint}
      </p>
      {error && (
        <p className="form-error push-toggle-error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
