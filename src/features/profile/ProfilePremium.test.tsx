import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { AuthContext } from '@discordia/core';
import type { RegisteredUser } from '@discordia/core';

import { createMockPremiumService, MOCK_PREMIUM_PLANS } from '../../services/mock/premium';
import { ServicesProvider } from '../../services/ServicesProvider';
import type { PremiumBenefits, PremiumService } from '../../services/types';
import { PremiumProvider } from '../premium/PremiumProvider';
import { ProfileView } from './ProfileView';

vi.mock('../../components/PushNotificationsToggle', () => ({
  PushNotificationsToggle: () => null,
}));
vi.mock('./ProfileConnections', () => ({ ProfileConnections: () => null }));

const user: RegisteredUser = {
  id: 'profile-owner',
  name: 'Luna',
  email: 'luna@example.com',
  role: 'user',
  created_at: '2026-01-01T00:00:00Z',
};
const active = { active: true, validUntil: '2099-01-01T00:00:00Z' };
const inactive = { active: false, validUntil: null };

function setup(service: PremiumService, getUser: () => RegisteredUser | null = () => user) {
  function App() {
    const actor = getUser();
    return (
      <MemoryRouter>
        <AuthContext.Provider
          value={{
            user: actor,
            accessToken: actor ? 'token' : null,
            isAuthenticated: !!actor,
            login: vi.fn(),
            logout: vi.fn(),
            updateUser: vi.fn(),
          }}
        >
          <ServicesProvider services={{ premium: service }}>
            <PremiumProvider>
              {actor && (
                <ProfileView
                  user={actor}
                  profile={null}
                  serverCount={1}
                  titleId="profile-title"
                  onEdit={vi.fn()}
                  onClose={vi.fn()}
                />
              )}
            </PremiumProvider>
          </ServicesProvider>
        </AuthContext.Provider>
      </MemoryRouter>
    );
  }
  const view = render(<App />);
  return { ...view, update: () => view.rerender(<App />) };
}

