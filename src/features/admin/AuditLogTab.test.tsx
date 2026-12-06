import { cleanup, render, screen, within, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ApiError, clearUserProfilesCache, serversApi, usersApi } from '@discordia/core';
import type { AuditLogEntry } from '@discordia/core';
import { AdminPanelHarness } from '../../test/AdminPanelHarness';
import { AuditLogTab } from './AuditLogTab';

const row: AuditLogEntry = {
  id: 'one',
  action: 'TIMEOUT_APPLIED',
  actorId: 'owner',
  userId: 'target',
  occurredAt: '2026-11-27T12:00:00.000Z',
  reason: 'Convivencia',
  until: '2026-11-27T13:00:00.000Z',
};
beforeEach(() => {
  clearUserProfilesCache();
  vi.spyOn(serversApi, 'getAuditLogParticipants').mockResolvedValue({
    actorIds: ['owner'],
    userIds: ['target', 'former'],
  });
  vi.spyOn(usersApi, 'getByIds').mockResolvedValue([
    { id: 'owner', name: 'Nicolás Fernández', avatar_url: null },
    { id: 'target', name: 'Lucía Gómez', avatar_url: null },
    { id: 'former', name: 'Mateo Rodríguez', avatar_url: null },
  ]);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

async function chooseFilter(label: string, option: string) {
  await userEvent.click(screen.getByRole('button', { name: new RegExp(`^Filtrar ${label}:`) }));
  const menu = await screen.findByRole('menu', { name: `Filtrar ${label}` });
  await userEvent.click(within(menu).getByRole('menuitemradio', { name: option }));
}

it('shows actor, target, time and reason; loads older records without a refresh button', async () => {
  const api = vi
    .spyOn(serversApi, 'listAuditLog')
    .mockResolvedValueOnce({ data: [row], nextCursor: 'next' })
    .mockResolvedValueOnce({
      data: [{ ...row, id: 'two', action: 'TIMEOUT_REMOVED', reason: null, until: null }],
      nextCursor: null,
    });
  render(<AuditLogTab serverId="server" />);
  expect(await screen.findByRole('cell', { name: 'Nicolás Fernández' })).toBeVisible();
  expect(await screen.findByRole('cell', { name: 'Lucía Gómez' })).toBeVisible();
  expect(screen.queryByRole('button', { name: 'Actualizar' })).not.toBeInTheDocument();
  expect(
    within(screen.getByRole('cell', { name: 'Nicolás Fernández' })).getByText('N'),
  ).toBeVisible();
  expect(within(screen.getByRole('cell', { name: 'Lucía Gómez' })).getByText('L')).toBeVisible();
  expect(
    screen.getByRole('cell', { name: /^Aislamiento aplicado/ }).querySelector('svg'),
  ).toHaveAttribute('aria-hidden', 'true');
  expect(within(screen.getByRole('table')).getByText('Aislamiento aplicado')).toBeVisible();
  expect(screen.getByText('Convivencia')).toBeVisible();
  expect(screen.getByRole('table').querySelector('time')).toHaveAttribute(
    'datetime',
    row.occurredAt,
  );
  await userEvent.click(screen.getByRole('button', { name: 'Cargar más' }));
  expect(await screen.findByRole('cell', { name: 'Aislamiento levantado' })).toBeVisible();
  expect(api).toHaveBeenCalledTimes(2);
});

it('offers retry, a clear empty state and identifiers for unavailable profiles', async () => {
  vi.spyOn(usersApi, 'getByIds').mockResolvedValue([]);
  vi.spyOn(serversApi, 'listAuditLog')
    .mockRejectedValueOnce(new ApiError('unavailable', 503, null))
    .mockResolvedValueOnce({ data: [], nextCursor: null })
    .mockResolvedValueOnce({ data: [{ ...row, actorId: null }], nextCursor: null });
  const { rerender } = render(<AuditLogTab serverId="server" />);
  expect(await screen.findByRole('alert')).toHaveTextContent('No se pudo cargar');
  await userEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
  expect(await screen.findByText('No hay acciones de moderación registradas.')).toBeVisible();
  rerender(<AuditLogTab serverId="other-server" />);
  expect(await screen.findByRole('cell', { name: 'Usuario target' })).toBeVisible();
  expect(screen.getByText('No registrado')).toBeVisible();
});

it('combines action, actor, affected user and oldest-first order across paginated requests', async () => {
  const api = vi
    .spyOn(serversApi, 'listAuditLog')
    .mockResolvedValue({ data: [row], nextCursor: 'next' });
  render(<AuditLogTab serverId="server" />);
  const actor = screen.getByRole('button', { name: /^Filtrar Responsable:/ });
  await waitFor(() => expect(actor).toBeEnabled());
  // This participant is absent from the visible page, but still available as a filter.
  await userEvent.click(screen.getByRole('button', { name: /^Filtrar Afectado:/ }));
  const targetMenu = await screen.findByRole('menu', { name: 'Filtrar Afectado' });
  const former = await within(targetMenu).findByRole('menuitemradio', { name: 'Mateo Rodríguez' });
  expect(within(former).getByText('M')).toBeVisible();
  await userEvent.keyboard('{Escape}');
  await chooseFilter('Acción', 'Aislamiento aplicado');
  await chooseFilter('Responsable', 'Nicolás Fernández');
  await chooseFilter('Afectado', 'Mateo Rodríguez');
  await chooseFilter('Fecha y hora', 'Más antiguos');
  const filters = { action: 'TIMEOUT_APPLIED', actorId: 'owner', userId: 'former', order: 'asc' };
  await waitFor(() =>
    expect(api).toHaveBeenLastCalledWith('server', undefined, expect.any(AbortSignal), filters),
  );
  await userEvent.click(screen.getByRole('button', { name: 'Cargar más' }));
  await waitFor(() =>
    expect(api).toHaveBeenLastCalledWith('server', 'next', expect.any(AbortSignal), filters),
  );
});

it('shows a clear message for a filter without matches and resets filters for another server', async () => {
  const api = vi
    .spyOn(serversApi, 'listAuditLog')
    .mockResolvedValue({ data: [], nextCursor: null });
  const { rerender } = render(<AuditLogTab serverId="server" />);
  await chooseFilter('Acción', 'Expulsión de servidor');
  expect(await screen.findByText('No hay acciones que coincidan con los filtros.')).toBeVisible();
  rerender(<AuditLogTab serverId="other" />);
  await waitFor(() =>
    expect(api).toHaveBeenLastCalledWith('other', undefined, expect.any(AbortSignal), {
      action: '',
      actorId: '',
      userId: '',
      order: 'desc',
    }),
  );
  expect(screen.getByRole('button', { name: 'Filtrar Acción: Todas las acciones' })).toBeVisible();
});

it('allows retrying participant options after a transient failure', async () => {
  vi.spyOn(serversApi, 'getAuditLogParticipants')
    .mockRejectedValueOnce(new ApiError('unavailable', 503, null))
    .mockResolvedValueOnce({ actorIds: [], userIds: [] });
  vi.spyOn(serversApi, 'listAuditLog').mockResolvedValue({ data: [], nextCursor: null });
  render(<AuditLogTab serverId="server" />);
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'No se pudieron cargar los responsables',
  );
  expect(screen.getByRole('button', { name: /^Filtrar Responsable:/ })).toBeDisabled();
  await userEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
  await waitFor(() =>
    expect(screen.getByRole('button', { name: /^Filtrar Responsable:/ })).toBeEnabled(),
  );
});

it('keeps the filters in the table header and shows square avatars in the menu and selected user', async () => {
  vi.spyOn(serversApi, 'listAuditLog').mockResolvedValue({ data: [], nextCursor: null });
  render(
    <AdminPanelHarness
      server={{ id: 'server', ownerId: 'owner', name: 'Comunidad', iconUrl: null }}
      tab="audit-log"
      canModerate
      isOwner
    />,
  );
  const dialog = screen.getByRole('dialog', { name: 'Administrar servidor' });
  const header = screen.getByRole('table').querySelector('thead')!;
  expect(within(header).getAllByRole('button')).toHaveLength(4);
  const trigger = within(header).getByRole('button', { name: /^Filtrar Responsable:/ });
  await waitFor(() => expect(trigger).toBeEnabled());
  trigger.focus();
  await userEvent.keyboard('{ArrowDown}');
  const menu = screen.getByRole('menu', { name: 'Filtrar Responsable' });
  expect(dialog).toContainElement(menu);
  const owner = await within(menu).findByRole('menuitemradio', { name: 'Nicolás Fernández' });
  expect(within(owner).getByText('N')).toBeVisible();
  await userEvent.keyboard('{End}{Enter}');
  expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  expect(trigger).toHaveFocus();
  expect(within(trigger).getByText('N')).toBeVisible();
  await userEvent.click(trigger);
  await userEvent.keyboard('{Escape}');
  expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  expect(dialog).toBeVisible();
  expect(trigger).toHaveFocus();
  await userEvent.click(trigger);
  await userEvent.click(trigger);
  expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  await userEvent.click(trigger);
  await userEvent.click(screen.getByRole('heading', { name: 'Registro de auditoría' }));
  expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  expect(dialog).toBeVisible();
});

it('does not mount or fetch audit records for a member without moderation permissions', async () => {
  const api = vi.spyOn(serversApi, 'listAuditLog');
  const participants = vi.spyOn(serversApi, 'getAuditLogParticipants');
  vi.spyOn(serversApi, 'getDefaultPermissions').mockResolvedValue({
    serverId: 'server',
    permissions: [],
    canManage: false,
  });
  render(
    <AdminPanelHarness
      server={{ id: 'server', ownerId: 'owner', name: 'Comunidad', iconUrl: null }}
      tab="audit-log"
      canModerate={false}
    />,
  );
  expect(await screen.findByRole('tabpanel', { name: 'General' })).toBeVisible();
  expect(screen.getByRole('alert')).toHaveTextContent(
    'No tenés permiso para consultar el registro de auditoría.',
  );
  expect(
    within(screen.getByRole('tablist')).queryByRole('tab', { name: 'Registro de auditoría' }),
  ).not.toBeInTheDocument();
  expect(api).not.toHaveBeenCalled();
  expect(participants).not.toHaveBeenCalled();
});

it('removes history, participant names, menus and filters when a new query returns forbidden', async () => {
  vi.spyOn(serversApi, 'listAuditLog')
    .mockResolvedValueOnce({ data: [row], nextCursor: null })
    .mockRejectedValueOnce(new ApiError('forbidden', 403, null));
  render(<AuditLogTab serverId="server" />);
  await screen.findByRole('cell', { name: 'Nicolás Fernández' });
  await chooseFilter('Acción', 'Baneo de servidor');
  expect(await screen.findByRole('alert')).toHaveTextContent('No tenés permiso');
  expect(screen.queryByRole('table')).not.toBeInTheDocument();
  expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /^Filtrar/ })).not.toBeInTheDocument();
  expect(screen.queryByText('Nicolás Fernández')).not.toBeInTheDocument();
});

