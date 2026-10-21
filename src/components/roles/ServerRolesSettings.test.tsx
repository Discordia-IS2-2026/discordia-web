import {
  act,
  cleanup,
  fireEvent,
  render,
  renderHook,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import {
  ApiError,
  clearServerPermissionsCache,
  clearServerRolesCache,
  serversApi,
  useServerRoles,
} from '@discordia/core';
import { ServerSettingsModal } from '../ServerSettingsModal';
import { deferred, managementContext, serverRole } from '../../test/roleFixtures';
import { TestPointerEvent } from '../../test/pointerEvents';

let context = managementContext();
const server = { id: 'server-a', name: 'Comunidad A', ownerId: 'owner', iconUrl: null };
const onClose = vi.fn();
const props = {
  server,
  isOwner: false,
  onClose,
  onOpenOwnershipTransfers: vi.fn(),
  initialSection: 'roles' as const,
};
const open = () => render(<ServerSettingsModal {...props} />);
const selectMembers = async () => {
  const user = userEvent.setup();
  await user.click(await screen.findByRole('button', { name: /^Miembros/ }));
  await screen.findByRole('heading', { name: 'Miembros' });
  return user;
};
const send = () => screen.getByRole('checkbox', { name: /^Enviar mensajes/ });

beforeEach(() => {
  vi.stubGlobal('PointerEvent', TestPointerEvent);
  clearServerRolesCache();
  clearServerPermissionsCache();
  context = managementContext();
  onClose.mockReset();
  vi.spyOn(window, 'confirm').mockReturnValue(true);
  HTMLDialogElement.prototype.showModal = vi.fn(function (this: HTMLDialogElement) {
    this.setAttribute('open', '');
  });
  HTMLDialogElement.prototype.close = vi.fn(function (this: HTMLDialogElement) {
    this.removeAttribute('open');
  });
  vi.spyOn(serversApi, 'getDefaultPermissions').mockImplementation(async (id) => ({
    serverId: id,
    permissions: ['VIEW_CHANNEL'],
    canManage: false,
  }));
  vi.spyOn(serversApi, 'getRoleManagementContext').mockImplementation(async () =>
    structuredClone(context),
  );
  vi.spyOn(serversApi, 'updateRolePermissions').mockImplementation(
    async (_sid, id, permissions) => {
      const role = context.roles.find((item) => item.id === id)!;
      role.permissions = permissions;
      role.updatedAt = '2026-10-20T01:00:00.000Z';
      return structuredClone(role);
    },
  );
  vi.spyOn(serversApi, 'createRole').mockImplementation(async (_sid, name) => {
    context.roles[0].position++;
    const role = { ...serverRole('new', server.id, []), name, position: 2 };
    context.roles.push({
      ...role,
      assignedToActor: false,
      capabilities: { ...context.roles[2].capabilities, requiredPermissions: [] },
    });
    return role;
  });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it('lists descending roles, selects with native buttons and shows uneditable roles in read mode', async () => {
  open();
  const navigation = await screen.findByRole('navigation', { name: 'Roles del servidor' });
  await waitFor(() => expect(within(navigation).getAllByRole('button')).toHaveLength(3));
  expect(
    within(navigation)
      .getAllByRole('button')
      .map((button) => button.textContent),
  ).toEqual([
    expect.stringMatching(/^Gestores/),
    expect.stringMatching(/^Privilegiado/),
    expect.stringMatching(/^Miembros/),
  ]);
  const user = await selectMembers();
  expect(screen.getByRole('button', { name: /^Miembros/ })).toHaveAttribute('aria-pressed', 'true');
  await user.click(screen.getByRole('button', { name: /^Privilegiado/ }));
  expect(screen.getByText(/Este rol está en modo lectura/)).toBeVisible();
  expect(screen.getByRole('checkbox', { name: /^Conectarse a voz/ })).toBeChecked();
  expect(send()).toBeDisabled();
  expect(screen.getByRole('button', { name: 'Guardar permisos' })).toBeDisabled();
});

it('uses selectable and required permissions and submits the COMPLETE replacement', async () => {
  open();
  const user = await selectMembers();
  expect(screen.getByRole('checkbox', { name: /^Gestionar roles/ })).toBeChecked();
  expect(screen.getByRole('checkbox', { name: /^Gestionar roles/ })).toBeDisabled();
  expect(screen.getByRole('checkbox', { name: /^Administrador/ })).toBeDisabled();
  expect(screen.getByRole('checkbox', { name: /^Conectarse a voz/ })).toBeDisabled();
  await user.click(send());
  expect(screen.getByText('Tenés cambios sin guardar.')).toBeVisible();
  await user.click(screen.getByRole('button', { name: 'Guardar permisos' }));
  await screen.findByText('Permisos guardados');
  expect(serversApi.updateRolePermissions).toHaveBeenCalledWith(server.id, 'members', [
    'MANAGE_ROLES',
    'SEND_MESSAGES',
    'VIEW_CHANNEL',
  ]);
  expect(screen.getByRole('button', { name: 'Guardar permisos' })).toBeDisabled();
  const toast = screen.getByText('Permisos guardados');
  expect(toast.closest('.role-order-toast-container')).toHaveAttribute('role', 'status');
  expect(screen.getAllByText('Permisos guardados')).toHaveLength(1);
});

it('cancel restores the full current configuration without writing', async () => {
  open();
  const user = await selectMembers();
  await user.click(send());
  await user.click(screen.getByRole('button', { name: 'Cancelar cambios' }));
  expect(send()).not.toBeChecked();
  expect(screen.queryByText('Tenés cambios sin guardar.')).not.toBeInTheDocument();
  expect(serversApi.updateRolePermissions).not.toHaveBeenCalled();
});

it('protects pending edits on role changes, General navigation, Close, Escape and backdrop', async () => {
  open();
  const user = await selectMembers();
  await user.click(send());
  vi.mocked(window.confirm).mockReturnValue(false);
  await user.click(screen.getByRole('button', { name: /^Gestores/ }));
  expect(screen.getByRole('heading', { name: 'Miembros' })).toBeVisible();
  await user.click(screen.getByRole('button', { name: 'General' }));
  expect(screen.getByRole('heading', { name: 'Miembros' })).toBeVisible();
  await user.click(screen.getByRole('button', { name: 'Cerrar' }));
  fireEvent(screen.getByRole('dialog'), new Event('cancel', { bubbles: true, cancelable: true }));
  const dialog = screen.getByRole('dialog');
  const point = { pointerId: 1, button: 0, clientX: -10, clientY: -10 };
  fireEvent.pointerDown(dialog, point);
  fireEvent.pointerUp(dialog, point);
  fireEvent.click(dialog, point);
  expect(onClose).not.toHaveBeenCalled();
  expect(window.confirm).toHaveBeenCalledTimes(5);
  vi.mocked(window.confirm).mockReturnValue(true);
  await user.click(screen.getByRole('button', { name: 'Cerrar' }));
  expect(onClose).toHaveBeenCalledTimes(1);
});

it('creates with only a trimmed name, selects the new role and updates the open mention cache', async () => {
  open();
  const user = userEvent.setup();
  await user.click(await screen.findByRole('button', { name: 'Crear rol' }));
  const mentions = renderHook(() => useServerRoles(server.id));
  await user.type(screen.getByRole('textbox', { name: 'Nombre del nuevo rol' }), '  Moderadores  ');
  await user.click(screen.getByRole('button', { name: 'Confirmar creación' }));
  await screen.findByRole('heading', { name: 'Moderadores' });
  const toast = screen.getByText('Rol creado');
  expect(toast).toHaveClass('role-order-toast');
  expect(toast.closest('.role-order-toast-container')).toHaveAttribute('aria-live', 'polite');
  expect(screen.getAllByText('Rol creado')).toHaveLength(1);
  expect(screen.queryByText('Rol creado.')).not.toBeInTheDocument();
  expect(serversApi.createRole).toHaveBeenCalledWith(server.id, 'Moderadores');
  expect(mentions.result.current.roles.find((role) => role.id === 'new')?.name).toBe('Moderadores');
  expect(screen.getByRole('button', { name: /^Moderadores/ })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
});

it('validates whitespace and the exact name boundary without sending invalid writes', async () => {
  open();
  const user = userEvent.setup();
  await user.click(await screen.findByRole('button', { name: 'Crear rol' }));
  const input = screen.getByRole('textbox', { name: 'Nombre del nuevo rol' });
  for (const value of ['   ', 'x'.repeat(101)]) {
    fireEvent.change(input, { target: { value } });
    fireEvent.submit(input.closest('form')!);
    expect(screen.getByText('El nombre debe tener entre 1 y 100 caracteres.')).toBeVisible();
    expect(serversApi.createRole).not.toHaveBeenCalled();
  }
  fireEvent.change(input, { target: { value: 'x'.repeat(100) } });
  fireEvent.submit(input.closest('form')!);
  await waitFor(() =>
    expect(serversApi.createRole).toHaveBeenCalledWith(server.id, 'x'.repeat(100)),
  );
});

it('hides creation for a member without capability; empty roles do not break General settings', async () => {
  context.actor.canCreateRoles = false;
  context.roles = [];
  open();
  await screen.findByText('No hay roles en este servidor.');
  expect(screen.queryByRole('button', { name: 'Crear rol' })).not.toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'General' }));
  expect(screen.getByRole('heading', { name: 'Menciones a roles' })).toBeVisible();
});

it.each([400, 403, 500])('HTTP %s preserves the draft and shows a safe error', async (status) => {
  vi.mocked(serversApi.updateRolePermissions).mockRejectedValue(
    new ApiError('private SQL and tokens', status, { detail: 'private SQL and tokens' }),
  );
  open();
  const user = await selectMembers();
  await user.click(send());
  await user.click(screen.getByRole('button', { name: 'Guardar permisos' }));
  await waitFor(() => expect(screen.getByRole('alert')).toBeVisible());
  expect(send()).toBeChecked();
  expect(screen.queryByText(/private SQL and tokens/)).not.toBeInTheDocument();
  expect(screen.queryByText('Permisos guardados')).not.toBeInTheDocument();
  vi.useFakeTimers();
  act(() => vi.advanceTimersByTime(10000));
  expect(screen.getByRole('alert')).toBeVisible();
});

it('a rejected creation refreshes capability and never silently retries the POST', async () => {
  vi.mocked(serversApi.createRole).mockImplementation(async () => {
    context.actor.canCreateRoles = false;
    throw new ApiError('forbidden', 403, null);
  });
  open();
  const user = userEvent.setup();
  await user.click(await screen.findByRole('button', { name: 'Crear rol' }));
  await user.type(screen.getByRole('textbox', { name: 'Nombre del nuevo rol' }), 'New');
  await user.click(screen.getByRole('button', { name: 'Confirmar creación' }));
  await screen.findByText(/No podés hacer este cambio/);
  expect(screen.getByRole('button', { name: 'Confirmar creación' })).toBeDisabled();
  expect(serversApi.createRole).toHaveBeenCalledTimes(1);
  vi.useFakeTimers();
  act(() => vi.advanceTimersByTime(10000));
  expect(screen.getByRole('alert')).toBeVisible();
  expect(screen.queryByText('Rol creado')).not.toBeInTheDocument();
});

it('unknown future permissions are visible and cannot be silently dropped by PUT', async () => {
  context.roles[2].permissions.push('FUTURE_PERMISSION');
  open();
  await selectMembers();
  expect(screen.getByRole('checkbox', { name: /Permiso no reconocido/ })).toBeChecked();
  expect(screen.getByText(/No se eliminarán automáticamente/)).toBeVisible();
  expect(screen.getByRole('button', { name: 'Guardar permisos' })).toBeDisabled();
});

it('load failures are scoped to Roles and can be retried or left for General', async () => {
  vi.mocked(serversApi.getRoleManagementContext).mockRejectedValueOnce(new Error('network'));
  open();
  await screen.findByText('No pudimos cargar la administración de roles.');
  await userEvent.click(screen.getByRole('button', { name: 'Reintentar carga de roles' }));
  await screen.findByRole('button', { name: /^Miembros/ });
  await userEvent.click(screen.getByRole('button', { name: 'General' }));
  expect(screen.getByRole('heading', { name: 'Menciones a roles' })).toBeVisible();
});

it('keyboard selection and Escape preserve dialog focus restoration', async () => {
  function Harness() {
    const [isOpen, setOpen] = useState(false);
    return (
      <>
        <button type="button" onClick={() => setOpen(true)}>
          Abrir ajustes
        </button>
        {isOpen && <ServerSettingsModal {...props} onClose={() => setOpen(false)} />}
      </>
    );
  }
  render(<Harness />);
  const user = userEvent.setup();
  const trigger = screen.getByRole('button', { name: 'Abrir ajustes' });
  await user.click(trigger);
  const roleButton = await screen.findByRole('button', { name: /^Miembros/ });
  roleButton.focus();
  await user.keyboard('{Enter}');
  expect(screen.getByRole('heading', { name: 'Miembros' })).toHaveFocus();
  fireEvent(screen.getByRole('dialog'), new Event('cancel', { bubbles: true, cancelable: true }));
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(trigger).toHaveFocus();
});

it('in-flight saves block accidental closing and duplicate submissions', async () => {
  const pending = deferred<ReturnType<typeof serverRole>>();
  vi.mocked(serversApi.updateRolePermissions).mockReturnValue(pending.promise);
  open();
  const user = await selectMembers();
  await user.click(send());
  await user.dblClick(screen.getByRole('button', { name: 'Guardar permisos' }));
  await user.click(screen.getByRole('button', { name: 'Cerrar' }));
  expect(onClose).not.toHaveBeenCalled();
  expect(serversApi.updateRolePermissions).toHaveBeenCalledTimes(1);
  context.roles[2].permissions.push('SEND_MESSAGES');
  await act(async () => pending.resolve(context.roles[2]));
  await screen.findByText('Permisos guardados');
});

it('creation uses the shared four-second toast and cancelling the compact form never writes', async () => {
  const view = open();
  await screen.findByRole('button', { name: 'Crear rol' });
  vi.useFakeTimers();
  fireEvent.click(screen.getByRole('button', { name: 'Crear rol' }));
  const cancel = screen.getByRole('button', { name: 'Cancelar creación' });
  const confirm = screen.getByRole('button', { name: 'Confirmar creación' });
  expect(cancel.parentElement).toBe(confirm.parentElement);
  expect(cancel).toHaveClass('secondary-button');
  expect(confirm).toHaveClass('primary-button');
  fireEvent.click(cancel);
  expect(serversApi.createRole).not.toHaveBeenCalled();
  expect(screen.queryByText('Rol creado')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Crear rol' }));
  fireEvent.change(screen.getByRole('textbox', { name: 'Nombre del nuevo rol' }), {
    target: { value: 'Moderadores' },
  });
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar creación' }));
  });
  expect(screen.getByText('Rol creado')).toBeVisible();
  act(() => vi.advanceTimersByTime(3999));
  expect(screen.getByText('Rol creado')).toBeVisible();
  act(() => vi.advanceTimersByTime(1));
  expect(screen.queryByText('Rol creado')).not.toBeInTheDocument();
  expect(vi.getTimerCount()).toBe(0);
  view.unmount();
});

