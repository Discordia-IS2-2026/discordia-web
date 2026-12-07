import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

import { ApiError, FriendsContext, friendInvitesApi } from '@discordia/core';
import type { FriendInvitePreview, FriendsContextValue } from '@discordia/core';

import { FriendInvitePage } from '../../pages/FriendInvitePage';
import {
  forgetInviteAfterLogin,
  pendingInviteAfterLogin,
  rememberInviteForLogin,
} from '../../routes/returnAfterLogin';
import { FriendInviteLink } from './FriendInviteLink';

// US Amigos, link de invitación (web): crear/copiar/revocar, la página del link y
// volver al link después del login.

const CODE = 'Ab3_dE-fGh1jK2lM3nO4pQ';
const ANA = { id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', name: 'Ana', avatar_url: null };

const friendsValue = (): FriendsContextValue => ({
  friends: [],
  incoming: [],
  outgoing: [],
  loading: false,
  loadError: false,
  pendingCount: 0,
  relationshipOf: () => 'none',
  isBusy: () => false,
  sendRequest: vi.fn(),
  accept: vi.fn(),
  remove: vi.fn(),
  reload: vi.fn(),
  onIncomingRequest: () => () => undefined,
});

const renderPage = (value: FriendsContextValue, ui: ReactNode = <FriendInvitePage />) =>
  render(
    <FriendsContext.Provider value={value}>
      <MemoryRouter initialEntries={[`/friend-invite/${CODE}`]}>
        <Routes>
          <Route element={ui} path="/friend-invite/:code" />
          <Route element={<p>vista de amigos</p>} path="/friends" />
        </Routes>
      </MemoryRouter>
    </FriendsContext.Provider>,
  );

const preview = (status: FriendInvitePreview['status']): FriendInvitePreview => ({
  inviter: ANA,
  expires_at: '2026-11-29T12:00:00.000Z',
  status,
});

beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function () {
    this.setAttribute('open', '');
  };
  HTMLDialogElement.prototype.close = function () {
    this.removeAttribute('open');
  };
});

afterEach(() => {
  vi.restoreAllMocks();
  sessionStorage.clear();
});

describe('FriendInviteLink', () => {
  it('does not create a link until asked, then shows and copies it', async () => {
    const user = userEvent.setup();
    const mine = vi
      .spyOn(friendInvitesApi, 'mine')
      .mockResolvedValue({ code: CODE, expires_at: '2026-11-29T12:00:00.000Z' });
    const writeText = vi.fn(async () => undefined);
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });

    render(<FriendInviteLink />);
    expect(mine).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: 'Crear link de invitación' }));
    const input = await screen.findByLabelText('Link de invitación de amistad');
    expect(input).toHaveValue(`${window.location.origin}/friend-invite/${CODE}`);

    await user.click(screen.getByRole('button', { name: 'Copiar' }));
    expect(writeText).toHaveBeenCalledWith(`${window.location.origin}/friend-invite/${CODE}`);
    expect(screen.getByRole('button', { name: '¡Copiado!' })).toBeInTheDocument();
  });

  it('revokes after confirming and goes back to the create button', async () => {
    const user = userEvent.setup();
    vi.spyOn(friendInvitesApi, 'mine').mockResolvedValue({
      code: CODE,
      expires_at: '2026-11-29T12:00:00.000Z',
    });
    const revoke = vi.spyOn(friendInvitesApi, 'revoke').mockResolvedValue(undefined);

    render(<FriendInviteLink />);
    await user.click(screen.getByRole('button', { name: 'Crear link de invitación' }));
    await user.click(await screen.findByRole('button', { name: 'Revocar link' }));
    const dialogButtons = screen.getAllByRole('button', { name: 'Revocar link' });
    await user.click(dialogButtons[dialogButtons.length - 1]);

    expect(revoke).toHaveBeenCalledOnce();
    expect(
      await screen.findByRole('button', { name: 'Crear link de invitación' }),
    ).toBeInTheDocument();
  });

  it('shows the API error when the link cannot be created', async () => {
    const user = userEvent.setup();
    vi.spyOn(friendInvitesApi, 'mine').mockRejectedValue(
      new ApiError('bot', 400, { code: 'cannot_friend_bot' }),
    );
    render(<FriendInviteLink />);
    await user.click(screen.getByRole('button', { name: 'Crear link de invitación' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Los bots no se pueden agregar');
  });
});

describe('FriendInvitePage', () => {
  it('shows the inviter and accepting goes to Amigos', async () => {
    const user = userEvent.setup();
    const value = friendsValue();
    const previewSpy = vi.spyOn(friendInvitesApi, 'preview').mockResolvedValue(preview('none'));
    const accept = vi
      .spyOn(friendInvitesApi, 'accept')
      .mockResolvedValue({ user: ANA, status: 'friends' });

    renderPage(value);
    expect(await screen.findByRole('heading', { name: 'Ana' })).toBeInTheDocument();
    expect(previewSpy.mock.calls[0][0]).toBe(CODE);

    await user.click(screen.getByRole('button', { name: 'Agregar amigo' }));
    expect(accept).toHaveBeenCalledWith(CODE);
    expect(value.reload).toHaveBeenCalled();
    expect(await screen.findByText('vista de amigos')).toBeInTheDocument();
  });

  it.each([
    ['self', 'Este es tu propio link'],
    ['friends', 'Ya sos amigo de Ana'],
  ] as const)('with status %s there is no accept button', async (status, text) => {
    vi.spyOn(friendInvitesApi, 'preview').mockResolvedValue(preview(status));
    renderPage(friendsValue());
    expect(await screen.findByText(new RegExp(text))).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Agregar amigo' })).not.toBeInTheDocument();
  });

  it('an invalid link explains it without a retry button', async () => {
    vi.spyOn(friendInvitesApi, 'preview').mockRejectedValue(
      new ApiError('no', 404, { code: 'friend_invite_not_found' }),
    );
    renderPage(friendsValue());
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('venció o fue revocado');
    expect(screen.queryByRole('button', { name: 'Inténtalo de nuevo' })).not.toBeInTheDocument();
  });

  it('a failed accept shows the reason and keeps the button', async () => {
    const user = userEvent.setup();
    vi.spyOn(friendInvitesApi, 'preview').mockResolvedValue(preview('none'));
    vi.spyOn(friendInvitesApi, 'accept').mockRejectedValue(
      new ApiError('blocked', 403, { code: 'friend_request_blocked' }),
    );
    renderPage(friendsValue());
    await user.click(await screen.findByRole('button', { name: 'Agregar amigo' }));
    await waitFor(() =>
      expect(screen.getByRole('alert')).toHaveTextContent('No podés enviarle una solicitud'),
    );
    expect(screen.getByRole('button', { name: 'Agregar amigo' })).toBeEnabled();
  });
});

describe('returnAfterLogin', () => {
  it('remembers only invitation paths', () => {
    rememberInviteForLogin('/servers/123');
    expect(pendingInviteAfterLogin()).toBeNull();

    rememberInviteForLogin(`/friend-invite/${CODE}`);
    expect(pendingInviteAfterLogin()).toBe(`/friend-invite/${CODE}`);
    rememberInviteForLogin('/invite/abc');
    expect(pendingInviteAfterLogin()).toBe('/invite/abc');

    forgetInviteAfterLogin();
    expect(pendingInviteAfterLogin()).toBeNull();
  });

  it('ignores tampered values', () => {
    sessionStorage.setItem('discordia:returnAfterLogin', 'https://evil.example/friend-invite/x');
    expect(pendingInviteAfterLogin()).toBeNull();
  });
});
