import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ApiError, serversApi } from '@discordia/core';
import { EditChannelModal } from './EditChannelModal';
import { channelPermissionsSnapshot } from '../test/channelPermissionsFixtures';
import { deferred } from '../test/roleFixtures';
import { TestPointerEvent } from '../test/pointerEvents';

let snapshot = channelPermissionsSnapshot();
const channel = {
  id: 'channel-a',
  serverId: 'server-a',
  name: 'general',
  type: 'TEXT' as const,
  topic: null,
  categoryId: null,
  position: 0,
  createdAt: '',
};
const open = (general = true, permissions = true) => {
  const props = {
    channel: { ...channel, type: snapshot.channelType },
    categories: [],
    canEditGeneral: general,
    canEditPermissions: permissions,
    initialSection: 'permissions' as const,
    onClose: vi.fn(),
    onDelete: vi.fn(),
    onSave: vi.fn().mockResolvedValue({ ...channel, name: 'Nuevo' }),
    onSaved: vi.fn(),
  };
  return { ...render(<EditChannelModal {...props} />), props };
};
const radio = (permission: string, decision: string) =>
  within(screen.getByRole('group', { name: permission })).getByRole('radio', { name: decision });
beforeEach(() => {
  vi.stubGlobal('PointerEvent', TestPointerEvent);
  snapshot = channelPermissionsSnapshot();
  HTMLDialogElement.prototype.showModal = vi.fn(function (this: HTMLDialogElement) {
    this.setAttribute('open', '');
  });
  HTMLDialogElement.prototype.close = vi.fn(function (this: HTMLDialogElement) {
    this.removeAttribute('open');
  });
  vi.spyOn(window, 'confirm').mockReturnValue(true);
  vi.spyOn(serversApi, 'getChannelPermissions').mockImplementation(async () =>
    structuredClone(snapshot),
  );
  vi.spyOn(serversApi, 'batchChannelPermissions').mockImplementation(async (_sid, _cid, body) => {
    for (const change of body.changes) {
      const role = snapshot.data.find((r) => r.roleId === change.roleId)!;
      Object.assign(
        role,
        'reset' in change
          ? { configured: false, allow: [], deny: [] }
          : { configured: true, allow: change.allow, deny: change.deny },
      );
    }
    snapshot.version++;
    return structuredClone(snapshot);
  });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it.each(['TEXT', 'VOICE'] as const)(
  'renders only backend-provided %s permissions, ordered roles and native tri-state radios',
  async (type) => {
    snapshot = channelPermissionsSnapshot('channel-a', type);
    snapshot.data.reverse();
    open();
    await screen.findByRole('combobox', { name: 'Rol del servidor' });
    expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual(['Rol 0', 'Rol 1']);
    expect(radio('Ver canales', 'Permitir')).toBeChecked();
    expect(
      screen.queryByRole('group', {
        name: type === 'TEXT' ? 'Conectarse a voz' : 'Enviar mensajes',
      }),
    ).not.toBeInTheDocument();
    if (type === 'TEXT')
      expect(screen.getByRole('group', { name: 'Mencionar roles' })).toBeVisible();
    expect(screen.getAllByRole('radio')).toHaveLength(snapshot.availablePermissions.length * 3);
  },
);

it('keeps drafts across roles and tabs, defers reset and sends exactly one complete batch', async () => {
  open();
  await screen.findByRole('combobox', { name: 'Rol del servidor' });
  const user = userEvent.setup();
  await user.click(radio('Enviar mensajes', 'Denegar'));
  fireEvent.change(screen.getByRole('combobox', { name: 'Rol del servidor' }), {
    target: { value: 'role-1' },
  });
  await user.click(radio('Ver canales', 'Permitir'));
  await user.click(screen.getByRole('button', { name: 'General' }));
  fireEvent.change(screen.getByRole('textbox', { name: 'Nombre del canal' }), {
    target: { value: 'Nuevo' },
  });
  await user.click(screen.getByRole('button', { name: 'Permisos' }));
  expect(radio('Ver canales', 'Permitir')).toBeChecked();
  fireEvent.change(screen.getByRole('combobox', { name: 'Rol del servidor' }), {
    target: { value: 'role-0' },
  });
  expect(radio('Enviar mensajes', 'Denegar')).toBeChecked();
  await user.click(screen.getByRole('button', { name: 'Restablecer permisos del rol' }));
  expect(radio('Ver canales', 'Heredar')).toBeChecked();
  expect(serversApi.batchChannelPermissions).not.toHaveBeenCalled();
  await user.click(screen.getByRole('button', { name: 'Guardar cambios' }));
  await screen.findByText('Permisos del canal guardados');
  expect(serversApi.batchChannelPermissions).toHaveBeenCalledTimes(1);
  expect(serversApi.batchChannelPermissions).toHaveBeenCalledWith(
    'server-a',
    'channel-a',
    {
      expectedVersion: 5,
      changes: [
        { roleId: 'role-0', reset: true },
        { roleId: 'role-1', allow: ['VIEW_CHANNEL'], deny: [] },
      ],
    },
    expect.any(AbortSignal),
  );
  expect(screen.queryByRole('button', { name: 'Guardar cambios' })).not.toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'General' }));
  expect(screen.getByRole('textbox', { name: 'Nombre del canal' })).toHaveValue('Nuevo');
});

