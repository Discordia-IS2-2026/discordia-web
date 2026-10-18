import { describe, expect, it } from 'vitest';

import { timeuuidToMillis } from './timeuuid';
import {
  channelMentionCount,
  groupUnread,
  initialUnreadState,
  isUnread,
  serverMentionCounts,
  unreadReducer,
  unreadServerIds,
} from './unreadReducer';
import type { ActivityContext, UnreadAction, UnreadState } from './unreadReducer';
import type { ChannelActivityEvent, MentionReceivedEvent, UnreadServer } from '../types/readState';

const ME = 'me';
const OTHER = 'other-user';

const at = (minute: number) => new Date(Date.UTC(2026, 9, 5, 12, minute)).toISOString();

/** timeuuid (v1) con el timestamp dado, como los messageId de messaging. */
function timeuuidAt(iso: string): string {
  const ticks = BigInt(Date.parse(iso)) * 10_000n + 0x01b21dd213814000n;
  const low = (ticks & 0xffffffffn).toString(16).padStart(8, '0');
  const mid = ((ticks >> 32n) & 0xffffn).toString(16).padStart(4, '0');
  const high = ((ticks >> 48n) & 0x0fffn).toString(16).padStart(3, '0');
  return `${low}-${mid}-1${high}-8000-000000000000`;
}

const snapshot = (servers: UnreadServer[], since = 0): UnreadAction => ({
  type: 'snapshot',
  servers,
  since,
});

const channel = (channelId: string, minute: number, mentionCount = 0) => ({
  channelId,
  lastMessageId: timeuuidAt(at(minute)),
  lastMessageAt: at(minute),
  mentionCount,
});

const activity = (
  channelId: string,
  minute: number,
  overrides: Partial<ChannelActivityEvent> = {},
): ChannelActivityEvent => ({
  serverId: 's1',
  channelId,
  lastMessageId: timeuuidAt(at(minute)),
  lastMessageAt: at(minute),
  authorId: OTHER,
  ...overrides,
});

const context = (overrides: Partial<ActivityContext> = {}): ActivityContext => ({
  currentUserId: ME,
  activeChannelId: null,
  isVisible: true,
  ...overrides,
});

const run = (...actions: UnreadAction[]): UnreadState =>
  actions.reduce(unreadReducer, initialUnreadState);

const unreadIds = (state: UnreadState) => [...state.entries.keys()].sort();

describe('timeuuidToMillis', () => {
  it('reads the server timestamp embedded in a v1 UUID', () => {
    expect(timeuuidToMillis(timeuuidAt(at(7)))).toBe(Date.parse(at(7)));
    expect(timeuuidToMillis('581d3c50-bccb-11f1-8de9-0242ac120002')).toBe(
      Date.parse('2026-09-30T12:34:56.789Z'),
    );
  });

  it('returns null for anything that is not a v1 UUID', () => {
    expect(timeuuidToMillis('6f1f6a4e-9a55-4a8e-9f55-4f5b8a3f0c11')).toBeNull();
    expect(timeuuidToMillis('not-a-uuid')).toBeNull();
  });
});

