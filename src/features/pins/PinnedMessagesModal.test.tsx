import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import type { PinnedMessage } from '@discordia/core';

import { PinnedMessagesModal } from './PinnedMessagesModal';

const pin: PinnedMessage = {
  messageId: 'msg-1',
  pinnedBy: 'mod',
  pinnedAt: '2026-11-22T10:00:00.000Z',
  message: {
    messageId: 'msg-1',
    channelId: 'channel-1',
    authorId: 'ana',
    content: 'Leer las reglas antes de escribir',
    mentions: [],
    edited: false,
    deleted: false,
    pinned: true,
    createdAt: '2026-11-21T10:00:00.000Z',
    reactionsCount: 0,
  },
};

const profiles = {
  ana: { id: 'ana', name: 'Ana', avatar_url: null },
  mod: { id: 'mod', name: 'Moderadora', avatar_url: null },
};

describe('PinnedMessagesModal', () => {
  it('carga al abrir y muestra los fijados con autor y quién los fijó', async () => {
    const loadPins = vi.fn().mockResolvedValue(undefined);
    render(
      <PinnedMessagesModal
        channelName="general"
        currentUserId="yo"
        loadPins={loadPins}
        onClose={vi.fn()}
        pins={[pin]}
        profiles={profiles}
        roleNames={{}}
      />,
    );

    expect(loadPins).toHaveBeenCalledTimes(1);
    expect(screen.getByText('Leer las reglas antes de escribir')).toBeInTheDocument();
    expect(screen.getByText('Ana')).toBeInTheDocument();
    expect(screen.getByText(/Fijado por Moderadora/)).toBeInTheDocument();
    // Sin PIN_MESSAGES no se ofrece desfijar.
    expect(screen.queryByRole('button', { name: 'Desfijar' })).not.toBeInTheDocument();
  });

  it('con permiso desfija y salta al mensaje', async () => {
    const onUnpin = vi.fn().mockResolvedValue(undefined);
    const onJump = vi.fn();
    const onClose = vi.fn();
    render(
      <PinnedMessagesModal
        currentUserId="yo"
        loadPins={vi.fn().mockResolvedValue(undefined)}
        onClose={onClose}
        onJump={onJump}
        onUnpin={onUnpin}
        pins={[pin]}
        profiles={profiles}
        roleNames={{}}
      />,
    );

    await userEvent.click(screen.getByRole('button', { name: 'Desfijar' }));
    expect(onUnpin).toHaveBeenCalledWith('msg-1');
    await userEvent.click(screen.getByRole('button', { name: 'Ir al mensaje' }));
    expect(onJump).toHaveBeenCalledWith('msg-1');
    expect(onClose).toHaveBeenCalled();
  });

  it('sin fijados muestra el estado vacío y un error de carga se puede reintentar', async () => {
    const loadPins = vi
      .fn()
      .mockRejectedValueOnce(new Error('sin red'))
      .mockResolvedValue(undefined);
    const { rerender } = render(
      <PinnedMessagesModal
        currentUserId="yo"
        loadPins={loadPins}
        onClose={vi.fn()}
        pins={null}
        profiles={profiles}
        roleNames={{}}
      />,
    );

    expect(await screen.findByText('sin red')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
    expect(loadPins).toHaveBeenCalledTimes(2);

    rerender(
      <PinnedMessagesModal
        currentUserId="yo"
        loadPins={loadPins}
        onClose={vi.fn()}
        pins={[]}
        profiles={profiles}
        roleNames={{}}
      />,
    );
    expect(screen.getByText('Este canal no tiene mensajes fijados')).toBeInTheDocument();
  });
});
