import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError, clearUserProfilesCache, usersApi } from '@discordia/core';

import { createMockModerationService } from '../../services/mock/moderation';
import { ServicesProvider } from '../../services/ServicesProvider';
import { ToastProvider } from '../../state/ToastProvider';
import { LiftMemberTimeoutDialog, TimeoutMemberDialog } from './MemberModerationDialogs';

const server = { id: 'server-1', ownerId: 'owner', name: 'Discordia', iconUrl: null };
const member = {
  membershipId: 'membership-luna',
  userId: 'luna',
  joinedAt: '2026-10-01T00:00:00Z',
};

const mount = (
  moderation: Partial<ReturnType<typeof createMockModerationService>>,
  Dialog: typeof TimeoutMemberDialog = TimeoutMemberDialog,
) => {
  const onClose = vi.fn();
  const onDone = vi.fn();
  render(
    <ServicesProvider
      services={{ moderation: { ...createMockModerationService(), ...moderation } }}
    >
      <ToastProvider>
        <Dialog member={member} onClose={onClose} onDone={onDone} server={server} />
      </ToastProvider>
    </ServicesProvider>,
  );
  return { user: userEvent.setup(), onClose, onDone };
};

beforeEach(() => {
  clearUserProfilesCache();
  vi.spyOn(usersApi, 'getByIds').mockResolvedValue([
    { id: 'luna', name: 'Luna', avatar_url: null },
  ]);
});

describe('Aislar temporalmente (CA1)', () => {
  it('ofrece las seis duraciones y manda la elegida con el motivo', async () => {
    const timeoutMember = vi.fn().mockResolvedValue({
      userId: 'luna',
      until: new Date(Date.now() + 3_600_000).toISOString(),
    });
    const { user, onDone } = mount({ timeoutMember });
    await screen.findByRole('dialog', { name: 'Aislar temporalmente a Luna' });
    const options = screen.getAllByRole('radio');
    expect(options.map((option) => option.parentElement?.textContent)).toEqual([
      '60 segundos',
      '5 minutos',
      '10 minutos',
      '1 hora',
      '1 día',
      '1 semana',
    ]);
    expect(screen.getByRole('radio', { name: '60 segundos' })).toBeChecked();

    await user.click(screen.getByRole('radio', { name: '1 hora' }));
    await user.type(screen.getByLabelText('Motivo (opcional)'), '  flood  ');
    await user.click(screen.getByRole('button', { name: 'Aislar' }));

    await waitFor(() => expect(onDone).toHaveBeenCalledOnce());
    expect(timeoutMember).toHaveBeenCalledWith('server-1', 'membership-luna', {
      durationSeconds: 3600,
      reason: 'flood',
    });
  });

  it('sin motivo manda null y muestra el error del servidor si rechaza', async () => {
    const timeoutMember = vi
      .fn()
      .mockRejectedValue(
        new ApiError('x', 409, { detail: 'x', code: 'ADMINISTRATOR_CANNOT_BE_TIMED_OUT' }),
      );
    const { user, onDone } = mount({ timeoutMember });
    await screen.findByRole('dialog', { name: 'Aislar temporalmente a Luna' });
    await user.click(screen.getByRole('button', { name: 'Aislar' }));
    expect(await screen.findByText('No se puede aislar a un administrador.')).toBeInTheDocument();
    expect(timeoutMember).toHaveBeenCalledWith('server-1', 'membership-luna', {
      durationSeconds: 60,
      reason: null,
    });
    expect(onDone).not.toHaveBeenCalled();
  });
});

describe('Quitar aislamiento (CA3)', () => {
  it('confirma y levanta el aislamiento por membershipId', async () => {
    const liftMemberTimeout = vi.fn().mockResolvedValue(undefined);
    const { user, onDone } = mount({ liftMemberTimeout }, LiftMemberTimeoutDialog);
    await screen.findByRole('dialog', { name: 'Quitar el aislamiento de Luna' });
    await user.click(screen.getByRole('button', { name: 'Quitar aislamiento' }));
    await waitFor(() => expect(onDone).toHaveBeenCalledOnce());
    expect(liftMemberTimeout).toHaveBeenCalledWith('server-1', 'membership-luna');
  });
});
