import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError, clearUserProfilesCache, usersApi } from '@discordia/core';
import { createMockModerationService } from '../../services/mock/moderation';
import { ServicesProvider } from '../../services/ServicesProvider';
import { ToastProvider } from '../../state/ToastProvider';
import { KickMemberDialog } from './MemberModerationDialogs';

const server = { id: 'server-1', ownerId: 'owner', name: 'Discordia', iconUrl: null };
const member = {
  membershipId: 'membership-luna',
  userId: 'luna',
  joinedAt: '2026-10-01T00:00:00Z',
};

function setup(kick = vi.fn().mockResolvedValue(undefined)) {
  const onClose = vi.fn();
  const onDone = vi.fn();
  render(
    <ServicesProvider services={{ moderation: { ...createMockModerationService(), kick } }}>
      <ToastProvider>
        <KickMemberDialog server={server} member={member} onClose={onClose} onDone={onDone} />
      </ToastProvider>
    </ServicesProvider>,
  );
  return { user: userEvent.setup(), kick, onClose, onDone };
}

beforeEach(() => {
  clearUserProfilesCache();
  vi.spyOn(usersApi, 'getByIds').mockResolvedValue([
    { id: 'luna', name: 'Luna', avatar_url: null },
  ]);
});

describe('Kick confirmation', () => {
  it('requires explicit confirmation, ignores the backdrop, and allows cancellation and Escape', async () => {
    const { user, kick, onClose } = setup();
    const dialog = await screen.findByRole('dialog', { name: 'Expulsar a Luna' });
    expect(dialog).toHaveTextContent('Podrá volver a unirse con una invitación');
    fireEvent.pointerDown(dialog, { clientX: -1, clientY: -1 });
    fireEvent.click(dialog, { clientX: -1, clientY: -1 });
    expect(onClose).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(onClose).toHaveBeenCalledOnce();
    await user.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalledTimes(2);
    expect(kick).not.toHaveBeenCalled();
  });

  it('uses membershipId, prevents duplicate submissions and closing while pending, then refreshes', async () => {
    let resolve!: () => void;
    const kick = vi.fn(
      () =>
        new Promise<void>((done) => {
          resolve = done;
        }),
    );
    const { user, onClose, onDone } = setup(kick);
    await screen.findByRole('dialog', { name: 'Expulsar a Luna' });
    await user.dblClick(screen.getByRole('button', { name: 'Expulsar del servidor' }));
    expect(kick).toHaveBeenCalledExactlyOnceWith(server.id, member.membershipId);
    expect(screen.getByRole('button', { name: 'Expulsando...' })).toBeDisabled();
    await user.keyboard('{Escape}');
    expect(onClose).not.toHaveBeenCalled();
    await act(async () => resolve());
    expect(onDone).toHaveBeenCalledOnce();
    expect(await screen.findByText('Luna fue expulsado.')).toBeVisible();
  });

  it.each([
    [
      403,
      'target has an equal or higher role',
      'No podés moderar a alguien con un rol igual o superior al tuyo.',
    ],
    [403, 'missing permission', 'No tenés permiso para moderar este servidor.'],
    [
      404,
      'membership not found',
      'El miembro ya no pertenece al servidor o el servidor no está disponible.',
    ],
    [
      409,
      'owner',
      'No se puede expulsar al propietario o el servidor no permite esta operación ahora.',
    ],
  ])('keeps a recoverable error for %s / %s', async (status, detail, message) => {
    const kick = vi
      .fn()
      .mockRejectedValueOnce(new ApiError(detail, status, { detail }))
      .mockResolvedValueOnce(undefined);
    const { user, onDone } = setup(kick);
    await user.click(await screen.findByRole('button', { name: 'Expulsar del servidor' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(message);
    expect(onDone).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Reintentar' }));
    expect(onDone).toHaveBeenCalledOnce();
  });
});
