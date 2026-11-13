import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { configureDiscordia } from '../config';
import { createMemoryStorage } from '../storage';
import { serversApi } from './servers';

beforeEach(() => {
  configureDiscordia({
    apiUrl: 'https://example.test',
    messagingUrl: 'https://example.test',
    storage: createMemoryStorage(),
  });
  vi.stubGlobal('fetch', vi.fn());
});

afterEach(() => vi.unstubAllGlobals());

it.each(['getActivityMetrics', 'getMemberGrowth'] as const)(
  '%s rejects asynchronously when the session is missing',
  async (method) => {
    await expect(serversApi[method]('server', '7d')).rejects.toMatchObject({ status: 401 });
    expect(fetch).not.toHaveBeenCalled();
  },
);
