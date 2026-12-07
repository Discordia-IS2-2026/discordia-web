import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { configureDiscordia } from '../config';
import { createMemoryStorage } from '../storage';
import { storeSession } from '../auth/authStorage';
import { serversApi } from './servers';

beforeEach(() => {
  configureDiscordia({
    apiUrl: 'http://example.test',
    messagingUrl: 'http://example.test',
    storage: createMemoryStorage(),
  });
  storeSession({
    user: {
      id: 'owner',
      name: 'Nicolás',
      email: 'nicolas@example.com',
      role: 'user',
      created_at: '2026-11-27T12:00:00Z',
    },
    access_token: 'access',
    refresh_token: 'refresh',
    expires_in: 3600,
  });
  vi.stubGlobal(
    'fetch',
    vi
      .fn()
      .mockImplementation(
        async () =>
          new Response(JSON.stringify({ data: [], nextCursor: null }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          }),
      ),
  );
});
afterEach(() => vi.unstubAllGlobals());

it('sends all filters, cursor and cancellation signal through the authenticated audit endpoint', async () => {
  const controller = new AbortController();
  await serversApi.listAuditLog('server', 'cursor', controller.signal, {
    action: 'SERVER_BANNED',
    actorId: 'none',
    userId: 'target',
    order: 'asc',
  });
  const [url, options] = vi.mocked(fetch).mock.calls[0];
  expect(Object.fromEntries(new URL(String(url)).searchParams)).toEqual({
    limit: '50',
    cursor: 'cursor',
    action: 'SERVER_BANNED',
    actorId: 'none',
    userId: 'target',
    order: 'asc',
  });
  expect(new Headers(options?.headers).get('Authorization')).toBe('Bearer access');
  expect(options?.signal).toBe(controller.signal);
  expect(options?.cache).toBe('no-store');
});

it('omits empty filters and fetches participants independently of the visible page', async () => {
  await serversApi.listAuditLog('server', undefined, undefined, {
    action: '',
    actorId: '',
    userId: '',
  });
  expect(
    Object.fromEntries(new URL(String(vi.mocked(fetch).mock.calls[0][0])).searchParams),
  ).toEqual({ limit: '50' });
  await serversApi.getAuditLogParticipants('server');
  expect(String(vi.mocked(fetch).mock.calls[1][0])).toBe(
    'http://example.test/servers/server/audit-log/participants',
  );
});
