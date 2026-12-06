import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  ApiError,
  clearUserProfilesCache,
  configureDiscordia,
  createMemoryStorage,
  PresenceContext,
  usersApi,
} from '@discordia/core';
import type { PresenceContextValue, ServerMembersPage, ServerSummary } from '@discordia/core';
import type * as CoreNamespace from '@discordia/core';
import type * as DirectApiModule from '../../../packages/discordia-core/src/api/directMessages';
import type * as ServersApiModule from '../../../packages/discordia-core/src/api/servers';
import { MemberList as MembersSidebar } from './MemberList';

// Batch badge/auth integration is covered by MemberListPremium.test.tsx.
vi.mock('../premium/usePublicPremiumBadge', () => ({
  usePublicPremiumBadges: () => ({ premiumUserIds: new Set(), status: 'ready', reload: vi.fn() }),
}));

const mocks = vi.hoisted(() => {
  vi.resetModules();
  return {
    listMembers: vi.fn(),
    getMemberRoles: vi.fn(),
    getBlock: vi.fn(),
    block: vi.fn(),
    unblock: vi.fn(),
  };
});

vi.mock('../../../packages/discordia-core/src/api/servers', async (importOriginal) => {
  const actual = await importOriginal<typeof ServersApiModule>();
  return { ...actual, serversApi: { ...actual.serversApi, getMemberRoles: mocks.getMemberRoles } };
});

vi.mock('../../../packages/discordia-core/src/api/directMessages', async (importOriginal) => {
  const actual = await importOriginal<typeof DirectApiModule>();
  return {
    ...actual,
    directMessagesApi: {
      ...actual.directMessagesApi,
      getBlock: mocks.getBlock,
      block: mocks.block,
      unblock: mocks.unblock,
    },
  };
});

vi.mock('@discordia/core', async (importOriginal) => {
  const actual = await importOriginal<typeof CoreNamespace>();
  return {
    ...actual,
    serversApi: { listMembers: mocks.listMembers },
  };
});

const ownerId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const memberId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const secondMemberId = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const profileNameOf = (id: string) =>
  id === 'admin-0000-0000' ? 'Administrador' : `Usuario ${id[0].toUpperCase()}`;
const server: ServerSummary = {
  id: '11111111-1111-4111-8111-111111111111',
  name: 'Discordia',
  iconUrl: null,
  ownerId,
};

const member = (membershipId: string, userId: string) => ({
  membershipId,
  userId,
  joinedAt: '2026-09-25T00:00:00.000Z',
});

beforeEach(() => {
  configureDiscordia({
    apiUrl: 'http://localhost:3000',
    messagingUrl: 'http://localhost:4030',
    storage: createMemoryStorage(),
  });
  clearUserProfilesCache();
  vi.spyOn(usersApi, 'getByIds').mockImplementation(async (ids) =>
    ids.map((id) => ({
      id,
      name: profileNameOf(id),
      avatar_url: null,
    })),
  );
  mocks.getMemberRoles.mockImplementation(async (serverId: string, membershipId: string) => ({
    serverId,
    membershipId,
    roles: [],
  }));
  HTMLDialogElement.prototype.showModal = function () {
    this.setAttribute('open', '');
  };
  HTMLDialogElement.prototype.close = function () {
    this.removeAttribute('open');
  };
  mocks.getBlock.mockResolvedValue({ blocked: false, canSend: true });
  mocks.block.mockResolvedValue(undefined);
  mocks.unblock.mockResolvedValue(undefined);
});

afterEach(() => {
  vi.clearAllMocks();
  vi.restoreAllMocks();
});

