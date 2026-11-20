import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthContext } from '@discordia/core';
import type * as Core from '@discordia/core';
import { createMockPremiumService } from '../../services/mock/premium';
import { ServicesProvider } from '../../services/ServicesProvider';
import type { PremiumService, PublicPremiumBadge } from '../../services/types';
import { PUBLIC_BADGE_TTL_MS, usePublicPremiumBadge } from '../premium/usePublicPremiumBadge';
import { MemberList } from './MemberList';

const mocks = vi.hoisted(() => ({ members: vi.fn() }));
vi.mock('./useMemberList', () => ({ useMemberList: mocks.members }));
vi.mock('./useTopRoles', () => ({ useTopRoles: () => ({ roles: [], byUser: {} }) }));
vi.mock('@discordia/core', async (original) => ({
  ...(await original<typeof Core>()),
  useUserPresence: () => ({ presence: {}, activities: {} }),
  useUserProfiles: (ids: string[]) =>
    Object.fromEntries(
      ids.map((id) => [id, { id, name: `Usuario ${id.slice(-4)}`, avatar_url: null }]),
    ),
}));
const viewer = {
  id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  name: 'Viewer',
  email: 'viewer@example.com',
  role: 'user' as const,
  created_at: '',
};
const ids = Array.from(
  { length: 205 },
  (_, i) => `bbbbbbbb-bbbb-4bbb-8bbb-${i.toString(16).padStart(12, '0')}`,
);
const server = {
  id: '11111111-1111-4111-8111-111111111111',
  name: 'Servidor',
  ownerId: viewer.id,
  iconUrl: null,
};
const page = (userIds: string[]) => ({
  members: userIds.map((userId) => ({
    membershipId: `membership-${userId}`,
    userId,
    joinedAt: '',
  })),
  isLoading: false,
  error: null,
  hasMore: false,
  isLoadingMore: false,
  reload: vi.fn(),
  loadMore: vi.fn(),
});
function ProfileProbe() {
  const badge = usePublicPremiumBadge(ids[0]);
  return <span data-testid="profile-badge">{String(badge.premium)}</span>;
}
function setup(service: PremiumService) {
  let selectedServer = server;
  let open = true;
  let actor: typeof viewer | null = viewer;
  let probe = false;
  const onProfile = vi.fn();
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
        <MemberList
          server={selectedServer}
          currentUserId={actor?.id}
          isOpen={open}
          onClose={vi.fn()}
          onOpenProfile={onProfile}
        />
        {probe && <ProfileProbe />}
      </ServicesProvider>
    </AuthContext.Provider>
  );
  const view = render(content());
  return {
    ...view,
    onProfile,
    update: () => view.rerender(content()),
    show: (value: boolean) => {
      open = value;
      view.rerender(content());
    },
    server: (id: string) => {
      selectedServer = { ...server, id };
      view.rerender(content());
    },
    account: (value: typeof viewer | null) => {
      actor = value;
      view.rerender(content());
    },
    probe: () => {
      probe = true;
      view.rerender(content());
    },
  };
}
beforeEach(() => {
  mocks.members.mockReturnValue(page(ids.slice(0, 2)));
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('Premium badges in the members panel', () => {
  it('uses one batch, renders only eligible crowns and keeps profile actions and accessible tooltips', async () => {
    const service = createMockPremiumService();
    const batch = vi
      .spyOn(service, 'getPublicBadges')
      .mockImplementation(async (userIds) =>
        userIds.map((userId) => ({ userId, premium: userId === ids[0] })),
      );
    const single = vi.spyOn(service, 'getPublicBadge');
    const view = setup(service);
    const badge = await screen.findByRole('img', { name: 'Discordia Premium' });
    expect(batch).toHaveBeenCalledTimes(1);
    expect(batch).toHaveBeenCalledWith(ids.slice(0, 2));
    expect(single).not.toHaveBeenCalled();
    const row = screen.getByText('Usuario 0000').closest('li')!;
    expect(within(row).getByRole('img', { name: 'Discordia Premium' })).toBe(badge);
    expect(
      within(screen.getByText('Usuario 0001').closest('li')!).queryByRole('img', {
        name: 'Discordia Premium',
      }),
    ).not.toBeInTheDocument();
    fireEvent.focus(badge);
    const tooltip = screen.getByRole('tooltip');
    expect(tooltip).toHaveTextContent('Discordia Premium');
    expect(tooltip).toHaveClass('fixed');
    expect(tooltip.parentElement).toBe(document.body);
    expect(badge).toHaveAttribute('aria-describedby', tooltip.id);
    fireEvent.keyDown(badge, { key: 'Escape' });
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();
    fireEvent.click(row);
    expect(view.onProfile).toHaveBeenCalledWith(expect.objectContaining({ userId: ids[0] }));
    view.probe();
    await waitFor(() => expect(screen.getByTestId('profile-badge')).toHaveTextContent('true'));
    expect(single).not.toHaveBeenCalled();
  });

  it('fetches only newly loaded members on pagination and deduplicates IDs', async () => {
    const service = createMockPremiumService();
    const batch = vi
      .spyOn(service, 'getPublicBadges')
      .mockImplementation(async (userIds) => userIds.map((userId) => ({ userId, premium: true })));
    const view = setup(service);
    await waitFor(() =>
      expect(screen.getAllByRole('img', { name: 'Discordia Premium' })).toHaveLength(2),
    );
    mocks.members.mockReturnValue(page(ids.slice(0, 3)));
    view.update();
    await waitFor(() =>
      expect(screen.getAllByRole('img', { name: 'Discordia Premium' })).toHaveLength(3),
    );
    expect(batch.mock.calls.map(([userIds]) => userIds)).toEqual([ids.slice(0, 2), [ids[2]]]);
  });

  it('chunks large loaded lists into requests of at most 100 instead of N+1', async () => {
    mocks.members.mockReturnValue(page(ids));
    const service = createMockPremiumService();
    const batch = vi
      .spyOn(service, 'getPublicBadges')
      .mockImplementation(async (userIds) =>
        userIds.map((userId) => ({ userId, premium: userId === ids[0] })),
      );
    const single = vi.spyOn(service, 'getPublicBadge');
    setup(service);
    await screen.findByRole('img', { name: 'Discordia Premium' });
    expect(batch.mock.calls.map(([userIds]) => userIds.length)).toEqual([100, 100, 5]);
    expect(single).not.toHaveBeenCalled();
  });

  it('does not fetch when hidden or empty and reuses fresh cached results on reopening', async () => {
    mocks.members.mockReturnValue(page([]));
    const service = createMockPremiumService();
    const batch = vi
      .spyOn(service, 'getPublicBadges')
      .mockImplementation(async (userIds) => userIds.map((userId) => ({ userId, premium: true })));
    const view = setup(service);
    expect(batch).not.toHaveBeenCalled();
    view.show(false);
    mocks.members.mockReturnValue(page(ids.slice(0, 2)));
    view.update();
    await act(async () => {});
    expect(batch).not.toHaveBeenCalled();
    view.show(true);
    await waitFor(() =>
      expect(screen.getAllByRole('img', { name: 'Discordia Premium' })).toHaveLength(2),
    );
    view.show(false);
    view.show(true);
    await waitFor(() =>
      expect(screen.getAllByRole('img', { name: 'Discordia Premium' })).toHaveLength(2),
    );
    expect(batch).toHaveBeenCalledTimes(1);
  });

  it('ignores stale server responses and clears badges on account changes', async () => {
    let resolve!: (rows: PublicPremiumBadge[]) => void;
    const service = createMockPremiumService();
    const batch = vi
      .spyOn(service, 'getPublicBadges')
      .mockImplementationOnce(
        () =>
          new Promise((done) => {
            resolve = done;
          }),
      )
      .mockImplementation(async (userIds) => userIds.map((userId) => ({ userId, premium: false })));
    mocks.members.mockImplementation((id) => page(id === server.id ? [ids[0]] : [ids[1]]));
    const view = setup(service);
    await waitFor(() => expect(batch).toHaveBeenCalledTimes(1));
    view.server('second-server');
    await waitFor(() => expect(batch).toHaveBeenCalledTimes(2));
    await act(async () => resolve([{ userId: ids[0], premium: true }]));
    expect(screen.queryByRole('img', { name: 'Discordia Premium' })).not.toBeInTheDocument();
    batch.mockImplementation(async (userIds) =>
      userIds.map((userId) => ({ userId, premium: true })),
    );
    fireEvent(document, new Event('visibilitychange'));
    await screen.findByRole('img', { name: 'Discordia Premium' });
    view.account(null);
    expect(screen.queryByRole('img', { name: 'Discordia Premium' })).not.toBeInTheDocument();
    batch.mockImplementation(async (userIds) =>
      userIds.map((userId) => ({ userId, premium: false })),
    );
    view.account({ ...viewer, id: 'another-viewer' });
    await waitFor(() => expect(batch).toHaveBeenCalledTimes(4));
    expect(screen.queryByRole('img', { name: 'Discordia Premium' })).not.toBeInTheDocument();
  });

  it('preserves the list after errors, retries manually and never displays partial malformed results', async () => {
    const service = createMockPremiumService();
    const batch = vi
      .spyOn(service, 'getPublicBadges')
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce([{ userId: ids[0], premium: true }])
      .mockImplementation(async (userIds) => userIds.map((userId) => ({ userId, premium: true })));
    setup(service);
    fireEvent.click(await screen.findByRole('button', { name: 'Reintentar insignias' }));
    await waitFor(() => expect(batch).toHaveBeenCalledTimes(2));
    await screen.findByRole('button', { name: 'Reintentar insignias' });
    expect(screen.getByText('Usuario 0000')).toBeInTheDocument();
    expect(screen.getByText('Usuario 0001')).toBeInTheDocument();
    expect(screen.queryByRole('img', { name: 'Discordia Premium' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar insignias' }));
    await waitFor(() =>
      expect(screen.getAllByRole('img', { name: 'Discordia Premium' })).toHaveLength(2),
    );
  });

  it('expires eligibility, refreshes on foreground and clears timers when hidden', async () => {
    vi.useFakeTimers();
    mocks.members.mockReturnValue(page([ids[0]]));
    const service = createMockPremiumService();
    const batch = vi
      .spyOn(service, 'getPublicBadges')
      .mockResolvedValueOnce([{ userId: ids[0], premium: true }])
      .mockResolvedValue([{ userId: ids[0], premium: false }]);
    const view = setup(service);
    await act(async () => {});
    expect(screen.getByRole('img', { name: 'Discordia Premium' })).toBeInTheDocument();
    await act(() => vi.advanceTimersByTimeAsync(PUBLIC_BADGE_TTL_MS));
    expect(screen.queryByRole('img', { name: 'Discordia Premium' })).not.toBeInTheDocument();
    expect(batch).toHaveBeenCalledTimes(2);
    fireEvent(document, new Event('visibilitychange'));
    await act(async () => {});
    expect(batch).toHaveBeenCalledTimes(3);
    view.show(false);
    expect(vi.getTimerCount()).toBe(0);
  });
});