it('blocks history and public profile lookups when the participant endpoint denies access', async () => {
  vi.spyOn(serversApi, 'getAuditLogParticipants').mockRejectedValueOnce(
    new ApiError('forbidden', 403, null),
  );
  const api = vi.spyOn(serversApi, 'listAuditLog').mockImplementation(() => new Promise(() => {}));
  render(<AuditLogTab serverId="server" />);
  expect(await screen.findByRole('alert')).toHaveTextContent('No tenés permiso');
  expect(screen.queryByRole('table')).not.toBeInTheDocument();
  // El pedido se cancela en la limpieza del efecto, que React corre después de pintar la
  // alerta: findByRole puede volver antes, así que se espera la cancelación.
  await waitFor(() => expect(api.mock.calls[0][2]!.aborted).toBe(true));
  expect(usersApi.getByIds).not.toHaveBeenCalled();
});

it('unmounts the audit and hides its entry when moderation capabilities are revoked', async () => {
  vi.spyOn(serversApi, 'listAuditLog').mockResolvedValue({ data: [row], nextCursor: null });
  vi.spyOn(serversApi, 'getDefaultPermissions').mockResolvedValue({
    serverId: 'server',
    permissions: [],
    canManage: false,
  });
  const server = { id: 'server', ownerId: 'owner', name: 'Comunidad', iconUrl: null };
  const { rerender } = render(<AdminPanelHarness server={server} tab="audit-log" canModerate />);
  await screen.findByRole('cell', { name: 'Nicolás Fernández' });
  rerender(<AdminPanelHarness server={server} tab="audit-log" canModerate={false} />);
  expect(await screen.findByRole('alert')).toHaveTextContent('No tenés permiso');
  expect(screen.queryByRole('table')).not.toBeInTheDocument();
  expect(screen.queryByRole('tab', { name: 'Registro de auditoría' })).not.toBeInTheDocument();
});
