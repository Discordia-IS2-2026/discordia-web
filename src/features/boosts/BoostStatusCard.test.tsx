import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { ServerBoosts } from '@discordia/core';
import { BoostStatusCard } from './BoostStatusCard';

const levels: ServerBoosts['levels'] = [
  { level: 1, requiredBoosts: 5, benefits: { emojiCapacity: 100, customBanner: false } },
  { level: 2, requiredBoosts: 15, benefits: { emojiCapacity: 150, customBanner: true } },
  { level: 3, requiredBoosts: 30, benefits: { emojiCapacity: 250, customBanner: true } },
];

const summary = (boostCount: number, level: ServerBoosts['level'], emojiCapacity: number) => {
  const next = levels.find((candidate) => candidate.level > level);
  return {
    serverId: 'server-1',
    boostCount,
    level,
    benefits: { emojiCapacity, customBanner: level >= 2 },
    nextLevel: next ? { ...next, missingBoosts: next.requiredBoosts - boostCount } : null,
    levels,
    myBoosts: [],
  } satisfies ServerBoosts;
};

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('BoostStatusCard', () => {
  it('CA1/CA2: shows the level, unlocked benefits, accumulated and missing boosts', async () => {
    const onOpen = vi.fn();
    render(
      <BoostStatusCard
        load={vi.fn().mockResolvedValue(summary(17, 2, 150))}
        onOpen={onOpen}
        serverId="server-1"
      />,
    );
    expect(await screen.findByText('Nivel 2 · 17 boosts')).toBeTruthy();
    expect(screen.getByText('Faltan 13 boosts para el nivel 3')).toBeTruthy();
    expect(
      screen.getByText('Hasta 150 emojis personalizados · Banner personalizado del servidor'),
    ).toBeTruthy();
    await userEvent.setup().click(screen.getByRole('button'));
    expect(onOpen).toHaveBeenCalled();
  });

  it('at level 0 shows the progress without benefits', async () => {
    render(
      <BoostStatusCard
        load={vi.fn().mockResolvedValue(summary(2, 0, 50))}
        onOpen={vi.fn()}
        serverId="server-1"
      />,
    );
    expect(await screen.findByText('Sin nivel · 2 boosts')).toBeTruthy();
    expect(screen.getByText('Faltan 3 boosts para el nivel 1')).toBeTruthy();
    expect(screen.queryByText(/emojis personalizados/)).toBeNull();
  });

  it('keeps a plain entry when the boosts cannot be loaded', async () => {
    const load = vi.fn().mockRejectedValue(new Error('down'));
    render(<BoostStatusCard load={load} onOpen={vi.fn()} serverId="server-1" />);
    expect(screen.getByRole('button', { name: /Boosts del servidor/ })).toBeTruthy();
  });
});
