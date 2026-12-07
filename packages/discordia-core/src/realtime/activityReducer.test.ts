import { describe, expect, it } from 'vitest';

import type { SpotifyActivity } from '../types/presence';
import {
  activityLabel,
  formatActivityTrack,
  initialUserActivity,
  userActivityReducer,
} from './activityReducer';

const song: SpotifyActivity = {
  kind: 'spotify',
  title: 'De música ligera',
  artist: 'Soda Stereo',
  album: 'Canción animal',
  albumArtUrl: null,
  trackUrl: null,
  isPlaying: true,
  updatedAt: '2026-11-20T12:00:00.000Z',
};
const at = '2026-11-20T12:00:30.000Z';

describe('userActivityReducer', () => {
  it('el snapshot guarda la actividad de los que tienen y no agrega a los que no', () => {
    const state = userActivityReducer(initialUserActivity, {
      type: 'snapshot',
      ack: { users: { a: 'online', b: 'online' }, activities: { a: song } },
    });
    expect(state).toEqual({ a: song });
  });

  it('el snapshot borra la actividad vieja de un usuario pedido que ya no tiene', () => {
    const state = userActivityReducer(
      { a: song, c: song },
      { type: 'snapshot', ack: { users: { a: 'online' } } },
    );
    expect(state).toEqual({ c: song });
  });

  it('un snapshot sin cambios devuelve el mismo objeto', () => {
    const start = { a: song };
    expect(
      userActivityReducer(start, {
        type: 'snapshot',
        ack: { users: { a: 'online', b: 'offline' }, activities: { a: song } },
      }),
    ).toBe(start);
  });

  it('un delta con la misma canción (otro updatedAt) no re-renderiza', () => {
    const start = { a: song };
    const state = userActivityReducer(start, {
      type: 'changed',
      event: { userId: 'a', activity: { ...song, updatedAt: at }, occurredAt: at },
    });
    expect(state).toBe(start);
  });

  it('un delta con otra canción o en pausa la reemplaza', () => {
    const paused = { ...song, isPlaying: false };
    const state = userActivityReducer(
      { a: song },
      { type: 'changed', event: { userId: 'a', activity: paused, occurredAt: at } },
    );
    expect(state).toEqual({ a: paused });
  });

  it('un delta null la borra; si no había, devuelve el mismo objeto', () => {
    expect(
      userActivityReducer(
        { a: song },
        { type: 'changed', event: { userId: 'a', activity: null, occurredAt: at } },
      ),
    ).toEqual({});
    const empty = initialUserActivity;
    expect(
      userActivityReducer(empty, {
        type: 'changed',
        event: { userId: 'a', activity: null, occurredAt: at },
      }),
    ).toBe(empty);
  });

  it('forget y reset', () => {
    expect(userActivityReducer({ a: song, b: song }, { type: 'forget', userIds: ['a'] })).toEqual({
      b: song,
    });
    const start = { a: song };
    expect(userActivityReducer(start, { type: 'forget', userIds: ['z'] })).toBe(start);
    expect(userActivityReducer(start, { type: 'reset' })).toEqual({});
  });
});

describe('formato de la actividad', () => {
  it('muestra tema y artista, o solo el tema', () => {
    expect(formatActivityTrack(song)).toBe('De música ligera — Soda Stereo');
    expect(formatActivityTrack({ ...song, artist: null })).toBe('De música ligera');
  });

  it('distingue reproduciendo de en pausa', () => {
    expect(activityLabel(song)).toBe('Escuchando Spotify');
    expect(activityLabel({ ...song, isPlaying: false })).toBe('Spotify en pausa');
  });
});
