import { CALL_RING_SECONDS, soundRelativePath } from '@discordia/core';
import type { SoundKind, SoundOption } from '@discordia/core';

import { startRingtone as startBeepRingtone } from '../voice/ringtone';

/** URL pública del archivo (public/sounds/...). Los nombres tienen espacios y apóstrofes. */
export const soundUrl = (kind: SoundKind, sound: SoundOption): string =>
  `/${['sounds', ...soundRelativePath(kind, sound).split('/')].map(encodeURIComponent).join('/')}`;

const createAudio = (kind: SoundKind, sound: SoundOption): HTMLAudioElement | null => {
  if (typeof Audio === 'undefined') return null;
  const audio = new Audio(soundUrl(kind, sound));
  audio.preload = 'auto';
  return audio;
};

/**
 * Tono de llamada: la canción desde `startSeconds`, y al llegar a CALL_RING_SECONDS
 * (o al final) vuelve a ese segundo. Devuelve la función que lo corta. Si el
 * navegador no deja reproducir (sin un gesto previo del usuario) suenan los
 * pitidos de siempre: el aviso visual igual alcanza.
 */
export function playRingtone(sound: SoundOption, startSeconds: number): () => void {
  const audio = createAudio('call', sound);
  if (!audio) return startBeepRingtone();
  const end = startSeconds + CALL_RING_SECONDS;
  let stopped = false;
  let stopFallback: (() => void) | null = null;

  const restart = () => {
    audio.currentTime = startSeconds;
    void audio.play().catch(() => undefined);
  };
  const onTime = () => {
    if (audio.currentTime >= end) restart();
  };
  audio.addEventListener('timeupdate', onTime);
  audio.addEventListener('ended', restart);
  // El inicio se aplica cuando el navegador ya conoce la duración.
  audio.addEventListener('loadedmetadata', () => {
    if (audio.currentTime < startSeconds) audio.currentTime = startSeconds;
  });
  audio.currentTime = startSeconds;
  void audio.play().catch(() => {
    if (!stopped) stopFallback = startBeepRingtone();
  });

  return () => {
    stopped = true;
    stopFallback?.();
    audio.removeEventListener('timeupdate', onTime);
    audio.removeEventListener('ended', restart);
    audio.pause();
    audio.removeAttribute('src');
    audio.load();
  };
}

let lastMessageSoundAt = 0;
/** Entre dos sonidos de mensaje: una ráfaga de mensajes suena una sola vez. */
export const MESSAGE_SOUND_COOLDOWN_MS = 1500;

/** Sonido de mensaje, una vez. Si el navegador no deja reproducir, no pasa nada. */
export function playMessageSound(sound: SoundOption, now: number = Date.now()): void {
  if (now - lastMessageSoundAt < MESSAGE_SOUND_COOLDOWN_MS) return;
  const audio = createAudio('message', sound);
  if (!audio) return;
  lastMessageSoundAt = now;
  void audio.play().catch(() => undefined);
}

/** Solo para tests: el próximo sonido de mensaje no espera el intervalo. */
export const resetMessageSoundCooldown = () => {
  lastMessageSoundAt = 0;
};

let currentPreview: (() => void) | null = null;

/**
 * Vista previa en los ajustes: una sola a la vez (empezar otra corta la anterior).
 * El tono de llamada suena desde `startSeconds` durante CALL_RING_SECONDS.
 * `onEnd` avisa cuando termina sola o la corta otra vista previa.
 */
export function previewSound(
  kind: SoundKind,
  sound: SoundOption,
  { startSeconds = 0, onEnd }: { startSeconds?: number; onEnd?: () => void } = {},
): () => void {
  currentPreview?.();
  const audio = createAudio(kind, sound);
  if (!audio) {
    onEnd?.();
    return () => undefined;
  }
  let active = true;
  const stop = () => {
    if (!active) return;
    active = false;
    audio.pause();
    audio.removeEventListener('timeupdate', onTime);
    if (currentPreview === stop) currentPreview = null;
    onEnd?.();
  };
  const onTime = () => {
    if (kind === 'call' && audio.currentTime >= startSeconds + CALL_RING_SECONDS) stop();
  };
  audio.addEventListener('timeupdate', onTime);
  audio.addEventListener('ended', stop);
  audio.addEventListener('loadedmetadata', () => {
    if (audio.currentTime < startSeconds) audio.currentTime = startSeconds;
  });
  audio.currentTime = startSeconds;
  void audio.play().catch(stop);
  currentPreview = stop;
  return stop;
}
