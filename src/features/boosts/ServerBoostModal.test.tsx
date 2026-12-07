import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiError } from '@discordia/core';
import type { BoostMutation, BoostQuote, ServerBoosts } from '@discordia/core';
import { ServerBoostModal, type ServerBoostApi } from './ServerBoostModal';

const levels: ServerBoosts['levels'] = [
  { level: 1, requiredBoosts: 5, benefits: { emojiCapacity: 100, customBanner: false } },
  { level: 2, requiredBoosts: 15, benefits: { emojiCapacity: 150, customBanner: true } },
  { level: 3, requiredBoosts: 30, benefits: { emojiCapacity: 250, customBanner: true } },
];

const summary = (
  boostCount: number,
  level: ServerBoosts['level'],
  myBoosts: ServerBoosts['myBoosts'] = [],
): ServerBoosts => {
  const next = levels.find((candidate) => candidate.level > level);
  return {
    serverId: 'server-1',
    boostCount,
    level,
    benefits: { emojiCapacity: 50, customBanner: false },
    nextLevel: next ? { ...next, missingBoosts: next.requiredBoosts - boostCount } : null,
    levels,
    myBoosts,
  };
};

const quote = (balance: number): BoostQuote => ({
  pricePoints: '100',
  balance: String(balance),
  missingPoints: String(Math.max(0, 100 - balance)),
});

const mine = { id: 'boost-1', pricePoints: 100, boostedAt: '2026-11-20T12:00:00Z' };

const setup = (api: Partial<ServerBoostApi> = {}) => {
  const full: ServerBoostApi = {
    get: vi.fn().mockResolvedValue(summary(4, 0)),
    quote: vi.fn().mockResolvedValue(quote(250)),
    boost: vi.fn(),
    withdraw: vi.fn(),
    ...api,
  };
  const props = { onClose: vi.fn(), onLevelChanged: vi.fn() };
  render(
    <MemoryRouter>
      <ServerBoostModal api={full} serverId="server-1" serverName="Discordia" {...props} />
    </MemoryRouter>,
  );
  return { api: full, props };
};

