import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  configureDiscordia,
  createMemoryStorage,
  messagesApi,
  storeSession,
} from '@discordia/core';

beforeEach(() => {
  configureDiscordia({
    apiUrl: 'https://gateway.example',
    messagingUrl: 'https://messaging.example',
    storage: createMemoryStorage(),
  });
  storeSession({
    user: { id: 'user', name: 'Ana', email: 'ana@example.com', role: 'user', created_at: '' },
    access_token: 'access-token',
    refresh_token: 'refresh-token',
    expires_in: 3600,
  });
});
afterEach(() => vi.unstubAllGlobals());

describe('message search API client', () => {
  it('routes via Gateway, encodes literal text and passes identity and cancellation', async () => {
    const fetch = vi
      .fn()
      .mockResolvedValue(
        new Response(JSON.stringify({ items: [], nextCursor: null }), {
          headers: { 'content-type': 'application/json' },
        }),
      );
    vi.stubGlobal('fetch', fetch);
    const controller = new AbortController();
    await messagesApi.search(
      'server',
      { q: '  entrega & 100% +  ', authorId: 'author', cursor: 'opaque', limit: 10 },
      controller.signal,
    );
    const [url, options] = fetch.mock.calls[0]!;
    const parsed = new URL(url);
    expect(parsed.origin).toBe('https://gateway.example');
    expect(parsed.pathname).toBe('/messages/search');
    expect(Object.fromEntries(parsed.searchParams)).toEqual({
      serverId: 'server',
      q: 'entrega & 100% +',
      authorId: 'author',
      cursor: 'opaque',
      limit: '10',
    });
    expect(new Headers(options.headers).get('authorization')).toBe('Bearer access-token');
    expect(options.signal).toBe(controller.signal);
  });
  it('preserves access failures as errors instead of returning an empty result', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValue(
          new Response(JSON.stringify({ error: { code: 'forbidden', message: 'No access' } }), {
            status: 403,
            headers: { 'content-type': 'application/json' },
          }),
        ),
    );
    await expect(messagesApi.search('server', { authorId: 'author' })).rejects.toMatchObject({
      status: 403,
    });
  });
});
