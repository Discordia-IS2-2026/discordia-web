import { describe, expect, it } from 'vitest';

import type { Category, Channel } from '../types/server';
import { defaultServerChannel } from './defaultChannel';

const channel = (id: string, name: string, overrides: Partial<Channel> = {}): Channel => ({
  id,
  serverId: 'server',
  name,
  type: 'TEXT',
  topic: null,
  categoryId: null,
  position: 0,
  createdAt: '2026-11-01T00:00:00.000Z',
  ...overrides,
});

const category = (id: string, position: number): Category => ({
  id,
  serverId: 'server',
  name: id,
  position,
  createdAt: '2026-11-01T00:00:00.000Z',
});

describe('defaultServerChannel', () => {
  it('prefers #general wherever it is in the list', () => {
    const channels = [
      channel('a', 'anuncios'),
      channel('g', 'General', { categoryId: 'cat', position: 3 }),
    ];
    expect(defaultServerChannel(channels, [category('cat', 0)])?.id).toBe('g');
  });

  it('falls back to the first text channel in sidebar order', () => {
    const channels = [
      channel('voice', 'Sala', { type: 'VOICE' }),
      channel('second-cat', 'memes', { categoryId: 'b' }),
      channel('first-cat', 'reglas', { categoryId: 'a', position: 1 }),
    ];
    expect(defaultServerChannel(channels, [category('b', 1), category('a', 0)])?.id).toBe(
      'first-cat',
    );
  });

  it('puts uncategorized channels first and returns undefined without text channels', () => {
    const channels = [
      channel('cat', 'charla', { categoryId: 'a' }),
      channel('loose', 'suelto', { position: 5 }),
    ];
    expect(defaultServerChannel(channels, [category('a', 0)])?.id).toBe('loose');
    expect(defaultServerChannel([channel('v', 'Sala', { type: 'VOICE' })], [])).toBeUndefined();
  });
});
