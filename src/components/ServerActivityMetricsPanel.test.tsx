import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type * as CoreNamespace from '@discordia/core';
import { ServerActivityMetricsPanel } from './ServerActivityMetricsPanel';

const mocks = vi.hoisted(() => ({ getActivityMetrics: vi.fn(), getMemberGrowth: vi.fn() }));

vi.mock('@discordia/core', async (importOriginal) => {
  const actual = await importOriginal<typeof CoreNamespace>();
  return {
    ...actual,
    serversApi: {
      ...actual.serversApi,
      getActivityMetrics: mocks.getActivityMetrics,
      getMemberGrowth: mocks.getMemberGrowth,
    },
  };
});

afterEach(() => vi.clearAllMocks());

it('uses the shared animated loading indicators for both requests', () => {
  mocks.getActivityMetrics.mockImplementationOnce(() => new Promise(() => {}));
  mocks.getMemberGrowth.mockImplementationOnce(() => new Promise(() => {}));
  render(<ServerActivityMetricsPanel serverName="Comunidad" serverId="server" />);

  const statuses = screen.getAllByRole('status');
  expect(statuses).toHaveLength(2);
  expect(statuses[0]).toHaveTextContent('Cargando métricas…');
  expect(statuses[1]).toHaveTextContent('Cargando evolución de miembros…');
  for (const status of statuses) {
    expect(status).toHaveClass('flex', 'items-center', 'text-sm', 'text-fg-subtle');
    expect(status.querySelector('.animate-spin')).toHaveAttribute('aria-hidden', 'true');
  }
  expect(screen.getByRole('button', { name: 'Exportar CSV' })).toBeDisabled();
});

it.each(['metrics', 'growth'])('retries a failed %s request independently', async (failed) => {
  mocks.getActivityMetrics.mockResolvedValue({
    serverId: 'server',
    period: '7d',
    from: '2026-11-10',
    to: '2026-11-11',
    activeMembers: 1,
    messagesSent: 8,
    newMembers: 2,
    hasActivity: true,
  });
  const failedRequest = failed === 'metrics' ? mocks.getActivityMetrics : mocks.getMemberGrowth;
  const otherRequest = failed === 'metrics' ? mocks.getMemberGrowth : mocks.getActivityMetrics;
  failedRequest.mockRejectedValueOnce(new Error('Error de conexión'));
  render(<ServerActivityMetricsPanel serverName="Comunidad" serverId="server" />);

  const alert = await screen.findByRole('alert');
  expect(alert).toHaveClass('rounded-2xl', 'text-sm', 'text-danger-300');
  fireEvent.click(within(alert).getByRole('button', { name: 'Reintentar' }));

  await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument());
  expect(await screen.findByText('Miembros activos')).toBeInTheDocument();
  expect(
    await screen.findByRole('img', { name: /Evolución diaria de miembros/ }),
  ).toBeInTheDocument();
  expect(failedRequest).toHaveBeenCalledTimes(2);
  expect(otherRequest).toHaveBeenCalledTimes(1);
});

