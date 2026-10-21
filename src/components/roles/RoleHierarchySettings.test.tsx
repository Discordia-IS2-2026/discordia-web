import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import {
  ApiError,
  clearServerRolesCache,
  clearServerPermissionsCache,
  serversApi,
} from '@discordia/core';
import { hierarchyContext, deferred } from '../../test/roleFixtures';
import { TestPointerEvent } from '../../test/pointerEvents';
import { ServerRolesSettings } from './ServerRolesSettings';
import { ServerSettingsModal } from '../ServerSettingsModal';

let context = hierarchyContext();
beforeEach(() => {
  vi.stubGlobal('PointerEvent', TestPointerEvent);
  clearServerRolesCache();
  clearServerPermissionsCache();
  context = hierarchyContext();
  vi.spyOn(window, 'confirm').mockReturnValue(true);
  vi.spyOn(serversApi, 'getRoleManagementContext').mockImplementation(async () =>
    structuredClone(context),
  );
  vi.spyOn(serversApi, 'getDefaultPermissions').mockResolvedValue({
    serverId: 'server-a',
    permissions: [],
    canManage: false,
    actorPermissions: [],
  });
  vi.spyOn(serversApi, 'reorderRoles').mockImplementation(async (_serverId, ids) => {
    context.roles = ids.map((id, index) => ({
      ...context.roles.find((role) => role.id === id)!,
      position: ids.length - index - 1,
      updatedAt: '2026-10-20T01:00:00.000Z',
    }));
    return { data: context.roles };
  });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});
const open = () =>
  render(<ServerRolesSettings serverId="server-a" leaveGuard={{ current: () => true }} />);
const names = () =>
  within(screen.getByRole('navigation', { name: 'Roles del servidor' }))
    .getAllByRole('listitem')
    .map((row) => row.querySelector('strong')?.textContent);
const ready = async () => {
  await screen.findByRole('button', { name: 'Subir Bajo' });
};

it('keeps multiple moves local, preserves selection and Cancel restores the backend order without HTTP writes', async () => {
  open();
  await ready();
  const user = userEvent.setup();
  expect(names()).toEqual(['Superior', 'Alto', 'Protegido', 'Medio', 'Bajo']);
  await user.click(screen.getByRole('button', { name: /^Bajo/ }));
  await user.click(screen.getByRole('button', { name: 'Subir Bajo' }));
  await user.click(screen.getByRole('button', { name: 'Subir Bajo' }));
  expect(names()).toEqual(['Superior', 'Alto', 'Bajo', 'Protegido', 'Medio']);
  expect(screen.getByRole('button', { name: /^Bajo/ })).toHaveAttribute('aria-pressed', 'true');
  expect(serversApi.reorderRoles).not.toHaveBeenCalled();
  expect(screen.getByText(/Bajo: posición 3 de 5/)).toHaveClass('visually-hidden');
  expect(screen.getAllByText('Tenés cambios de orden sin guardar.')).toHaveLength(1);
  expect(
    screen.queryByRole('button', { name: 'Cargar orden actualizado' }),
  ).not.toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Cancelar' }));
  expect(names()).toEqual(['Superior', 'Alto', 'Protegido', 'Medio', 'Bajo']);
  expect(screen.queryByRole('button', { name: 'Guardar orden' })).not.toBeInTheDocument();
  expect(screen.getByRole('heading', { name: 'Bajo' })).toBeVisible();
  expect(serversApi.reorderRoles).not.toHaveBeenCalled();
});

it('supports whole-card drag/drop without selecting the dragged role and saves the complete order once', async () => {
  open();
  await ready();
  const user = userEvent.setup();
  const source = screen.getByRole('button', { name: /^Bajo/ });
  fireEvent.pointerDown(source, { button: 0, clientX: 10, clientY: 10 });
  fireEvent.pointerMove(source, { clientX: 10, clientY: 20 });
  const destination = screen.getByRole('button', { name: /^Superior/ }).closest('li')!;
  fireEvent.pointerMove(destination, { clientX: 10, clientY: 40 });
  expect(screen.getByText('Soltar aquí')).toBeVisible();
  expect(destination).toHaveAttribute('data-drop-edge', 'before');
  fireEvent.pointerUp(destination, { clientX: 10, clientY: 40 });
  expect(names()).toEqual(['Bajo', 'Superior', 'Alto', 'Protegido', 'Medio']);
  expect(screen.queryByRole('heading', { name: 'Bajo' })).not.toBeInTheDocument();
  expect(serversApi.reorderRoles).not.toHaveBeenCalled();
  await user.dblClick(screen.getByRole('button', { name: 'Guardar orden' }));
  await screen.findByText('Orden guardado.');
  expect(serversApi.reorderRoles).toHaveBeenCalledTimes(1);
  expect(serversApi.reorderRoles).toHaveBeenCalledWith(
    'server-a',
    ['Bajo', 'Superior', 'Alto', 'Protegido', 'Medio'],
    expect.any(AbortSignal),
  );
  expect(names()).toEqual(['Bajo', 'Superior', 'Alto', 'Protegido', 'Medio']);
});

