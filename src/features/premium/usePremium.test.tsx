import { act, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ApiError, AuthContext } from '@discordia/core';

import { createMockPremiumService, MOCK_PREMIUM_PLANS } from '../../services/mock/premium';
import { ServicesProvider } from '../../services/ServicesProvider';
import type { PremiumService } from '../../services/types';
import { usePremium } from './PremiumContext';
import { PremiumProvider } from './PremiumProvider';

const user = {
  id: 'u1',
  name: 'Luna',
  email: 'luna@example.com',
  role: 'user' as const,
  created_at: '',
};

function setup(premium: PremiumService, getUser: () => typeof user | null = () => user) {
  const wrapper = ({ children }: { children: ReactNode }) => (
    <AuthContext.Provider
      value={{
        user: getUser(),
        accessToken: 'access',
        isAuthenticated: true,
        login: vi.fn(),
        logout: vi.fn(),
        updateUser: vi.fn(),
      }}
    >
      <ServicesProvider services={{ premium }}>
        <PremiumProvider pollDelaysMs={[0, 1, 1, 1, 1]}>{children}</PremiumProvider>
      </ServicesProvider>
    </AuthContext.Provider>
  );
  return renderHook(() => usePremium(), { wrapper });
}

describe('usePremium', () => {
  it('refreshes benefits once for combined focus and visibility events', async () => {
    const service = createMockPremiumService();
    const benefits = vi.spyOn(service, 'getBenefits');
    const { result } = setup(service);
    await waitFor(() => expect(result.current.status).toBe('ready'));
    const count = benefits.mock.calls.length;
    benefits.mockResolvedValue({ active: true, validUntil: '2099-01-01T00:00:00Z' });
    await act(async () => {
      window.dispatchEvent(new Event('focus'));
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await waitFor(() => expect(result.current.isPremium).toBe(true));
    expect(benefits).toHaveBeenCalledTimes(count + 1);
  });
  afterEach(() => vi.unstubAllEnvs());
  it('clears coverage on account change and ignores a late response from the previous account', async () => {
    let actor: typeof user | null = user;
    const service = createMockPremiumService();
    let resolve!: (value: { active: boolean; validUntil: string | null }) => void;
    vi.spyOn(service, 'getBenefits').mockImplementationOnce(
      () =>
        new Promise((done) => {
          resolve = done;
        }),
    );
    const { result, rerender } = setup(service, () => actor);
    actor = { ...user, id: 'second-account' };
    rerender();
    await waitFor(() => expect(result.current.status).toBe('ready'));
    await act(async () => resolve({ active: true, validUntil: '2099-01-01T00:00:00Z' }));
    expect(result.current.isPremium).toBe(false);
    actor = null;
    rerender();
    expect(result.current.subscription).toBeNull();
    expect(result.current.isPremium).toBe(false);
  });

  it('refreshes via the existing visibility mechanism', async () => {
    const service = createMockPremiumService();
    const get = vi.spyOn(service, 'getBenefits');
    const { result } = setup(service);
    await waitFor(() => expect(result.current.status).toBe('ready'));
    const before = get.mock.calls.length;
    await act(async () => document.dispatchEvent(new Event('visibilitychange')));
    await waitFor(() => expect(get.mock.calls.length).toBeGreaterThan(before));
  });

  it('fuera del provider se comporta como no premium', () => {
    const { result } = renderHook(() => usePremium());
    expect(result.current).toMatchObject({ isPremium: false, phase: 'inactive' });
  });

  it('carga planes y estado al entrar', async () => {
    const { result } = setup(createMockPremiumService());
    await waitFor(() => expect(result.current.status).toBe('ready'));
    expect(result.current.plans).toHaveLength(MOCK_PREMIUM_PLANS.length);
    expect(result.current.isPremium).toBe(false);
  });

  it.each([
    [true, ' buyer@testuser.com ', 'buyer@testuser.com'],
    [true, undefined, 'luna@example.com'],
    [true, ' ', 'luna@example.com'],
    [false, 'buyer@testuser.com', 'buyer@testuser.com'],
    [false, undefined, 'luna@example.com'],
  ])(
    'usa el comprador de prueba si está configurado (DEV=%s, override=%s)',
    async (dev, override, payerEmail) => {
      vi.stubEnv('DEV', dev);
      vi.stubEnv('VITE_PREMIUM_TEST_PAYER_EMAIL', override);
      const service = createMockPremiumService();
      const spy = vi.spyOn(service, 'startCheckout');
      const { result } = setup(service);
      await waitFor(() => expect(result.current.status).toBe('ready'));
      await act(() => result.current.startCheckout(MOCK_PREMIUM_PLANS[0].id, 'key-1'));
      expect(spy).toHaveBeenCalledWith({ planId: MOCK_PREMIUM_PLANS[0].id, payerEmail }, 'key-1');
    },
  );

  it('el polling refleja el pago confirmado por billing', async () => {
    let now = Date.parse('2026-11-12T12:00:00.000Z');
    const service = createMockPremiumService({ webhookDelayMs: 1000, now: () => now });
    const { result } = setup(service);
    await waitFor(() => expect(result.current.status).toBe('ready'));
    await act(() => result.current.startCheckout(MOCK_PREMIUM_PLANS[0].id, 'key-1'));
    await act(() => result.current.refresh());
    expect(result.current.phase).toBe('pending');

    now += 1000; // llega el webhook
    await act(() => result.current.pollUntilSettled());
    expect(result.current).toMatchObject({
      isPremium: true,
      phase: 'active',
      plan: { id: MOCK_PREMIUM_PLANS[0].id },
      validUntil: '2026-12-12T12:00:01.000Z',
    });
  });

  it('si billing no responde queda en error', async () => {
    const service = createMockPremiumService({
      failNext: { getBenefits: new ApiError('caído', 503, null) },
    });
    const { result } = setup(service);
    await waitFor(() => expect(result.current.status).toBe('error'));
    expect(result.current.isPremium).toBe(false);
  });
});
