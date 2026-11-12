import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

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

function setup(premium: PremiumService) {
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
          <PremiumModal navigateTo={navigateTo} onClose={onClose} />
        </PremiumProvider>
      </ServicesProvider>
    </AuthContext.Provider>,
  );
  return { navigateTo, onClose };
}

const payButton = () => screen.findByRole('button', { name: 'Pagar con Mercado Pago' });

describe('PremiumModal', () => {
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
    expect(screen.getByRole('button', { name: /Redirigiendo a Mercado Pago/ })).toBeDisabled();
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
