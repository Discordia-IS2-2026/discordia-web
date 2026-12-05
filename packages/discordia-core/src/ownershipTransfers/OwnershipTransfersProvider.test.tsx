import { act, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PropsWithChildren } from 'react';

import { AuthContext } from '../auth/AuthContext';
import { removeStoredSession, storeSession } from '../auth/authStorage';
import { UnreadProvider } from '../realtime/UnreadProvider';
import type { NotificationsSocket } from '../realtime/notificationsSocket';
import type { AuthContextValue, RegisteredUser } from '../types/auth';
import type {
  OwnershipTransferStatus,
  OwnershipTransferUpdatedEvent,
  UserOwnershipTransfer,
} from '../types/ownershipTransfer';
import { OwnershipTransfersProvider, useOwnershipTransfers } from './OwnershipTransfersProvider';
import type {
  OwnershipTransfersContextValue,
  OwnershipTransfersProviderProps,
} from './OwnershipTransfersProvider';

// Avisos de transferencia de propiedad: la corona cuenta las solicitudes entrantes
// pendientes (GET /ownership-transfers/me) y la campana usa los no leídos de
// discordia-notifications.

const me: RegisteredUser = {
  id: 'me',
  name: 'Me',
  email: 'me@discordia.test',
  role: 'user',
  created_at: '2026-01-01T00:00:00.000Z',
};

const transfer = (
  id: string,
  partial: Partial<UserOwnershipTransfer> = {},
): UserOwnershipTransfer => ({
  id,
  serverId: `server-${id}`,
  fromOwnerId: 'owner',
  toUserId: 'me',
  status: 'PENDING',
  createdAt: '2026-12-01T12:00:00.000Z',
  resolvedAt: null,
  serverName: `Server ${id}`,
  serverIconUrl: null,
  ...partial,
});

const updated = (
  status: OwnershipTransferStatus,
  unreadCount: number,
): OwnershipTransferUpdatedEvent => ({
  transferId: 't1',
  serverId: 'server-t1',
  status,
  reason: status === 'CANCELLED' ? 'RECIPIENT_KICKED' : null,
  unreadCount,
});

class FakeSocket {
  handlers = new Map<string, Set<(...args: unknown[]) => void>>();
  active = true;
  on(event: string, handler: (...args: unknown[]) => void) {
    if (!this.handlers.has(event)) this.handlers.set(event, new Set());
    this.handlers.get(event)!.add(handler);
    return this;
  }
  off(event: string, handler: (...args: unknown[]) => void) {
    this.handlers.get(event)?.delete(handler);
    return this;
  }
  connect() {
    return this;
  }
  disconnect() {
    this.active = false;
    return this;
  }
  emit(event: string, payload?: unknown) {
    act(() => {
      this.handlers.get(event)?.forEach((handler) => handler(payload));
    });
  }
}

const authValue = (): AuthContextValue => ({
  user: me,
  accessToken: 'token-1',
  isAuthenticated: true,
  login: vi.fn(),
  logout: vi.fn(),
  updateUser: vi.fn(),
});

type TransfersApi = NonNullable<OwnershipTransfersProviderProps['api']>;
type ReadStates = NonNullable<OwnershipTransfersProviderProps['readStates']>;

let ctx: OwnershipTransfersContextValue;
function Probe() {
  ctx = useOwnershipTransfers();
  return (
    <div>
      <span data-testid="loading">{String(ctx.loading)}</span>
      <span data-testid="pending">{ctx.pendingCount}</span>
      <span data-testid="unread">{ctx.unreadCount}</span>
      <span data-testid="transfers">{ctx.transfers.map((t) => t.id).join(',')}</span>
    </div>
  );
}

interface SetupOptions {
  lists?: UserOwnershipTransfer[][];
  unread?: number[];
  isServerSuspended?: (serverId: string) => boolean;
  ackFails?: boolean;
}

function setup({ lists = [[]], unread = [0], isServerSuspended, ackFails }: SetupOptions = {}) {
  const sockets: FakeSocket[] = [];
  const createSocket = vi.fn(() => {
    const socket = new FakeSocket();
    sockets.push(socket);
    return socket as unknown as NotificationsSocket;
  });
  const unreadApi = {
    list: vi.fn(async () => ({ servers: [] })),
    ack: vi.fn(async () => undefined),
    ackAll: vi.fn(async () => undefined),
    ackDirect: vi.fn(async () => undefined),
  };
  let lastList: UserOwnershipTransfer[] = [];
  let lastUnread = 0;
  const api = {
    listMine: vi.fn<TransfersApi['listMine']>(async () => {
      lastList = lists.shift() ?? lastList;
      return { data: lastList };
    }),
  } satisfies TransfersApi;
  const readStates = {
    ownershipTransfers: vi.fn<ReadStates['ownershipTransfers']>(async () => {
      lastUnread = unread.shift() ?? lastUnread;
      return { unreadCount: lastUnread };
    }),
    ackOwnershipTransfers: vi.fn<ReadStates['ackOwnershipTransfers']>(async () => {
      if (ackFails) throw new Error('boom');
    }),
  } satisfies ReadStates;
  const Wrapper = ({ children }: PropsWithChildren) => (
    <AuthContext.Provider value={authValue()}>
      <UnreadProvider api={unreadApi} createSocket={createSocket} isVisible={() => true}>
        <OwnershipTransfersProvider
          api={api}
          readStates={readStates}
          isServerSuspended={isServerSuspended}
        >
          {children}
        </OwnershipTransfersProvider>
      </UnreadProvider>
    </AuthContext.Provider>
  );
  render(<Probe />, { wrapper: Wrapper });
  return { sockets, api, readStates };
}

