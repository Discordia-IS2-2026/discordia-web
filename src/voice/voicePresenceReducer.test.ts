import { describe, expect, it } from 'vitest';

import { initialVoicePresence, voicePresenceReducer } from '@discordia/core';
import type { VoiceParticipant, VoicePresenceEvent } from '@discordia/core';

const CH = 'channel-1';
const person = (userId: string, over: Partial<VoiceParticipant> = {}): VoiceParticipant => ({
  userId,
  name: userId,
  avatarUrl: null,
  muted: false,
  joinedAt: '2026-01-01T00:00:00.000Z',
  ...over,
});
const event = (userId: string, channelId = CH): VoicePresenceEvent => ({
  eventId: `e-${userId}`,
  occurredAt: '2026-01-01T00:00:01.000Z',
  serverId: 's',
  channelId,
  userId,
  name: `Nombre ${userId}`,
  avatarUrl: null,
});

describe('voicePresenceReducer', () => {
  it('snapshot: reemplaza los participantes de cada canal por los del servidor', () => {
    const before = { [CH]: [person('viejo')] };

    const after = voicePresenceReducer(before, {
      type: 'snapshot',
      ack: { channels: { [CH]: [person('a'), person('b')] }, denied: [], unavailable: [] },
    });

    expect(after[CH].map((p) => p.userId)).toEqual(['a', 'b']);
  });

  it('snapshot: quita los canales denegados y conserva los no verificables', () => {
    const before = { denegado: [person('x')], incierto: [person('y')] };

    const after = voicePresenceReducer(before, {
      type: 'snapshot',
      ack: { channels: {}, denied: ['denegado'], unavailable: ['incierto'] },
    });

    expect(after).toEqual({ incierto: [person('y')] });
  });

  it('joined: agrega al participante con nombre y se asume micrófono activo', () => {
    const after = voicePresenceReducer(initialVoicePresence, { type: 'joined', event: event('a') });

    expect(after[CH]).toHaveLength(1);
    expect(after[CH][0]).toMatchObject({ userId: 'a', name: 'Nombre a', muted: false });
  });

  it('joined es idempotente: un evento duplicado NO duplica al participante', () => {
    const once = voicePresenceReducer(initialVoicePresence, { type: 'joined', event: event('a') });
    const twice = voicePresenceReducer(once, { type: 'joined', event: event('a') });

    expect(twice).toBe(once); // misma referencia: ni siquiera re-renderiza
  });

  it('left: quita al participante; si ya no estaba, no cambia nada (idempotente)', () => {
    const state = { [CH]: [person('a'), person('b')] };

    const after = voicePresenceReducer(state, { type: 'left', event: event('a') });
    expect(after[CH].map((p) => p.userId)).toEqual(['b']);

    expect(voicePresenceReducer(after, { type: 'left', event: event('a') })).toBe(after);
    expect(voicePresenceReducer(initialVoicePresence, { type: 'left', event: event('a') })).toBe(
      initialVoicePresence,
    );
  });

  it('un delta de un canal no toca a los demás canales', () => {
    const state = { [CH]: [person('a')], otro: [person('z')] };
    const after = voicePresenceReducer(state, { type: 'left', event: event('a') });
    expect(after.otro).toBe(state.otro);
  });

  it('reset: vuelve al estado inicial', () => {
    expect(voicePresenceReducer({ [CH]: [person('a')] }, { type: 'reset' })).toEqual({});
  });
  it('streaming: marca y desmarca a quien comparte pantalla (deltas voice:stream_*)', () => {
    const before = { [CH]: [person('a'), person('b')] };

    const started = voicePresenceReducer(before, {
      type: 'streaming',
      event: event('a'),
      streaming: true,
    });
    expect(started[CH].map((p) => [p.userId, p.streaming ?? false])).toEqual([
      ['a', true],
      ['b', false],
    ]);

    const stopped = voicePresenceReducer(started, {
      type: 'streaming',
      event: event('a'),
      streaming: false,
    });
    expect(stopped[CH][0].streaming).toBe(false);
  });

  it('streaming es idempotente y no inventa participantes que no están en la lista', () => {
    const before = { [CH]: [person('a', { streaming: true })] };

    expect(
      voicePresenceReducer(before, { type: 'streaming', event: event('a'), streaming: true }),
    ).toBe(before);
    expect(
      voicePresenceReducer(before, { type: 'streaming', event: event('zz'), streaming: true }),
    ).toBe(before);
    expect(
      voicePresenceReducer(before, {
        type: 'streaming',
        event: event('a', 'otro'),
        streaming: true,
      }),
    ).toBe(before);
  });
});
