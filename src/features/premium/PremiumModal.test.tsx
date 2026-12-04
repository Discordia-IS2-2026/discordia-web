import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiError, AuthContext } from '@discordia/core';

import { createMockPremiumService, MOCK_PREMIUM_PLANS } from '../../services/mock/premium';
import { ServicesProvider } from '../../services/ServicesProvider';
import type { PremiumService } from '../../services/types';
import { PremiumModal } from './PremiumModal';
import { PremiumProvider } from './PremiumProvider';

const user = {
  id: 'u1',
  name: 'Luna',
  email: 'luna@example.com',
  role: 'user' as const,
  created_at: '',
};

function setup(premium: PremiumService, realWindow = false) {
  const navigateTo = vi.fn();
  const onClose = vi.fn();
  render(
    <AuthContext.Provider
      value={{
        user,
        accessToken: 'access',
        isAuthenticated: true,
        login: vi.fn(),
        logout: vi.fn(),
        updateUser: vi.fn(),
      }}
    >
      <ServicesProvider services={{ premium }}>
        <PremiumProvider>
          <PremiumModal navigateTo={realWindow ? undefined : navigateTo} onClose={onClose} />
        </PremiumProvider>
      </ServicesProvider>
    </AuthContext.Provider>,
  );
  return { navigateTo, onClose };
}

it('keeps Discordia open and dispatches Premium to a detached tab', async () => {
  const tab = {
    opener: window as Window | null,
    closed: false,
    document: { title: '' },
    location: { replace: vi.fn() },
    close: vi.fn(),
  };
  vi.spyOn(window, 'open').mockReturnValue(tab as unknown as Window);
  const service = createMockPremiumService({ latencyMs: 20 });
  const start = vi.spyOn(service, 'startCheckout');
  setup(service, true);
  await userEvent.dblClick(await payButton());
  expect(tab.opener).toBeNull();
  await waitFor(() => expect(tab.location.replace).toHaveBeenCalledOnce());
  await waitFor(() => expect(screen.getByRole('button', { name: 'Cerrar Premium' })).toBeEnabled());
  expect(start).toHaveBeenCalledOnce();
  expect(tab.close).not.toHaveBeenCalled();
});

it('does not create Premium when the popup is blocked', async () => {
  vi.spyOn(window, 'open').mockReturnValue(null);
  const service = createMockPremiumService();
  const start = vi.spyOn(service, 'startCheckout');
  setup(service, true);
  await userEvent.click(await payButton());
  expect(await screen.findByRole('alert')).toHaveTextContent(/Permití abrir/);
  expect(start).not.toHaveBeenCalled();
});

it('closes an unused Premium tab on a checkout creation error', async () => {
  const tab = {
    opener: window as Window | null,
    closed: false,
    document: { title: '' },
    location: { replace: vi.fn() },
    close: vi.fn(),
  };
  vi.spyOn(window, 'open').mockReturnValue(tab as unknown as Window);
  const service = createMockPremiumService();
  vi.spyOn(service, 'startCheckout').mockRejectedValue(new Error('network'));
  setup(service, true);
  await userEvent.click(await payButton());
  await screen.findByRole('alert');
  expect(tab.close).toHaveBeenCalled();
  expect(tab.location.replace).not.toHaveBeenCalled();
});

const payButton = async () => {
  const button = await screen.findByRole('button', { name: 'Pagar con Mercado Pago' });
  await waitFor(() => expect(button).toBeEnabled());
  return button;
};

