import { describe, expect, it } from 'vitest';

import { applyServerUpdate, serverUpdateFrom } from './serverUpdates';
import type { ServerUpdatedEvent } from '../types/membershipEvents';
import type { ServerSummary } from '../types/server';

const servers: ServerSummary[] = [
  { id: 's1', name: 'First', iconUrl: 'icon-1.png', ownerId: 'u1', status: 'active' },
  { id: 's2', name: 'Second', iconUrl: null, bannerUrl: null, ownerId: 'u2' },
];

const update = (overrides: Partial<ServerUpdatedEvent> = {}): ServerUpdatedEvent => ({
  serverId: 's1',
  name: 'Renamed',
  iconUrl: null,
  bannerUrl: 'banner.webp',
  updatedAt: '2026-10-29T15:00:00.000Z',
  ...overrides,
});

describe('applyServerUpdate', () => {
  it('applies the snapshot to that server only and keeps the rest of its fields', () => {
    const next = applyServerUpdate(servers, update());
    expect(next).toEqual([
      {
        id: 's1',
        name: 'Renamed',
        iconUrl: null,
        bannerUrl: 'banner.webp',
        ownerId: 'u1',
        status: 'active',
        updatedAt: '2026-10-29T15:00:00.000Z',
      },
      servers[1],
    ]);
    expect(next[1]).toBe(servers[1]);
    expect(servers[0]!.name).toBe('First');
  });

  it('ignores an update that is not newer than the known one', () => {
    const current = applyServerUpdate(servers, update());
    for (const updatedAt of ['2026-10-29T14:59:59.999Z', '2026-10-29T15:00:00.000Z']) {
      expect(applyServerUpdate(current, update({ name: 'Stale', updatedAt }))).toBe(current);
    }
    expect(
      applyServerUpdate(
        current,
        update({ name: 'Later', updatedAt: '2026-10-29T15:00:01.000Z' }),
      )[0]?.name,
    ).toBe('Later');
  });

  it('returns the same list for a server that is not in it or a broken timestamp', () => {
    expect(applyServerUpdate(servers, update({ serverId: 's3' }))).toBe(servers);
    const current = applyServerUpdate(servers, update());
    expect(applyServerUpdate(current, update({ updatedAt: 'not a date' }))).toBe(current);
  });

  it('accepts the PATCH response through serverUpdateFrom, and its echo is ignored', () => {
    const saved = {
      ...servers[1]!,
      name: 'Saved',
      bannerUrl: 'new-banner.png',
      createdAt: '2026-09-01T00:00:00.000Z',
      updatedAt: '2026-10-29T16:00:00.000Z',
    };
    const next = applyServerUpdate(servers, serverUpdateFrom(saved));
    expect(next[1]).toMatchObject({ name: 'Saved', bannerUrl: 'new-banner.png' });
    // El mismo cambio llega después por el socket: no hace nada.
    expect(applyServerUpdate(next, serverUpdateFrom(saved))).toBe(next);
    expect(serverUpdateFrom({ ...saved, bannerUrl: undefined }).bannerUrl).toBeNull();
  });
});