it('cancels only permissions, undo restores a reset and General saving does not silently discard permissions', async () => {
  const { props } = open();
  await screen.findByRole('combobox', { name: 'Rol del servidor' });
  fireEvent.click(screen.getByRole('button', { name: 'Restablecer permisos del rol' }));
  fireEvent.click(screen.getByRole('button', { name: 'Deshacer cambios de este rol' }));
  expect(radio('Ver canales', 'Permitir')).toBeChecked();
  expect(screen.queryByRole('button', { name: 'Guardar cambios' })).not.toBeInTheDocument();
  fireEvent.click(radio('Enviar mensajes', 'Denegar'));
  fireEvent.click(screen.getByRole('button', { name: 'General' }));
  fireEvent.change(screen.getByRole('textbox', { name: 'Nombre del canal' }), {
    target: { value: 'Nuevo' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }));
  await waitFor(() =>
    expect(props.onSaved).toHaveBeenCalledWith(expect.objectContaining({ name: 'Nuevo' }), true),
  );
  fireEvent.click(screen.getByRole('button', { name: 'Permisos' }));
  fireEvent.click(screen.getByRole('button', { name: 'Cancelar cambios' }));
  expect(radio('Enviar mensajes', 'Heredar')).toBeChecked();
  expect(serversApi.batchChannelPermissions).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'General' }));
  expect(screen.getByRole('textbox', { name: 'Nombre del canal' })).toHaveValue('Nuevo');
});

it('retains conflict drafts and reloads only after confirmed discard, without remote comparison or automatic writes', async () => {
  vi.mocked(serversApi.batchChannelPermissions).mockRejectedValue(
    new ApiError('conflict', 409, { code: 'CHANNEL_PERMISSIONS_VERSION_CONFLICT' }),
  );
  open();
  await screen.findByRole('combobox', { name: 'Rol del servidor' });
  fireEvent.click(radio('Enviar mensajes', 'Denegar'));
  fireEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }));
  await screen.findByText(
    'Otro administrador modificó los permisos de este canal. Tus cambios no se guardaron',
  );
  snapshot.version = 7;
  expect(
    screen.queryByRole('button', { name: 'Consultar estado actualizado' }),
  ).not.toBeInTheDocument();
  expect(screen.queryByText(/Estado remoto consultado/)).not.toBeInTheDocument();
  expect(serversApi.getChannelPermissions).toHaveBeenCalledTimes(1);
  expect(radio('Enviar mensajes', 'Denegar')).toBeChecked();
  expect(screen.getByRole('button', { name: 'Guardar cambios' })).toBeDisabled();
  expect(screen.queryByText('Permisos del canal guardados')).not.toBeInTheDocument();
  vi.mocked(window.confirm).mockReturnValue(false);
  fireEvent.click(screen.getByRole('button', { name: 'Descartar cambios y actualizar' }));
  expect(radio('Enviar mensajes', 'Denegar')).toBeChecked();
  expect(serversApi.getChannelPermissions).toHaveBeenCalledTimes(1);
  expect(serversApi.batchChannelPermissions).toHaveBeenCalledTimes(1);
  vi.mocked(window.confirm).mockReturnValue(true);
  fireEvent.click(screen.getByRole('button', { name: 'Descartar cambios y actualizar' }));
  await waitFor(() => expect(radio('Enviar mensajes', 'Heredar')).toBeChecked());
  expect(screen.queryByText(/Otro administrador modificó/)).not.toBeInTheDocument();
  expect(serversApi.getChannelPermissions).toHaveBeenCalledTimes(2);
  expect(serversApi.batchChannelPermissions).toHaveBeenCalledTimes(1);
});

