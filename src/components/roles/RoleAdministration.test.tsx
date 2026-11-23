import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import {
  ApiError,
  clearServerPermissionsCache,
  clearServerRolesCache,
  clearUserProfilesCache,
  serversApi,
  usersApi,
  useServerRoles,
} from '@discordia/core';
import { renderHook } from '@testing-library/react';
import { AdminPanelHarness } from '../../test/AdminPanelHarness';
import { deferred, hierarchyContext, managementContext } from '../../test/roleFixtures';

let context = managementContext();
const onClose = vi.fn();
const server = { id: 'server-a', name: 'Comunidad', ownerId: 'owner', iconUrl: null };
const page = (id = 'u1') => ({
  data: [{ membershipId: `m-${id}`, userId: id, joinedAt: '2026-10-21T00:00:00Z' }],
  nextCursor: null,
  total: 1,
});
const open = () =>
  render(
    <AdminPanelHarness
      server={server}
      isOwner={context.actor.isOwner}
      onClose={onClose}
      tab="roles"
    />,
  );
const select = async (name = 'Miembros') => {
  const button = await screen.findByRole('button', { name: new RegExp(`^${name}`) });
  fireEvent.click(button);
  await screen.findByRole('heading', { name });
};
beforeEach(() => {
  context = managementContext();
  context.actor.isOwner = true;
  context.roles.forEach((role) => {
    role.capabilities.canEditPermissions = true;
    role.capabilities.requiredPermissions = [];
  });
  clearServerRolesCache();
  clearServerPermissionsCache();
  clearUserProfilesCache();
  onClose.mockReset();
  HTMLDialogElement.prototype.showModal = vi.fn(function (this: HTMLDialogElement) {
    this.setAttribute('open', '');
  });
  HTMLDialogElement.prototype.close = vi.fn(function (this: HTMLDialogElement) {
    this.removeAttribute('open');
  });
  vi.spyOn(window, 'confirm').mockReturnValue(true);
  vi.spyOn(serversApi, 'getRoleManagementContext').mockImplementation(async () =>
    structuredClone(context),
  );
  vi.spyOn(serversApi, 'getDefaultPermissions').mockResolvedValue({
    serverId: server.id,
    permissions: ['VIEW_CHANNEL'],
    canManage: true,
  });
  vi.spyOn(serversApi, 'setDefaultRole').mockImplementation(async (serverId, defaultRoleId) => {
    context.defaultRoleId = defaultRoleId;
    return { serverId, defaultRoleId };
  });
  vi.spyOn(serversApi, 'deleteRole').mockImplementation(async (_serverId, id) => {
    context.roles = context.roles
      .filter((role) => role.id !== id)
      .map((role, index, all) => ({ ...role, position: all.length - index - 1 }));
  });
  vi.spyOn(serversApi, 'listRoleMembers').mockResolvedValue(page());
  vi.spyOn(usersApi, 'getByIds').mockImplementation(async (ids) =>
    ids.map((id) => ({
      id,
      name: id === 'u1' ? 'Ana' : 'Beto',
      avatar_url: id === 'u1' ? 'https://example.test/avatar.png' : null,
    })),
  );
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

it('owner sets, directly replaces and clears the default; labels come only from defaultRoleId', async () => {
  open();
  await select();
  expect(screen.queryByText('Predeterminado')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Establecer como predeterminado' }));
  await screen.findByRole('button', { name: 'Quitar como predeterminado' });
  await screen.findByText('Miembros es ahora el rol predeterminado');
  expect(screen.getAllByText('Predeterminado')).toHaveLength(2);
  expect(screen.getByRole('button', { name: 'Eliminar rol' })).toBeDisabled();
  await select('Gestores');
  fireEvent.click(screen.getByRole('button', { name: 'Establecer como predeterminado' }));
  await waitFor(() => expect(context.defaultRoleId).toBe('Gestores'));
  await screen.findByRole('button', { name: 'Quitar como predeterminado' });
  await screen.findByText('Gestores es ahora el rol predeterminado');
  fireEvent.click(screen.getByRole('button', { name: 'Quitar como predeterminado' }));
  await waitFor(() => expect(context.defaultRoleId).toBeNull());
  await screen.findByRole('button', { name: 'Establecer como predeterminado' });
  await screen.findByText('Gestores ya no es el rol predeterminado');
  expect(screen.queryByText('Predeterminado')).not.toBeInTheDocument();
  expect(vi.mocked(serversApi.setDefaultRole).mock.calls.map((call) => call.slice(0, 2))).toEqual([
    ['server-a', 'members'],
    ['server-a', 'Gestores'],
    ['server-a', null],
  ]);
});

it.each(['administrator', 'manager'])(
  '%s sees the default and can audit superior role members, without changing the default',
  async (kind) => {
    context.actor.isOwner = false;
    context.actor.hasAdministratorRole = kind === 'administrator';
    context.actor.hasManageRolesPermission = kind === 'manager';
    context.actor.highestRolePosition = 0;
    context.defaultRoleId = 'Gestores';
    context.roles[0].capabilities.canEditPermissions = false;
    open();
    await select('Gestores');
    // Las marcas y la pestaña Miembros salen del contexto de administración, que
    // puede llegar después que la lista de roles (y del encabezado del rol).
    await waitFor(() => expect(screen.getAllByText('Predeterminado')).toHaveLength(2));
    expect(screen.queryByRole('button', { name: /como predeterminado/ })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Eliminar rol' })).toBeDisabled();
    fireEvent.click(await screen.findByRole('tab', { name: 'Miembros' }));
    // Miembros y perfiles son dos pedidos más: con la suite completa en paralelo
    // el segundo por defecto no siempre alcanza.
    await screen.findByText('Ana', undefined, { timeout: 3000 });
    expect(screen.getByText('Total: 1')).toBeVisible();
  },
);

it('ordinary members do not get administrative reads or delete actions enabled', async () => {
  context.actor.isOwner = false;
  context.actor.hasAdministratorRole = false;
  context.actor.hasManageRolesPermission = false;
  context.roles.forEach((role) => {
    role.capabilities.canEditPermissions = false;
  });
  open();
  await select();
  expect(screen.queryByRole('tab', { name: 'Miembros' })).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Eliminar rol' })).toBeDisabled();
  expect(serversApi.listRoleMembers).not.toHaveBeenCalled();
});

it('default errors stay visible and never create false success or labels', async () => {
  vi.mocked(serversApi.setDefaultRole).mockRejectedValue(new ApiError('forbidden', 403, null));
  open();
  await select();
  fireEvent.click(screen.getByRole('button', { name: 'Establecer como predeterminado' }));
  await screen.findByText(/No podés hacer este cambio/);
  expect(screen.queryByText('Predeterminado')).not.toBeInTheDocument();
  expect(screen.queryByText('Rol predeterminado actualizado')).not.toBeInTheDocument();
  vi.useFakeTimers();
  act(() => {
    vi.advanceTimersByTime(5000);
  });
  expect(screen.getByText(/No podés hacer este cambio/)).toBeVisible();
});

it('permission drafts survive tabs and block unrelated mutations; changing roles still asks before discarding', async () => {
  open();
  await select();
  const checkbox = screen.getByRole('checkbox', { name: /^Enviar mensajes/ });
  fireEvent.click(checkbox);
  expect(checkbox).toBeChecked();
  expect(screen.getByRole('button', { name: 'Establecer como predeterminado' })).toBeDisabled();
  expect(screen.getByRole('button', { name: 'Eliminar rol' })).toBeDisabled();
  fireEvent.click(screen.getByRole('tab', { name: 'Miembros' }));
  await screen.findByText('Ana');
  fireEvent.click(screen.getByRole('tab', { name: 'Permisos' }));
  expect(screen.getByRole('checkbox', { name: /^Enviar mensajes/ })).toBeChecked();
  expect(window.confirm).not.toHaveBeenCalled();
  vi.mocked(window.confirm).mockReturnValue(false);
  fireEvent.click(screen.getByRole('button', { name: /^Gestores/ }));
  expect(window.confirm).toHaveBeenCalledOnce();
  expect(screen.getByRole('heading', { name: 'Miembros' })).toBeVisible();
});

it('confirmation uses total without fetching every page, and cancel/backdrop/Escape never delete', async () => {
  vi.mocked(serversApi.listRoleMembers).mockResolvedValue({
    ...page(),
    total: 32,
    nextCursor: 'more',
  });
  open();
  await select();
  const opener = screen.getByRole('button', { name: 'Eliminar rol' });
  opener.focus();
  fireEvent.click(opener);
  const dialog = await screen.findByRole('dialog', { name: 'Eliminar rol «Miembros»' });
  await within(dialog).findByText('32 miembros');
  expect(serversApi.listRoleMembers).toHaveBeenCalledWith(
    'server-a',
    'members',
    undefined,
    expect.any(AbortSignal),
    1,
  );
  expect(serversApi.listRoleMembers).toHaveBeenCalledTimes(1);
  expect(within(dialog).getByText(/no se puede deshacer/)).toBeVisible();
  fireEvent.pointerDown(dialog, { button: 0, clientX: -10 });
  fireEvent.pointerUp(dialog, { button: 0, clientX: -10 });
  fireEvent.click(dialog);
  expect(dialog).toBeInTheDocument();
  fireEvent(dialog, new Event('cancel', { bubbles: true, cancelable: true }));
  await waitFor(() => expect(dialog).not.toBeInTheDocument());
  expect(opener).toHaveFocus();
  expect(onClose).not.toHaveBeenCalled();
  fireEvent.click(opener);
  const again = await screen.findByRole('dialog', { name: 'Eliminar rol «Miembros»' });
  fireEvent.click(within(again).getByRole('button', { name: 'Cancelar' }));
  expect(serversApi.deleteRole).not.toHaveBeenCalled();
});

it('deletes once, updates mentions, selects another role and does not restore the removed draft', async () => {
  const write = deferred<void>();
  vi.mocked(serversApi.deleteRole).mockImplementation(async (_serverId, id) => {
    await write.promise;
    context.roles = context.roles.filter((role) => role.id !== id);
  });
  open();
  await select();
  const mentions = renderHook(() => useServerRoles('server-a'));
  fireEvent.click(screen.getByRole('button', { name: 'Eliminar rol' }));
  const dialog = await screen.findByRole('dialog', { name: 'Eliminar rol «Miembros»' });
  const confirm = within(dialog).getByRole('button', { name: 'Eliminar rol' });
  await waitFor(() => expect(confirm).toBeEnabled());
  fireEvent.click(confirm);
  fireEvent.click(confirm);
  expect(serversApi.deleteRole).toHaveBeenCalledTimes(1);
  expect(within(dialog).getByRole('button', { name: 'Cancelar' })).toBeDisabled();
  fireEvent(dialog, new Event('cancel', { bubbles: true, cancelable: true }));
  expect(dialog).toBeInTheDocument();
  await act(async () => write.resolve());
  await screen.findByText('Rol eliminado');
  await screen.findByRole('heading', { name: 'Gestores' });
  expect(mentions.result.current.roles.some((role) => role.id === 'members')).toBe(false);
  expect(screen.queryByRole('button', { name: /^Miembros/ })).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Guardar permisos' })).toBeDisabled();
});

it('deleting the last role shows the empty state without keeping an obsolete editor', async () => {
  context.roles = [context.roles[2]];
  open();
  await select();
  fireEvent.click(screen.getByRole('button', { name: 'Eliminar rol' }));
  const dialog = await screen.findByRole('dialog', { name: 'Eliminar rol «Miembros»' });
  const confirm = within(dialog).getByRole('button', { name: 'Eliminar rol' });
  await waitFor(() => expect(confirm).toBeEnabled());
  fireEvent.click(confirm);
  await screen.findByText('No hay roles en este servidor.');
  expect(screen.queryByRole('button', { name: 'Guardar permisos' })).not.toBeInTheDocument();
});

it('default and deletion cannot discard or mix with a pending order draft', async () => {
  context = hierarchyContext();
  open();
  fireEvent.click(await screen.findByRole('button', { name: 'Subir Bajo' }));
  await select('Bajo');
  expect(screen.getByRole('button', { name: 'Guardar orden' })).toBeVisible();
  expect(screen.getByRole('button', { name: 'Establecer como predeterminado' })).toBeDisabled();
  expect(screen.getByRole('button', { name: 'Eliminar rol' })).toBeDisabled();
  expect(serversApi.setDefaultRole).not.toHaveBeenCalled();
  expect(serversApi.deleteRole).not.toHaveBeenCalled();
});

it.each([403, 404, 409])(
  'handles DELETE %s and refreshes context without success',
  async (status) => {
    vi.mocked(serversApi.deleteRole).mockImplementation(async (_serverId, id) => {
      if (status === 404) context.roles = context.roles.filter((role) => role.id !== id);
      if (status === 409) context.defaultRoleId = id;
      throw new ApiError(
        'backend detail',
        status,
        status === 409 ? { code: 'DEFAULT_ROLE_CANNOT_BE_DELETED' } : null,
      );
    });
    open();
    await select();
    fireEvent.click(screen.getByRole('button', { name: 'Eliminar rol' }));
    const dialog = await screen.findByRole('dialog', { name: 'Eliminar rol «Miembros»' });
    const confirm = within(dialog).getByRole('button', { name: 'Eliminar rol' });
    await waitFor(() => expect(confirm).toBeEnabled());
    fireEvent.click(confirm);
    await screen.findByText(
      status === 409
        ? /Este rol es el predeterminado/
        : status === 404
          ? /El servidor o el rol ya no está disponible/
          : /No podés hacer este cambio/,
    );
    expect(screen.queryByText('Rol eliminado')).not.toBeInTheDocument();
    expect(serversApi.getRoleManagementContext).toHaveBeenCalledTimes(2);
  },
);

it('members paginate and resolve profiles in shared batches, with fallback for missing profiles', async () => {
  vi.mocked(serversApi.listRoleMembers)
    .mockResolvedValueOnce({ ...page(), nextCursor: 'next', total: 2 })
    .mockResolvedValueOnce({ ...page('u2'), total: 2 });
  vi.mocked(usersApi.getByIds)
    .mockResolvedValueOnce([
      { id: 'u1', name: 'Ana', avatar_url: 'https://example.test/avatar.png' },
    ])
    .mockRejectedValueOnce(new Error('Users unavailable'));
  open();
  await select();
  fireEvent.click(screen.getByRole('tab', { name: 'Miembros' }));
  await screen.findByText('Ana');
  expect(
    screen.getByRole('region', { name: 'Miembros de Miembros' }).querySelector('img'),
  ).toHaveAttribute('src', 'https://example.test/avatar.png');
  fireEvent.click(screen.getByRole('button', { name: 'Cargar más' }));
  await screen.findByText('Usuario u2');
  expect(screen.getByText('Ana')).toBeVisible();
  expect(screen.queryByRole('button', { name: 'Cargar más' })).not.toBeInTheDocument();
  expect(vi.mocked(usersApi.getByIds).mock.calls.map((call) => call[0])).toEqual([['u1'], ['u2']]);
});

it('shows empty and recoverable members states without breaking permissions', async () => {
  vi.mocked(serversApi.listRoleMembers)
    .mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValueOnce({ data: [], nextCursor: null, total: 0 });
  open();
  await select();
  fireEvent.click(screen.getByRole('tab', { name: 'Miembros' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Reintentar miembros' }));
  await screen.findByText('Este rol no tiene miembros asignados.');
  fireEvent.click(screen.getByRole('tab', { name: 'Permisos' }));
  expect(screen.getByRole('checkbox', { name: /^Gestionar roles/ })).toBeChecked();
});

it('keeps the title, default setting, tabs, content and a single destructive section in order', async () => {
  open();
  await select();
  const heading = screen.getByRole('heading', { name: 'Miembros' });
  const defaultSection = screen.getByRole('region', { name: 'Rol predeterminado' });
  const tabs = screen.getByRole('tablist', { name: 'Secciones del rol' });
  const permissions = screen.getByRole('tabpanel', { name: 'Permisos' });
  const deletion = screen.getByRole('region', { name: 'Eliminar rol' });
  for (const [before, after] of [
    [heading, defaultSection],
    [defaultSection, tabs],
    [tabs, permissions],
    [permissions, deletion],
  ])
    expect(before.compareDocumentPosition(after) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(
    within(defaultSection).queryByRole('button', { name: 'Eliminar rol' }),
  ).not.toBeInTheDocument();
  expect(tabs).toHaveClass('role-editor-tabs');
  expect(screen.getByRole('tab', { name: 'Permisos' })).not.toHaveClass('secondary-button');
  fireEvent.click(screen.getByRole('tab', { name: 'Miembros' }));
  await screen.findByText('Ana');
  expect(screen.getByRole('region', { name: 'Eliminar rol' })).toBe(deletion);
  expect(screen.getAllByRole('region', { name: 'Eliminar rol' })).toHaveLength(1);
});

it('tabs support arrows and Home/End while retaining permission drafts and focus', async () => {
  open();
  await select();
  fireEvent.click(screen.getByRole('checkbox', { name: /^Enviar mensajes/ }));
  const permissions = screen.getByRole('tab', { name: 'Permisos' });
  permissions.focus();
  fireEvent.keyDown(permissions, { key: 'ArrowRight' });
  const members = screen.getByRole('tab', { name: 'Miembros' });
  expect(members).toHaveFocus();
  expect(members).toHaveAttribute('aria-selected', 'true');
  await screen.findByText('Ana');
  fireEvent.keyDown(members, { key: 'Home' });
  expect(permissions).toHaveFocus();
  expect(screen.getByRole('checkbox', { name: /^Enviar mensajes/ })).toBeChecked();
  fireEvent.keyDown(permissions, { key: 'End' });
  expect(members).toHaveFocus();
  expect(window.confirm).not.toHaveBeenCalled();
});

it('keeps loaded member pages when switching between tabs, without repeating queries', async () => {
  vi.mocked(serversApi.listRoleMembers)
    .mockResolvedValueOnce({ ...page(), nextCursor: 'next', total: 2 })
    .mockResolvedValueOnce({ ...page('u2'), total: 2 });
  open();
  await select();
  fireEvent.click(screen.getByRole('tab', { name: 'Miembros' }));
  await screen.findByText('Ana');
  fireEvent.click(screen.getByRole('button', { name: 'Cargar más' }));
  await screen.findByText('Beto');
  fireEvent.click(screen.getByRole('tab', { name: 'Permisos' }));
  expect(screen.getByText('Ana')).not.toBeVisible();
  fireEvent.click(screen.getByRole('tab', { name: 'Miembros' }));
  expect(screen.getByText('Ana')).toBeVisible();
  expect(screen.getByText('Beto')).toBeVisible();
  expect(serversApi.listRoleMembers).toHaveBeenCalledTimes(2);
});