describe('unreadReducer', () => {
  it('loads the initial GET /read-states', () => {
    const state = run(
      snapshot([
        { serverId: 's1', channels: [channel('c1', 1), channel('c2', 2)] },
        { serverId: 's2', channels: [channel('c3', 3)] },
      ]),
    );

    expect(unreadIds(state)).toEqual(['c1', 'c2', 'c3']);
    expect(state.entries.get('c3')).toMatchObject({ serverId: 's2', lastMessageAt: at(3) });
  });

  it('marks a channel unread on channel.activity from someone else', () => {
    const state = run({ type: 'activity', event: activity('c1', 1), context: context() });

    expect(state.entries.get('c1')).toMatchObject({ serverId: 's1', lastMessageAt: at(1) });
  });

  it('ignores the activity of the open channel while the tab is visible', () => {
    const open = context({ activeChannelId: 'c1', isVisible: true });
    expect(unreadIds(run({ type: 'activity', event: activity('c1', 1), context: open }))).toEqual(
      [],
    );

    // Con la pestaña oculta nadie lo está viendo: queda sin leer.
    const hidden = context({ activeChannelId: 'c1', isVisible: false });
    expect(unreadIds(run({ type: 'activity', event: activity('c1', 1), context: hidden }))).toEqual(
      ['c1'],
    );
  });

  it('never marks unread the current user own messages, and they count as read', () => {
    const state = run(snapshot([{ serverId: 's1', channels: [channel('c1', 1)] }]), {
      type: 'activity',
      event: activity('c1', 2, { authorId: ME }),
      context: context(),
    });

    expect(unreadIds(state)).toEqual([]);
    // Un GET viejo que todavía lo traía no lo vuelve a marcar.
    expect(
      unreadIds(unreadReducer(state, snapshot([{ serverId: 's1', channels: [channel('c1', 1)] }]))),
    ).toEqual([]);
  });

  it('keeps the newest activity per channel', () => {
    const state = run(
      { type: 'activity', event: activity('c1', 5), context: context() },
      { type: 'activity', event: activity('c1', 3), context: context() },
    );

    expect(state.entries.get('c1')?.lastMessageAt).toBe(at(5));
  });

  it('read_state.updated with channelId removes the channel when lastReadAt >= lastMessageAt', () => {
    const loaded = run(
      snapshot([{ serverId: 's1', channels: [channel('c1', 5), channel('c2', 5)] }]),
    );

    const older = unreadReducer(loaded, {
      type: 'readStateUpdated',
      event: { channelId: 'c1', lastReadAt: at(4) },
    });
    expect(unreadIds(older)).toEqual(['c1', 'c2']);

    const same = unreadReducer(loaded, {
      type: 'readStateUpdated',
      event: { channelId: 'c1', lastReadAt: at(5) },
    });
    expect(unreadIds(same)).toEqual(['c2']);
  });

  it('read_state.updated with readAllAt removes every channel up to that moment', () => {
    const loaded = run(
      snapshot([
        { serverId: 's1', channels: [channel('c1', 1), channel('c2', 9)] },
        { serverId: 's2', channels: [channel('c3', 5)] },
      ]),
    );

    const state = unreadReducer(loaded, { type: 'readStateUpdated', event: { readAllAt: at(5) } });

    expect(unreadIds(state)).toEqual(['c2']);
    // Una actividad anterior a readAllAt que llega tarde tampoco cuenta.
    const late = unreadReducer(state, {
      type: 'activity',
      event: activity('c4', 4),
      context: context(),
    });
    expect(unreadIds(late)).toEqual(['c2']);
  });

  it('ack removes the channel optimistically', () => {
    const loaded = run(snapshot([{ serverId: 's1', channels: [channel('c1', 5)] }]));

    const state = unreadReducer(loaded, {
      type: 'ack',
      channelId: 'c1',
      lastMessageId: timeuuidAt(at(5)),
    });

    expect(unreadIds(state)).toEqual([]);
    expect(state.readUpTo.get('c1')).toBe(Date.parse(at(5)));
  });

  it('a GET that left before the ack does not mark the channel again', () => {
    const loaded = run(snapshot([{ serverId: 's1', channels: [channel('c1', 5)] }]));
    const acked = unreadReducer(loaded, {
      type: 'ack',
      channelId: 'c1',
      lastMessageId: timeuuidAt(at(5)),
    });

    // Respuesta del GET viejo: todavía no veía el ack.
    const stale = unreadReducer(
      acked,
      snapshot([{ serverId: 's1', channels: [channel('c1', 5)] }]),
    );
    expect(unreadIds(stale)).toEqual([]);

    // Un mensaje posterior sí vuelve a marcarlo.
    const newer = unreadReducer(
      stale,
      snapshot([{ serverId: 's1', channels: [channel('c1', 6)] }]),
    );
    expect(unreadIds(newer)).toEqual(['c1']);
  });

  it('ackAll clears everything and a stale GET does not bring it back', () => {
    const loaded = run(
      snapshot([
        { serverId: 's1', channels: [channel('c1', 3)] },
        { serverId: 's2', channels: [channel('c2', 7)] },
      ]),
    );

    const state = unreadReducer(loaded, { type: 'ackAll' });
    expect(unreadIds(state)).toEqual([]);
    expect(state.readAllUpTo).toBe(Date.parse(at(7)));

    const stale = unreadReducer(
      state,
      snapshot([
        { serverId: 's1', channels: [channel('c1', 3)] },
        { serverId: 's2', channels: [channel('c2', 7)] },
      ]),
    );
    expect(unreadIds(stale)).toEqual([]);
  });

  it('a failed ack restores the previous mark so the next GET can show it again', () => {
    const loaded = run(snapshot([{ serverId: 's1', channels: [channel('c1', 5)] }]));
    const acked = unreadReducer(loaded, {
      type: 'ack',
      channelId: 'c1',
      lastMessageId: timeuuidAt(at(5)),
    });
    const failed = unreadReducer(acked, {
      type: 'ackFailed',
      channelId: 'c1',
      applied: Date.parse(at(5)),
      previous: undefined,
    });

    const refetched = unreadReducer(
      failed,
      snapshot([{ serverId: 's1', channels: [channel('c1', 5)] }]),
    );
    expect(unreadIds(refetched)).toEqual(['c1']);
  });

  it('a failed ack does not undo a mark that moved after it', () => {
    const acked = run({ type: 'ack', channelId: 'c1', lastMessageId: timeuuidAt(at(5)) });
    const readElsewhere = unreadReducer(acked, {
      type: 'readStateUpdated',
      event: { channelId: 'c1', lastReadAt: at(8) },
    });

    const failed = unreadReducer(readElsewhere, {
      type: 'ackFailed',
      channelId: 'c1',
      applied: Date.parse(at(5)),
      previous: undefined,
    });
    expect(failed.readUpTo.get('c1')).toBe(Date.parse(at(8)));
  });

  it('a snapshot keeps socket activity that arrived after the GET was sent', () => {
    const before = run({ type: 'activity', event: activity('c1', 1), context: context() });
    const since = before.seq;
    const during = unreadReducer(before, {
      type: 'activity',
      event: activity('c2', 9),
      context: context(),
    });

    // El GET salió antes de la actividad de c2 y ya no veía c1 (se leyó en otro lado).
    const state = unreadReducer(during, snapshot([], since));

    expect(unreadIds(state)).toEqual(['c2']);
  });

  it('reset forgets everything', () => {
    const loaded = run(snapshot([{ serverId: 's1', channels: [channel('c1', 1)] }]));
    expect(unreadReducer(loaded, { type: 'reset' })).toBe(initialUnreadState);
  });
});

