import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { MessageItem } from './MessageItem';
import type { Message } from '@discordia/core';

const AUTHOR_ID = '95bba880-1111-2222-3333-444444444444';

beforeEach(() => {
  window.localStorage.clear();
});

const message: Message = {
  messageId: 'msg-1',
  channelId: 'channel-1',
  authorId: AUTHOR_ID,
  content: 'hola',
  mentions: [],
  mentionedRoles: [],
  mentionsEveryone: false,
  edited: false,
  deleted: false,
  createdAt: '2026-09-25T16:32:00Z',
  reactionsCount: 0,
};

const renderItem = (overrides: Partial<React.ComponentProps<typeof MessageItem>> = {}) => {
  const onToggleReaction = vi.fn().mockResolvedValue(undefined);
  render(
    <MessageItem
      currentUserId="otro-usuario"
      message={message}
      onEdit={vi.fn()}
      onLoadReactions={vi.fn()}
      onRemove={vi.fn()}
      onToggleReaction={onToggleReaction}
      reactionDetail={{}}
      {...overrides}
    />,
  );
  return { onToggleReaction };
};

describe('MessageItem · reacciones', () => {
  it('usa un botón gris (sin emoji) para agregar una reacción', () => {
    renderItem();
    const add = screen.getByRole('button', { name: 'Agregar reacción' });
    expect(add).toBeInTheDocument();
    // El icono es un SVG, no un emoji a color.
    expect(add.querySelector('svg')).not.toBeNull();
  });

  it('abre el selector completo y reacciona al elegir un emoji', async () => {
    const user = userEvent.setup();
    const { onToggleReaction } = renderItem();

    await user.click(screen.getByRole('button', { name: 'Agregar reacción' }));
    // Wait for React.lazy's actual module load before asserting the picker UI.
    await act(async () => {
      await vi.dynamicImportSettled();
    });
    const search = await screen.findByLabelText('Buscar emoji');
    await user.type(search, 'pizza');

    const options = await screen.findAllByRole('option', { name: /pizza/i });
    await user.click(options[0]);

    expect(onToggleReaction).toHaveBeenCalledWith('msg-1', expect.any(String));
  });

  it('ofrece reacciones rápidas sugeridas', async () => {
    const user = userEvent.setup();
    const { onToggleReaction } = renderItem();

    await user.click(screen.getByRole('button', { name: 'Reaccionar con 👍' }));
    expect(onToggleReaction).toHaveBeenCalledWith('msg-1', '👍');
  });
});
