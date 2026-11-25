import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { ApiError, SERVER_PERMISSIONS } from '@discordia/core';
import { RolePermissionsEditor } from './RolePermissionsEditor';
import { serverRole } from '../../test/roleFixtures';
import { permissionLabels } from './permissionLabels';

afterEach(cleanup);
const capabilities = {
  canEditPermissions: true,
  selectablePermissions: [...SERVER_PERMISSIONS],
  requiredPermissions: [],
  canAssignToEligibleMembers: true,
  canRemoveFromEligibleMembers: true,
  canReorder: false,
};

it('associates names and descriptions and supports label clicks and keyboard toggling', async () => {
  render(
    <RolePermissionsEditor
      role={serverRole('members', 'server-a', [])}
      capabilities={capabilities}
      unavailable={false}
      onSave={vi.fn()}
      onStatusChange={vi.fn()}
      onBack={vi.fn()}
    />,
  );
  const user = userEvent.setup();
  const checkbox = screen.getByRole('checkbox', { name: 'Enviar mensajes' });
  expect(checkbox).toHaveAccessibleDescription(permissionLabels.SEND_MESSAGES.description);
  await user.click(screen.getByText('Enviar mensajes', { selector: 'strong' }));
  expect(checkbox).toBeChecked();
  expect(checkbox).toHaveFocus();
  await user.keyboard('[Space]');
  expect(checkbox).not.toBeChecked();
});

it('keeps required permissions visibly identified, selected and disabled', async () => {
  render(
    <RolePermissionsEditor
      role={serverRole('members', 'server-a', ['ADMINISTRATOR'])}
      capabilities={{ ...capabilities, requiredPermissions: ['ADMINISTRATOR'] }}
      unavailable={false}
      onSave={vi.fn()}
      onStatusChange={vi.fn()}
      onBack={vi.fn()}
    />,
  );
  const checkbox = screen.getByRole('checkbox', { name: permissionLabels.ADMINISTRATOR.title });
  expect(screen.getByText('Obligatorio')).toBeVisible();
  expect(checkbox).toBeChecked();
  expect(checkbox).toBeDisabled();
  expect(checkbox).toHaveAccessibleDescription(/Este permiso debe permanecer en tu rol/);
  await userEvent.click(
    screen.getByText(permissionLabels.ADMINISTRATOR.title, { selector: 'strong' }),
  );
  expect(checkbox).toBeChecked();
});

it('keeps every checkbox disabled in read-only mode without hiding current permissions', () => {
  render(
    <RolePermissionsEditor
      role={serverRole('members', 'server-a', ['VIEW_CHANNEL', 'FUTURE_PERMISSION'])}
      capabilities={{ ...capabilities, canEditPermissions: false }}
      unavailable={false}
      onSave={vi.fn()}
      onStatusChange={vi.fn()}
      onBack={vi.fn()}
    />,
  );
  for (const checkbox of screen.getAllByRole('checkbox')) expect(checkbox).toBeDisabled();
  expect(screen.getByRole('checkbox', { name: 'Ver canales' })).toBeChecked();
  expect(
    screen.getByRole('checkbox', { name: /Permiso no reconocido: FUTURE_PERMISSION/ }),
  ).toBeChecked();
  expect(screen.getByRole('button', { name: 'Guardar permisos' })).toBeDisabled();
});

it('does not overwrite a concurrent remote permission change; Cancel loads the new version', async () => {
  const role = serverRole('members', 'server-a', ['VIEW_CHANNEL']);
  const save = vi.fn();
  const props = {
    role,
    capabilities,
    unavailable: false,
    onSave: save,
    onStatusChange: vi.fn(),
    onBack: vi.fn(),
  };
  const view = render(<RolePermissionsEditor {...props} />);
  const user = userEvent.setup();
  await user.click(screen.getByRole('checkbox', { name: /^Enviar mensajes/ }));
  view.rerender(
    <RolePermissionsEditor
      {...props}
      role={{ ...role, permissions: ['VIEW_CHANNEL', 'CREATE_INVITES'] }}
    />,
  );
  expect(screen.getByText(/Los permisos de este rol cambiaron/)).toBeVisible();
  expect(screen.getByRole('button', { name: 'Guardar permisos' })).toBeDisabled();
  expect(save).not.toHaveBeenCalled();
  await user.click(screen.getByRole('button', { name: 'Cancelar cambios' }));
  expect(screen.getByRole('checkbox', { name: /^Crear invitaciones/ })).toBeChecked();
  expect(screen.getByRole('checkbox', { name: /^Enviar mensajes/ })).not.toBeChecked();
});