it('shows daily messages and joins with their own values and refreshes the period', async () => {
  mocks.getActivityMetrics.mockImplementation(async (_id: string, period: string) => ({
    serverId: 'server',
    period,
    from: '2026-11-10',
    to: '2026-11-11',
    activeMembers: 1,
    messagesSent: 8,
    newMembers: 2,
    hasActivity: true,
    daily: [
      { date: '2026-11-10', messagesSent: 0, newMembers: 0 },
      { date: '2026-11-11', messagesSent: period === '7d' ? 8 : 15, newMembers: 2 },
    ],
  }));
  render(<ServerActivityMetricsPanel serverName="Comunidad" serverId="server" />);
  const messages = await screen.findByRole('region', { name: 'Mensajes por día' });
  const joins = screen.getByRole('region', { name: 'Nuevos miembros por día' });
  fireEvent.mouseEnter(within(messages).getByLabelText('2026-11-11: 8 mensajes'));
  expect(within(messages).getByRole('tooltip')).toHaveTextContent('Mensajes: 8');
  fireEvent.focus(within(joins).getByLabelText('2026-11-11: 2 nuevos miembros'));
  expect(within(joins).getByRole('tooltip')).toHaveTextContent('Nuevos miembros: 2');
  fireEvent.click(screen.getByRole('button', { name: '30 días' }));
  expect(await screen.findByLabelText('2026-11-11: 15 mensajes')).toBeInTheDocument();
  expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();
});
beforeEach(() => {
  mocks.getMemberGrowth.mockImplementation(async (_serverId: string, period: string) => ({
    serverId: '11111111-1111-4111-8111-111111111111',
    period,
    from: '2026-10-24T00:00:00.000Z',
    to: '2026-10-30T12:00:00.000Z',
    points: [
      { date: '2026-10-29', members: 3 },
      { date: '2026-10-30', members: period === '7d' ? 2 : 4 },
    ],
  }));
});

it('shows the three counts for the selected period', async () => {
  mocks.getActivityMetrics.mockImplementation(async (_serverId: string, period: string) => ({
    serverId: '11111111-1111-4111-8111-111111111111',
    period,
    from: '2026-10-23T00:00:00.000Z',
    to: '2026-10-30T00:00:00.000Z',
    activeMembers: period === '7d' ? 2 : 5,
    messagesSent: 8,
    newMembers: 1,
    hasActivity: true,
  }));
  const user = userEvent.setup();
  render(
    <ServerActivityMetricsPanel
      serverName="Comunidad"
      serverId="11111111-1111-4111-8111-111111111111"
    />,
  );

  expect(await screen.findByText('Miembros activos')).toBeInTheDocument();
  expect(screen.getByText('Miembros activos').parentElement).toHaveTextContent('2');
  expect(screen.getByText('8')).toBeInTheDocument();
  expect(screen.getByText('Nuevos miembros').parentElement).toHaveTextContent('1');

  await user.click(screen.getByRole('button', { name: '30 días' }));
  expect(await screen.findByText('5')).toBeInTheDocument();
  expect(mocks.getActivityMetrics).toHaveBeenLastCalledWith(
    '11111111-1111-4111-8111-111111111111',
    '30d',
    expect.any(AbortSignal),
  );
});

it('shows a no-activity message only for periods with no activity', async () => {
  mocks.getActivityMetrics.mockImplementation(async (_serverId: string, period: string) => ({
    serverId: '11111111-1111-4111-8111-111111111111',
    period,
    from: '2026-10-23T00:00:00.000Z',
    to: '2026-10-30T00:00:00.000Z',
    activeMembers: period === '7d' ? 0 : 2,
    messagesSent: period === '7d' ? 0 : 3,
    newMembers: 0,
    hasActivity: period !== '7d',
  }));
  const user = userEvent.setup();
  render(
    <ServerActivityMetricsPanel
      serverName="Comunidad"
      serverId="11111111-1111-4111-8111-111111111111"
    />,
  );

  expect(await screen.findByText('No hubo actividad en este período.')).toHaveAttribute(
    'role',
    'status',
  );
  expect(screen.queryByText('Miembros activos')).not.toBeInTheDocument();

  await user.click(screen.getByRole('button', { name: '30 días' }));
  expect(await screen.findByText('Miembros activos')).toBeInTheDocument();
  expect(screen.queryByText('No hubo actividad en este período.')).not.toBeInTheDocument();
});

