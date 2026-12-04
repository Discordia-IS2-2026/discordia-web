import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import type * as Core from '@discordia/core';
import type { DirectConversation } from '@discordia/core';

import { DMList } from './DMList';

const ME = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const DND = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const IDLE = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const NAMES: Record<string, string> = { [DND]: 'Dana', [IDLE]: 'Iván' };

vi.mock('@discordia/core', async (original) => ({
  ...(await original<typeof Core>()),
  useAuth: () => ({ user: { id: ME } }),
  useFriends: () => ({ pendingCount: 0 }),
  useUnread: () => ({ directUnreadCount: () => 0 }),
  useUserPresence: () => ({
    presence: { [DND]: 'dnd', [IDLE]: 'idle' },
    activities: {},
    isConnected: true,
  }),
  useUserProfiles: (ids: string[]) =>
    Object.fromEntries(ids.map((id) => [id, { id, name: NAMES[id], avatar_url: null }])),
}));
vi.mock('../layout/UserPanel', () => ({ UserPanel: () => null }));

const conversations: DirectConversation[] = [DND, IDLE].map((peer, index) => ({
  conversationId: `dddddddd-dddd-5ddd-8ddd-ddddddddddd${index}`,
  participantIds: [ME, peer],
  createdAt: '2026-12-01T10:00:00.000Z',
}));

describe('DMList: estado de cada conversación', () => {
  it('muestra el estado real del otro usuario (no molestar, ausente) y no "En línea"', () => {
    render(
      <MemoryRouter initialEntries={['/messages']}>
        <DMList
          connectionError={null}
          conversations={conversations}
          error={null}
          hasMore={false}
          isConnected
          loading={false}
          onLoadMore={vi.fn()}
          onNavigate={vi.fn()}
          onOpenProfile={vi.fn()}
          onRetry={vi.fn()}
        />
      </MemoryRouter>,
    );

    const dana = screen.getByRole('link', { name: /Dana/ });
    expect(dana).toHaveTextContent('No molestar');
    expect(dana.querySelector('.bg-status-dnd')).not.toBeNull();

    const ivan = screen.getByRole('link', { name: /Iván/ });
    expect(ivan).toHaveTextContent('Ausente');
    expect(ivan.querySelector('.bg-status-away')).not.toBeNull();

    expect(screen.queryByText('En línea')).not.toBeInTheDocument();
  });
});
