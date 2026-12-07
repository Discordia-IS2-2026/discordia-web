import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ApiError, messagesApi } from '@discordia/core';
import type { Message } from '@discordia/core';

import { MessageItem } from './MessageItem';

const message: Message = {
  messageId: 'msg-1',
  channelId: 'channel-1',
  authorId: 'bot',
  content: '🎶 **Ahora suena:** Tema (3:00)',
  mentions: [],
  edited: false,
  deleted: false,
  createdAt: '2026-11-25T10:00:00Z',
  reactionsCount: 0,
  components: [
    { type: 'button', id: 'music:toggle', label: 'Pausar o reanudar', emoji: '⏯️' },
    { type: 'button', id: 'music:skip', label: 'Saltar canción', emoji: '⏭️' },
  ],
};

const renderItem = (props: Partial<Message> = {}, restrictedNotice: string | null = null) =>
  render(
    <MessageItem
      currentUserId="yo"
      message={{ ...message, ...props }}
      onEdit={vi.fn()}
      onLoadReactions={vi.fn()}
      onRemove={vi.fn()}
      onToggleReaction={vi.fn()}
      reactionDetail={{}}
      restrictedNotice={restrictedNotice}
    />,
  );

afterEach(() => vi.restoreAllMocks());

describe('MessageItem: botones del mensaje', () => {
  it('muestra ⏯️ y ⏭️ y al tocar uno avisa al bot', async () => {
    const press = vi.spyOn(messagesApi, 'pressComponent').mockResolvedValue(undefined);
    renderItem();

    expect(screen.getByRole('group', { name: 'Botones del mensaje' })).toHaveTextContent('⏯️⏭️');
    fireEvent.click(screen.getByRole('button', { name: 'Saltar canción' }));

    expect(press).toHaveBeenCalledWith('channel-1', 'msg-1', 'music:skip');
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Saltar canción' })).not.toBeDisabled(),
    );
  });

  it('si el botón ya no está activo lo dice', async () => {
    vi.spyOn(messagesApi, 'pressComponent').mockRejectedValue(new ApiError('not found', 404, null));
    renderItem();

    fireEvent.click(screen.getByRole('button', { name: 'Pausar o reanudar' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Este botón ya no está activo.');
  });

  it('sin botones no muestra nada; aislado, los muestra deshabilitados', () => {
    const { unmount } = renderItem({ components: undefined });
    expect(screen.queryByRole('group', { name: 'Botones del mensaje' })).not.toBeInTheDocument();
    unmount();

    renderItem({}, 'Estás aislado');
    expect(screen.getByRole('button', { name: 'Saltar canción' })).toBeDisabled();
  });
});