it('supports moving exclusively with keyboard buttons and returns to a clean order', async () => {
  open();
  await ready();
  const user = userEvent.setup();
  screen.getByRole('button', { name: 'Subir Bajo' }).focus();
  await user.keyboard('[Space]');
  expect(names()).toEqual(['Superior', 'Alto', 'Protegido', 'Bajo', 'Medio']);
  screen.getByRole('button', { name: 'Bajar Bajo' }).focus();
  await user.keyboard('{Enter}');
  expect(names()).toEqual(['Superior', 'Alto', 'Protegido', 'Medio', 'Bajo']);
  expect(screen.getByText('Orden restaurado.')).toBeVisible();
  expect(screen.queryByRole('button', { name: 'Guardar orden' })).not.toBeInTheDocument();
  expect(serversApi.reorderRoles).not.toHaveBeenCalled();
});

it('does not reuse a draft or a pending save after switching servers', async () => {
  const other = hierarchyContext(true, 'server-b');
  other.roles = other.roles.map((role) => ({
    ...role,
    id: `${role.id}-b`,
    name: `${role.name} B`,
  }));
  vi.mocked(serversApi.getRoleManagementContext).mockImplementation(async (id) =>
    structuredClone(id === 'server-a' ? context : other),
  );
  const pending = deferred<{ data: typeof context.roles }>();
  vi.mocked(serversApi.reorderRoles).mockReturnValueOnce(pending.promise);
  const view = open();
  await ready();
  const user = userEvent.setup();
  await user.click(screen.getByRole('button', { name: 'Subir Bajo' }));
  await user.click(screen.getByRole('button', { name: 'Guardar orden' }));
  await waitFor(() => expect(serversApi.reorderRoles).toHaveBeenCalledTimes(1));
  view.rerender(<ServerRolesSettings serverId="server-b" leaveGuard={{ current: () => true }} />);
  await screen.findByRole('button', { name: 'Subir Bajo B' });
  await act(async () => pending.resolve({ data: context.roles }));
  expect(names()).toEqual(['Superior B', 'Alto B', 'Protegido B', 'Medio B', 'Bajo B']);
  expect(screen.queryByRole('button', { name: 'Guardar orden' })).not.toBeInTheDocument();
  expect(screen.queryByText('Orden guardado.')).not.toBeInTheDocument();
});

it('uses sparse eligible positions for buttons and rejects drag/drop on protected roles', async () => {
  context = hierarchyContext(false);
  open();
  await ready();
  const user = userEvent.setup();
  expect(screen.getByRole('button', { name: /^Protegido/ }).closest('li')).not.toHaveClass(
    'is-movable',
  );
  expect(screen.queryByRole('button', { name: 'Subir Superior' })).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Subir Alto' })).toBeDisabled();
  await user.click(screen.getByRole('button', { name: 'Subir Medio' }));
  expect(names()).toEqual(['Superior', 'Medio', 'Protegido', 'Alto', 'Bajo']);
  const source = screen.getByRole('button', { name: /^Bajo/ });
  fireEvent.pointerDown(source, { button: 0, clientX: 10, clientY: 10 });
  fireEvent.pointerMove(source, { clientX: 10, clientY: 20 });
  fireEvent.pointerUp(screen.getByRole('button', { name: /^Protegido/ }).closest('li')!, {
    clientX: 10,
    clientY: 40,
  });
  expect(names()).toEqual(['Superior', 'Medio', 'Protegido', 'Alto', 'Bajo']);
  await user.click(screen.getByRole('button', { name: 'Guardar orden' }));
  await screen.findByText('Orden guardado.');
  expect(serversApi.reorderRoles).toHaveBeenCalledWith(
    'server-a',
    ['Superior', 'Medio', 'Protegido', 'Alto', 'Bajo'],
    expect.any(AbortSignal),
  );
});