it('blocks duplicate saves and uses an expiring floating toast without changing the progress slot', async () => {
  const pending = deferred<ReturnType<typeof channelPermissionsSnapshot>>();
  vi.mocked(serversApi.batchChannelPermissions).mockReturnValue(pending.promise);
  const view = open();
  await screen.findByRole('combobox', { name: 'Rol del servidor' });
  const slot = document.querySelector('.channel-permissions-progress');
  fireEvent.click(radio('Enviar mensajes', 'Permitir'));
  fireEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }));
  fireEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }));
  expect(serversApi.batchChannelPermissions).toHaveBeenCalledTimes(1);
  expect(slot).toHaveTextContent('Guardando…');
  expect(screen.getByRole('button', { name: 'Cerrar' })).toBeDisabled();
  vi.useFakeTimers();
  await act(async () => pending.resolve({ ...snapshot, version: 6 }));
  const toast = screen.getByText('Permisos del canal guardados');
  expect(toast.closest('.role-order-toast-container')).not.toBeNull();
  expect(document.querySelector('.channel-permissions-progress')).toBe(slot);
  act(() => vi.advanceTimersByTime(4000));
  expect(screen.queryByText('Permisos del canal guardados')).not.toBeInTheDocument();
  view.unmount();
  expect(vi.getTimerCount()).toBe(0);
});

it('prevents unknown permission loss and enforces read-only General separately from channel administration', async () => {
  snapshot.data[0].allow.push('FUTURE_PERMISSION');
  open(false, true);
  await screen.findByRole('combobox', { name: 'Rol del servidor' });
  expect(screen.getByText(/No se borrarán automáticamente/)).toBeVisible();
  expect(radio('Ver canales', 'Permitir')).toBeDisabled();
  expect(screen.getByRole('button', { name: 'Restablecer permisos del rol' })).toBeDisabled();
  fireEvent.click(screen.getByRole('button', { name: 'General' }));
  expect(screen.getByRole('textbox', { name: 'Nombre del canal' })).toBeDisabled();
  expect(screen.queryByRole('button', { name: 'Guardar cambios' })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Eliminar canal' })).not.toBeInTheDocument();
});

it('protects dirty modal closure and anchor navigation, but permits role/tab selection', async () => {
  const { props } = open();
  await screen.findByRole('combobox', { name: 'Rol del servidor' });
  fireEvent.click(radio('Enviar mensajes', 'Denegar'));
  vi.mocked(window.confirm).mockReturnValue(false);
  fireEvent.click(screen.getByRole('button', { name: 'Cerrar' }));
  fireEvent(screen.getByRole('dialog'), new Event('cancel', { bubbles: true, cancelable: true }));
  expect(props.onClose).not.toHaveBeenCalled();
  const anchor = document.createElement('a');
  anchor.href = '/servers/other';
  document.body.append(anchor);
  const event = new MouseEvent('click', { bubbles: true, cancelable: true });
  anchor.dispatchEvent(event);
  expect(event.defaultPrevented).toBe(true);
  anchor.remove();
  const unload = new Event('beforeunload', { cancelable: true });
  window.dispatchEvent(unload);
  expect(unload.defaultPrevented).toBe(true);
  expect(serversApi.batchChannelPermissions).not.toHaveBeenCalled();
});

it('routes backdrop closure through the same draft confirmation and prevents closure during batch saving', async () => {
  const { props } = open();
  await screen.findByRole('combobox', { name: 'Rol del servidor' });
  const dialog = screen.getByRole('dialog');
  const clickBackdrop = () => {
    const point = { button: 0, pointerId: 1, clientX: -10, clientY: -10 };
    fireEvent.pointerDown(dialog, point);
    fireEvent.pointerUp(dialog, point);
    fireEvent.click(dialog, point);
  };
  fireEvent.click(radio('Enviar mensajes', 'Denegar'));
  vi.mocked(window.confirm).mockReturnValue(false);
  clickBackdrop();
  expect(props.onClose).not.toHaveBeenCalled();
  expect(radio('Enviar mensajes', 'Denegar')).toBeChecked();
  vi.mocked(window.confirm).mockReturnValue(true);
  clickBackdrop();
  expect(props.onClose).toHaveBeenCalledTimes(1);
  props.onClose.mockClear();
  vi.mocked(window.confirm).mockClear();
  const pending = deferred<ReturnType<typeof channelPermissionsSnapshot>>();
  vi.mocked(serversApi.batchChannelPermissions).mockReturnValue(pending.promise);
  fireEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }));
  clickBackdrop();
  fireEvent(dialog, new Event('cancel', { bubbles: true, cancelable: true }));
  expect(props.onClose).not.toHaveBeenCalled();
  expect(window.confirm).not.toHaveBeenCalled();
  await act(async () => pending.resolve({ ...snapshot, version: 6 }));
});

