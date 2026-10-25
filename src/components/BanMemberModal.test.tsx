import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiError, clearUserProfilesCache, usersApi } from '@discordia/core';
import type { ServerBan, ServerMember, ServerSummary } from '@discordia/core';
import { BAN_REASON_MAX_LENGTH, BanMemberModal } from './BanMemberModal';

const server: ServerSummary = {
  id: '11111111-1111-4111-8111-111111111111',
  name: 'Discordia',
  iconUrl: null,
  ownerId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
};

const member: ServerMember = {
  membershipId: 'membership-member',
  userId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
  joinedAt: '2026-09-25T00:00:00.000Z',
};

const ban: ServerBan = {
  id: 'ban-1',
  serverId: server.id,
  userId: member.userId,
  bannedBy: server.ownerId,
  reason: null,
  createdAt: '2026-10-04T00:00:00.000Z',
};

const apiError = (status: number) => new ApiError('error', status, { detail: 'error' });

function renderModal(onBan = vi.fn().mockResolvedValue(ban)) {
  const onBanned = vi.fn();
  const onClose = vi.fn();
  render(
    <BanMemberModal
      member={member}
      onBan={onBan}
      onBanned={onBanned}
      onClose={onClose}
      server={server}
    />,
  );
  return { onBan, onBanned, onClose };
}

beforeEach(() => {
  clearUserProfilesCache();
  vi.spyOn(usersApi, 'getByIds').mockResolvedValue([
    { id: member.userId, name: 'Beto Gomez', avatar_url: null },
  ]);
  HTMLDialogElement.prototype.showModal = vi.fn(function (this: HTMLDialogElement) {
    this.setAttribute('open', '');
  });
  HTMLDialogElement.prototype.close = vi.fn(function (this: HTMLDialogElement) {
    this.removeAttribute('open');
  });
});

afterEach(() => {
  vi.restoreAllMocks();
  clearUserProfilesCache();
});

describe('BanMemberModal', () => {
  it('explica las consecuencias y muestra al miembro', async () => {
    renderModal();

    const dialog = screen.getByRole('dialog', { name: 'Vetar miembro' });
    expect(dialog).toHaveTextContent('no podrá volver a unirse con ninguna invitación');
    expect(await screen.findAllByText('Beto Gomez')).not.toHaveLength(0);
    expect(screen.getByText(member.userId)).toBeVisible();
  });

  it('veta con el motivo recortado y avisa al terminar', async () => {
    const user = userEvent.setup();
    const { onBan, onBanned } = renderModal();

    await user.type(screen.getByLabelText('Motivo (opcional)'), '  spam  ');
    expect(screen.getByText(`8/${BAN_REASON_MAX_LENGTH}`)).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Vetar' }));

    expect(onBan).toHaveBeenCalledWith('spam');
    await waitFor(() => expect(onBanned).toHaveBeenCalledWith(ban));
  });

  it('sin motivo no manda reason', async () => {
    const user = userEvent.setup();
    const { onBan } = renderModal();

    await user.type(screen.getByLabelText('Motivo (opcional)'), '   ');
    await user.click(screen.getByRole('button', { name: 'Vetar' }));

    expect(onBan).toHaveBeenCalledWith(undefined);
  });

  it('limita el motivo a la longitud que acepta el backend', () => {
    renderModal();

    expect(screen.getByLabelText('Motivo (opcional)')).toHaveAttribute(
      'maxLength',
      String(BAN_REASON_MAX_LENGTH),
    );
  });

  it.each([
    [400, 'No puedes vetarte a ti mismo.'],
    [403, 'No tienes permiso para vetar miembros de este servidor.'],
    [404, 'El servidor ya no existe.'],
    [409, 'No se puede vetar al propietario del servidor.'],
  ])('traduce el error %i del backend', async (status, message) => {
    const user = userEvent.setup();
    const { onBanned } = renderModal(vi.fn().mockRejectedValue(apiError(status)));

    await user.click(screen.getByRole('button', { name: 'Vetar' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(message);
    expect(onBanned).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Vetar' })).toBeEnabled();
  });

  it.each([
    [401, 'Tu sesión expiró. Vuelve a iniciar sesión para continuar.'],
    [429, 'Espera un momento antes de volver a intentarlo.'],
  ])('también muestra en español el error %i', async (status, message) => {
    const user = userEvent.setup();
    renderModal(vi.fn().mockRejectedValue(apiError(status)));

    await user.click(screen.getByRole('button', { name: 'Vetar' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(message);
  });

  it('explica el 403 de jerarquía cuando el objetivo tiene un rol igual o superior', async () => {
    const user = userEvent.setup();
    const { onBanned } = renderModal(
      vi
        .fn()
        .mockRejectedValue(
          new ApiError('error', 403, { detail: 'target has an equal or higher role' }),
        ),
    );

    await user.click(screen.getByRole('button', { name: 'Vetar' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'No puedes vetar a alguien con un rol igual o superior al tuyo.',
    );
    expect(onBanned).not.toHaveBeenCalled();
  });

  it('muestra un mensaje genérico ante errores inesperados', async () => {
    const user = userEvent.setup();
    renderModal(vi.fn().mockRejectedValue(new Error('network down')));

    await user.click(screen.getByRole('button', { name: 'Vetar' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'No se pudo vetar al miembro. Inténtalo de nuevo.',
    );
  });

  it('bloquea los botones mientras veta y evita doble envío', async () => {
    const user = userEvent.setup();
    let resolveBan: (value: ServerBan) => void = () => undefined;
    const onBan = vi.fn(
      () =>
        new Promise<ServerBan>((resolve) => {
          resolveBan = resolve;
        }),
    );
    const { onBanned } = renderModal(onBan);

    await user.click(screen.getByRole('button', { name: 'Vetar' }));
    const pending = screen.getByRole('button', { name: 'Vetando...' });
    expect(pending).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Cancelar' })).toBeDisabled();
    await user.click(pending);
    expect(onBan).toHaveBeenCalledTimes(1);

    resolveBan(ban);
    await waitFor(() => expect(onBanned).toHaveBeenCalledTimes(1));
  });

  it('cancelar cierra sin vetar', async () => {
    const user = userEvent.setup();
    const { onBan, onClose } = renderModal();

    await user.click(screen.getByRole('button', { name: 'Cancelar' }));

    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onBan).not.toHaveBeenCalled();
  });
});
