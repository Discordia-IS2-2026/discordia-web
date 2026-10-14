import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiError, clearUserProfilesCache, usersApi } from '@discordia/core';
import type { ServerBan, ServerSummary } from '@discordia/core';
import type * as CoreNamespace from '@discordia/core';
import { BansModal } from './BansModal';

const mocks = vi.hoisted(() => ({
  listBans: vi.fn(),
  revokeBan: vi.fn(),
}));

vi.mock('@discordia/core', async (importOriginal) => {
  const actual = await importOriginal<typeof CoreNamespace>();
  return {
    ...actual,
    serversApi: { listBans: mocks.listBans, revokeBan: mocks.revokeBan },
  };
});

const ownerId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const bannedId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const otherBannedId = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const server: ServerSummary = {
  id: '11111111-1111-4111-8111-111111111111',
  name: 'Discordia',
  iconUrl: null,
  ownerId,
};

const ban = (id: string, userId: string, reason: string | null = null): ServerBan => ({
  id,
  serverId: server.id,
  userId,
  bannedBy: ownerId,
  reason,
  createdAt: '2026-10-04T12:00:00.000Z',
});

const apiError = (status: number) => new ApiError('error', status, { detail: 'error' });

beforeEach(() => {
  clearUserProfilesCache();
  vi.spyOn(usersApi, 'getByIds').mockResolvedValue([
    { id: ownerId, name: 'Ana Owner', avatar_url: null },
    { id: bannedId, name: 'Beto Baneado', avatar_url: null },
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
  vi.clearAllMocks();
  clearUserProfilesCache();
});

describe('BansModal', () => {
  it('muestra el estado vacío', async () => {
    mocks.listBans.mockResolvedValue({ data: [], nextCursor: null });

    render(<BansModal onClose={vi.fn()} server={server} />);

    expect(await screen.findByText('No hay usuarios baneados.')).toBeVisible();
    expect(mocks.listBans).toHaveBeenCalledWith(server.id, undefined, expect.any(AbortSignal));
  });

  it('lista los baneos con quién baneó y el motivo', async () => {
    mocks.listBans.mockResolvedValue({
      data: [ban('ban-1', bannedId, 'spam'), ban('ban-2', otherBannedId)],
      nextCursor: null,
    });

    render(<BansModal onClose={vi.fn()} server={server} />);

    const rows = await screen.findAllByRole('listitem');
    expect(rows).toHaveLength(2);
    expect(await within(rows[0]!).findByText('Beto Baneado')).toBeVisible();
    expect(within(rows[0]!).getByText('Ana Owner')).toBeVisible();
    expect(within(rows[0]!).getByText('spam')).toBeVisible();
    expect(within(rows[1]!).getByText(otherBannedId.slice(0, 8))).toBeVisible();
    expect(within(rows[1]!).getByText('Sin motivo')).toBeVisible();
  });

  it('revoca con confirmación, saca al usuario de la lista y no lo re-agrega', async () => {
    const user = userEvent.setup();
    mocks.listBans.mockResolvedValue({ data: [ban('ban-1', bannedId)], nextCursor: null });
    mocks.revokeBan.mockResolvedValue(undefined);

    render(<BansModal onClose={vi.fn()} server={server} />);
    await user.click(await screen.findByRole('button', { name: 'Revocar baneo de Beto Baneado' }));

    const dialog = screen.getByRole('dialog', { name: 'Revocar baneo' });
    expect(dialog).toHaveTextContent('No se lo agregará automáticamente');
    expect(mocks.revokeBan).not.toHaveBeenCalled();
    await user.click(within(dialog).getByRole('button', { name: 'Revocar baneo' }));

    expect(mocks.revokeBan).toHaveBeenCalledWith(server.id, bannedId);
    expect(await screen.findByRole('status')).toHaveTextContent(
      'Se revocó el baneo de Beto Baneado',
    );
    expect(screen.getByText('No hay usuarios baneados.')).toBeVisible();
  });

  it('volver cancela la revocación', async () => {
    const user = userEvent.setup();
    mocks.listBans.mockResolvedValue({ data: [ban('ban-1', bannedId)], nextCursor: null });

    render(<BansModal onClose={vi.fn()} server={server} />);
    await user.click(await screen.findByRole('button', { name: /Revocar baneo de/ }));
    await user.click(screen.getByRole('button', { name: 'Volver' }));

    expect(mocks.revokeBan).not.toHaveBeenCalled();
    expect(screen.getAllByRole('listitem')).toHaveLength(1);
  });

  it('si el baneo ya no existe (404) lo saca de la lista y avisa', async () => {
    const user = userEvent.setup();
    mocks.listBans.mockResolvedValue({ data: [ban('ban-1', bannedId)], nextCursor: null });
    mocks.revokeBan.mockRejectedValue(apiError(404));

    render(<BansModal onClose={vi.fn()} server={server} />);
    await user.click(await screen.findByRole('button', { name: /Revocar baneo de/ }));
    await user.click(screen.getByRole('button', { name: 'Revocar baneo' }));

    expect(await screen.findByRole('status')).toHaveTextContent('ya no estaba baneado');
    expect(screen.queryAllByRole('listitem')).toHaveLength(0);
  });

  it('sin permiso (403) muestra el error y mantiene la confirmación', async () => {
    const user = userEvent.setup();
    mocks.listBans.mockResolvedValue({ data: [ban('ban-1', bannedId)], nextCursor: null });
    mocks.revokeBan.mockRejectedValue(apiError(403));

    render(<BansModal onClose={vi.fn()} server={server} />);
    await user.click(await screen.findByRole('button', { name: /Revocar baneo de/ }));
    await user.click(screen.getByRole('button', { name: 'Revocar baneo' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'No tenés permiso para revocar baneos en este servidor.',
    );
    expect(screen.getByRole('button', { name: 'Revocar baneo' })).toBeEnabled();
  });

  it('muestra en español la falta de permiso al cargar', async () => {
    mocks.listBans.mockRejectedValue(apiError(403));

    render(<BansModal onClose={vi.fn()} server={server} />);

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'No tenés permiso para moderar este servidor.',
    );
  });

  it('muestra en español la sesión vencida al revocar', async () => {
    const user = userEvent.setup();
    mocks.listBans.mockResolvedValue({ data: [ban('ban-1', bannedId)], nextCursor: null });
    mocks.revokeBan.mockRejectedValue(apiError(401));

    render(<BansModal onClose={vi.fn()} server={server} />);
    await user.click(await screen.findByRole('button', { name: /Revocar baneo de/ }));
    await user.click(screen.getByRole('button', { name: 'Revocar baneo' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Tu sesión expiró. Volvé a iniciar sesión para continuar.',
    );
  });

  it('permite reintentar si falla la carga', async () => {
    const user = userEvent.setup();
    mocks.listBans
      .mockRejectedValueOnce(new Error('network down'))
      .mockResolvedValueOnce({ data: [ban('ban-1', bannedId)], nextCursor: null });

    render(<BansModal onClose={vi.fn()} server={server} />);
    expect(await screen.findByRole('alert')).toHaveTextContent('No se pudieron cargar los baneos.');
    await user.click(screen.getByRole('button', { name: 'Reintentar' }));

    expect(await screen.findAllByRole('listitem')).toHaveLength(1);
  });

  it('carga la página siguiente sin duplicar', async () => {
    const user = userEvent.setup();
    mocks.listBans
      .mockResolvedValueOnce({ data: [ban('ban-1', bannedId)], nextCursor: 'cursor-1' })
      .mockResolvedValueOnce({
        data: [ban('ban-1', bannedId), ban('ban-2', otherBannedId)],
        nextCursor: null,
      });

    render(<BansModal onClose={vi.fn()} server={server} />);
    await user.click(await screen.findByRole('button', { name: 'Cargar más' }));

    await waitFor(() => expect(screen.getAllByRole('listitem')).toHaveLength(2));
    expect(mocks.listBans).toHaveBeenLastCalledWith(server.id, 'cursor-1');
    expect(screen.queryByRole('button', { name: 'Cargar más' })).not.toBeInTheDocument();
  });
});