describe('PremiumModal', () => {
  beforeEach(() => vi.stubEnv('VITE_PREMIUM_TEST_PAYER_EMAIL', undefined));
  afterEach(() => vi.unstubAllEnvs());
  async function paidService() {
    const service = createMockPremiumService({ webhookDelayMs: 0 });
    await service.startCheckout(
      { planId: MOCK_PREMIUM_PLANS[0].id, payerEmail: 'buyer@example.com' },
      'paid',
    );
    await service.getBenefits();
    return service;
  }

  it('requires explicit cancellation, ignores backdrop clicks and preserves paid coverage', async () => {
    const service = await paidService();
    const cancel = vi.spyOn(service, 'cancelRenewal');
    const { onClose } = setup(service);
    const cancelButton = await screen.findByRole('button', { name: 'Cancelar renovación' });
    expect(cancelButton.closest('section')).toHaveClass('text-center', 'pt-5');
    expect(cancelButton).toHaveClass('mt-4', 'max-w-full', 'bg-white/5');
    expect(cancelButton).not.toHaveClass('w-full');
    await userEvent.click(cancelButton);
    const dialog = screen.getByRole('dialog', { name: '¿Cancelar la renovación de Premium?' });
    expect(dialog).toHaveClass('text-left');
    fireEvent.pointerDown(dialog, { button: 0, clientX: -10, clientY: -10 });
    fireEvent.click(dialog, { clientX: -10, clientY: -10 });
    expect(dialog).toBeInTheDocument();
    expect(cancel).not.toHaveBeenCalled();
    await userEvent.dblClick(screen.getByRole('button', { name: 'Confirmar cancelación' }));
    await waitFor(() =>
      expect(screen.getByText(/La renovación está cancelada/)).toBeInTheDocument(),
    );
    expect(cancel).toHaveBeenCalledTimes(1);
    expect(await service.getBenefits()).toMatchObject({ active: true });
    expect(onClose).not.toHaveBeenCalled();
  });

  it('cancelling the confirmation sends no mutation', async () => {
    const service = await paidService();
    const cancel = vi.spyOn(service, 'cancelRenewal');
    setup(service);
    await userEvent.click(await screen.findByRole('button', { name: 'Cancelar renovación' }));
    await userEvent.click(screen.getByRole('button', { name: 'Volver' }));
    expect(cancel).not.toHaveBeenCalled();
  });

  it('does not declare a 202 cancellation successful and can refresh its status', async () => {
    const service = await paidService();
    vi.spyOn(service, 'cancelRenewal').mockResolvedValue({
      subscriptionId: 'local',
      renewalStatus: 'UNKNOWN',
      premiumActive: true,
      validUntil: service.state.paidUntil,
      cancellation: {
        id: 'operation',
        status: 'PENDING_VERIFICATION',
        requestedAt: new Date().toISOString(),
        confirmedAt: null,
        lastErrorCode: null,
      },
    });
    setup(service);
    await userEvent.click(await screen.findByRole('button', { name: 'Cancelar renovación' }));
    await userEvent.click(screen.getByRole('button', { name: 'Confirmar cancelación' }));
    expect(await screen.findByText(/Todavía no está confirmada/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Cancelar renovación' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Actualizar estado' })).toBeEnabled();
  });

  it('keeps errors visible, blocks duplicate cancellation and does not close during the request', async () => {
    const service = await paidService();
    let reject!: (error: Error) => void;
    const cancel = vi.spyOn(service, 'cancelRenewal').mockImplementation(
      () =>
        new Promise((_, fail) => {
          reject = fail;
        }),
    );
    const { onClose } = setup(service);
    await userEvent.click(await screen.findByRole('button', { name: 'Cancelar renovación' }));
    await userEvent.dblClick(screen.getByRole('button', { name: 'Confirmar cancelación' }));
    await userEvent.keyboard('{Escape}');
    expect(onClose).not.toHaveBeenCalled();
    expect(cancel).toHaveBeenCalledTimes(1);
    reject(new Error('offline'));
    expect(await screen.findByRole('alert')).toHaveTextContent('No pudimos confirmar');
    await userEvent.click(screen.getByRole('button', { name: 'Volver' }));
    expect(screen.getByRole('alert')).toHaveTextContent('No pudimos confirmar');
  });

  it('muestra beneficios y planes de billing, con el anual elegido', async () => {
    setup(createMockPremiumService());
    expect(screen.getByText('Adjuntos de hasta 50 MB')).toBeInTheDocument();
    expect(await screen.findByRole('radio', { name: /Anual/ })).toHaveAttribute(
      'aria-checked',
      'true',
    );
    expect(screen.getByRole('radio', { name: /Mensual.*ARS 2\.500.*por mes/ })).toBeInTheDocument();
    expect(screen.getByText('2 meses gratis')).toBeInTheDocument();
  });

  it('centers a single monthly plan with a bounded width and a centered heading', async () => {
    setup(createMockPremiumService({ plans: MOCK_PREMIUM_PLANS.slice(0, 1) }));
    const monthly = await screen.findByRole('radio', { name: /Mensual/ });
    const group = screen.getByRole('radiogroup', { name: 'Elegí tu plan' });
    expect(group).toHaveClass('flex', 'flex-wrap', 'justify-center');
    expect(screen.getByText('Elegí tu plan')).toHaveClass('text-center');
    expect(monthly).toHaveClass('w-full', 'max-w-72');
    expect(monthly).toHaveAttribute('aria-checked', 'true');
    expect(await payButton()).toBeEnabled();
  });

  it('keeps multiple plans centered and wrapping without changing selection', async () => {
    setup(
      createMockPremiumService({
        plans: [
          ...MOCK_PREMIUM_PLANS,
          { ...MOCK_PREMIUM_PLANS[0], id: 'third-plan', name: 'Trimestral', frequency: 3 },
        ],
      }),
    );
    const annual = await screen.findByRole('radio', { name: /Anual/ });
    const cards = screen.getAllByRole('radio');
    expect(cards).toHaveLength(3);
    for (const card of cards) expect(card).toHaveClass('max-w-72', 'sm:flex-1', 'sm:basis-60');
    expect(annual).toHaveAttribute('aria-checked', 'true');
    const monthly = screen.getByRole('radio', { name: /Mensual/ });
    await userEvent.click(monthly);
    expect(monthly).toHaveAttribute('aria-checked', 'true');
    expect(annual).toHaveAttribute('aria-checked', 'false');
  });

  it('doble clic en pagar crea un solo checkout y redirige una vez', async () => {
    const service = createMockPremiumService({ latencyMs: 20 });
    const spy = vi.spyOn(service, 'startCheckout');
    const { navigateTo } = setup(service);
    const button = await payButton();

    await userEvent.dblClick(button);
    await waitFor(() => expect(navigateTo).toHaveBeenCalledOnce());
    expect(spy).toHaveBeenCalledOnce();
    expect(spy.mock.calls[0][0]).toEqual({
      planId: MOCK_PREMIUM_PLANS[1].id,
      payerEmail: 'luna@example.com',
    });
    expect(navigateTo.mock.calls[0][0]).toContain('/premium/success');
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Cerrar Premium' })).toBeEnabled(),
    );
  });

  it('si MP rechaza, muestra el error y el reintento usa otra clave', async () => {
    const service = createMockPremiumService({
      failNext: {
        startCheckout: new ApiError('rejected', 502, { code: 'PROVIDER_REQUEST_REJECTED' }),
      },
    });
    const spy = vi.spyOn(service, 'startCheckout');
    const { navigateTo } = setup(service);
    await userEvent.click(await payButton());

    expect(await screen.findByRole('alert')).toHaveTextContent('No se realizó ningún cargo');
    await userEvent.click(screen.getByRole('button', { name: 'Reintentar pago' }));
    await waitFor(() => expect(navigateTo).toHaveBeenCalledOnce());
    expect(spy.mock.calls[1][1]).not.toBe(spy.mock.calls[0][1]);
  });

  it('ante un 503 reintenta con la misma clave (sería un replay)', async () => {
    const service = createMockPremiumService({
      failNext: {
        startCheckout: new ApiError('down', 503, { code: 'PAYMENT_PROVIDER_UNAVAILABLE' }),
      },
    });
    const spy = vi.spyOn(service, 'startCheckout');
    setup(service);
    await userEvent.click(await payButton());
    await userEvent.click(await screen.findByRole('button', { name: 'Reintentar pago' }));
    await waitFor(() => expect(spy).toHaveBeenCalledTimes(2));
    expect(spy.mock.calls[1][1]).toBe(spy.mock.calls[0][1]);
  });

  it('con un pago pendiente ofrece continuarlo en vez de crear otro', async () => {
    const service = createMockPremiumService({ outcome: 'pending' });
    const started = await service.startCheckout(
      { planId: MOCK_PREMIUM_PLANS[0].id, payerEmail: 'luna@example.com' },
      'previa',
    );
    const spy = vi.spyOn(service, 'startCheckout');
    const { navigateTo } = setup(service);

    await userEvent.click(await screen.findByRole('button', { name: 'Continuar pago' }));
    expect(navigateTo).toHaveBeenCalledWith(started.checkoutUrl);
    expect(spy).not.toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: 'Pagar con Mercado Pago' })).toBeNull();
  });

  it('si ya es Premium muestra el plan activo y el vencimiento', async () => {
    const service = createMockPremiumService({ now: () => Date.parse('2026-11-12T12:00:00Z') });
    await service.startCheckout(
      { planId: MOCK_PREMIUM_PLANS[1].id, payerEmail: 'luna@example.com' },
      'k',
    );
    setup(service);
    expect(await screen.findByText('¡Ya sos Premium!')).toBeInTheDocument();
    expect(screen.getByText('Anual · ARS 25.000/año')).toBeInTheDocument();
    expect(screen.getByText(/Vigente hasta el 12 de noviembre de 2027/)).toBeInTheDocument();
  });

  it('no redirige a una URL de pago que no sea HTTPS ni del mismo origen', async () => {
    const service = createMockPremiumService({ origin: 'http://evil.test' });
    const { navigateTo } = setup(service);
    await userEvent.click(await payButton());
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(navigateTo).not.toHaveBeenCalled();
  });
});
