import { afterEach, expect, it, vi } from 'vitest';
import { serversApi, storeSession, removeStoredSession } from '@discordia/core';
import { channelPermissionsSnapshot } from './channelPermissionsFixtures';

afterEach(() => {
  vi.unstubAllGlobals();
  removeStoredSession();
});
it('uses authenticated versioned aggregate GET and one batch PUT without extra fields', async () => {
  storeSession({
    user: { id: 'actor', name: 'Actor', email: 'a@test', role: 'user', created_at: '' },
    access_token: 'access',
    refresh_token: 'refresh',
    expires_in: 3600,
  });
  const snapshot = channelPermissionsSnapshot('channel/id');
  const fetch = vi
    .fn()
    .mockResolvedValue(
      new Response(JSON.stringify(snapshot), { headers: { 'Content-Type': 'application/json' } }),
    );
  vi.stubGlobal('fetch', fetch);
  const controller = new AbortController();
  expect(
    await serversApi.getChannelPermissions('server/id', 'channel/id', controller.signal),
  ).toEqual(snapshot);
  expect(fetch.mock.calls[0][0]).toBe(
    'http://localhost:3000/servers/server%2Fid/channels/channel%2Fid/permissions',
  );
  expect(fetch.mock.calls[0][1].headers.get('Authorization')).toBe('Bearer access');
  expect(fetch.mock.calls[0][1].signal).toBe(controller.signal);
  fetch.mockResolvedValueOnce(
    new Response(JSON.stringify({ ...snapshot, version: 6 }), {
      headers: { 'Content-Type': 'application/json' },
    }),
  );
  const input = { expectedVersion: 5, changes: [{ roleId: 'role-0', reset: true as const }] };
  expect((await serversApi.batchChannelPermissions('server/id', 'channel/id', input)).version).toBe(
    6,
  );
  expect(fetch.mock.calls[1][0]).toMatch(/\/permissions\/batch$/);
  expect(fetch.mock.calls[1][1].method).toBe('PUT');
  expect(JSON.parse(fetch.mock.calls[1][1].body)).toEqual(input);
});
