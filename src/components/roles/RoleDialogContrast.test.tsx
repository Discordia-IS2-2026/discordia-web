import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { serversApi } from '@discordia/core';
import { readFileSync } from 'node:fs';
import { DeleteRoleDialog } from './DeleteRoleDialog';
import { DeleteServerModal } from '../DeleteServerModal';
import { serverRole } from '../../test/roleFixtures';

let stylesheet: HTMLStyleElement;
beforeAll(() => {
  stylesheet = document.createElement('style');
  // Vitest stubs CSS imports; load the real stylesheet for computed contrast assertions.
  stylesheet.textContent = readFileSync('src/styles/global.css', 'utf8');
  document.head.appendChild(stylesheet);
});
afterAll(() => stylesheet.remove());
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

const luminance = (color: string) => {
  const components = color
    .match(/[\d.]+/g)!
    .slice(0, 3)
    .map(Number)
    .map((value) => {
      const channel = value / 255;
      return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
    });
  return components[0] * 0.2126 + components[1] * 0.7152 + components[2] * 0.0722;
};
const contrast = (foreground: string, background: string) => {
  const a = luminance(foreground),
    b = luminance(background);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
};

it.each([0, 1, 12000])(
  'role confirmation keeps readable text and enabled confirmation for %s direct assignments',
  async (total) => {
    vi.mocked(serversApi.listRoleMembers).mockResolvedValue({ data: [], total, nextCursor: null });
    const onDelete = vi.fn().mockResolvedValue(undefined);
    render(<DeleteRoleDialog role={serverRole()} onClose={vi.fn()} onDelete={onDelete} />);
    const dialog = screen.getByRole('dialog');
    await screen.findByText(`${total} ${total === 1 ? 'miembro' : 'miembros'}`);
    const background = getComputedStyle(dialog).backgroundColor;
    expect(background).toBe('rgb(29, 32, 39)');
    for (const element of [
      screen.getByRole('heading'),
      dialog.querySelector('#delete-role-description')!,
      dialog.querySelector('strong')!,
      dialog.querySelector('.role-delete-secondary')!,
      dialog.querySelector('.role-delete-name')!,
    ])
      expect(contrast(getComputedStyle(element).color, background)).toBeGreaterThanOrEqual(4.5);
    expect(dialog).toHaveClass('role-delete-dialog');
    expect(screen.getByRole('button', { name: 'Cancelar' })).toHaveClass('secondary-button');
    const confirm = screen.getByRole('button', { name: 'Eliminar rol' });
    expect(confirm).toHaveClass('danger-button');
    await waitFor(() => expect(confirm).toBeEnabled());
    fireEvent.click(confirm);
    await waitFor(() => expect(onDelete).toHaveBeenCalledOnce());
  },
);

it('the shared modal color also fixes native destructive server dialogs', () => {
  render(
    <DeleteServerModal
      server={{ id: 's', name: 'Comunidad', iconUrl: null, ownerId: 'u' }}
      onClose={vi.fn()}
      onDelete={vi.fn()}
      onDeleted={vi.fn()}
    />,
  );
  const dialog = screen.getByRole('dialog');
  expect(getComputedStyle(dialog).color).toBe('rgb(242, 243, 245)');
  expect(
    contrast(
      getComputedStyle(screen.getByRole('heading')).color,
      getComputedStyle(dialog).backgroundColor,
    ),
  ).toBeGreaterThanOrEqual(4.5);
});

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
  const alert = await screen.findByRole('alert');
  expect(
    contrast(
      getComputedStyle(alert).color,
      getComputedStyle(screen.getByRole('dialog')).backgroundColor,
    ),
  ).toBeGreaterThanOrEqual(4.5);
  expect(screen.getByRole('button', { name: 'Eliminar rol' })).toBeDisabled();
  expect(screen.getByRole('button', { name: 'Cancelar' })).toBeEnabled();
  fireEvent.click(screen.getByRole('button', { name: 'Reintentar conteo' }));
  await screen.findByText('0 miembros');
  expect(screen.getByRole('button', { name: 'Eliminar rol' })).toBeEnabled();
});
