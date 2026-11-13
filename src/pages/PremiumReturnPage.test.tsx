import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';

import { AuthContext } from '@discordia/core';

import { PremiumProvider } from '../features/premium/PremiumProvider';
import { createMockPremiumService, MOCK_PREMIUM_PLANS } from '../services/mock/premium';
import type { MockPremiumOptions } from '../services/mock/premium';
import { ServicesProvider } from '../services/ServicesProvider';
import type { PremiumReturnKind } from '../routes/paths';
import { PremiumReturnPage } from './PremiumReturnPage';

const user = {
  id: 'u1',
  name: 'Luna',
  email: 'l@example.com',
  role: 'user' as const,
  created_at: '',
};

async function setup(kind: PremiumReturnKind, options: MockPremiumOptions, checkout = true) {
  const service = createMockPremiumService(options);
  if (checkout)
    await service.startCheckout({ planId: MOCK_PREMIUM_PLANS[0].id, payerEmail: user.email }, 'k');
  render(
    <MemoryRouter initialEntries={[`/premium/${kind}?status=approved&preapproval_id=falso`]}>
      <AuthContext.Provider
        value={{
          user,
          accessToken: 'a',
          isAuthenticated: true,
          login: vi.fn(),
          logout: vi.fn(),
          updateUser: vi.fn(),
        }}
      >
        <ServicesProvider services={{ premium: service }}>
          <PremiumProvider pollDelaysMs={[0, 5, 5, 5]}>
            <PremiumReturnPage kind={kind} />
          </PremiumProvider>
        </ServicesProvider>
      </AuthContext.Provider>
    </MemoryRouter>,
  );
  return service;
}

describe('PremiumReturnPage', () => {
  it('consulta con reintentos hasta que billing confirma el pago', async () => {
    let now = 0;
    await setup('success', { webhookDelayMs: 10, now: () => now });
    // La primera lectura ve el pago pendiente: sigue verificando.
    expect(screen.getByText('Verificando tu pago...')).toBeInTheDocument();
    now = 10; // el webhook llega mientras se consulta
    expect(await screen.findByText('¡Ya sos Premium!')).toBeInTheDocument();
  });

  it('un pago en efectivo queda en "siendo procesado"', async () => {
    await setup('pending', { outcome: 'pending' });
    expect(await screen.findByText('Tu pago está siendo procesado')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Volver a verificar' })).toBeInTheDocument();
  });

  it('un rechazo muestra el error con reintento', async () => {
    await setup('failure', { outcome: 'reject' });
    expect(await screen.findByText('No se pudo completar el pago')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Reintentar pago' })).toBeInTheDocument();
  });

  it('ignora los parámetros de la URL: sin pago en billing no hay Premium', async () => {
    await setup('success', {}, false);
    expect(
      await screen.findByText('No encontramos un pago de Premium para tu cuenta.'),
    ).toBeInTheDocument();
    expect(screen.queryByText('¡Ya sos Premium!')).toBeNull();
  });
});
