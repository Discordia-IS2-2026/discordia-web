import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { Channel } from '@discordia/core';
import { serversApi } from '@discordia/core';
import { channelPermissionsSnapshot } from '../test/channelPermissionsFixtures';
import { EditChannelModal } from './EditChannelModal';

const channel: Channel = {
  id: 'channel-a',
  serverId: 'server-a',
  name: 'general',
  type: 'TEXT',
  topic: 'Conversaciones',
  categoryId: null,
  position: 0,
  createdAt: '2026-01-01T00:00:00Z',
};
const setup = (section: 'general' | 'permissions' = 'general', type: 'TEXT' | 'VOICE' = 'TEXT') => {
  vi.mocked(serversApi.getChannelPermissions).mockResolvedValue(
    channelPermissionsSnapshot(channel.id, type),
  );
  const props = {
    channel: { ...channel, type },
    categories: [],
    initialSection: section,
    onClose: vi.fn(),
    onDelete: vi.fn(),
    onSaved: vi.fn(),
    onSave: vi.fn().mockResolvedValue({ ...channel, name: 'nuevo' }),
  };
  const view = render(<EditChannelModal {...props} />);
  return { ...view, props };
};
beforeEach(() => {
  vi.spyOn(serversApi, 'getChannelPermissions').mockResolvedValue(channelPermissionsSnapshot());
  HTMLDialogElement.prototype.showModal = vi.fn(function (this: HTMLDialogElement) {
    this.setAttribute('open', '');
  });
  HTMLDialogElement.prototype.close = vi.fn(function (this: HTMLDialogElement) {
    this.removeAttribute('open');
  });
  vi.spyOn(window, 'confirm').mockReturnValue(true);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

it.each(['TEXT', 'VOICE'] as const)(
  'opens %s General with the existing form and functional delete action',
  (type) => {
    const { props } = setup('general', type);
    expect(
      screen.getByText(`· Canal de ${type === 'TEXT' ? 'texto' : 'voz'}`, { exact: false }),
    ).toBeVisible();
    expect(screen.getByRole('button', { name: 'General' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('textbox', { name: 'Nombre del canal' })).toHaveValue('general');
    expect(screen.getByRole('textbox', { name: 'Tema del canal' })).toHaveValue('Conversaciones');
    expect(screen.getByRole('combobox', { name: 'Categoría' })).toHaveValue('');
    fireEvent.click(screen.getByRole('button', { name: 'Eliminar canal' }));
    expect(props.onDelete).toHaveBeenCalledTimes(1);
  },
);

it('opens Permissions directly with the simple editor and an explicitly unavailable advanced view', async () => {
  const { props } = setup('permissions');
  expect(screen.getByRole('button', { name: 'Permisos' })).toHaveAttribute('aria-pressed', 'true');
  const section = screen.getByRole('region', { name: 'Permisos del canal' });
  expect(within(section).getByText(/vista avanzada todavía no está disponible/)).toBeVisible();
  expect(await within(section).findByRole('combobox', { name: 'Rol del servidor' })).toBeVisible();
  expect(
    within(section).queryByRole('button', { name: 'Guardar cambios' }),
  ).not.toBeInTheDocument();
  expect(props.onSave).not.toHaveBeenCalled();
});

it('keeps the General draft across tabs and saves only supported changed fields', async () => {
  const { props } = setup();
  const user = userEvent.setup();
  fireEvent.change(screen.getByRole('textbox', { name: 'Nombre del canal' }), {
    target: { value: 'nuevo' },
  });
  await user.click(screen.getByRole('button', { name: 'Permisos' }));
  await user.click(screen.getByRole('button', { name: 'General' }));
  expect(screen.getByRole('textbox', { name: 'Nombre del canal' })).toHaveValue('nuevo');
  await user.click(screen.getByRole('button', { name: 'Guardar cambios' }));
  await waitFor(() =>
    expect(props.onSaved).toHaveBeenCalledWith(expect.objectContaining({ name: 'nuevo' }), false),
  );
  expect(props.onSave).toHaveBeenCalledWith({ name: 'nuevo' });
});

it('keeps failed edits visible and protects unsaved changes on Escape', async () => {
  const { props } = setup();
  props.onSave.mockRejectedValue(new Error('network'));
  fireEvent.change(screen.getByRole('textbox', { name: 'Nombre del canal' }), {
    target: { value: 'nuevo' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('No se pudo actualizar el canal.');
  vi.mocked(window.confirm).mockReturnValue(false);
  fireEvent(screen.getByRole('dialog'), new Event('cancel', { bubbles: true, cancelable: true }));
  expect(props.onClose).not.toHaveBeenCalled();
  expect(screen.getByRole('textbox', { name: 'Nombre del canal' })).toHaveValue('nuevo');
});

it('closes on Escape and restores focus to its original trigger', async () => {
  function Harness() {
    const [open, setOpen] = useState(false);
    return (
      <>
        <button onClick={() => setOpen(true)}>Opciones del canal</button>
        {open && (
          <EditChannelModal
            channel={channel}
            categories={[]}
            onClose={() => setOpen(false)}
            onSave={vi.fn()}
            onSaved={vi.fn()}
            onDelete={vi.fn()}
          />
        )}
      </>
    );
  }
  render(<Harness />);
  const trigger = screen.getByRole('button', { name: 'Opciones del canal' });
  await userEvent.click(trigger);
  expect(screen.getByRole('button', { name: 'Cerrar' })).toHaveFocus();
  fireEvent(screen.getByRole('dialog'), new Event('cancel', { bubbles: true, cancelable: true }));
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(trigger).toHaveFocus();
});
