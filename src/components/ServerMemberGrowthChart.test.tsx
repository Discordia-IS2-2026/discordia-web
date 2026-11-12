import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { serversApi } from '@discordia/core';
import { ServerMemberGrowthChart } from './ServerMemberGrowthChart';

afterEach(() => vi.restoreAllMocks());

it.each([
  [0, 0],
  [3, 12],
])(
  'shows integer Y ticks and both coordinates on hover and focus (%s, %s)',
  async (first, last) => {
    vi.spyOn(serversApi, 'getMemberGrowth').mockResolvedValue({
      serverId: 'server',
      period: '7d',
      from: '2026-11-10',
      to: '2026-11-11',
      points: [
        { date: '2026-11-10', members: first },
        { date: '2026-11-11', members: last },
      ],
    });
    render(<ServerMemberGrowthChart serverId="server" period="7d" />);
    const chart = await screen.findByRole('img', { name: /Evolución diaria/ });
    const tickLabels = [
      ...chart.querySelectorAll('text[text-anchor="end"][dominant-baseline="middle"]'),
    ].map((tick) => tick.textContent);
    expect(tickLabels).toEqual(last === 0 ? ['0', '1'] : ['0', '3', '6', '9', '12']);
    const point = screen.getByLabelText(`2026-11-11: ${last} miembros`);
    fireEvent.mouseEnter(point);
    expect(screen.getByRole('tooltip')).toHaveTextContent(
      `Fecha (UTC): 2026-11-11Miembros: ${last}`,
    );
    expect(chart.querySelectorAll('line[stroke-dasharray]')).toHaveLength(2);
    fireEvent.mouseLeave(chart);
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();
    fireEvent.focus(point);
    expect(screen.getByRole('tooltip')).toHaveTextContent(`Miembros: ${last}`);
    fireEvent.keyDown(point, { key: 'Escape' });
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();
  },
);
