/**
 * Íconos de voz como en Discord, en SVG inline (sin librerías ni emojis):
 * - MicIcon: micrófono; con `slashed` aparece tachado (silenciado).
 * - HangUpIcon: teléfono para colgar / salir de la llamada.
 * Son decorativos (aria-hidden): el nombre accesible lo da el aria-label del botón.
 */
interface IconProps {
  size?: number;
  slashed?: boolean;
}

export function MicIcon({ size = 20, slashed = false }: IconProps) {
  return (
    <svg
      aria-hidden="true"
      className="voice-icon"
      fill="none"
      focusable="false"
      height={size}
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth="2"
      viewBox="0 0 24 24"
      width={size}
    >
      <rect height="12" rx="3" width="6" x="9" y="2" />
      <path d="M5 11a7 7 0 0 0 14 0" />
      <path d="M12 18v4" />
      {slashed && <path d="M3 3l18 18" stroke="currentColor" strokeWidth="2.4" />}
    </svg>
  );
}

export function HangUpIcon({ size = 20 }: IconProps) {
  return (
    <svg
      aria-hidden="true"
      className="voice-icon"
      fill="currentColor"
      focusable="false"
      height={size}
      viewBox="0 0 24 24"
      width={size}
    >
      {/* Auricular girado 135°: el "teléfono colgado" de Discord. */}
      <path d="M12 9c-1.6 0-3.15.25-4.6.72v3.1c0 .39-.23.74-.56.9-.98.49-1.87 1.12-2.66 1.85-.18.18-.43.28-.7.28-.28 0-.53-.11-.71-.29L.29 13.08a.956.956 0 0 1-.29-.7c0-.28.11-.53.29-.71C3.34 8.78 7.46 7 12 7s8.66 1.78 11.71 4.67c.18.18.29.43.29.71 0 .28-.11.53-.29.71l-2.48 2.48c-.18.18-.43.29-.71.29-.27 0-.52-.11-.7-.28-.79-.73-1.68-1.36-2.66-1.85a.994.994 0 0 1-.56-.9v-3.1C15.15 9.25 13.6 9 12 9z" />
    </svg>
  );
}
