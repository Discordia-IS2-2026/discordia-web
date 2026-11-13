import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { configureDiscordia } from '../config';
import { createMemoryStorage } from '../storage';
import { serversApi } from './servers';
import { apiClient } from './client';
import { subscribeChannelAccessChanges } from '../servers/channelAccessChanges';
import { serverCacheScope } from '../servers/serverCacheScope';
import { AUTH_SESSION_KEY } from '../auth/authStorage';

beforeEach(() => {
  const storage = createMemoryStorage();
  storage.setItem(
    AUTH_SESSION_KEY,
    JSON.stringify({ user: { id: 'actor' }, access_token: 'test-token' }),
  );
  configureDiscordia({
    apiUrl: 'https://example.test',
    messagingUrl: 'https://example.test',
    storage,
  });
});
afterEach(() => vi.restoreAllMocks());

it('uses the membership ID, propagates 204 and refreshes channel access only after success', async () => {
  const remove = vi.spyOn(apiClient, 'delete').mockResolvedValue(undefined);
  const refresh = vi.fn();
  const unsubscribe = subscribeChannelAccessChanges('server', serverCacheScope(), refresh);
  try {
    await expect(serversApi.kickMember('server', 'membership')).resolves.toBeUndefined();
    expect(remove).toHaveBeenCalledWith(
      '/servers/server/members/membership',
      expect.objectContaining({ headers: expect.any(Object) }),
    );
    expect(refresh).toHaveBeenCalledOnce();
    remove.mockRejectedValueOnce(new Error('network'));
    await expect(serversApi.kickMember('server', 'membership')).rejects.toThrow('network');
    expect(refresh).toHaveBeenCalledOnce();
  } finally {
    unsubscribe();
  }
});