beforeEach(() => {
  HTMLDialogElement.prototype.showModal = vi.fn(function (this: HTMLDialogElement) {
    this.setAttribute('open', '');
  });
  HTMLDialogElement.prototype.close = vi.fn(function (this: HTMLDialogElement) {
    this.removeAttribute('open');
  });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('ServerBoostModal', () => {
  it('shows the level, progress, benefits and price', async () => {
    setup();
    expect(await screen.findByText('4 boosts')).toBeTruthy();
    expect(screen.getByText('Falta 1 boost para el nivel 1')).toBeTruthy();
    expect(screen.getAllByText('Banner personalizado del servidor')).toHaveLength(2);
    // Nivel 0: ningún beneficio desbloqueado todavía.
    expect(
      screen.getByText(/Todavía ninguno: el servidor desbloquea el nivel 1 con 5 boosts/),
    ).toBeTruthy();
    expect(screen.getByText('Hasta 250 emojis personalizados')).toBeTruthy();
    expect(screen.getByText('100 puntos')).toBeTruthy();
  });

  it('CA1/CA3: confirms, spends points and announces the new level', async () => {
    const result: BoostMutation = {
      ...summary(5, 1, [mine]),
      boostId: 'boost-1',
      levelChanged: true,
    };
    const { api, props } = setup({ boost: vi.fn().mockResolvedValue(result) });
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: /Boostear servidor/ }));
    expect(screen.getByText(/los puntos no se devuelven/)).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Confirmar boost' }));
    expect(await screen.findByText('¡Gracias! El servidor subió al nivel 1.')).toBeTruthy();
    expect(api.boost).toHaveBeenCalledWith('server-1');
    expect(screen.getByText('5 boosts')).toBeTruthy();
    expect(props.onLevelChanged).toHaveBeenCalledWith(result);
    expect(screen.getByText('Tus boosts en este servidor (1)')).toBeTruthy();
  });

  it('boosts several times in one go, capped by the balance', async () => {
    const after = (count: number): BoostMutation => ({
      ...summary(4 + count, count >= 1 ? 1 : 0),
      boostId: `boost-${count}`,
      levelChanged: count === 1,
    });
    const boost = vi
      .fn()
      .mockResolvedValueOnce(after(1))
      .mockResolvedValueOnce(after(2))
      .mockResolvedValueOnce(after(3));
    const { props } = setup({ boost, quote: vi.fn().mockResolvedValue(quote(350)) });
    const user = userEvent.setup();
    const more = await screen.findByRole('button', { name: 'Un boost más' });
    await user.click(screen.getByRole('button', { name: 'Máx (3)' }));
    expect((more as HTMLButtonElement).disabled).toBe(true);
    await user.click(screen.getByRole('button', { name: /Boostear ×3/ }));
    expect(screen.getByText(/Gastar 300 puntos para sumar 3 boosts a Discordia/)).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Confirmar 3 boosts' }));
    expect(
      await screen.findByText('¡Gracias por los 3 boosts! El servidor subió al nivel 1.'),
    ).toBeTruthy();
    expect(boost).toHaveBeenCalledTimes(3);
    expect(screen.getByText('7 boosts')).toBeTruthy();
    expect(props.onLevelChanged).toHaveBeenCalledTimes(1);
  });

  it('keeps the boosts already charged when one of the batch fails', async () => {
    const boost = vi
      .fn()
      .mockResolvedValueOnce({ ...summary(5, 1), boostId: 'b1', levelChanged: true })
      .mockRejectedValueOnce(
        new ApiError('Payment Required', 402, {
          code: 'BOOST_INSUFFICIENT_POINTS',
          missingPoints: 40,
        }),
      );
    setup({ boost, quote: vi.fn().mockResolvedValue(quote(260)) });
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Un boost más' }));
    await user.click(screen.getByRole('button', { name: /Boostear ×2/ }));
    await user.click(screen.getByRole('button', { name: 'Confirmar 2 boosts' }));
    expect(await screen.findByText('Se aplicaron 1 de 2 boosts.')).toBeTruthy();
    expect(screen.getByText('5 boosts')).toBeTruthy();
    expect(boost).toHaveBeenCalledTimes(2);
  });

  it('CA2: without enough points the button is disabled and the missing balance is shown', async () => {
    setup({ quote: vi.fn().mockResolvedValue(quote(30)) });
    expect(await screen.findByText(/Te faltan 70 puntos/)).toBeTruthy();
    expect(
      (screen.getByRole('button', { name: /Boostear servidor/ }) as HTMLButtonElement).disabled,
    ).toBe(true);
    expect(screen.getByRole('link', { name: 'Conseguir puntos' }).getAttribute('href')).toBe(
      '/points',
    );
  });

  it('CA2: a 402 from the server reports the missing points', async () => {
    const { api } = setup({
      boost: vi.fn().mockRejectedValue(
        new ApiError('Payment Required', 402, {
          code: 'BOOST_INSUFFICIENT_POINTS',
          missingPoints: 20,
        }),
      ),
    });
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: /Boostear servidor/ }));
    await user.click(screen.getByRole('button', { name: 'Confirmar boost' }));
    expect(
      (
        await screen.findAllByText('Te faltan 20 puntos para boostear este servidor.', {
          exact: false,
        })
      ).length,
    ).toBeGreaterThan(0);
    expect(api.boost).toHaveBeenCalledTimes(1);
  });

  it('US nivel CA1: lists the benefits the server has unlocked', async () => {
    setup({
      get: vi.fn().mockResolvedValue({
        ...summary(16, 2),
        benefits: { emojiCapacity: 150, customBanner: true },
      }),
    });
    const section = await screen.findByRole('region', { name: 'Beneficios desbloqueados' });
    expect(section.textContent).toContain('Hasta 150 emojis personalizados');
    expect(section.textContent).toContain('Banner personalizado del servidor');
    expect(screen.getByText('Faltan 14 boosts para el nivel 3')).toBeTruthy();
  });

  it('CA4: withdraws an own boost without refund and reports the lost level', async () => {
    const result: BoostMutation = { ...summary(14, 1), boostId: 'boost-1', levelChanged: true };
    const { api } = setup({
      get: vi.fn().mockResolvedValue(summary(15, 2, [mine])),
      withdraw: vi.fn().mockResolvedValue(result),
    });
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Retirar' }));
    await user.click(screen.getByRole('button', { name: 'Retirar sin reembolso' }));
    expect(await screen.findByText('Retiraste tu boost. El servidor bajó a nivel 1.')).toBeTruthy();
    expect(api.withdraw).toHaveBeenCalledWith('server-1', 'boost-1');
    await waitFor(() => expect(screen.queryByText(/Tus boosts en este servidor/)).toBeNull());
  });

  it('offers a retry when the boosts cannot be loaded', async () => {
    const get = vi
      .fn()
      .mockRejectedValueOnce(new ApiError('down', 503, null))
      .mockResolvedValue(summary(0, 0));
    setup({ get });
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Reintentar' }));
    expect(await screen.findByText('0 boosts')).toBeTruthy();
  });
});
