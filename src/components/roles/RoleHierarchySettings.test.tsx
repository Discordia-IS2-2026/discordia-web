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
  vi.useRealTimers();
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

it('keeps quick capability refreshes silent and preserves the heading, toolbar and list structure', async () => {
  open();
  await ready();
  vi.useFakeTimers();
  const pending = deferred<typeof context>();
  vi.mocked(serversApi.getRoleManagementContext).mockReturnValueOnce(pending.promise);
  const heading = screen.getByRole('heading', { name: 'Roles del servidor' });
  const status = heading.parentElement!.querySelector('.role-capabilities-status')!;
  const navigation = screen.getByRole('navigation', { name: 'Roles del servidor' });
  fireEvent.click(screen.getByRole('button', { name: 'Subir Bajo' }));
  const toolbar = screen
    .getByText('Tenés cambios de orden sin guardar.')
    .closest('.role-order-draft');
  fireEvent.click(screen.getByRole('button', { name: 'Guardar orden' }));
  act(() => vi.advanceTimersByTime(299));
  expect(status).toBeEmptyDOMElement();
  expect(screen.queryByText('Actualizando capacidades…')).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Crear rol' })).toBeDisabled();
  expect(navigation.closest('.roles-settings-layout')).toHaveAttribute('aria-busy', 'true');
  expect(screen.getByRole('heading', { name: 'Roles del servidor' })).toBe(heading);
  expect(screen.getByRole('navigation', { name: 'Roles del servidor' })).toBe(navigation);
  expect(screen.getByText('Tenés cambios de orden sin guardar.').closest('.role-order-draft')).toBe(
    toolbar,
  );
  await act(async () => pending.resolve(structuredClone(context)));
  act(() => vi.advanceTimersByTime(300));
  expect(status).toBeEmptyDOMElement();
  expect(screen.queryByText('Actualizando capacidades…')).not.toBeInTheDocument();
  expect(screen.getByText('Orden de roles guardado')).toBeVisible();
});

it('delays each slow refresh indicator in the existing heading slot while sensitive actions stay blocked', async () => {
  const view = open();
  await ready();
  vi.useFakeTimers();
  const preflight = deferred<typeof context>();
  const write = deferred<{ data: typeof context.roles }>();
  const afterWrite = deferred<typeof context>();
  vi.mocked(serversApi.getRoleManagementContext)
    .mockReturnValueOnce(preflight.promise)
    .mockReturnValueOnce(afterWrite.promise);
  vi.mocked(serversApi.reorderRoles).mockReturnValueOnce(write.promise);
  const heading = screen.getByRole('heading', { name: 'Roles del servidor' });
  const slot = heading.parentElement!.querySelector('.role-capabilities-status')!;
  fireEvent.click(screen.getByRole('button', { name: 'Subir Bajo' }));
  fireEvent.click(screen.getByRole('button', { name: 'Guardar orden' }));
  act(() => vi.advanceTimersByTime(300));
  expect(screen.getByText('Actualizando capacidades…')).toHaveClass('visually-hidden');
  expect(slot.querySelector('.role-capabilities-spinner')).toHaveAttribute('aria-hidden', 'true');
  expect(screen.getAllByText('Actualizando capacidades…')).toHaveLength(1);
  expect(screen.getByRole('button', { name: 'Subir Bajo' })).toBeDisabled();
  await act(async () => preflight.resolve(structuredClone(context)));
  expect(slot).toBeEmptyDOMElement();
  const ids = vi.mocked(serversApi.reorderRoles).mock.calls[0][1];
  context.roles = ids.map((id, index) => ({
    ...context.roles.find((role) => role.id === id)!,
    position: ids.length - index - 1,
  }));
  await act(async () => write.resolve({ data: context.roles }));
  act(() => vi.advanceTimersByTime(299));
  expect(slot).toBeEmptyDOMElement();
  expect(screen.getByRole('button', { name: 'Crear rol' })).toBeDisabled();
  act(() => vi.advanceTimersByTime(1));
  expect(slot).toHaveTextContent('Actualizando capacidades…');
  await act(async () => afterWrite.resolve(structuredClone(context)));
  expect(slot).toBeEmptyDOMElement();
  expect(screen.getByText('Orden de roles guardado')).toBeVisible();
  view.unmount();
  expect(vi.getTimerCount()).toBe(0);
});

