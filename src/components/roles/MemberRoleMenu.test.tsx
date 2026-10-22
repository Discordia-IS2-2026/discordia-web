import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ApiError, clearServerPermissionsCache, serversApi } from '@discordia/core';
import type { MemberRoleUnavailableReason } from '@discordia/core';
import { memberRoleContext } from '../../test/memberRoleFixtures';
import { MemberRoleMenu } from './MemberRoleMenu';

beforeEach(() => {
  clearServerPermissionsCache();
  vi.spyOn(serversApi, 'getMemberRoles').mockImplementation(async (serverId, membershipId) =>
    memberRoleContext(serverId, membershipId),
  );
  vi.spyOn(serversApi, 'assignMemberRole').mockResolvedValue(undefined);
  vi.spyOn(serversApi, 'removeMemberRole').mockResolvedValue(undefined);
  vi.spyOn(serversApi, 'getDefaultPermissions').mockResolvedValue({
    serverId: 'server',
    permissions: [],
    canManage: false,
    actorPermissions: [],
  });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});
const mount = () =>
  render(
    <div role="menu" tabIndex={-1}>
      <MemberRoleMenu serverId="server" membershipId="membership" actorId="actor" />
    </div>,
  );
const assignTrigger = () => screen.getByRole('menuitem', { name: /^Dar rol/ });
const removeTrigger = () => screen.getByRole('menuitem', { name: /^Quitar rol/ });

it('opens both cascading menus with all roles, backend order and readable disabled reasons', async () => {
  mount();
  const user = userEvent.setup();
  await waitFor(() => expect(assignTrigger()).toBeEnabled());
  await user.click(assignTrigger());
  const menu = screen.getByRole('menu', { name: 'Dar rol' });
  expect(
    within(menu)
      .getAllByRole('menuitem')
      .map((item) => item.textContent),
  ).toEqual([
    '← Volver',
    'AdministradorEl rol está fuera de tu jerarquía',
    'MiembroYa tiene este rol',
    'Lector',
  ]);
  expect(within(menu).getByRole('menuitem', { name: /^Administrador/ })).toBeDisabled();
  expect(
    within(menu).getByRole('menuitem', { name: /^Administrador/ }),
  ).toHaveAccessibleDescription('El rol está fuera de tu jerarquía');
  await user.click(removeTrigger());
  const remove = screen.getByRole('menu', { name: 'Quitar rol' });
  expect(within(remove).getByRole('menuitem', { name: 'Miembro' })).toBeEnabled();
  expect(within(remove).getByRole('menuitem', { name: /^Lector/ })).toBeDisabled();
  expect(within(remove).getByText('No tiene este rol')).toBeVisible();
});

it('translates all backend denial codes without showing internal codes', async () => {
  const reasons: [MemberRoleUnavailableReason, string][] = [
    ['MISSING_MANAGE_ROLES_PERMISSION', 'No tenés permiso para gestionar roles'],
    ['TARGET_PROTECTED', 'No podés modificar los roles de este miembro'],
    ['INSUFFICIENT_ROLE_HIERARCHY', 'El rol está fuera de tu jerarquía'],
    ['ROLE_PERMISSIONS_OUT_OF_SCOPE', 'El rol contiene permisos que no podés administrar'],
    ['ROLE_ALREADY_ASSIGNED', 'Ya tiene este rol'],
    ['ROLE_NOT_ASSIGNED', 'No tiene este rol'],
  ];
  const context = memberRoleContext();
  context.roles = [
    ...reasons.map(([reason], index) => ({
      ...context.roles[0]!,
      roleId: `role-${index}`,
      name: `Rol ${index}`,
      assignUnavailableReason: reason,
    })),
    context.roles[2]!,
  ];
  vi.mocked(serversApi.getMemberRoles).mockResolvedValue(context);
  mount();
  await waitFor(() => expect(assignTrigger()).toBeEnabled());
  await userEvent.click(assignTrigger());
  for (const [code, text] of reasons) {
    expect(screen.getByText(text)).toBeVisible();
    expect(screen.queryByText(code)).not.toBeInTheDocument();
  }
});

it('uses keyboard to open, navigate and close the submenu and returns focus to its trigger', async () => {
  mount();
  const user = userEvent.setup();
  await waitFor(() => expect(assignTrigger()).toBeEnabled());
  assignTrigger().focus();
  await user.keyboard('{ArrowRight}{End}');
  expect(screen.getByRole('menuitem', { name: 'Lector' })).toHaveFocus();
  await user.keyboard('{ArrowUp}');
  expect(screen.getByRole('menuitem', { name: '← Volver' })).toHaveFocus();
  await user.keyboard('{Escape}');
  expect(screen.queryByRole('menu', { name: 'Dar rol' })).not.toBeInTheDocument();
  expect(assignTrigger()).toHaveFocus();
  await user.keyboard('{Enter}');
  expect(screen.getByRole('menu', { name: 'Dar rol' })).toBeVisible();
  await user.keyboard('{ArrowLeft}');
  expect(assignTrigger()).toHaveFocus();
});

