import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { SERVER_PERMISSIONS } from '@discordia/core';
import { RolePermissionsEditor } from './RolePermissionsEditor';
import { serverRole } from '../../test/roleFixtures';

afterEach(cleanup);
const capabilities = {
  canEditPermissions: true,
  selectablePermissions: [...SERVER_PERMISSIONS],
  requiredPermissions: [],
  canAssignToEligibleMembers: true,
  canRemoveFromEligibleMembers: true,
  canReorder: false,
};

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
  const user = userEvent.setup();
  await user.click(screen.getByRole('checkbox', { name: /^Ver canales/ }));
  await user.click(screen.getByRole('button', { name: 'Guardar permisos' }));
  await screen.findByText('Permisos guardados.');
  expect(save).toHaveBeenCalledWith([]);
});
