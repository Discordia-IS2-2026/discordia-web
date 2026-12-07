import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthContext } from '@discordia/core';
import type * as Core from '@discordia/core';
import { createMockPremiumService } from '../../services/mock/premium';
import { ServicesProvider } from '../../services/ServicesProvider';
import type { PremiumService, PublicPremiumBadge } from '../../services/types';
import { PUBLIC_BADGE_TTL_MS } from '../premium/usePublicPremiumBadge';
import { MemberProfileModal } from './MemberProfileModal';

const mocks = vi.hoisted(() => ({ profile: vi.fn() }));
vi.mock('@discordia/core', async (original) => ({
  ...(await original<typeof Core>()),
  usePublicProfile: mocks.profile,
  useCommonServers: () => ({ servers: [], isLoading: false, error: null, reload: vi.fn() }),
  useUserPresence: () => ({ presence: {}, activities: {} }),
}));
const first = '22222222-2222-4222-8222-222222222222';
const second = '33333333-3333-4333-8333-333333333333';
const viewer = {
  id: '11111111-1111-4111-8111-111111111111',
  name: 'Free viewer',
  email: 'viewer@example.com',
  role: 'user' as const,
  created_at: '',
};

function setup(service: PremiumService, target = first) {
  let selected = target;
  let actor: typeof viewer | null = viewer;
  const content = () => (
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
        <MemberProfileModal userId={selected} onClose={vi.fn()} />
      </ServicesProvider>
    </AuthContext.Provider>
  );
  const view = render(content());
  return {
    ...view,
    select: (id: string) => {
      selected = id;
      view.rerender(content());
    },
    account: (user: typeof viewer | null) => {
      actor = user;
      view.rerender(content());
    },
  };
}

beforeEach(() => {
  mocks.profile.mockImplementation((id: string) => ({
    profile: {
      id,
      name: id === first ? 'Premium member' : 'Other member',
      avatar_url: null,
      bio: null,
    },
    isLoading: false,
    notFound: false,
    error: null,
  }));
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('public Premium badge', () => {
  it('lets a free viewer see the target badge, not their own benefits', async () => {
    const service = createMockPremiumService();
    const get = vi
      .spyOn(service, 'getPublicBadge')
      .mockResolvedValue({ userId: first, premium: true });
    const own = vi.spyOn(service, 'getBenefits');
    setup(service);
    const badge = await screen.findByRole('img', { name: 'Discordia Premium' });
    expect(get).toHaveBeenCalledWith(first);
    expect(own).not.toHaveBeenCalled();
    fireEvent.focus(badge);
    expect(screen.getByRole('tooltip')).toHaveTextContent('Discordia Premium');
    expect(screen.queryByText(viewer.email)).not.toBeInTheDocument();
  });

  it('does not show a crown for an inactive target', async () => {
    const service = createMockPremiumService();
    const get = vi.spyOn(service, 'getPublicBadge');
    setup(service);
    await waitFor(() => expect(get).toHaveBeenCalledTimes(1));
    await act(async () => {});
    expect(screen.queryByRole('img', { name: 'Discordia Premium' })).not.toBeInTheDocument();
  });

  it('does not query Billing or show a badge for a missing profile', () => {
    mocks.profile.mockReturnValue({ profile: null, isLoading: false, notFound: true, error: null });
    const service = createMockPremiumService();
    const get = vi.spyOn(service, 'getPublicBadge');
    setup(service);
    expect(screen.getByText('Perfil no disponible')).toBeInTheDocument();
    expect(get).not.toHaveBeenCalled();
    expect(screen.queryByRole('img', { name: 'Discordia Premium' })).not.toBeInTheDocument();
  });

  it('discards late responses and isolates cached badges by target', async () => {
    const service = createMockPremiumService();
    let resolve!: (data: PublicPremiumBadge) => void;
    const get = vi
      .spyOn(service, 'getPublicBadge')
      .mockImplementationOnce(
        () =>
          new Promise((done) => {
            resolve = done;
          }),
      )
      .mockResolvedValue({ userId: second, premium: false });
    const view = setup(service);
    await waitFor(() => expect(get).toHaveBeenCalledTimes(1));
    view.select(second);
    await waitFor(() => expect(get).toHaveBeenCalledTimes(2));
    await act(async () => resolve({ userId: first, premium: true }));
    expect(screen.getByRole('heading', { name: 'Other member' })).toBeInTheDocument();
    expect(screen.queryByRole('img', { name: 'Discordia Premium' })).not.toBeInTheDocument();
    view.select(first);
    await screen.findByRole('img', { name: 'Discordia Premium' });
    expect(get).toHaveBeenCalledTimes(2);
    view.select(second);
    expect(screen.queryByRole('img', { name: 'Discordia Premium' })).not.toBeInTheDocument();
  });

  it('revalidates expiry within the short TTL and cleans up timers on close', async () => {
    vi.useFakeTimers();
    const service = createMockPremiumService();
    const get = vi
      .spyOn(service, 'getPublicBadge')
      .mockResolvedValueOnce({ userId: first, premium: true })
      .mockResolvedValue({ userId: first, premium: false });
    const view = setup(service);
    await act(async () => {});
    expect(screen.getByRole('img', { name: 'Discordia Premium' })).toBeInTheDocument();
    await act(() => vi.advanceTimersByTimeAsync(PUBLIC_BADGE_TTL_MS));
    expect(get).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole('img', { name: 'Discordia Premium' })).not.toBeInTheDocument();
    view.unmount();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('removes stale confirmation after Billing errors and allows recovery on focus or retry', async () => {
    const service = createMockPremiumService();
    const get = vi
      .spyOn(service, 'getPublicBadge')
      .mockResolvedValueOnce({ userId: first, premium: true })
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValue({ userId: first, premium: false });
    setup(service);
    await screen.findByRole('img', { name: 'Discordia Premium' });
    fireEvent(document, new Event('visibilitychange'));
    const retry = await screen.findByRole('button', { name: /No pudimos verificar la insignia/ });
    expect(screen.queryByRole('img', { name: 'Discordia Premium' })).not.toBeInTheDocument();
    fireEvent.click(retry);
    await waitFor(() => expect(get).toHaveBeenCalledTimes(3));
    await waitFor(() =>
      expect(
        screen.queryByRole('button', { name: /No pudimos verificar la insignia/ }),
      ).not.toBeInTheDocument(),
    );
  });

  it('does not carry cached confirmation across logout or viewer changes', async () => {
    const service = createMockPremiumService();
    const get = vi
      .spyOn(service, 'getPublicBadge')
      .mockResolvedValueOnce({ userId: first, premium: true })
      .mockResolvedValue({ userId: first, premium: false });
    const view = setup(service);
    await screen.findByRole('img', { name: 'Discordia Premium' });
    view.account(null);
    expect(screen.queryByRole('img', { name: 'Discordia Premium' })).not.toBeInTheDocument();
    view.account({ ...viewer, id: 'different-viewer' });
    await waitFor(() => expect(get).toHaveBeenCalledTimes(2));
    expect(screen.queryByRole('img', { name: 'Discordia Premium' })).not.toBeInTheDocument();
  });

  it('does not accept a malformed or mismatched badge response', async () => {
    const service = createMockPremiumService();
    vi.spyOn(service, 'getPublicBadge').mockResolvedValue({ userId: second, premium: true });
    setup(service);
    await screen.findByRole('button', { name: /No pudimos verificar la insignia/ });
    expect(screen.queryByRole('img', { name: 'Discordia Premium' })).not.toBeInTheDocument();
  });
});
