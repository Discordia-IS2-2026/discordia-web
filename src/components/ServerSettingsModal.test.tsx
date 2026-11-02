import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiError } from '@discordia/core';
import type { DefaultPermissions, ServerSummary } from '@discordia/core';
import type * as CoreNamespace from '@discordia/core';
import { ServerSettingsModal } from './ServerSettingsModal';

const mocks = vi.hoisted(() => ({
  getDefaultPermissions: vi.fn(),
  updateDefaultPermissions: vi.fn(),
  getActivityMetrics: vi.fn(),
  getMemberGrowth: vi.fn(),
}));

vi.mock('@discordia/core', async (importOriginal) => {
  const actual = await importOriginal<typeof CoreNamespace>();
  return {
    ...actual,
    serversApi: {
      ...actual.serversApi,
      getDefaultPermissions: mocks.getDefaultPermissions,
      updateDefaultPermissions: mocks.updateDefaultPermissions,
      getActivityMetrics: mocks.getActivityMetrics,
      getMemberGrowth: mocks.getMemberGrowth,
    },
  };
});

const server: ServerSummary = {
  id: '11111111-1111-4111-8111-111111111111',
  name: 'Discordia',
  iconUrl: null,
  ownerId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
};

const defaults = (permissions: string[], canManage = true): DefaultPermissions => ({
  serverId: server.id,
  permissions,
  canManage,
});

const renderModal = () =>
  render(
    <ServerSettingsModal
      isOwner={false}
      onClose={vi.fn()}
      onOpenOwnershipTransfers={vi.fn()}
      server={server}
    />,
  );

const mentionRolesToggle = () =>
  screen.findByRole('checkbox', { name: /permitir que los miembros mencionen roles/i });

const mentionEveryoneToggle = () =>
  screen.findByRole('checkbox', { name: /mencionen a todo el servidor/i });

beforeEach(() => {
  mocks.getDefaultPermissions.mockReset();
  mocks.updateDefaultPermissions.mockReset();
  mocks.getActivityMetrics.mockReset();
  mocks.getMemberGrowth.mockReset();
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
});

describe('ServerSettingsModal: acceso a métricas (CA3)', () => {
  it('no ofrece Actividad ni consulta métricas a un miembro sin administración', async () => {
    mocks.getDefaultPermissions.mockResolvedValue(defaults(['VIEW_CHANNEL'], false));
    renderModal();

    await mentionRolesToggle();
    expect(screen.queryByRole('button', { name: 'Actividad' })).not.toBeInTheDocument();
    expect(screen.queryByText('Actividad del servidor')).not.toBeInTheDocument();
    expect(mocks.getActivityMetrics).not.toHaveBeenCalled();
    expect(mocks.getMemberGrowth).not.toHaveBeenCalled();
  });

  it('ofrece Actividad a quien tiene canManage', async () => {
    mocks.getDefaultPermissions.mockResolvedValue(defaults(['VIEW_CHANNEL'], true));
    mocks.getActivityMetrics.mockResolvedValue({
      serverId: server.id,
      period: '7d',
      from: '2026-10-23T00:00:00.000Z',
      to: '2026-10-30T00:00:00.000Z',
      activeMembers: 0,
      messagesSent: 0,
      newMembers: 0,
      hasActivity: false,
    });
    mocks.getMemberGrowth.mockResolvedValue({
      serverId: server.id,
      period: '7d',
      from: '2026-10-24',
      to: '2026-10-30',
      points: [],
    });
    renderModal();

    await userEvent.setup().click(await screen.findByRole('button', { name: 'Actividad' }));
    expect(await screen.findByText('Actividad del servidor')).toBeInTheDocument();
    expect(mocks.getActivityMetrics).toHaveBeenCalledWith(server.id, '7d', expect.any(AbortSignal));
    expect(mocks.getMemberGrowth).toHaveBeenCalledWith(server.id, '7d', expect.any(AbortSignal));
  });
});

