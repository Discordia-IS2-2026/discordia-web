/**
 * Volumen de salida por participante, SOLO en este navegador.
 *
 * - Es un numero de 0 a 1 que se aplica a los <audio> de esa persona (element.volume).
 *   No toca lo que transmite ni lo que oyen los demas.
 * - Sirve igual para el bot de musica: en LiveKit es un participante mas.
 * - A diferencia de "silenciar localmente", se RECUERDA entre sesiones (localStorage,
 *   por cuenta), como en otras apps de voz: si bajaste al bot, sigue bajo la proxima vez.
 * - El silenciado local es aparte (element.muted): silenciar y reactivar no pierde el volumen.
 *
 * HTMLMediaElement.volume va de 0 a 1, por eso el maximo es 100%.
 */

export const DEFAULT_VOLUME = 1;

const STORAGE_PREFIX = 'discordia:voice-volumes:';

export type VolumeMap = Record<string, number>;

/** Lleva cualquier valor al rango valido [0, 1]; lo invalido vuelve al volumen por defecto. */
export function clampVolume(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_VOLUME;
  return Math.min(1, Math.max(0, value));
}

/** Volumen efectivo de alguien (por defecto 100%). */
export function volumeOf(volumes: Readonly<VolumeMap>, identity: string): number {
  return volumes[identity] ?? DEFAULT_VOLUME;
}

/** Devuelve el mapa con el nuevo volumen. El 100% no se guarda (es el valor por defecto). */
export function withVolume(
  volumes: Readonly<VolumeMap>,
  identity: string,
  value: number,
): VolumeMap {
  const next = { ...volumes };
  const volume = clampVolume(value);
  if (volume === DEFAULT_VOLUME) delete next[identity];
  else next[identity] = volume;
  return next;
}

const storageKey = (ownerId: string) => `${STORAGE_PREFIX}${ownerId}`;

/** Lee los volumenes guardados de una cuenta. Si no hay storage o el dato esta roto, vacio. */
export function loadVolumes(ownerId: string | null | undefined): VolumeMap {
  if (!ownerId) return {};
  try {
    const raw = window.localStorage.getItem(storageKey(ownerId));
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const volumes: VolumeMap = {};
    for (const [identity, value] of Object.entries(parsed)) {
      if (typeof value === 'number' && Number.isFinite(value)) {
        volumes[identity] = clampVolume(value);
      }
    }
    return volumes;
  } catch {
    return {};
  }
}

/** Guarda los volumenes de una cuenta. Si el navegador no deja (modo privado), no pasa nada. */
export function saveVolumes(ownerId: string | null | undefined, volumes: Readonly<VolumeMap>) {
  if (!ownerId) return;
  try {
    if (Object.keys(volumes).length === 0) window.localStorage.removeItem(storageKey(ownerId));
    else window.localStorage.setItem(storageKey(ownerId), JSON.stringify(volumes));
  } catch {
    // Sin storage el volumen vale para esta sesion y listo.
  }
}

let mediaVolumeSupport: boolean | undefined;

/**
 * Si este navegador deja cambiar el volumen de un <audio>. En iPhone y iPad
 * (Safari, y con eso cualquier navegador y la PWA instalada) `volume` es de solo
 * lectura: siempre vale 1 y el volumen se maneja solo con los botones del equipo.
 * Se prueba una vez con un <audio> suelto.
 */
export function canSetMediaVolume(): boolean {
  if (mediaVolumeSupport === undefined) {
    try {
      const probe = document.createElement('audio');
      probe.volume = 0.5;
      mediaVolumeSupport = Math.abs(probe.volume - 0.5) < 0.01;
    } catch {
      mediaVolumeSupport = false;
    }
  }
  return mediaVolumeSupport;
}