it('removes a failed refresh indicator but keeps the error and authoritative recovery visible', async () => {
  open();
  await ready();
  vi.useFakeTimers();
  const pending = deferred<typeof context>();
  vi.mocked(serversApi.getRoleManagementContext).mockImplementationOnce(async () => {
    await pending.promise;
    throw new Error('network');
  });
  fireEvent.click(screen.getByRole('button', { name: 'Subir Bajo' }));
  fireEvent.click(screen.getByRole('button', { name: 'Guardar orden' }));
  act(() => vi.advanceTimersByTime(300));
  expect(screen.getByText('Actualizando capacidades…')).toBeInTheDocument();
  await act(async () => pending.resolve(context));
  act(() => vi.advanceTimersByTime(10000));
  expect(screen.queryByText('Actualizando capacidades…')).not.toBeInTheDocument();
  expect(screen.getByText('No pudimos cargar la administración de roles.')).toBeVisible();
  expect(screen.getByRole('button', { name: 'Reintentar carga de roles' })).toBeEnabled();
  expect(screen.getByRole('button', { name: 'Cargar orden actualizado' })).toBeEnabled();
  expect(screen.getByRole('button', { name: 'Crear rol' })).toBeDisabled();
  expect(screen.queryByText('Orden de roles guardado')).not.toBeInTheDocument();
});

it('cleans delayed indicators on server changes and unmount without leaking old refresh announcements', async () => {
  const view = open();
  await ready();
  vi.useFakeTimers();
  const pending = deferred<typeof context>();
  vi.mocked(serversApi.getRoleManagementContext).mockReturnValueOnce(pending.promise);
  fireEvent.click(screen.getByRole('button', { name: 'Subir Bajo' }));
  fireEvent.click(screen.getByRole('button', { name: 'Guardar orden' }));
  act(() => vi.advanceTimersByTime(200));
  vi.mocked(serversApi.getRoleManagementContext).mockResolvedValueOnce(
    hierarchyContext(true, 'server-b'),
  );
  view.rerender(<ServerRolesSettings serverId="server-b" leaveGuard={{ current: () => true }} />);
  await act(async () => pending.resolve(structuredClone(context)));
  act(() => vi.advanceTimersByTime(1000));
  expect(screen.queryByText('Actualizando capacidades…')).not.toBeInTheDocument();
  const nextRefresh = deferred<typeof context>();
  vi.mocked(serversApi.getRoleManagementContext).mockReturnValueOnce(nextRefresh.promise);
  fireEvent.click(screen.getByRole('button', { name: 'Subir Bajo' }));
  fireEvent.click(screen.getByRole('button', { name: 'Guardar orden' }));
  expect(vi.getTimerCount()).toBe(1);
  view.unmount();
  expect(vi.getTimerCount()).toBe(0);
  await act(async () => nextRefresh.resolve(hierarchyContext(true, 'server-b')));
  expect(vi.getTimerCount()).toBe(0);
});

it('shows a single floating success confirmation for four seconds without leaving inline status text', async () => {
  const view = open();
  await ready();
  vi.useFakeTimers();
  fireEvent.click(screen.getByRole('button', { name: 'Subir Bajo' }));
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Guardar orden' }));
  });
  const message = screen.getByText('Orden de roles guardado');
  expect(screen.getAllByText('Orden de roles guardado')).toHaveLength(1);
  expect(message).toHaveClass('role-order-toast');
  expect(message.closest('[role="status"]')).toHaveAttribute('aria-live', 'polite');
  expect(screen.queryByText('Orden guardado.')).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Crear rol' })).toBeEnabled();
  act(() => vi.advanceTimersByTime(3999));
  expect(message).toBeVisible();
  act(() => vi.advanceTimersByTime(1));
  expect(screen.queryByText('Orden de roles guardado')).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Guardar orden' })).not.toBeInTheDocument();
  expect(vi.getTimerCount()).toBe(0);
  // A second successful save replaces the same local toast; unmount clears its timer.
  fireEvent.click(screen.getByRole('button', { name: 'Subir Bajo' }));
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Guardar orden' }));
  });
  expect(screen.getAllByText('Orden de roles guardado')).toHaveLength(1);
  view.unmount();
  expect(vi.getTimerCount()).toBe(0);
});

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
  await screen.findByText('Orden de roles guardado');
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
  expect(screen.getByText('Orden restaurado.')).toHaveClass('visually-hidden');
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
  expect(screen.queryByText('Orden de roles guardado')).not.toBeInTheDocument();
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
  await screen.findByText('Orden de roles guardado');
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
  await screen.findByText('Orden de roles guardado');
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
    expect(screen.queryByText('Orden de roles guardado')).not.toBeInTheDocument();
    vi.useFakeTimers();
    act(() => vi.advanceTimersByTime(10_000));
    expect(screen.getByRole('alert')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Cargar orden actualizado' })).toBeEnabled();
    vi.useRealTimers();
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
  await screen.findByText('Orden de roles guardado');
});
