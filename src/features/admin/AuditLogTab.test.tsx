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
  const actor = screen.getByRole('combobox', { name: 'Responsable' });
  await waitFor(() => expect(actor).toBeEnabled());
  // This participant is absent from the visible page, but still available as a filter.
  const target = screen.getByRole('combobox', { name: 'Afectado' });
  expect(
    await within(target).findByRole('option', { name: 'Mateo Rodríguez' }),
  ).toBeInTheDocument();
  await userEvent.selectOptions(
    screen.getByRole('combobox', { name: 'Acción' }),
    'TIMEOUT_APPLIED',
  );
  await userEvent.selectOptions(actor, 'owner');
  await userEvent.selectOptions(target, 'former');
  await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Orden' }), 'asc');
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
  await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Acción' }), 'SERVER_KICKED');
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
  expect(screen.getByRole('combobox', { name: 'Acción' })).toHaveValue('');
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
  expect(screen.getByRole('combobox', { name: 'Responsable' })).toBeDisabled();
  await userEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
  await waitFor(() => expect(screen.getByRole('combobox', { name: 'Responsable' })).toBeEnabled());
});

it('does not mount or fetch audit records for a member without moderation permissions', async () => {
  const api = vi.spyOn(serversApi, 'listAuditLog');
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
  expect(
    within(screen.getByRole('tablist')).queryByRole('tab', { name: 'Registro de auditoría' }),
  ).not.toBeInTheDocument();
  expect(api).not.toHaveBeenCalled();
});