it('permits a deliberately empty full set when there are no required permissions', async () => {
  const role = serverRole('members', 'server-a', ['VIEW_CHANNEL']);
  const save = vi.fn().mockResolvedValue({ ...role, permissions: [] });
  const onSuccess = vi.fn();
  render(
    <RolePermissionsEditor
      role={role}
      capabilities={capabilities}
      unavailable={false}
      onSave={save}
      onSuccess={onSuccess}
      onStatusChange={vi.fn()}
      onBack={vi.fn()}
    />,
  );
  const user = userEvent.setup();
  await user.click(screen.getByRole('checkbox', { name: /^Ver canales/ }));
  await user.click(screen.getByRole('button', { name: 'Guardar permisos' }));
  expect(onSuccess).toHaveBeenCalledTimes(1);
  expect(screen.queryByText(/Permisos guardados/)).not.toBeInTheDocument();
  expect(save).toHaveBeenCalledWith([]);
});

it('offers Gestionar mensajes between Fijar mensajes and Gestionar emojis and saves it', async () => {
  const role = serverRole('members', 'server-a', ['VIEW_CHANNEL']);
  const save = vi.fn().mockResolvedValue({ ...role, permissions: ['MANAGE_MESSAGES'] });
  render(
    <RolePermissionsEditor
      role={role}
      capabilities={capabilities}
      unavailable={false}
      onSave={save}
      onStatusChange={vi.fn()}
      onBack={vi.fn()}
    />,
  );
  const names = screen
    .getAllByRole('checkbox')
    .map((item) => document.getElementById(item.getAttribute('aria-labelledby')!)?.textContent);
  const index = names.indexOf('Gestionar mensajes');
  expect([names[index - 1], names[index + 1]]).toEqual(['Fijar mensajes', 'Gestionar emojis']);

  const user = userEvent.setup();
  const checkbox = screen.getByRole('checkbox', { name: 'Gestionar mensajes' });
  expect(checkbox).toHaveAccessibleDescription(
    'Permite eliminar mensajes de cualquier miembro en los canales de texto.',
  );
  await user.click(checkbox);
  await user.click(screen.getByRole('button', { name: 'Guardar permisos' }));
  expect(save).toHaveBeenCalledWith(['MANAGE_MESSAGES', 'VIEW_CHANNEL']);
});

it('a role with MANAGE_MESSAGES is known, and it cannot be granted without having it', () => {
  render(
    <RolePermissionsEditor
      role={serverRole('members', 'server-a', ['MANAGE_MESSAGES'])}
      capabilities={{ ...capabilities, selectablePermissions: ['VIEW_CHANNEL'] }}
      unavailable={false}
      onSave={vi.fn()}
      onStatusChange={vi.fn()}
      onBack={vi.fn()}
    />,
  );
  expect(screen.queryByText(/Permiso no reconocido/)).not.toBeInTheDocument();
  const checkbox = screen.getByRole('checkbox', { name: 'Gestionar mensajes' });
  expect(checkbox).toBeDisabled();
  expect(checkbox).toHaveAccessibleDescription(/No podés conceder este permiso/);
});

it('shows the error when the backend rejects the grant', async () => {
  const role = serverRole('members', 'server-a', []);
  render(
    <RolePermissionsEditor
      role={role}
      capabilities={capabilities}
      unavailable={false}
      onSave={vi.fn().mockRejectedValue(new ApiError('forbidden', 403, { detail: 'x' }))}
      onStatusChange={vi.fn()}
      onBack={vi.fn()}
    />,
  );
  const user = userEvent.setup();
  await user.click(screen.getByRole('checkbox', { name: 'Gestionar mensajes' }));
  await user.click(screen.getByRole('button', { name: 'Guardar permisos' }));
  expect(await screen.findByRole('alert')).toBeVisible();
  expect(screen.getByRole('checkbox', { name: 'Gestionar mensajes' })).toBeChecked();
});
