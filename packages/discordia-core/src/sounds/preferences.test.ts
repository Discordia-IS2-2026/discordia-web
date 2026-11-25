import { describe, expect, it } from 'vitest';

import { CALL_RING_SECONDS, CALL_RINGTONES, MESSAGE_SOUNDS } from './catalog';
import {
  clampRingtoneStart,
  DEFAULT_SOUND_PREFERENCES,
  formatSoundTime,
  maxRingtoneStart,
  resolveCallRingtone,
  resolveMessageSound,
  soundRelativePath,
} from './preferences';

describe('catálogo de sonidos', () => {
  it('ids únicos con el formato que acepta users', () => {
    for (const list of [CALL_RINGTONES, MESSAGE_SOUNDS]) {
      const ids = list.map((sound) => sound.id);
      expect(new Set(ids).size).toBe(ids.length);
      for (const id of ids) expect(id).toMatch(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
    }
  });

  it('los predeterminados son Thunderstruck y Pikmin', () => {
    expect(resolveCallRingtone(null)).toMatchObject({
      sound: { id: 'thunderstruck', label: 'Thunderstruck' },
      startSeconds: 0,
    });
    expect(resolveMessageSound(undefined)).toMatchObject({ id: 'pikmin' });
    expect(DEFAULT_SOUND_PREFERENCES).toEqual({
      call_ringtone: 'thunderstruck',
      call_ringtone_start: 0,
      message_sound: 'pikmin',
    });
  });
});

describe('inicio del tono de llamada', () => {
  const song = CALL_RINGTONES.find((sound) => sound.id === 'back-in-black')!;

  it('siempre deja una llamada entera de canción', () => {
    expect(maxRingtoneStart(song)).toBe(Math.floor(song.durationSeconds - CALL_RING_SECONDS));
    expect(clampRingtoneStart(song, 10_000)).toBe(maxRingtoneStart(song));
    expect(clampRingtoneStart(song, -5)).toBe(0);
    expect(clampRingtoneStart(song, 12.8)).toBe(12);
    expect(clampRingtoneStart(song, Number.NaN)).toBe(0);
    expect(maxRingtoneStart({ ...song, durationSeconds: 10 })).toBe(0);
  });

  it('respeta el inicio guardado y lo descarta si el tono ya no existe', () => {
    expect(
      resolveCallRingtone({ call_ringtone: 'back-in-black', call_ringtone_start: 42 }),
    ).toMatchObject({ sound: { id: 'back-in-black' }, startSeconds: 42 });
    expect(
      resolveCallRingtone({ call_ringtone: 'ya-no-esta', call_ringtone_start: 42 }),
    ).toMatchObject({ sound: { id: 'thunderstruck' }, startSeconds: 0 });
    expect(resolveMessageSound({ message_sound: 'ya-no-esta' }).id).toBe('pikmin');
  });

  it('arma la ruta y formatea el tiempo', () => {
    expect(soundRelativePath('call', song)).toBe('calls/Back In Black.mp3');
    expect(soundRelativePath('message', MESSAGE_SOUNDS[0]!)).toMatch(/^message\//);
    expect(formatSoundTime(65)).toBe('1:05');
    expect(formatSoundTime(0)).toBe('0:00');
  });
});
