import { MESSAGE_MAX_LENGTH } from '../messageFormat';

/** Desde qué fracción del máximo se muestra el contador. */
const COUNTER_FROM = 0.8;

/**
 * Contador "n/2000" del pie del composer (canal, hilo, chat de voz y DM): aparece
 * pasado el 80 % del máximo y se pone rojo al pasarse.
 */
export function MessageLengthCounter({ length }: { length: number }) {
  if (length <= MESSAGE_MAX_LENGTH * COUNTER_FROM) return null;
  return (
    <span className={length > MESSAGE_MAX_LENGTH ? 'text-danger-300' : undefined}>
      {length}/{MESSAGE_MAX_LENGTH}
    </span>
  );
}
