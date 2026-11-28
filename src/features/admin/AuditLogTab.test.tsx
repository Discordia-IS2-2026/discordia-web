import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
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
  vi.spyOn(usersApi, 'getByIds').mockResolvedValue([
    { id: 'owner', name: 'Nicolás Fernández', avatar_url: null },
    { id: 'target', name: 'Lucía Gómez', avatar_url: null },
  ]);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

it('shows actor, target, time and reason; loads older records and refreshes', async () => {
  const api = vi
    .spyOn(serversApi, 'listAuditLog')
    .mockResolvedValueOnce({ data: [row], nextCursor: 'next' })
    .mockResolvedValueOnce({
      data: [{ ...row, id: 'two', action: 'TIMEOUT_REMOVED', reason: null, until: null }],
      nextCursor: null,
    })
    .mockResolvedValue({ data: [row], nextCursor: null });
  render(<AuditLogTab serverId="server" />);
  expect(await screen.findByText('Nicolás Fernández')).toBeVisible();
  expect(await screen.findByText('Lucía Gómez')).toBeVisible();
  expect(
    within(screen.getByRole('cell', { name: 'Nicolás Fernández' })).getByText('N'),
  ).toBeVisible();
  expect(within(screen.getByRole('cell', { name: 'Lucía Gómez' })).getByText('L')).toBeVisible();
  expect(
    screen.getByRole('cell', { name: /^Aislamiento aplicado/ }).querySelector('svg'),
  ).toHaveAttribute('aria-hidden', 'true');
  expect(screen.getByText('Aislamiento aplicado')).toBeVisible();
  expect(screen.getByText('Convivencia')).toBeVisible();
  expect(screen.getByRole('table').querySelector('time')).toHaveAttribute(
    'datetime',
    row.occurredAt,
  );
  await userEvent.click(screen.getByRole('button', { name: 'Cargar más' }));
  expect(await screen.findByText('Aislamiento levantado')).toBeVisible();
  await userEvent.click(screen.getByRole('button', { name: 'Actualizar' }));
  await waitFor(() => expect(screen.queryByText('Aislamiento levantado')).not.toBeInTheDocument());
  expect(api).toHaveBeenCalledTimes(3);
});

it('offers retry, a clear empty state and identifiers for unavailable profiles', async () => {
  vi.spyOn(usersApi, 'getByIds').mockResolvedValue([]);
  vi.spyOn(serversApi, 'listAuditLog')
    .mockRejectedValueOnce(new ApiError('unavailable', 503, null))
    .mockResolvedValueOnce({ data: [], nextCursor: null })
    .mockResolvedValueOnce({ data: [{ ...row, actorId: null }], nextCursor: null });
  render(<AuditLogTab serverId="server" />);
  expect(await screen.findByRole('alert')).toHaveTextContent('No se pudo cargar');
  await userEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
  expect(await screen.findByText('No hay acciones de moderación registradas.')).toBeVisible();
  await userEvent.click(screen.getByRole('button', { name: 'Actualizar' }));
  expect(await screen.findByText('Usuario target')).toBeVisible();
  expect(screen.getByText('No registrado')).toBeVisible();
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
