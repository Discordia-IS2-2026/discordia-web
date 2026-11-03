import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { serversApi } from '@discordia/core';
import { DeleteRoleDialog } from './DeleteRoleDialog';
import { serverRole } from '../../test/roleFixtures';

beforeEach(() => {
  HTMLDialogElement.prototype.showModal = vi.fn(function (this: HTMLDialogElement) {
    this.setAttribute('open', '');
  });
  HTMLDialogElement.prototype.close = vi.fn(function (this: HTMLDialogElement) {
    this.removeAttribute('open');
  });
  vi.spyOn(serversApi, 'listRoleMembers').mockResolvedValue({
    data: [],
    total: 0,
    nextCursor: null,
  });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

it.each([0, 1, 12000])(
  'role confirmation keeps readable text and enabled confirmation for %s direct assignments',
  async (total) => {
    vi.mocked(serversApi.listRoleMembers).mockResolvedValue({ data: [], total, nextCursor: null });
    const onDelete = vi.fn().mockResolvedValue(undefined);
    render(<DeleteRoleDialog role={serverRole()} onClose={vi.fn()} onDelete={onDelete} />);
    const dialog = screen.getByRole('dialog');
    await screen.findByText(`${total} ${total === 1 ? 'miembro' : 'miembros'}`);
    // El contraste de los colores lo cubre src/test/tokenContrast.test.ts.
    expect(dialog).toHaveAccessibleName();
    expect(dialog).toHaveClass('role-delete-dialog');
    expect(screen.getByRole('button', { name: 'Cancelar' })).toHaveClass('secondary-button');
    const confirm = screen.getByRole('button', { name: 'Eliminar rol' });
    expect(confirm).toHaveClass('danger-button');
    await waitFor(() => expect(confirm).toBeEnabled());
    fireEvent.click(confirm);
    await waitFor(() => expect(onDelete).toHaveBeenCalledOnce());
  },
);

it('shows readable loading/errors and keeps confirmation blocked until the count is recovered', async () => {
  let reject!: (reason: Error) => void;
  const pending = new Promise<{ data: []; total: number; nextCursor: null }>((_resolve, fail) => {
    reject = fail;
  });
  vi.mocked(serversApi.listRoleMembers).mockReturnValueOnce(pending);
  render(<DeleteRoleDialog role={serverRole()} onClose={vi.fn()} onDelete={vi.fn()} />);
  expect(screen.getByRole('status')).toHaveTextContent('Consultando cantidad de miembros');
  expect(screen.getByRole('button', { name: 'Eliminar rol' })).toBeDisabled();
  await act(async () => reject(new Error('offline')));
  expect(await screen.findByRole('alert')).toBeVisible();
  expect(screen.getByRole('button', { name: 'Eliminar rol' })).toBeDisabled();
  expect(screen.getByRole('button', { name: 'Cancelar' })).toBeEnabled();
  fireEvent.click(screen.getByRole('button', { name: 'Reintentar conteo' }));
  await screen.findByText('0 miembros');
  expect(screen.getByRole('button', { name: 'Eliminar rol' })).toBeEnabled();
});
