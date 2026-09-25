import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { MessageItem } from './MessageItem';
import type { Message } from '../../types/message';

const AUTHOR_ID = '95bba880-1111-2222-3333-444444444444';

const message: Message = {
  messageId: 'msg-1',
  channelId: 'channel-1',
  authorId: AUTHOR_ID,
  content: 'bocaaa',
  edited: false,
  deleted: false,
  createdAt: '2026-09-25T16:32:00Z',
  reactionsCount: 0,
};

const handlers = {
  onEdit: vi.fn(),
  onRemove: vi.fn(),
  onToggleReaction: vi.fn(),
  onLoadReactions: vi.fn(),
};

describe('MessageItem', () => {
  it('muestra el nombre del autor cuando el perfil esta resuelto', () => {
    render(
      <MessageItem
        {...handlers}
        author={{ id: AUTHOR_ID, name: 'Beto Gomez', avatar_url: null }}
        currentUserId="otro-usuario"
        message={message}
        reactionDetail={{}}
      />,
    );

    expect(screen.getByText('Beto Gomez')).toBeInTheDocument();
    expect(screen.getByText('B')).toBeInTheDocument();
    expect(screen.queryByText('95bba880')).not.toBeInTheDocument();
  });

  it('usa el id corto mientras el perfil no esta disponible', () => {
    render(
      <MessageItem
        {...handlers}
        currentUserId="otro-usuario"
        message={message}
        reactionDetail={{}}
      />,
    );

    expect(screen.getByText('95bba880')).toBeInTheDocument();
  });

  it('sigue mostrando "Tú" para los mensajes propios', () => {
    render(
      <MessageItem
        {...handlers}
        author={{ id: AUTHOR_ID, name: 'Beto Gomez', avatar_url: null }}
        currentUserId={AUTHOR_ID}
        message={message}
        reactionDetail={{}}
      />,
    );

    expect(screen.getByText('Tú')).toBeInTheDocument();
  });
});
