import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiError } from '@discordia/core';
import type { CreatedInvite } from '@discordia/core';
import { InviteBotModal } from './InviteBotModal';

const invite: CreatedInvite = {
  id: 'invite-1',
  serverId: 'server-1',
  code: 'codigo-de-invitacion',
  createdBy: 'user-1',
  expiresAt: null,
  maxUses: null,
  uses: 0,
  revokedAt: null,
  createdAt: '2026-01-01T00:00:00Z',
};

const setup = (overrides: Partial<Parameters<typeof InviteBotModal>[0]> = {}) => {
  const props = {
    serverName: 'Discordia',
    onClose: vi.fn(),
    createInvite: vi.fn().mockResolvedValue(invite),
    joinBot: vi.fn().mockResolvedValue({ serverId: 'server-1', alreadyMember: false }),
    ...overrides,
  };
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText: vi.fn().mockResolvedValue(undefined) },
  });
  const view = render(<InviteBotModal {...props} />);
  return { ...view, props };
};

beforeEach(() => {
  HTMLDialogElement.prototype.showModal = vi.fn(function (this: HTMLDialogElement) {
    this.setAttribute('open', '');
  });
  HTMLDialogElement.prototype.close = vi.fn(function (this: HTMLDialogElement) {
    this.removeAttribute('open');
  });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('InviteBotModal', () => {
  it('crea la invitación y une al bot', async () => {
    const user = userEvent.setup();
    const { props } = setup();

    await user.click(screen.getByRole('button', { name: 'Invitar bot' }));

    await waitFor(() => expect(props.joinBot).toHaveBeenCalledWith(invite.code));
    expect(props.createInvite).toHaveBeenCalledTimes(1);
    expect(await screen.findByText(/El bot de música ya está en/)).toBeInTheDocument();
    expect(screen.getByText(/escribí !play/)).toBeInTheDocument();
  });

  it('avisa cuando el bot ya era miembro', async () => {
    const user = userEvent.setup();
    setup({
      joinBot: vi.fn().mockResolvedValue({ serverId: 'server-1', alreadyMember: true }),
    });

    await user.click(screen.getByRole('button', { name: 'Invitar bot' }));

    expect(await screen.findByText(/Ya era miembro/)).toBeInTheDocument();
  });

  it('muestra el código como fallback si el bot no responde', async () => {
    const user = userEvent.setup();
    setup({
      joinBot: vi.fn().mockRejectedValue(new ApiError('bad gateway', 502, null)),
    });

    await user.click(screen.getByRole('button', { name: 'Invitar bot' }));

    expect(await screen.findByText(/no pudo unirse/)).toBeInTheDocument();
    expect(screen.getByText('Código para el bot')).toBeInTheDocument();
    expect(screen.getByText(invite.code)).toBeInTheDocument();
    expect(screen.getByText(/BOT_INVITE_CODE/)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Copiar' }));
    expect(navigator.clipboard.writeText).toHaveBeenCalledWith(invite.code);
    expect(await screen.findByRole('button', { name: '¡Copiado!' })).toBeInTheDocument();
  });

  it('muestra el error de creación y no llama al bot', async () => {
    const user = userEvent.setup();
    const { props } = setup({
      createInvite: vi.fn().mockRejectedValue(new ApiError('forbidden', 403, null)),
    });

    await user.click(screen.getByRole('button', { name: 'Invitar bot' }));

    expect(await screen.findByText('No tienes permiso para hacer esto.')).toBeInTheDocument();
    expect(props.joinBot).not.toHaveBeenCalled();
    expect(screen.queryByText('Código para el bot')).not.toBeInTheDocument();
  });
});
