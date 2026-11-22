import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import type * as CoreNamespace from '@discordia/core';
import type { Channel, ThreadChannel } from '@discordia/core';

const mocks = vi.hoisted(() => ({ userId: 'creator' }));

vi.mock('@discordia/core', async (importOriginal) => {
  const actual = await importOriginal<typeof CoreNamespace>();
  return { ...actual, useAuth: () => ({ user: { id: mocks.userId } }) };
});
vi.mock('../chat/ChannelView', () => ({ ChannelView: () => null }));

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
  effectivePermissions: ['ADMINISTRATOR', 'VIEW_CHANNEL', 'SEND_MESSAGES'],
  renames: [],
} as unknown as ThreadChannel;

const renderPanel = (userId: string) => {
  mocks.userId = userId;
  return render(
    <ThreadPanel
      onClose={vi.fn()}
      onUpdated={vi.fn()}
      parentChannel={parent}
      serverId="server"
      thread={thread}
    />,
  );
};

describe('ThreadPanel', () => {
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
});
