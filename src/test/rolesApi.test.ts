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
  const fetch = vi.fn().mockImplementation(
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
      vi.fn().mockResolvedValue(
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

it('member role APIs use membershipId, encoded paths, bodyless writes and accept 204', async () => {
  const context = { serverId: 'server/a', membershipId: 'membership/b', roles: [] };
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(
      new Response(JSON.stringify(context), { headers: { 'content-type': 'application/json' } }),
    )
    .mockResolvedValueOnce(new Response(null, { status: 204 }))
    .mockResolvedValueOnce(new Response(null, { status: 204 }));
  vi.stubGlobal('fetch', fetch);
  const controller = new AbortController();
  await expect(
    serversApi.getMemberRoles('server/a', 'membership/b', controller.signal),
  ).resolves.toEqual(context);
  await expect(
    serversApi.assignMemberRole('server/a', 'membership/b', 'role/c', controller.signal),
  ).resolves.toBeUndefined();
  await expect(
    serversApi.removeMemberRole('server/a', 'membership/b', 'role/c', controller.signal),
  ).resolves.toBeUndefined();
  expect(fetch.mock.calls.map(([url]) => url)).toEqual([
    'https://gateway.example/servers/server%2Fa/members/membership%2Fb/roles',
    'https://gateway.example/servers/server%2Fa/members/membership%2Fb/roles/role%2Fc',
    'https://gateway.example/servers/server%2Fa/members/membership%2Fb/roles/role%2Fc',
  ]);
  expect(fetch.mock.calls.map(([, options]) => options.method)).toEqual(['GET', 'PUT', 'DELETE']);
  for (const [, options] of fetch.mock.calls) {
    expect(options.body).toBeUndefined();
    expect(options.signal).toBe(controller.signal);
    expect(new Headers(options.headers).get('authorization')).toBe('Bearer access');
  }
});

it('reorders using a complete ordered roleIds body and reads the data envelope', async () => {
  const response = { data: [serverRole()] };
  const fetch = vi
    .fn()
    .mockResolvedValue(
      new Response(JSON.stringify(response), { headers: { 'content-type': 'application/json' } }),
    );
  vi.stubGlobal('fetch', fetch);
  await expect(serversApi.reorderRoles('server/a', ['highest', 'lowest'])).resolves.toEqual(
    response,
  );
  expect(fetch).toHaveBeenCalledWith(
    'https://gateway.example/servers/server%2Fa/roles/order',
    expect.objectContaining({
      method: 'PUT',
      body: JSON.stringify({ roleIds: ['highest', 'lowest'] }),
    }),
  );
  expect(new Headers(fetch.mock.calls[0][1].headers).get('authorization')).toBe('Bearer access');
});

it('default role, role deletion and direct members use the exact encoded contracts', async () => {
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(
      new Response(JSON.stringify({ serverId: 'server/a', defaultRoleId: 'role/b' }), {
        headers: { 'content-type': 'application/json' },
      }),
    )
    .mockResolvedValueOnce(
      new Response(JSON.stringify({ serverId: 'server/a', defaultRoleId: null }), {
        headers: { 'content-type': 'application/json' },
      }),
    )
    .mockResolvedValueOnce(
      new Response(JSON.stringify({ data: [], nextCursor: null, total: 4 }), {
        headers: { 'content-type': 'application/json' },
      }),
    )
    .mockResolvedValueOnce(new Response(null, { status: 204 }));
  vi.stubGlobal('fetch', fetch);
  const controller = new AbortController();
  await serversApi.setDefaultRole('server/a', 'role/b', controller.signal);
  await serversApi.setDefaultRole('server/a', null, controller.signal);
  expect(
    await serversApi.listRoleMembers('server/a', 'role/b', 'next/cursor', controller.signal, 1),
  ).toEqual({ data: [], nextCursor: null, total: 4 });
  await expect(
    serversApi.deleteRole('server/a', 'role/b', controller.signal),
  ).resolves.toBeUndefined();
  expect(fetch.mock.calls.map(([url]) => url)).toEqual([
    'https://gateway.example/servers/server%2Fa/default-role',
    'https://gateway.example/servers/server%2Fa/default-role',
    'https://gateway.example/servers/server%2Fa/roles/role%2Fb/members?limit=1&cursor=next%2Fcursor',
    'https://gateway.example/servers/server%2Fa/roles/role%2Fb',
  ]);
  expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual({ roleId: 'role/b' });
  expect(JSON.parse(fetch.mock.calls[1][1].body)).toEqual({ roleId: null });
  expect(fetch.mock.calls[3][1].body).toBeUndefined();
  for (const [, options] of fetch.mock.calls) {
    expect(options.signal).toBe(controller.signal);
    expect(new Headers(options.headers).get('authorization')).toBe('Bearer access');
  }
});