describe('ServerSettingsModal: menciones a roles (CA2)', () => {
  it('muestra el permiso vigente y permite revocarlo', async () => {
    const user = userEvent.setup();
    mocks.getDefaultPermissions.mockResolvedValue(defaults(['MENTION_ROLES']));
    mocks.updateDefaultPermissions.mockResolvedValue(defaults([]));
    renderModal();

    const toggle = await mentionRolesToggle();
    expect(mocks.getDefaultPermissions).toHaveBeenCalledWith(server.id);
    expect(toggle).toBeChecked();

    await user.click(toggle);

    expect(mocks.updateDefaultPermissions).toHaveBeenCalledWith(server.id, []);
    await waitFor(() => expect(toggle).not.toBeChecked());
  });

  it('vuelve a conceder el permiso conservando los demás', async () => {
    const user = userEvent.setup();
    mocks.getDefaultPermissions.mockResolvedValue(defaults(['VIEW_CHANNEL']));
    mocks.updateDefaultPermissions.mockResolvedValue(defaults(['VIEW_CHANNEL', 'MENTION_ROLES']));
    renderModal();

    const toggle = await mentionRolesToggle();
    expect(toggle).not.toBeChecked();

    await user.click(toggle);

    expect(mocks.updateDefaultPermissions).toHaveBeenCalledWith(server.id, [
      'VIEW_CHANNEL',
      'MENTION_ROLES',
    ]);
    await waitFor(() => expect(toggle).toBeChecked());
  });

  it('deshabilita el toggle para quien no es owner ni administrador', async () => {
    mocks.getDefaultPermissions.mockResolvedValue(defaults(['MENTION_ROLES'], false));
    renderModal();

    const toggle = await mentionRolesToggle();
    expect(toggle).toBeDisabled();
    expect(
      screen.getByText('Solo el dueño o un administrador puede cambiar esta opción.'),
    ).toBeInTheDocument();
  });

  it('revierte el cambio y muestra el error si el servidor rechaza el PUT', async () => {
    const user = userEvent.setup();
    mocks.getDefaultPermissions.mockResolvedValue(defaults(['MENTION_ROLES']));
    mocks.updateDefaultPermissions.mockRejectedValue(new ApiError('forbidden', 403, null));
    renderModal();

    const toggle = await mentionRolesToggle();
    await user.click(toggle);

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'No tienes permiso para hacer esto.',
    );
    await waitFor(() => expect(toggle).toBeChecked());
  });

  it('mantiene @everyone apagado por defecto y permite activarlo (CA3)', async () => {
    const user = userEvent.setup();
    mocks.getDefaultPermissions.mockResolvedValue(defaults(['VIEW_CHANNEL']));
    mocks.updateDefaultPermissions.mockResolvedValue(
      defaults(['VIEW_CHANNEL', 'MENTION_EVERYONE']),
    );
    renderModal();

    const toggle = await mentionEveryoneToggle();
    expect(toggle).not.toBeChecked();

    await user.click(toggle);

    expect(mocks.updateDefaultPermissions).toHaveBeenCalledWith(server.id, [
      'VIEW_CHANNEL',
      'MENTION_EVERYONE',
    ]);
    await waitFor(() => expect(toggle).toBeChecked());
  });

  it('revoca @everyone sin tocar los demás permisos (CA3)', async () => {
    const user = userEvent.setup();
    mocks.getDefaultPermissions.mockResolvedValue(
      defaults(['VIEW_CHANNEL', 'MENTION_ROLES', 'MENTION_EVERYONE']),
    );
    mocks.updateDefaultPermissions.mockResolvedValue(defaults(['VIEW_CHANNEL', 'MENTION_ROLES']));
    renderModal();

    const toggle = await mentionEveryoneToggle();
    expect(toggle).toBeChecked();

    await user.click(toggle);

    expect(mocks.updateDefaultPermissions).toHaveBeenCalledWith(server.id, [
      'VIEW_CHANNEL',
      'MENTION_ROLES',
    ]);
    await waitFor(() => expect(toggle).not.toBeChecked());
  });

  it('deshabilita el toggle de @everyone para quien no puede gestionar (CA3)', async () => {
    mocks.getDefaultPermissions.mockResolvedValue(defaults([], false));
    renderModal();

    expect(await mentionEveryoneToggle()).toBeDisabled();
  });

  it('muestra un error si no se pudieron cargar los permisos', async () => {
    mocks.getDefaultPermissions.mockRejectedValue(new Error('boom'));
    renderModal();

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'No pudimos cargar los permisos del servidor.',
    );
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
  });
});
