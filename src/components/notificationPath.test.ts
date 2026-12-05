import { describe, expect, it } from 'vitest';

import { notificationPath, ownershipNotificationPath } from './notificationPath';

describe('notificationPath', () => {
  it('a thread opens its parent channel with the thread and the message', () => {
    expect(
      notificationPath('s1', 't1', 'm1', {
        kind: 'thread',
        threadName: 'Plan',
        parentChannelId: 'c1',
        parentName: 'general',
      }),
    ).toBe('/servers/s1/channels/c1?thread=t1&threadMessage=m1');
  });

  it('a channel opens the channel, as always', () => {
    expect(notificationPath('s1', 'c1', 'm1', { kind: 'channel', channelName: 'general' })).toBe(
      '/servers/s1/channels/c1',
    );
  });

  it('unresolved (or an unknown thread): the id route with the message, for ServerPage', () => {
    expect(notificationPath('s1', 't1', 'm1', undefined)).toBe(
      '/servers/s1/channels/t1?threadMessage=m1',
    );
    expect(notificationPath('s1', 't1', 'm1', { kind: 'unknown-thread' })).toBe(
      '/servers/s1/channels/t1?threadMessage=m1',
    );
  });
});

describe('ownershipNotificationPath', () => {
  it('a pending request opens the transfers modal of the server; anything else, only the server', () => {
    expect(ownershipNotificationPath({ kind: 'request', status: 'PENDING', serverId: 's 1' })).toBe(
      '/servers/s%201?ownershipTransfers=open',
    );
    expect(
      ownershipNotificationPath({ kind: 'request', status: 'CANCELLED', serverId: 's1' }),
    ).toBe('/servers/s1');
    expect(
      ownershipNotificationPath({ kind: 'accepted', status: 'ACCEPTED', serverId: 's1' }),
    ).toBe('/servers/s1');
    expect(
      ownershipNotificationPath({ kind: 'rejected', status: 'REJECTED', serverId: 's1' }),
    ).toBe('/servers/s1');
  });
});
