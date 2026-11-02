import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type * as CoreNamespace from '@discordia/core';
import { ServerActivityMetricsPanel } from './ServerActivityMetricsPanel';

const mocks = vi.hoisted(() => ({ getActivityMetrics: vi.fn(), getMemberGrowth: vi.fn() }));

vi.mock('@discordia/core', async (importOriginal) => {
  const actual = await importOriginal<typeof CoreNamespace>();
  return {
    ...actual,
    serversApi: { ...actual.serversApi, getActivityMetrics: mocks.getActivityMetrics, getMemberGrowth: mocks.getMemberGrowth },
  };
});

afterEach(() => vi.clearAllMocks());
beforeEach(() => {
  mocks.getMemberGrowth.mockImplementation(async (_serverId: string, period: string) => ({
    serverId: '11111111-1111-4111-8111-111111111111', period,
    from: '2026-10-24T00:00:00.000Z', to: '2026-10-30T12:00:00.000Z',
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
  render(<ServerActivityMetricsPanel serverId="11111111-1111-4111-8111-111111111111" />);

  expect(await screen.findByText('Miembros activos')).toBeInTheDocument();
  expect(screen.getByText('Miembros activos').parentElement).toHaveTextContent('2');
  expect(screen.getByText('8')).toBeInTheDocument();
  expect(screen.getByText('1')).toBeInTheDocument();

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
  render(<ServerActivityMetricsPanel serverId="11111111-1111-4111-8111-111111111111" />);

  expect(await screen.findByText('No hubo actividad en este período.')).toHaveAttribute('role', 'status');
  expect(screen.queryByText('Miembros activos')).not.toBeInTheDocument();

  await user.click(screen.getByRole('button', { name: '30 días' }));
  expect(await screen.findByText('Miembros activos')).toBeInTheDocument();
  expect(screen.queryByText('No hubo actividad en este período.')).not.toBeInTheDocument();
});

it('shows daily growth including declines and updates with the selected period', async () => {
  mocks.getActivityMetrics.mockResolvedValue({
    serverId: '11111111-1111-4111-8111-111111111111', period: '7d',
    from: '2026-10-24T00:00:00.000Z', to: '2026-10-30T12:00:00.000Z',
    activeMembers: 0, messagesSent: 0, newMembers: 0, hasActivity: false,
  });
  const user = userEvent.setup();
  render(<ServerActivityMetricsPanel serverId="11111111-1111-4111-8111-111111111111" />);
  expect(await screen.findByRole('img', { name: /Evolución diaria de miembros/ })).toBeInTheDocument();
  expect(screen.getByText('2026-10-30: 2 miembros')).toBeInTheDocument();
  expect(screen.getByText('Ver miembros por día')).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: '30 días' }));
  expect(await screen.findByText('2026-10-30: 4 miembros')).toBeInTheDocument();
  expect(mocks.getMemberGrowth).toHaveBeenLastCalledWith(
    '11111111-1111-4111-8111-111111111111', '30d', expect.any(AbortSignal),
  );
});