describe('MembersSidebar', () => {
  it.each([
    { actor: ownerId, target: memberId, authorized: true, visible: true },
    { actor: memberId, target: secondMemberId, authorized: true, visible: true },
    { actor: memberId, target: secondMemberId, authorized: false, visible: false },
    { actor: memberId, target: ownerId, authorized: true, visible: false },
    { actor: memberId, target: memberId, authorized: true, visible: false },
  ])(
    'offers Kick only for an authorized actor and a non-owner other member: $actor / $target / $authorized',
    async ({ actor, target, authorized, visible }) => {
      const selected = member('target-membership', target);
      mocks.listMembers.mockResolvedValue({ data: [selected], nextCursor: null });
      const onKickMember = vi.fn();
      render(
        <MembersSidebar
          isOpen
          currentUserId={actor}
          server={server}
          onClose={vi.fn()}
          onKickMember={authorized ? onKickMember : undefined}
        />,
      );
      fireEvent.contextMenu((await screen.findByText(profileNameOf(target))).closest('li')!);
      const action = screen.queryByRole('menuitem', { name: 'Expulsar del servidor' });
      if (visible) {
        expect(action).toBeVisible();
        await userEvent.setup().click(action!);
        expect(onKickMember).toHaveBeenCalledExactlyOnceWith(selected);
        expect(screen.queryByRole('menu')).not.toBeInTheDocument();
      } else expect(action).not.toBeInTheDocument();
    },
  );

  it.each([
    { timedOutUntil: null, label: 'Aislar temporalmente', lift: false },
    {
      timedOutUntil: new Date(Date.now() - 1000).toISOString(),
      label: 'Aislar temporalmente',
      lift: false,
    },
    {
      timedOutUntil: new Date(Date.now() + 600_000).toISOString(),
      label: 'Cambiar aislamiento',
      lift: true,
    },
  ])(
    'names the timeout action after the current state: $label (lift: $lift)',
    async ({ timedOutUntil, label, lift }) => {
      const selected = { ...member('target-membership', memberId), timedOutUntil };
      mocks.listMembers.mockResolvedValue({ data: [selected], nextCursor: null });
      const onTimeoutMember = vi.fn();
      render(
        <MembersSidebar
          isOpen
          currentUserId={ownerId}
          server={server}
          onClose={vi.fn()}
          onLiftMemberTimeout={vi.fn()}
          onTimeoutMember={onTimeoutMember}
        />,
      );
      fireEvent.contextMenu((await screen.findByText(profileNameOf(memberId))).closest('li')!);
      const other =
        label === 'Aislar temporalmente' ? 'Cambiar aislamiento' : 'Aislar temporalmente';
      expect(screen.queryByRole('menuitem', { name: other })).not.toBeInTheDocument();
      expect(Boolean(screen.queryByRole('menuitem', { name: 'Quitar aislamiento' }))).toBe(lift);
      await userEvent.setup().click(screen.getByRole('menuitem', { name: label }));
      // Misma acción en los dos casos: el modal decide los textos (servers hace upsert).
      expect(onTimeoutMember).toHaveBeenCalledExactlyOnceWith(selected);
    },
  );

  it('blocks and unblocks from the member menu without opening a chat or transferring ownership', async () => {
    mocks.listMembers.mockResolvedValue({ data: [member('other', memberId)], nextCursor: null });
    const user = userEvent.setup();
    const onOpenDirectMessage = vi.fn();
    const onTransferOwnership = vi.fn();
    render(
      <MembersSidebar
        isOpen
        currentUserId={ownerId}
        onClose={vi.fn()}
        server={server}
        onOpenDirectMessage={onOpenDirectMessage}
        onTransferOwnership={onTransferOwnership}
      />,
    );
    fireEvent.contextMenu((await screen.findByText(profileNameOf(memberId))).closest('li')!);
    // El menú enfoca su primera acción en el frame siguiente. Si ese frame llega con el
    // diálogo ya abierto, en jsdom (sin <dialog> modal real) le saca el foco y el Tab
    // de abajo cierra el menú con el diálogo adentro: se espera a que el menú termine de abrir.
    await waitFor(() => expect(screen.getByRole('menuitem', { name: 'Mandar MD' })).toHaveFocus());
    await user.click(await screen.findByRole('menuitem', { name: 'Bloquear usuario' }));
    expect(mocks.block).not.toHaveBeenCalled();
    // Modal keyboard navigation must not dismiss the member menu and its control.
    await user.tab();
    expect(screen.getByRole('dialog')).toBeVisible();
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Bloquear' }));
    expect(await screen.findByRole('menuitem', { name: 'Desbloquear usuario' })).toBeEnabled();
    expect(mocks.block).toHaveBeenCalledWith(memberId, expect.any(AbortSignal));
    await user.click(screen.getByRole('menuitem', { name: 'Desbloquear usuario' }));
    expect(mocks.unblock).not.toHaveBeenCalled();
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cancelar' }));
    expect(screen.getByRole('menuitem', { name: 'Desbloquear usuario' })).toBeEnabled();
    expect(mocks.unblock).not.toHaveBeenCalled();
    await user.click(screen.getByRole('menuitem', { name: 'Desbloquear usuario' }));
    await user.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: 'Desbloquear' }),
    );
    expect(await screen.findByRole('menuitem', { name: 'Bloquear usuario' })).toBeEnabled();
    expect(mocks.unblock).toHaveBeenCalledWith(memberId, expect.any(AbortSignal));
    expect(onOpenDirectMessage).not.toHaveBeenCalled();
    expect(onTransferOwnership).not.toHaveBeenCalled();
  });
  it('opens a direct message for another member and does not offer messaging oneself', async () => {
    clearUserProfilesCache();
    const getByIds = vi.spyOn(usersApi, 'getByIds').mockResolvedValue([
      { id: ownerId, name: 'Ana', avatar_url: null },
      { id: memberId, name: 'Juan', avatar_url: null },
    ]);
    mocks.listMembers.mockResolvedValue({
      data: [member('own-membership', ownerId), member('other-membership', memberId)],
      nextCursor: null,
    });
    const onOpenDirectMessage = vi.fn();
    render(
      <MembersSidebar
        isOpen
        currentUserId={ownerId}
        onClose={vi.fn()}
        server={server}
        onOpenDirectMessage={onOpenDirectMessage}
      />,
    );
    const otherRow = (await screen.findByText('Juan')).closest('li')!;
    fireEvent.contextMenu(otherRow, { clientX: 100, clientY: 100 });
    const menu = screen.getByRole('menu', { name: 'Acciones para Juan' });
    expect(
      within(menu).queryByRole('menuitem', { name: 'Transferir propiedad' }),
    ).not.toBeInTheDocument();
    await userEvent.setup().click(within(menu).getByRole('menuitem', { name: 'Mandar MD' }));
    expect(onOpenDirectMessage).toHaveBeenCalledWith(expect.objectContaining({ userId: memberId }));
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Enviar mensaje a/ })).not.toBeInTheDocument();
    fireEvent.contextMenu(screen.getByText('Ana').closest('li')!);
    expect(screen.queryByRole('menuitem', { name: 'Mandar MD' })).not.toBeInTheDocument();
    getByIds.mockRestore();
    clearUserProfilesCache();
  });

  it.each([
    {
      label: 'owner selecting a member',
      actor: ownerId,
      target: memberId,
      actions: ['Mandar MD', 'Transferir propiedad', 'Bloquear usuario'],
    },
    {
      label: 'member selecting the owner',
      actor: memberId,
      target: ownerId,
      actions: ['Mandar MD', 'Bloquear usuario'],
    },
    {
      label: 'member selecting another member',
      actor: memberId,
      target: secondMemberId,
      actions: ['Mandar MD', 'Bloquear usuario'],
    },
    { label: 'owner selecting self', actor: ownerId, target: ownerId, actions: [] },
    { label: 'member selecting self', actor: memberId, target: memberId, actions: [] },
    {
      label: 'self with different UUID casing',
      actor: memberId.toUpperCase(),
      target: memberId,
      actions: [],
    },
    {
      label: 'owner with different UUID casing',
      actor: ownerId.toUpperCase(),
      target: memberId,
      actions: ['Mandar MD', 'Transferir propiedad', 'Bloquear usuario'],
    },
    { label: 'missing authenticated user', actor: undefined, target: memberId, actions: [] },
  ])('offers appropriate actions for $label', async ({ actor, target, actions }) => {
    mocks.listMembers.mockResolvedValue({
      data: [
        member('owner', ownerId),
        member('member', memberId),
        member('second', secondMemberId),
      ],
      nextCursor: null,
    });
    const onOpenDirectMessage = vi.fn();
    const onTransferOwnership = vi.fn();
    render(
      <MembersSidebar
        isOpen
        currentUserId={actor}
        server={server}
        onClose={vi.fn()}
        onOpenDirectMessage={onOpenDirectMessage}
        onTransferOwnership={onTransferOwnership}
      />,
    );
    const row = (await screen.findByText(profileNameOf(target))).closest('li')!;
    fireEvent.contextMenu(row);
    if (actions.length) await screen.findByRole('menuitem', { name: 'Bloquear usuario' });
    expect(screen.queryAllByRole('menuitem').map((item) => item.textContent)).toEqual([
      ...actions,
      ...(actor ? ['Dar rol ›', 'Quitar rol ›'] : []),
    ]);
    expect(onOpenDirectMessage).not.toHaveBeenCalled();
    expect(onTransferOwnership).not.toHaveBeenCalled();
    if (actions.length) {
      await userEvent.setup().click(screen.getByRole('menuitem', { name: 'Mandar MD' }));
      expect(onOpenDirectMessage).toHaveBeenCalledWith(expect.objectContaining({ userId: target }));
      expect(onTransferOwnership).not.toHaveBeenCalled();
    } else if (!actor) {
      expect(screen.queryByRole('menu')).not.toBeInTheDocument();
      expect(row).not.toHaveAttribute('tabindex');
    } else {
      expect(screen.getByRole('menuitem', { name: /^Dar rol/ })).toBeDisabled();
      expect(screen.getByRole('menuitem', { name: /^Quitar rol/ })).toBeDisabled();
    }
  });

  it('supports the keyboard with both actions and dismisses the menu on Escape or outside click', async () => {
    mocks.listMembers.mockResolvedValue({ data: [member('other', memberId)], nextCursor: null });
    const onTransferOwnership = vi.fn();
    const onOpenDirectMessage = vi.fn();
    const user = userEvent.setup();
    render(
      <MembersSidebar
        isOpen
        server={server}
        currentUserId={ownerId}
        onClose={vi.fn()}
        onTransferOwnership={onTransferOwnership}
        onOpenDirectMessage={onOpenDirectMessage}
      />,
    );
    const row = (await screen.findByText(profileNameOf(memberId))).closest('li')!;
    row.focus();
    await user.keyboard('{Shift>}{F10}{/Shift}');
    await waitFor(() => expect(screen.getByRole('menuitem', { name: 'Mandar MD' })).toHaveFocus());
    await user.keyboard('{ArrowDown}');
    expect(screen.getByRole('menuitem', { name: 'Transferir propiedad' })).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(onTransferOwnership).toHaveBeenCalledWith(expect.objectContaining({ userId: memberId }));
    expect(onOpenDirectMessage).not.toHaveBeenCalled();
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    fireEvent.contextMenu(row);
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    fireEvent.contextMenu(row);
    fireEvent.mouseDown(document.body);
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });

  it('updates an open menu when ownership changes and closes it when the sidebar is hidden', async () => {
    mocks.listMembers.mockResolvedValue({ data: [member('other', memberId)], nextCursor: null });
    const props = {
      server,
      currentUserId: ownerId,
      onClose: vi.fn(),
      onOpenDirectMessage: vi.fn(),
      onTransferOwnership: vi.fn(),
    };
    const view = render(<MembersSidebar {...props} isOpen />);
    const row = (await screen.findByText(profileNameOf(memberId))).closest('li')!;
    fireEvent.contextMenu(row, { clientX: window.innerWidth, clientY: window.innerHeight });
    await screen.findByRole('menuitem', { name: 'Bloquear usuario' });
    expect(screen.getAllByRole('menuitem')).toHaveLength(5);
    const menu = screen.getByRole('menu');
    expect(parseFloat(menu.style.top)).toBeLessThanOrEqual(window.innerHeight - 92);
    const newServer = { ...server, ownerId: secondMemberId };
    view.rerender(<MembersSidebar {...props} server={newServer} isOpen />);
    expect(screen.getByRole('menuitem', { name: 'Mandar MD' })).toBeVisible();
    expect(
      screen.queryByRole('menuitem', { name: 'Transferir propiedad' }),
    ).not.toBeInTheDocument();
    view.rerender(<MembersSidebar {...props} server={newServer} isOpen={false} />);
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    view.rerender(<MembersSidebar {...props} server={newServer} isOpen />);
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });
  it('muestra el nombre de cada miembro cuando se resuelve su perfil', async () => {
    clearUserProfilesCache();
    const getByIds = vi.spyOn(usersApi, 'getByIds').mockResolvedValue([
      { id: ownerId, name: 'Ana Perez', avatar_url: null },
      { id: memberId, name: 'Beto Gomez', avatar_url: null },
    ]);
    mocks.listMembers.mockResolvedValue({
      data: [member('membership-owner', ownerId), member('membership-member', memberId)],
      nextCursor: null,
    });

    render(<MembersSidebar isOpen onClose={vi.fn()} server={server} />);

    const ownerRow = (await screen.findByText('Ana Perez')).closest('li');
    expect(within(ownerRow as HTMLElement).getByText('Propietario')).toBeVisible();
    expect(screen.getByText('Beto Gomez')).toBeVisible();
    expect(screen.queryByText(profileNameOf(memberId))).not.toBeInTheDocument();

    getByIds.mockRestore();
    clearUserProfilesCache();
  });

  it('muestra el estado personalizado junto al nombre del miembro (CA1)', async () => {
    clearUserProfilesCache();
    const getByIds = vi.spyOn(usersApi, 'getByIds').mockResolvedValue([
      { id: ownerId, name: 'Ana Perez', avatar_url: null, custom_status: null },
      {
        id: memberId,
        name: 'Beto Gomez',
        avatar_url: null,
        custom_status: 'Escuchando musica',
        custom_status_emoji: '🎧',
      },
    ]);
    mocks.listMembers.mockResolvedValue({
      data: [member('membership-owner', ownerId), member('membership-member', memberId)],
      nextCursor: null,
    });

    render(<MembersSidebar isOpen onClose={vi.fn()} server={server} />);

    const betoRow = (await screen.findByText('Beto Gomez')).closest('li') as HTMLElement;
    expect(within(betoRow).getByText('🎧 Escuchando musica')).toBeVisible();

    getByIds.mockRestore();
    clearUserProfilesCache();
  });

  it('no muestra estado personalizado si el miembro no configuro uno (CA2)', async () => {
    clearUserProfilesCache();
    const getByIds = vi.spyOn(usersApi, 'getByIds').mockResolvedValue([
      { id: ownerId, name: 'Ana Perez', avatar_url: null, custom_status: null },
      { id: memberId, name: 'Beto Gomez', avatar_url: null },
    ]);
    mocks.listMembers.mockResolvedValue({
      data: [member('membership-owner', ownerId), member('membership-member', memberId)],
      nextCursor: null,
    });

    render(<MembersSidebar isOpen onClose={vi.fn()} server={server} />);

    const betoRow = (await screen.findByText('Beto Gomez')).closest('li') as HTMLElement;
    expect(betoRow.querySelector('[data-custom-status]')).toBeNull();

    getByIds.mockRestore();
    clearUserProfilesCache();
  });

  it('shows loaded members, their full identifiers and the actual owner', async () => {
    mocks.listMembers.mockResolvedValue({
      data: [member('membership-owner', ownerId), member('membership-member', memberId)],
      nextCursor: null,
    });

    render(<MembersSidebar isOpen onClose={vi.fn()} server={server} />);

    const ownerRow = (await screen.findByText(profileNameOf(ownerId))).closest('li');
    expect(ownerRow).toHaveAttribute('title', profileNameOf(ownerId));
    expect(within(ownerRow as HTMLElement).getByText('Propietario')).toBeVisible();
    expect(screen.getByText(profileNameOf(memberId))).toBeVisible();
    expect(screen.getByLabelText('2 miembros cargados')).toBeVisible();
  });

  it('offers transfer only when the current owner opens another member actions', async () => {
    mocks.listMembers.mockResolvedValue({
      data: [member('membership-owner', ownerId), member('membership-member', memberId)],
      nextCursor: null,
    });
    const onTransferOwnership = vi.fn();
    const user = userEvent.setup();

    const view = render(
      <MembersSidebar
        currentUserId={ownerId}
        isOpen
        onClose={vi.fn()}
        onTransferOwnership={onTransferOwnership}
        server={server}
      />,
    );
    const ownerRow = (await screen.findByText(profileNameOf(ownerId))).closest('li')!;
    const memberRow = screen.getByText(profileNameOf(memberId)).closest('li')!;

    fireEvent.contextMenu(ownerRow);
    expect(
      screen.queryByRole('menuitem', { name: 'Transferir propiedad' }),
    ).not.toBeInTheDocument();
    // The owner's own row now opens role actions too. Close that menu before
    // focusing another row, otherwise its scheduled focus can steal Shift+F10.
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('menu')).not.toBeInTheDocument());

    memberRow.focus();
    await user.keyboard('{Shift>}{F10}{/Shift}');
    await user.click(await screen.findByRole('menuitem', { name: 'Transferir propiedad' }));
    expect(onTransferOwnership).toHaveBeenCalledWith(expect.objectContaining({ userId: memberId }));

    view.rerender(
      <MembersSidebar
        currentUserId={memberId}
        isOpen
        onClose={vi.fn()}
        onTransferOwnership={onTransferOwnership}
        server={server}
      />,
    );
    fireEvent.contextMenu(memberRow);
    expect(
      screen.queryByRole('menuitem', { name: 'Transferir propiedad' }),
    ).not.toBeInTheDocument();
  });

  it('ofrece vetar solo al owner y nunca sobre su propia fila', async () => {
    mocks.listMembers.mockResolvedValue({
      data: [member('membership-owner', ownerId), member('membership-member', memberId)],
      nextCursor: null,
    });
    const onBanMember = vi.fn();
    const user = userEvent.setup();

    const view = render(
      <MembersSidebar
        currentUserId={ownerId}
        isOpen
        onBanMember={onBanMember}
        onClose={vi.fn()}
        server={server}
      />,
    );
    const ownerRow = (await screen.findByText(profileNameOf(ownerId))).closest('li')!;
    const memberRow = screen.getByText(profileNameOf(memberId)).closest('li')!;

    fireEvent.contextMenu(ownerRow);
    expect(screen.queryByRole('menuitem', { name: 'Banear miembro' })).not.toBeInTheDocument();

    fireEvent.contextMenu(memberRow, { clientX: 40, clientY: 40 });
    const menu = await screen.findByRole('menu');
    expect(within(menu).queryByRole('menuitem', { name: 'Transferir propiedad' })).toBeNull();
    const banItem = within(menu).getByRole('menuitem', { name: 'Banear miembro' });
    await waitFor(() => expect(banItem).toHaveFocus());
    await user.click(banItem);
    expect(onBanMember).toHaveBeenCalledWith(expect.objectContaining({ userId: memberId }));
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();

    view.rerender(
      <MembersSidebar
        currentUserId={memberId}
        isOpen
        onBanMember={onBanMember}
        onClose={vi.fn()}
        server={server}
      />,
    );
    fireEvent.contextMenu(ownerRow);
    expect(screen.queryByRole('menuitem', { name: 'Banear miembro' })).not.toBeInTheDocument();
  });

  it('cualquier miembro puede reportar a otro (incluido el owner), nunca a sí mismo', async () => {
    mocks.listMembers.mockResolvedValue({
      data: [member('membership-owner', ownerId), member('membership-member', memberId)],
      nextCursor: null,
    });
    const onReportMember = vi.fn();
    const user = userEvent.setup();

    render(
      <MembersSidebar
        currentUserId={memberId}
        isOpen
        onClose={vi.fn()}
        onReportMember={onReportMember}
        server={server}
      />,
    );
    const ownerRow = (await screen.findByText(profileNameOf(ownerId))).closest('li')!;
    const memberRow = screen.getByText(profileNameOf(memberId)).closest('li')!;

    fireEvent.contextMenu(memberRow);
    expect(screen.queryByRole('menuitem', { name: 'Reportar miembro' })).not.toBeInTheDocument();

    fireEvent.contextMenu(ownerRow, { clientX: 40, clientY: 40 });
    const menu = await screen.findByRole('menu');
    expect(within(menu).queryByRole('menuitem', { name: 'Banear miembro' })).toBeNull();
    await user.click(within(menu).getByRole('menuitem', { name: 'Reportar miembro' }));
    expect(onReportMember).toHaveBeenCalledWith(expect.objectContaining({ userId: ownerId }));
  });

  it('un administrador que no es owner puede vetar a otros miembros, pero no al owner', async () => {
    const adminId = 'admin-0000-0000';
    mocks.listMembers.mockResolvedValue({
      data: [
        member('membership-owner', ownerId),
        member('membership-admin', adminId),
        member('membership-member', memberId),
      ],
      nextCursor: null,
    });
    const onBanMember = vi.fn();
    const user = userEvent.setup();
    render(
      <MembersSidebar
        currentUserId={adminId}
        isOpen
        onBanMember={onBanMember}
        onClose={vi.fn()}
        server={server}
      />,
    );

    fireEvent.contextMenu((await screen.findByText(profileNameOf(ownerId))).closest('li')!);
    expect(screen.queryByRole('menuitem', { name: 'Banear miembro' })).not.toBeInTheDocument();
    fireEvent.contextMenu(screen.getByText(profileNameOf(adminId)).closest('li')!);
    expect(screen.queryByRole('menuitem', { name: 'Banear miembro' })).not.toBeInTheDocument();

    fireEvent.contextMenu(screen.getByText(profileNameOf(memberId)).closest('li')!);
    const menu = await screen.findByRole('menu');
    expect(within(menu).queryByRole('menuitem', { name: 'Transferir propiedad' })).toBeNull();
    await user.click(within(menu).getByRole('menuitem', { name: 'Banear miembro' }));
    expect(onBanMember).toHaveBeenCalledWith(expect.objectContaining({ userId: memberId }));
  });

  it('combina mensajes directos, bloqueo, transferencia y veto en el mismo menu', async () => {
    let finishLookup!: (state: { blocked: boolean; canSend: boolean }) => void;
    mocks.getBlock.mockReturnValueOnce(
      new Promise((resolve) => {
        finishLookup = resolve;
      }),
    );
    mocks.listMembers.mockResolvedValue({
      data: [member('membership-member', memberId)],
      nextCursor: null,
    });
    const onOpenDirectMessage = vi.fn();
    const onTransferOwnership = vi.fn();
    const onBanMember = vi.fn();
    render(
      <MembersSidebar
        currentUserId={ownerId}
        isOpen
        onClose={vi.fn()}
        onOpenDirectMessage={onOpenDirectMessage}
        onTransferOwnership={onTransferOwnership}
        onBanMember={onBanMember}
        server={server}
      />,
    );
    fireEvent.contextMenu((await screen.findByText(profileNameOf(memberId))).closest('li')!);
    const menu = screen.getByRole('menu');
    const initialItems = within(menu).getAllByRole('menuitem');
    expect(initialItems.map((item) => item.textContent)).toEqual([
      'Mandar MD',
      'Transferir propiedad',
      'Cargando bloqueo…',
      'Dar rol ›',
      'Quitar rol ›',
      'Banear miembro',
    ]);
    expect(initialItems[2]).toBeDisabled();
    await act(async () => {
      finishLookup({ blocked: false, canSend: true });
    });
    expect(within(menu).getAllByRole('menuitem')).toEqual(initialItems);
    expect(
      within(menu)
        .getAllByRole('menuitem')
        .map((item) => item.textContent),
    ).toEqual([
      'Mandar MD',
      'Transferir propiedad',
      'Bloquear usuario',
      'Dar rol ›',
      'Quitar rol ›',
      'Banear miembro',
    ]);
    await userEvent.setup().click(within(menu).getByRole('menuitem', { name: 'Banear miembro' }));
    expect(onBanMember).toHaveBeenCalledWith(expect.objectContaining({ userId: memberId }));
    expect(onOpenDirectMessage).not.toHaveBeenCalled();
    expect(onTransferOwnership).not.toHaveBeenCalled();
  });

  it('muestra transferir y vetar juntos cuando el owner tiene ambas acciones', async () => {
    mocks.listMembers.mockResolvedValue({
      data: [member('membership-owner', ownerId), member('membership-member', memberId)],
      nextCursor: null,
    });

    render(
      <MembersSidebar
        currentUserId={ownerId}
        isOpen
        onBanMember={vi.fn()}
        onClose={vi.fn()}
        onTransferOwnership={vi.fn()}
        server={server}
      />,
    );
    fireEvent.contextMenu((await screen.findByText(profileNameOf(memberId))).closest('li')!);

    const items = within(await screen.findByRole('menu')).getAllByRole('menuitem');
    expect(items.map((item) => item.textContent)).toEqual([
      'Transferir propiedad',
      'Dar rol ›',
      'Quitar rol ›',
      'Banear miembro',
    ]);
  });

  it('discards a late response when the selected server changes', async () => {
    let resolveOldPage: ((page: ServerMembersPage) => void) | undefined;
    const oldPage = new Promise<ServerMembersPage>((resolve) => {
      resolveOldPage = resolve;
    });
    const newServer = { ...server, id: '22222222-2222-4222-8222-222222222222' };

    mocks.listMembers.mockReturnValueOnce(oldPage).mockResolvedValueOnce({
      data: [member('membership-new', secondMemberId)],
      nextCursor: null,
    });

    const view = render(<MembersSidebar isOpen onClose={vi.fn()} server={server} />);
    view.rerender(
      <MembersSidebar key={newServer.id} isOpen onClose={vi.fn()} server={newServer} />,
    );

    expect(await screen.findByText(profileNameOf(secondMemberId))).toBeVisible();
    resolveOldPage?.({ data: [member('membership-old', memberId)], nextCursor: null });
    await waitFor(() =>
      expect(screen.queryByText(profileNameOf(memberId))).not.toBeInTheDocument(),
    );
  });

  it('loads roles only for the open recipient, discards stale responses and closes submenus before the member menu', async () => {
    const focusFrames = new Map<number, FrameRequestCallback>();
    let nextFrame = 0;
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) => {
      const id = ++nextFrame;
      focusFrames.set(id, callback);
      return id;
    });
    vi.spyOn(window, 'cancelAnimationFrame').mockImplementation((id) => {
      focusFrames.delete(id);
    });
    mocks.listMembers.mockResolvedValue({
      data: [member('first', memberId), member('second', secondMemberId)],
      nextCursor: null,
    });
    let resolveFirst!: (context: unknown) => void;
    mocks.getMemberRoles
      .mockReturnValueOnce(
        new Promise((resolve) => {
          resolveFirst = resolve;
        }),
      )
      .mockImplementation(async (serverId: string, membershipId: string) => ({
        serverId,
        membershipId,
        roles: [
          {
            roleId: 'reader',
            name: 'Lector',
            position: 0,
            assigned: false,
            canAssign: true,
            canRemove: false,
            assignUnavailableReason: null,
            removeUnavailableReason: 'ROLE_NOT_ASSIGNED',
          },
        ],
      }));
    const props = { server, currentUserId: ownerId, isOpen: true, onClose: vi.fn() };
    const view = render(<MembersSidebar {...props} />);
    const first = (await screen.findByText(profileNameOf(memberId))).closest('li')!;
    const second = screen.getByText(profileNameOf(secondMemberId)).closest('li')!;
    expect(mocks.getMemberRoles).not.toHaveBeenCalled();
    fireEvent.contextMenu(first);
    expect(mocks.getMemberRoles).toHaveBeenCalledWith(server.id, 'first', expect.any(AbortSignal));
    const firstSignal = mocks.getMemberRoles.mock.calls[0][2] as AbortSignal;
    fireEvent.contextMenu(second);
    expect(firstSignal.aborted).toBe(true);
    await waitFor(() => expect(screen.getByRole('menuitem', { name: /^Dar rol/ })).toBeEnabled());
    resolveFirst({ serverId: server.id, membershipId: 'first', roles: [] });
    const user = userEvent.setup();
    await user.click(screen.getByRole('menuitem', { name: /^Dar rol/ }));
    expect(screen.getByRole('menuitem', { name: 'Lector' })).toBeVisible();
    const submenuBack = screen.getByRole('menuitem', { name: '← Volver' });
    expect(submenuBack).toHaveFocus();
    // The parent's delayed initial focus must not steal focus from the submenu.
    act(() => {
      const callbacks = [...focusFrames.values()];
      focusFrames.clear();
      callbacks.forEach((callback) => callback(0));
    });
    expect(submenuBack).toHaveFocus();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('menu', { name: 'Dar rol' })).not.toBeInTheDocument();
    expect(screen.getByRole('menuitem', { name: /^Dar rol/ })).toHaveFocus();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(second).toHaveFocus();
    fireEvent.contextMenu(second);
    await waitFor(() => expect(mocks.getMemberRoles).toHaveBeenCalledTimes(3));
    const lastSignal = mocks.getMemberRoles.mock.calls[2][2] as AbortSignal;
    view.rerender(<MembersSidebar {...props} server={{ ...server, id: 'another-server' }} />);
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(lastSignal.aborted).toBe(true);
  });

  it('appends a second page without duplicating memberships', async () => {
    mocks.listMembers
      .mockResolvedValueOnce({
        data: [member('membership-member', memberId)],
        nextCursor: 'opaque-cursor',
      })
      .mockResolvedValueOnce({
        data: [member('membership-member', memberId), member('membership-second', secondMemberId)],
        nextCursor: null,
      });
    const user = userEvent.setup();

    render(<MembersSidebar isOpen onClose={vi.fn()} server={server} />);
    await user.click(await screen.findByRole('button', { name: 'Cargar más' }));

    expect(await screen.findByText(profileNameOf(secondMemberId))).toBeVisible();
    expect(screen.getAllByRole('listitem')).toHaveLength(2);
    expect(mocks.listMembers).toHaveBeenNthCalledWith(
      2,
      server.id,
      'opaque-cursor',
      expect.any(AbortSignal),
    );
  });

  it('shows an error without replacing the main content', async () => {
    mocks.listMembers.mockRejectedValue(new Error('network failure'));

    render(
      <>
        <main>Contenido del canal</main>
        <MembersSidebar isOpen onClose={vi.fn()} server={server} />
      </>,
    );

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'No se pudieron cargar los miembros.',
    );
    expect(screen.getByRole('main')).toHaveTextContent('Contenido del canal');
  });

  it('without a session, the synchronous 401 from the auth headers shows as an error instead of escaping', async () => {
    // getAuthHeaders tira antes de devolver la promesa cuando no hay sesión.
    mocks.listMembers.mockImplementation(() => {
      throw new ApiError('La sesión expiró.', 401, null);
    });

    render(<MembersSidebar isOpen onClose={vi.fn()} server={server} />);

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Tu sesión expiró. Vuelve a iniciar sesión para continuar.',
    );
  });
});

