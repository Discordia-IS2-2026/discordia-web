import { render, screen } from '@testing-library/react';
import { MemoryRouter, Outlet } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AuthContext } from '@discordia/core';
import { AppRoutes } from './AppRoutes';
import { rememberInviteForLogin } from './returnAfterLogin';

vi.mock('../components/AppShell', () => ({ AppShell: () => <Outlet /> }));
vi.mock('../pages/PointsPage', () => ({
  PointsPage: ({ returning }: { returning?: boolean }) => (
    <div>{returning ? 'points-return' : 'points-store'}</div>
  ),
}));
vi.mock('../pages/AppearancePage', () => ({ AppearancePage: () => <div>appearance</div> }));
vi.mock('../pages/SoundsPage', () => ({ SoundsPage: () => <div>sounds</div> }));
vi.mock('../pages/AccountSecurityPage', () => ({ AccountSecurityPage: () => <div>security</div> }));
vi.mock('../pages/PremiumReturnPage', () => ({
  PremiumReturnPage: ({ kind }: { kind: string }) => <div>premium-{kind}</div>,
}));
vi.mock('../pages/DirectMessagesPage', () => ({
  DirectMessagesPage: ({ view }: { view?: string }) => <div>{view || 'messages'}</div>,
}));
vi.mock('../pages/LoginPage', () => ({ LoginPage: () => <div>login</div> }));
vi.mock('../pages/InvitePage', () => ({ InvitePage: () => <div>invite</div> }));

function open(path: string, authenticated = true) {
  render(
    <AuthContext.Provider
      value={{
        user: null,
        accessToken: authenticated ? 'test-token' : null,
        isAuthenticated: authenticated,
        login: vi.fn(),
        logout: vi.fn(),
        updateUser: vi.fn(),
      }}
    >
      <MemoryRouter initialEntries={[path]}>
        <AppRoutes />
      </MemoryRouter>
    </AuthContext.Provider>,
  );
}

describe('merged application routes', () => {
  it.each([
    ['/points', 'points-store'],
    ['/points/return?status=approved', 'points-return'],
    ['/settings/appearance', 'appearance'],
    ['/settings/sounds', 'sounds'],
    ['/settings/security', 'security'],
    ['/friends', 'friends'],
    ['/messages', 'messages'],
    ['/premium/success', 'premium-success'],
    ['/premium/pending', 'premium-pending'],
    ['/premium/failure', 'premium-failure'],
  ])('preserves %s alongside the other branch routes', (path, content) => {
    open(path);
    expect(screen.getByText(content)).toBeInTheDocument();
  });

  it.each(['/points', '/points/return', '/settings/appearance', '/settings/sounds'])(
    'requires authentication for %s',
    (path) => {
      open(path, false);
      expect(screen.getByText('login')).toBeInTheDocument();
    },
  );

  it.each(['/', '/app'])(
    'with a session, %s lands on the direct messages (old Explorar URL included)',
    (path) => {
      open(path);
      expect(screen.getByText('messages')).toBeInTheDocument();
    },
  );
});

describe('after login', () => {
  afterEach(() => sessionStorage.clear());

  it('resumes a pending invitation once, then goes to the direct messages', () => {
    rememberInviteForLogin('/invite/abc');
    open('/app');
    expect(screen.getByText('invite')).toBeInTheDocument();
  });

  it('requires authentication for /app', () => {
    open('/app', false);
    expect(screen.getByText('login')).toBeInTheDocument();
  });
});