const text = (id: string) => screen.getByTestId(id).textContent;

describe('OwnershipTransfersProvider', () => {
  beforeEach(() => {
    storeSession({ user: me, access_token: 'token-1', refresh_token: 'r', expires_in: 3600 });
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  });
  afterEach(() => {
    removeStoredSession();
    vi.restoreAllMocks();
  });

  it('counts only pending incoming requests of servers that are not suspended', async () => {
    setup({
      lists: [
        [
          transfer('t1'),
          transfer('t2', { toUserId: 'ME' }),
          // Saliente: la pedí yo, no cuenta en la corona.
          transfer('t3', { fromOwnerId: 'me', toUserId: 'beto' }),
          // Servidor suspendido.
          transfer('t4', { serverId: 'suspended' }),
        ],
      ],
      unread: [3],
      isServerSuspended: (serverId) => serverId === 'suspended',
    });

    await waitFor(() => expect(text('loading')).toBe('false'));
    expect(text('transfers')).toBe('t1,t2,t3,t4');
    expect(text('pending')).toBe('2');
    await waitFor(() => expect(text('unread')).toBe('3'));
  });

  it('reloads on ownership_transfer.updated, takes its unread count and notifies listeners', async () => {
    const { sockets, api } = setup({ lists: [[transfer('t1')], []] });
    await waitFor(() => expect(text('pending')).toBe('1'));
    const received: OwnershipTransferUpdatedEvent[] = [];
    act(() => {
      ctx.onUpdated((event) => received.push(event));
    });
    const calls = api.listMine.mock.calls.length;

    sockets[0]!.emit('ownership_transfer.updated', updated('CANCELLED', 2));

    expect(text('unread')).toBe('2');
    expect(received).toEqual([updated('CANCELLED', 2)]);
    await waitFor(() => expect(api.listMine).toHaveBeenCalledTimes(calls + 1));
    await waitFor(() => expect(text('pending')).toBe('0'));
  });

  it('ignores malformed socket events', async () => {
    const { sockets, api } = setup();
    await waitFor(() => expect(text('loading')).toBe('false'));
    const calls = api.listMine.mock.calls.length;

    sockets[0]!.emit('ownership_transfer.updated', { transferId: 't1', status: 'PENDING' });
    sockets[0]!.emit('ownership_transfer.updated', { ...updated('ACCEPTED', -1) });
    sockets[0]!.emit('ownership_transfer.read_state', { unreadCount: 'x' });

    expect(api.listMine).toHaveBeenCalledTimes(calls);
    expect(text('unread')).toBe('0');
  });

  it('reloads the list and the unread count when the socket (re)connects', async () => {
    const { sockets, api, readStates } = setup({ lists: [[], [transfer('t1')]], unread: [0, 1] });
    await waitFor(() => expect(text('loading')).toBe('false'));

    sockets[0]!.emit('connect');

    await waitFor(() => expect(text('pending')).toBe('1'));
    await waitFor(() => expect(text('unread')).toBe('1'));
    expect(api.listMine).toHaveBeenCalledTimes(2);
    expect(readStates.ownershipTransfers).toHaveBeenCalledTimes(2);
  });

  it('follows ownership_transfer.read_state and the ack-all of read_state.updated', async () => {
    const { sockets } = setup({ unread: [4] });
    await waitFor(() => expect(text('unread')).toBe('4'));

    sockets[0]!.emit('ownership_transfer.read_state', { unreadCount: 1 });
    expect(text('unread')).toBe('1');

    sockets[0]!.emit('read_state.updated', { readAllAt: '2026-12-05T10:00:00.000Z' });
    expect(text('unread')).toBe('0');
  });

  it('markRead clears the dot right away and acks', async () => {
    const { readStates } = setup({ unread: [2] });
    await waitFor(() => expect(text('unread')).toBe('2'));

    await act(async () => {
      await ctx.markRead();
    });

    expect(text('unread')).toBe('0');
    expect(readStates.ackOwnershipTransfers).toHaveBeenCalledTimes(1);
  });

  it('markRead never throws and restores the real count when the ack fails', async () => {
    const { readStates } = setup({ unread: [2, 2], ackFails: true });
    await waitFor(() => expect(text('unread')).toBe('2'));

    await act(async () => {
      await ctx.markRead();
    });

    expect(readStates.ackOwnershipTransfers).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(text('unread')).toBe('2'));
  });

  it('has no transfers nor dot when the endpoints fail', async () => {
    const api = { listMine: vi.fn(async () => Promise.reject(new Error('down'))) };
    const readStates = {
      ownershipTransfers: vi.fn(async () => Promise.reject(new Error('down'))),
      ackOwnershipTransfers: vi.fn(async () => undefined),
    };
    render(
      <AuthContext.Provider value={authValue()}>
        <OwnershipTransfersProvider api={api} readStates={readStates}>
          <Probe />
        </OwnershipTransfersProvider>
      </AuthContext.Provider>,
    );

    await waitFor(() => expect(text('loading')).toBe('false'));
    expect(ctx.loadError).toBe(true);
    expect(text('pending')).toBe('0');
    expect(text('unread')).toBe('0');
  });
});
