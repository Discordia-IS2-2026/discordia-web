import { describe, expect, it } from 'vitest';

import { resolveNotificationLevel } from './resolveNotificationLevel';
import type { NotificationLevel, NotificationSettingInput } from '../types/notificationSettings';

const levels: (NotificationLevel | null)[] = [null, 'all', 'mentions', 'none'];
const scopes: (NotificationSettingInput | undefined)[] = [
  undefined,
  ...levels.flatMap((level) => [false, true].map((muted) => ({ level, muted }))),
];

describe('resolveNotificationLevel', () => {
  it('defaults to mentions', () => {
    expect(resolveNotificationLevel({})).toEqual({
      level: 'mentions',
      muted: false,
      source: 'default',
    });
  });

  it('follows the backend rules for every combination of server and channel', () => {
    for (const server of scopes) {
      for (const channel of scopes) {
        const expected = server?.muted
          ? { level: 'none', muted: true, source: 'server' }
          : channel?.muted
            ? { level: 'none', muted: true, source: 'channel' }
            : channel?.level
              ? { level: channel.level, muted: false, source: 'channel' }
              : server?.level
                ? { level: server.level, muted: false, source: 'server' }
                : { level: 'mentions', muted: false, source: 'default' };
        expect(
          resolveNotificationLevel({ server, channel }),
          JSON.stringify({ server, channel }),
        ).toEqual(expected);
      }
    }
  });

  it('muting the server is absolute; otherwise the channel wins', () => {
    expect(
      resolveNotificationLevel({
        server: { level: 'none', muted: true },
        channel: { level: 'all', muted: false },
      }).level,
    ).toBe('none');
    expect(
      resolveNotificationLevel({
        server: { level: 'none', muted: false },
        channel: { level: 'all', muted: false },
      }),
    ).toEqual({ level: 'all', muted: false, source: 'channel' });
    expect(
      resolveNotificationLevel({
        server: { level: 'all', muted: false },
        channel: { level: null, muted: false },
      }),
    ).toEqual({ level: 'all', muted: false, source: 'server' });
  });
});