describe('serverRemoved', () => {
  it('drops only the channels of the removed server', () => {
    const state = unreadReducer(
      initialUnreadState,
      snapshot([
        { serverId: 's1', channels: [channel('c1', 1), channel('c2', 2)] },
        { serverId: 's2', channels: [channel('c3', 3)] },
      ]),
    );

    const next = unreadReducer(state, { type: 'serverRemoved', serverId: 's1' });

    expect([...next.entries.keys()]).toEqual(['c3']);
    expect(unreadServerIds(next, null)).toEqual(new Set(['s2']));
  });

  it('returns the same state when the server had nothing unread', () => {
    const state = unreadReducer(
      initialUnreadState,
      snapshot([{ serverId: 's2', channels: [channel('c3', 3)] }]),
    );

    expect(unreadReducer(state, { type: 'serverRemoved', serverId: 's1' })).toBe(state);
  });
});

describe('selectors', () => {
  const state = run(
    snapshot([
      { serverId: 's1', channels: [channel('c1', 1), channel('c2', 8)] },
      { serverId: 's2', channels: [channel('c3', 5)] },
    ]),
  );

  it('never report the open channel as unread', () => {
    expect(isUnread(state, 'c1', null)).toBe(true);
    expect(isUnread(state, 'c1', 'c1')).toBe(false);
    expect([...unreadServerIds(state, null)].sort()).toEqual(['s1', 's2']);
    expect([...unreadServerIds(state, 'c3')]).toEqual(['s1']);
  });

  it('group by server, newest first', () => {
    expect(groupUnread(state, 'c1')).toEqual([
      { serverId: 's1', channels: [channel('c2', 8)] },
      { serverId: 's2', channels: [channel('c3', 5)] },
    ]);
  });
});