describe('Premium badge in the authenticated profile', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('reuses confirmed coverage, displays a crown beside the name and an accessible tooltip', async () => {
    const service = createMockPremiumService();
    const get = vi.spyOn(service, 'getBenefits').mockResolvedValue(active);
    setup(service);
    const badge = await screen.findByRole('img', { name: 'Discordia Premium' });
    expect(badge.textContent).toBe('');
    expect(badge).toHaveClass('h-6', 'w-6');
    expect(badge.parentElement?.parentElement).toContainElement(
      screen.getByRole('heading', { name: user.name }),
    );
    fireEvent.focus(badge);
    expect(screen.getByRole('tooltip')).toHaveTextContent('Discordia Premium');
    expect(badge).toHaveAttribute('aria-describedby', screen.getByRole('tooltip').id);
    fireEvent.keyDown(badge, { key: 'Escape' });
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();
    fireEvent.mouseEnter(badge);
    expect(screen.getByRole('tooltip')).toBeInTheDocument();
    fireEvent.mouseLeave(badge);
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();
    expect(get).toHaveBeenCalledTimes(1);
  });

  it('uses a subscription action instead of repeating Premium status, with consistent button sizes', async () => {
    const service = createMockPremiumService();
    const get = vi.spyOn(service, 'getBenefits').mockResolvedValue(inactive);
    setup(service);
    const freeAction = await screen.findByRole('button', { name: 'Hacete Premium' });
    const classes = freeAction.className;
    const edit = screen.getByRole('button', { name: 'Editar perfil' });
    expect(freeAction).toHaveClass('min-h-10', 'px-4', 'py-2.5', 'flex-1');
    expect(edit).toHaveClass('min-h-10', 'px-4', 'py-2.5', 'flex-1');
    get.mockResolvedValue(active);
    fireEvent(document, new Event('visibilitychange'));
    const subscriptionAction = await screen.findByRole('button', { name: 'Mi suscripción' });
    expect(subscriptionAction.className).toBe(classes);
    expect(screen.queryByRole('button', { name: 'Premium activo' })).not.toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'Discordia Premium' })).toBeInTheDocument();
  });

  it('keeps the compact badge in the name row and allows long names to wrap without truncation', async () => {
    const service = createMockPremiumService();
    vi.spyOn(service, 'getBenefits').mockResolvedValue(active);
    const longUser = { ...user, name: 'UnNombreDeUsuarioMuyLargoSinEspacios'.repeat(4) };
    setup(service, () => longUser);
    const badge = await screen.findByRole('img', { name: 'Discordia Premium' });
    const heading = screen.getByRole('heading', { name: longUser.name });
    expect(heading).toHaveClass('min-w-0', '[overflow-wrap:anywhere]');
    expect(heading.parentElement).toHaveClass('items-center');
    expect(heading.parentElement).not.toHaveClass('flex-wrap');
    expect(badge.parentElement).toHaveClass('shrink-0');
    expect(badge.parentElement?.parentElement).toBe(heading.parentElement);
    expect(
      screen.getByRole('button', { name: 'Editar perfil' }).parentElement?.parentElement,
    ).toHaveClass('flex-wrap');
  });

  it('anchors the tooltip outside the badge and keeps it inside viewport edges', async () => {
    const service = createMockPremiumService();
    vi.spyOn(service, 'getBenefits').mockResolvedValue(active);
    setup(service);
    const badge = await screen.findByRole('img', { name: 'Discordia Premium' });
    let anchorLeft = window.innerWidth - 32;
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (
      this: HTMLElement,
    ) {
      if (this.hasAttribute('data-premium-badge')) return new DOMRect(anchorLeft, 200, 24, 24);
      if (this.getAttribute('role') === 'tooltip') return new DOMRect(0, 0, 144, 32);
      return new DOMRect();
    });
    fireEvent.mouseEnter(badge);
    const tooltip = screen.getByRole('tooltip');
    expect(tooltip).toHaveClass('absolute', 'bottom-full', 'mb-2', 'pointer-events-none');
    expect(tooltip).toHaveStyle({ left: '-120px' });
    anchorLeft = 0;
    fireEvent(window, new Event('resize'));
    expect(tooltip).toHaveStyle({ left: '8px' });
    fireEvent.blur(badge);
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();
  });

  it('does not show a badge for a free user', async () => {
    setup(createMockPremiumService());
    await screen.findByRole('button', { name: 'Hacete Premium' });
    expect(screen.queryByRole('img', { name: 'Discordia Premium' })).not.toBeInTheDocument();
    expect(screen.queryByText(/No pudimos verificar/)).not.toBeInTheDocument();
  });

  it('keeps the badge after cancellation while paid coverage remains', async () => {
    const service = createMockPremiumService();
    vi.spyOn(service, 'getBenefits').mockResolvedValue(active);
    vi.spyOn(service, 'getSubscription').mockResolvedValue({
      id: 'subscription',
      planId: MOCK_PREMIUM_PLANS[0].id,
      status: 'CANCELED',
      providerStatus: 'cancelled',
      checkoutUrl: null,
      amountMinor: '999999',
      currency: 'ARS',
      frequency: 1,
      interval: 'MONTHS',
      lastErrorCode: null,
      createdAt: '2026-01-01T00:00:00Z',
    });
    setup(service);
    expect(await screen.findByRole('img', { name: 'Discordia Premium' })).toBeInTheDocument();
  });

  it('hides expired coverage even when a subscription remains ACTIVE', async () => {
    const service = createMockPremiumService();
    vi.spyOn(service, 'getBenefits').mockResolvedValue(inactive);
    vi.spyOn(service, 'getSubscription').mockResolvedValue({
      id: 'subscription',
      planId: MOCK_PREMIUM_PLANS[0].id,
      status: 'ACTIVE',
      providerStatus: 'authorized',
      checkoutUrl: null,
      amountMinor: '999999',
      currency: 'ARS',
      frequency: 1,
      interval: 'MONTHS',
      lastErrorCode: null,
      createdAt: '2026-01-01T00:00:00Z',
    });
    setup(service);
    await screen.findByRole('button', { name: 'Hacete Premium' });
    expect(screen.queryByRole('img', { name: 'Discordia Premium' })).not.toBeInTheDocument();
  });

  it('removes the badge at the known expiry without polling or reloading', async () => {
    vi.useFakeTimers();
    const service = createMockPremiumService();
    const get = vi.spyOn(service, 'getBenefits').mockResolvedValue({
      active: true,
      validUntil: new Date(Date.now() + 1000).toISOString(),
    });
    const view = setup(service);
    await act(() => vi.advanceTimersByTimeAsync(0));
    expect(screen.getByRole('img', { name: 'Discordia Premium' })).toBeInTheDocument();
    await act(() => vi.advanceTimersByTime(1000));
    expect(screen.queryByRole('img', { name: 'Discordia Premium' })).not.toBeInTheDocument();
    expect(get).toHaveBeenCalledTimes(1);
    view.unmount();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('distinguishes loading and network errors from free status and allows retry', async () => {
    const service = createMockPremiumService();
    const get = vi
      .spyOn(service, 'getBenefits')
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValue(active);
    setup(service);
    expect(screen.getByText('Consultando estado Premium…')).toBeInTheDocument();
    await screen.findByText('No pudimos verificar tu estado Premium.');
    expect(screen.queryByRole('button', { name: 'Hacete Premium' })).not.toBeInTheDocument();
    expect(screen.queryByRole('img', { name: 'Discordia Premium' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
    await screen.findByRole('img', { name: 'Discordia Premium' });
    expect(get).toHaveBeenCalledTimes(2);
  });

  it('does not retain a badge as confirmed after a failed refresh', async () => {
    const service = createMockPremiumService();
    vi.spyOn(service, 'getBenefits')
      .mockResolvedValueOnce(active)
      .mockRejectedValue(new Error('offline'));
    setup(service);
    await screen.findByRole('img', { name: 'Discordia Premium' });
    fireEvent(document, new Event('visibilitychange'));
    await screen.findByText('No pudimos verificar tu estado Premium.');
    expect(screen.queryByRole('img', { name: 'Discordia Premium' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Hacete Premium' })).not.toBeInTheDocument();
  });

  it.each([
    {},
    { active: 'true', validUntil: null },
    { active: true, validUntil: 'invalid' },
    { active: true, validUntil: null },
  ])('treats malformed benefits as unknown: %j', async (response) => {
    const service = createMockPremiumService();
    vi.spyOn(service, 'getBenefits').mockResolvedValue(response as PremiumBenefits);
    setup(service);
    await screen.findByText('No pudimos verificar tu estado Premium.');
    expect(screen.queryByRole('img', { name: 'Discordia Premium' })).not.toBeInTheDocument();
  });

  it('clears confirmed coverage on logout/account change and ignores late responses', async () => {
    let actor: RegisteredUser | null = user;
    const service = createMockPremiumService();
    let resolve!: (benefits: PremiumBenefits) => void;
    const get = vi
      .spyOn(service, 'getBenefits')
      .mockResolvedValueOnce(active)
      .mockImplementationOnce(
        () =>
          new Promise((done) => {
            resolve = done;
          }),
      )
      .mockResolvedValue(inactive);
    const view = setup(service, () => actor);
    await screen.findByRole('img', { name: 'Discordia Premium' });
    fireEvent(document, new Event('visibilitychange'));
    await waitFor(() => expect(get).toHaveBeenCalledTimes(2));
    actor = { ...user, id: 'another-user', name: 'Sol' };
    view.update();
    expect(screen.queryByRole('img', { name: 'Discordia Premium' })).not.toBeInTheDocument();
    await screen.findByRole('button', { name: 'Hacete Premium' });
    await act(async () => resolve(active));
    expect(screen.queryByRole('img', { name: 'Discordia Premium' })).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Sol' })).toBeInTheDocument();
    get.mockResolvedValue(active);
    fireEvent(document, new Event('visibilitychange'));
    await screen.findByRole('img', { name: 'Discordia Premium' });
    actor = null;
    view.update();
    expect(screen.queryByRole('img', { name: 'Discordia Premium' })).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Sol' })).not.toBeInTheDocument();
  });
});
