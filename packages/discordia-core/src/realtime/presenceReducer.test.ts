import { describe, expect, it } from 'vitest';

import { initialUserPresence, userPresenceReducer } from './presenceReducer';

describe('userPresenceReducer', () => {
  it('el snapshot marca los usuarios pedidos', () => {
    const state = userPresenceReducer(initialUserPresence, {
      type: 'snapshot',
      ack: { users: { a: 'online', b: 'offline' } },
    });
    expect(state).toEqual({ a: 'online', b: 'offline' });
  });

  it('un delta cambia solo ese usuario', () => {
    const start = { a: 'offline' as const, b: 'online' as const };
    const state = userPresenceReducer(start, {
      type: 'changed',
      event: { userId: 'a', status: 'online', occurredAt: '2026-10-25T12:00:00.000Z' },
    });
    expect(state).toEqual({ a: 'online', b: 'online' });
  });

  it('un delta repetido o ya aplicado devuelve el mismo objeto (sin re-render)', () => {
    const start = { a: 'online' as const };
    const event = { userId: 'a', status: 'online' as const, occurredAt: '2026-10-25T12:00:00.000Z' };
    expect(userPresenceReducer(start, { type: 'changed', event })).toBe(start);
  });

  it('un snapshot idéntico al estado actual devuelve el mismo objeto', () => {
    const start = { a: 'online' as const, b: 'offline' as const };
    expect(userPresenceReducer(start, { type: 'snapshot', ack: { users: { a: 'online', b: 'offline' } } })).toBe(start);
  });

  it('forget quita los usuarios olvidados y no toca el resto', () => {
    const state = userPresenceReducer({ a: 'online', b: 'online' }, { type: 'forget', userIds: ['a'] });
    expect(state).toEqual({ b: 'online' });
  });

  it('forget de usuarios desconocidos devuelve el mismo objeto', () => {
    const start = { a: 'online' as const };
    expect(userPresenceReducer(start, { type: 'forget', userIds: ['zzz'] })).toBe(start);
  });

  it('reset vacía todo', () => {
    expect(userPresenceReducer({ a: 'online' }, { type: 'reset' })).toEqual({});
  });
});
