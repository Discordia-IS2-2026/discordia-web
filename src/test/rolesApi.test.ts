import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { configureDiscordia, createMemoryStorage, serversApi, storeSession } from '@discordia/core';
import { managementContext, serverRole } from './roleFixtures';

beforeEach(() => {
  configureDiscordia({
    apiUrl: 'https://gateway.example',
    messagingUrl: 'https://messaging.example',
    storage: createMemoryStorage(),
  });
  storeSession({
    user: { id: 'user', name: 'Ana', email: 'ana@example.com', role: 'user', created_at: '' },
    access_token: 'access',
    refresh_token: 'refresh',
    expires_in: 3600,
  });
});
afterEach(() => vi.unstubAllGlobals());

it('role APIs use Gateway, Bearer identity, exact bodies, encoding and abortable reads', async () => {
  const responses = [managementContext(), serverRole(), serverRole()];
  const fetch = vi
    .fn()
    .mockImplementation(
      async () =>
        new Response(JSON.stringify(responses.shift()), {
          headers: { 'content-type': 'application/json' },
        }),
    );
  vi.stubGlobal('fetch', fetch);
  const controller = new AbortController();
  await serversApi.getRoleManagementContext('server/a', controller.signal);
  await serversApi.createRole('server/a', 'Moderadores');
  await serversApi.updateRolePermissions('server/a', 'role/b', ['VIEW_CHANNEL']);
  expect(fetch.mock.calls.map(([url]) => url)).toEqual([
    'https://gateway.example/servers/server%2Fa/roles/management-context',
    'https://gateway.example/servers/server%2Fa/roles',
    'https://gateway.example/servers/server%2Fa/roles/role%2Fb/permissions',
  ]);
  expect(fetch.mock.calls.map(([, options]) => options.method)).toEqual(['GET', 'POST', 'PUT']);
  expect(fetch.mock.calls[0][1].signal).toBe(controller.signal);
  expect(JSON.parse(fetch.mock.calls[1][1].body)).toEqual({ name: 'Moderadores' });
  expect(JSON.parse(fetch.mock.calls[2][1].body)).toEqual({ permissions: ['VIEW_CHANNEL'] });
  for (const [, options] of fetch.mock.calls)
    expect(new Headers(options.headers).get('authorization')).toBe('Bearer access');
});

it.each([400, 403, 404, 500])(
  'preserves Problem Details for HTTP %s without converting it into an empty list',
  async (status) => {
    const problem = {
      type: 'about:blank',
      title: 'Error',
      status,
      detail: 'controlled detail',
      instance: '/servers/a/roles',
    };
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValue(
          new Response(JSON.stringify(problem), {
            status,
            headers: { 'content-type': 'application/problem+json' },
          }),
        ),
    );
    await expect(serversApi.createRole('a', 'Role')).rejects.toMatchObject({
      status,
      body: problem,
    });
  },
);
