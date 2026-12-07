import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { MessageItem } from './MessageItem';
import type { Message } from '@discordia/core';

const ME = 'yo';

const message: Message = {
  messageId: 'msg-1',
  channelId: 'channel-1',
  authorId: ME,
  content: 'mirá esto',
  mentions: [],
  edited: false,
  deleted: false,
  createdAt: '2026-11-23T10:00:00Z',
  reactionsCount: 0,
};

const handlers = {
  onEdit: vi.fn(),
  onRemove: vi.fn(),
  onToggleReaction: vi.fn(),
  onLoadReactions: vi.fn(),
};

const renderItem = (props: Partial<Parameters<typeof MessageItem>[0]> = {}) =>
  render(
    <MessageItem
      {...handlers}
      currentUserId={ME}
      message={message}
      reactionDetail={{}}
      {...props}
    />,
  );

describe('MessageItem: reenviar', () => {
  it('ofrece reenviar desde la barra y desde el menú', async () => {
    const onForward = vi.fn();
    renderItem({ onForward });

    await userEvent.click(screen.getByRole('button', { name: 'Reenviar' }));
    expect(onForward).toHaveBeenCalledWith(message);

    await userEvent.click(screen.getByRole('button', { name: 'Acciones del mensaje' }));
    await userEvent.click(screen.getByRole('menuitem', { name: 'Reenviar' }));
    expect(onForward).toHaveBeenCalledTimes(2);
  });

  it('no ofrece reenviar una encuesta', () => {
    renderItem({
      onForward: vi.fn(),
      message: {
        ...message,
        poll: {
          question: '¿Pizza?',
          answers: [],
          allowMultiselect: false,
          expiresAt: '',
          endedAt: null,
        },
      },
    });

    expect(screen.queryByRole('button', { name: 'Reenviar' })).not.toBeInTheDocument();
  });

  it('un reenviado muestra "Reenviado" y de dónde viene, y no se edita', async () => {
    renderItem({
      message: {
        ...message,
        forwarded: {
          source: {
            serverId: 's',
            serverName: 'Discordia',
            channelId: 'c',
            channelName: 'general',
            messageId: 'm',
          },
        },
      },
    });

    expect(screen.getByText('Reenviado')).toBeInTheDocument();
    expect(screen.getByText('#general · Discordia')).toBeInTheDocument();
    expect(screen.getByText('mirá esto')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Acciones del mensaje' }));
    expect(screen.queryByRole('menuitem', { name: 'Editar' })).not.toBeInTheDocument();
  });

  it('sin origen (o desde un chat privado) solo dice "Reenviado"', () => {
    const { container } = renderItem({
      message: { ...message, forwarded: { source: null } },
      variant: 'bubble',
    });

    expect(screen.getByText('Reenviado')).toBeInTheDocument();
    expect(container.querySelector('[data-forwarded]')?.textContent).toBe('Reenviadomirá esto');
  });
});
