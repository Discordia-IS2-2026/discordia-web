import {
  CALL_RING_SECONDS,
  CALL_RINGTONES,
  DEFAULT_CALL_RINGTONE,
  DEFAULT_MESSAGE_SOUND,
  MESSAGE_SOUNDS,
  SOUND_FOLDERS,
} from './catalog';
import type { SoundKind, SoundOption } from './catalog';
import type { SoundPreferences } from '../types/profile';

export const DEFAULT_SOUND_PREFERENCES: SoundPreferences = {
  call_ringtone: DEFAULT_CALL_RINGTONE,
  call_ringtone_start: 0,
  message_sound: DEFAULT_MESSAGE_SOUND,
};

const byId = (options: readonly SoundOption[], id: string | undefined, fallback: string) =>
  options.find((option) => option.id === id) ?? options.find((option) => option.id === fallback)!;

/** Último segundo desde el que puede arrancar un tono: siempre quedan CALL_RING_SECONDS de canción. */
export const maxRingtoneStart = (sound: SoundOption): number =>
  Math.max(0, Math.floor(sound.durationSeconds - CALL_RING_SECONDS));

/** Inicio válido para ese tono: entero, entre 0 y maxRingtoneStart. */
export const clampRingtoneStart = (sound: SoundOption, start: number): number =>
  Number.isFinite(start) ? Math.min(maxRingtoneStart(sound), Math.max(0, Math.floor(start))) : 0;

/** Tono de llamada elegido (o el predeterminado) y desde qué segundo suena. */
export const resolveCallRingtone = (
  preferences: Partial<SoundPreferences> | null | undefined,
): { sound: SoundOption; startSeconds: number } => {
  const sound = byId(CALL_RINGTONES, preferences?.call_ringtone, DEFAULT_CALL_RINGTONE);
  // Si el tono guardado ya no existe, el inicio era de otra canción: arranca de 0.
  const known = sound.id === preferences?.call_ringtone;
  return {
    sound,
    startSeconds: known ? clampRingtoneStart(sound, preferences?.call_ringtone_start ?? 0) : 0,
  };
};

/** Sonido de mensaje elegido (o el predeterminado). */
export const resolveMessageSound = (
  preferences: Partial<SoundPreferences> | null | undefined,
): SoundOption => byId(MESSAGE_SOUNDS, preferences?.message_sound, DEFAULT_MESSAGE_SOUND);

/** Ruta del archivo relativa a la carpeta de sonidos de cada app: `calls/Thunderstruck.mp3`. */
export const soundRelativePath = (kind: SoundKind, sound: SoundOption): string =>
  `${SOUND_FOLDERS[kind]}/${sound.file}`;

/** "1:05": para mostrar el inicio elegido. */
export const formatSoundTime = (seconds: number): string => {
  const total = Math.max(0, Math.floor(seconds));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
};