it('separates role actions from the pending channel toolbar, which disappears on cancellation', async () => {
  open();
  await screen.findByRole('combobox', { name: 'Rol del servidor' });
  expect(
    screen.queryByRole('group', { name: 'Cambios de permisos del canal' }),
  ).not.toBeInTheDocument();
  const roleActions = screen.getByRole('group', { name: 'Acciones del rol seleccionado' });
  expect(
    within(roleActions).getByRole('button', { name: 'Restablecer permisos del rol' }),
  ).toBeVisible();
  fireEvent.click(radio('Enviar mensajes', 'Denegar'));
  expect(
    within(roleActions).getByRole('button', { name: 'Deshacer cambios de este rol' }),
  ).toBeVisible();
  const toolbar = screen.getByRole('group', { name: 'Cambios de permisos del canal' });
  expect(toolbar).not.toContainElement(roleActions);
  expect(toolbar).not.toContainElement(screen.getByRole('button', { name: 'Cerrar' }));
  expect(within(toolbar).getByText('Cambios sin guardar')).toBeVisible();
  fireEvent.click(within(toolbar).getByRole('button', { name: 'Cancelar cambios' }));
  expect(
    screen.queryByRole('group', { name: 'Cambios de permisos del canal' }),
  ).not.toBeInTheDocument();
  expect(serversApi.batchChannelPermissions).not.toHaveBeenCalled();
});

it('keeps a network error and the draft visible, and permits a deliberate retry without reloading', async () => {
  vi.mocked(serversApi.batchChannelPermissions).mockRejectedValueOnce(
    new TypeError('Failed to fetch'),
  );
  open();
  await screen.findByRole('combobox', { name: 'Rol del servidor' });
  fireEvent.click(radio('Enviar mensajes', 'Denegar'));
  fireEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }));
  await screen.findByRole('alert');
  expect(screen.getByRole('button', { name: 'Guardar cambios' })).toBeEnabled();
  expect(radio('Enviar mensajes', 'Denegar')).toBeChecked();
  vi.useFakeTimers();
  act(() => vi.advanceTimersByTime(5000));
  expect(screen.getByRole('alert')).toBeVisible();
  vi.useRealTimers();
  fireEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }));
  await screen.findByText('Permisos del canal guardados');
  expect(serversApi.batchChannelPermissions).toHaveBeenCalledTimes(2);
  expect(serversApi.getChannelPermissions).toHaveBeenCalledTimes(1);
});

// Arma 51 roles con sus permisos: en la suite completa tarda más que los 5 s por defecto.
it('blocks over-limit role batches without splitting requests or discarding drafts', async () => {
  snapshot = channelPermissionsSnapshot('channel-a', 'TEXT', 51);
  open();
  await screen.findByRole('combobox', { name: 'Rol del servidor' });
  for (const role of snapshot.data) {
    fireEvent.change(screen.getByRole('combobox', { name: 'Rol del servidor' }), {
      target: { value: role.roleId },
    });
    fireEvent.click(radio('Ver canales', 'Denegar'));
  }
  expect(screen.getByText(/hasta 50 roles/)).toBeVisible();
  expect(screen.getByRole('button', { name: 'Guardar cambios' })).toBeDisabled();
  expect(serversApi.batchChannelPermissions).not.toHaveBeenCalled();
}, 20_000);

it('supports radio-group keyboard navigation with accessible permission names and descriptions', async () => {
  open();
  await screen.findByRole('combobox', { name: 'Rol del servidor' });
  const allow = radio('Ver canales', 'Permitir');
  allow.focus();
  await userEvent.setup().keyboard('{ArrowRight}');
  const inherit = radio('Ver canales', 'Heredar');
  expect(inherit).toHaveFocus();
  expect(inherit).toBeChecked();
  expect(inherit).toHaveAccessibleDescription(/Permite acceder a los canales/);
  expect(screen.getByRole('button', { name: 'Guardar cambios' })).toBeEnabled();
});

it('shows the serialized-size limit near the operation and keeps the role draft editable', async () => {
  snapshot.data[0].roleId = 'é'.repeat(9000);
  open();
  await screen.findByRole('combobox', { name: 'Rol del servidor' });
  fireEvent.click(radio('Enviar mensajes', 'Denegar'));
  expect(screen.getByText(/superan los 16 KiB/)).toBeVisible();
  expect(screen.getByRole('button', { name: 'Guardar cambios' })).toBeDisabled();
  expect(radio('Enviar mensajes', 'Denegar')).toBeChecked();
  expect(radio('Enviar mensajes', 'Heredar')).toBeEnabled();
  expect(serversApi.batchChannelPermissions).not.toHaveBeenCalled();
});

it('Gestionar mensajes is a known override of text channels, next to Fijar mensajes', async () => {
  snapshot.availablePermissions = ['VIEW_CHANNEL', 'PIN_MESSAGES', 'MANAGE_MESSAGES'];
  snapshot.data[0]!.deny = ['MANAGE_MESSAGES'];
  snapshot.data[0]!.configured = true;
  open();
  await screen.findByRole('combobox', { name: 'Rol del servidor' });
  expect(screen.getByRole('group', { name: 'Fijar mensajes' })).toBeVisible();
  expect(radio('Gestionar mensajes', 'Denegar')).toBeChecked();
  await userEvent.click(radio('Gestionar mensajes', 'Permitir'));
  expect(radio('Gestionar mensajes', 'Permitir')).toBeChecked();
});