it('shows daily growth including declines and updates with the selected period', async () => {
  mocks.getActivityMetrics.mockResolvedValue({
    serverId: '11111111-1111-4111-8111-111111111111',
    period: '7d',
    from: '2026-10-24T00:00:00.000Z',
    to: '2026-10-30T12:00:00.000Z',
    activeMembers: 0,
    messagesSent: 0,
    newMembers: 0,
    hasActivity: false,
  });
  const user = userEvent.setup();
  render(
    <ServerActivityMetricsPanel
      serverName="Comunidad"
      serverId="11111111-1111-4111-8111-111111111111"
    />,
  );
  expect(
    await screen.findByRole('img', { name: /Evolución diaria de miembros/ }),
  ).toBeInTheDocument();
  expect(screen.getByText('2026-10-30: 2 miembros')).toBeInTheDocument();
  expect(screen.getByText('Ver miembros por día')).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: '30 días' }));
  expect(await screen.findByText('2026-10-30: 4 miembros')).toBeInTheDocument();
  expect(mocks.getMemberGrowth).toHaveBeenLastCalledWith(
    '11111111-1111-4111-8111-111111111111',
    '30d',
    expect.any(AbortSignal),
  );
});

it.each([7, 30, 90])('downloads the selected %s-day period after confirmation', async (days) => {
  const serverId = '11111111-1111-4111-8111-111111111111';
  mocks.getActivityMetrics.mockImplementation(async (_serverId: string, period: string) => ({
    serverId,
    period,
    from: '2026-09-30T12:00:00.000Z',
    to: '2026-10-30T12:00:00.000Z',
    activeMembers: 4,
    daily: Array.from({ length: days }, (_, index) => ({
      date: new Date(Date.UTC(2026, 9, index + 1)).toISOString().slice(0, 10),
      activeMembers: 2,
      messagesSent: index,
      newMembers: 1,
    })),
    messagesSent: 9,
    newMembers: 2,
    hasActivity: true,
  }));
  const previousCreate = URL.createObjectURL;
  const previousRevoke = URL.revokeObjectURL;
  const createObjectURL = vi.fn(() => 'blob:metrics');
  URL.createObjectURL = createObjectURL;
  URL.revokeObjectURL = vi.fn();
  const downloadedNames: string[] = [];
  const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
    this: HTMLAnchorElement,
  ) {
    downloadedNames.push(this.download);
  });
  try {
    const user = userEvent.setup();
    render(<ServerActivityMetricsPanel serverName="Comunidad" serverId={serverId} />);
    await screen.findByText('Miembros activos');
    await user.click(screen.getByRole('button', { name: `${days} días` }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Exportar CSV' })).toBeEnabled());
    await user.click(screen.getByRole('button', { name: 'Exportar CSV' }));
    expect(downloadedNames).toHaveLength(0);
    expect(screen.getByText(`¿Exportar el detalle diario de ${days} días?`)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Confirmar exportación' }));
    await waitFor(() =>
      expect(downloadedNames).toEqual([
        `discordia-actividad-Comunidad-${days}-dias-2026-10-30.csv`,
      ]),
    );
    expect(createObjectURL).toHaveBeenCalledWith(expect.any(Blob));
    expect(mocks.getActivityMetrics).toHaveBeenLastCalledWith(serverId, `${days}d`);
  } finally {
    click.mockRestore();
    URL.createObjectURL = previousCreate;
    URL.revokeObjectURL = previousRevoke;
  }
});

it('does not download if access is denied when confirming export', async () => {
  const serverId = '11111111-1111-4111-8111-111111111111';
  mocks.getActivityMetrics
    .mockResolvedValueOnce({
      serverId,
      period: '7d',
      from: '2026-10-23T00:00:00.000Z',
      to: '2026-10-30T00:00:00.000Z',
      activeMembers: 2,
      messagesSent: 8,
      newMembers: 1,
      hasActivity: true,
    })
    .mockRejectedValueOnce(new Error('Acceso denegado'));
  const createObjectURL = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:metrics');
  try {
    const user = userEvent.setup();
    render(<ServerActivityMetricsPanel serverName="Comunidad" serverId={serverId} />);
    await screen.findByText('Miembros activos');
    await user.click(screen.getByRole('button', { name: 'Exportar CSV' }));
    await user.click(screen.getByRole('button', { name: 'Confirmar exportación' }));
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(createObjectURL).not.toHaveBeenCalled();
  } finally {
    createObjectURL.mockRestore();
  }
});
