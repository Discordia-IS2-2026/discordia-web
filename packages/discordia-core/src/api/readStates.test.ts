import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { configureDiscordia } from '../config';
import { createMemoryStorage } from '../storage';
import { AUTH_SESSION_KEY } from '../auth/authStorage';
import { apiClient } from './client';
import { readStatesApi } from './readStates';

beforeEach(() => {
  const storage = createMemoryStorage();
  storage.setItem(AUTH_SESSION_KEY, JSON.stringify({ user: { id: 'me' }, access_token: 't' }));
  configureDiscordia({
    apiUrl: 'https://example.test',
    messagingUrl: 'https://example.test',
    storage,
  });
});
afterEach(() => vi.restoreAllMocks());

it('history only sends types when asked (mobile keeps the old request)', async () => {
  const get = vi.spyOn(apiClient, 'get').mockResolvedValue({ items: [], nextCursor: null });

  await readStatesApi.history({ limit: 20 });
  await readStatesApi.history({ cursor: 'c1', types: ['mention', 'dm', 'ownership'] });

  expect(get.mock.calls[0]![0]).toBe('/read-states/history?limit=20');
  expect(get.mock.calls[1]![0]).toBe(
    '/read-states/history?cursor=c1&types=mention%2Cdm%2Cownership',
  );
});

it('reads and acks the ownership transfer notices', async () => {
  const get = vi.spyOn(apiClient, 'get').mockResolvedValue({ unreadCount: 2 });
  const post = vi.spyOn(apiClient, 'post').mockResolvedValue(undefined);

  await expect(readStatesApi.ownershipTransfers()).resolves.toEqual({ unreadCount: 2 });
  await readStatesApi.ackOwnershipTransfers();

  expect(get).toHaveBeenCalledWith(
    '/read-states/ownership-transfers',
    expect.objectContaining({ headers: expect.any(Object) }),
  );
  expect(post).toHaveBeenCalledWith(
    '/read-states/ownership-transfers/ack',
    undefined,
    expect.objectContaining({ headers: expect.any(Object) }),
  );
});
