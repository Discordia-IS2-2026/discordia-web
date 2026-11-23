import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type * as Core from '@discordia/core';
import type { ForwardTarget } from '@discordia/core';

const mocks = vi.hoisted(() => ({
  forwardMessage: vi.fn(),
  useForwardTargets: vi.fn(),
}));

vi.mock('@discordia/core', async (importOriginal) => ({
  ...(await importOriginal<typeof Core>()),
  forwardMessage: mocks.forwardMessage,
  useForwardTargets: mocks.useForwardTargets,
}));

import { ForwardMessageModal } from './ForwardMessageModal';

const general: ForwardTarget = {
  kind: 'channel',
  channelId: 'c-1',
  channelName: 'general',
  serverId: 's-1',
  serverName: 'Discordia',
  serverIconUrl: null,
  isThread: false,
};
const ana: ForwardTarget = { kind: 'dm', recipientId: 'u-2', name: 'Ana', avatarUrl: null };
const message = { messageId: 'msg-1', content: 'mirá esto', attachments: [] };

beforeEach(() => {
  vi.clearAllMocks();
  mocks.useForwardTargets.mockReturnValue({ targets: [ana, general], loading: false, error: null });
  mocks.forwardMessage.mockResolvedValue({});
});

describe('ForwardMessageModal', () => {
  it('desde un canal, deja elegir si se muestra el origen (apagado por defecto)', async () => {
    const onClose = vi.fn();
    render(
      <ForwardMessageModal
        message={message}
        onClose={onClose}
        origin={{ kind: 'channel', channelId: 'c-0' }}
      />,
    );

    expect(screen.getByText('mirá esto')).toBeInTheDocument();
    const reenviar = screen.getByRole('button', { name: 'Reenviar' });
    expect(reenviar).toBeDisabled();

    await userEvent.click(screen.getByRole('radio', { name: /Ana/ }));
    const checkbox = screen.getByRole('checkbox', { name: /Mostrar de qué servidor viene/ });
    expect(checkbox).not.toBeChecked();
    await userEvent.click(checkbox);
    await userEvent.click(reenviar);

    expect(mocks.forwardMessage).toHaveBeenCalledWith({
      messageId: 'msg-1',
      origin: { kind: 'channel', channelId: 'c-0' },
      target: ana,
      showSource: true,
    });
    expect(onClose).toHaveBeenCalled();
  });

  it('desde un chat privado no ofrece mostrar el origen', async () => {
    render(
      <ForwardMessageModal
        message={message}
        onClose={vi.fn()}
        origin={{ kind: 'dm', conversationId: 'd-1' }}
      />,
    );

    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('radio', { name: /general/ }));
    await userEvent.click(screen.getByRole('button', { name: 'Reenviar' }));

    expect(mocks.forwardMessage).toHaveBeenCalledWith(
      expect.objectContaining({ target: general, showSource: false }),
    );
  });

  it('filtra los destinos por nombre', async () => {
    render(
      <ForwardMessageModal
        message={message}
        onClose={vi.fn()}
        origin={{ kind: 'dm', conversationId: 'd-1' }}
      />,
    );

    await userEvent.type(screen.getByRole('textbox', { name: 'Buscar destino' }), 'disc');

    expect(screen.getByRole('radio', { name: /general/ })).toBeInTheDocument();
    expect(screen.queryByRole('radio', { name: /Ana/ })).not.toBeInTheDocument();
  });

  it('si falla, muestra el error y no cierra', async () => {
    const { ApiError } = await vi.importActual<typeof Core>('@discordia/core');
    mocks.forwardMessage.mockRejectedValue(
      new ApiError('error', 422, { error: { code: 'blocked_words', message: 'x' } }),
    );
    const onClose = vi.fn();
    render(
      <ForwardMessageModal
        message={message}
        onClose={onClose}
        origin={{ kind: 'channel', channelId: 'c-0' }}
      />,
    );

    await userEvent.click(screen.getByRole('radio', { name: /general/ }));
    await userEvent.click(screen.getByRole('button', { name: 'Reenviar' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('palabras prohibidas');
    expect(onClose).not.toHaveBeenCalled();
  });
});
