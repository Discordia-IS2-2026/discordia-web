import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import type * as CoreNamespace from '@discordia/core';
import type { Channel, ThreadChannel } from '@discordia/core';

const mocks = vi.hoisted(() => ({
  userId: 'creator',
  updateThread: vi.fn(),
  channelViewProps: {} as Record<string, unknown>,
}));

vi.mock('@discordia/core', async (importOriginal) => {
  const actual = await importOriginal<typeof CoreNamespace>();
  return {
    ...actual,
    useAuth: () => ({ user: { id: mocks.userId } }),
    serversApi: { ...actual.serversApi, updateThread: mocks.updateThread },
  };
});
vi.mock('../chat/ChannelView', () => ({
  ChannelView: (props: Record<string, unknown>) => {
    mocks.channelViewProps = props;
    return null;
  },
}));

import { ThreadPanel } from './ThreadPanel';

const parent = {
  id: 'parent',
  serverId: 'server',
  name: 'general',
  type: 'TEXT',
  topic: null,
  categoryId: null,
  position: 0,
  createdAt: '2026-11-01T00:00:00.000Z',
} as unknown as Channel;

const thread = {
  ...parent,
  id: 'thread',
  name: 'Plan',
  type: 'THREAD',
  parentChannelId: 'parent',
  ownerId: 'creator',
  archived: false,
  archivedAt: null,
  sourceMessageId: 'message',
  resolved: false,
  resolvedAt: null,
  acceptedMessageId: null,
  effectivePermissions: ['ADMINISTRATOR', 'VIEW_CHANNEL', 'SEND_MESSAGES'],
  renames: [],
  resolutionEvents: [],
} as unknown as ThreadChannel;

const renderPanel = (
  userId: string,
  current: ThreadChannel = thread,
  onUpdated: (thread: ThreadChannel) => void = vi.fn(),
) => {
  mocks.userId = userId;
  return render(
    <ThreadPanel
      onClose={vi.fn()}
      onUpdated={onUpdated}
      parentChannel={parent}
      serverId="server"
      thread={current}
    />,
  );
};

describe('ThreadPanel', () => {
  it('opens the thread on the message of a notification (scroll and ack up to it)', () => {
    mocks.userId = 'creator';
    render(
      <ThreadPanel
        initialMessageId="m-1"
        onClose={vi.fn()}
        onUpdated={vi.fn()}
        parentChannel={parent}
        serverId="server"
        thread={thread}
      />,
    );
    expect(mocks.channelViewProps.channelId).toBe('thread');
    expect(mocks.channelViewProps.initialMessageId).toBe('m-1');
  });

  it('quien inició el hilo puede renombrarlo y archivarlo', () => {
    renderPanel('creator');
    expect(screen.getAllByRole('button', { name: 'Renombrar hilo' }).length).toBeGreaterThan(0);
    expect(screen.getByRole('button', { name: 'Archivar hilo' })).toBeInTheDocument();
  });

  it('un administrador que no lo inició no ve renombrar ni archivar', () => {
    renderPanel('admin');
    expect(screen.queryByRole('button', { name: 'Renombrar hilo' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Archivar hilo' })).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Plan' })).toBeInTheDocument();
  });

  it('quien inició el hilo lo marca como resuelto y puede destacar respuestas', async () => {
    const resolved = { ...thread, resolved: true } as ThreadChannel;
    mocks.updateThread.mockResolvedValueOnce(resolved);
    const onUpdated = vi.fn();
    renderPanel('creator', thread, onUpdated);

    expect(mocks.channelViewProps.onToggleAcceptedAnswer).toBeTypeOf('function');
    await userEvent.click(screen.getByRole('button', { name: 'Marcar como resuelto' }));
    expect(mocks.updateThread).toHaveBeenCalledWith('server', 'thread', { resolved: true });
    expect(onUpdated).toHaveBeenCalledWith(resolved);
  });

  it('destacar el mensaje ya aceptado lo quita', () => {
    mocks.updateThread.mockResolvedValueOnce(thread);
    renderPanel('creator', {
      ...thread,
      resolved: true,
      acceptedMessageId: 'answer',
    } as ThreadChannel);

    expect(screen.getByText('· Resuelto')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Reabrir hilo' })).toBeInTheDocument();
    expect(mocks.channelViewProps.acceptedAnswerId).toBe('answer');
    (mocks.channelViewProps.onToggleAcceptedAnswer as (message: { messageId: string }) => void)({
      messageId: 'answer',
    });
    expect(mocks.updateThread).toHaveBeenLastCalledWith('server', 'thread', {
      acceptedMessageId: null,
    });
  });

  it('los demás ven la respuesta destacada pero no pueden cambiarla', () => {
    renderPanel('admin', {
      ...thread,
      resolved: true,
      acceptedMessageId: 'answer',
    } as ThreadChannel);

    expect(screen.queryByRole('button', { name: 'Reabrir hilo' })).not.toBeInTheDocument();
    expect(mocks.channelViewProps.acceptedAnswerId).toBe('answer');
    expect(mocks.channelViewProps.onToggleAcceptedAnswer).toBeUndefined();
  });

  it('las resoluciones quedan como avisos del sistema dentro del hilo', () => {
    renderPanel('admin', {
      ...thread,
      resolved: true,
      acceptedMessageId: 'answer',
      resolutionEvents: [
        {
          id: 'e1',
          actorId: 'creator',
          kind: 'RESOLVED',
          messageId: null,
          createdAt: '2026-11-03T00:00:00.000Z',
        },
        {
          id: 'e2',
          actorId: 'creator',
          kind: 'REOPENED',
          messageId: null,
          createdAt: '2026-11-04T00:00:00.000Z',
        },
        {
          id: 'e3',
          actorId: 'creator',
          kind: 'ANSWER_ACCEPTED',
          messageId: 'answer',
          createdAt: '2026-11-05T00:00:00.000Z',
        },
      ],
    } as ThreadChannel);

    expect(mocks.channelViewProps.systemEvents).toEqual([
      {
        id: 'thread-resolution:e1',
        kind: 'thread-resolved',
        createdAt: '2026-11-03T00:00:00.000Z',
        actorId: 'creator',
      },
      {
        id: 'thread-resolution:e2',
        kind: 'thread-reopened',
        createdAt: '2026-11-04T00:00:00.000Z',
        actorId: 'creator',
      },
      {
        id: 'thread-resolution:e3',
        kind: 'thread-answer-accepted',
        createdAt: '2026-11-05T00:00:00.000Z',
        actorId: 'creator',
        messageId: 'answer',
      },
    ]);
  });
});