describe('MembersSidebar presencia (CA1)', () => {
  const presenceValue = (
    presence: Record<string, 'online' | 'offline'>,
    activities: PresenceContextValue['activities'] = {},
  ) => ({
    presence,
    activities,
    isConnected: true,
    watch: vi.fn(() => () => undefined),
    choice: 'auto' as const,
    setChoice: vi.fn(),
    reportActivity: vi.fn(),
  });

  it('muestra el punto verde solo a los miembros en línea', async () => {
    clearUserProfilesCache();
    vi.spyOn(usersApi, 'getByIds').mockResolvedValue([
      { id: ownerId, name: 'Ana', avatar_url: null },
      { id: memberId, name: 'Juan', avatar_url: null },
    ]);
    mocks.listMembers.mockResolvedValue({
      data: [member('own', ownerId), member('other', memberId)],
      nextCursor: null,
    });

    render(
      <PresenceContext.Provider value={presenceValue({ [memberId]: 'online' })}>
        <MembersSidebar isOpen currentUserId={ownerId} onClose={vi.fn()} server={server} />
      </PresenceContext.Provider>,
    );

    const juan = (await screen.findByText('Juan')).closest('li')!;
    const ana = screen.getByText('Ana').closest('li')!;
    expect(juan.querySelector('[data-presence]')).toHaveAttribute('data-presence', 'online');
    expect(ana.querySelector('[data-presence]')).toHaveAttribute('data-presence', 'offline');
    expect(within(juan).getByText('En línea')).toBeInTheDocument();
    expect(within(ana).getByText('Desconectado')).toBeInTheDocument();
    vi.restoreAllMocks();
    clearUserProfilesCache();
  });

  it('muestra lo que escucha en Spotify debajo del nombre', async () => {
    clearUserProfilesCache();
    vi.spyOn(usersApi, 'getByIds').mockResolvedValue([
      { id: ownerId, name: 'Ana', avatar_url: null },
      { id: memberId, name: 'Juan', avatar_url: null },
    ]);
    mocks.listMembers.mockResolvedValue({
      data: [member('own', ownerId), member('other', memberId)],
      nextCursor: null,
    });
    const song = {
      kind: 'spotify' as const,
      title: 'Muchacha ojos de papel',
      artist: 'Almendra',
      album: null,
      albumArtUrl: null,
      trackUrl: null,
      isPlaying: true,
      updatedAt: '2026-11-20T12:00:00.000Z',
    };

    render(
      <PresenceContext.Provider
        value={presenceValue({ [memberId]: 'online' }, { [memberId]: song })}
      >
        <MembersSidebar isOpen currentUserId={ownerId} onClose={vi.fn()} server={server} />
      </PresenceContext.Provider>,
    );

    const juan = (await screen.findByText('Juan')).closest('li')!;
    const ana = screen.getByText('Ana').closest('li')!;
    expect(juan.querySelector('[data-activity="spotify"]')).toHaveTextContent(
      'Escuchando Spotify: Muchacha ojos de papel — Almendra',
    );
    expect(ana.querySelector('[data-activity]')).toBeNull();
    vi.restoreAllMocks();
    clearUserProfilesCache();
  });

  it('pide la presencia de los miembros solo con el panel abierto', async () => {
    mocks.listMembers.mockResolvedValue({ data: [member('other', memberId)], nextCursor: null });
    const watch = vi.fn(() => () => undefined);

    const { rerender } = render(
      <PresenceContext.Provider
        value={{
          presence: {},
          isConnected: true,
          watch,
          choice: 'auto' as const,
          setChoice: vi.fn(),
          reportActivity: vi.fn(),
        }}
      >
        <MembersSidebar isOpen={false} currentUserId={ownerId} onClose={vi.fn()} server={server} />
      </PresenceContext.Provider>,
    );
    await waitFor(() => expect(mocks.listMembers).toHaveBeenCalled());
    expect(watch).not.toHaveBeenCalledWith([memberId]);

    rerender(
      <PresenceContext.Provider
        value={{
          presence: {},
          isConnected: true,
          watch,
          choice: 'auto' as const,
          setChoice: vi.fn(),
          reportActivity: vi.fn(),
        }}
      >
        <MembersSidebar isOpen currentUserId={ownerId} onClose={vi.fn()} server={server} />
      </PresenceContext.Provider>,
    );
    await waitFor(() => expect(watch).toHaveBeenCalledWith([memberId]));
  });
});