it('disables unavailable main entries, distinguishes loading, empty lists and retryable errors', async () => {
  let resolve!: (value: ReturnType<typeof memberRoleContext>) => void;
  vi.mocked(serversApi.getMemberRoles).mockReturnValueOnce(
    new Promise((done) => {
      resolve = done;
    }),
  );
  mount();
  expect(screen.getByText('Cargando roles…')).toBeVisible();
  expect(assignTrigger()).toBeDisabled();
  fireEvent.click(assignTrigger());
  expect(screen.queryByRole('menu', { name: 'Dar rol' })).not.toBeInTheDocument();
  await act(async () => resolve({ ...memberRoleContext(), roles: [] }));
  expect(screen.getByText('No hay roles en este servidor.')).toBeVisible();
  expect(removeTrigger()).toBeDisabled();
  cleanup();
  vi.mocked(serversApi.getMemberRoles).mockRejectedValueOnce(new Error('network'));
  mount();
  await screen.findByRole('alert');
  expect(assignTrigger()).toBeDisabled();
  await userEvent.click(screen.getByRole('menuitem', { name: 'Reintentar roles' }));
  await waitFor(() => expect(assignTrigger()).toBeEnabled());
});

it('keeps both entries disabled when no mutation is available to the actor', async () => {
  const context = memberRoleContext();
  context.roles = context.roles.map((role) => ({
    ...role,
    canAssign: false,
    canRemove: false,
    assignUnavailableReason: 'TARGET_PROTECTED',
    removeUnavailableReason: 'TARGET_PROTECTED',
  }));
  vi.mocked(serversApi.getMemberRoles).mockResolvedValue(context);
  mount();
  await waitFor(() => expect(screen.queryByText('Cargando roles…')).not.toBeInTheDocument());
  expect(assignTrigger()).toBeDisabled();
  expect(removeTrigger()).toBeDisabled();
  fireEvent.click(removeTrigger());
  expect(screen.queryByRole('menu', { name: 'Quitar rol' })).not.toBeInTheDocument();
});

it('assigns only after confirmation, blocks duplicates, refreshes the recipient and permits removal', async () => {
  let finish!: () => void;
  vi.mocked(serversApi.assignMemberRole).mockReturnValueOnce(
    new Promise<void>((resolve) => {
      finish = resolve;
    }),
  );
  const context = memberRoleContext();
  const updated = {
    ...context,
    roles: context.roles.map((role) =>
      role.roleId === 'available'
        ? {
            ...role,
            assigned: true,
            canAssign: false,
            canRemove: true,
            assignUnavailableReason: 'ROLE_ALREADY_ASSIGNED' as const,
            removeUnavailableReason: null,
          }
        : role,
    ),
  };
  vi.mocked(serversApi.getMemberRoles)
    .mockResolvedValueOnce(context)
    .mockResolvedValueOnce(updated)
    .mockResolvedValueOnce(context);
  mount();
  const user = userEvent.setup();
  await waitFor(() => expect(assignTrigger()).toBeEnabled());
  await user.click(assignTrigger());
  const item = screen.getByRole('menuitem', { name: 'Lector' });
  await user.dblClick(item);
  expect(serversApi.assignMemberRole).toHaveBeenCalledTimes(1);
  expect(serversApi.assignMemberRole).toHaveBeenCalledWith(
    'server',
    'membership',
    'available',
    expect.any(AbortSignal),
  );
  expect(item).toBeDisabled();
  expect(screen.queryByText('Rol asignado.')).not.toBeInTheDocument();
  await act(async () => finish());
  await screen.findByText('Rol asignado.');
  await waitFor(() => expect(removeTrigger()).toBeEnabled());
  expect(serversApi.getDefaultPermissions).toHaveBeenCalledWith('server');
  await user.click(removeTrigger());
  await user.click(
    within(screen.getByRole('menu', { name: 'Quitar rol' })).getByRole('menuitem', {
      name: 'Lector',
    }),
  );
  await screen.findByText('Rol quitado.');
  expect(serversApi.removeMemberRole).toHaveBeenCalledWith(
    'server',
    'membership',
    'available',
    expect.any(AbortSignal),
  );
  expect(serversApi.getMemberRoles).toHaveBeenCalledTimes(3);
});

it('preserves the menu and shows a safe 403 error while reloading capabilities', async () => {
  vi.mocked(serversApi.assignMemberRole).mockRejectedValueOnce(
    new ApiError('sensitive internal detail', 403, null),
  );
  mount();
  const user = userEvent.setup();
  await waitFor(() => expect(assignTrigger()).toBeEnabled());
  await user.click(assignTrigger());
  await user.click(screen.getByRole('menuitem', { name: 'Lector' }));
  await screen.findByText(
    'No podés hacer este cambio. El rol está protegido o tus permisos cambiaron.',
  );
  expect(screen.queryByText('sensitive internal detail')).not.toBeInTheDocument();
  expect(screen.getByRole('menu', { name: 'Dar rol' })).toBeVisible();
  await waitFor(() => expect(serversApi.getMemberRoles).toHaveBeenCalledTimes(2));
});

it('positions a submenu inside a narrow viewport', async () => {
  vi.spyOn(window, 'innerWidth', 'get').mockReturnValue(240);
  mount();
  await waitFor(() => expect(assignTrigger()).toBeEnabled());
  await userEvent.click(assignTrigger());
  const submenu = screen.getByRole('menu', { name: 'Dar rol' });
  expect(parseFloat(submenu.style.left)).toBeGreaterThanOrEqual(8);
  expect(parseFloat(submenu.style.left)).toBeLessThanOrEqual(16);
});