const mention = (
  channelId: string,
  minute: number,
  overrides: Partial<MentionReceivedEvent> = {},
): MentionReceivedEvent => ({
  serverId: 's1',
  channelId,
  messageId: timeuuidAt(at(minute)),
  authorId: OTHER,
  createdAt: at(minute),
  ...overrides,
});

const mentionAction = (
  event: MentionReceivedEvent,
  overrides: Partial<ActivityContext> = {},
): UnreadAction => ({ type: 'mentionReceived', event, context: context(overrides) });

const mentionsOf = (state: UnreadState, channelId: string) =>
  channelMentionCount(state, channelId, null);

describe('mentions', () => {
  it('loads mentionCount from GET /read-states', () => {
    const state = run(
      snapshot([{ serverId: 's1', channels: [channel('c1', 1, 3), channel('c2', 2)] }]),
    );

    expect(mentionsOf(state, 'c1')).toBe(3);
    expect(mentionsOf(state, 'c2')).toBe(0);
  });

  it('mention.received adds one to an unread channel', () => {
    const state = run(
      snapshot([{ serverId: 's1', channels: [channel('c1', 5, 1)] }]),
      mentionAction(mention('c1', 6)),
    );

    expect(mentionsOf(state, 'c1')).toBe(2);
    expect(state.entries.get('c1')?.lastMessageAt).toBe(at(6));
  });

  it('mention.received marks a channel that was not unread', () => {
    const state = run(mentionAction(mention('c9', 3, { serverId: 's2' })));

    expect(unreadIds(state)).toEqual(['c9']);
    expect(state.entries.get('c9')).toMatchObject({ serverId: 's2', mentionCount: 1 });
  });

  it('an older mention keeps the last message of the channel', () => {
    const state = run(
      snapshot([{ serverId: 's1', channels: [channel('c1', 9)] }]),
      mentionAction(mention('c1', 4)),
    );

    expect(state.entries.get('c1')).toMatchObject({ lastMessageAt: at(9), mentionCount: 1 });
  });

  it('does not add for the open channel while visible, but does when hidden', () => {
    const visible = run(
      mentionAction(mention('c1', 1), { activeChannelId: 'c1', isVisible: true }),
    );
    expect(unreadIds(visible)).toEqual([]);

    const hidden = run(
      mentionAction(mention('c1', 1), { activeChannelId: 'c1', isVisible: false }),
    );
    expect(hidden.entries.get('c1')?.mentionCount).toBe(1);
  });

  it('ignores the current user own mention, repeats and already read mentions', () => {
    const own = run(mentionAction(mention('c1', 1, { authorId: ME })));
    expect(unreadIds(own)).toEqual([]);

    const repeated = run(mentionAction(mention('c1', 1)), mentionAction(mention('c1', 1)));
    expect(mentionsOf(repeated, 'c1')).toBe(1);

    const alreadyRead = run(
      { type: 'readStateUpdated', event: { channelId: 'c1', lastReadAt: at(5), mentionCount: 0 } },
      mentionAction(mention('c1', 4)),
    );
    expect(unreadIds(alreadyRead)).toEqual([]);
  });

  it('mention.received that arrives after the read_state.updated that included it does not add', () => {
    const state = run(
      snapshot([{ serverId: 's1', channels: [channel('c1', 9, 2)] }]),
      // Ack hasta at(6): la mención de at(5) ya quedó leída; el canal sigue sin leer (at(9)).
      { type: 'readStateUpdated', event: { channelId: 'c1', lastReadAt: at(6), mentionCount: 0 } },
      // El aviso de esa mención llega tarde, después del read_state.updated.
      mentionAction(mention('c1', 5)),
      // Justo en el punto de lectura también cuenta como leída.
      mentionAction(mention('c1', 6)),
    );

    expect(unreadIds(state)).toEqual(['c1']);
    expect(mentionsOf(state, 'c1')).toBe(0);
  });

  it('a late mention.received already covered by a local ack does not add either', () => {
    const state = run(
      snapshot([{ serverId: 's1', channels: [channel('c1', 5, 1)] }]),
      { type: 'ack', channelId: 'c1', lastMessageId: timeuuidAt(at(5)) },
      mentionAction(mention('c1', 5)),
    );

    expect(unreadIds(state)).toEqual([]);
  });

  it('read_state.updated of a channel replaces its mentionCount', () => {
    const state = run(
      snapshot([{ serverId: 's1', channels: [channel('c1', 9, 4), channel('c2', 9, 2)] }]),
      { type: 'readStateUpdated', event: { channelId: 'c1', lastReadAt: at(5), mentionCount: 1 } },
    );

    // Sigue sin leer (mensaje en at(9)) con la cuenta del servidor; c2 no cambia.
    expect(mentionsOf(state, 'c1')).toBe(1);
    expect(mentionsOf(state, 'c2')).toBe(2);
  });

  it('read_state.updated that reads the whole channel drops it and its mentions', () => {
    const state = run(snapshot([{ serverId: 's1', channels: [channel('c1', 5, 2)] }]), {
      type: 'readStateUpdated',
      event: { channelId: 'c1', lastReadAt: at(5), mentionCount: 0 },
    });

    expect(unreadIds(state)).toEqual([]);
    expect(mentionsOf(state, 'c1')).toBe(0);
  });

  it('read_state.updated without mentionCount (older backend) keeps the local count', () => {
    const state = run(snapshot([{ serverId: 's1', channels: [channel('c1', 9, 3)] }]), {
      type: 'readStateUpdated',
      event: { channelId: 'c1', lastReadAt: at(5) },
    });

    expect(mentionsOf(state, 'c1')).toBe(3);
  });

  it('ack-all puts every mentionCount at 0', () => {
    const loaded = run(
      snapshot([
        { serverId: 's1', channels: [channel('c1', 3, 2)] },
        { serverId: 's2', channels: [channel('c2', 9, 5)] },
      ]),
    );

    // Optimista: no queda nada sin leer.
    expect(serverMentionCounts(unreadReducer(loaded, { type: 'ackAll' }), null).size).toBe(0);

    // read_state.updated { readAllAt }: lo posterior sigue sin leer, pero en 0.
    const fromSocket = unreadReducer(loaded, {
      type: 'readStateUpdated',
      event: { readAllAt: at(5) },
    });
    expect(unreadIds(fromSocket)).toEqual(['c2']);
    expect(mentionsOf(fromSocket, 'c2')).toBe(0);
  });

  it('channel.activity does not change the mentionCount', () => {
    const state = run(snapshot([{ serverId: 's1', channels: [channel('c1', 1, 2)] }]), {
      type: 'activity',
      event: activity('c1', 5),
      context: context(),
    });

    expect(state.entries.get('c1')).toMatchObject({ lastMessageAt: at(5), mentionCount: 2 });
  });

  it('a snapshot does not count twice a mention the socket already added', () => {
    const before = run(snapshot([{ serverId: 's1', channels: [channel('c1', 1)] }]));
    const since = before.seq;
    const counted = unreadReducer(before, mentionAction(mention('c1', 3)));

    // El GET salió antes de la mención pero ya la contaba (y sin el mensaje nuevo).
    const state = unreadReducer(
      counted,
      snapshot([{ serverId: 's1', channels: [channel('c1', 2, 1)] }], since),
    );

    expect(mentionsOf(state, 'c1')).toBe(1);
  });

  it('ack of a channel clears its mentions', () => {
    const state = run(snapshot([{ serverId: 's1', channels: [channel('c1', 5, 3)] }]), {
      type: 'ack',
      channelId: 'c1',
      lastMessageId: timeuuidAt(at(5)),
    });

    expect(mentionsOf(state, 'c1')).toBe(0);
  });

  it('totals per server are the sum of their channels, without the open one', () => {
    const state = run(
      snapshot([
        { serverId: 's1', channels: [channel('c1', 1, 2), channel('c2', 2, 3), channel('c3', 3)] },
        { serverId: 's2', channels: [channel('c4', 4, 1)] },
      ]),
    );

    expect(Object.fromEntries(serverMentionCounts(state, null))).toEqual({ s1: 5, s2: 1 });
    expect(Object.fromEntries(serverMentionCounts(state, 'c2'))).toEqual({ s1: 2, s2: 1 });
    expect(channelMentionCount(state, 'c2', 'c2')).toBe(0);
  });
});
