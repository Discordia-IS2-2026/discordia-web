import { afterEach, describe, expect, it } from 'vitest';

import { clampVolume, loadVolumes, saveVolumes, volumeOf, withVolume } from './voiceVolume';

describe('voiceVolume', () => {
  afterEach(() => window.localStorage.clear());

  it('clampVolume deja el valor entre 0 y 1', () => {
    expect(clampVolume(0.5)).toBe(0.5);
    expect(clampVolume(-2)).toBe(0);
    expect(clampVolume(3)).toBe(1);
    expect(clampVolume(Number.NaN)).toBe(1);
  });

  it('volumeOf devuelve 100% para quien no tiene volumen elegido', () => {
    expect(volumeOf({}, 'beto')).toBe(1);
    expect(volumeOf({ beto: 0.2 }, 'beto')).toBe(0.2);
  });

  it('withVolume no guarda el 100% y no muta el mapa original', () => {
    const original = { beto: 0.2 };
    expect(withVolume(original, 'beto', 1)).toEqual({});
    expect(withVolume(original, 'carla', 0.7)).toEqual({ beto: 0.2, carla: 0.7 });
    expect(original).toEqual({ beto: 0.2 });
  });

  it('guarda y lee por cuenta, descartando valores inválidos', () => {
    saveVolumes('me', { bot: 0.3 });
    expect(loadVolumes('me')).toEqual({ bot: 0.3 });
    expect(loadVolumes('otra')).toEqual({});
    window.localStorage.setItem('discordia:voice-volumes:me', JSON.stringify({ a: 'x', b: 9 }));
    expect(loadVolumes('me')).toEqual({ b: 1 });
    saveVolumes('me', {});
    expect(window.localStorage.getItem('discordia:voice-volumes:me')).toBeNull();
    expect(loadVolumes(null)).toEqual({});
  });
});