it('permission success expires, and starting another edit clears the preceding confirmation', async () => {
  open();
  await selectMembers();
  vi.useFakeTimers();
  fireEvent.click(send());
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Guardar permisos' }));
  });
  expect(screen.getByText('Permisos guardados')).toBeVisible();
  act(() => vi.advanceTimersByTime(4000));
  expect(screen.queryByText('Permisos guardados')).not.toBeInTheDocument();
  fireEvent.click(send());
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Guardar permisos' }));
  });
  expect(screen.getAllByText('Permisos guardados')).toHaveLength(1);
  fireEvent.click(send());
  expect(screen.queryByText('Permisos guardados')).not.toBeInTheDocument();
  expect(vi.getTimerCount()).toBe(0);
});

it('server changes reset selection and discard delayed old responses', async () => {
  const old = deferred<ReturnType<typeof managementContext>>();
  vi.mocked(serversApi.getRoleManagementContext)
    .mockReturnValueOnce(old.promise)
    .mockResolvedValueOnce(managementContext('server-b'));
  const view = open();
  view.rerender(
    <ServerSettingsModal {...props} server={{ ...server, id: 'server-b', name: 'Comunidad B' }} />,
  );
  await screen.findByRole('button', { name: /^Miembros/ });
  await act(async () => old.resolve(managementContext()));
  expect(screen.getByText('Comunidad B')).toBeVisible();
  expect(screen.queryByRole('heading', { name: 'Miembros' })).not.toBeInTheDocument();
  expect(
    screen.getByText('Seleccioná un rol para ver sus permisos generales.'),
  ).toBeInTheDocument();
});
