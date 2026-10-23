import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  configureDiscordia,
  getDiscordiaConfig,
  removeStoredSession,
  serversApi,
  storeSession,
  subscribeChannelAccessChanges,
} from '@discordia/core';

const user = { id: 'actor', name: 'Usuario', email: '', role: 'user' as const, created_at: '' };
const channel = {
  id: 'channel',
  serverId: 'server',
  name: 'general',
  type: 'TEXT',
  topic: null,
  categoryId: null,
  position: 0,
  createdAt: '',
};
const response = (body: unknown) =>
  new Response(JSON.stringify(body), { headers: { 'content-type': 'application/json' } });

beforeEach(() => {
  configureDiscordia({ ...getDiscordiaConfig(), apiUrl: 'https://gateway.test' });
  storeSession({
    user,
    access_token: 'test-access',
    refresh_token: 'test-refresh',
    expires_in: 3600,
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
  removeStoredSession();
});

describe('visible-channel contract', () => {
  it('keeps the array, navigation fields and effective permissions; requests no-store', async () => {
    const row = {
      ...channel,
      effectivePermissions: ['VIEW_CHANNEL', 'SEND_MESSAGES', 'SEND_MESSAGES'],
    };
    const fetch = vi.fn().mockResolvedValue(response([row]));
    vi.stubGlobal('fetch', fetch);
    expect(await serversApi.listChannels('server')).toEqual([
      { ...row, effectivePermissions: ['VIEW_CHANNEL', 'SEND_MESSAGES'] },
    ]);
    expect(fetch).toHaveBeenCalledWith(
      'https://gateway.test/servers/server/channels',
      expect.objectContaining({ cache: 'no-store' }),
    );
  });

  it.each([[undefined], [null], ['SEND_MESSAGES'], [['SEND_MESSAGES', 42]]])(
    'fails closed for invalid/missing effectivePermissions: %j',
    async (effectivePermissions) => {
      vi.stubGlobal(
        'fetch',
        vi.fn().mockResolvedValue(response([{ ...channel, allowed: true, effectivePermissions }])),
      );
      const rows = await serversApi.listChannels('server');
      expect(rows[0].effectivePermissions).toEqual([]);
    },
  );

  it('rejects a foreign-server or malformed snapshot instead of presenting an empty successful list', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(response([{ ...channel, serverId: 'other' }])),
    );
    await expect(serversApi.listChannels('server')).rejects.toThrow(
      'La respuesta de canales no es válida.',
    );
  });

  it('notifies only the current actor/server after a successful permission mutation', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(response({ serverId: 'server', permissions: [] })),
    );
    const same = vi.fn(),
      foreignServer = vi.fn(),
      foreignActor = vi.fn();
    const stop = [
      subscribeChannelAccessChanges('server', user.id, same),
      subscribeChannelAccessChanges('other', user.id, foreignServer),
      subscribeChannelAccessChanges('server', 'other-actor', foreignActor),
    ];
    try {
      await serversApi.updateDefaultPermissions('server', ['VIEW_CHANNEL']);
      expect(same).toHaveBeenCalledTimes(1);
      expect(foreignServer).not.toHaveBeenCalled();
      expect(foreignActor).not.toHaveBeenCalled();
    } finally {
      stop.forEach((unsubscribe) => unsubscribe());
    }
  });

  it('does not notify the new account when an old-account write completes late', async () => {
    let resolve!: (value: Response) => void;
    vi.stubGlobal(
      'fetch',
      vi.fn().mockReturnValue(
        new Promise((done) => {
          resolve = done;
        }),
      ),
    );
    const listener = vi.fn();
    const stop = subscribeChannelAccessChanges('server', user.id, listener);
    try {
      const operation = serversApi.updateDefaultPermissions('server', ['VIEW_CHANNEL']);
      storeSession({
        user: { ...user, id: 'new-actor' },
        access_token: 'new-access',
        refresh_token: 'new-refresh',
        expires_in: 3600,
      });
      resolve(response({ serverId: 'server', permissions: ['VIEW_CHANNEL'] }));
      await operation;
      expect(listener).not.toHaveBeenCalled();
    } finally {
      stop();
    }
  });
});
