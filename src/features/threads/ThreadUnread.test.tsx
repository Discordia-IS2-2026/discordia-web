import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { UnreadContext } from '@discordia/core';
import type { ThreadChannel, UnreadContextValue } from '@discordia/core';

import { ThreadListModal } from './ThreadListModal';
import { MessageThreadCard } from './ThreadSystemNotice';
import { ThreadUnreadIndicator } from './ThreadUnread';

/** Estado de no leídos por id: menciones (o 0 con mensajes sin leer). Ausente = leído. */
const unreadValue = (state: Record<string, number>): UnreadContextValue =>
  ({
    isChannelUnread: (id: string) => id in state,
    channelMentionCount: (id: string) => state[id] ?? 0,
  }) as unknown as UnreadContextValue;

const withUnread = (state: Record<string, number>, ui: React.ReactNode) => (
  <UnreadContext.Provider value={unreadValue(state)}>{ui}</UnreadContext.Provider>
);

afterEach(cleanup);

describe('ThreadUnreadIndicator', () => {
  it('mentions: red counter; messages only: a dot; all read: nothing; updates live', () => {
    const { rerender, container } = render(
      withUnread({ t1: 3 }, <ThreadUnreadIndicator threadId="t1" />),
    );
    expect(screen.getByRole('img', { name: '3 menciones' })).toHaveTextContent('3');

    rerender(withUnread({ t1: 0 }, <ThreadUnreadIndicator threadId="t1" />));
    expect(screen.queryByRole('img', { name: /menci/ })).toBeNull();
    expect(screen.getByRole('img', { name: 'tiene mensajes sin leer' })).toBeInTheDocument();

    // Al abrir el hilo es el canal activo: isChannelUnread da false.
    rerender(withUnread({}, <ThreadUnreadIndicator threadId="t1" />));
    expect(container).toBeEmptyDOMElement();
  });
});

describe('thread preview and thread list', () => {
  it('the preview under the message shows the indicator and a bold name when unread', () => {
    const link = { id: 't1', name: 'Plan', archived: false, onOpen: vi.fn() };
    const { rerender } = render(withUnread({ t1: 2 }, <MessageThreadCard thread={link} />));
    const card = screen.getByRole('button', { name: /Plan/ });
    expect(within(card).getByRole('img', { name: '2 menciones' })).toBeInTheDocument();
    expect(within(card).getByText('Plan')).toHaveClass('font-extrabold');

    rerender(withUnread({}, <MessageThreadCard thread={link} />));
    expect(within(card).queryByRole('img')).toBeNull();
    expect(within(card).getByText('Plan')).toHaveClass('font-semibold');
  });

  it('the thread list shows each thread state', () => {
    const thread = (id: string, name: string) =>
      ({
        id,
        name,
        archived: false,
        resolved: false,
        createdAt: '2026-11-01T00:00:00.000Z',
      }) as ThreadChannel;
    render(
      withUnread(
        { t1: 1, t2: 0 },
        <ThreadListModal
          channelName="general"
          error={null}
          isLoading={false}
          onClose={vi.fn()}
          onRetry={vi.fn()}
          onSelect={vi.fn()}
          threads={[
            thread('t1', 'Con mención'),
            thread('t2', 'Sin mención'),
            thread('t3', 'Leído'),
          ]}
        />,
      ),
    );
    const row = (name: string) => screen.getByRole('button', { name: new RegExp(name) });
    expect(within(row('Con mención')).getByRole('img', { name: '1 mención' })).toBeInTheDocument();
    expect(
      within(row('Sin mención')).getByRole('img', { name: 'tiene mensajes sin leer' }),
    ).toBeInTheDocument();
    expect(within(row('Leído')).queryByRole('img')).toBeNull();
  });
});