it('preserves a permissions draft while moving, saving and canceling role order', async () => {
  open();
  await ready();
  const user = userEvent.setup();
  await user.click(screen.getByRole('button', { name: /^Bajo/ }));
  const checkbox = screen.getByRole('checkbox', { name: 'Enviar mensajes' });
  await user.click(checkbox);
  await user.click(screen.getByRole('button', { name: 'Subir Bajo' }));
  expect(checkbox).toBeChecked();
  expect(checkbox).toBeDisabled();
  await user.click(screen.getByRole('button', { name: 'Guardar orden' }));
  await screen.findByText('Orden guardado.');
  expect(checkbox).toBeChecked();
  expect(checkbox).toBeEnabled();
  expect(screen.getByRole('button', { name: 'Guardar permisos' })).toBeEnabled();
  await user.click(screen.getByRole('button', { name: 'Bajar Bajo' }));
  await user.click(screen.getByRole('button', { name: 'Cancelar' }));
  expect(checkbox).toBeChecked();
});

it.each([400, 403, 409, 500])(
  'preserves failed drafts for HTTP %s and offers authoritative recovery',
  async (status) => {
    vi.mocked(serversApi.reorderRoles).mockRejectedValueOnce(
      new ApiError('private detail', status, null),
    );
    open();
    await ready();
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Subir Bajo' }));
    await user.click(screen.getByRole('button', { name: 'Guardar orden' }));
    await screen.findByRole('alert');
    expect(screen.queryByText('Orden guardado.')).not.toBeInTheDocument();
    expect(screen.queryByText('private detail')).not.toBeInTheDocument();
    expect(names()).toEqual(['Superior', 'Alto', 'Protegido', 'Bajo', 'Medio']);
    await user.click(screen.getByRole('button', { name: 'Cargar orden actualizado' }));
    await screen.findByText('Orden restaurado.');
    expect(names()).toEqual(['Superior', 'Alto', 'Protegido', 'Medio', 'Bajo']);
  },
);

it('detects remote additions and reorders in the preflight, without overwriting them', async () => {
  open();
  await ready();
  const user = userEvent.setup();
  await user.click(screen.getByRole('button', { name: 'Subir Bajo' }));
  context.roles = [...context.roles]
    .reverse()
    .map((role, index) => ({ ...role, position: 4 - index }));
  await user.click(screen.getByRole('button', { name: 'Guardar orden' }));
  await screen.findByText(/Los roles o sus capacidades cambiaron/);
  expect(serversApi.reorderRoles).not.toHaveBeenCalled();
  expect(screen.getByRole('button', { name: 'Guardar orden' })).toBeDisabled();
  await user.click(screen.getByRole('button', { name: 'Cargar orden actualizado' }));
  await screen.findByText('Orden restaurado.');
  expect(names()).toEqual(['Bajo', 'Medio', 'Protegido', 'Alto', 'Superior']);
});

it('blocks duplicate saves, movements and close while saving; warns on unsaved order', async () => {
  const pending = deferred<{ data: typeof context.roles }>();
  vi.mocked(serversApi.reorderRoles).mockReturnValueOnce(pending.promise);
  HTMLDialogElement.prototype.showModal = function () {
    this.setAttribute('open', '');
  };
  HTMLDialogElement.prototype.close = function () {
    this.removeAttribute('open');
  };
  const close = vi.fn();
  render(
    <ServerSettingsModal
      server={{ id: 'server-a', name: 'Server', ownerId: 'owner', iconUrl: null }}
      isOwner
      onClose={close}
      onOpenOwnershipTransfers={vi.fn()}
      initialSection="roles"
    />,
  );
  await ready();
  const user = userEvent.setup();
  await user.click(screen.getByRole('button', { name: 'Subir Bajo' }));
  vi.mocked(window.confirm).mockReturnValue(false);
  await user.click(screen.getByRole('button', { name: 'Cerrar' }));
  expect(close).not.toHaveBeenCalled();
  await user.dblClick(screen.getByRole('button', { name: 'Guardar orden' }));
  await waitFor(() => expect(serversApi.reorderRoles).toHaveBeenCalledTimes(1));
  expect(screen.getByRole('button', { name: 'Subir Bajo' })).toBeDisabled();
  await user.click(screen.getByRole('button', { name: 'Cerrar' }));
  expect(close).not.toHaveBeenCalled();
  context.roles = ['Superior', 'Alto', 'Protegido', 'Bajo', 'Medio'].map((id, index) => ({
    ...context.roles.find((role) => role.id === id)!,
    position: 4 - index,
  }));
  await act(async () => pending.resolve({ data: context.roles }));
  await screen.findByText('Orden guardado.');
});
