import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { CALL_RINGTONES, MESSAGE_SOUNDS } from '@discordia/core';

const beeps = vi.hoisted(() => ({ start: vi.fn(), stop: vi.fn() }));
vi.mock('../voice/ringtone', () => ({
  startRingtone: () => {
    beeps.start();
    return beeps.stop;
  },
}));

import {
  playMessageSound,
  playRingtone,
  previewSound,
  resetMessageSoundCooldown,
  soundUrl,
} from './soundPlayer';

class FakeAudio {
  static instances: FakeAudio[] = [];
  static rejectPlay = false;
  currentTime = 0;
  preload = '';
  paused = true;
  listeners = new Map<string, (() => void)[]>();
  constructor(public src: string) {
    FakeAudio.instances.push(this);
  }
  addEventListener(event: string, handler: () => void) {
    this.listeners.set(event, [...(this.listeners.get(event) ?? []), handler]);
  }
  removeEventListener(event: string, handler: () => void) {
    this.listeners.set(
      event,
      (this.listeners.get(event) ?? []).filter((h) => h !== handler),
    );
  }
  fire(event: string) {
    for (const handler of this.listeners.get(event) ?? []) handler();
  }
  play() {
    if (FakeAudio.rejectPlay) return Promise.reject(new Error('NotAllowedError'));
    this.paused = false;
    return Promise.resolve();
  }
  pause() {
    this.paused = true;
  }
  removeAttribute() {}
  load() {}
}

const song = CALL_RINGTONES.find((sound) => sound.id === 'back-in-black')!;
const pikmin = MESSAGE_SOUNDS.find((sound) => sound.id === 'pikmin')!;

beforeEach(() => {
  FakeAudio.instances = [];
  FakeAudio.rejectPlay = false;
  vi.stubGlobal('Audio', FakeAudio);
  resetMessageSoundCooldown();
  beeps.start.mockClear();
});
afterEach(() => vi.unstubAllGlobals());

describe('soundUrl', () => {
  it('codifica espacios y apóstrofes del nombre del archivo', () => {
    expect(soundUrl('call', song)).toBe('/sounds/calls/Back%20In%20Black.mp3');
    const sweet = CALL_RINGTONES.find((sound) => sound.id === 'sweet-child-o-mine')!;
    expect(soundUrl('call', sweet)).toBe("/sounds/calls/Sweet%20Child%20O'%20Mine.mp3");
  });
});

describe('playRingtone', () => {
  it('arranca en el segundo elegido y vuelve a él a los 30 segundos', async () => {
    const stop = playRingtone(song, 40);
    const audio = FakeAudio.instances[0]!;
    expect(audio.src).toBe('/sounds/calls/Back%20In%20Black.mp3');
    expect(audio.currentTime).toBe(40);
    await Promise.resolve();
    expect(audio.paused).toBe(false);

    audio.currentTime = 70.2;
    audio.fire('timeupdate');
    expect(audio.currentTime).toBe(40);

    stop();
    expect(audio.paused).toBe(true);
  });

  it('si el navegador no deja reproducir, suenan los pitidos', async () => {
    FakeAudio.rejectPlay = true;
    const stop = playRingtone(song, 0);
    await Promise.resolve();
    await Promise.resolve();
    expect(beeps.start).toHaveBeenCalledTimes(1);
    stop();
    expect(beeps.stop).toHaveBeenCalled();
  });
});

describe('playMessageSound', () => {
  it('suena una vez por ráfaga de mensajes', () => {
    playMessageSound(pikmin, 10_000);
    playMessageSound(pikmin, 10_500);
    playMessageSound(pikmin, 12_000);
    expect(FakeAudio.instances.map((audio) => audio.src)).toEqual([
      '/sounds/message/Pikmin.mp3',
      '/sounds/message/Pikmin.mp3',
    ]);
  });
});

describe('previewSound', () => {
  it('una vista previa a la vez; el tono se corta a los 30 segundos', () => {
    const firstEnd = vi.fn();
    previewSound('message', pikmin, { onEnd: firstEnd });
    const onEnd = vi.fn();
    previewSound('call', song, { startSeconds: 100, onEnd });
    expect(firstEnd).toHaveBeenCalled();
    expect(FakeAudio.instances[0]!.paused).toBe(true);

    const audio = FakeAudio.instances[1]!;
    expect(audio.currentTime).toBe(100);
    audio.currentTime = 131;
    audio.fire('timeupdate');
    expect(onEnd).toHaveBeenCalled();
    expect(audio.paused).toBe(true);
  });
});
