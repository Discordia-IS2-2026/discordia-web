import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import type { Message } from '@discordia/core';

import { PinSystemNotice } from './PinSystemNotice';

const notice: Message = {
  messageId: 'notice-1',
  channelId: 'channel-1',
  authorId: 'beto',
  content: '',
  mentions: [],
  edited: false,
  deleted: false,
  system: { type: 'pin', pinnedMessageId: 'msg-1' },
  createdAt: '2026-11-22T10:00:00.000Z',
  reactionsCount: 0,
};

describe('PinSystemNotice', () => {
  it('dice quién fijó, salta al mensaje y abre los fijados', async () => {
    const onJump = vi.fn();
    const onOpenPins = vi.fn();
    render(
      <PinSystemNotice
        actor={{ id: 'beto', name: 'Beto', avatar_url: null }}
        currentUserId="yo"
        message={notice}
        onJump={onJump}
        onOpenPins={onOpenPins}
        onRemove={vi.fn()}
        scope="este canal"
      />,
    );

    expect(screen.getByRole('status')).toHaveTextContent('Beto fijó un mensaje en este canal.');
    await userEvent.click(screen.getByRole('button', { name: 'un mensaje' }));
    expect(onJump).toHaveBeenCalledWith('msg-1');
    await userEvent.click(screen.getByRole('button', { name: 'Ver todos los fijados' }));
    expect(onOpenPins).toHaveBeenCalled();
    // Solo quien fijó puede borrar el aviso.
    expect(screen.queryByRole('button', { name: 'Eliminar aviso' })).not.toBeInTheDocument();
  });

  it('quien fijó lo ve en segunda persona y puede borrarlo', async () => {
    const onRemove = vi.fn().mockResolvedValue(undefined);
    render(
      <PinSystemNotice
        currentUserId="beto"
        message={notice}
        onRemove={onRemove}
        scope="este chat"
      />,
    );

    expect(screen.getByRole('status')).toHaveTextContent('Tú fijaste un mensaje en este chat.');
    await userEvent.click(screen.getByRole('button', { name: 'Eliminar aviso' }));
    expect(onRemove).toHaveBeenCalledWith('notice-1');
  });
});
