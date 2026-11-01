import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MockInstance } from 'vitest';

import { ApiError, clearUserProfilesCache, serversApi, usersApi } from '@discordia/core';
import type { ServerReport, ServerSummary } from '@discordia/core';
import { ReportsModal } from './ReportsModal';

// useServerReports (core) usa su propio serversApi: se espía el objeto real.
const mocks = {} as {
  listReports: MockInstance<typeof serversApi.listReports>;
  resolveReport: MockInstance<typeof serversApi.resolveReport>;
  banMember: MockInstance<typeof serversApi.banMember>;
};

const ownerId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const reporterId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const targetId = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const channelId = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const server: ServerSummary = { id: 's1', name: 'Discordia', iconUrl: null, ownerId };

const report = (id: string, overrides: Partial<ServerReport> = {}): ServerReport => ({
  id,
  serverId: server.id,
  reporterId,
  targetType: 'MESSAGE',
  targetUserId: targetId,
  messageId: 'm1',
  channelId,
  messageContent: 'mensaje ofensivo',
  reason: 'insultos',
  status: 'PENDING',
  createdAt: '2026-10-31T12:00:00.000Z',
  resolvedBy: null,
  resolvedAt: null,
  ...overrides,
});

beforeEach(() => {
  mocks.listReports = vi.spyOn(serversApi, 'listReports');
  mocks.resolveReport = vi.spyOn(serversApi, 'resolveReport');
  mocks.banMember = vi.spyOn(serversApi, 'banMember');
  clearUserProfilesCache();
  vi.spyOn(usersApi, 'getByIds').mockResolvedValue([
    { id: reporterId, name: 'Rita', avatar_url: null },
    { id: targetId, name: 'Beto', avatar_url: null },
  ]);
  HTMLDialogElement.prototype.showModal = vi.fn(function (this: HTMLDialogElement) {
    this.setAttribute('open', '');
  });
  HTMLDialogElement.prototype.close = vi.fn(function (this: HTMLDialogElement) {
    this.removeAttribute('open');
  });
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

describe('ReportsModal', () => {
  it('lista los pendientes con el mensaje reportado, quién reportó y el motivo', async () => {
    mocks.listReports.mockResolvedValue({ data: [report('r1')], nextCursor: null });
    render(
      <ReportsModal channelNames={{ [channelId]: 'general' }} onClose={vi.fn()} server={server} />,
    );

    const item = await screen.findByRole('listitem');
    expect(within(item).getByText('mensaje ofensivo')).toBeVisible();
    expect(within(item).getByText('insultos')).toBeVisible();
    expect(await within(item).findByText('Mensaje de Beto en #general')).toBeVisible();
    expect(within(item).getByText('Rita')).toBeVisible();
    expect(mocks.listReports).toHaveBeenCalledWith(server.id, 'PENDING');
  });

  it('resuelve un reporte y lo saca de la lista', async () => {
    const user = userEvent.setup();
    mocks.listReports.mockResolvedValue({ data: [report('r1')], nextCursor: null });
    mocks.resolveReport.mockResolvedValue(report('r1', { status: 'RESOLVED' }));
    render(<ReportsModal onClose={vi.fn()} server={server} />);

    await user.click(await screen.findByRole('button', { name: /^Marcar como resuelto/ }));

    expect(mocks.resolveReport).toHaveBeenCalledWith(server.id, 'r1', 'RESOLVED');
    expect(await screen.findByText('Reporte marcado como resuelto.')).toBeVisible();
    expect(screen.getByText('No hay reportes pendientes.')).toBeVisible();
  });

  it('avisa si otro moderador ya lo había cerrado', async () => {
    const user = userEvent.setup();
    mocks.listReports.mockResolvedValue({ data: [report('r1')], nextCursor: null });
    mocks.resolveReport.mockRejectedValue(
      new ApiError('conflict', 409, { detail: 'x', code: 'REPORT_ALREADY_CLOSED' }),
    );
    render(<ReportsModal onClose={vi.fn()} server={server} />);

    await user.click(await screen.findByRole('button', { name: /^Descartar reporte/ }));

    expect(await screen.findByText('Otro moderador ya había cerrado ese reporte.')).toBeVisible();
    expect(screen.queryByRole('listitem')).not.toBeInTheDocument();
  });

  it('muestra el historial de descartados sin acciones', async () => {
    const user = userEvent.setup();
    mocks.listReports.mockResolvedValueOnce({ data: [], nextCursor: null }).mockResolvedValueOnce({
      data: [
        report('r2', {
          status: 'DISMISSED',
          resolvedBy: reporterId,
          resolvedAt: '2026-10-31T13:00:00.000Z',
        }),
      ],
      nextCursor: null,
    });
    render(<ReportsModal onClose={vi.fn()} server={server} />);
    expect(await screen.findByText('No hay reportes pendientes.')).toBeVisible();

    await user.click(screen.getByRole('tab', { name: 'Descartados' }));

    expect(await screen.findByText('Descartado por')).toBeVisible();
    expect(mocks.listReports).toHaveBeenLastCalledWith(server.id, 'DISMISSED');
    expect(screen.queryByRole('button', { name: /^Descartar reporte/ })).not.toBeInTheDocument();
  });

  it('veta al reportado con el motivo del reporte y lo resuelve en un paso', async () => {
    const user = userEvent.setup();
    mocks.listReports.mockResolvedValue({ data: [report('r1')], nextCursor: null });
    mocks.banMember.mockResolvedValue({
      id: 'b1',
      serverId: server.id,
      userId: targetId,
      bannedBy: ownerId,
      reason: 'insultos',
      createdAt: '2026-10-31T13:00:00.000Z',
    });
    mocks.resolveReport.mockResolvedValue(report('r1', { status: 'RESOLVED' }));
    render(<ReportsModal onClose={vi.fn()} server={server} />);

    await user.click(await screen.findByRole('button', { name: /^Vetar y resolver/ }));
    // El motivo del veto arranca con el del reporte.
    expect(screen.getByLabelText('Motivo (opcional)')).toHaveValue('insultos');
    await user.click(screen.getByRole('button', { name: 'Vetar' }));

    expect(mocks.banMember).toHaveBeenCalledWith(server.id, targetId, 'insultos');
    expect(mocks.resolveReport).toHaveBeenCalledWith(server.id, 'r1', 'RESOLVED');
    expect(await screen.findByText('Vetaste a Beto. El reporte quedó resuelto.')).toBeVisible();
    expect(screen.getByText('No hay reportes pendientes.')).toBeVisible();
  });

  it('si el veto falla, el reporte sigue pendiente', async () => {
    const user = userEvent.setup();
    mocks.listReports.mockResolvedValue({ data: [report('r1')], nextCursor: null });
    mocks.banMember.mockRejectedValue(
      new ApiError('forbidden', 403, { detail: 'target has an equal or higher role' }),
    );
    render(<ReportsModal onClose={vi.fn()} server={server} />);

    await user.click(await screen.findByRole('button', { name: /^Vetar y resolver/ }));
    await user.click(screen.getByRole('button', { name: 'Vetar' }));

    expect(
      await screen.findByText('No puedes vetar a alguien con un rol igual o superior al tuyo.'),
    ).toBeVisible();
    expect(mocks.resolveReport).not.toHaveBeenCalled();
  });

  it('no ofrece vetar al owner', async () => {
    mocks.listReports.mockResolvedValue({
      data: [report('r1', { targetType: 'USER', targetUserId: ownerId, messageContent: null })],
      nextCursor: null,
    });
    render(<ReportsModal onClose={vi.fn()} server={server} />);

    expect(await screen.findByRole('button', { name: /^Marcar como resuelto/ })).toBeVisible();
    expect(screen.queryByRole('button', { name: /^Vetar y resolver/ })).not.toBeInTheDocument();
  });
});
